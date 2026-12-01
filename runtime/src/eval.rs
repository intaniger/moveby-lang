//! The evaluator.
//!
//! One loop over a program counter, on three fixed arrays. No allocation, no heap, no recursion
//! in the evaluator itself.
//!
//! The loop is driven by an explicit `pc` rather than by iterating the instruction slice,
//! because an iterator cannot jump. That single change is what the branch instructions need.
//!
//! Nothing here checks an index. Every index is in range because `Verified` can only be built
//! by `verify`, and the two proofs there are exactly the guarantees this loop relies on:
//!
//! * Proof A bounds `top`, so the operand stack never overflows and never underflows.
//! * Proof B bounds `fp` and `rp`, so the frame array and the return stack never overflow.
//! * Forward-only jumps and an acyclic call graph bound the number of steps, so the loop ends.

use crate::op::{Op, Program};
use crate::verify::{verify, Bounds, VerifyError, MAX_CALLS, MAX_FRAME, MAX_FUNCS, MAX_SLOTS, MAX_STACK};

/// A saved call site: where to resume, and which frame window to resume into.
///
/// Both halves are needed. Saving only `pc` would leave the caller reading the callee's locals
/// after the return.
#[derive(Clone, Copy, Debug)]
struct Resume {
    pc: u32,
    fp: u32,
}

/// The one error evaluation can produce.
///
/// Everything else is proven at verification time. This single case remains because the length
/// of the input record is a property of the *call*, not of the program.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum EvalError {
    InputTooShort,
}

impl EvalError {
    pub fn code(&self) -> &'static str {
        match self {
            EvalError::InputTooShort => "input_too_short",
        }
    }
}

/// One entry of the output table, proven in range.
///
/// It can be built only from a `Verified`, so a run started from it is inside the bounds both
/// proofs established. The host cannot construct one by hand.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct OutputId {
    func: u32,
}

/// The read-set of one output leaf: every slot of the input record its code can read.
///
/// A bit per slot. Four words hold 256 slots, and no record the wire can hold is wider, because
/// `LoadInput`'s index is one byte wide (`MAX_SLOTS`). [`Verified::reads`] builds one from the
/// verified code: a host that keeps a value per output uses it to skip a leaf whose inputs did
/// not change.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SlotSet([u64; 4]);

impl SlotSet {
    /// The set with no slot.
    pub const fn new() -> Self {
        SlotSet([0; 4])
    }

    /// Whether no slot is in the set.
    pub const fn is_empty(&self) -> bool {
        (self.0[0] | self.0[1] | self.0[2] | self.0[3]) == 0
    }

    /// Whether `slot` is in the set.
    pub const fn contains(&self, slot: u8) -> bool {
        has_bit(&self.0, slot as usize)
    }

    /// Every slot in the set, in ascending order.
    pub fn slots(&self) -> impl Iterator<Item = u8> + '_ {
        (0..u8::MAX).filter(|slot| self.contains(*slot))
    }
}

/// A program that has passed both proofs.
///
/// This type cannot be built any other way, so holding one is the proof that evaluating it is
/// safe. That is the whole point of keeping it separate from `Program`.
#[derive(Clone, Debug)]
pub struct Verified {
    program: Program,
    bounds: Bounds,
}

impl Verified {
    /// Run both proofs over `program` and keep the result.
    pub fn new(program: Program) -> Result<Self, VerifyError> {
        let bounds = verify(&program)?;
        Ok(Verified { program, bounds })
    }

    /// What the proofs established. Useful to a host that wants to report the real cost of a
    /// program rather than the ceiling.
    pub fn bounds(&self) -> Bounds {
        self.bounds
    }

    pub fn program(&self) -> &Program {
        &self.program
    }

    /// One `OutputId` per entry of the output table, in output order.
    pub fn outputs(&self) -> impl Iterator<Item = OutputId> + '_ {
        let outputs = &self.program.outputs;
        (0..outputs.len()).map(move |i| OutputId { func: outputs[i] })
    }

    /// Evaluate one output leaf against one input record.
    pub fn eval(&self, output: OutputId, input: &[f32]) -> Result<f32, EvalError> {
        if input.len() < self.program.record_width as usize {
            return Err(EvalError::InputTooShort);
        }
        let entry = self.program.funcs[output.func as usize].entry as usize;
        Ok(run(&self.program, entry, input))
    }

    /// The read-set of one output leaf: every slot of the input record the leaf can read,
    /// through every call and in either arm of every branch.
    ///
    /// The walk reads the verified code only. The runtime never takes a read-set from the
    /// `Program`, because bytecode may arrive from a source the runtime does not control, and a
    /// set that missed a slot would make a host keep a stale value. It visits each function
    /// once, on two fixed sets over `MAX_FUNCS`, and allocates nothing.
    pub fn reads(&self, output: OutputId) -> SlotSet {
        let p = &self.program;
        let mut reads = SlotSet::new();
        // The functions still to walk, and the ones already walked. Both index `funcs`, so
        // both are sets over `MAX_FUNCS`: 256 bits, like a slot set.
        let mut todo = [0u64; 4];
        let mut done = [0u64; 4];
        set_bit(&mut todo, output.func as usize);
        while let Some(f) = pop_bit(&mut todo) {
            set_bit(&mut done, f);
            let func = &p.funcs[f];
            for pc in func.entry..func.end() {
                match p.code[pc as usize] {
                    Op::LoadInput(i) => set_bit(&mut reads.0, i as usize),
                    Op::Call { target, .. } => {
                        // The callee is the one function that starts at `target`; `verify`
                        // checked that one does. A search allocates nothing, where a table
                        // would be a heap value in the runtime.
                        for (callee, g) in p.funcs.iter().enumerate() {
                            if g.entry == target
                                && !has_bit(&done, callee)
                                && !has_bit(&todo, callee)
                            {
                                set_bit(&mut todo, callee);
                            }
                        }
                    }
                    // Only `LoadInput` reads the record, and only `Call` reaches another
                    // function. Every other variant is named, so a new one is a compile error
                    // here too, and cannot read a slot that this walk misses.
                    Op::Push(_)
                    | Op::LoadLocal(_)
                    | Op::StoreLocal(_)
                    | Op::Add
                    | Op::Sub
                    | Op::Mul
                    | Op::Div
                    | Op::Mod
                    | Op::Pow
                    | Op::Neg
                    | Op::Sin
                    | Op::Cos
                    | Op::Sqrt
                    | Op::Abs
                    | Op::Sign
                    | Op::Exp
                    | Op::Max
                    | Op::Min
                    | Op::Step
                    | Op::Mix
                    | Op::Clamp
                    | Op::Select
                    | Op::Lt
                    | Op::Gt
                    | Op::Le
                    | Op::Ge
                    | Op::Eq
                    | Op::Jump(_)
                    | Op::JumpIfFalse(_)
                    | Op::Ret => {}
                }
            }
        }
        reads
    }

    /// One snapshot step over the record the host holds, for a program that uses `delta`.
    ///
    /// The host keeps the record and the `Snapshots` between calls: `record` is `[state |
    /// static | room for the snapshot slots]`, and `step` fills the snapshot region for the
    /// blocks that are on. The blocks run in table order, and each condition is the same
    /// `JumpIfFalse` test the branches use: `NaN` is on, `-0` is off. On a rising edge — the
    /// first frame whose condition holds after a frame on which it did not — the field's
    /// value goes into the snapshot. A block that is off writes nothing, so its slots keep
    /// their stale values until the next rising edge overwrites them. Allocates nothing.
    ///
    /// The only failure is a record that is too short, which is `InputTooShort`, as for
    /// `eval`. Every index here is in range because `verify` checked the table: a condition
    /// names a real function, a slot is below `record_width`, and no snapshot slot collides
    /// with another or with a field slot.
    pub fn step(&self, record: &mut [f32], snaps: &mut Snapshots) -> Result<(), EvalError> {
        if record.len() < self.program.record_width as usize {
            return Err(EvalError::InputTooShort);
        }
        for (bi, block) in self.program.blocks.iter().enumerate() {
            let entry = self.program.funcs[block.cond as usize].entry as usize;
            let c = run(&self.program, entry, record);
            let on = c != 0.0;
            if on {
                if !snaps.on[bi] {
                    // Rising edge: copy each field into its snapshot.
                    for &(field, snap) in &block.pairs {
                        snaps.values[snap as usize] = record[field as usize];
                    }
                }
                for &(_, snap) in &block.pairs {
                    record[snap as usize] = snaps.values[snap as usize];
                }
            }
            snaps.on[bi] = on;
        }
        Ok(())
    }
}

/// The snapshot memory a `delta` program keeps between frames.
///
/// The host holds one between calls and passes it to `step`; the fields are private, so
/// `step` is the only writer. One "on" flag per block, of at most `MAX_FUNCS`, and one
/// stored value per snapshot slot, of at most `MAX_SLOTS`. Fixed arrays: `step` allocates
/// nothing, and a host can put one on the stack or in a longer-lived cell as it likes.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Snapshots {
    on: [bool; MAX_FUNCS],
    values: [f32; MAX_SLOTS],
}

impl Default for Snapshots {
    fn default() -> Self {
        Self::new()
    }
}

impl Snapshots {
    /// Every block off, every snapshot forgotten.
    pub const fn new() -> Self {
        Snapshots {
            on: [false; MAX_FUNCS],
            values: [0.0; MAX_SLOTS],
        }
    }

    /// Turn every block off. The next true frame is a rising edge.
    pub fn reset(&mut self) {
        self.on = [false; MAX_FUNCS];
    }

    /// Whether the block at `index` is on.
    pub fn is_on(&self, index: usize) -> bool {
        self.on[index]
    }

    /// The stored value of the snapshot slot at `slot`.
    pub fn value(&self, slot: usize) -> f32 {
        self.values[slot]
    }
}

/// The dispatch loop. Separate from `eval` so the bounds check happens exactly once.
///
/// `entry` is the function the run starts from. `verify` has already checked every function
/// with Proof A, and Proof B bounds a run from any of them — so no check happens here.
fn run(p: &Program, entry: usize, state: &[f32]) -> f32 {
    let mut stack = [0.0f32; MAX_STACK];
    let mut frame = [0.0f32; MAX_FRAME];
    let mut calls = [Resume { pc: 0, fp: 0 }; MAX_CALLS];

    let mut top = 0usize; // live operand count; the top value is stack[top - 1]
    let mut fp = 0usize; // base of the running function's frame window
    let mut rp = 0usize; // live entries on the return stack
    let mut pc = entry;

    loop {
        match p.code[pc] {
            // ── operands ────────────────────────────────────────────────────
            Op::Push(v) => {
                stack[top] = v;
                top += 1;
                pc += 1;
            }
            Op::LoadInput(i) => {
                stack[top] = state[i as usize];
                top += 1;
                pc += 1;
            }
            Op::LoadLocal(i) => {
                stack[top] = frame[fp + i as usize];
                top += 1;
                pc += 1;
            }
            Op::StoreLocal(i) => {
                top -= 1;
                frame[fp + i as usize] = stack[top];
                pc += 1;
            }

            // ── arithmetic ──────────────────────────────────────────────────
            Op::Add => {
                top -= 1;
                stack[top - 1] += stack[top];
                pc += 1;
            }
            Op::Sub => {
                top -= 1;
                stack[top - 1] -= stack[top];
                pc += 1;
            }
            Op::Mul => {
                top -= 1;
                stack[top - 1] *= stack[top];
                pc += 1;
            }
            Op::Div => {
                top -= 1;
                stack[top - 1] /= stack[top];
                pc += 1;
            }
            Op::Mod => {
                // The Euclidean remainder. `rem_euclid` is the truncated remainder plus the
                // fix `r < 0 → r + |b|`; a negative fold argument is normal, so `-1 % 3` is
                // 2, not -1. Like `Div`, a zero divisor gives `NaN` — no trap.
                top -= 1;
                stack[top - 1] = stack[top - 1].rem_euclid(stack[top]);
                pc += 1;
            }
            Op::Pow => {
                top -= 1;
                stack[top - 1] = stack[top - 1].powf(stack[top]);
                pc += 1;
            }
            Op::Neg => {
                stack[top - 1] = -stack[top - 1];
                pc += 1;
            }

            // ── builtins ────────────────────────────────────────────────────
            Op::Sin => {
                stack[top - 1] = stack[top - 1].sin();
                pc += 1;
            }
            Op::Cos => {
                stack[top - 1] = stack[top - 1].cos();
                pc += 1;
            }
            Op::Sqrt => {
                stack[top - 1] = stack[top - 1].sqrt();
                pc += 1;
            }
            Op::Abs => {
                stack[top - 1] = stack[top - 1].abs();
                pc += 1;
            }
            Op::Sign => {
                // 0.0 maps to 0.0, not to 1.0 — `f32::signum` returns 1.0 for +0.0, which is
                // not the sign function this language means.
                let x = stack[top - 1];
                stack[top - 1] = if x == 0.0 { 0.0 } else { x.signum() };
                pc += 1;
            }
            Op::Exp => {
                stack[top - 1] = stack[top - 1].exp();
                pc += 1;
            }
            Op::Max => {
                top -= 1;
                stack[top - 1] = stack[top - 1].max(stack[top]);
                pc += 1;
            }
            Op::Min => {
                top -= 1;
                stack[top - 1] = stack[top - 1].min(stack[top]);
                pc += 1;
            }
            Op::Step => {
                // step(edge, x): postfix pushes edge then x, so x is on top.
                top -= 1;
                let x = stack[top];
                let edge = stack[top - 1];
                stack[top - 1] = if x < edge { 0.0 } else { 1.0 };
                pc += 1;
            }
            Op::Mix => {
                // mix(a, b, t): read all three before shrinking, then write into a's slot.
                let t = stack[top - 1];
                let b = stack[top - 2];
                let a = stack[top - 3];
                top -= 2;
                stack[top - 1] = (1.0 - t) * a + t * b;
                pc += 1;
            }
            Op::Clamp => {
                let hi = stack[top - 1];
                let lo = stack[top - 2];
                let x = stack[top - 3];
                top -= 2;
                stack[top - 1] = x.max(lo).min(hi);
                pc += 1;
            }
            Op::Select => {
                let b = stack[top - 1];
                let a = stack[top - 2];
                let x = stack[top - 3];
                let edge = stack[top - 4];
                top -= 3;
                stack[top - 1] = if x < edge { a } else { b };
                pc += 1;
            }

            // ── comparison ──────────────────────────────────────────────────
            // 1.0 for true, 0.0 for false, so a truth value needs no extra representation.
            Op::Lt => {
                top -= 1;
                stack[top - 1] = bool_f32(stack[top - 1] < stack[top]);
                pc += 1;
            }
            Op::Gt => {
                top -= 1;
                stack[top - 1] = bool_f32(stack[top - 1] > stack[top]);
                pc += 1;
            }
            Op::Le => {
                top -= 1;
                stack[top - 1] = bool_f32(stack[top - 1] <= stack[top]);
                pc += 1;
            }
            Op::Ge => {
                top -= 1;
                stack[top - 1] = bool_f32(stack[top - 1] >= stack[top]);
                pc += 1;
            }
            Op::Eq => {
                top -= 1;
                stack[top - 1] = bool_f32(stack[top - 1] == stack[top]);
                pc += 1;
            }

            // ── control flow ────────────────────────────────────────────────
            Op::Jump(t) => {
                pc = t as usize;
            }
            Op::JumpIfFalse(t) => {
                top -= 1;
                pc = if stack[top] == 0.0 { t as usize } else { pc + 1 };
            }

            Op::Call {
                target,
                arity,
                fp_delta,
            } => {
                let n = arity as usize;
                top -= n; // take the arguments off the operand stack
                calls[rp] = Resume {
                    pc: (pc + 1) as u32,
                    fp: fp as u32,
                };
                rp += 1;
                fp += fp_delta as usize; // the callee's window sits above the caller's
                frame[fp..fp + n].copy_from_slice(&stack[top..top + n]);
                pc = target as usize;
            }
            Op::Ret => {
                if rp == 0 {
                    // The entry function has returned. Its single value is the result.
                    return stack[0];
                }
                rp -= 1;
                let back = calls[rp];
                pc = back.pc as usize;
                fp = back.fp as usize;
                // The return value stays where the callee left it, which is exactly where the
                // caller expects its operand.
            }
        }
    }
}

#[inline]
fn bool_f32(b: bool) -> f32 {
    if b {
        1.0
    } else {
        0.0
    }
}

// A set of 256 in four words. `SlotSet` is one over record slots, and `Verified::reads` keeps
// two over functions: `MAX_SLOTS` and `MAX_FUNCS` are both 256.

/// Put `index` into the set.
fn set_bit(set: &mut [u64; 4], index: usize) {
    set[index / 64] |= 1 << (index % 64);
}

/// Whether `index` is in the set.
const fn has_bit(set: &[u64; 4], index: usize) -> bool {
    set[index / 64] & (1 << (index % 64)) != 0
}

/// Take the lowest index out of the set. `None` when the set is empty.
fn pop_bit(set: &mut [u64; 4]) -> Option<usize> {
    for (w, word) in set.iter_mut().enumerate() {
        if *word != 0 {
            let index = w * 64 + word.trailing_zeros() as usize;
            *word &= *word - 1;
            return Some(index);
        }
    }
    None
}

//! `moveby-lang` — the runtime.
//!
//! A `moveby-lang` program maps an input record of numbers to a set of named outputs. This crate
//! verifies compiled bytecode and evaluates it, one output leaf per call.
//!
//! ```
//! use moveby_lang_runtime::{Func, Op, Program, Verified};
//!
//! // out field gate = if s < 10.0 then 1.0 else 2.0        (s is input field 0)
//! let program = Program {
//!     code: vec![
//!         Op::LoadInput(0),
//!         Op::Push(10.0),
//!         Op::Lt,
//!         Op::JumpIfFalse(6),
//!         Op::Push(1.0),
//!         Op::Jump(7),
//!         Op::Push(2.0),
//!         Op::Ret,
//!     ],
//!     funcs: vec![Func { entry: 0, len: 8, arity: 0, frame: 0 }],
//!     blocks: vec![],
//!     outputs: vec![0],
//!     record_width: 1,
//! };
//!
//! let v = Verified::new(program).expect("both proofs pass");
//! let gate = v.outputs().next().expect("one output");
//! assert_eq!(v.eval(gate, &[3.0]).unwrap(), 1.0);
//! assert_eq!(v.eval(gate, &[30.0]).unwrap(), 2.0);
//! assert_eq!(v.reads(gate).slots().collect::<Vec<u8>>(), vec![0]);
//! ```
//!
//! ## Structure
//!
//! * [`op`] — the instruction set and the shape of a compiled program.
//! * [`verify`] — the two bound proofs. Nothing is evaluated until they pass.
//! * [`eval`] — the dispatch loop, on three fixed arrays; the `delta` snapshot step; and the
//!   read-set of an output, [`Verified::reads`].
//!
//! ## What this crate does not do
//!
//! It does not parse. The surface language is compiled by the Langium front end in `src/`, which
//! emits the bytecode this crate consumes. Keeping the parser out of the runtime is what lets
//! the runtime ship with no dependencies.

#![forbid(unsafe_code)]

pub mod eval;
pub mod op;
pub mod verify;

pub use eval::{EvalError, OutputId, SlotSet, Snapshots, Verified};
pub use op::{Block, Func, Op, Program};
pub use verify::{verify, Bounds, VerifyError, MAX_FUNCS, MAX_SLOTS};

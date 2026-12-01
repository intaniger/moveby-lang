// ─────────────────────────────────────────────────────────────────────────────
// moveby-lang — a small pure functional language over numbers.
//
// A program declares its inputs and its results. The inputs are a dynamic record, which
// the host supplies every frame, and `using` values, which the host supplies once, at
// init. The results are named outputs: `out field` values and `object` records of numeric
// properties, with `WHEN` blocks that override an output while a condition holds. Evaluating
// one output leaf against the input record yields one number; a frame's result is the record
// of every output under its name.
//
// `interpolate x: a..b -> c..d [curve]` maps one range of a value onto another, and holds at
// each end. It is syntax, not a function: the compiler lowers it to branches and builtins, and
// to one helper per spring curve used. No instruction and no proof is involved.
//
// Four properties are load-bearing. Each one buys something the runtime depends on, and
// breaking any of them invalidates a proof in `runtime/src/verify.rs`.
//
//   FIRST-ORDER      A function is never a value. There is no lambda, and a parameter
//                    is always a number. So every call site is known and saturated,
//                    there is no closure to allocate, and no indirect call.
//
//   STRICT           Operands are evaluated before the operation that consumes them.
//                    The reading order is the evaluation order.
//
//   NO RECURSION     The call graph is acyclic. This is what lets the frame array be
//                    sized at compile time. `verify` rejects a cycle, so the rule is
//                    checked rather than merely documented.
//
//   TOTAL BRANCHES   Every `if` has an `else`. A branch therefore always produces a
//                    value, and both arms leave the operand stack at the same height.
//
// ── one consequence worth stating ───────────────────────────────────────────
//
// IMPLICIT MULTIPLICATION is legal: `15exp(-x)` and `4.9(t^2)` mean multiplication.
// This is unambiguous ONLY because the language is first-order. Application is always
// written with parentheses, `f(a, b)`, so juxtaposition can have no other meaning.
//
// Adding curried application (`f a b` as a call) would make `15exp(x)` ambiguous and
// break every program that relies on the shorthand. Do not add it.
// ─────────────────────────────────────────────────────────────────────────────

grammar MovebyLang

entry Program:
    (declarations+=Declaration)*;

Declaration:
    DynamicDecl | UsingDecl | ImportDecl | MoveDecl | FunDecl | FieldDecl | ObjectDecl
    | WhenDecl;

// An override of one or more outputs while its condition holds. The compiler folds every
// block that targets one output into that output's leaf, as nested `if`: the last block in
// the file is the outermost, so it wins where two conditions both hold.
WhenDecl:
    'WHEN' condition=Expression '{' targets+=WhenTarget (',' targets+=WhenTarget)* '}';

// A target names an output: an object's property as `object.property`, or a field by its
// bare name.
WhenTarget:
    name=ID ('.' property=ID)? '=' value=Expression;

// A named result. One leaf function per output; the result record carries it under `name`.
FieldDecl:
    'out' 'field' name=ID '=' value=Expression;

// A named result that is a record of numeric properties. One leaf per property, named
// `name.property`. The kind says what the object is: a call names its kind and carries
// arguments the language does not check — a literal, or the path of a `using` leaf whose
// value the kind binds.
ObjectDecl:
    'object' name=ID '=' kind=CallKind '{' properties+=ObjectProperty
    (',' properties+=ObjectProperty)* '}';

ObjectProperty:
    name=ID '=' value=Expression;

CallKind:
    name=ID '(' (args+=KindArg (',' args+=KindArg)*)? ')';

// A call-kind argument is a NUMBER or a STRING literal, or the path of a declared `using`
// leaf: `image(moveby.asset.tree)`. `-1` is not a literal, so `cell(-1)` does not parse —
// the minus would need an expression, and kinds take none.
KindArg:
    value=NUMBER | value=STRING | path+=ID ('.' path+=ID)*;

// The record the host supplies every frame, declared once. The declaration holds members,
// and a member is a bare leaf or a named group that holds members to any depth. Leaf order
// is the wire order, depth first: the host writes one slot per leaf in this order, and
// `LoadInput(i)` reads the i-th.
DynamicDecl:
    'dynamic' '{' fields+=InputField (',' fields+=InputField)* '}';

// One member of an input declaration. A group holds at least one member; the compiler
// rejects the empty form.
InputField:
    name=ID (group=InputGroup)?;

InputGroup:
    '{' fields+=InputField (',' fields+=InputField)* '}';

// The values the host supplies once, at init. They are appended to the input record after
// the dynamic inputs, so a read costs the same `LoadState` a dynamic input costs. Members
// follow the same shape as `dynamic`: leaves and groups, to any depth.
UsingDecl:
    'using' '{' fields+=InputField (',' fields+=InputField)* '}';

// Take named functions from another file. There is no `export`: every top-level
// function is importable. `as` renames one name in the importing file, so two files
// whose functions share a name can both be imported.
ImportDecl:
    'import' '{' names+=ImportName (',' names+=ImportName)* '}' 'from' path=STRING;

// One name an import brings: the name the exporting file declares, and the name it
// carries in the importing file when `as` renames it.
ImportName:
    name=ID ('as' alias=ID)?;

// Instantiate another file: its outputs become outputs of this program, in place of this
// line. With `as`, the name and a dot stand before each of their keys, and the parent reads
// them by that path. The compiler expands it, so the bytecode holds one flat program.
MoveDecl:
    'move' path=STRING ('as' name=ID)?
    ('with' '{' bindings+=WithBinding (',' bindings+=WithBinding)* '}')?;

// What a `move` gives one `using` input, or one group of them, of the file it moves. With a
// value it sets the input. Without one it passes this file's input of the same path.
WithBinding:
    path+=ID ('.' path+=ID)* ('=' value=Expression)?;

// A named function. Zero parameters is the normal shape for an entry point.
//
// Parameters are written bare and juxtaposed, which does NOT make the language curried:
// this is declaration syntax, and a call site always uses parentheses.
FunDecl:
    'let' name=ID (params+=Param)* '=' body=Expression;

Param:
    name=ID;

Expression:
    LetIn;

// A local binding. Scoped to `body`, so it is never evaluated on a path that does not
// reach it — which is why the binding sits inside the branch arm that uses it.
LetIn infers Expression:
    {infer LetIn} 'let' name=ID '=' value=Expression 'in' body=Expression
    | Interpolate;

// As the input moves from `inputStart` to `inputEnd`, the value moves from `outputStart` to
// `outputEnd`, and holds at each end. The right edge reaches as far as it can, like `if`.
// Each bound is `Additive`, so a comparison or a nested `interpolate` needs parentheses.
//
// The curve is an `ID`, not a keyword: the compiler checks it, and `stiff` stays a legal name.
// It is bracketed because `(gentle)` after a bound would already mean a product or a call.
// `]` closes the form, so nothing can follow it without parentheses.
Interpolate infers Expression:
    {infer Interpolate} 'interpolate' input=Additive ':'
    inputStart=Additive '..' inputEnd=Additive '->'
    outputStart=Additive '..' outputEnd=Additive
    ('[' curve=ID ']')?
    | IfElse;

// `else` is mandatory. A branch with no `else` could produce no value.
IfElse infers Expression:
    {infer IfElse} 'if' condition=Expression 'then' whenTrue=Expression 'else' whenFalse=Expression
    | Comparison;

// Non-associative: `a < b < c` is rejected rather than silently grouped.
Comparison infers Expression:
    Additive ({infer Binary.left=current} operator=('<=' | '>=' | '==' | '<' | '>') right=Additive)?;

Additive infers Expression:
    Multiplicative ({infer Binary.left=current} operator=('+' | '-') right=Multiplicative)*;

Multiplicative infers Expression:
    Power ({infer Binary.left=current} operator=('*' | '/' | '%') right=Power)*;

// Right-associative, so `2^3^2` is `2^(3^2)`.
Power infers Expression:
    Unary ({infer Binary.left=current} operator='^' right=Power)?;

Unary infers Expression:
    {infer Negate} '-' operand=Unary
    | Juxtaposition;

// Implicit multiplication. See the header: sound only because the language is first-order.
Juxtaposition infers Expression:
    Primary ({infer ImplicitMul.left=current} right=Primary)*;

Primary infers Expression:
    {infer Delta} 'delta' operand=Primary
    | {infer Call} callee=ID '(' (args+=Expression (',' args+=Expression)*)? ')'
    | {infer NumberLiteral} value=NUMBER
    | {infer Ref} name=ID ('.' sub+=ID)*
    | '(' Expression ')';

hidden terminal WS: /\s+/;
hidden terminal ML_COMMENT: /\/\*[\s\S]*?\*\//;
hidden terminal SL_COMMENT: /\/\/[^\n\r]*/;

terminal NUMBER returns number: /[0-9]+(\.[0-9]+)?/;
terminal ID: /[_a-zA-Z][\w_]*/;
terminal STRING: /"[^"]*"|'[^']*'/;

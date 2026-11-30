// The types of the reference port, for the TypeScript proof beside it.

/** One run of `__rem_pio2_large` for one input. */
export interface RemPio2Result {
    /** The quadrant, `n & 7`. */
    n: number;
    /** The remainder `y[0]`. */
    y: number;
    /** The passes from `recompute:`, the first one included. */
    recomputeCount: number;
    /** The `k` of each recompute: the terms it added. */
    ks: number[];
    /** The final `jz`. */
    jz: number;
    /** The final `q0`. */
    q0: number;
    /** Whether the chop of zero terms ran. */
    chopped: boolean;
    /** Whether the 24-bit break of `z` ran. */
    broke: boolean;
}

export function remPio2Large(tx: number, e0: number): RemPio2Result;

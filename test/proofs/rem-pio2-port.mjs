// A reference port of musl's `__rem_pio2_large` for one `f32` input (nx = 1, prec = 0),
// line for line from the C, with its `goto recompute` kept as a loop. It exists only for
// the proofs beside it: `rem-pio2-recompute.mjs` counts the passes over every large-path
// input, and `rem-pio2-list.mts` holds the list in `src/math.ts` against it.

const ipio2 = new Int32Array(
    (
        'A2F983 6E4E44 1529FC 2757D1 F534DD C0DB62 95993C 439041 FE5163 ABDEBB C561B7 246E3A ' +
        '424DD2 E00649 2EEA09 D1921C FE1DEB 1CB129 A73EE8 8235F5 2EBB44 84E99C 7026B4 5F7E41 ' +
        '3991D6 398353 39F49C 845F8B BDF928 3B1FF8 97FFDE 05980F EF2F11 8B5A0A 6D1F6D 367ECF ' +
        '27CB09 B74F46 3F669E 5FEA2D 7527BA C7EBE5 F17B3D 0739F7 8A5292 EA6BFB 5FB11F 8D5D08 ' +
        '560330 46FC7B 6BABF0 CFBC20 9AF436 1DA9E3 91615E E61B08 659985 5F14A0 68408D FFD880 ' +
        '4D7327 310606 1556CA 73A8C9'
    )
        .split(/\s+/)
        .map((hex) => Number.parseInt(hex, 16)),
);
if (ipio2.length !== 64 || ipio2[0] !== 0xa2f983) {
    throw new Error(`the ipio2 table is wrong: ${ipio2.length} entries`);
}
const PIo2 = new Float64Array([
    1.57079625129699707031e00, 7.54978941586159635335e-08, 5.39030252995776476554e-15,
    3.28200341580791294123e-22, 1.27065575308067607349e-29, 1.22933308981111328932e-36,
    2.73370053816464559624e-44, 2.16741683877804819444e-51,
]);

export function remPio2Large(tx, e0) {
    const jk = 3;
    const jx = 0;
    let recomputeCount = 0;
    const ks = [];
    let jv = Math.trunc((e0 - 3) / 24);
    if (jv < 0) jv = 0;
    let q0 = e0 - 24 * (jv + 1);
    const f = new Float64Array(jk + 32);
    for (let i = 0; i <= jk; i++) {
        const j = jv - jx + i;
        f[i] = j < 0 ? 0.0 : ipio2[j];
    }
    const q = new Float64Array(jk + 32);
    for (let i = 0; i <= jk; i++) q[i] = tx * f[i];
    let jz = jk;
    const iq = new Int32Array(jk + 32);
    let z;
    let n = 0;
    let ih = 0;
    for (;;) {
        recomputeCount++;
        z = q[jz];
        for (let i = 0, j = jz; j > 0; i++, j--) {
            const fw = Math.trunc(5.960464477539063e-8 * z);
            iq[i] = z - 16777216 * fw;
            z = q[j - 1] + fw;
        }
        z = z * Math.pow(2, q0);
        z -= 8.0 * Math.floor(z * 0.125);
        n = Math.trunc(z);
        z -= n;
        ih = 0;
        if (q0 > 0) {
            const i = iq[jz - 1] >>> (24 - q0);
            n += i;
            iq[jz - 1] -= i << (24 - q0);
            ih = iq[jz - 1] >>> (23 - q0);
        } else if (q0 === 0) {
            ih = iq[jz - 1] >>> 23;
        } else if (z >= 0.5) {
            ih = 2;
        }
        if (ih > 0) {
            n += 1;
            let carry = 0;
            for (let i = 0; i < jz; i++) {
                const j = iq[i];
                if (carry === 0) {
                    if (j !== 0) {
                        carry = 1;
                        iq[i] = 0x1000000 - j;
                    }
                } else {
                    iq[i] = 0xffffff - j;
                }
            }
            if (q0 > 0) {
                if (q0 === 1) iq[jz - 1] &= 0x7fffff;
                else if (q0 === 2) iq[jz - 1] &= 0x3fffff;
            }
            if (ih === 2) {
                z = 1.0 - z;
                if (carry !== 0) z -= Math.pow(2, q0);
            }
        }
        if (z === 0.0) {
            let j = 0;
            for (let i = jz - 1; i >= jk; i--) j |= iq[i];
            if (j === 0) {
                let k = 1;
                while (iq[jk - k] === 0) k++;
                ks.push(k);
                for (let i = jz + 1; i <= jz + k; i++) {
                    f[jx + i] = ipio2[jv + i];
                    q[i] = tx * f[jx + i];
                }
                jz += k;
                continue;
            }
        }
        break;
    }
    let chopped = false;
    let broke = false;
    if (z === 0.0) {
        chopped = true;
        jz -= 1;
        q0 -= 24;
        while (iq[jz] === 0) {
            jz--;
            q0 -= 24;
        }
    } else {
        z = z * Math.pow(2, -q0);
        if (z >= 16777216) {
            broke = true;
            const fw = Math.trunc(5.960464477539063e-8 * z);
            iq[jz] = z - 16777216 * fw;
            jz += 1;
            q0 += 24;
            iq[jz] = fw;
        } else {
            iq[jz] = z;
        }
    }
    let fw = Math.pow(2, q0);
    for (let i = jz; i >= 0; i--) {
        q[i] = fw * iq[i];
        fw *= 5.960464477539063e-8;
    }
    const fq = new Float64Array(jz + 2);
    for (let i = jz; i >= 0; i--) {
        let sum = 0.0;
        for (let k = 0; k <= jk && k <= jz - i; k++) sum += PIo2[k] * q[i + k];
        fq[jz - i] = sum;
    }
    let y = 0.0;
    for (let i = jz; i >= 0; i--) y += fq[i];
    // musl: `y[0] = ih==0 ? fw : -fw`, the sign side of the 1−q trick.
    return { n: n & 7, y: ih === 0 ? y : -y, recomputeCount, ks, jz, q0, chopped, broke };
}

/**
 * X-RAY ENGINE – a two-dimensional toy crystal
 * ============================================
 * Flat "molecules" of Gaussian atoms in a square unit cell of edge a (Å), plane group p1.
 *
 *   structure factor   F(h,k) = Σ_j w_j · exp(−B_j s²/4) · exp(2πi (h x_j + k y_j)),   s² = (h² + k²)/a²
 *   density            ρ(x,y) = (1/a²) Σ_hk F(h,k) · exp(−2πi (h x + k y))
 *
 * x, y are fractional coordinates, w the weight of an atom (its electrons: C 6, N 7, O 8),
 * B its displacement parameter (Å²). d = 1/s is the resolution of a reflection.
 * Friedel's law F(−h,−k) = F(h,k)* holds, so only half of the reflections are kept (h > 0, or h = 0 and k > 0).
 *
 * No DOM. Used by xrayViews.js / xrayController.js.
 */
const XrayEngine = (() => {
    const TAU = 2 * Math.PI;
    const WEIGHT = { C: 6, N: 7, O: 8, S: 16 };

    /** Small seeded generator (mulberry32) with a normal deviate. */
    class Rng {
        constructor(seed) { this.s = (seed >>> 0) || 1; }
        next() { let t = (this.s += 0x6D2B79F5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
        normal() { let u = 0; while (u < 1e-12) u = this.next(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * this.next()); }
        int(n) { return Math.floor(this.next() * n); }
    }

    // ---------------------------------------------------------------- molecules (Å, flat)
    const hexagon = (cx, cy, r, rot) => [0, 1, 2, 3, 4, 5].map(i => [cx + r * Math.cos(rot + i * Math.PI / 3), cy + r * Math.sin(rot + i * Math.PI / 3)]);
    const ring = n => Array.from({ length: n }, (_, i) => [i, (i + 1) % n]);
    const MOLECULES = {
        // tryptophan drawn flat: indole (benzene fused with a five-membered ring holding N), Cβ, Cα, amino N, carboxylate
        trp: {
            name: 'tryptophan',
            atoms: [
                ['C', 1.212, 0.700], ['C', 0, 1.400], ['C', -1.212, 0.700], ['C', -1.212, -0.700], ['C', 0, -1.400], ['C', 1.212, -0.700],
                ['C', 2.543, 1.133], ['C', 3.366, 0], ['N', 2.543, -1.133],
                ['C', 3.007, 2.560], ['C', 4.503, 2.878], ['N', 4.957, 4.276], ['C', 5.527, 1.741], ['O', 6.750, 2.001], ['O', 5.913, 0.552]
            ],
            bonds: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [0, 6], [6, 7], [7, 8], [8, 5], [6, 9], [9, 10], [10, 11], [10, 12], [12, 13], [12, 14]],
            names: ['Cδ2', 'Cε3', 'Cζ3', 'Cη2', 'Cζ2', 'Cε2', 'Cγ', 'Cδ1', 'Nε1', 'Cβ', 'Cα', 'N', 'C', 'O', 'OXT'],
            flexible: [13, 14],          // the carboxylate oxygens move more (higher B)
            related: [11, 13, 14]        // atoms that the "related model" lacks
        },
        // a six-ring with three arms and a separate pair of atoms: looks nothing like tryptophan
        star: {
            name: 'three-armed ring',
            atoms: hexagon(0, 0, 1.4, Math.PI / 2).map(p => ['C', p[0], p[1]])
                .concat([0, 2, 4].map(i => { const p = hexagon(0, 0, 2.9, Math.PI / 2)[i]; return ['O', p[0], p[1]]; }))
                .concat([['N', 4.6, 2.2], ['O', 5.8, 2.9]]),
            bonds: ring(6).concat([[0, 6], [2, 7], [4, 8], [9, 10]]), flexible: [], related: []
        },
        benzene: { name: 'six-membered ring', atoms: hexagon(0, 0, 1.4, 0).map(p => ['C', p[0], p[1]]), bonds: ring(6), flexible: [], related: [] },
        pair: { name: 'two atoms', atoms: [['C', -1.5, -0.4], ['O', 1.5, 0.4]], bonds: [[0, 1]], flexible: [], related: [] },
        single: { name: 'one atom', atoms: [['C', 0, 0]], bonds: [], flexible: [], related: [] }
    };

    /**
     * A molecule centred in a cell of edge a and turned by rot degrees.
     * Returns atoms [{ el, x, y (fractional), w, bs (B scale), name }] and the bond list.
     */
    function placeInCell(id, a, rot) {
        const m = MOLECULES[id], th = (rot || 0) * Math.PI / 180, c = Math.cos(th), s = Math.sin(th);
        let cx = 0, cy = 0;
        for (const [, x, y] of m.atoms) { cx += x; cy += y; }
        cx /= m.atoms.length; cy /= m.atoms.length;
        const atoms = m.atoms.map(([el, x, y], i) => {
            const dx = x - cx, dy = y - cy;
            return { el, x: 0.5 + (dx * c - dy * s) / a, y: 0.5 + (dx * s + dy * c) / a, w: WEIGHT[el], bs: m.flexible.includes(i) ? 2.2 : 1, name: m.names ? m.names[i] : el };
        });
        return { id, name: m.name, atoms, bonds: m.bonds, related: m.related };
    }

    // ---------------------------------------------------------------- reflections and structure factors
    /** Unique reflections (one of each Friedel pair) with resolution d ≥ dmin, sorted from low to high angle. */
    function reflections(a, dmin) {
        const hmax = Math.floor(a / dmin + 1e-9), lim = (a / dmin) * (a / dmin) + 1e-9, out = [];
        for (let h = 0; h <= hmax; h++) for (let k = -hmax; k <= hmax; k++) {
            if (h === 0 && k <= 0) continue;
            const q = h * h + k * k;
            if (q > lim) continue;
            out.push({ h, k, s2: q / (a * a), d: a / Math.sqrt(q) });
        }
        out.sort((p, q) => p.s2 - q.s2 || p.h - q.h || p.k - q.k);
        return out;
    }

    /** Structure factors of a set of atoms for the listed reflections. B: overall displacement parameter (Å²). */
    function structureFactors(atoms, refl, B) {
        const n = refl.length, re = new Float64Array(n), im = new Float64Array(n);
        for (let r = 0; r < n; r++) {
            const { h, k, s2 } = refl[r];
            let sr = 0, si = 0;
            for (const at of atoms) {
                const g = at.w * Math.exp(-B * (at.bs || 1) * s2 / 4), ph = TAU * (h * at.x + k * at.y);
                sr += g * Math.cos(ph); si += g * Math.sin(ph);
            }
            re[r] = sr; im[r] = si;
        }
        return { re, im };
    }
    const amplitudes = F => { const a = new Float64Array(F.re.length); for (let i = 0; i < a.length; i++) a[i] = Math.hypot(F.re[i], F.im[i]); return a; };
    const phases = F => { const p = new Float64Array(F.re.length); for (let i = 0; i < p.length; i++) p[i] = Math.atan2(F.im[i], F.re[i]); return p; };
    const fromPolar = (amp, ph) => { const re = new Float64Array(amp.length), im = new Float64Array(amp.length); for (let i = 0; i < amp.length; i++) { re[i] = amp[i] * Math.cos(ph[i]); im[i] = amp[i] * Math.sin(ph[i]); } return { re, im }; };
    const f000 = atoms => atoms.reduce((s, at) => s + at.w, 0);

    // ---------------------------------------------------------------- Fourier synthesis
    function fft1(re, im, n) {                       // in place, n a power of two, forward (exp −)
        for (let i = 1, j = 0; i < n; i++) {
            let bit = n >> 1;
            for (; j & bit; bit >>= 1) j ^= bit;
            j ^= bit;
            if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
        }
        for (let len = 2; len <= n; len <<= 1) {
            const ang = -TAU / len, wr = Math.cos(ang), wi = Math.sin(ang);
            for (let i = 0; i < n; i += len) {
                let cr = 1, ci = 0;
                for (let j = 0; j < len / 2; j++) {
                    const ur = re[i + j], ui = im[i + j], k = i + j + len / 2;
                    const vr = re[k] * cr - im[k] * ci, vi = re[k] * ci + im[k] * cr;
                    re[i + j] = ur + vr; im[i + j] = ui + vi; re[k] = ur - vr; im[k] = ui - vi;
                    const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
                }
            }
        }
    }

    /**
     * Density map on an N × N grid (N a power of two, larger than twice the highest index).
     * map[iy * N + ix] is the density at x = ix/N, y = iy/N, in electrons per Å² when F is on the scale of the atoms.
     * F000 is the mean level (the number of electrons in the cell); pass 0 for a difference map.
     */
    function synthesize(refl, F, F000, a, N) {
        const re = new Float64Array(N * N), im = new Float64Array(N * N);
        re[0] = F000 || 0;
        for (let r = 0; r < refl.length; r++) {
            const { h, k } = refl[r], hp = (h + N) % N, kp = (k + N) % N, hm = (N - h) % N, km = (N - k) % N;
            re[kp * N + hp] = F.re[r]; im[kp * N + hp] = F.im[r];
            re[km * N + hm] = F.re[r]; im[km * N + hm] = -F.im[r];
        }
        const tr = new Float64Array(N), ti = new Float64Array(N);
        for (let row = 0; row < N; row++) {                         // along h (x)
            const o = row * N;
            for (let i = 0; i < N; i++) { tr[i] = re[o + i]; ti[i] = im[o + i]; }
            fft1(tr, ti, N);
            for (let i = 0; i < N; i++) { re[o + i] = tr[i]; im[o + i] = ti[i]; }
        }
        const map = new Float32Array(N * N), area = a * a;
        for (let col = 0; col < N; col++) {                         // along k (y)
            for (let i = 0; i < N; i++) { tr[i] = re[i * N + col]; ti[i] = im[i * N + col]; }
            fft1(tr, ti, N);
            for (let i = 0; i < N; i++) map[i * N + col] = tr[i] / area;
        }
        return map;
    }

    function mapStats(map) {
        let s = 0, s2 = 0, mx = -Infinity, mn = Infinity;
        for (let i = 0; i < map.length; i++) { const v = map[i]; s += v; s2 += v * v; if (v > mx) mx = v; if (v < mn) mn = v; }
        const mean = s / map.length;
        return { mean, sigma: Math.sqrt(Math.max(0, s2 / map.length - mean * mean)), max: mx, min: mn };
    }
    /** Correlation coefficient of two maps on the same grid. */
    function correlation(p, q) {
        const A = mapStats(p), B = mapStats(q);
        let s = 0;
        for (let i = 0; i < p.length; i++) s += (p[i] - A.mean) * (q[i] - B.mean);
        return s / (p.length * (A.sigma * B.sigma || 1));
    }

    /** Local maxima of a map above `floor`, strongest first: [{ x, y (fractional), v }]. */
    function peaks(map, N, floor) {
        const out = [], at = (ix, iy) => map[((iy + N) % N) * N + ((ix + N) % N)];
        for (let iy = 0; iy < N; iy++) for (let ix = 0; ix < N; ix++) {
            const v = map[iy * N + ix];
            if (v <= floor) continue;
            let top = true;
            for (let dy = -1; dy <= 1 && top; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && at(ix + dx, iy + dy) > v) { top = false; break; }
            if (!top) continue;
            // parabolic refinement of the position
            const fx = (at(ix + 1, iy) - at(ix - 1, iy)) / (2 * (2 * v - at(ix + 1, iy) - at(ix - 1, iy)) || 1);
            const fy = (at(ix, iy + 1) - at(ix, iy - 1)) / (2 * (2 * v - at(ix, iy + 1) - at(ix, iy - 1)) || 1);
            out.push({ x: (ix + Math.max(-0.5, Math.min(0.5, fx))) / N, y: (iy + Math.max(-0.5, Math.min(0.5, fy))) / N, v });
        }
        out.sort((p, q) => q.v - p.v);
        return out;
    }

    /** Shortest distance (Å) between two fractional points in the periodic cell. */
    function distance(p, q, a) {
        let dx = p.x - q.x, dy = p.y - q.y;
        dx -= Math.round(dx); dy -= Math.round(dy);
        return a * Math.hypot(dx, dy);
    }

    // ---------------------------------------------------------------- the experiment
    /**
     * "Measure" a crystal: amplitudes of the true structure factors plus Gaussian noise
     * (sigma = noise × mean amplitude, in both the real and the imaginary part), and a random free set.
     */
    function observe(Ftrue, noise, freeFraction, seed) {
        const n = Ftrue.re.length, rng = new Rng(seed), amp = new Float64Array(n), free = new Uint8Array(n);
        let mean = 0;
        for (let i = 0; i < n; i++) mean += Math.hypot(Ftrue.re[i], Ftrue.im[i]);
        mean /= n || 1;
        const sd = noise * mean / Math.SQRT2;
        for (let i = 0; i < n; i++) amp[i] = Math.hypot(Ftrue.re[i] + sd * rng.normal(), Ftrue.im[i] + sd * rng.normal());
        const order = Array.from({ length: n }, (_, i) => i);
        for (let i = n - 1; i > 0; i--) { const j = rng.int(i + 1), t = order[i]; order[i] = order[j]; order[j] = t; }
        const nFree = Math.max(n >= 20 ? 2 : 0, Math.round(freeFraction * n));
        for (let i = 0; i < nFree; i++) free[order[i]] = 1;
        return { amp, free, nFree, sigma: sd * Math.SQRT2 };
    }

    /**
     * R factors of a model against observed amplitudes. The scale k is fitted on the working set only.
     * R = Σ | Fo − k·Fc | / Σ Fo, over the working reflections (R_work) and over the free ones (R_free).
     */
    function rFactors(Fo, Fc, free) {
        const n = Fo.length, A = amplitudes(Fc);
        let sAB = 0, sBB = 0;
        for (let i = 0; i < n; i++) if (!free[i]) { sAB += Fo[i] * A[i]; sBB += A[i] * A[i]; }
        const k = sBB > 0 ? sAB / sBB : 0;
        let nw = 0, dw = 0, nf = 0, df = 0;
        for (let i = 0; i < n; i++) {
            const e = Math.abs(Fo[i] - k * A[i]);
            if (free[i]) { nf += e; df += Fo[i]; } else { nw += e; dw += Fo[i]; }
        }
        return { rwork: dw ? nw / dw : NaN, rfree: df ? nf / df : NaN, k };
    }

    /**
     * Coefficients for the usual maps, all with the phases of the model:
     *   '2fofc' : (2·Fo − k·Fc)   – the map one builds into
     *   'fofc'  : (Fo − k·Fc)     – difference map: positive where the model lacks atoms, negative where it has too much
     *   'fo'    : Fo
     *   'fc'    : k·Fc            – what the model alone looks like
     * Free reflections are left out of the maps ("mask"), so the free set stays a fair test.
     */
    function mapCoefficients(kind, Fo, Fc, free, k) {
        const n = Fo.length, re = new Float64Array(n), im = new Float64Array(n);
        for (let i = 0; i < n; i++) {
            if (free && free[i]) continue;
            const A = Math.hypot(Fc.re[i], Fc.im[i]);
            if (A < 1e-12) continue;
            const m = kind === '2fofc' ? 2 * Fo[i] - k * A : kind === 'fofc' ? Fo[i] - k * A : kind === 'fo' ? Fo[i] : k * A;
            re[i] = m * Fc.re[i] / A / (k || 1); im[i] = m * Fc.im[i] / A / (k || 1);
        }
        return { re, im };
    }

    /**
     * Least-squares target on the working set, T = Σ (Fo − k·|Fc|)², and its gradient with respect to
     * the position (Å) and the weight of every atom. k is refitted, then held fixed for the gradient.
     */
    function target(atoms, refl, Fo, free, B, a, wantGradient) {
        const Fc = structureFactors(atoms, refl, B), n = refl.length, A = amplitudes(Fc);
        let sAB = 0, sBB = 0;
        for (let i = 0; i < n; i++) if (!free[i]) { sAB += Fo[i] * A[i]; sBB += A[i] * A[i]; }
        const k = sBB > 0 ? sAB / sBB : 0;
        let T = 0;
        for (let i = 0; i < n; i++) if (!free[i]) { const e = Fo[i] - k * A[i]; T += e * e; }
        if (!wantGradient) return { T, k, Fc };
        const gx = new Float64Array(atoms.length), gy = new Float64Array(atoms.length), gw = new Float64Array(atoms.length);
        for (let i = 0; i < n; i++) {
            if (free[i] || A[i] < 1e-12) continue;
            const { h, k: kk, s2 } = refl[i], c = -2 * k * (Fo[i] - k * A[i]) / A[i];
            for (let j = 0; j < atoms.length; j++) {
                const at = atoms[j], g = Math.exp(-B * (at.bs || 1) * s2 / 4), ph = TAU * (h * at.x + kk * at.y);
                const er = Math.cos(ph), ei = Math.sin(ph);
                const dot = Fc.re[i] * er + Fc.im[i] * ei;            // Re(Fc* · e)
                const crs = Fc.re[i] * ei - Fc.im[i] * er;            // Im(Fc* · e)
                gw[j] += c * g * dot;
                gx[j] += c * (-TAU * h / a) * at.w * g * crs;
                gy[j] += c * (-TAU * kk / a) * at.w * g * crs;
            }
        }
        return { T, k, Fc, gx, gy, gw };
    }

    /**
     * A few cycles of steepest descent with a backtracking step. Changes the atoms in place.
     * opts: { cycles, weights (refine the weights too), maxShift (Å per cycle) }. Returns the final target.
     */
    function refine(atoms, refl, Fo, free, B, a, opts) {
        const o = Object.assign({ cycles: 10, weights: true, maxShift: 0.15 }, opts);
        let cur = target(atoms, refl, Fo, free, B, a, true);
        let step = o.step || 1;
        for (let c = 0; c < o.cycles && atoms.length; c++) {
            // scale the gradient so that the largest shift is `maxShift` Å (and at most 1 electron in weight) at step = 1
            let gmax = 1e-30, wmax = 1e-30;
            for (let j = 0; j < atoms.length; j++) { gmax = Math.max(gmax, Math.hypot(cur.gx[j], cur.gy[j])); wmax = Math.max(wmax, Math.abs(cur.gw[j])); }
            const saved = atoms.map(at => [at.x, at.y, at.w]);
            let ok = false;
            for (let tries = 0; tries < 8; tries++) {
                for (let j = 0; j < atoms.length; j++) {
                    const at = atoms[j];
                    at.x = saved[j][0] - step * o.maxShift * cur.gx[j] / gmax / a;
                    at.y = saved[j][1] - step * o.maxShift * cur.gy[j] / gmax / a;
                    at.x -= Math.floor(at.x); at.y -= Math.floor(at.y);
                    if (o.weights) at.w = Math.max(1, Math.min(20, saved[j][2] - step * 0.6 * cur.gw[j] / wmax));
                }
                const nxt = target(atoms, refl, Fo, free, B, a, true);
                if (nxt.T < cur.T) { cur = nxt; ok = true; step = Math.min(1, step * 1.3); break; }
                step *= 0.5;
            }
            if (!ok) { for (let j = 0; j < atoms.length; j++) { atoms[j].x = saved[j][0]; atoms[j].y = saved[j][1]; atoms[j].w = saved[j][2]; } break; }
        }
        return { T: cur.T, step };
    }

    /**
     * Which atoms of a model sit on real atoms? Greedy matching within `tol` Å.
     * Returns { matched (number of true atoms found), extra (model atoms on nothing), missing, pairs: model index → true index or -1 }.
     */
    function compareWithTruth(model, truth, a, tol) {
        const cand = [];
        model.forEach((m, i) => truth.forEach((t, j) => { const d = distance(m, t, a); if (d <= tol) cand.push([d, i, j]); }));
        cand.sort((p, q) => p[0] - q[0]);
        const pairs = new Array(model.length).fill(-1), used = new Set();
        for (const [, i, j] of cand) if (pairs[i] < 0 && !used.has(j)) { pairs[i] = j; used.add(j); }
        return { matched: used.size, extra: pairs.filter(p => p < 0).length, missing: truth.length - used.size, pairs };
    }

    // ---------------------------------------------------------------- a crystal of finite size
    /**
     * Diffracted intensity of n × n unit cells, sampled between the reciprocal-lattice points:
     * I(q) = |F_molecule(q)|² · [sin(π n h)/sin(π h)]² · [sin(π n k)/sin(π k)]², h and k now real numbers.
     * Returns { size, hmax, os, data } with data[(iy) * size + ix] for h = -hmax + ix/os, k = -hmax + iy/os,
     * normalised so that a perfect lattice point has the value |F|²/F000².
     */
    function finiteCrystal(atoms, a, n, hmax, os, B) {
        const size = 2 * hmax * os + 1, data = new Float32Array(size * size), F0 = f000(atoms) || 1;
        const lau = new Float64Array(size);                      // interference function along one axis, normalised to 1 at integers
        for (let i = 0; i < size; i++) {
            const h = -hmax + i / os, den = Math.sin(Math.PI * h);
            const v = Math.abs(den) < 1e-9 ? 1 : Math.sin(Math.PI * n * h) / (n * den);
            lau[i] = v * v;
        }
        for (let iy = 0; iy < size; iy++) {
            const k = -hmax + iy / os;
            for (let ix = 0; ix < size; ix++) {
                const h = -hmax + ix / os, s2 = (h * h + k * k) / (a * a);
                let sr = 0, si = 0;
                for (const at of atoms) {
                    const g = at.w * Math.exp(-B * (at.bs || 1) * s2 / 4), ph = TAU * (h * at.x + k * at.y);
                    sr += g * Math.cos(ph); si += g * Math.sin(ph);
                }
                data[iy * size + ix] = (sr * sr + si * si) / (F0 * F0) * lau[ix] * lau[iy];
            }
        }
        return { size, hmax, os, data };
    }

    return {
        Rng, WEIGHT, MOLECULES, placeInCell, reflections, structureFactors, amplitudes, phases, fromPolar, f000,
        synthesize, mapStats, correlation, peaks, distance, observe, rFactors, mapCoefficients, target, refine,
        compareWithTruth, finiteCrystal
    };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = XrayEngine;

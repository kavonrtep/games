/**
 * RAMACHANDRAN ENGINE
 * ===================
 * A peptide fragment built from internal coordinates for any (phi, psi), and the
 * hard-sphere contact test of Ramachandran, Ramakrishnan & Sasisekharan (1963).
 *
 * Fragment (as in the classic "two linked peptide units"):
 *     Ca(i-1) - C(i-1)(=O) - N(H) - Ca(Ha, R) - C(=O) - N(i+1)(H) - Ca(i+1)
 * R = CH3 (Ala), H (Gly) or the pyrrolidine ring closed on N (Pro).
 * Both peptide bonds are trans and planar (omega = 180°).
 *
 * No DOM. All angles in degrees, all distances in Å.
 */
const RamaEngine = (() => {
    const RAD = Math.PI / 180;

    // ---- vectors
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const len = a => Math.sqrt(dot(a, a));
    const unit = a => mul(a, 1 / (len(a) || 1));
    const dist = (a, b) => len(sub(a, b));

    /** Signed dihedral angle a-b-c-d (IUPAC: 0 = cis, 180 = trans, clockwise positive). */
    function dihedral(a, b, c, d) {
        const b0 = sub(a, b), b1 = unit(sub(c, b)), b2 = sub(d, c);
        const v = sub(b0, mul(b1, dot(b0, b1))), w = sub(b2, mul(b1, dot(b2, b1)));
        return Math.atan2(dot(cross(b1, v), w), dot(v, w)) / RAD;
    }

    /** Point d with |cd| = bond, angle(b,c,d) = angle, dihedral(a,b,c,d) = torsion. */
    function place(a, b, c, bond, angle, torsion) {
        const bc = unit(sub(c, b));
        const n = unit(cross(sub(b, a), bc));
        const m = cross(n, bc);
        const th = angle * RAD, ph = torsion * RAD;
        const x = -bond * Math.cos(th), y = bond * Math.sin(th) * Math.cos(ph), z = bond * Math.sin(th) * Math.sin(ph);
        return [c[0] + bc[0] * x + m[0] * y + n[0] * z, c[1] + bc[1] * x + m[1] * y + n[1] * z, c[2] + bc[2] * x + m[2] * y + n[2] * z];
    }

    /** The two tetrahedral positions on a centre that already has neighbours p and q. Returns [plus, minus] (± the normal (p-c)×(q-c)). */
    function tetra(c, p, q, bond) {
        const up = unit(sub(p, c)), uq = unit(sub(q, c));
        const bis = unit(mul(add(up, uq), -1)), nrm = unit(cross(up, uq));
        const t = 54.75 * RAD;
        const h = s => add(c, mul(add(mul(bis, Math.cos(t)), mul(nrm, s * Math.sin(t))), bond));
        return [h(1), h(-1)];
    }

    // ---- standard geometry (Pauling–Corey dimensions used by Ramachandran et al.; tau = 110°)
    const GEOM = {
        N_CA: 1.47, CA_C: 1.53, C_N: 1.32, C_O: 1.24, N_H: 1.00, CA_CB: 1.54, C_H: 1.09, CA_HA: 1.00, CC_RING: 1.50,
        CA_C_N: 114, CA_C_O: 121, C_N_CA: 123, C_N_H: 123, TAU: 110, C_N_CD: 125
    };

    // van der Waals radii (Bondi), for display only; the contact test uses the pair table below
    const VDW = { C: 1.70, N: 1.55, O: 1.52, H: 1.20 };
    // "contact radii": two spheres of these sizes touch at about the normally allowed distance of the table below
    const CONTACT = { C: 1.50, N: 1.40, O: 1.35, H: 1.00 };

    // Minimum contact distances: [normally allowed, outer limit] (Ramachandran & Sasisekharan 1968, Table VI)
    const LIMITS = {
        'C-C': [3.0, 2.9], 'C-N': [2.9, 2.8], 'C-O': [2.8, 2.7], 'C-H': [2.4, 2.2],
        'N-N': [2.7, 2.6], 'N-O': [2.7, 2.6], 'H-N': [2.4, 2.2],
        'O-O': [2.7, 2.6], 'H-O': [2.4, 2.2], 'H-H': [2.0, 1.9]
    };
    const limitFor = (e1, e2) => LIMITS[e1 < e2 ? e1 + '-' + e2 : e2 + '-' + e1];

    const RESIDUES = {
        ala: { name: 'Alanine', short: 'Ala', side: '–CH₃' },
        gly: { name: 'Glycine', short: 'Gly', side: '–H' },
        pro: { name: 'Proline', short: 'Pro', side: 'ring closed on N' }
    };

    // Atom templates. res: -1 previous residue, 0 the central residue, +1 the next one.
    // test: the atom takes part in the contact test (side-chain hydrogens do not; the original work treated Cβ as one sphere).
    const A = (id, el, label, res, test, bb) => ({ id, el, label, res, test, bb: !!bb });
    function template(res) {
        const atoms = [
            A('CAp', 'C', 'Cα(i−1)', -1, true, true), A('Cp', 'C', 'C(i−1)', -1, true, true), A('Op', 'O', 'O(i−1)', -1, true),
            A('N', 'N', 'N', 0, true, true), A('CA', 'C', 'Cα', 0, true, true), A('C', 'C', 'C', 0, true, true), A('O', 'O', 'O', 0, true),
            A('Nn', 'N', 'N(i+1)', 1, true, true), A('Hn', 'H', 'H(i+1)', 1, true), A('CAn', 'C', 'Cα(i+1)', 1, true, true)
        ];
        const bonds = [['CAp', 'Cp'], ['Cp', 'Op'], ['Cp', 'N'], ['N', 'CA'], ['CA', 'C'], ['C', 'O'], ['C', 'Nn'], ['Nn', 'Hn'], ['Nn', 'CAn']];
        const more = (list, bl) => { atoms.push(...list); bonds.push(...bl); };
        if (res === 'gly') {
            more([A('H', 'H', 'H', 0, true), A('HA', 'H', 'Hα1', 0, true), A('HA2', 'H', 'Hα2', 0, true)],
                [['N', 'H'], ['CA', 'HA'], ['CA', 'HA2']]);
        } else if (res === 'pro') {
            more([A('HA', 'H', 'Hα', 0, true), A('CB', 'C', 'Cβ', 0, true), A('CG', 'C', 'Cγ', 0, false), A('CD', 'C', 'Cδ', 0, true),
                A('HB1', 'H', 'Hβ', 0, false), A('HB2', 'H', 'Hβ', 0, false), A('HG1', 'H', 'Hγ', 0, false), A('HG2', 'H', 'Hγ', 0, false),
                A('HD1', 'H', 'Hδ', 0, false), A('HD2', 'H', 'Hδ', 0, false)],
                [['CA', 'HA'], ['CA', 'CB'], ['CB', 'CG'], ['CG', 'CD'], ['CD', 'N'], ['CB', 'HB1'], ['CB', 'HB2'], ['CG', 'HG1'], ['CG', 'HG2'], ['CD', 'HD1'], ['CD', 'HD2']]);
        } else {
            more([A('H', 'H', 'H', 0, true), A('HA', 'H', 'Hα', 0, true), A('CB', 'C', 'Cβ', 0, true),
                A('HB1', 'H', 'Hβ', 0, false), A('HB2', 'H', 'Hβ', 0, false), A('HB3', 'H', 'Hβ', 0, false)],
                [['N', 'H'], ['CA', 'HA'], ['CA', 'CB'], ['CB', 'HB1'], ['CB', 'HB2'], ['CB', 'HB3']]);
        }
        return { atoms, bonds };
    }

    /** Coordinates {id: [x,y,z]} of the fragment for one conformation. */
    function coords(res, phi, psi) {
        const G = GEOM, p = {};
        p.Cp = [0, 0, 0];
        p.CAp = [-G.CA_C, 0, 0];
        p.N = [-G.C_N * Math.cos(G.CA_C_N * RAD), G.C_N * Math.sin(G.CA_C_N * RAD), 0];
        p.CA = place(p.CAp, p.Cp, p.N, G.N_CA, G.C_N_CA, 180);        // omega = 180
        p.Op = place(p.CA, p.N, p.Cp, G.C_O, 360 - G.CA_C_N - G.CA_C_O, 0);   // O cis to Cα across the peptide bond
        p.C = place(p.Cp, p.N, p.CA, G.CA_C, G.TAU, phi);
        p.Nn = place(p.N, p.CA, p.C, G.C_N, G.CA_C_N, psi);
        p.O = place(p.N, p.CA, p.C, G.C_O, G.CA_C_O, psi + 180);
        p.CAn = place(p.CA, p.C, p.Nn, G.N_CA, G.C_N_CA, 180);
        p.Hn = place(p.CA, p.C, p.Nn, G.N_H, G.C_N_H, 0);
        const [plus, minus] = tetra(p.CA, p.N, p.C, 1);              // L-amino acid: side chain on the +normal side of (N-Cα)×(C-Cα)
        const along = (q, L) => add(p.CA, mul(sub(q, p.CA), L));
        p.HA = along(minus, G.CA_HA);
        if (res === 'gly') {
            p.H = place(p.CAp, p.Cp, p.N, G.N_H, G.C_N_H, 0);
            p.HA2 = along(plus, G.CA_HA);
        } else if (res === 'pro') {
            p.CB = along(plus, G.CA_CB);
            p.CD = place(p.CAp, p.Cp, p.N, G.N_CA, G.C_N_CD, 0);
            // Cγ: bonded to both Cβ and Cδ, on the side away from N–Cα, puckered out of the ring plane
            const mid = mul(add(p.CB, p.CD), 0.5), half = dist(p.CB, p.CD) / 2;
            const rho = Math.sqrt(Math.max(0.05, G.CC_RING * G.CC_RING - half * half));
            const axis = unit(sub(p.CD, p.CB));
            let out = sub(mid, mul(add(p.N, p.CA), 0.5));
            out = unit(sub(out, mul(axis, dot(out, axis))));
            const side = cross(axis, out), pk = 30 * RAD;
            p.CG = add(mid, mul(add(mul(out, Math.cos(pk)), mul(side, Math.sin(pk))), rho));
            [p.HB1, p.HB2] = tetra(p.CB, p.CA, p.CG, G.C_H);
            [p.HG1, p.HG2] = tetra(p.CG, p.CB, p.CD, G.C_H);
            [p.HD1, p.HD2] = tetra(p.CD, p.CG, p.N, G.C_H);
        } else {
            p.H = place(p.CAp, p.Cp, p.N, G.N_H, G.C_N_H, 0);
            p.CB = along(plus, G.CA_CB);
            p.HB1 = place(p.N, p.CA, p.CB, G.C_H, 109.5, 180);
            p.HB2 = place(p.N, p.CA, p.CB, G.C_H, 109.5, 60);
            p.HB3 = place(p.N, p.CA, p.CB, G.C_H, 109.5, -60);
        }
        return p;
    }

    // Proline: the ring can close only when Cβ and Cδ are the right distance apart, which fixes phi.
    const PRO_PHI = { min: -95, max: -45, ideal: -65 };
    function proRingDistance(phi) { const p = coords('pro', phi, 0); return dist(p.CB, p.CD); }

    // ---- models (template + the list of atom pairs worth testing), cached per residue
    const models = {};
    function model(res) {
        if (models[res]) return models[res];
        const t = template(res), idx = {};
        t.atoms.forEach((a, i) => { idx[a.id] = i; });
        const n = t.atoms.length, adj = t.atoms.map(() => []);
        for (const [a, b] of t.bonds) { adj[idx[a]].push(idx[b]); adj[idx[b]].push(idx[a]); }
        // bond separation by BFS
        const sep = t.atoms.map((_, s) => {
            const d = new Array(n).fill(99); d[s] = 0;
            const q = [s];
            while (q.length) { const u = q.shift(); for (const v of adj[u]) if (d[v] > d[u] + 1) { d[v] = d[u] + 1; q.push(v); } }
            return d;
        });
        // keep pairs ≥ 3 bonds apart whose distance really changes with phi or psi
        const probe = [[-60, -45], [-120, 130], [60, 45], [0, 0], [180, 180], [-65, 150], [-80, 60]].map(([f, s]) => coords(res, f, s));
        const pairs = [];
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
            const a = t.atoms[i], b = t.atoms[j];
            if (!a.test || !b.test || sep[i][j] < 3) continue;
            const ds = probe.map(p => dist(p[a.id], p[b.id]));
            if (Math.max(...ds) - Math.min(...ds) < 1e-6) continue;
            const lim = limitFor(a.el, b.el);
            pairs.push({ a: a.id, b: b.id, i, j, normal: lim[0], outer: lim[1], bonds: sep[i][j] });
        }
        return (models[res] = { res, atoms: t.atoms, bonds: t.bonds, index: idx, pairs });
    }

    /**
     * Contacts closer than the normal limit.
     * level: 0 = no short contact (fully allowed), 1 = some contact inside the normal but not the outer limit, 2 = disallowed.
     */
    function evaluate(res, phi, psi, xyz) {
        const m = model(res), p = xyz || coords(res, phi, psi);
        const clashes = [];
        let level = 0;
        for (const pr of m.pairs) {
            const d = dist(p[pr.a], p[pr.b]);
            if (d >= pr.normal - 1e-9) continue;
            const sev = d < pr.outer - 1e-9 ? 2 : 1;
            if (sev > level) level = sev;
            clashes.push({ a: pr.a, b: pr.b, d, normal: pr.normal, outer: pr.outer, severity: sev });
        }
        clashes.sort((x, y) => (y.severity - x.severity) || ((y.normal - y.d) - (x.normal - x.d)));
        const ringOK = res !== 'pro' || (phi >= PRO_PHI.min && phi <= PRO_PHI.max);
        return { level, clashes, ringOK };
    }

    /** Fast version of evaluate() that only returns the level. */
    function levelAt(res, phi, psi) {
        const m = model(res), p = coords(res, phi, psi);
        let level = 0;
        for (const pr of m.pairs) {
            const u = p[pr.a], v = p[pr.b];
            const dx = u[0] - v[0], dy = u[1] - v[1], dz = u[2] - v[2], d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < pr.outer * pr.outer - 1e-9) return 2;
            if (d2 < pr.normal * pr.normal - 1e-9) level = 1;
        }
        return level;
    }

    /**
     * The whole map on a grid: cell (i, j) is centred at phi = -180 + step/2 + i·step, psi likewise for j.
     * levels[i * n + j] ∈ {0, 1, 2}; for proline 3 marks phi values where the ring cannot close.
     */
    const mapCache = {};
    function computeMap(res, step) {
        step = step || 2;
        const key = res + ':' + step;
        if (mapCache[key]) return mapCache[key];
        const n = Math.round(360 / step), levels = new Uint8Array(n * n);
        const counts = [0, 0, 0, 0];
        for (let i = 0; i < n; i++) {
            const phi = -180 + step / 2 + i * step;
            const noRing = res === 'pro' && (phi < PRO_PHI.min || phi > PRO_PHI.max);
            for (let j = 0; j < n; j++) {
                const v = noRing ? 3 : levelAt(res, phi, -180 + step / 2 + j * step);
                levels[i * n + j] = v; counts[v]++;
            }
        }
        return (mapCache[key] = { res, step, n, levels, counts, fraction: counts.map(c => c / (n * n)) });
    }

    /**
     * The same coordinates in the frame of the central residue: Cα at the origin, N → C along +x, Cα above the N–C line.
     * In this frame the central residue stands still; phi swings the first peptide unit, psi the second.
     */
    function toResidueFrame(p) {
        const x = unit(sub(p.C, p.N));
        let y = sub(p.CA, mul(add(p.N, p.C), 0.5));
        y = unit(sub(y, mul(x, dot(y, x))));
        const z = cross(x, y), q = {};
        for (const k in p) { const v = sub(p[k], p.CA); q[k] = [dot(v, x), dot(v, y), dot(v, z)]; }
        return q;
    }

    /** Wrap an angle to (-180, 180]. */
    function wrap(a) { a = ((a + 180) % 360 + 360) % 360 - 180; return a === -180 ? 180 : a; }

    // Reference conformations (phi, psi) of regular structures
    const PRESETS = [
        { id: 'alpha', name: 'α-helix', phi: -57, psi: -47 },
        { id: 'beta-anti', name: 'β-strand (antiparallel)', phi: -139, psi: 135 },
        { id: 'beta-par', name: 'β-strand (parallel)', phi: -119, psi: 113 },
        { id: 'ppii', name: 'polyproline II', phi: -75, psi: 145 },
        { id: 'h310', name: '3₁₀-helix', phi: -49, psi: -26 },
        { id: 'alphaL', name: 'left-handed α', phi: 57, psi: 47 },
        { id: 'zero', name: 'φ = 0, ψ = 0', phi: 0, psi: 0 }
    ];

    return { GEOM, VDW, CONTACT, toResidueFrame, LIMITS, RESIDUES, PRESETS, PRO_PHI, coords, model, evaluate, levelAt, computeMap, dihedral, place, dist, wrap, proRingDistance, limitFor };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = RamaEngine;

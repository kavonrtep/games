/**
 * RAMACHANDRAN EXPLORER – VIEWS
 * =============================
 * The phi/psi plot (2D canvas) and the 3D scene description for RamaGL.
 * Needs RamaEngine and RamaData.
 */
const RamaViews = (() => {
    const E = RamaEngine;
    const INK = '#1f1e1b', MUTED = '#6b665d';
    const STATUS = ['#16a34a', '#d97706', '#dc2626'];          // fully allowed, outer limit, disallowed
    const FILL = [[159, 216, 176], [220, 240, 226], [255, 255, 255], [236, 232, 224]];   // computed map levels 0–3
    const OBS = '#1e3a8a';

    // ---- observed data: contour classes per 2° cell, decoded once per residue
    const gridCache = {}, segCache = {};
    function observedGrid(res) {
        if (gridCache[res]) return gridCache[res];
        const g = new Uint8Array(180 * 180), rle = RamaData[res].rle;
        let k = 0;
        for (let i = 0; i < rle.length; i += 2) { g.fill(rle[i], k, k + rle[i + 1]); k += rle[i + 1]; }
        return (gridCache[res] = g);
    }
    const cell = a => Math.min(179, Math.max(0, Math.floor((a + 180) / 2)));
    /** 2 = favoured, 1 = allowed, 0 = outlier in the Top8000 contours. */
    function observedClass(res, phi, psi) { return observedGrid(res)[cell(phi) * 180 + cell(psi)]; }

    // marching squares on "class ≥ threshold" at the cell centres; periodic in both angles. Segments in degrees.
    function contourSegments(res, threshold) {
        const key = res + ':' + threshold;
        if (segCache[key]) return segCache[key];
        const g = observedGrid(res), segs = [];
        const at = (i, j) => (g[((i + 180) % 180) * 180 + ((j + 180) % 180)] >= threshold ? 1 : 0);
        for (let i = -1; i < 180; i++) for (let j = -1; j < 180; j++) {
            const c = at(i, j) | (at(i + 1, j) << 1) | (at(i + 1, j + 1) << 2) | (at(i, j + 1) << 3);
            if (c === 0 || c === 15) continue;
            const x = -179 + 2 * i, y = -179 + 2 * j;
            const B = [x + 1, y], Rr = [x + 2, y + 1], T = [x + 1, y + 2], L = [x, y + 1];
            const put = (p, q) => segs.push(p[0], p[1], q[0], q[1]);
            switch (c) {
                case 1: case 14: put(L, B); break;
                case 2: case 13: put(B, Rr); break;
                case 3: case 12: put(L, Rr); break;
                case 4: case 11: put(Rr, T); break;
                case 6: case 9: put(B, T); break;
                case 7: case 8: put(L, T); break;
                case 5: put(L, B); put(Rr, T); break;
                case 10: put(B, Rr); put(L, T); break;
            }
        }
        return (segCache[key] = segs);
    }

    // ---- computed map as a small bitmap
    const bmpCache = {};
    function mapBitmap(res) {
        if (bmpCache[res]) return bmpCache[res];
        const m = E.computeMap(res, 2), n = m.n;
        const c = document.createElement('canvas'); c.width = c.height = n;
        const ctx = c.getContext('2d'), img = ctx.createImageData(n, n);
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
            const lv = m.levels[i * n + j], o = ((n - 1 - j) * n + i) * 4, f = FILL[lv];
            const hatch = lv === 3 && ((i + j) % 4 === 0);
            img.data[o] = hatch ? 205 : f[0]; img.data[o + 1] = hatch ? 198 : f[1]; img.data[o + 2] = hatch ? 186 : f[2]; img.data[o + 3] = 255;
        }
        ctx.putImageData(img, 0, 0);
        return (bmpCache[res] = c);
    }

    // ---- hydrogen-bond map of a regular chain as a small bitmap (transparent where no bond forms)
    const HB_RGB = { 2: [13, 148, 136], 3: [37, 99, 235], 4: [192, 38, 211], 5: [234, 88, 12] };
    const HB_HEX = { 2: '#0d9488', 3: '#2563eb', 4: '#c026d3', 5: '#ea580c' };
    const HB_NAME = { 2: 'i → i+2 (γ-turn)', 3: 'i → i+3 (3₁₀-helix)', 4: 'i → i+4 (α-helix)', 5: 'i → i+5 (π-helix)' };
    let hbBmp = null;
    function hbondBitmap() {
        if (hbBmp) return hbBmp;
        const m = E.computeHbondMap(3), n = m.n;
        const c = document.createElement('canvas'); c.width = c.height = n;
        const ctx = c.getContext('2d'), img = ctx.createImageData(n, n);
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
            const f = HB_RGB[m.types[i * n + j]], o = ((n - 1 - j) * n + i) * 4;
            if (!f) continue;
            img.data[o] = f[0]; img.data[o + 1] = f[1]; img.data[o + 2] = f[2]; img.data[o + 3] = 120;
        }
        ctx.putImageData(img, 0, 0);
        return (hbBmp = c);
    }

    /**
     * Plot object for one canvas. draw(state) with
     * state = { res, phi, psi, level, layers: { computed, points, contours, trail, regions }, trail: Map("i,j" → level) }
     */
    function createPlot(canvas) {
        const ctx = canvas.getContext('2d');
        const M = { l: 46, r: 12, t: 12, b: 40 };
        let W = 0, H = 0, pw = 0, ph = 0;
        const X = phi => M.l + (phi + 180) / 360 * pw, Y = psi => M.t + (180 - psi) / 360 * ph;

        function resize() {
            const dpr = Math.min(window.devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight;
            if (!w || !h) return false;
            if (w !== W || h !== H || canvas.width !== Math.round(w * dpr)) { W = w; H = h; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
            pw = W - M.l - M.r; ph = H - M.t - M.b;
            ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
            return true;
        }

        function draw(s) {
            if (!resize()) return;
            const L = s.layers;
            ctx.clearRect(0, 0, W, H);
            ctx.fillStyle = '#fff'; ctx.fillRect(M.l, M.t, pw, ph);
            ctx.save(); ctx.beginPath(); ctx.rect(M.l, M.t, pw, ph); ctx.clip();

            if (L.computed) { ctx.imageSmoothingEnabled = false; ctx.drawImage(mapBitmap(s.res), M.l, M.t, pw, ph); }
            if (L.hbonds) { ctx.imageSmoothingEnabled = false; ctx.drawImage(hbondBitmap(), M.l, M.t, pw, ph); }

            // grid
            ctx.lineWidth = 1;
            for (let a = -120; a <= 120; a += 60) {
                ctx.strokeStyle = a === 0 ? 'rgba(31,30,27,0.35)' : 'rgba(31,30,27,0.10)';
                ctx.beginPath(); ctx.moveTo(Math.round(X(a)) + 0.5, M.t); ctx.lineTo(Math.round(X(a)) + 0.5, M.t + ph);
                ctx.moveTo(M.l, Math.round(Y(a)) + 0.5); ctx.lineTo(M.l + pw, Math.round(Y(a)) + 0.5); ctx.stroke();
            }

            if (L.points) {
                const pts = RamaData[s.res].points;
                ctx.fillStyle = 'rgba(30,58,138,0.30)';
                for (let i = 0; i < pts.length; i += 2) ctx.fillRect(X(pts[i]) - 1.1, Y(pts[i + 1]) - 1.1, 2.2, 2.2);
            }
            if (L.contours) {
                const stroke = (thr, width, dash) => {
                    const sg = contourSegments(s.res, thr);
                    ctx.beginPath();
                    for (let i = 0; i < sg.length; i += 4) { ctx.moveTo(X(sg[i]), Y(sg[i + 1])); ctx.lineTo(X(sg[i + 2]), Y(sg[i + 3])); }
                    ctx.strokeStyle = OBS; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.lineCap = 'round'; ctx.stroke(); ctx.setLineDash([]);
                };
                stroke(1, 1, [3, 3]); stroke(2, 1.8, []);
            }
            if (L.trail && s.trail) {
                const sz = Math.max(2.5, pw / 180);
                for (const [k, lv] of s.trail) {
                    const [i, j] = k.split(',').map(Number);
                    ctx.fillStyle = STATUS[lv];
                    ctx.fillRect(X(-180 + 2 * i) + (pw / 180 - sz) / 2, Y(-180 + 2 * j + 2) + (ph / 180 - sz) / 2, sz, sz);
                }
            }
            if (L.regions) {
                const labels = s.res === 'pro' ? [['α', -62, -35], ['PPII', -66, 150]] : [['α', -63, -43], ['β', -125, 135], ['αL', 60, 43]];
                ctx.font = 'italic 600 15px "Newsreader", Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                for (const [t, f, p] of labels) {
                    ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineJoin = 'round'; ctx.strokeText(t, X(f), Y(p));
                    ctx.fillStyle = INK; ctx.fillText(t, X(f), Y(p));
                }
            }
            // current conformation: crosshair + ring
            const cx = X(s.phi), cy = Y(s.psi);
            ctx.strokeStyle = 'rgba(31,30,27,0.45)'; ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
            ctx.beginPath(); ctx.moveTo(cx, M.t); ctx.lineTo(cx, M.t + ph); ctx.moveTo(M.l, cy); ctx.lineTo(M.l + pw, cy); ctx.stroke(); ctx.setLineDash([]);
            ctx.beginPath(); ctx.arc(cx, cy, 8, 0, 2 * Math.PI); ctx.fillStyle = '#fff'; ctx.fill();
            ctx.beginPath(); ctx.arc(cx, cy, 6, 0, 2 * Math.PI); ctx.fillStyle = STATUS[s.level]; ctx.fill();
            ctx.lineWidth = 1.5; ctx.strokeStyle = INK; ctx.beginPath(); ctx.arc(cx, cy, 8, 0, 2 * Math.PI); ctx.stroke();
            ctx.restore();

            // frame, ticks, titles
            ctx.strokeStyle = '#8a8478'; ctx.lineWidth = 1; ctx.strokeRect(M.l + 0.5, M.t + 0.5, pw - 1, ph - 1);
            ctx.fillStyle = MUTED; ctx.font = '11px "JetBrains Mono", monospace';
            for (let a = -180; a <= 180; a += 60) {
                const t = (a < 0 ? '−' : '') + Math.abs(a);
                ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText(t, X(a), M.t + ph + 5);
                ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillText(t, M.l - 6, Y(a));
            }
            ctx.fillStyle = INK; ctx.font = '600 13px "Source Sans 3", "Segoe UI", sans-serif';
            ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillText('φ (phi), degrees', M.l + pw / 2, H - 6);
            ctx.save(); ctx.translate(13, M.t + ph / 2); ctx.rotate(-Math.PI / 2); ctx.fillText('ψ (psi), degrees', 0, 0); ctx.restore();
        }

        /** Angles under a pointer event, clamped to the plot. */
        function anglesAt(e) {
            const r = canvas.getBoundingClientRect();
            const phi = ((e.clientX - r.left - M.l) / pw) * 360 - 180, psi = 180 - ((e.clientY - r.top - M.t) / ph) * 360;
            return { phi: Math.max(-180, Math.min(180, Math.round(phi))), psi: Math.max(-180, Math.min(180, Math.round(psi))), inside: phi >= -180 && phi <= 180 && psi >= -180 && psi <= 180 };
        }
        return { draw, anglesAt, X, Y };
    }

    // ---- 3D scene
    const ELEMENT = { C: [0.56, 0.56, 0.55], N: [0.22, 0.38, 0.92], O: [0.88, 0.22, 0.18], H: [0.96, 0.96, 0.94] };
    const CALPHA = [0.27, 0.27, 0.27];
    const BOND = [0.80, 0.79, 0.76], PHI = [0.05, 0.58, 0.53], PSI = [0.58, 0.28, 0.80], PEPTIDE = [0.85, 0.62, 0.15];
    const CLASH = [null, [0.85, 0.47, 0.02], [0.86, 0.15, 0.15]], HILITE = [0.98, 0.80, 0.08];
    const BALL = { C: 0.30, N: 0.29, O: 0.28, H: 0.19 };
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

    /**
     * p: coordinates (already in the residue frame), ev: result of RamaEngine.evaluate,
     * o: { planes, vdw, labels, clashes, hover (index into ev.clashes or -1) }
     */
    function scene(res, p, ev, o) {
        const m = E.model(res), sc = { spheres: [], cylinders: [], discs: [], quads: [], labels: [] };
        for (const a of m.atoms) {
            const color = a.id === 'CA' ? CALPHA : ELEMENT[a.el];
            sc.spheres.push({ p: p[a.id], r: BALL[a.el], color });
            if (o.vdw) sc.spheres.push({ p: p[a.id], r: E.CONTACT[a.el], color: a.id === 'CA' ? ELEMENT.C : color, alpha: a.test ? 0.42 : 0.22 });
        }
        for (const [a, b] of m.bonds) {
            const key = a + '-' + b;
            const color = key === 'N-CA' ? PHI : key === 'CA-C' ? PSI : (o.planes && (key === 'Cp-N' || key === 'C-Nn')) ? PEPTIDE : BOND;
            const thick = key === 'N-CA' || key === 'CA-C';
            sc.cylinders.push({ a: p[a], b: p[b], r: thick ? 0.11 : 0.08, color });
        }
        if (o.planes) {
            const corner = res === 'pro' ? p.CD : p.H;
            sc.quads.push({ pts: [p.CAp, p.Op, p.CA, corner], color: PEPTIDE, alpha: 0.30 });
            sc.quads.push({ pts: [p.CA, p.O, p.CAn, p.Hn], color: PEPTIDE, alpha: 0.30 });
        }
        if (o.clashes) ev.clashes.forEach((c, i) => {
            const hot = i === o.hover, color = hot ? HILITE : CLASH[c.severity];
            const a = p[c.a], b = p[c.b], axis = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
            sc.cylinders.push({ a, b, r: hot ? 0.07 : 0.045, color });
            sc.discs.push({ c: mid(a, b), n: axis, r: Math.min(0.75, 0.16 + 0.55 * (c.normal - c.d)) * (hot ? 1.25 : 1), color });
        });
        if (o.labels) {
            for (const a of m.atoms) {
                if (a.el === 'H' && !a.test) continue;
                sc.labels.push({ p: p[a.id], text: a.label, dy: -15, size: 11.5, color: a.res === 0 ? '#1f1e1b' : '#5b564e', bold: a.res === 0 });
            }
        }
        sc.labels.push({ p: mid(p.N, p.CA), text: 'φ', dy: 15, size: 15, bold: true, color: '#0b7a70' });
        sc.labels.push({ p: mid(p.CA, p.C), text: 'ψ', dy: 15, size: 15, bold: true, color: '#7a36b0' });
        return sc;
    }

    /**
     * Scene for a regular chain. xyz: atom positions in the axis frame (same order as chain.atoms),
     * hb: hydrogen bonds, col: collisions, o: { hbonds, side, axis, labels, extent }.
     */
    function chainScene(chain, xyz, hb, col, o) {
        const sc = { spheres: [], cylinders: [], discs: [], quads: [], labels: [] };
        const side = a => a.name === 'CB' || a.name === 'HA';
        chain.atoms.forEach((a, i) => {
            if (!o.side && side(a)) return;
            sc.spheres.push({ p: xyz[i], r: BALL[a.el] * 0.9, color: a.name === 'CA' ? CALPHA : ELEMENT[a.el] });
        });
        for (const [i, j] of chain.bonds) {
            if (!o.side && (side(chain.atoms[i]) || side(chain.atoms[j]))) continue;
            const bb = !side(chain.atoms[i]) && !side(chain.atoms[j]) && chain.atoms[i].el !== 'H' && chain.atoms[j].el !== 'H' && chain.atoms[i].el !== 'O' && chain.atoms[j].el !== 'O';
            sc.cylinders.push({ a: xyz[i], b: xyz[j], r: bb ? 0.11 : 0.07, color: bb ? [0.62, 0.61, 0.58] : BOND });
        }
        if (o.hbonds) for (const b of hb) {
            const p = xyz[chain.res[b.acc].O], q = xyz[chain.res[b.don].H], rgb = (HB_RGB[b.k] || [90, 90, 90]).map(v => v / 255);
            const n = 4;                                   // dashed: n short pieces
            for (let k = 0; k < n; k++) {
                const t0 = (k + 0.15) / n, t1 = (k + 0.75) / n;
                sc.cylinders.push({ a: [0, 1, 2].map(d => p[d] + (q[d] - p[d]) * t0), b: [0, 1, 2].map(d => p[d] + (q[d] - p[d]) * t1), r: 0.06, color: rgb });
            }
        }
        if (o.axis) sc.cylinders.push({ a: [0, -o.extent, 0], b: [0, o.extent, 0], r: 0.035, color: [0.2, 0.2, 0.2] });
        for (const c of col.slice(0, 12)) {
            const a = xyz[c.i], b = xyz[c.j];
            sc.cylinders.push({ a, b, r: 0.05, color: CLASH[2] });
            sc.discs.push({ c: mid(a, b), n: [b[0] - a[0], b[1] - a[1], b[2] - a[2]], r: 0.3, color: CLASH[2] });
        }
        if (o.labels) for (let r = 1; r <= chain.n; r++) sc.labels.push({ p: xyz[chain.res[r].CA], text: String(r), dx: 13, size: 12, bold: true });
        sc.labels.push({ p: xyz[chain.res[0].CA], text: 'N-terminus', dy: 16, size: 11.5, color: '#5b564e' });
        sc.labels.push({ p: xyz[chain.res[chain.n + 1].CA], text: 'C-terminus', dy: -16, size: 11.5, color: '#5b564e' });
        return sc;
    }

    return { createPlot, scene, chainScene, observedClass, STATUS, HB_HEX, HB_NAME };
})();

/**
 * X-RAY TOY – VIEWS
 * =================
 * Canvas drawings: the crystal, its diffraction pattern, reflections as spots,
 * density maps with atoms on top, and the R-factor history. Needs XrayEngine.
 */
const XrayViews = (() => {
    const INK = '#1f1e1b', MUTED = '#6b665d', GRID = '#d9d1c3';
    const WORK = '#2563eb', FREE = '#ea580c', TRUE_C = '#0f766e', POS = [22, 163, 74], NEG = [220, 38, 38];
    const RAMP = [[255, 255, 255], [191, 219, 254], [59, 130, 246], [30, 58, 138]];       // density: white → deep blue

    /** Prepare a square canvas for drawing in CSS pixels; returns { ctx, S } or null when it is hidden. */
    function fit(canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight || w;
        if (!w) return null;
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        return { ctx, S: w, H: h };
    }

    function ramp(t) {
        t = Math.max(0, Math.min(1, t)) * (RAMP.length - 1);
        const i = Math.min(RAMP.length - 2, Math.floor(t)), f = t - i, a = RAMP[i], b = RAMP[i + 1];
        return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    }

    /**
     * A map as a small bitmap (N × N, y up). kind 'density': white → blue from 0 to max.
     * kind 'diff': transparent, green above +lo, red below −lo, opaque at ±hi.
     */
    function mapBitmap(map, N, o) {
        const c = document.createElement('canvas'); c.width = c.height = N;
        const ctx = c.getContext('2d'), img = ctx.createImageData(N, N), d = img.data;
        for (let iy = 0; iy < N; iy++) for (let ix = 0; ix < N; ix++) {
            const v = map[iy * N + ix], p = ((N - 1 - iy) * N + ix) * 4;
            if (o.kind === 'diff') {
                const m = Math.abs(v);
                if (m < o.lo) continue;
                const col = v > 0 ? POS : NEG;
                d[p] = col[0]; d[p + 1] = col[1]; d[p + 2] = col[2]; d[p + 3] = 255 * Math.min(0.8, 0.15 + 0.65 * (m - o.lo) / (o.hi - o.lo));
            } else {
                const col = ramp(v / o.max);
                d[p] = col[0]; d[p + 1] = col[1]; d[p + 2] = col[2]; d[p + 3] = 255;
            }
        }
        ctx.putImageData(img, 0, 0);
        return c;
    }

    // a map covers the cell from fractional 0 to 1; its grid points are cell corners of the bitmap, so shift by half a pixel
    function blit(ctx, bmp, x, y, size) {
        const N = bmp.width, px = size / N;
        ctx.save(); ctx.beginPath(); ctx.rect(x, y, size, size); ctx.clip();
        ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
        for (const ox of [0, -size, size]) for (const oy of [0, -size, size]) {
            if (ox && oy) continue;
            ctx.drawImage(bmp, x - px / 2 + ox, y + px / 2 + oy, size, size);
        }
        ctx.restore();
    }

    function drawAtoms(ctx, atoms, X, Y, o) {
        for (let i = 0; i < atoms.length; i++) {
            const at = atoms[i], r = Math.max(2.5, (o.r || 5) * Math.sqrt(at.w / 6));
            ctx.beginPath(); ctx.arc(X(at.x), Y(at.y), r, 0, 2 * Math.PI);
            if (o.hollow) { ctx.lineWidth = o.width || 2; ctx.strokeStyle = o.color; if (o.dash) ctx.setLineDash(o.dash); ctx.stroke(); ctx.setLineDash([]); }
            else {
                ctx.fillStyle = o.colors ? o.colors[i] : o.color; ctx.fill();
                ctx.lineWidth = i === o.selected ? 3 : 1.5; ctx.strokeStyle = i === o.selected ? '#facc15' : '#fff'; ctx.stroke();
            }
        }
    }
    function drawBonds(ctx, atoms, bonds, X, Y, color, dash) {
        ctx.strokeStyle = color; ctx.lineWidth = 2; if (dash) ctx.setLineDash(dash);
        ctx.beginPath();
        for (const [i, j] of bonds) { ctx.moveTo(X(atoms[i].x), Y(atoms[i].y)); ctx.lineTo(X(atoms[j].x), Y(atoms[j].y)); }
        ctx.stroke(); ctx.setLineDash([]);
    }

    /**
     * A density map of one unit cell with optional layers.
     * o: { map, N, max, diff: { map, lo, hi }, truth: { atoms, bonds }, other: { atoms, bonds }, model: { atoms, colors, selected },
     *      a (Å, for the scale bar), message }
     * Returns the mapping { X, Y, size } for hit testing.
     */
    function drawMap(canvas, o) {
        const f = fit(canvas); if (!f) return null;
        const { ctx, S } = f, X = x => x * S, Y = y => (1 - y) * S;
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, S, S);
        if (o.map) blit(ctx, mapBitmap(o.map, o.N, { kind: 'density', max: o.max }), 0, 0, S);
        if (o.diff) blit(ctx, mapBitmap(o.diff.map, o.N, { kind: 'diff', lo: o.diff.lo, hi: o.diff.hi }), 0, 0, S);
        if (o.other) { drawBonds(ctx, o.other.atoms, o.other.bonds, X, Y, FREE, [5, 4]); drawAtoms(ctx, o.other.atoms, X, Y, { hollow: true, color: FREE, r: 4, dash: [3, 3] }); }
        if (o.truth) { drawBonds(ctx, o.truth.atoms, o.truth.bonds, X, Y, TRUE_C); drawAtoms(ctx, o.truth.atoms, X, Y, { hollow: true, color: TRUE_C, r: 6 }); }
        if (o.model) drawAtoms(ctx, o.model.atoms, X, Y, { color: INK, colors: o.model.colors, selected: o.model.selected, r: 5 });
        // scale bar
        if (o.a) {
            const len = 5 / o.a * S;
            ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(12, S - 12); ctx.lineTo(12 + len, S - 12); ctx.stroke();
            ctx.fillStyle = INK; ctx.font = '11px "JetBrains Mono", monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillText('5 Å', 12, S - 16);
        }
        if (o.message) {
            ctx.fillStyle = MUTED; ctx.font = '15px "Source Sans 3", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            o.message.split('\n').forEach((line, i, all) => ctx.fillText(line, S / 2, S / 2 + (i - (all.length - 1) / 2) * 22));
        }
        ctx.strokeStyle = '#8a8478'; ctx.lineWidth = 1; ctx.strokeRect(0.5, 0.5, S - 1, S - 1);
        return { X, Y, size: S };
    }

    /** n × n unit cells of the crystal; atoms are drawn (and can be dragged) in every cell. */
    function drawCrystal(canvas, o) {
        const f = fit(canvas); if (!f) return null;
        const { ctx, S } = f, cs = S / o.n, bmp = mapBitmap(o.map, o.N, { kind: 'density', max: o.max });
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, S, S);
        for (let i = 0; i < o.n; i++) for (let j = 0; j < o.n; j++) blit(ctx, bmp, i * cs, j * cs, cs);
        ctx.strokeStyle = 'rgba(31,30,27,0.25)'; ctx.lineWidth = 1; ctx.beginPath();
        for (let i = 1; i < o.n; i++) { ctx.moveTo(Math.round(i * cs) + 0.5, 0); ctx.lineTo(Math.round(i * cs) + 0.5, S); ctx.moveTo(0, Math.round(i * cs) + 0.5); ctx.lineTo(S, Math.round(i * cs) + 0.5); }
        ctx.stroke();
        const r = Math.max(1.5, Math.min(5, cs / 48));
        for (let i = 0; i < o.n; i++) for (let j = 0; j < o.n; j++) {
            const X = x => (i + x) * cs, Y = y => (j + 1 - y) * cs;
            drawBonds(ctx, o.atoms, o.bonds, X, Y, 'rgba(31,30,27,0.55)');
            drawAtoms(ctx, o.atoms, X, Y, { color: INK, r, selected: o.selected });
        }
        ctx.strokeStyle = '#8a8478'; ctx.strokeRect(0.5, 0.5, S - 1, S - 1);
        // unit-cell label with its edge
        ctx.fillStyle = INK; ctx.font = '11px "JetBrains Mono", monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        ctx.fillText(`a = ${o.a} Å`, 6, 5);
        return { n: o.n, cs, S };
    }

    const intensityColor = t => { const c = ramp(Math.pow(Math.max(0, Math.min(1, t)), 0.32)); return c; };

    /** Diffraction of a finite crystal as an image (strong = dark blue), with resolution rings. */
    function drawTransform(canvas, o) {
        const f = fit(canvas); if (!f) return null;
        const { ctx, S } = f, t = o.transform, n = t.size;
        const c = document.createElement('canvas'); c.width = c.height = n;
        const cx = c.getContext('2d'), img = cx.createImageData(n, n), d = img.data;
        for (let iy = 0; iy < n; iy++) for (let ix = 0; ix < n; ix++) {
            const col = intensityColor(t.data[iy * n + ix] * (o.gain || 1)), p = ((n - 1 - iy) * n + ix) * 4;
            d[p] = col[0]; d[p + 1] = col[1]; d[p + 2] = col[2]; d[p + 3] = 255;
        }
        cx.putImageData(img, 0, 0);
        ctx.imageSmoothingEnabled = true; ctx.drawImage(c, 0, 0, S, S);
        const unit = S / (2 * t.hmax + 1 / t.os);                    // pixels per index
        rings(ctx, S, unit, o.a, o.rings);
        ctx.strokeStyle = '#8a8478'; ctx.lineWidth = 1; ctx.strokeRect(0.5, 0.5, S - 1, S - 1);
        return { unit, S, hmax: t.hmax };
    }

    function rings(ctx, S, unit, a, list, active) {
        ctx.font = '10.5px "JetBrains Mono", monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
        for (const dv of list || []) {
            const r = a / dv * unit;
            if (r > S * 0.72) continue;
            const on = active != null && Math.abs(dv - active) < 1e-9;
            ctx.strokeStyle = on ? INK : 'rgba(31,30,27,0.28)'; ctx.lineWidth = on ? 1.6 : 1; ctx.setLineDash(on ? [] : [3, 4]);
            ctx.beginPath(); ctx.arc(S / 2, S / 2, r, 0, 2 * Math.PI); ctx.stroke(); ctx.setLineDash([]);
            const lx = S / 2 + r * 0.7071 + 3, ly = S / 2 - r * 0.7071 - 2;
            if (lx < S - 30 && ly > 12) { ctx.fillStyle = on ? INK : MUTED; ctx.fillText(dv.toFixed(dv < 10 && dv % 1 ? 1 : 0) + ' Å', lx, ly); }
        }
    }

    /**
     * Reflections as spots (both Friedel mates), area proportional to the amplitude.
     * o: { refl, amp, a, hmax, dmin (reflections beyond are drawn hollow), free (Uint8Array), phase (Float64Array → hue), rings }
     */
    function drawSpots(canvas, o) {
        const f = fit(canvas); if (!f) return null;
        const { ctx, S } = f, unit = S / (2 * o.hmax + 2), cx = S / 2, cy = S / 2;
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, S, S);
        rings(ctx, S, unit, o.a, o.rings, o.dmin);
        let amax = 1e-12;
        for (let i = 0; i < o.amp.length; i++) amax = Math.max(amax, o.amp[i]);
        const rmax = Math.max(2.5, unit * 0.62);
        for (let i = 0; i < o.refl.length; i++) {
            const { h, k, d } = o.refl[i], r = Math.max(0.8, rmax * Math.sqrt(o.amp[i] / amax));
            const used = !o.dmin || d >= o.dmin - 1e-9;
            for (const sgn of [1, -1]) {
                const x = cx + sgn * h * unit, y = cy - sgn * k * unit;
                ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI);
                if (!used) { ctx.strokeStyle = 'rgba(31,30,27,0.22)'; ctx.lineWidth = 1; ctx.stroke(); continue; }
                ctx.fillStyle = o.free && o.free[i] ? FREE : o.phase ? `hsl(${((sgn * o.phase[i] * 180 / Math.PI) % 360 + 360) % 360}, 75%, 45%)` : WORK;
                ctx.fill();
            }
        }
        ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(cx, cy, 2, 0, 2 * Math.PI); ctx.fill();          // direct beam
        ctx.strokeStyle = '#8a8478'; ctx.lineWidth = 1; ctx.strokeRect(0.5, 0.5, S - 1, S - 1);
        return { unit, S };
    }

    /**
     * R_work and R_free after each action. history: [{ rwork, rfree, atoms, label }].
     * Returns the x positions of the points for hover.
     */
    function drawRChart(canvas, history, o) {
        const f = fit(canvas); if (!f) return null;
        const { ctx, S: W, H } = f, M = { l: 40, r: 56, t: 10, b: 30 }, pw = W - M.l - M.r, ph = H - M.t - M.b;
        const ymax = 0.6, n = history.length;
        const X = i => M.l + (n <= 1 ? pw / 2 : pw * i / (n - 1)), Y = v => M.t + ph * (1 - Math.min(ymax, v) / ymax);
        ctx.font = '11px "JetBrains Mono", monospace';
        for (let v = 0; v <= ymax + 1e-9; v += 0.1) {
            ctx.strokeStyle = v === 0 ? '#8a8478' : GRID; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(M.l, Math.round(Y(v)) + 0.5); ctx.lineTo(M.l + pw, Math.round(Y(v)) + 0.5); ctx.stroke();
            ctx.fillStyle = MUTED; ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillText(v.toFixed(1), M.l - 6, Y(v));
        }
        ctx.fillStyle = MUTED; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.fillText('steps → (number of atoms below)', M.l + pw / 2, H - 13);
        const every = Math.max(1, Math.ceil(n / 14));
        history.forEach((hst, i) => { if (i % every === 0 || i === n - 1) ctx.fillText(String(hst.atoms), X(i), M.t + ph + 3); });
        const line = (key, color) => {
            ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.beginPath();
            let started = false;
            history.forEach((hst, i) => { if (!isFinite(hst[key])) return; started ? ctx.lineTo(X(i), Y(hst[key])) : ctx.moveTo(X(i), Y(hst[key])); started = true; });
            ctx.stroke();
            history.forEach((hst, i) => {
                if (!isFinite(hst[key])) return;
                ctx.beginPath(); ctx.arc(X(i), Y(hst[key]), i === o.hover ? 5 : 3.2, 0, 2 * Math.PI); ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
            });
        };
        line('rwork', WORK); line('rfree', FREE);
        const last = history[n - 1];
        if (last && isFinite(last.rwork)) {
            let yw = Y(last.rwork), yf = Y(last.rfree);
            if (Math.abs(yw - yf) < 13) { const m = (yw + yf) / 2; yf = m - 6.5 * Math.sign(yw - yf || 1); yw = m + 6.5 * Math.sign(yw - yf || 1); }
            ctx.font = '600 12px "Source Sans 3", sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = INK;
            ctx.fillText('R work', X(n - 1) + 9, yw); ctx.fillText('R free', X(n - 1) + 9, yf);
        }
        return { X, n, M };
    }

    return { fit, drawMap, drawCrystal, drawTransform, drawSpots, drawRChart, COLORS: { WORK, FREE, TRUE_C } };
})();

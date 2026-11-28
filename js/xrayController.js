/**
 * X-RAY TOY – CONTROLLER
 * ======================
 * Three tabs on one toy crystal:
 *   crystal – unit cells and the diffraction pattern of a crystal of finite size;
 *   phases  – a map from chosen amplitudes, phases and resolution;
 *   refine  – building a model into the map, R_work and R_free.
 */
(() => {
    const E = XrayEngine, V = XrayViews;
    const $ = id => document.getElementById(id);
    const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const N = 128, ROT = 20, FREE_FRACTION = 0.1, TOL = 0.5;

    const state = {
        tab: 'crystal', mol: 'trp', a: 22, B: 15, n: 3,
        truth: null, sel: -1,
        ph: { dmin: 1.5, src: 'true', amp: 'measured', showTrue: true, showPhase: false, seed: 1 },
        rf: { dmin: 1.5, noise: 0.2, seed: 1, start: 'related', model: [], sel: -1, layers: { '2fofc': true, fofc: true, truth: false }, history: [], undo: [], data: null, hover: -1 }
    };
    let busy = false;
    const geo = {};                                   // what the last drawing returned, for hit testing

    function loadMolecule() { state.truth = E.placeInCell(state.mol, state.a, ROT); state.sel = -1; state.rf.data = null; resetModel(state.rf.start); }
    const relatedIndices = () => (state.truth.related.length ? state.truth.related : state.truth.atoms.length > 1 ? [state.truth.atoms.length - 1] : []);
    const otherId = () => (state.mol === 'trp' ? 'star' : 'trp');

    // ---------------------------------------------------------------- tab 1: crystal and diffraction
    function renderCrystal() {
        const { a, B, n, truth } = state;
        const refl = E.reflections(a, 1.2), F = E.structureFactors(truth.atoms, refl, B);
        const map = E.synthesize(refl, F, 0, a, N);
        geo.crystal = V.drawCrystal($('xr-crystal'), { map, N, max: E.mapStats(map).max, n, a, atoms: truth.atoms, bonds: truth.bonds, selected: state.sel });
        const hmax = Math.ceil(a / 1.8), os = Math.max(2, Math.floor(84 / hmax));
        const tr = E.finiteCrystal(truth.atoms, a, n, hmax, os, B);
        geo.pattern = V.drawTransform($('xr-pattern'), { transform: tr, a, rings: [8, 4, 3, 2], gain: 14 });
        $('xr-crystal-note').textContent = `· ${n * n} unit cell${n > 1 ? 's' : ''}, ${truth.atoms.length} atom${truth.atoms.length > 1 ? 's' : ''} each`;
    }

    // ---------------------------------------------------------------- tab 2: phases and resolution
    function phaseData() {
        const { a, B, truth, ph } = state;
        const all = E.reflections(a, 1.0), Ft = E.structureFactors(truth.atoms, all, B);
        const used = [];
        all.forEach((r, i) => { if (r.d >= ph.dmin - 1e-9) used.push(i); });
        const other = E.placeInCell(otherId(), a, -15);
        return { all, Ft, used, other };
    }
    function renderPhases() {
        const { a, B, truth, ph } = state, d = phaseData();
        const ampT = E.amplitudes(d.Ft), phT = E.phases(d.Ft);
        let phase = phT;
        if (ph.src === 'related') phase = E.phases(E.structureFactors(truth.atoms.filter((_, i) => !relatedIndices().includes(i)), d.all, B));
        else if (ph.src === 'other') phase = E.phases(E.structureFactors(d.other.atoms, d.all, B));
        else if (ph.src === 'random') { const rng = new E.Rng(ph.seed * 97 + 13); phase = Float64Array.from(d.all, () => (rng.next() * 2 - 1) * Math.PI); }
        else if (ph.src === 'zero') phase = new Float64Array(d.all.length);
        let mean = 0;
        for (const i of d.used) mean += ampT[i];
        mean /= d.used.length || 1;
        const refl = d.used.map(i => d.all[i]);
        const amp = Float64Array.from(d.used, i => (ph.amp === 'equal' ? mean : ampT[i]));
        const map = E.synthesize(refl, E.fromPolar(amp, Float64Array.from(d.used, i => phase[i])), 0, a, N);
        const refMap = E.synthesize(d.all, d.Ft, 0, a, N);
        const cc = E.correlation(map, refMap);
        const shownAmp = ph.amp === 'equal' ? Float64Array.from(d.all, () => mean) : ampT;
        geo.spots = V.drawSpots($('xr-spots'), { refl: d.all, amp: shownAmp, a, hmax: Math.ceil(a / 1.0), dmin: ph.dmin, rings: [4, 2, 1.5, 1, ph.dmin].filter((v, i, l) => l.indexOf(v) === i), phase: ph.showPhase ? phase : null });
        geo.spotsData = { refl: d.all, amp: shownAmp, phase };
        V.drawMap($('xr-map'), {
            map, N, max: E.mapStats(map).max * 0.6, a,
            truth: ph.showTrue ? { atoms: truth.atoms, bonds: truth.bonds } : null,
            other: ph.src === 'other' ? { atoms: d.other.atoms, bonds: d.other.bonds } : null
        });
        $('xr-refl-note').textContent = `· ${d.used.length} of ${d.all.length} used`;
        $('xr-map-note').textContent = `· ${ph.dmin.toFixed(1)} Å`;
        const keys = [];
        if (ph.showTrue) keys.push(`<span class="rm-key"><i class="xr-k-true"></i>true atoms of ${esc(truth.name)}</span>`);
        if (ph.src === 'other') keys.push(`<span class="rm-key"><i class="xr-k-other"></i>the other molecule (${esc(d.other.name)}), whose phases are used</span>`);
        if (ph.showPhase) keys.push('<span class="rm-key"><i class="xr-k-phase"></i>spot colour = phase, once round the colour wheel for 0–360°</span>');
        $('xr-map-legend').innerHTML = keys.join('');

        let msg, cls = 'ok', icon = '✓';
        const ccOther = ph.src === 'other' ? E.correlation(map, E.synthesize(d.all, E.structureFactors(d.other.atoms, d.all, B), 0, a, N)) : 0;
        if (ph.src === 'true' && ph.amp === 'measured') msg = ph.dmin <= 1.3 ? 'Every atom is a separate peak.' : ph.dmin <= 2.2 ? 'Atoms merge into the shape of the molecule; rings may still show a hole.' : ph.dmin <= 3.3 ? 'Only the outline of the molecule is left; single atoms cannot be placed from this map alone.' : 'A blob: the map says where the molecule is, not what it is.';
        else if (ph.src === 'true') msg = 'The amplitudes were thrown away and the molecule is still there. Most of the picture is in the phases.';
        else if (ph.src === 'related') { msg = 'Phases borrowed from a model that lacks three atoms. The measured amplitudes bring those atoms back, more weakly: this is how molecular replacement finds what the model does not contain.'; }
        else if (ph.src === 'other') { cls = 'warn'; icon = '△'; msg = `Amplitudes of ${esc(truth.name)}, phases of the ${esc(d.other.name)}: the map shows the molecule the phases came from (correlation ${ccOther.toFixed(2)} with it, ${cc.toFixed(2)} with the real one). Wrong phases give a convincing wrong picture.`; }
        else { cls = 'bad'; icon = '✕'; msg = ph.src === 'random' ? 'Correct amplitudes, random phases: no molecule. Amplitudes alone are not a picture.' : 'All phases set to zero: every wave peaks at the origin of the cell, nothing else.'; }
        $('xr-phase-status').innerHTML = `<div class="rm-badge rm-${cls}"><span class="rm-icon">${icon}</span><span><strong>${d.used.length} reflections to ${ph.dmin.toFixed(1)} Å</strong> · correlation with the true density ${cc.toFixed(2)}</span></div><p class="dp-hint">${msg}</p>`;
    }

    // ---------------------------------------------------------------- tab 3: model, R and R-free
    function refineData() {
        const rf = state.rf;
        if (rf.data) return rf.data;
        const refl = E.reflections(state.a, rf.dmin), Ft = E.structureFactors(state.truth.atoms, refl, state.B);
        const obs = E.observe(Ft, rf.noise, FREE_FRACTION, rf.seed * 31 + 7);
        // peak height of one carbon atom at this resolution: the scale for all maps of this tab
        const one = E.synthesize(refl, E.structureFactors([{ x: 0, y: 0, w: 6 }], refl, state.B), 0, state.a, N);
        return (rf.data = { refl, Ft, obs, carbon: one[0] });
    }
    const copyModel = m => m.map(at => ({ x: at.x, y: at.y, w: at.w, bs: 1 }));

    function resetModel(kind) {
        const rf = state.rf, t = state.truth.atoms, rng = new E.Rng(rf.seed * 53 + 11);
        rf.start = kind;
        if (kind === 'related') {
            const skip = relatedIndices(), sh = 0.2 / state.a;
            rf.model = t.filter((_, i) => !skip.includes(i)).map(at => ({ x: at.x + sh * rng.normal(), y: at.y + sh * rng.normal(), w: 6, bs: 1 }));
        } else if (kind === 'random') rf.model = t.map(() => ({ x: 0.2 + 0.6 * rng.next(), y: 0.2 + 0.6 * rng.next(), w: 6, bs: 1 }));
        else rf.model = [];
        rf.sel = -1; rf.undo = []; rf.history = [];
        record({ related: 'related model', random: 'random atoms', empty: 'no model' }[kind]);
    }

    function fitNow() {
        const rf = state.rf, d = refineData();
        const Fc = E.structureFactors(rf.model, d.refl, state.B);
        return { d, Fc, r: rf.model.length ? E.rFactors(d.obs.amp, Fc, d.obs.free) : { rwork: NaN, rfree: NaN, k: 0 } };
    }
    function record(label) {
        const { r } = fitNow();
        state.rf.history.push({ rwork: r.rwork, rfree: r.rfree, atoms: state.rf.model.length, label });
        if (state.rf.history.length > 60) state.rf.history.shift();
    }
    function snapshot() {
        const rf = state.rf;
        rf.undo.push({ model: copyModel(rf.model), history: rf.history.slice() });
        if (rf.undo.length > 40) rf.undo.shift();
    }

    function renderRefine() {
        const rf = state.rf, { d, Fc, r } = fitNow(), has = rf.model.length > 0, a = state.a;
        const cmp = E.compareWithTruth(rf.model, state.truth.atoms, a, TOL);
        const opts = { N, a, max: d.carbon * 1.35 };
        if (has && rf.layers['2fofc']) opts.map = E.synthesize(d.refl, E.mapCoefficients('2fofc', d.obs.amp, Fc, d.obs.free, r.k), 0, a, N);
        if (has && rf.layers.fofc) opts.diff = { map: E.synthesize(d.refl, E.mapCoefficients('fofc', d.obs.amp, Fc, d.obs.free, r.k), 0, a, N), lo: d.carbon * 0.26, hi: d.carbon * 0.8 };
        if (rf.layers.truth) opts.truth = { atoms: state.truth.atoms, bonds: state.truth.bonds };
        opts.model = { atoms: rf.model, selected: rf.sel, colors: rf.layers.truth ? cmp.pairs.map(p => (p < 0 ? '#a21caf' : '#1f1e1b')) : null };
        if (!has) opts.message = 'No model: no phases, so no map.\nStart from a related model,\nor place atoms by guessing.';
        geo.build = V.drawMap($('xr-build'), opts);

        const nFree = d.obs.nFree, nWork = d.refl.length - nFree, perParam = has ? nWork / (3 * rf.model.length) : NaN;
        const fact = (v, l, cls) => `<div class="rm-fact"><b${cls ? ` class="${cls}"` : ''}>${v}</b><small>${l}</small></div>`;
        const f3 = v => (isFinite(v) ? v.toFixed(3) : '–');
        $('xr-r').innerHTML = fact(f3(r.rwork), 'R work', 'xr-work') + fact(f3(r.rfree), 'R free', 'xr-free') + fact(isFinite(r.rfree) ? (r.rfree - r.rwork).toFixed(3) : '–', 'gap') +
            fact(rf.model.length, 'atoms in the model') + fact(`${nWork} + ${nFree}`, 'reflections: working + free') + fact(isFinite(perParam) ? perParam.toFixed(1) : '–', 'reflections per parameter');
        geo.chart = V.drawRChart($('xr-rchart'), rf.history, { hover: rf.hover });
        $('xr-model-note').textContent = `· ${rf.dmin.toFixed(1)} Å, noise ${Math.round(rf.noise * 100)} %`;

        const keys = ['<span class="rm-key"><i class="xr-k-model"></i>atom of the model</span>'];
        if (rf.layers['2fofc']) keys.push('<span class="rm-key"><i class="xr-k-density"></i>density (2Fo − Fc)</span>');
        if (rf.layers.fofc) keys.push('<span class="rm-key"><i class="xr-k-pos"></i>difference +: density without an atom</span><span class="rm-key"><i class="xr-k-neg"></i>difference −: an atom without density</span>');
        if (rf.layers.truth) keys.push('<span class="rm-key"><i class="xr-k-true"></i>true atom</span><span class="rm-key"><i class="xr-k-extra"></i>model atom on nothing</span>');
        $('xr-build-legend').innerHTML = keys.join('');

        let cls = 'ok', icon = '✓', head, notes = [];
        if (!has) { cls = 'warn'; icon = '△'; head = 'No model yet'; }
        else if (r.rwork > 0.4) { cls = 'bad'; icon = '✕'; head = 'The model does not explain the data'; notes.push('R above 0.4 is close to what random atoms give (about 0.55).'); }
        else if (r.rfree - r.rwork > 0.07) { cls = 'warn'; icon = '△'; head = 'R-free is well above R-work'; notes.push('The model fits the working reflections better than it predicts the free ones: part of it is fitted to noise.'); }
        else if (r.rwork > 0.2) { cls = 'warn'; icon = '△'; head = 'Roughly right, something is still missing or misplaced'; }
        else head = 'The model explains the data and predicts the free reflections';
        const bestStep = rf.history.reduce((m, h) => (isFinite(h.rfree) && (!m || h.rfree < m.rfree) ? h : m), null);
        if (has && bestStep && r.rfree > bestStep.rfree + 0.005 && rf.model.length > bestStep.atoms) {
            if (cls === 'ok') { cls = 'warn'; icon = '△'; head = 'R-work is still falling, but R-free was lower before'; }
            notes.push(`R-free was ${bestStep.rfree.toFixed(3)} with ${bestStep.atoms} atoms and is ${r.rfree.toFixed(3)} now: the atoms added since then fit the noise in the working reflections, not the molecule.`);
        }
        if (isFinite(perParam) && perParam < 3) notes.push(`Only ${perParam.toFixed(1)} working reflections per parameter (x, y and weight of each atom): refinement has little to hold on to.`);
        if (rf.layers.truth && has) notes.push(`Answer: ${cmp.matched} of ${state.truth.atoms.length} real atoms are in the model (within ${TOL} Å); ${cmp.extra} model atom${cmp.extra === 1 ? '' : 's'} sit${cmp.extra === 1 ? 's' : ''} on nothing.`);
        $('xr-refine-status').innerHTML = `<div class="rm-badge rm-${cls}"><span class="rm-icon">${icon}</span><span><strong>${esc(head)}</strong></span></div>` + notes.map(t => `<p class="dp-hint">${t}</p>`).join('');
        $('xr-undo').disabled = !rf.undo.length || busy;
        for (const id of ['xr-refine', 'xr-addpeak', 'xr-auto']) $(id).disabled = busy || (!has && id !== 'xr-addpeak') || (id !== 'xr-refine' && !has);
    }

    function highestPeak() {
        const rf = state.rf, { d, Fc, r } = fitNow();
        if (!rf.model.length) return null;
        const diff = E.synthesize(d.refl, E.mapCoefficients('fofc', d.obs.amp, Fc, d.obs.free, r.k), 0, state.a, N);
        return E.peaks(diff, N, 0).find(p => rf.model.every(m => E.distance(m, p, state.a) > 0.9)) || null;
    }
    function addPeak() {
        const p = highestPeak();
        if (!p) return false;
        state.rf.model.push({ x: p.x, y: p.y, w: 6, bs: 1 });
        state.rf.sel = state.rf.model.length - 1;
        return true;
    }
    function runRefine(label, done) {
        const rf = state.rf, d = refineData();
        let rounds = 10, step = 1;
        busy = true;
        const tick = () => {
            step = E.refine(rf.model, d.refl, d.obs.amp, d.obs.free, state.B, state.a, { cycles: 6, step }).step;
            if (--rounds > 0 && step > 1e-3) { renderRefine(); requestAnimationFrame(tick); return; }
            busy = false; record(label); renderRefine(); if (done) done();
        };
        requestAnimationFrame(tick);
    }

    // ---------------------------------------------------------------- common
    function render() {
        if (state.tab === 'crystal') renderCrystal();
        else if (state.tab === 'phases') renderPhases();
        else renderRefine();
    }
    function syncControls() {
        $('xr-n').value = state.n; $('xr-n-value').textContent = `${state.n} × ${state.n}`;
        $('xr-a').value = state.a; $('xr-a-value').textContent = state.a + ' Å';
        $('xr-b').value = state.B; $('xr-b-value').textContent = state.B + ' Å²';
        $('xr-dmin').value = state.ph.dmin; $('xr-dmin-value').textContent = state.ph.dmin.toFixed(1) + ' Å';
        $('xr-rdmin').value = state.rf.dmin; $('xr-rdmin-value').textContent = state.rf.dmin.toFixed(1) + ' Å';
        $('xr-noise').value = Math.round(state.rf.noise * 100); $('xr-noise-value').textContent = Math.round(state.rf.noise * 100) + ' %';
    }
    function setTab(tab) {
        state.tab = tab;
        for (const b of document.querySelectorAll('.bl-tab')) b.classList.toggle('active', b.dataset.tab === tab);
        for (const t of ['crystal', 'phases', 'refine']) $('tab-' + t).hidden = t !== tab;
        for (const el of document.querySelectorAll('[data-for]')) el.hidden = !el.dataset.for.split(' ').includes(tab);
        render();
    }
    // the data of tab 3 depend on the crystal; a changed crystal means a new measurement and a fresh history
    function crystalChanged() { state.rf.data = null; state.rf.undo = []; state.rf.history = []; record('new data'); }

    // ---------------------------------------------------------------- events
    document.querySelector('.bl-tabs').addEventListener('click', e => { const b = e.target.closest('.bl-tab'); if (b && b.dataset.tab !== state.tab) setTab(b.dataset.tab); });

    $('xr-mol').innerHTML = Object.keys(E.MOLECULES).map(id => `<option value="${id}">${esc(E.MOLECULES[id].name)}</option>`).join('');
    $('xr-mol').addEventListener('change', e => { state.mol = e.target.value; loadMolecule(); render(); });
    $('xr-reset-mol').addEventListener('click', () => { loadMolecule(); render(); });
    $('xr-n').addEventListener('input', e => { state.n = +e.target.value; syncControls(); render(); });
    $('xr-a').addEventListener('input', e => {
        const a = +e.target.value, f = state.a / a;
        for (const at of state.truth.atoms.concat(state.rf.model)) { at.x = 0.5 + (at.x - 0.5) * f; at.y = 0.5 + (at.y - 0.5) * f; }
        state.a = a; crystalChanged(); syncControls(); render();
    });
    $('xr-b').addEventListener('input', e => { state.B = +e.target.value; crystalChanged(); syncControls(); render(); });
    $('xr-dmin').addEventListener('input', e => { state.ph.dmin = +e.target.value; syncControls(); render(); });
    $('xr-phase-src').addEventListener('change', e => { state.ph.src = e.target.value; if (e.target.value === 'random') state.ph.seed++; render(); });
    $('xr-amp-src').addEventListener('change', e => { state.ph.amp = e.target.value; render(); });
    $('xr-show-true').addEventListener('change', e => { state.ph.showTrue = e.target.checked; render(); });
    $('xr-show-phase').addEventListener('change', e => { state.ph.showPhase = e.target.checked; render(); });

    $('xr-rdmin').addEventListener('input', e => { state.rf.dmin = +e.target.value; crystalChanged(); syncControls(); render(); });
    $('xr-noise').addEventListener('input', e => { state.rf.noise = +e.target.value / 100; crystalChanged(); syncControls(); render(); });
    $('xr-newdata').addEventListener('click', () => { state.rf.seed++; state.rf.data = null; resetModel(state.rf.start); render(); });
    for (const b of document.querySelectorAll('[data-start]')) b.addEventListener('click', () => { if (!busy) { resetModel(b.dataset.start); render(); } });
    for (const k of Object.keys(state.rf.layers)) $('xr-layer-' + k).addEventListener('change', e => { state.rf.layers[k] = e.target.checked; render(); });
    $('xr-refine').addEventListener('click', () => { if (busy || !state.rf.model.length) return; snapshot(); runRefine('refined'); });
    $('xr-addpeak').addEventListener('click', () => { if (busy) return; snapshot(); if (addPeak()) record('atom added at a peak'); else state.rf.undo.pop(); render(); });
    $('xr-auto').addEventListener('click', () => { if (busy) return; snapshot(); if (addPeak()) runRefine('added + refined'); else { state.rf.undo.pop(); render(); } });
    $('xr-undo').addEventListener('click', () => { const u = state.rf.undo.pop(); if (!u || busy) return; state.rf.model = u.model; state.rf.history = u.history; state.rf.sel = -1; render(); });

    // dragging atoms of the crystal (tab 1)
    const pointerFrac = (canvas, e, cells) => {
        const b = canvas.getBoundingClientRect(), u = (e.clientX - b.left) / b.width * cells, v = (1 - (e.clientY - b.top) / b.height) * cells;
        return { x: u - Math.floor(u), y: v - Math.floor(v), px: b.width / cells };
    };
    const nearest = (atoms, p, px, radius) => {
        let best = -1, bd = radius;
        atoms.forEach((at, i) => { let dx = at.x - p.x, dy = at.y - p.y; dx -= Math.round(dx); dy -= Math.round(dy); const d = Math.hypot(dx, dy) * px; if (d < bd) { bd = d; best = i; } });
        return best;
    };
    (() => {
        const c = $('xr-crystal');
        let drag = -1;
        c.addEventListener('pointerdown', e => { const p = pointerFrac(c, e, state.n); drag = nearest(state.truth.atoms, p, p.px, 14); state.sel = drag; if (drag >= 0) c.setPointerCapture(e.pointerId); render(); });
        c.addEventListener('pointermove', e => { if (drag < 0) return; const p = pointerFrac(c, e, state.n); state.truth.atoms[drag].x = p.x; state.truth.atoms[drag].y = p.y; state.rf.data = null; render(); });
        const end = () => { if (drag >= 0) crystalChanged(); drag = -1; };
        c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
    })();

    // building the model (tab 3)
    (() => {
        const c = $('xr-build'), rf = state.rf;
        let drag = -1, moved = false;
        const remove = i => { if (i < 0 || busy) return; snapshot(); rf.model.splice(i, 1); rf.sel = -1; record('atom removed'); render(); };
        c.addEventListener('pointerdown', e => {
            if (busy) return;
            c.focus();
            const p = pointerFrac(c, e, 1), hit = nearest(rf.model, p, p.px, 11);
            snapshot();
            if (hit >= 0) { drag = hit; rf.sel = hit; moved = false; c.setPointerCapture(e.pointerId); }
            else { rf.model.push({ x: p.x, y: p.y, w: 6, bs: 1 }); rf.sel = rf.model.length - 1; record('atom added by hand'); }
            render();
        });
        c.addEventListener('pointermove', e => { if (drag < 0) return; const p = pointerFrac(c, e, 1); rf.model[drag].x = p.x; rf.model[drag].y = p.y; moved = true; render(); });
        const end = () => { if (drag < 0) return; if (moved) record('atom moved'); else rf.undo.pop(); drag = -1; render(); };
        c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
        c.addEventListener('dblclick', e => { const p = pointerFrac(c, e, 1); remove(nearest(rf.model, p, p.px, 11)); });
        c.addEventListener('keydown', e => { if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(rf.sel); } });
    })();

    // tooltips
    const tipFor = canvas => canvas.parentNode.querySelector('.rm-tip');
    const showTip = (canvas, e, html) => {
        const tip = tipFor(canvas), b = canvas.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
        tip.innerHTML = html; tip.hidden = false;
        tip.style.left = (x > b.width - 170 ? x - 160 : x + 14) + 'px'; tip.style.top = (y > b.height - 70 ? y - 60 : y + 14) + 'px';
    };
    for (const id of ['xr-pattern', 'xr-spots', 'xr-rchart']) $(id).addEventListener('pointerleave', () => { tipFor($(id)).hidden = true; if (id === 'xr-rchart' && state.rf.hover >= 0) { state.rf.hover = -1; render(); } });
    $('xr-pattern').addEventListener('pointermove', e => {
        const g = geo.pattern; if (!g) return;
        const b = e.target.getBoundingClientRect(), h = (e.clientX - b.left - g.S / 2) / g.unit, k = -(e.clientY - b.top - g.S / 2) / g.unit, q = Math.hypot(h, k);
        showTip(e.target, e, `<strong>h = ${h.toFixed(1)}, k = ${k.toFixed(1)}</strong><br>${q > 0.05 ? 'd = ' + (state.a / q).toFixed(2) + ' Å' : 'the direct beam'}${state.n > 1 && Math.abs(h - Math.round(h)) < 0.15 && Math.abs(k - Math.round(k)) < 0.15 && q > 0.5 ? `<br>reflection (${Math.round(h)}, ${Math.round(k)})` : ''}`);
    });
    $('xr-spots').addEventListener('pointermove', e => {
        const g = geo.spots, d = geo.spotsData; if (!g || !d) return;
        const b = e.target.getBoundingClientRect();
        let h = Math.round((e.clientX - b.left - g.S / 2) / g.unit), k = Math.round(-(e.clientY - b.top - g.S / 2) / g.unit), sgn = 1;
        if (h < 0 || (h === 0 && k < 0)) { h = -h; k = -k; sgn = -1; }
        const i = d.refl.findIndex(r => r.h === h && r.k === k);
        if (i < 0) { tipFor(e.target).hidden = true; return; }
        const used = d.refl[i].d >= state.ph.dmin - 1e-9;
        showTip(e.target, e, `<strong>reflection (${sgn * h}, ${sgn * k})</strong><br>d = ${d.refl[i].d.toFixed(2)} Å${used ? '' : ' · not used'}<br>amplitude ${d.amp[i].toFixed(1)}<br>phase ${Math.round(sgn * d.phase[i] * 180 / Math.PI)}° <em>(not measurable)</em>`);
    });
    $('xr-rchart').addEventListener('pointermove', e => {
        const g = geo.chart, hs = state.rf.history; if (!g || !hs.length) return;
        const b = e.target.getBoundingClientRect(), x = e.clientX - b.left;
        let best = 0;
        hs.forEach((_, i) => { if (Math.abs(g.X(i) - x) < Math.abs(g.X(best) - x)) best = i; });
        const hst = hs[best], f = v => (isFinite(v) ? v.toFixed(3) : '–');
        showTip(e.target, e, `<strong>${esc(hst.label)}</strong><br>${hst.atoms} atoms<br>R work ${f(hst.rwork)}<br>R free ${f(hst.rfree)}`);
        if (state.rf.hover !== best) { state.rf.hover = best; render(); }
    });

    window.addEventListener('resize', render);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(render);

    loadMolecule();
    syncControls();
    render();
})();

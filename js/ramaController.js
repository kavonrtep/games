/**
 * RAMACHANDRAN EXPLORER – CONTROLLER
 * ==================================
 * One state (residue, phi, psi) drives the 3D model, the marker on the plot,
 * the sliders and the list of clashes.
 */
(() => {
    const E = RamaEngine, V = RamaViews;
    const $ = id => document.getElementById(id);
    const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const deg = a => (a < 0 ? '−' : '') + Math.abs(Math.round(a)) + '°';

    const state = {
        res: 'ala', phi: -139, psi: 135, hover: -1,
        show: { vdw: false, clashes: true, planes: false, labels: true },
        layers: { trail: true, computed: false, points: true, contours: false, regions: true },
        trails: { ala: new Map(), gly: new Map(), pro: new Map() }
    };
    let ev = null, anim = null;

    const gl = RamaGL.create($('rm-gl'), $('rm-overlay'), { zoom: 0.19 });
    if (!gl) { $('rm-nogl').hidden = false; $('rm-gl').hidden = true; $('rm-overlay').hidden = true; }
    const plot = V.createPlot($('rm-plot'));

    const RES_NOTE = {
        ala: 'Side chain –CH₃. Its first carbon, Cβ, is what all residues except glycine have, so alanine stands for the general case.',
        gly: 'No side chain: a second hydrogen takes the place of Cβ. Glycine reaches conformations that are closed to every other residue.',
        pro: `The side chain closes a ring onto the backbone nitrogen. The ring holds φ near −65° (here ${deg(E.PRO_PHI.min)} to ${deg(E.PRO_PHI.max)}) and leaves no N–H for hydrogen bonds.`
    };
    const LEVEL = [
        { icon: '✓', cls: 'ok', text: 'No atoms too close: fully allowed' },
        { icon: '△', cls: 'warn', text: 'Tight: some contacts are inside the normal limit but not the outer limit' },
        { icon: '✕', cls: 'bad', text: 'Clash: these atoms would have to overlap' }
    ];
    const OBSERVED = [
        'In real proteins this conformation is practically never seen (outlier).',
        'In real proteins it is rare but does occur (allowed region).',
        'In real proteins it is common (favoured region, where 98 % of residues are).'
    ];
    const OBS_NAME = { ala: 'non-Gly, non-Pro residues', gly: 'glycines', pro: 'prolines' };

    function clampPhi(phi) { return state.res === 'pro' ? Math.max(E.PRO_PHI.min, Math.min(E.PRO_PHI.max, phi)) : phi; }

    // ---------------------------------------------------------------- rendering
    function render() {
        const { res, phi, psi } = state;
        const xyz = E.coords(res, phi, psi);
        ev = E.evaluate(res, phi, psi, xyz);
        if (state.hover >= ev.clashes.length) state.hover = -1;

        // remember what has been visited (2° cells)
        const key = Math.min(179, Math.floor((phi + 180) / 2)) + ',' + Math.min(179, Math.floor((psi + 180) / 2));
        const trail = state.trails[res];
        if (!trail.has(key)) { trail.set(key, E.levelAt(res, clampPhi(-179 + 2 * +key.split(',')[0]), -179 + 2 * +key.split(',')[1])); }

        if (gl) gl.setScene(V.scene(res, E.toResidueFrame(xyz), ev, Object.assign({ hover: state.hover }, state.show)));
        plot.draw({ res, phi, psi, level: ev.level, layers: state.layers, trail });

        $('rm-phi').value = phi; $('rm-psi').value = psi;
        $('rm-phi-value').textContent = deg(phi); $('rm-psi-value').textContent = deg(psi);
        renderStatus();
        const n = trail.size, c = [0, 0, 0];
        for (const lv of trail.values()) c[lv]++;
        $('rm-trail-count').textContent = n ? `${n} tried: ${c[0]} allowed, ${c[1]} tight, ${c[2]} clashing` : '';
    }

    function renderStatus() {
        const { res, phi, psi } = state, lv = LEVEL[ev.level], obs = V.observedClass(res, phi, psi);
        let extra = '';
        if (ev.level === 2 && obs === 2) extra = ' The hard-sphere model is too strict here: real bond angles open by a few degrees and atoms are slightly soft.';
        if (ev.level === 0 && obs === 0) extra = ' No clash, but nothing favourable either: sterics say what is possible, not what is preferred.';
        $('rm-status').innerHTML =
            `<div class="rm-badge rm-${lv.cls}"><span class="rm-icon">${lv.icon}</span><span><strong>φ = ${deg(phi)}, ψ = ${deg(psi)}</strong> · ${esc(lv.text)}</span></div>` +
            `<p class="dp-hint">${OBSERVED[obs]}${extra}</p>`;

        const m = E.model(res), label = id => m.atoms[m.index[id]].label;
        if (!ev.clashes.length) { $('rm-clashes').innerHTML = `<p class="dp-hint">All ${m.pairs.length} pairs of non-bonded atoms whose distance depends on φ or ψ are far enough apart.</p>`; return; }
        let h = '<table class="bl-table rm-table"><thead><tr><th>atoms</th><th>distance</th><th>normal limit</th><th>outer limit</th><th>too close by</th><th></th></tr></thead><tbody>';
        ev.clashes.forEach((c, i) => {
            h += `<tr data-i="${i}" class="${i === state.hover ? 'sel' : ''}"><td>${esc(label(c.a))} ··· ${esc(label(c.b))}</td><td>${c.d.toFixed(2)} Å</td><td>${c.normal.toFixed(1)} Å</td><td>${c.outer.toFixed(1)} Å</td>` +
                `<td>${(c.normal - c.d).toFixed(2)} Å</td><td><span class="rm-pill rm-${c.severity === 2 ? 'bad' : 'warn'}">${c.severity === 2 ? '✕ clash' : '△ tight'}</span></td></tr>`;
        });
        $('rm-clashes').innerHTML = h + '</tbody></table><p class="dp-hint">Point at a row to find the pair in the model.</p>';
    }

    function renderLegend() {
        const L = state.layers, items = [];
        const sw = (cls, text) => items.push(`<span class="rm-key"><i class="${cls}"></i>${text}</span>`);
        sw('rm-k-marker', 'current conformation');
        if (L.trail) { sw('rm-k-ok', 'tried: allowed'); sw('rm-k-warn', 'tight'); sw('rm-k-bad', 'clash'); }
        if (L.computed) { sw('rm-k-full', 'computed: fully allowed'); sw('rm-k-outer', 'computed: outer limit'); if (state.res === 'pro') sw('rm-k-ring', 'ring cannot close'); }
        if (L.points) sw('rm-k-point', `observed ${OBS_NAME[state.res]} (${Math.min(2500, RamaData[state.res].total).toLocaleString('en')} of ${RamaData[state.res].total.toLocaleString('en')})`);
        if (L.contours) { sw('rm-k-fav', 'observed: favoured'); sw('rm-k-allowed', 'observed: allowed'); }
        $('rm-legend').innerHTML = items.join('');
    }

    function renderResidue() {
        const r = E.RESIDUES[state.res];
        $('rm-res-name').textContent = `· ${r.name}, ${E.model(state.res).atoms.length} atoms`;
        $('rm-res-note').textContent = RES_NOTE[state.res];
        const phi = $('rm-phi');
        phi.min = state.res === 'pro' ? E.PRO_PHI.min : -180; phi.max = state.res === 'pro' ? E.PRO_PHI.max : 180;
        for (const b of $('rm-presets').querySelectorAll('button')) {
            const p = E.PRESETS.find(q => q.id === b.dataset.id);
            b.disabled = clampPhi(p.phi) !== p.phi;
        }
        renderLegend();
    }

    // ---------------------------------------------------------------- changing the state
    function setAngles(phi, psi) {
        state.phi = clampPhi(Math.max(-180, Math.min(180, Math.round(phi))));
        state.psi = Math.max(-180, Math.min(180, Math.round(psi)));
        render();
    }
    function stopAnim() { if (anim) { cancelAnimationFrame(anim); anim = null; } }
    function animateTo(phi, psi) {
        stopAnim();
        const f0 = state.phi, s0 = state.psi;
        // shortest way round, except that proline cannot leave its phi range
        const df = state.res === 'pro' ? phi - f0 : E.wrap(phi - f0), ds = E.wrap(psi - s0);
        const t0 = performance.now(), T = 700;
        const step = now => {
            const u = Math.min(1, (now - t0) / T), k = u * u * (3 - 2 * u);
            const f = u === 1 ? phi : E.wrap(f0 + df * k), s = u === 1 ? psi : E.wrap(s0 + ds * k);
            state.phi = clampPhi(Math.round(f)); state.psi = Math.round(s);
            render();
            anim = u < 1 ? requestAnimationFrame(step) : null;
        };
        anim = requestAnimationFrame(step);
    }

    // ---------------------------------------------------------------- events
    $('rm-presets').innerHTML = E.PRESETS.map(p => `<button data-id="${p.id}" title="φ = ${deg(p.phi)}, ψ = ${deg(p.psi)}">${esc(p.name)}</button>`).join('');
    $('rm-presets').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const p = E.PRESETS.find(q => q.id === b.dataset.id); animateTo(p.phi, p.psi); });

    $('rm-phi').addEventListener('input', e => { stopAnim(); setAngles(+e.target.value, state.psi); });
    $('rm-psi').addEventListener('input', e => { stopAnim(); setAngles(state.phi, +e.target.value); });

    $('rm-res').addEventListener('change', e => {
        stopAnim();
        state.res = e.target.value; state.hover = -1;
        if (state.res === 'pro' && clampPhi(state.phi) !== state.phi) state.phi = E.PRO_PHI.ideal;
        renderResidue(); render();
    });

    for (const k of Object.keys(state.show)) $('rm-show-' + k).addEventListener('change', e => { state.show[k] = e.target.checked; render(); });
    for (const k of Object.keys(state.layers)) $('rm-layer-' + k).addEventListener('change', e => { state.layers[k] = e.target.checked; renderLegend(); render(); });
    $('rm-clear-trail').addEventListener('click', () => { state.trails[state.res].clear(); render(); });

    // plot: drag / click sets both angles, hover explains a point
    const pc = $('rm-plot'), tip = $('rm-tip');
    let dragging = false;
    const COMPUTED = ['fully allowed', 'outer limit', 'clash', 'ring cannot close'];
    const OBS_SHORT = ['outlier', 'allowed', 'favoured'];
    pc.addEventListener('pointerdown', e => { const a = plot.anglesAt(e); if (!a.inside) return; stopAnim(); dragging = true; pc.setPointerCapture(e.pointerId); pc.focus(); setAngles(a.phi, a.psi); });
    pc.addEventListener('pointermove', e => {
        const a = plot.anglesAt(e);
        if (dragging) setAngles(a.phi, a.psi);
        if (!a.inside) { tip.hidden = true; return; }
        const noRing = state.res === 'pro' && clampPhi(a.phi) !== a.phi;
        const lv = noRing ? 3 : E.levelAt(state.res, a.phi, a.psi);
        tip.innerHTML = `<strong>φ ${deg(a.phi)}, ψ ${deg(a.psi)}</strong><br>hard spheres: ${COMPUTED[lv]}<br>in proteins: ${OBS_SHORT[V.observedClass(state.res, a.phi, a.psi)]}`;
        tip.hidden = false;
        const r = pc.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        tip.style.left = (x > r.width - 170 ? x - 160 : x + 14) + 'px';
        tip.style.top = (y > r.height - 80 ? y - 66 : y + 14) + 'px';
    });
    const endDrag = () => { dragging = false; };
    pc.addEventListener('pointerup', endDrag); pc.addEventListener('pointercancel', endDrag);
    pc.addEventListener('pointerleave', () => { tip.hidden = true; });
    pc.addEventListener('keydown', e => {
        const d = e.shiftKey ? 10 : 1, move = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] }[e.key];
        if (!move) return;
        e.preventDefault(); stopAnim();
        setAngles(state.phi + move[0], state.psi + move[1]);
    });

    // clash table: point at a row to highlight the pair in the model
    const tableHover = i => {
        if (i === state.hover) return;
        state.hover = i;
        for (const tr of $('rm-clashes').querySelectorAll('tr[data-i]')) tr.classList.toggle('sel', +tr.dataset.i === i);
        if (gl) gl.setScene(V.scene(state.res, E.toResidueFrame(E.coords(state.res, state.phi, state.psi)), ev, Object.assign({ hover: i }, state.show)));
    };
    $('rm-clashes').addEventListener('mouseover', e => { const tr = e.target.closest('tr[data-i]'); tableHover(tr ? +tr.dataset.i : -1); });
    $('rm-clashes').addEventListener('mouseleave', () => tableHover(-1));

    window.addEventListener('resize', render);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(render);

    renderResidue();
    render();
})();

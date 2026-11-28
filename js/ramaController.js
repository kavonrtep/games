/**
 * RAMACHANDRAN EXPLORER – CONTROLLER
 * ==================================
 * One state (residue, phi, psi) drives both tabs:
 *   one   – a single residue between two peptide units, its clashes;
 *   chain – a chain in which every residue has these angles: helices, strands, hydrogen bonds.
 * Each tab has its own 3D view and its own copy of the plot; sliders and presets are shared.
 */
(() => {
    const E = RamaEngine, V = RamaViews;
    const $ = id => document.getElementById(id);
    const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const deg = a => (a < 0 ? '−' : '') + Math.abs(Math.round(a)) + '°';
    const num = (x, d) => (x < 0 ? '−' : '') + Math.abs(x).toFixed(d);

    const state = {
        tab: 'one', res: 'ala', phi: -139, psi: 135, hover: -1, len: 12,
        show: { vdw: false, clashes: true, planes: false, labels: true },
        chain: { hbonds: true, side: true, axis: true, labels: true },
        layers: { hbonds: false, trail: true, computed: false, points: true, contours: false, regions: true },
        trails: { ala: new Map(), gly: new Map(), pro: new Map() }
    };
    let ev = null, anim = null;
    // the chain tab is always poly-alanine
    const res = () => (state.tab === 'chain' ? 'ala' : state.res);

    // ---------------------------------------------------------------- views
    function makeView(glId, overlayId, zoom) {
        const canvas = $(glId), view = RamaGL.create(canvas, $(overlayId), { zoom });
        if (!view) { canvas.hidden = true; $(overlayId).hidden = true; canvas.parentNode.querySelector('.rm-nogl').hidden = false; }
        return view;
    }
    const views = { one: makeView('rm-gl', 'rm-overlay', 0.19), chain: makeView('rm-gl2', 'rm-overlay2', 0.06) };
    const plots = {};
    for (const [tab, id] of [['one', 'rm-plot'], ['chain', 'rm-plot2']]) {
        const canvas = $(id), wrap = canvas.parentNode;
        plots[tab] = { canvas, plot: V.createPlot(canvas), tip: wrap.querySelector('.rm-tip'), legend: wrap.parentNode.querySelector('.rm-legend') };
    }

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
    const HB_SHORT = { 2: 'i → i+2', 3: 'i → i+3', 4: 'i → i+4', 5: 'i → i+5' };

    function clampPhi(phi) { return res() === 'pro' ? Math.max(E.PRO_PHI.min, Math.min(E.PRO_PHI.max, phi)) : phi; }

    // ---------------------------------------------------------------- rendering
    function render() {
        const r = res(), { phi, psi } = state;
        const xyz = E.coords(r, phi, psi);
        ev = E.evaluate(r, phi, psi, xyz);
        if (state.hover >= ev.clashes.length) state.hover = -1;

        // remember what has been visited (2° cells)
        const ci = Math.min(179, Math.floor((phi + 180) / 2)), cj = Math.min(179, Math.floor((psi + 180) / 2));
        const trail = state.trails[r];
        if (!trail.has(ci + ',' + cj)) trail.set(ci + ',' + cj, E.levelAt(r, clampPhi(-179 + 2 * ci), -179 + 2 * cj));

        if (state.tab === 'one') {
            if (views.one) views.one.setScene(V.scene(r, E.toResidueFrame(xyz), ev, Object.assign({ hover: state.hover }, state.show)));
            renderOne();
        } else {
            renderChain();
        }
        const layers = Object.assign({}, state.layers, { hbonds: state.tab === 'chain' && state.layers.hbonds });
        plots[state.tab].plot.draw({ res: r, phi, psi, level: ev.level, layers, trail });

        $('rm-phi').value = phi; $('rm-psi').value = psi;
        $('rm-phi-value').textContent = deg(phi); $('rm-psi-value').textContent = deg(psi);
        const n = trail.size, c = [0, 0, 0];
        for (const lv of trail.values()) c[lv]++;
        $('rm-trail-count').textContent = n ? `${n} tried: ${c[0]} allowed, ${c[1]} tight, ${c[2]} clashing` : '';
    }

    function badge(extraText) {
        const lv = LEVEL[ev.level];
        return `<div class="rm-badge rm-${lv.cls}"><span class="rm-icon">${lv.icon}</span><span><strong>φ = ${deg(state.phi)}, ψ = ${deg(state.psi)}</strong> · ${esc(extraText || lv.text)}</span></div>`;
    }

    // ---- tab 1: one residue
    function renderOne() {
        const r = res(), { phi, psi } = state, obs = V.observedClass(r, phi, psi);
        let extra = '';
        if (ev.level === 2 && obs === 2) extra = ' The hard-sphere model is too strict here: real bond angles open by a few degrees and atoms are slightly soft.';
        if (ev.level === 0 && obs === 0) extra = ' No clash, but nothing favourable either: sterics say what is possible, not what is preferred.';
        $('rm-status').innerHTML = badge() + `<p class="dp-hint">${OBSERVED[obs]}${extra}</p>`;

        const m = E.model(r), label = id => m.atoms[m.index[id]].label;
        if (!ev.clashes.length) { $('rm-clashes').innerHTML = `<p class="dp-hint">All ${m.pairs.length} pairs of non-bonded atoms whose distance depends on φ or ψ are far enough apart.</p>`; return; }
        let h = '<table class="bl-table rm-table"><thead><tr><th>atoms</th><th>distance</th><th>normal limit</th><th>outer limit</th><th>too close by</th><th></th></tr></thead><tbody>';
        ev.clashes.forEach((c, i) => {
            h += `<tr data-i="${i}" class="${i === state.hover ? 'sel' : ''}"><td>${esc(label(c.a))} ··· ${esc(label(c.b))}</td><td>${c.d.toFixed(2)} Å</td><td>${c.normal.toFixed(1)} Å</td><td>${c.outer.toFixed(1)} Å</td>` +
                `<td>${(c.normal - c.d).toFixed(2)} Å</td><td><span class="rm-pill rm-${c.severity === 2 ? 'bad' : 'warn'}">${c.severity === 2 ? '✕ clash' : '△ tight'}</span></td></tr>`;
        });
        $('rm-clashes').innerHTML = h + '</tbody></table><p class="dp-hint">Point at a row to find the pair in the model.</p>';
    }

    // ---- tab 2: a regular chain
    function describe(phi, psi, n) {
        const chain = E.buildChain(n, phi, psi), hp = E.helixParams(chain), hb = E.chainHbonds(chain), col = E.chainCollisions(chain);
        const count = {};
        for (const b of hb) count[b.k] = (count[b.k] || 0) + 1;
        const kinds = Object.keys(count).map(Number).sort((a, b) => count[b] - count[a]);
        return { chain, hp, hb, col, count, kinds, main: kinds[0] || 0 };
    }
    const handText = hp => (hp.handed === 'none' ? 'no handedness' : hp.perTurn < 2.05 ? 'zigzag, almost flat' : hp.handed + '-handed');
    const hbText = d => (d.kinds.length ? d.kinds.map(k => `${d.count[k]} × ${HB_SHORT[k] || 'i → i+' + k}`).join(', ') : 'none');

    function shapeName(d) {
        const hp = d.hp;
        if (d.main === 4) return 'α-helix pattern';
        if (d.main === 3) return '3₁₀-helix pattern';
        if (d.main === 5) return 'π-helix pattern';
        if (d.main === 2) return 'ribbon of γ-turns';
        if (hp.rise < 0.6) return 'flat ring';
        if (hp.perTurn < 2.35 && hp.rise > 2.8) return 'extended strand';
        return 'open helix without hydrogen bonds';
    }

    function renderChain() {
        const { phi, psi } = state, d = describe(phi, psi, state.len), hp = d.hp;
        const frame = E.chainInAxisFrame(d.chain, hp);
        let extent = 1;
        for (const p of frame.atoms) extent = Math.max(extent, Math.hypot(p[0], p[1], p[2]));
        if (views.chain) {
            views.chain.setZoom(0.95 / (extent + 0.6));
            views.chain.setScene(V.chainScene(d.chain, frame.atoms, d.hb, d.col, Object.assign({ extent: extent + 1 }, state.chain)));
        }
        $('rm-chain-name').textContent = `· ${state.len} residues, ${d.chain.atoms.length} atoms`;

        const name = shapeName(d), obs = V.observedClass('ala', phi, psi);
        let note = OBSERVED[obs];
        if (d.col.length) {
            const a = d.chain.atoms[d.col[0].i], b = d.chain.atoms[d.col[0].j];
            note = `<span class="dp-red">The chain runs into itself</span>: ${d.col.length} pairs of atoms overlap, the worst ${esc(a.name)} of residue ${a.res} and ${esc(b.name)} of residue ${b.res} at ${d.col[0].d.toFixed(2)} Å. ` + note;
        } else if (!d.hb.length && name === 'extended strand') {
            note += ' The C=O and N–H groups point sideways, alternately left and right: a strand finds its hydrogen bonds in a neighbouring strand, and together they make a β-sheet.';
        } else if (d.main && ev.level === 2) {
            note += obs === 2 ? ' The rigid hard-sphere model reports a clash inside each residue (tab 1), but real chains relieve it by opening bond angles a little.'
                : ' The hydrogen bonds would form, but each residue clashes with its own neighbours first (tab 1).';
        }
        const fact = (v, l) => `<div class="rm-fact"><b>${v}</b><small>${l}</small></div>`;
        $('rm-status').innerHTML = badge(name + (ev.level === 2 ? ' · but each residue clashes' : '')) +
            '<div class="rm-facts">' +
            fact(isFinite(hp.perTurn) ? hp.perTurn.toFixed(2) : '∞', 'residues per turn') +
            fact(hp.rise.toFixed(2) + ' Å', 'rise per residue') +
            fact(isFinite(hp.pitch) ? hp.pitch.toFixed(1) + ' Å' : '–', 'pitch (rise per turn)') +
            fact(hp.radius.toFixed(2) + ' Å', 'radius at Cα') +
            fact(handText(hp), 'direction of winding') +
            fact(hbText(d), 'hydrogen bonds C=O(i) ··· H–N') +
            `</div><p class="dp-hint">${note}</p>`;

        // reference conformations, all computed with the same engine
        let h = '<table class="bl-table rm-table"><thead><tr><th>regular structure</th><th>φ</th><th>ψ</th><th>residues / turn</th><th>rise</th><th>winding</th><th>hydrogen bonds</th></tr></thead><tbody>';
        for (const p of E.PRESETS) {
            if (p.id === 'zero') continue;
            const q = describe(p.phi, p.psi, state.len), here = p.phi === phi && p.psi === psi;
            h += `<tr class="rm-go${here ? ' rm-here' : ''}" data-id="${p.id}"><td>${esc(p.name)}</td><td>${deg(p.phi)}</td><td>${deg(p.psi)}</td><td>${q.hp.perTurn.toFixed(2)}</td><td>${q.hp.rise.toFixed(2)} Å</td><td>${handText(q.hp)}</td><td>${hbText(q)}${q.col.length ? ' <span class="rm-pill rm-bad">✕ collides</span>' : ''}</td></tr>`;
        }
        $('rm-clashes').innerHTML = h + '</tbody></table><p class="dp-hint">Click a row to go there. The numbers are measured on this rigid model, so they differ a little from textbook values.</p>';
    }

    function renderLegend() {
        const L = state.layers, r = res(), items = [];
        const sw = (cls, text, style) => items.push(`<span class="rm-key"><i class="${cls}"${style ? ` style="${style}"` : ''}></i>${text}</span>`);
        sw('rm-k-marker', 'current conformation');
        if (state.tab === 'chain') {
            for (const k of [3, 4, 5, 2]) sw('rm-k-hb', `bond ${V.HB_NAME[k]}`, `border-top-color:${V.HB_HEX[k]}`);
            if (L.hbonds) items.push('<span class="rm-key">shaded areas: where that bond forms in a regular chain</span>');
        }
        if (L.trail) { sw('rm-k-ok', 'tried: allowed'); sw('rm-k-warn', 'tight'); sw('rm-k-bad', 'clash'); }
        if (L.computed) { sw('rm-k-full', 'computed: fully allowed'); sw('rm-k-outer', 'computed: outer limit'); if (r === 'pro') sw('rm-k-ring', 'ring cannot close'); }
        if (L.points) sw('rm-k-point', `observed ${OBS_NAME[r]} (${Math.min(2500, RamaData[r].total).toLocaleString('en')} of ${RamaData[r].total.toLocaleString('en')})`);
        if (L.contours) { sw('rm-k-fav', 'observed: favoured'); sw('rm-k-allowed', 'observed: allowed'); }
        plots[state.tab].legend.innerHTML = items.join('');
    }

    function renderFrame() {
        const r = res();
        $('rm-res-name').textContent = `· ${E.RESIDUES[state.res].name}, ${E.model(state.res).atoms.length} atoms`;
        $('rm-res-note').textContent = RES_NOTE[state.res];
        $('rm-detail-title').textContent = state.tab === 'chain' ? 'This chain' : 'This conformation';
        $('rm-len').value = state.len; $('rm-len-value').textContent = state.len;
        const phi = $('rm-phi');
        phi.min = r === 'pro' ? E.PRO_PHI.min : -180; phi.max = r === 'pro' ? E.PRO_PHI.max : 180;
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
        const df = res() === 'pro' ? phi - f0 : E.wrap(phi - f0), ds = E.wrap(psi - s0);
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
    const goPreset = id => { const p = E.PRESETS.find(q => q.id === id); if (p && clampPhi(p.phi) === p.phi) animateTo(p.phi, p.psi); };

    function setTab(tab) {
        stopAnim();
        state.tab = tab; state.hover = -1;
        for (const b of document.querySelectorAll('.bl-tab')) b.classList.toggle('active', b.dataset.tab === tab);
        $('tab-one').hidden = tab !== 'one'; $('tab-chain').hidden = tab !== 'chain';
        for (const el of document.querySelectorAll('[data-for]')) el.hidden = !el.dataset.for.split(' ').includes(tab);
        if (clampPhi(state.phi) !== state.phi) state.phi = E.PRO_PHI.ideal;
        renderFrame(); render();
    }

    // ---------------------------------------------------------------- events
    document.querySelector('.bl-tabs').addEventListener('click', e => { const b = e.target.closest('.bl-tab'); if (b && b.dataset.tab !== state.tab) setTab(b.dataset.tab); });

    $('rm-presets').innerHTML = E.PRESETS.map(p => `<button data-id="${p.id}" title="φ = ${deg(p.phi)}, ψ = ${deg(p.psi)}">${esc(p.name)}</button>`).join('');
    $('rm-presets').addEventListener('click', e => { const b = e.target.closest('button'); if (b) goPreset(b.dataset.id); });

    $('rm-phi').addEventListener('input', e => { stopAnim(); setAngles(+e.target.value, state.psi); });
    $('rm-psi').addEventListener('input', e => { stopAnim(); setAngles(state.phi, +e.target.value); });
    $('rm-len').addEventListener('input', e => { state.len = +e.target.value; $('rm-len-value').textContent = state.len; render(); });

    $('rm-res').addEventListener('change', e => {
        stopAnim();
        state.res = e.target.value; state.hover = -1;
        if (clampPhi(state.phi) !== state.phi) state.phi = E.PRO_PHI.ideal;
        renderFrame(); render();
    });

    for (const k of Object.keys(state.show)) $('rm-show-' + k).addEventListener('change', e => { state.show[k] = e.target.checked; render(); });
    for (const k of Object.keys(state.chain)) $('rm-chain-' + k).addEventListener('change', e => { state.chain[k] = e.target.checked; render(); });
    for (const k of Object.keys(state.layers)) $('rm-layer-' + k).addEventListener('change', e => { state.layers[k] = e.target.checked; renderLegend(); render(); });
    $('rm-clear-trail').addEventListener('click', () => { state.trails[res()].clear(); render(); });

    // plots: drag / click sets both angles, hover explains a point
    const COMPUTED = ['fully allowed', 'outer limit', 'clash', 'ring cannot close'];
    const OBS_SHORT = ['outlier', 'allowed', 'favoured'];
    for (const tab of Object.keys(plots)) {
        const { canvas: pc, plot, tip } = plots[tab];
        let dragging = false;
        pc.addEventListener('pointerdown', e => { const a = plot.anglesAt(e); if (!a.inside) return; stopAnim(); dragging = true; pc.setPointerCapture(e.pointerId); pc.focus(); setAngles(a.phi, a.psi); });
        pc.addEventListener('pointermove', e => {
            const a = plot.anglesAt(e), r = res();
            if (dragging) setAngles(a.phi, a.psi);
            if (!a.inside) { tip.hidden = true; return; }
            const lv = clampPhi(a.phi) !== a.phi ? 3 : E.levelAt(r, a.phi, a.psi);
            let html = `<strong>φ ${deg(a.phi)}, ψ ${deg(a.psi)}</strong><br>hard spheres: ${COMPUTED[lv]}<br>in proteins: ${OBS_SHORT[V.observedClass(r, a.phi, a.psi)]}`;
            if (tab === 'chain') { const q = describe(a.phi, a.psi, 8); html += `<br>chain: ${num(q.hp.perTurn, 1)} res/turn, bonds ${q.main ? HB_SHORT[q.main] : 'none'}`; }
            tip.innerHTML = html; tip.hidden = false;
            const b = pc.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
            tip.style.left = (x > b.width - 190 ? x - 180 : x + 14) + 'px';
            tip.style.top = (y > b.height - 96 ? y - 82 : y + 14) + 'px';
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
    }

    // detail table: tab 1 – point at a clash to highlight the pair; tab 2 – click a reference structure to go there
    const tableHover = i => {
        if (state.tab !== 'one' || i === state.hover) return;
        state.hover = i;
        for (const tr of $('rm-clashes').querySelectorAll('tr[data-i]')) tr.classList.toggle('sel', +tr.dataset.i === i);
        if (views.one) views.one.setScene(V.scene(state.res, E.toResidueFrame(E.coords(state.res, state.phi, state.psi)), ev, Object.assign({ hover: i }, state.show)));
    };
    $('rm-clashes').addEventListener('mouseover', e => { const tr = e.target.closest('tr[data-i]'); tableHover(tr ? +tr.dataset.i : -1); });
    $('rm-clashes').addEventListener('mouseleave', () => tableHover(-1));
    $('rm-clashes').addEventListener('click', e => { const tr = e.target.closest('tr[data-id]'); if (tr) goPreset(tr.dataset.id); });

    window.addEventListener('resize', render);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(render);

    renderFrame();
    render();
})();

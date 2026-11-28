/**
 * RAMACHANDRAN EXPLORER – WebGL MOLECULE VIEW
 * ===========================================
 * A very small renderer for a few dozen atoms: spheres, cylinders, discs and flat
 * quads drawn as lit meshes in an orthographic view, with a 2D canvas on top for
 * labels. Translucent spheres are drawn back to front with depth writing, so two
 * overlapping van der Waals spheres show their line of intersection.
 *
 * scene = {
 *   spheres:   [{ p, r, color, alpha }],
 *   cylinders: [{ a, b, r, color, alpha }],
 *   discs:     [{ c, n, r, color }],              // centre, normal, radius
 *   quads:     [{ pts: [p0, p1, p2, p3], color, alpha }],
 *   labels:    [{ p, text, color, bold, dy }]
 * }
 * Colours are [r, g, b] in 0–1.
 */
const RamaGL = (() => {
    const VS = `
attribute vec3 aPos; attribute vec3 aNor;
uniform mat4 uModel; uniform mat3 uRot; uniform vec3 uCenter; uniform float uScale; uniform float uAspect;
varying vec3 vNor;
void main() {
    vec4 w = uModel * vec4(aPos, 1.0);
    vec3 v = uRot * (w.xyz - uCenter) * uScale;
    vNor = uRot * (mat3(uModel) * aNor);
    gl_Position = vec4(v.x / uAspect, v.y, -v.z * 0.08, 1.0);
}`;
    const FS = `
precision mediump float;
uniform vec3 uColor; uniform float uAlpha; uniform float uTwoSided; uniform float uFlat;
varying vec3 vNor;
void main() {
    vec3 n = normalize(vNor);
    float nz = mix(n.z, abs(n.z), uTwoSided);
    vec3 l = normalize(vec3(-0.35, 0.45, 0.82));
    float d = dot(n, l); d = mix(max(d, 0.0), abs(d), uTwoSided);
    vec3 h = normalize(l + vec3(0.0, 0.0, 1.0));
    float s = pow(max(dot(n, h), 0.0), 40.0) * (1.0 - uTwoSided);
    float edge = 1.0 - 0.25 * pow(1.0 - max(nz, 0.0), 3.0);
    vec3 c = uColor * (0.42 + 0.58 * d) * edge + vec3(0.28) * s;
    gl_FragColor = vec4(mix(c, uColor, uFlat), uAlpha);
}`;

    function sphereMesh(nLat, nLon) {
        const pos = [], idx = [];
        for (let i = 0; i <= nLat; i++) {
            const t = Math.PI * i / nLat;
            for (let j = 0; j <= nLon; j++) {
                const f = 2 * Math.PI * j / nLon;
                pos.push(Math.sin(t) * Math.cos(f), Math.cos(t), Math.sin(t) * Math.sin(f));
            }
        }
        for (let i = 0; i < nLat; i++) for (let j = 0; j < nLon; j++) {
            const a = i * (nLon + 1) + j, b = a + nLon + 1;
            idx.push(a, a + 1, b, b, a + 1, b + 1);
        }
        return { pos, nor: pos.slice(), idx };
    }
    // unit cylinder along z from 0 to 1, radius 1, with caps
    function cylinderMesh(n) {
        const pos = [], nor = [], idx = [];
        for (let j = 0; j <= n; j++) {
            const f = 2 * Math.PI * j / n, c = Math.cos(f), s = Math.sin(f);
            pos.push(c, s, 0, c, s, 1); nor.push(c, s, 0, c, s, 0);
        }
        for (let j = 0; j < n; j++) { const a = 2 * j; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
        for (const z of [0, 1]) {
            const base = pos.length / 3;
            pos.push(0, 0, z); nor.push(0, 0, z ? 1 : -1);
            for (let j = 0; j <= n; j++) { const f = 2 * Math.PI * j / n; pos.push(Math.cos(f), Math.sin(f), z); nor.push(0, 0, z ? 1 : -1); }
            for (let j = 0; j < n; j++) z ? idx.push(base, base + 1 + j, base + 2 + j) : idx.push(base, base + 2 + j, base + 1 + j);
        }
        return { pos, nor, idx };
    }

    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
    // 3×3 matrices as row-major arrays of 9
    const mmul = (A, B) => { const C = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]; return C; };
    const rotX = a => [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)];
    const rotY = a => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)];
    const apply = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];

    /**
     * canvas: the WebGL canvas, overlay: a 2D canvas of the same size placed on top of it.
     * Returns null when WebGL is not available.
     */
    function create(canvas, overlay, opts) {
        const o = Object.assign({ background: [0.93, 0.925, 0.905], zoom: 0.16, rotation: mmul(rotX(0.32), rotY(-0.45)) }, opts);
        const gl = canvas.getContext('webgl', { antialias: true, alpha: false }) || canvas.getContext('experimental-webgl');
        if (!gl) return null;
        const ctx = overlay.getContext('2d');

        const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
        const prog = gl.createProgram();
        gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
        gl.useProgram(prog);
        const U = {}; for (const n of ['uModel', 'uRot', 'uCenter', 'uScale', 'uAspect', 'uColor', 'uAlpha', 'uTwoSided', 'uFlat']) U[n] = gl.getUniformLocation(prog, n);
        const aPos = gl.getAttribLocation(prog, 'aPos'), aNor = gl.getAttribLocation(prog, 'aNor');
        gl.enableVertexAttribArray(aPos); gl.enableVertexAttribArray(aNor);

        const upload = m => {
            const vp = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vp); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.pos), gl.STATIC_DRAW);
            const vn = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vn); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.nor), gl.STATIC_DRAW);
            const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(m.idx), gl.STATIC_DRAW);
            return { vp, vn, ib, count: m.idx.length };
        };
        const sphere = upload(sphereMesh(24, 36)), cyl = upload(cylinderMesh(20));
        const quadPos = gl.createBuffer(), quadNor = gl.createBuffer();
        const bind = m => {
            gl.bindBuffer(gl.ARRAY_BUFFER, m.vp); gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);
            gl.bindBuffer(gl.ARRAY_BUFFER, m.vn); gl.vertexAttribPointer(aNor, 3, gl.FLOAT, false, 0, 0);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib);
        };

        let R = o.rotation.slice(), fit = o.zoom, user = 1, center = [0, 0, 0];   // zoom = fit (set by the page) × user (wheel)
        let scene = { spheres: [], cylinders: [], discs: [], quads: [], labels: [] };
        let pending = false, cssW = 0, cssH = 0;

        function resize() {
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const w = canvas.clientWidth, h = canvas.clientHeight;
            if (!w || !h) return false;
            if (w !== cssW || h !== cssH || canvas.width !== Math.round(w * dpr)) {
                cssW = w; cssH = h;
                canvas.width = overlay.width = Math.round(w * dpr); canvas.height = overlay.height = Math.round(h * dpr);
            }
            return true;
        }

        const material = (color, alpha, twoSided, flat) => { gl.uniform3fv(U.uColor, color); gl.uniform1f(U.uAlpha, alpha == null ? 1 : alpha); gl.uniform1f(U.uTwoSided, twoSided ? 1 : 0); gl.uniform1f(U.uFlat, flat ? 1 : 0); };
        function drawSphere(s) {
            gl.uniformMatrix4fv(U.uModel, false, [s.r, 0, 0, 0, 0, s.r, 0, 0, 0, 0, s.r, 0, s.p[0], s.p[1], s.p[2], 1]);
            material(s.color, s.alpha);
            gl.drawElements(gl.TRIANGLES, sphere.count, gl.UNSIGNED_SHORT, 0);
        }
        function drawCyl(a, b, r, color, alpha) {
            const d = sub(b, a), L = Math.hypot(d[0], d[1], d[2]);
            if (L < 1e-6) return;
            const z = [d[0] / L, d[1] / L, d[2] / L];
            const x = norm(cross(Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], z)), y = cross(z, x);
            gl.uniformMatrix4fv(U.uModel, false, [x[0] * r, x[1] * r, x[2] * r, 0, y[0] * r, y[1] * r, y[2] * r, 0, d[0], d[1], d[2], 0, a[0], a[1], a[2], 1]);
            material(color, alpha);
            gl.drawElements(gl.TRIANGLES, cyl.count, gl.UNSIGNED_SHORT, 0);
        }
        const project = p => { const v = apply(R, sub(p, center)), zoom = fit * user; return [cssW / 2 + v[0] * zoom * cssH / 2, cssH / 2 - v[1] * zoom * cssH / 2, v[2]]; };

        function draw() {
            pending = false;
            if (!resize()) return;
            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.clearColor(o.background[0], o.background[1], o.background[2], 1);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
            // rotation is row-major; GLSL wants column-major
            gl.uniformMatrix3fv(U.uRot, false, [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]]);
            gl.uniform3fv(U.uCenter, center); gl.uniform1f(U.uScale, fit * user); gl.uniform1f(U.uAspect, canvas.width / canvas.height);

            // 1. opaque
            gl.disable(gl.BLEND); gl.depthMask(true); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
            bind(sphere);
            for (const s of scene.spheres) if (s.alpha == null || s.alpha >= 1) drawSphere(s);
            bind(cyl);
            for (const c of scene.cylinders) if (c.alpha == null || c.alpha >= 1) drawCyl(c.a, c.b, c.r, c.color, 1);
            for (const d of scene.discs) { const n = norm(d.n), t = 0.03; drawCyl([d.c[0] - n[0] * t, d.c[1] - n[1] * t, d.c[2] - n[2] * t], [d.c[0] + n[0] * t, d.c[1] + n[1] * t, d.c[2] + n[2] * t], d.r, d.color, 1); }

            // 2. translucent flat quads (peptide planes): no depth writing, both faces
            gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
            if (scene.quads.length) {
                gl.depthMask(false); gl.disable(gl.CULL_FACE);
                gl.uniformMatrix4fv(U.uModel, false, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
                for (const q of scene.quads) {
                    const [p0, p1, p2, p3] = q.pts, n = norm(cross(sub(p1, p0), sub(p3, p0)));
                    gl.bindBuffer(gl.ARRAY_BUFFER, quadPos); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([...p0, ...p1, ...p2, ...p0, ...p2, ...p3]), gl.DYNAMIC_DRAW);
                    gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);
                    gl.bindBuffer(gl.ARRAY_BUFFER, quadNor); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([...n, ...n, ...n, ...n, ...n, ...n]), gl.DYNAMIC_DRAW);
                    gl.vertexAttribPointer(aNor, 3, gl.FLOAT, false, 0, 0);
                    material(q.color, q.alpha, true, false);
                    gl.drawArrays(gl.TRIANGLES, 0, 6);
                }
                gl.depthMask(true); gl.enable(gl.CULL_FACE);
            }
            // 3. translucent spheres, back to front
            const tr = scene.spheres.filter(s => s.alpha != null && s.alpha < 1).map(s => ({ s, z: apply(R, sub(s.p, center))[2] })).sort((a, b) => a.z - b.z);
            if (tr.length) { bind(sphere); for (const t of tr) drawSphere(t.s); }
            gl.disable(gl.BLEND);

            // labels
            const dpr = canvas.width / cssW;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, cssW, cssH);
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
            for (const l of scene.labels) {
                const [x, y] = project(l.p);
                ctx.font = `${l.bold ? '600 ' : ''}${l.size || 12}px "Source Sans 3", "Segoe UI", sans-serif`;
                ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.strokeText(l.text, x + (l.dx || 0), y + (l.dy || 0));
                ctx.fillStyle = l.color || '#1f1e1b'; ctx.fillText(l.text, x + (l.dx || 0), y + (l.dy || 0));
            }
        }
        function requestDraw() { if (!pending) { pending = true; requestAnimationFrame(draw); } }

        // ---- interaction: drag to rotate, wheel to zoom, double click to reset
        let drag = null;
        canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
        canvas.addEventListener('pointermove', e => {
            if (!drag) return;
            const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
            drag = { x: e.clientX, y: e.clientY };
            R = mmul(mmul(rotX(dy * 0.01), rotY(dx * 0.01)), R);
            requestDraw();
        });
        const end = () => { drag = null; };
        canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
        canvas.addEventListener('wheel', e => { e.preventDefault(); user = Math.min(5, Math.max(0.4, user * Math.exp(-e.deltaY * 0.0012))); requestDraw(); }, { passive: false });
        canvas.addEventListener('dblclick', () => { R = o.rotation.slice(); user = 1; requestDraw(); });
        if (typeof ResizeObserver !== 'undefined') new ResizeObserver(requestDraw).observe(canvas);

        return {
            setScene(s) { scene = Object.assign({ spheres: [], cylinders: [], discs: [], quads: [], labels: [] }, s); requestDraw(); },
            setCenter(c) { center = c.slice(); requestDraw(); },
            setZoom(z) { fit = z; requestDraw(); },
            resetView() { R = o.rotation.slice(); user = 1; requestDraw(); },
            drawNow: draw, requestDraw
        };
    }

    return { create };
})();

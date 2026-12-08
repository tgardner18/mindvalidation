/* Mind Validation: optional three.js hero scene (EXPERIMENT, opt-in with ?scene=3d)
 *
 * A real 3D winter valley behind the hero: ridged mountains with a snow line, instanced snow-laden pines,
 * a log cabin that lights the snow around it, chimney smoke and drifting snowfall. The canvas is transparent,
 * so the page's own dark hero and the theme glow show through. It is purely decorative.
 *
 * Loaded on demand by js/themes.js (dynamic import), so visitors on the default SVG scene never download
 * three.js. If WebGL or the CDN is unavailable, mount() throws and themes.js falls back to the SVG scene.
 */
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

// ---------- small helpers ----------
function seeded(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

function makeNoise(seed) {
    const hash = (x, y) => {
        const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
        return s - Math.floor(s);
    };
    const value = (x, y) => {
        const ix = Math.floor(x), iy = Math.floor(y);
        const fx = x - ix, fy = y - iy;
        const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
        return mix(mix(hash(ix, iy), hash(ix + 1, iy), ux), mix(hash(ix, iy + 1), hash(ix + 1, iy + 1), ux), uy);
    };
    const fbm = (x, y, oct = 4) => {
        let sum = 0, amp = 0.5, f = 1, norm = 0;
        for (let i = 0; i < oct; i++) { sum += value(x * f, y * f) * amp; norm += amp; amp *= 0.5; f *= 2.03; }
        return sum / norm;
    };
    const ridged = (x, y, oct = 5) => {
        let sum = 0, amp = 0.55, f = 1, norm = 0;
        for (let i = 0; i < oct; i++) { sum += (1 - Math.abs(value(x * f, y * f) * 2 - 1)) * amp; norm += amp; amp *= 0.5; f *= 2.1; }
        return sum / norm;
    };
    return { value, fbm, ridged };
}

// Merge non-indexed geometries (position, normal, color) without needing the addons folder
function mergeGeos(geos) {
    const list = geos.map(g => (g.index ? g.toNonIndexed() : g));
    const total = list.reduce((n, g) => n + g.attributes.position.count, 0);
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
    let o = 0;
    list.forEach(g => {
        pos.set(g.attributes.position.array, o * 3);
        nor.set(g.attributes.normal.array, o * 3);
        col.set(g.attributes.color.array, o * 3);
        o += g.attributes.position.count;
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return out;
}

function paint(geo, fn) {
    const p = geo.attributes.position, c = new Float32Array(p.count * 3);
    const tmp = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
        fn(tmp, p.getX(i), p.getY(i), p.getZ(i), i);
        c[i * 3] = tmp.r; c[i * 3 + 1] = tmp.g; c[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return geo;
}

function radialTexture(stops) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    stops.forEach(([at, rgba]) => grad.addColorStop(at, rgba));
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

function logTexture() {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 128;
    const g = c.getContext('2d');
    const rows = 8, h = 128 / rows;
    for (let i = 0; i < rows; i++) {
        const y = i * h;
        const grad = g.createLinearGradient(0, y, 0, y + h);
        grad.addColorStop(0, '#7a4c2a'); grad.addColorStop(0.45, '#6a3f22'); grad.addColorStop(1, '#3d2314');
        g.fillStyle = grad;
        g.fillRect(0, y, 64, h);
        g.fillStyle = 'rgba(0,0,0,0.35)';
        g.fillRect(0, y + h - 2, 64, 2);
        g.fillStyle = 'rgba(255,200,140,0.12)';
        g.fillRect(0, y + 1, 64, 1);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
}

// ---------- the scene ----------
export function mount(container, spec, opts = {}) {
    const phone = !!opts.phone;
    const reduced = !!opts.reducedMotion;
    const root = opts.root || document.documentElement;
    const rand = seeded(opts.seed || 11);
    const noise = makeNoise((opts.seed || 11) % 97);

    const snowCol = new THREE.Color(spec.snow || '#E4F1F8');
    const lightCol = new THREE.Color(spec.light || '#FFD27A');
    const haze = new THREE.Color('#1d3b4c');

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, phone ? 1.5 : 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const canvas = renderer.domElement;
    canvas.className = 'sc3d';
    canvas.setAttribute('aria-hidden', 'true');
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(haze, phone ? 0.0105 : 0.0092);

    const camera = new THREE.PerspectiveCamera(32, 5, 1, 600);
    const camBase = new THREE.Vector3(phone ? 11 : 0, 6.6, 46);
    const lookAt = new THREE.Vector3(phone ? 11 : 0, phone ? 7.4 : 8.6, -20);
    camera.position.copy(camBase);

    // lights: cool sky, a low moon, and the cabin's warm lamp
    scene.add(new THREE.HemisphereLight(0x9cc3de, 0x1b2c3a, 1.5));
    const moon = new THREE.DirectionalLight(0xc6defa, 2.1);
    moon.position.set(-40, 50, 30);
    scene.add(moon);

    // ---------- terrain ----------
    const cabinAt = { x: phone ? 19 : 29, z: 9 };
    const groundH = (x, z) => {
        let h = 1.3 * noise.fbm(x * 0.045 + 3, z * 0.06 + 9, 3) + 0.55 * Math.sin(x * 0.07 + 1.3) * Math.cos(z * 0.09);
        h -= 0.55;
        const d = Math.hypot(x - cabinAt.x, (z - cabinAt.z) * 1.2);
        const flat = smooth(14, 5, d);
        return mix(h, 0, flat);
    };

    const gW = 340, gD = 78, gx = 140, gz = 36;
    const gGeo = new THREE.PlaneGeometry(gW, gD, gx, gz);
    gGeo.rotateX(-Math.PI / 2);
    gGeo.translate(0, 0, -26);
    {
        const p = gGeo.attributes.position;
        for (let i = 0; i < p.count; i++) p.setY(i, groundH(p.getX(i), p.getZ(i)));
        gGeo.computeVertexNormals();
        paint(gGeo, (c, x, y, z) => {
            c.copy(snowCol).multiplyScalar(0.9 + 0.1 * noise.value(x * 0.3, z * 0.3));
        });
    }
    scene.add(new THREE.Mesh(gGeo, new THREE.MeshLambertMaterial({ vertexColors: true })));

    // ---------- mountains ----------
    const rockLo = new THREE.Color('#1b3441'), rockHi = new THREE.Color('#33505f');
    const layers = phone
        ? [{ z: -70, amp: 36, snow: 0.55, scale: 0.012, seed: 1 }, { z: -120, amp: 52, snow: 0.5, scale: 0.009, seed: 2 }]
        : [{ z: -66, amp: 34, snow: 0.56, scale: 0.012, seed: 1 }, { z: -98, amp: 46, snow: 0.5, scale: 0.0095, seed: 2 }, { z: -140, amp: 62, snow: 0.45, scale: 0.0075, seed: 3 }];
    layers.forEach(L => {
        const w = 460, d = 40, sx = phone ? 150 : 230, sz = 16;
        const geo = new THREE.PlaneGeometry(w, d, sx, sz);
        geo.rotateX(-Math.PI / 2);
        geo.translate(0, 0, L.z);
        const p = geo.attributes.position;
        for (let i = 0; i < p.count; i++) {
            const x = p.getX(i), z = p.getZ(i);
            const env = mix(0.34, 1, Math.pow(Math.min(1, Math.abs(x - (phone ? 11 : 0)) / 85), 1.15));
            const r = noise.ridged(x * L.scale + L.seed * 17, (z - L.z) * 0.05 + L.seed * 5);
            const edgeFall = 1 - smooth(10, 20, z - L.z + 20) * 0.0; // keep the rear flat-topped skirt
            p.setY(i, -4 + L.amp * env * Math.pow(r, 1.6) * edgeFall);
        }
        geo.computeVertexNormals();
        const n = geo.attributes.normal;
        paint(geo, (c, x, y, z, i) => {
            const hN = (y + 4) / L.amp;
            c.copy(rockLo).lerp(rockHi, smooth(0.1, 0.8, hN) * 0.7);
            const line = L.snow + (noise.fbm(x * 0.07, z * 0.07, 3) - 0.5) * 0.28;
            const up = n.getY(i);
            const cover = smooth(line - 0.04, line + 0.12, hN + (up - 0.7) * 0.2);
            c.lerp(snowCol, cover * 0.95);
            // cooler, bluer shadow on the steep faces
            if (up < 0.6) c.multiplyScalar(0.75 + up * 0.3);
        });
        scene.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
    });

    // ---------- pines (one instanced mesh) ----------
    const tierGeos = [];
    const tiers = [{ y: 0.0, r: 1.55, h: 2.0 }, { y: 1.35, r: 1.25, h: 1.8 }, { y: 2.55, r: 0.95, h: 1.6 }, { y: 3.6, r: 0.62, h: 1.4 }];
    const needle = new THREE.Color('#10281f'), needleLit = new THREE.Color('#1d4636');
    tiers.forEach((t, k) => {
        const g = new THREE.ConeGeometry(t.r, t.h, 8, 3, true);
        g.translate(0, t.y + t.h / 2 + 0.7, 0);
        // jitter the rim a little so the silhouette is not a perfect cone
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
            const a = Math.atan2(p.getZ(i), p.getX(i));
            const rimness = 1 - smooth(t.y + 0.7, t.y + t.h + 0.7, p.getY(i));
            const j = 1 + 0.09 * Math.sin(a * 5 + k * 2) * rimness;
            p.setX(i, p.getX(i) * j); p.setZ(i, p.getZ(i) * j);
        }
        g.computeVertexNormals();
        paint(g, (c, x, y) => {
            const f = (y - (t.y + 0.7)) / t.h; // 0 at tier rim, 1 at tip
            c.copy(needle).lerp(needleLit, 0.3);
            c.lerp(snowCol, smooth(0.18, 0.62, f) * 0.96);
        });
        tierGeos.push(g);
    });
    const trunk = new THREE.CylinderGeometry(0.22, 0.3, 1.3, 6);
    trunk.translate(0, 0.65, 0);
    paint(trunk, c => c.set('#2b1a10'));
    tierGeos.push(trunk);
    const treeGeo = mergeGeos(tierGeos);

    const treeSpots = [];
    const wantTrees = phone ? 90 : 230;
    let guard = 0;
    while (treeSpots.length < wantTrees && guard++ < wantTrees * 12) {
        const x = (rand() - 0.5) * (phone ? 120 : 170) + (phone ? 12 : 0);
        const z = -50 + rand() * 66;
        if (Math.hypot(x - cabinAt.x, (z - cabinAt.z) * 1.1) < 9) continue;
        // keep the centre calm (headline area), crowd the edges, and thin out toward the camera
        const edgeW = phone ? 0.8 : Math.min(1, Math.max(0, Math.abs(x) - 14) / 50);
        if (rand() > 0.22 + 0.78 * edgeW) continue;
        if (z > 8 && rand() > 0.3) continue;
        treeSpots.push([x, z]);
    }
    const trees = new THREE.InstancedMesh(treeGeo, new THREE.MeshLambertMaterial({ vertexColors: true }), treeSpots.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), pv = new THREE.Vector3();
    const tint = new THREE.Color();
    treeSpots.forEach(([x, z], i) => {
        const s = 0.55 + rand() * 0.8;
        e.set((rand() - 0.5) * 0.06, rand() * 6.28, (rand() - 0.5) * 0.06);
        q.setFromEuler(e);
        sc.set(s * (0.85 + rand() * 0.3), s * (0.9 + rand() * 0.35), s * (0.85 + rand() * 0.3));
        pv.set(x, groundH(x, z) - 0.2, z);
        m4.compose(pv, q, sc);
        trees.setMatrixAt(i, m4);
        tint.setScalar(0.82 + rand() * 0.3);
        trees.setColorAt(i, tint);
    });
    trees.instanceMatrix.needsUpdate = true;
    if (trees.instanceColor) trees.instanceColor.needsUpdate = true;
    scene.add(trees);

    // ---------- cabin ----------
    const cabin = new THREE.Group();
    cabin.position.set(cabinAt.x, groundH(cabinAt.x, cabinAt.z), cabinAt.z);
    cabin.rotation.y = -0.32;
    cabin.scale.setScalar(phone ? 1.35 : 1.0);
    const W = 6.4, D = 4.8, Hh = 2.9;
    const logs = logTexture();
    logs.repeat.set(1.6, 1.1);
    const body = new THREE.Mesh(new THREE.BoxGeometry(W, Hh, D), new THREE.MeshLambertMaterial({ map: logs }));
    body.position.y = Hh / 2;
    cabin.add(body);
    // log ends at the corners
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.34, Hh + 0.05, 0.34), new THREE.MeshLambertMaterial({ color: 0x4a2b17 }));
        post.position.set(sx * (W / 2), Hh / 2, sz * (D / 2));
        cabin.add(post);
    });

    const roofShape = (over, rise) => {
        const s = new THREE.Shape();
        s.moveTo(-(D / 2 + over), 0); s.lineTo(D / 2 + over, 0); s.lineTo(0, rise); s.closePath();
        return s;
    };
    const roofLen = W + 1.0;
    const roofGeo = new THREE.ExtrudeGeometry(roofShape(0.55, 2.25), { depth: roofLen, bevelEnabled: false });
    roofGeo.translate(0, 0, -roofLen / 2); roofGeo.rotateY(Math.PI / 2);
    const roof = new THREE.Mesh(roofGeo, new THREE.MeshLambertMaterial({ color: 0x2c1b12 }));
    roof.position.y = Hh;
    cabin.add(roof);
    const snowGeo = new THREE.ExtrudeGeometry(roofShape(0.62, 2.25), { depth: roofLen + 0.18, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 2 });
    snowGeo.translate(0, 0, -(roofLen + 0.18) / 2); snowGeo.rotateY(Math.PI / 2);
    const snowRoof = new THREE.Mesh(snowGeo, new THREE.MeshLambertMaterial({ color: snowCol }));
    snowRoof.position.y = Hh + 0.22; snowRoof.scale.set(1, 1, 1);
    cabin.add(snowRoof);

    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.8, 2.2, 0.8), new THREE.MeshLambertMaterial({ color: 0x3a3a40 }));
    chimney.position.set(1.7, Hh + 1.7, -0.6);
    cabin.add(chimney);
    const chimneyCap = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.22, 0.98), new THREE.MeshLambertMaterial({ color: snowCol }));
    chimneyCap.position.set(1.7, Hh + 2.88, -0.6);
    cabin.add(chimneyCap);

    // window and door on the front (+z) face
    const glow = new THREE.MeshBasicMaterial({ color: lightCol, fog: false });
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 1.1), glow);
    win.position.set(-1.35, 1.65, D / 2 + 0.02);
    cabin.add(win);
    const frameMat = new THREE.MeshLambertMaterial({ color: 0x2a170c });
    [[0, 0, 1.5, 0.1], [0, 0, 0.1, 1.25]].forEach(([x, y, w, h]) => {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.06), frameMat);
        bar.position.set(-1.35 + x, 1.65 + y, D / 2 + 0.05);
        cabin.add(bar);
    });
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.0, 0.08), new THREE.MeshLambertMaterial({ color: 0x2e1a0d }));
    door.position.set(1.35, 1.0, D / 2 + 0.03);
    cabin.add(door);
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.18, 0.7), new THREE.MeshLambertMaterial({ color: snowCol }));
    step.position.set(1.35, 0.08, D / 2 + 0.4);
    cabin.add(step);

    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: radialTexture([[0, 'rgba(255,214,140,0.85)'], [0.35, 'rgba(255,190,100,0.28)'], [1, 'rgba(255,170,80,0)']]),
        blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false
    }));
    halo.scale.set(7.5, 6, 1);
    halo.position.set(-1.35, 1.65, D / 2 + 0.3);
    cabin.add(halo);

    const lamp = new THREE.PointLight(lightCol, 70, 34, 2);
    lamp.position.set(-1.35, 2.0, D / 2 + 2.6);
    cabin.add(lamp);
    scene.add(cabin);

    // a few trees and drifts hugging the cabin
    const drift = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8), new THREE.MeshLambertMaterial({ color: snowCol }));
    [[-3.6, 0.4, 1.6, 2.4, 0.5, 1.4], [3.9, 0.3, 1.4, 2.0, 0.45, 1.2], [0.5, 0.15, 3.6, 3.0, 0.35, 1.2]].forEach(([x, y, z, sx, sy, sz]) => {
        const d = drift.clone();
        d.position.set(x, y, z); d.scale.set(sx, sy, sz);
        cabin.add(d);
    });

    // ---------- smoke ----------
    const smokeTex = radialTexture([[0, 'rgba(235,242,248,0.55)'], [0.6, 'rgba(235,242,248,0.18)'], [1, 'rgba(235,242,248,0)']]);
    const puffs = [];
    const smokeOrigin = new THREE.Vector3(1.7, Hh + 3.0, -0.6);
    const puffCount = reduced ? 5 : 12;
    for (let i = 0; i < puffCount; i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0 }));
        cabin.add(s);
        puffs.push({ s, t: i / puffCount });
    }
    const updatePuffs = (dt) => {
        puffs.forEach(p => {
            p.t = (p.t + dt / 7) % 1;
            const t = p.t;
            p.s.position.set(smokeOrigin.x + t * 3.2 + Math.sin(t * 6 + p.s.id) * 0.3, smokeOrigin.y + t * 9, smokeOrigin.z);
            const size = 0.9 + t * 3.4;
            p.s.scale.set(size, size, 1);
            p.s.material.opacity = Math.sin(Math.min(1, t * 1.15) * Math.PI) * 0.55;
        });
    };
    updatePuffs(reduced ? 1.5 : 0);

    // ---------- stars (a quiet scatter high up) ----------
    {
        const n = phone ? 50 : 110, a = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
            a[i * 3] = (rand() - 0.5) * 420 + (phone ? 11 : 0);
            a[i * 3 + 1] = 35 + rand() * 70;
            a[i * 3 + 2] = -170;
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(a, 3));
        scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xdfeeff, size: 1.3, transparent: true, opacity: 0.7, fog: false, depthWrite: false })));
    }

    // ---------- snowfall ----------
    const flakeN = phone ? 260 : 700;
    const flakePos = new Float32Array(flakeN * 3), flakeSeed = new Float32Array(flakeN);
    const box = { x: 130, y: 34, zmin: -40, zmax: 22 };
    for (let i = 0; i < flakeN; i++) {
        flakePos[i * 3] = (rand() - 0.5) * box.x + (phone ? 12 : 0);
        flakePos[i * 3 + 1] = rand() * box.y;
        flakePos[i * 3 + 2] = mix(box.zmin, box.zmax, rand());
        flakeSeed[i] = rand() * 6.28;
    }
    const flakeGeo = new THREE.BufferGeometry();
    flakeGeo.setAttribute('position', new THREE.BufferAttribute(flakePos, 3));
    const flakes = new THREE.Points(flakeGeo, new THREE.PointsMaterial({
        map: radialTexture([[0, 'rgba(255,255,255,1)'], [0.45, 'rgba(255,255,255,0.55)'], [1, 'rgba(255,255,255,0)']]),
        size: phone ? 0.5 : 0.36, transparent: true, opacity: 0.9, depthWrite: false
    }));
    flakes.frustumCulled = false;
    scene.add(flakes);
    const updateFlakes = (dt, time) => {
        const a = flakeGeo.attributes.position.array;
        for (let i = 0; i < flakeN; i++) {
            a[i * 3 + 1] -= dt * (1.7 + (flakeSeed[i] % 1) * 1.4);
            a[i * 3] += Math.sin(time * 0.6 + flakeSeed[i]) * dt * 0.7 + dt * 0.35;
            if (a[i * 3 + 1] < -1) a[i * 3 + 1] = box.y;
            if (a[i * 3] > box.x / 2 + (phone ? 12 : 0)) a[i * 3] -= box.x;
        }
        flakeGeo.attributes.position.needsUpdate = true;
    };

    // ---------- sizing, camera drift, render loop ----------
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    let scrollY = 0, visible = true, raf = 0, last = 0, clock = 0;

    const resize = () => {
        const w = container.clientWidth || window.innerWidth;
        const h = parseFloat(getComputedStyle(canvas).height) || 280;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.fov = phone ? 40 : camera.aspect > 4 ? 30 : 34;
        camera.updateProjectionMatrix();
    };

    const frame = (now) => {
        raf = 0;
        const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
        last = now; clock += dt;
        pointer.x += (pointer.tx - pointer.x) * 0.05;
        pointer.y += (pointer.ty - pointer.y) * 0.05;
        const s = Math.min(scrollY, 900);
        camera.position.set(camBase.x + pointer.x * 2.6, camBase.y + pointer.y * 0.9 + s * 0.0042, camBase.z - s * 0.004);
        camera.lookAt(lookAt);
        updateFlakes(dt, clock);
        updatePuffs(dt);
        lamp.intensity = 70 + Math.sin(clock * 5.1) * 2.2 + Math.sin(clock * 11.3) * 1.2;
        renderer.render(scene, camera);
        schedule();
    };
    const running = () => visible && !document.hidden && !root.classList.contains('decor-hidden');
    const schedule = () => { if (!reduced && !raf && running()) raf = requestAnimationFrame(frame); };

    resize();
    renderer.render(scene, camera);
    new ResizeObserver(() => { resize(); renderer.render(scene, camera); }).observe(container);
    if (!reduced) {
        window.addEventListener('scroll', () => { scrollY = window.scrollY; }, { passive: true });
        if (!phone) window.addEventListener('pointermove', ev => {
            pointer.tx = (ev.clientX / window.innerWidth - 0.5) * 2;
            pointer.ty = -(ev.clientY / window.innerHeight - 0.5) * 2;
        }, { passive: true });
        new IntersectionObserver(entries => { visible = entries[0].isIntersecting; schedule(); }).observe(container);
        document.addEventListener('visibilitychange', schedule);
        new MutationObserver(schedule).observe(root, { attributes: true, attributeFilter: ['class'] });
        schedule();
    }

    return {
        renderer, scene, camera,
        dispose() { cancelAnimationFrame(raf); renderer.dispose(); canvas.remove(); }
    };
}

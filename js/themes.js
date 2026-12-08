/*
 * Mind Validation — seasonal & holiday theme takeovers.
 *
 * A theme can layer any of:
 *   palette   re-skins the whole site by overriding the colour tokens in css/mind-val-v2.css
 *             (full skin = every role; accent skin = just primary/neon). Must pass checkContrast().
 *   accent    colour for the ornament, message, favicon and toggle when there's no palette
 *   effects   ambient animation (drifting leaves/snow/etc., bats in the hero)
 *   scene     a silhouette horizon behind the hero ({ type, glow, far, far2, near, light, moon, snow }); types: pines,
 *             haunt, skyline, hills, sunrise, orchard. Procedural and seeded; decorative only
 *   ornament  line-art icon (stroke-only SVG paths, 24×24 grid) used in the message card and the favicon
 *   ornamentText  a short neon greeting above the message card (fn of the active date → line or lines)
 *   signColor colour of the message card and greeting (defaults to the theme accent)
 *   icon      favicon artwork when it differs from the ornament
 *   message   one line of seasonal copy under the hero lede (above the fold). Set approved: false to keep a
 *             draft out of the live site until it has been signed off
 *   cobwebs   corner webs in the footer
 *   snowman   a neon snowman standing on a snowdrift at the bottom of the footer
 * Effects: { type: 'drift', preset } falling items, 'fireworks', 'bats', and 'fairy' (a wire-free curtain of tiny
 *   warm-white lights that frames the headline; stays as a still curtain under reduced motion)
 * Extra theme-specific styling lives at the bottom of css/themes.css, keyed off html[data-theme].
 *
 * Loaded in <head> (not deferred) so the palette is applied before first paint;
 * DOM decorations are added on DOMContentLoaded.
 *
 * The active theme is chosen by date (highest priority wins). Preview with:
 *   ?theme=<id>        force a theme        ?theme=none   plain site
 *   ?date=YYYY-MM-DD   pretend it's that date (tests the windows)
 *   ?effect=leaves|snow|none   legacy aliases
 * All theme copy is a draft for Kirby's approval — keep it in her voice.
 */
(function () {
    'use strict';

    // ---------- Date helpers (local time, whole days) ----------
    const day = (y, m, d) => new Date(y, m, d); // m is 0-based
    const addDays = (date, n) => day(date.getFullYear(), date.getMonth(), date.getDate() + n);
    const nthWeekday = (y, m, weekday, n) => {
        const offset = (weekday - day(y, m, 1).getDay() + 7) % 7;
        return day(y, m, 1 + offset + (n - 1) * 7);
    };
    // Default holiday window: 3 days before through 1 day after
    const around = (date, before = 3, after = 1) => [addDays(date, -before), addDays(date, after)];

    // ---------- Colour palettes ----------
    // Palette roles → CSS colour tokens (a role can feed several near-identical tokens)
    const PALETTE_TOKENS = {
        primary: ['--c-primary'],
        primaryLight: ['--c-primary-light'],
        primaryDeep: ['--c-primary-deep'],
        primaryDark: ['--c-primary-dark'],
        button: ['--c-button'],
        buttonDeep: ['--c-button-deep'],
        secondary: ['--c-secondary', '--c-secondary-alt'],
        secondaryMid: ['--c-secondary-mid', '--c-secondary-mid-2'],
        secondarySoft: ['--c-secondary-soft'],
        secondaryDark: ['--c-secondary-dark'],
        secondaryInk: ['--c-secondary-ink'],
        tertiary: ['--c-tertiary'],
        tertiaryDeep: ['--c-tertiary-deep']
    };

    // The everyday Mind Validation palette (mirrors the token defaults in css/mind-val-v2.css)
    const BRAND = {
        primary: '#F30090', primaryLight: '#FC31A9', primaryDeep: '#B8006D', primaryDark: '#7D0049',
        button: '#C5006C', buttonDeep: '#8B004F',
        secondary: '#A0DED1', secondaryMid: '#5FBEAB', secondarySoft: '#7ECFC0', secondaryDark: '#2E6E65', secondaryInk: '#2D4D48',
        tertiary: '#504BFD', tertiaryDeep: '#020887',
        neon: '#F30090'
    };

    const hexToTriplet = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(' ');

    // WCAG 2.x contrast ratio between two hex colours
    function contrast(a, b) {
        const lum = hex => {
            const [r, g, bl] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
                .map(c => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
            return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
        };
        const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
        return (hi + 0.05) / (lo + 0.05);
    }

    // Readability rules every palette must meet. Primary-on-white uses the brand pink (4.03:1) as its
    // floor — a theme may never be harder to read than the everyday site.
    const CONTRAST_RULES = [
        { label: 'White text on buttons', fg: () => '#FFFFFF', bg: p => p.button, min: 4.5 },
        { label: 'White text on button gradient end', fg: () => '#FFFFFF', bg: p => p.buttonDeep, min: 4.5 },
        { label: 'Primary text on light sections', fg: p => p.primary, bg: () => '#FFFFFF', min: 4.0 },
        { label: 'Small accent text on light sections', fg: p => p.primaryDeep, bg: () => '#FFFFFF', min: 4.5 },
        // Primary appears on dark sections only as large text/icons ("Mind" in the hero) → WCAG large-text 3:1;
        // small accent text on dark (the theme message link) uses primaryLight → 4.5:1
        { label: 'Primary large text on dark sections', fg: p => p.primary, bg: () => '#000000', min: 3.0 },
        { label: 'Small accent text on dark sections', fg: p => p.primaryLight, bg: () => '#000000', min: 4.5 },
        { label: 'Secondary text on dark sections', fg: p => p.secondary, bg: () => '#222222', min: 4.5 },
        { label: 'Soft secondary text on dark sections', fg: p => p.secondarySoft, bg: () => '#222222', min: 4.5 },
        { label: 'Secondary ink on light sections', fg: p => p.secondaryInk, bg: () => '#FFFFFF', min: 4.5 },
        { label: 'Tertiary text on light sections', fg: p => p.tertiary, bg: () => '#FFFFFF', min: 4.5 }
    ];

    function checkContrast(palette) {
        const p = Object.assign({}, BRAND, palette);
        return CONTRAST_RULES.map(rule => {
            const ratio = contrast(rule.fg(p), rule.bg(p));
            return { label: rule.label, ratio: Math.round(ratio * 100) / 100, min: rule.min, pass: ratio >= rule.min };
        });
    }

    // ---------- Ornament artwork (stroke-only, rendered as neon tubes) ----------
    const ORNAMENTS = {
        pumpkin:
            '<ellipse cx="12" cy="14" rx="4.2" ry="6.2"/>' +
            '<ellipse cx="9" cy="14" rx="5.6" ry="5.8"/>' +
            '<ellipse cx="15" cy="14" rx="5.6" ry="5.8"/>' +
            '<path d="M12 7.8c0-1.8.6-3.2 2.2-4"/>' +
            '<path d="M8.4 12.6l1.4-1.9 1.4 1.9z"/>' +
            '<path d="M12.8 12.6l1.4-1.9 1.4 1.9z"/>' +
            '<path d="M8.2 16l1.25 1 1.25-1 1.3 1 1.3-1 1.25 1 1.25-1"/>',
        tree:
            '<path d="M12 1.8l.75 1.55 1.7.25-1.23 1.2.29 1.7L12 5.7l-1.51.8.29-1.7-1.23-1.2 1.7-.25z"/>' +
            '<path d="M12 7.6L7.6 12.4h2.3L6.4 16.6h2.9L5.2 21h13.6l-4.1-4.4h2.9l-3.5-4.2h2.3z"/>' +
            '<path d="M11 21v1.6h2V21"/>' +
            '<path d="M9.6 15.1c1.5.5 3.2.2 4.6-.8M8.3 19.2c2.4.7 5 .3 7.2-1.1"/>',
        heart:
            '<path d="M12 20.3l-1.3-1.2C6 14.9 3 12.2 3 8.9 3 6.2 5.1 4.1 7.8 4.1c1.5 0 3 .7 4.2 1.9 1.2-1.2 2.7-1.9 4.2-1.9 2.7 0 4.8 2.1 4.8 4.8 0 3.3-3 6-7.7 10.2z"/>',
        shamrock:
            '<path d="M12 11C9.6 9.4 8.2 7.8 8.4 6.2 8.6 4.6 10.6 4 12 5.6 13.4 4 15.4 4.6 15.6 6.2 15.8 7.8 14.4 9.4 12 11z"/>' +
            '<path transform="rotate(120 12 11)" d="M12 11C9.6 9.4 8.2 7.8 8.4 6.2 8.6 4.6 10.6 4 12 5.6 13.4 4 15.4 4.6 15.6 6.2 15.8 7.8 14.4 9.4 12 11z"/>' +
            '<path transform="rotate(240 12 11)" d="M12 11C9.6 9.4 8.2 7.8 8.4 6.2 8.6 4.6 10.6 4 12 5.6 13.4 4 15.4 4.6 15.6 6.2 15.8 7.8 14.4 9.4 12 11z"/>' +
            '<path d="M12 11c.4 3.5 1.4 6.6 3.4 9.6"/>',
        ribbon:
            '<path d="M12 3.4c-2.1 0-3.5 1.7-3.5 3.8 0 2.6 2 5 3.5 6.6 1.5-1.6 3.5-4 3.5-6.6 0-2.1-1.4-3.8-3.5-3.8z"/>' +
            '<path d="M10.3 12.2L6.6 20.4l2.6-.6 1.3 2.3 3.4-7M13.7 12.2l3.7 8.2-2.6-.6-1.3 2.3-3.4-7"/>',
        star:
            '<path d="M12 2.8l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 16.8l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
        leaf:
            '<path d="M12 2.5C7 6 4.5 10 4.5 14.2c0 4.3 3.5 7.3 7.5 7.3s7.5-3 7.5-7.3C19.5 10 17 6 12 2.5z"/>' +
            '<path d="M12 6.5v15M12 12.5l-3-2.2M12 16l3.2-2.4"/>',
        turkey: // five fanned tail feathers, round body, head with beak and wattle, feet
            [-64, -32, 0, 32, 64].map(a => '<ellipse cx="12" cy="6.6" rx="2" ry="4.3" transform="rotate(' + a + ' 12 14)"/>').join('') +
            '<circle cx="12" cy="15.4" r="4.1"/>' +
            '<circle cx="12" cy="10" r="1.75"/>' +
            '<path d="M13.6 9.8l1.6.5-1.6.5M12.9 11.3c.5.8.4 1.7-.2 2.2"/>' +
            '<path d="M10.7 19.4v2.3M13.3 19.4v2.3M9.7 22.2l1-.5 1 .5M12.3 22.2l1-.5 1 .5"/>',
        flower:
            [0, 72, 144, 216, 288].map(a => '<ellipse cx="12" cy="5.6" rx="2.3" ry="3.3" transform="rotate(' + a + ' 12 9.4)"/>').join('') +
            '<circle cx="12" cy="9.4" r="1.6"/>' +
            '<path d="M12 13v9M12 18.2c-1.8-.3-3.1-1.4-3.7-3M12 16.8c1.6-.2 2.8-1.1 3.4-2.5"/>',
        sparkle:
            '<path d="M12 3v5M12 16v5M3 12h5M16 12h5"/>' +
            '<path d="M12 8.5l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z"/>' +
            '<path d="M6 6l1.8 1.8M16.2 16.2L18 18M18 6l-1.8 1.8M7.8 16.2L6 18"/>'
    };

    // ---------- Hero scenes: a quiet silhouette horizon that stands behind the hero content ----------
    // Procedural and seeded, so a theme always draws the same landscape. 1600x280 viewBox, anchored to the
    // bottom-centre; the middle stays low so the headline area is never crowded. Colours come from theme.scene.
    const SCENE_W = 1600, SCENE_H = 280;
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
    const f1 = n => Math.round(n * 10) / 10;
    // weight: 0 in the middle of the page, 1 at the edges (keeps the centre calm)
    // (on phones only the right-hand 600 units are visible, so the weighting is flattened and the art anchors right)
    let sceneFlat = false;
    const edge = x => sceneFlat ? 0.85 : Math.pow(Math.abs(x - SCENE_W / 2) / (SCENE_W / 2), 1.3);
    function ridgeFn(r, base, amp, step) {
        const p1 = r() * 6, p2 = r() * 6, p3 = r() * 6;
        const y = x => base - amp * (0.55 * Math.sin(x / 210 + p1) + 0.3 * Math.sin(x / 95 + p2) + 0.15 * Math.sin(x / 47 + p3));
        let d = 'M0 ' + SCENE_H + ' L0 ' + f1(y(0));
        for (let x = 0; x <= SCENE_W + step; x += step) d += ' L' + x + ' ' + f1(y(x));
        return { path: d + ' L' + SCENE_W + ' ' + SCENE_H + ' Z', y };
    }
    const ridgePath = (r, base, amp, step) => ridgeFn(r, base, amp, step).path;
    const ridgeY = (base, amp, p) => base; // (ridges are decorative; objects stand on a nominal baseline)

    // smooth rolling ridge: a closed path (down to the bottom edge) and the ridge height at x
    function softRidge(r, base, amp, step) {
        const p1 = r() * 6, p2 = r() * 6, p3 = r() * 6;
        const y = x => base - amp * (0.55 * Math.sin(x / 210 + p1) + 0.3 * Math.sin(x / 95 + p2) + 0.15 * Math.sin(x / 47 + p3));
        const xs = [];
        for (let x = -step; x <= SCENE_W + 2 * step; x += step) xs.push(x);
        let d = 'M' + f1(xs[0]) + ' ' + f1(y(xs[0]));
        for (let i = 1; i < xs.length - 1; i++) d += ' Q' + f1(xs[i]) + ' ' + f1(y(xs[i])) + ' ' + f1((xs[i] + xs[i + 1]) / 2) + ' ' + f1((y(xs[i]) + y(xs[i + 1])) / 2);
        return { d: d + ' L' + (SCENE_W + 2 * step) + ' ' + SCENE_H + ' L' + (-step) + ' ' + SCENE_H + ' Z', y };
    }
    // gradient helpers: stops are [offset, colour, opacity?]; mx() blends two colours with color-mix
    const stopsOf = st => st.map(s => '<stop offset="' + s[0] + '" style="stop-color:' + s[1] + (s[2] != null ? ';stop-opacity:' + s[2] : '') + '"/>').join('');
    const lg = (id, st, dir) => '<linearGradient id="' + id + '" x1="0" y1="0" x2="' + (dir === 'h' ? 1 : 0) + '" y2="' + (dir === 'h' ? 0 : 1) + '">' + stopsOf(st) + '</linearGradient>';
    const rg = (id, st, extra) => '<radialGradient id="' + id + '"' + (extra || '') + '>' + stopsOf(st) + '</radialGradient>';
    const mx = (a, b, pct) => 'color-mix(in srgb, ' + a + ' ' + pct + '%, ' + b + ')';
    // chimney smoke: a slow, widening column of soft puffs that drifts on the breeze
    const smokeAt = (x, y) => { let c = ''; for (let k = 0; k < 7; k++) c += '<circle cx="' + x + '" cy="' + y + '" r="' + (6 + (k % 3)) + '" style="--d:' + f1(k * 1.15) + 's"/>'; return '<g class="sc-smoke">' + c + '</g>'; };

    const SCENES = {
        pines(r, o) {
            // Snow country, drawn with depth: hazy curved mountains lit from the left, organic snow-laden pines in
            // three planes, soft drifts with blue shadows, and a log cabin whose window spills warm light on the snow.
            const pt = (x, y) => f1(x) + ' ' + f1(y);
            const lerp = (a, b, t) => a + (b - a) * t;
            // smooth rolling line through random points (quadratic midpoints), closed down to the bottom edge
            const drift = (base, amp, step) => {
                const pts = [];
                const p1 = r() * 6, p2 = r() * 6;
                for (let x = -step; x <= SCENE_W + step * 2; x += step) pts.push([x, base - amp * (0.6 * Math.sin(x / 260 + p1) + 0.4 * Math.sin(x / 120 + p2))]);
                let d = 'M' + pt(pts[0][0], pts[0][1]);
                for (let i = 1; i < pts.length - 1; i++) d += ' Q' + pt(pts[i][0], pts[i][1]) + ' ' + pt((pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
                return { d: d + ' L' + SCENE_W + ' ' + SCENE_H + ' L0 ' + SCENE_H + ' Z', y: x => base - amp * (0.6 * Math.sin(x / 260 + p1) + 0.4 * Math.sin(x / 120 + p2)) };
            };

            // ----- mountains: concave flanks, a shaded right side, and an irregular snow line -----
            const quad = (A, C, B, t) => [(1 - t) * (1 - t) * A[0] + 2 * (1 - t) * t * C[0] + t * t * B[0], (1 - t) * (1 - t) * A[1] + 2 * (1 - t) * t * C[1] + t * t * B[1]];
            const ctrl = (A, B) => [(A[0] + B[0]) / 2, Math.max(A[1], B[1]) - Math.abs(A[1] - B[1]) * 0.36];
            const range = (baseY, hMin, hMax, gap) => {
                const peaks = [];
                for (let x = -60; x < SCENE_W + 140; x += gap * (0.8 + r() * 0.5)) {
                    const e = edge(x);
                    peaks.push({ x, y: baseY - (hMin + r() * (hMax - hMin)) * (0.34 + 0.66 * e) });
                }
                const vs = peaks.slice(0, -1).map((p, i) => { const n = peaks[i + 1]; return [lerp(p.x, n.x, 0.4 + r() * 0.2), baseY - (baseY - Math.max(p.y, n.y)) * (0.12 + r() * 0.12)]; });
                let body = 'M-80 ' + SCENE_H + ' L-80 ' + baseY, caps = '', shade = '';
                peaks.forEach((p, i) => {
                    const P = [p.x, p.y], Lv = i ? vs[i - 1] : [p.x - 90, baseY - 8], Rv = vs[i] || [p.x + 90, baseY - 8];
                    const cl = ctrl(Lv, P), cr = ctrl(P, Rv);
                    body += ' Q' + pt(cl[0], cl[1]) + ' ' + pt(P[0], P[1]) + ' Q' + pt(cr[0], cr[1]) + ' ' + pt(Rv[0], Rv[1]);
                    // snow: down each flank to the snow line, then a wavy edge across
                    const h = baseY - P[1], capT = 0.38 + r() * 0.08;
                    const pl = quad(Lv, cl, P, 1 - capT), pr = quad(P, cr, Rv, capT);
                    let c = 'M' + pt(pl[0], pl[1]) + ' Q' + pt(lerp(pl[0], P[0], 0.5), lerp(pl[1], P[1], 0.5)) + ' ' + pt(P[0], P[1]) + ' Q' + pt(lerp(P[0], pr[0], 0.5), lerp(P[1], pr[1], 0.5)) + ' ' + pt(pr[0], pr[1]);
                    const segs = 5;
                    for (let k = 1; k <= segs; k++) {
                        const x2 = lerp(pr[0], pl[0], k / segs), y2 = lerp(pr[1], pl[1], k / segs) + (k % 2 ? 1 : -1) * (3 + r() * (h * 0.07));
                        const xm = lerp(pr[0], pl[0], (k - 0.5) / segs), ym = lerp(pr[1], pl[1], (k - 0.5) / segs) + (k % 2 ? 1 : -1) * h * 0.1;
                        c += ' Q' + pt(xm, ym) + ' ' + pt(x2, y2);
                    }
                    caps += c + ' Z ';
                    // shaded side: a ragged terminator down from the summit to the right foot
                    shade += 'M' + pt(P[0], P[1]) + ' L' + pt(P[0] + 5, P[1] + h * 0.28) + ' L' + pt(P[0] - 3, P[1] + h * 0.5) + ' L' + pt(P[0] + 7, P[1] + h * 0.74) + ' L' + pt(P[0] + 1, baseY) + ' L' + pt(Rv[0], Rv[1]) + ' Q' + pt(cr[0], cr[1]) + ' ' + pt(P[0], P[1]) + ' Z ';
                });
                return { body: body + ' L' + (SCENE_W + 140) + ' ' + baseY + ' L' + (SCENE_W + 140) + ' ' + SCENE_H + ' Z', caps, shade };
            };

            // ----- pines: curved, drooping tiers; lumpy snow on every shelf -----
            const pine = (x, b, h) => {
                const n = 5, step = h / (n - 1.2), w = h * 0.34;
                let body = '', snow = '', tips = '';
                for (let i = 0; i < n; i++) {
                    const apex = b - h + i * step * 0.7, H = step * 1.38, bot = apex + H;
                    const hw = w * (0.3 + 0.7 * (i + 1) / n) * (0.9 + r() * 0.22), cxm = x + (r() - 0.5) * 2.4;
                    body += 'M' + pt(cxm, apex) + ' Q' + pt(cxm + hw * 0.3, apex + H * 0.5) + ' ' + pt(cxm + hw, bot) + ' Q' + pt(cxm + hw * 0.55, bot - H * 0.03) + ' ' + pt(cxm, bot - H * 0.14) + ' Q' + pt(cxm - hw * 0.55, bot - H * 0.03) + ' ' + pt(cxm - hw, bot) + ' Q' + pt(cxm - hw * 0.3, apex + H * 0.5) + ' ' + pt(cxm, apex) + ' Z ';
                    const s = 0.7 + r() * 0.1;
                    snow += 'M' + pt(cxm, apex) + ' Q' + pt(cxm + hw * 0.22, apex + H * 0.36) + ' ' + pt(cxm + hw * 0.66, apex + H * s) + ' Q' + pt(cxm + hw * 0.5, apex + H * (s - 0.12)) + ' ' + pt(cxm + hw * 0.32, apex + H * (s + 0.04)) + ' Q' + pt(cxm + hw * 0.16, apex + H * (s - 0.1)) + ' ' + pt(cxm, apex + H * (s + 0.02)) + ' Q' + pt(cxm - hw * 0.16, apex + H * (s - 0.1)) + ' ' + pt(cxm - hw * 0.32, apex + H * (s + 0.04)) + ' Q' + pt(cxm - hw * 0.5, apex + H * (s - 0.12)) + ' ' + pt(cxm - hw * 0.66, apex + H * s) + ' Q' + pt(cxm - hw * 0.22, apex + H * 0.36) + ' ' + pt(cxm, apex) + ' Z ';
                    if (h > 70) tips += '<ellipse cx="' + f1(cxm + hw * 0.9) + '" cy="' + f1(bot - H * 0.07) + '" rx="' + f1(hw * 0.12) + '" ry="' + f1(H * 0.05) + '"/><ellipse cx="' + f1(cxm - hw * 0.9) + '" cy="' + f1(bot - H * 0.07) + '" rx="' + f1(hw * 0.12) + '" ry="' + f1(H * 0.05) + '"/>';
                }
                return { body: body + 'M' + pt(x - 2.5, b + 2) + ' h5 v-' + f1(h * 0.08) + ' h-5 Z', snow, tips };
            };
            const forest = (rowBase, hMin, hMax, gap, edgeBoost, floorY) => {
                let bd = '', sn = '', tp = '', sh = '';
                for (let x = -20; x < SCENE_W + 60; x += gap * (0.7 + r() * 0.7)) {
                    const e = edge(x);
                    if (edgeBoost && e < 0.28 && r() > 0.3) continue;
                    const h = (hMin + r() * (hMax - hMin)) * (edgeBoost ? 0.3 + 0.7 * e : 0.5 + 0.5 * e), b = floorY ? floorY(x) : rowBase;
                    const p = pine(x, b, h);
                    bd += p.body; sn += p.snow; tp += p.tips;
                    sh += '<ellipse cx="' + f1(x + h * 0.08) + '" cy="' + f1(b + 3) + '" rx="' + f1(h * 0.36) + '" ry="' + f1(Math.max(3, h * 0.045)) + '"/>';
                }
                return { bd, sn, tp, sh };
            };

            const mtnFar = range(236, 96, 160, 150), mtnNear = range(244, 60, 112, 110);
            const hill = drift(248, 14, 60), ground = drift(266, 9, 60);
            const farF = forest(240, 44, 82, 24, false, x => hill.y(x) + 2);
            const nearF = forest(268, 92, 176, 70, true, x => ground.y(x) + 3);

            // chimney smoke: a slow, widening column of soft puffs that drifts on the breeze
            const smokeAt = (x, y) => { let c = ''; for (let k = 0; k < 7; k++) c += '<circle cx="' + x + '" cy="' + y + '" r="' + (6 + (k % 3)) + '" style="--d:' + f1(k * 1.15) + 's"/>'; return '<g class="sc-smoke">' + c + '</g>'; };
            // ----- cabin -----
            const cx = 1196, cy = hill.y(1196) + 4;
            let logs = '';
            for (let k = 1; k < 5; k++) logs += 'M' + (cx - 42) + ' ' + f1(cy - 42 + k * 8) + ' h84 ';
            const roof = 'M' + (cx - 56) + ' ' + (cy - 38) + ' L' + cx + ' ' + (cy - 76) + ' L' + (cx + 56) + ' ' + (cy - 38) + ' Z';
            const roofSnow = 'M' + (cx - 60) + ' ' + (cy - 37) + ' Q' + (cx - 28) + ' ' + (cy - 58) + ' ' + cx + ' ' + (cy - 82) + ' Q' + (cx + 28) + ' ' + (cy - 58) + ' ' + (cx + 60) + ' ' + (cy - 37) + ' q-6 7 -14 2 q-6 6 -13 0 q-7 7 -14 1 q-6 5 -12 0 q-7 6 -14 1 q-6 6 -12 0 q-5 5 -10 1 Z';
            const cabin = '<g data-px=".05">' +
                '<ellipse class="sc-spill" cx="' + cx + '" cy="' + (cy + 3) + '" rx="86" ry="15"/>' +
                '<rect class="sc-wood" x="' + (cx - 42) + '" y="' + (cy - 42) + '" width="84" height="44" rx="2"/><path class="sc-logs" d="' + logs + '"/>' +
                '<path class="sc-roof" d="' + roof + '"/><path class="sc-snowroof" d="' + roofSnow + '"/>' +
                '<rect class="sc-wood" x="' + (cx + 20) + '" y="' + (cy - 78) + '" width="12" height="28"/><path class="sc-snowroof" d="M' + (cx + 17) + ' ' + (cy - 78) + 'q9-9 18 0q-9 3-18 0z"/>' +
                '<rect class="sc-door" x="' + (cx + 18) + '" y="' + (cy - 26) + '" width="16" height="28" rx="2"/>' +
                '<circle class="sc-glowhalo" cx="' + (cx - 14) + '" cy="' + (cy - 20) + '" r="34"/>' +
                '<rect class="sc-window sc-flicker" x="' + (cx - 28) + '" y="' + (cy - 31) + '" width="26" height="21" rx="2"/><path class="sc-mullion" d="M' + (cx - 15) + ' ' + (cy - 31) + 'v21M' + (cx - 28) + ' ' + (cy - 20.5) + 'h26"/>' +
                smokeAt(cx + 26, cy - 84) + '</g>';

            // ----- Christmas dressing (holidays only): lit cottages, string lights, wreaths, decorated trees -----
            const xm = o.xmas || null;
            const bc = i => xm.bulbs[i % xm.bulbs.length];
            const bulb = (x, y, i, big) => '<circle class="sc-pulse" style="--d:' + f1((i * 0.37) % 2.6) + 's" cx="' + f1(x) + '" cy="' + f1(y) + '" r="' + (big ? 2.4 : 1.9) + '" fill="' + bc(i) + '"/>' +
                '<circle cx="' + f1(x) + '" cy="' + f1(y) + '" r="' + (big ? 6 : 4.8) + '" fill="' + bc(i) + '" opacity=".22"/>';
            const line = (A, B, n, sag, off) => {
                let out = '';
                for (let k = 0; k <= n; k++) {
                    const t = k / n;
                    out += bulb(lerp(A[0], B[0], t), lerp(A[1], B[1], t) + off + Math.sin(t * Math.PI) * sag * (k % 2 ? 1 : 0.6), k);
                }
                return out;
            };
            const star = (x, y, R) => {
                let d = '';
                for (let k = 0; k < 10; k++) {
                    const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? R * 0.45 : R;
                    d += (k ? 'L' : 'M') + pt(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
                }
                return '<circle cx="' + f1(x) + '" cy="' + f1(y) + '" r="' + f1(R * 2.2) + '" fill="' + xm.gold + '" opacity=".14"/><path class="sc-pulse" d="' + d + 'Z" fill="' + xm.gold + '" stroke="#fff1c4" stroke-width=".8" stroke-linejoin="round"/>';
            };
            const wreath = (x, y, R) =>
                '<circle cx="' + f1(x) + '" cy="' + f1(y) + '" r="' + f1(R) + '" fill="none" stroke="' + xm.green + '" stroke-width="' + f1(R * 0.62) + '"/>' +
                '<circle cx="' + f1(x) + '" cy="' + f1(y) + '" r="' + f1(R) + '" fill="none" stroke="#0f4a29" stroke-width="' + f1(R * 0.18) + '" stroke-dasharray="1.4 2.2" opacity=".7"/>' +
                '<circle cx="' + f1(x - R * 0.7) + '" cy="' + f1(y - R * 0.5) + '" r="' + f1(R * 0.2) + '" fill="' + xm.red + '"/><circle cx="' + f1(x + R * 0.6) + '" cy="' + f1(y - R * 0.6) + '" r="' + f1(R * 0.2) + '" fill="' + xm.red + '"/>' +
                '<path d="M' + pt(x, y + R) + ' l' + f1(-R * 0.6) + ' ' + f1(R * 0.5) + ' l' + f1(R * 0.35) + ' ' + f1(-R * 0.1) + ' l' + f1(R * 0.25) + ' ' + f1(R * 0.18) + ' l' + f1(R * 0.25) + ' ' + f1(-R * 0.18) + ' l' + f1(R * 0.35) + ' ' + f1(R * 0.1) + ' z" fill="' + xm.red + '"/>' +
                '<path d="M' + pt(x - R * 0.35, y + R * 0.78) + ' q' + f1(R * 0.35) + ' ' + f1(-R * 0.3) + ' ' + f1(R * 0.7) + ' 0 q' + f1(-R * 0.35) + ' ' + f1(R * 0.3) + ' ' + f1(-R * 0.7) + ' 0z" fill="' + xm.red + '"/>';
            // A cottage in local coordinates (ground line at y=0), scaled; lit window, wreathed door, eave lights
            const house = (hx, hy, sc, o2) => {
                const roof = 'M-56 -38 L0 -76 L56 -38 Z';
                const roofSnow = 'M-60 -37 Q-28 -58 0 -82 Q28 -58 60 -37 q-6 7 -14 2 q-6 6 -13 0 q-7 7 -14 1 q-6 5 -12 0 q-7 6 -14 1 q-6 6 -12 0 q-5 5 -10 1 Z';
                let logs = '';
                for (let k = 1; k < 5; k++) logs += 'M-42 ' + (-42 + k * 8) + ' h84 ';
                const edgeL = line([-54, -38.5], [-1, -75.5], 7, 1.2, 4), edgeR = line([1, -75.5], [54, -38.5], 7, 1.2, 4);
                let drops = '';
                for (let k = 0; k < 11; k++) {
                    const x = -50 + k * 10, L = k % 2 ? 7 : 11;
                    drops += '<path d="M' + x + ' -36 v' + L + '" stroke="#16130f" stroke-width=".7" fill="none" opacity=".6"/>' + bulb(x, -36 + L, k + 3);
                }
                return '<g transform="translate(' + f1(hx) + ' ' + f1(hy) + ') scale(' + sc + ')">' +
                    '<ellipse class="sc-spill" cx="0" cy="3" rx="86" ry="15"/>' +
                    '<rect class="sc-wood" x="-42" y="-42" width="84" height="44" rx="2"/><path class="sc-logs" d="' + logs + '"/>' +
                    '<path class="sc-roof" d="' + roof + '"/><path class="sc-snowroof" d="' + roofSnow + '"/>' +
                    '<rect class="sc-wood" x="' + (o2.chim || 20) + '" y="-78" width="12" height="28"/><path class="sc-snowroof" d="M' + ((o2.chim || 20) - 3) + ' -78q9-9 18 0q-9 3-18 0z"/>' +
                    '<rect class="sc-door" x="18" y="-26" width="16" height="28" rx="2"/>' + wreath(26, -15, 5.6) +
                    '<circle class="sc-glowhalo" cx="-14" cy="-20" r="34"/>' +
                    '<rect class="sc-window sc-flicker" x="-28" y="-31" width="26" height="21" rx="2"/><path class="sc-mullion" d="M-15 -31v21M-28 -20.5h26"/>' +
                    '<path d="M-31 -9 q17 9 34 0" fill="none" stroke="' + xm.green + '" stroke-width="2.6" stroke-linecap="round"/>' +
                    bulb(-22, -4.6, 1, true) + bulb(-14.5, -2.6, 2, true) + bulb(-6, -3.4, 3, true) +
                    edgeL + edgeR + drops +
                    (o2.smoke ? smokeAt((o2.chim || 20) + 6, -84) : '') +
                    '</g>';
            };
            // A fully decorated tree: garland swags, baubles, fairy lights and a glowing star
            const xtree = (x, b, h) => {
                const n = 5, step = h / (n - 1.2), w = h * 0.38;
                let body = '', snow = '', swag = '', orn = '';
                for (let i = 0; i < n; i++) {
                    const apex = b - h + i * step * 0.7, H = step * 1.38, bot = apex + H;
                    const hw = w * (0.3 + 0.7 * (i + 1) / n);
                    body += 'M' + pt(x, apex) + ' Q' + pt(x + hw * 0.3, apex + H * 0.5) + ' ' + pt(x + hw, bot) + ' Q' + pt(x + hw * 0.55, bot - H * 0.03) + ' ' + pt(x, bot - H * 0.14) + ' Q' + pt(x - hw * 0.55, bot - H * 0.03) + ' ' + pt(x - hw, bot) + ' Q' + pt(x - hw * 0.3, apex + H * 0.5) + ' ' + pt(x, apex) + ' Z ';
                    const s2 = 0.34;
                    snow += 'M' + pt(x, apex) + ' Q' + pt(x + hw * 0.1, apex + H * 0.2) + ' ' + pt(x + hw * 0.34, apex + H * s2) + ' Q' + pt(x + hw * 0.1, apex + H * (s2 - 0.06)) + ' ' + pt(x, apex + H * (s2 + 0.04)) + ' Q' + pt(x - hw * 0.1, apex + H * (s2 - 0.06)) + ' ' + pt(x - hw * 0.34, apex + H * s2) + ' Q' + pt(x - hw * 0.1, apex + H * 0.2) + ' ' + pt(x, apex) + ' Z ';
                    // garland: a sagging gold swag across the tier, with a bauble where it dips
                    const gy = apex + H * 0.62, gw = hw * 0.78;
                    swag += 'M' + pt(x - gw, gy + H * 0.1) + ' Q' + pt(x, gy + H * 0.34) + ' ' + pt(x + gw, gy + H * 0.1) + ' ';
                    for (let k = 0; k < 3; k++) {
                        const t = (k + 0.7) / 3.4, bx = x - gw + 2 * gw * t, by = gy + H * 0.1 + Math.sin(t * Math.PI) * H * 0.12 + H * 0.02;
                        orn += '<circle cx="' + f1(bx) + '" cy="' + f1(by + 3) + '" r="' + f1(Math.max(2.1, h * 0.022)) + '" fill="' + bc(i * 3 + k) + '"/><circle cx="' + f1(bx - 0.7) + '" cy="' + f1(by + 2.3) + '" r=".8" fill="#fff" opacity=".7"/>';
                    }
                    orn += bulb(x - hw * 0.5, bot - H * 0.2, i * 2, false) + bulb(x + hw * 0.52, bot - H * 0.17, i * 2 + 1, false);
                }
                return '<g><g class="sc-shadow"><ellipse cx="' + f1(x + 6) + '" cy="' + f1(b + 3) + '" rx="' + f1(h * 0.4) + '" ry="5"/></g>' +
                    '<path fill="url(#scnXtree)" d="' + body + 'M' + pt(x - 4, b + 2) + ' h8 v-' + f1(h * 0.08) + ' h-8 Z"/><path fill="url(#scnCap)" d="' + snow + '"/>' +
                    '<path class="sc-garland" d="' + swag + '" stroke="' + xm.gold + '"/>' + orn + star(x, b - h - 2, Math.max(7, h * 0.07)) + '</g>';
            };
            let xtrees = '', wlights = '';
            if (xm) {
                xtrees = xtree(1290, ground.y(1290) + 3, 122) + xtree(396, ground.y(396) + 3, 100) + xtree(1432, ground.y(1432) + 3, 84);
            }
            let spark = '';
            for (let i = 0; i < 30; i++) spark += '<circle class="sc-tw" style="--d:' + f1(r() * 6) + 's" cx="' + f1(r() * SCENE_W) + '" cy="' + f1(252 + r() * 26) + '" r="' + f1(0.8 + r() * 1.1) + '"/>';

            const defs = '<defs>' +
                '<linearGradient id="scnMtnFar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color: color-mix(in srgb, var(--sc-snow) 34%, var(--sc-far))"/><stop offset=".6" style="stop-color: var(--sc-far)"/><stop offset="1" style="stop-color: var(--sc-far); stop-opacity: .25"/></linearGradient>' +
                '<linearGradient id="scnMtnNear" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color: color-mix(in srgb, var(--sc-snow) 22%, var(--sc-far))"/><stop offset=".65" style="stop-color: color-mix(in srgb, var(--sc-far2) 80%, var(--sc-far))"/><stop offset="1" style="stop-color: var(--sc-far2); stop-opacity: .3"/></linearGradient>' +
                '<linearGradient id="scnCap" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color: #fff; stop-opacity: .95"/><stop offset="1" style="stop-color: var(--sc-snow); stop-opacity: .82"/></linearGradient>' +
                '<linearGradient id="scnHaze" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color: var(--sc-glow); stop-opacity: 0"/><stop offset=".55" style="stop-color: var(--sc-glow); stop-opacity: .2"/><stop offset="1" style="stop-color: var(--sc-glow); stop-opacity: 0"/></linearGradient>' +
                '<linearGradient id="scnPine" x1="0" y1="0" x2="1" y2="0"><stop offset="0" style="stop-color: color-mix(in srgb, var(--sc-snow) 14%, var(--sc-far2))"/><stop offset=".55" style="stop-color: var(--sc-far2)"/><stop offset="1" style="stop-color: var(--sc-near)"/></linearGradient>' +
                '<linearGradient id="scnPineFar" x1="0" y1="0" x2="1" y2="0"><stop offset="0" style="stop-color: color-mix(in srgb, var(--sc-snow) 22%, var(--sc-far2))"/><stop offset="1" style="stop-color: color-mix(in srgb, var(--sc-snow) 8%, var(--sc-far2))"/></linearGradient>' +
                '<linearGradient id="scnHill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color: color-mix(in srgb, var(--sc-snow) 70%, #5d7388)"/><stop offset="1" style="stop-color: color-mix(in srgb, var(--sc-snow) 22%, #0e1822)"/></linearGradient>' +
                '<linearGradient id="scnGround" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color: color-mix(in srgb, var(--sc-snow) 90%, #8fa6ba)"/><stop offset=".45" style="stop-color: color-mix(in srgb, var(--sc-snow) 44%, #243445)"/><stop offset="1" style="stop-color: color-mix(in srgb, var(--sc-snow) 10%, #0a121a)"/></linearGradient>' +
                '<linearGradient id="scnXtree" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2f8f55"/><stop offset=".55" stop-color="#1d6b3d"/><stop offset="1" stop-color="#0f3d24"/></linearGradient>' +
                '<radialGradient id="scnSpill"><stop offset="0" style="stop-color: var(--sc-light); stop-opacity: .5"/><stop offset="1" style="stop-color: var(--sc-light); stop-opacity: 0"/></radialGradient>' +
                '<linearGradient id="scnWin" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color: #fff1c4"/><stop offset="1" style="stop-color: var(--sc-light)"/></linearGradient>' +
                '</defs>';

            const village = xm
                ? '<g data-px=".06">' + house(318, hill.y(318) + 4, 0.72, { chim: -34, smoke: true }) + house(1392, hill.y(1392) + 4, 0.66, { smoke: true }) + house(470, hill.y(470) + 4, 0.5, { chim: 22, smoke: true }) + '</g>'
                : '';
            const home = xm ? '<g data-px=".05">' + house(cx, cy, 1, { smoke: true }) + '</g>' : cabin;

            return defs +
                '<g data-px=".12"><path class="sc-mtn" fill="url(#scnMtnFar)" d="' + mtnFar.body + '"/><path fill="url(#scnCap)" opacity=".8" d="' + mtnFar.caps + '"/><path class="sc-mshade" d="' + mtnFar.shade + '"/></g>' +
                '<g data-px=".08"><path class="sc-mtn" fill="url(#scnMtnNear)" d="' + mtnNear.body + '"/><path fill="url(#scnCap)" d="' + mtnNear.caps + '"/><path class="sc-mshade" d="' + mtnNear.shade + '"/></g>' +
                '<rect class="sc-haze" x="0" y="170" width="1600" height="100"/>' +
                '<g data-px=".05"><path fill="url(#scnPineFar)" opacity=".9" d="' + farF.bd + '"/><path fill="url(#scnCap)" opacity=".55" d="' + farF.sn + '"/></g>' +
                '<path fill="url(#scnHill)" d="' + hill.d + '"/>' +
                village + home +
                '<g data-px=".02"><g class="sc-shadow">' + nearF.sh + '</g><path fill="url(#scnPine)" d="' + nearF.bd + '"/><path fill="url(#scnCap)" d="' + nearF.sn + '"/><g class="sc-tip">' + nearF.tp + '</g></g>' +
                '<path fill="url(#scnGround)" d="' + ground.d + '"/><g data-px=".02">' + xtrees + wlights + '</g><path class="sc-rim" d="' + ground.d.replace(/ L1600 280 L0 280 Z$/, '') + '"/><g class="sc-lit sc-sparkle">' + spark + '</g>';
        },

        haunt(r, o) {
            // A hazy moonlit hill with a gabled old house, gnarled trees, drifting mist, a graveyard and glowing pumpkins
            const far = softRidge(r, 222, 24, 40), mid = softRidge(r, 247, 12, 40), gnd = softRidge(r, 265, 6, 40);
            let tree = '';
            const branch = (x, y, len, ang, depth, wd) => {
                const x2 = x + Math.cos(ang) * len, y2 = y - Math.sin(ang) * len;
                tree += '<path d="M' + f1(x) + ' ' + f1(y) + ' L' + f1(x2) + ' ' + f1(y2) + '" stroke-width="' + f1(wd) + '"/>';
                if (depth > 0) {
                    branch(x2, y2, len * (0.7 + r() * 0.12), ang + 0.5 + r() * 0.4, depth - 1, wd * 0.68);
                    branch(x2, y2, len * (0.66 + r() * 0.12), ang - 0.5 - r() * 0.4, depth - 1, wd * 0.68);
                    if (r() > 0.55) branch(x2, y2, len * 0.5, ang + (r() - 0.5) * 0.4, depth - 1, wd * 0.55);
                }
            };
            branch(250, 264, 62, Math.PI / 2 + 0.08, 6, 11);
            branch(1395, 264, 44, Math.PI / 2 - 0.1, 5, 8);

            // the house, in local coordinates (ground at y=0)
            const arch = (x, y, w, h) => 'M' + f1(x) + ' ' + f1(y) + 'v' + f1(-(h - w / 2)) + 'a' + f1(w / 2) + ' ' + f1(w / 2) + ' 0 0 1 ' + f1(w) + ' 0v' + f1(h - w / 2) + 'z';
            const houseWins = [[-40, -14, 7, 18], [-26, -14, 7, 18], [-4, -66, 7, 20], [-4, -28, 8, 20], [18, -14, 7, 18], [32, -14, 7, 18], [39, -56, 5, 12]];
            let wins = '';
            houseWins.forEach(([x, y, w, h], i) => { wins += '<path ' + (i % 3 === 1 ? 'class="sc-tw" style="--d:' + (i * 1.3) + 's" ' : '') + 'd="' + arch(x, y, w, h) + '"/>'; });
            const houseX = 360, houseY = mid.y(360) + 4;
            const house = '<g transform="translate(' + houseX + ' ' + f1(houseY) + ') scale(1.05)">' +
                '<path style="fill:url(#hnHouse)" d="M-52 0V-44L-33-64L-14-44V-90L0-120L14-90V-44L33-60L52-44V0Z M36-58V-80L41-96L46-80V-58Z M-40-60h6v-16h-6z"/>' +
                '<g class="sc-lit" style="filter:drop-shadow(0 0 6px var(--sc-light))">' + wins + '<path d="' + arch(-4, 0, 8, 18) + '" opacity=".8"/></g></g>';
            let fence = '';
            for (let x = houseX - 90; x <= houseX + 90; x += 9) { if (Math.abs(x - houseX) < 12) continue; const y = mid.y(x) + 3; fence += 'M' + x + ' ' + f1(y) + 'v-22l-2 -4l2 -3l2 3l-2 4z'; }
            fence += 'M' + (houseX - 90) + ' ' + f1(mid.y(houseX - 90) - 14) + 'L' + (houseX + 90) + ' ' + f1(mid.y(houseX + 90) - 14);

            let stones = '';
            [[148, 15], [190, 20], [236, 13], [1210, 14], [1262, 19]].forEach(([x, h], i) => {
                const y = gnd.y(x) + 4, w = 9 + (i % 2) * 3, tilt = (i - 2) * 2.4;
                stones += '<path transform="rotate(' + tilt + ' ' + x + ' ' + f1(y) + ')" d="M' + (x - w) + ' ' + f1(y) + 'v-' + h + 'a' + w + ' ' + w + ' 0 0 1 ' + (w * 2) + ' 0v' + h + 'z"/>';
            });

            // ribbed pumpkins (five overlapping lobes, a curled stem); a few are jack-o'-lanterns with a carved glowing face
            const lobe = (cx, cy, rx, ry) => '<ellipse cx="' + f1(cx) + '" cy="' + f1(cy) + '" rx="' + f1(rx) + '" ry="' + f1(ry) + '"/>';
            let pumpkins = '';
            const patch = [[118, 24, 0], [166, 17, 0], [212, 30, 1], [1236, 20, 0], [1282, 34, 1], [1340, 22, 0], [1394, 28, 0], [1452, 38, 1], [1506, 20, 0]];
            patch.forEach(([x, sz, lit], i) => {
                const cy = 264 - sz * 0.74, tilt = (r() - 0.5) * 6;
                let g = '<g transform="translate(' + x + ' ' + f1(cy) + ') rotate(' + f1(tilt) + ')"><g class="' + (lit ? 'sc-pumpkin sc-pumpkin-lit' : 'sc-pumpkin') + '">' +
                    lobe(-sz * 0.74, 0, sz * 0.34, sz * 0.6) + lobe(sz * 0.74, 0, sz * 0.34, sz * 0.6) +
                    lobe(-sz * 0.42, 0, sz * 0.5, sz * 0.74) + lobe(sz * 0.42, 0, sz * 0.5, sz * 0.74) + lobe(0, 0, sz * 0.5, sz * 0.78) + '</g>' +
                    '<path class="sc-stem" d="M' + f1(-sz * 0.06) + ' ' + f1(-sz * 0.7) + ' q' + f1(sz * 0.02) + ' ' + f1(-sz * 0.22) + ' ' + f1(sz * 0.2) + ' ' + f1(-sz * 0.3) + '" stroke-width="' + f1(Math.max(3, sz * 0.14)) + '"/>';
                if (lit) {
                    const u = sz;
                    g += '<g class="sc-lit sc-pulse" style="--d:' + f1(i * 0.6) + 's"><path d="M' + f1(-u * 0.4) + ' ' + f1(-u * 0.04) + ' L' + f1(-u * 0.14) + ' ' + f1(-u * 0.04) + ' L' + f1(-u * 0.27) + ' ' + f1(-u * 0.34) + ' Z' +
                        ' M' + f1(u * 0.4) + ' ' + f1(-u * 0.04) + ' L' + f1(u * 0.14) + ' ' + f1(-u * 0.04) + ' L' + f1(u * 0.27) + ' ' + f1(-u * 0.34) + ' Z' +
                        ' M0 ' + f1(u * 0.04) + ' L' + f1(-u * 0.08) + ' ' + f1(u * 0.2) + ' L' + f1(u * 0.08) + ' ' + f1(u * 0.2) + ' Z' +
                        ' M' + f1(-u * 0.5) + ' ' + f1(u * 0.26) + ' L' + f1(-u * 0.32) + ' ' + f1(u * 0.34) + ' L' + f1(-u * 0.2) + ' ' + f1(u * 0.27) + ' L' + f1(-u * 0.06) + ' ' + f1(u * 0.38) + ' L' + f1(u * 0.08) + ' ' + f1(u * 0.27) + ' L' + f1(u * 0.2) + ' ' + f1(u * 0.35) + ' L' + f1(u * 0.34) + ' ' + f1(u * 0.27) + ' L' + f1(u * 0.5) + ' ' + f1(u * 0.27) + ' L' + f1(u * 0.42) + ' ' + f1(u * 0.5) + ' L' + f1(u * 0.2) + ' ' + f1(u * 0.56) + ' L' + f1(-u * 0.04) + ' ' + f1(u * 0.5) + ' L' + f1(-u * 0.24) + ' ' + f1(u * 0.56) + ' L' + f1(-u * 0.42) + ' ' + f1(u * 0.5) + ' Z"/></g>';
                }
                pumpkins += g + '</g>';
            });

            const defs = '<defs>' +
                lg('hnFar', [[0, mx('var(--sc-moon)', 'var(--sc-far)', 24)], [0.6, 'var(--sc-far)'], [1, 'var(--sc-far)', 0.3]]) +
                lg('hnMid', [[0, mx('var(--sc-glow)', 'var(--sc-far)', 16)], [1, 'var(--sc-near)']]) +
                lg('hnHouse', [[0, mx('var(--sc-glow)', 'var(--sc-near)', 14)], [1, 'var(--sc-near)']]) +
                lg('hnGnd', [[0, mx('var(--sc-glow)', 'var(--sc-near)', 12)], [1, 'var(--sc-near)']]) +
                lg('hnMist', [[0, 'var(--sc-glow)', 0], [0.55, 'var(--sc-glow)', 0.2], [1, 'var(--sc-glow)', 0]]) +
                rg('hnMoon', [[0, '#fffbe8'], [0.7, 'var(--sc-moon)'], [1, mx('var(--sc-moon)', '#a58a4a', 70)]], ' cx=".38" cy=".35" r=".75"') +
                rg('hnHalo', [[0, 'var(--sc-moon)', 0.34], [0.5, 'var(--sc-moon)', 0.1], [1, 'var(--sc-moon)', 0]]) +
                rg('hnPump', [[0, '#ffa23a'], [0.55, '#d4560c'], [1, '#6b2406']], ' cx=".38" cy=".3" r=".85"') +
                '</defs>';

            return defs +
                '<g data-px=".14"><circle style="fill:url(#hnHalo)" cx="1290" cy="96" r="170"/><circle style="fill:url(#hnMoon)" cx="1290" cy="96" r="38"/>' +
                '<g class="sc-crater"><circle cx="1277" cy="86" r="7"/><circle cx="1303" cy="108" r="5"/><circle cx="1297" cy="80" r="3.5"/></g>' +
                '<g class="sc-cloud"><ellipse cx="1260" cy="104" rx="120" ry="5"/><ellipse cx="1350" cy="82" rx="90" ry="4"/><ellipse cx="1180" cy="70" rx="70" ry="3.5"/></g></g>' +
                '<g data-px=".09"><path style="fill:url(#hnFar)" d="' + far.d + '"/></g>' +
                '<g data-px=".06"><path style="fill:url(#hnMid)" d="' + mid.d + '"/>' + house + '<path class="sc-fence" d="' + fence + '"/></g>' +
                '<g class="sc-near-stroke" data-px=".04" fill="none" stroke-linecap="round">' + tree + '</g>' +
                '<rect class="sc-mist" x="-120" y="226" width="1840" height="46" style="fill:url(#hnMist)"/>' +
                '<g data-px=".02"><path style="fill:url(#hnGnd)" d="' + gnd.d + '"/><path class="sc-stones" d="' + stones + '"/>' + pumpkins + '</g>' +
                '<rect class="sc-mist sc-mist-b" x="-120" y="248" width="1840" height="34" style="fill:url(#hnMist)"/>';
        },

        skyline(r, o) {
            // Three planes of city, hazier with distance: rim-lit towers, stepped crowns, blinking beacons and a landmark spire
            const city = (base, minH, maxH, wMin, wMax, grad, opt) => {
                let bld = '', rim = '', win = '', det = '';
                for (let x = -10; x < SCENE_W; ) {
                    const w = wMin + r() * (wMax - wMin), e = edge(x + w / 2), h = (minH + r() * (maxH - minH)) * (0.34 + 0.66 * e);
                    bld += 'M' + f1(x) + ' ' + base + 'v-' + f1(h) + 'h' + f1(w) + 'v' + f1(h) + 'z ';
                    rim += 'M' + f1(x + 0.6) + ' ' + base + 'v-' + f1(h) + 'h' + f1(w - 0.6) + ' ';
                    let top = h;
                    if (r() > 0.55) { const cw = w * (0.5 + r() * 0.2), ch = 8 + r() * 20; bld += 'M' + f1(x + (w - cw) / 2) + ' ' + f1(base - h) + 'v-' + f1(ch) + 'h' + f1(cw) + 'v' + f1(ch) + 'z '; top += ch; }
                    if (opt.detail && r() > 0.66) {
                        const ax = x + w * (0.3 + r() * 0.4), al = 14 + r() * 24;
                        det += '<path d="M' + f1(ax) + ' ' + f1(base - top) + 'v-' + f1(al) + '" stroke-width="1.3"/><circle class="sc-pulse sc-beacon" style="--d:' + f1(r() * 3) + 's" cx="' + f1(ax) + '" cy="' + f1(base - top - al) + '" r="2.1"/>';
                    } else if (opt.detail && r() > 0.8) {
                        const tx = x + w * 0.5;
                        det += '<path d="M' + f1(tx - 7) + ' ' + f1(base - top) + 'v-9h14v9z M' + f1(tx - 6) + ' ' + f1(base - top - 9) + 'l6 -7l6 7z"/>';
                    }
                    if (opt.lit) for (let wy = base - h + 9; wy < base - 8; wy += 11) for (let wx = x + 6; wx < x + w - 8; wx += 9)
                        if (r() > 0.5) win += '<rect ' + (r() > 0.88 ? 'class="sc-tw" style="--d:' + f1(r() * 6) + 's" ' : '') + (r() > 0.9 ? 'fill="var(--sc-glow)" ' : '') + 'x="' + f1(wx) + '" y="' + f1(wy) + '" width="4" height="5"/>';
                    x += w + 2 + r() * 5;
                }
                return '<path style="fill:url(#' + grad + ')" d="' + bld + '"/>' + (opt.rim ? '<path class="sc-rimline" style="opacity:' + opt.rim + '" d="' + rim + '"/>' : '') +
                    (opt.lit ? '<g class="sc-lit sc-skywin">' + win + '</g>' : '') + (det ? '<g class="sc-near-stroke sc-det" fill="none">' + det + '</g>' : '');
            };
            const far = softRidge(r, 252, 6, 40);
            const L = 1180, LH = 188;
            const landmark = '<path style="fill:url(#skMid)" d="M' + (L - 9) + ' 266V' + (266 - LH * 0.55) + 'L' + (L - 3) + ' ' + (266 - LH * 0.78) + 'L' + L + ' ' + (266 - LH) + 'L' + (L + 3) + ' ' + (266 - LH * 0.78) + 'L' + (L + 9) + ' ' + (266 - LH * 0.55) + 'V266Z"/>' +
                '<ellipse style="fill:url(#skMid)" cx="' + L + '" cy="' + (266 - LH * 0.6) + '" rx="15" ry="6"/><circle class="sc-pulse sc-beacon" cx="' + L + '" cy="' + (266 - LH - 2) + '" r="2.6"/>';
            const defs = '<defs>' +
                lg('skFar', [[0, mx('var(--sc-glow)', 'var(--sc-far)', 34)], [1, 'var(--sc-far)', 0.35]]) +
                lg('skMid', [[0, mx('var(--sc-glow)', 'var(--sc-far2)', 22)], [0.7, 'var(--sc-far2)'], [1, 'var(--sc-far2)', 0.5]]) +
                lg('skNear', [[0, mx('var(--sc-glow)', 'var(--sc-near)', 12)], [0.5, 'var(--sc-near)'], [1, 'var(--sc-near)']]) +
                lg('skHaze', [[0, 'var(--sc-glow)', 0], [0.6, 'var(--sc-glow)', 0.22], [1, 'var(--sc-glow)', 0.05]]) +
                rg('skGlow', [[0, 'var(--sc-glow)', 0.38], [1, 'var(--sc-glow)', 0]]) +
                '</defs>';
            return defs +
                '<ellipse style="fill:url(#skGlow)" cx="800" cy="285" rx="760" ry="90"/>' +
                '<g data-px=".1"><path style="fill:url(#skFar)" d="' + far.d + '"/>' + city(262, 60, 150, 14, 30, 'skFar', { rim: 0.2 }) + '</g>' +
                '<rect x="0" y="150" width="1600" height="130" style="fill:url(#skHaze)"/>' +
                '<g data-px=".06">' + city(268, 50, 128, 24, 46, 'skMid', { rim: 0.35, lit: true }) + landmark + '</g>' +
                '<g data-px=".03">' + city(276, 46, 150, 30, 62, 'skNear', { rim: 0.5, lit: true, detail: true }) + '</g>';
        },

        hills(r, o) {
            // Misty emerald hills under a soft rainbow, round hedgerow trees, a thatched cottage and a pot of gold
            const bands = ['#e74c3c', '#f39c12', '#f7dc6f', '#58d68d', '#5dade2', '#8e7cc3'];
            const rainbow = bands.map((c, i) => { const R = 228 - i * 9; return '<path d="M ' + (1330 - R) + ' 268 A ' + R + ' ' + R + ' 0 0 1 ' + (1330 + R) + ' 268" fill="none" stroke="' + c + '" stroke-width="8.5"/>'; }).join('');
            const far = softRidge(r, 214, 26, 40), mid = softRidge(r, 238, 20, 40), near = softRidge(r, 258, 12, 40);
            const blobTrees = (ridge, from, to, gap, sMin, sMax, grad) => {
                let t = '';
                for (let x = from; x < to; x += gap * (0.7 + r() * 0.8)) {
                    if (edge(x) < 0.1 && r() > 0.5) continue;
                    const s = sMin + r() * (sMax - sMin), y = ridge.y(x) + 2;
                    t += '<circle cx="' + f1(x) + '" cy="' + f1(y - s * 0.8) + '" r="' + f1(s) + '"/><circle cx="' + f1(x - s * 0.55) + '" cy="' + f1(y - s * 0.45) + '" r="' + f1(s * 0.68) + '"/><circle cx="' + f1(x + s * 0.6) + '" cy="' + f1(y - s * 0.5) + '" r="' + f1(s * 0.7) + '"/><rect x="' + f1(x - 1.2) + '" y="' + f1(y - s * 0.4) + '" width="2.4" height="' + f1(s * 0.5) + '"/>';
                }
                return '<g style="fill:url(#' + grad + ')">' + t + '</g>';
            };
            let grass = '';
            for (let x = 14; x < SCENE_W; x += 20 + r() * 26) {
                if (edge(x) < 0.12 && r() > 0.4) continue;
                const y = near.y(x) + 1, n = 3 + Math.floor(r() * 3);
                for (let i = 0; i < n; i++) {
                    const h = 9 + r() * 14, lean = (i - (n - 1) / 2) * (3 + r() * 3) + (r() - 0.5) * 3;
                    grass += 'M' + f1(x + i * 1.6) + ' ' + f1(y) + ' q' + f1(lean * 0.3) + ' -' + f1(h * 0.6) + ' ' + f1(lean) + ' -' + f1(h);
                }
            }
            let motes = '';
            for (let i = 0; i < 26; i++) motes += '<circle class="sc-tw" style="--d:' + f1(r() * 6) + 's" cx="' + f1(300 + r() * 1100) + '" cy="' + f1(150 + r() * 110) + '" r="' + f1(1 + r() * 1.3) + '"/>';

            // thatched cottage on the middle hill
            const cx = 400, cy = mid.y(400) + 3;
            const cottage = '<g transform="translate(' + cx + ' ' + f1(cy) + ')">' +
                '<ellipse class="sc-spill" cx="0" cy="3" rx="60" ry="10"/>' +
                '<path style="fill:url(#hlWall)" d="M-30 0V-26H30V0Z"/><path style="fill:url(#hlThatch)" d="M-38 -22Q-30 -30 -14 -42Q0 -52 14 -42Q30 -30 38 -22Q22 -27 0 -27Q-22 -27 -38 -22Z M-36 -22Q-34 -17 -28 -16L-30 -23Z"/>' +
                '<rect style="fill:#3a2616" x="14" y="-56" width="9" height="20"/>' +
                '<path style="fill:#2b1a0e" d="M8 0V-14a5 5 0 0 1 10 0V0Z"/><circle class="sc-glowhalo" cx="-14" cy="-13" r="22"/>' +
                '<rect class="sc-window sc-flicker" x="-23" y="-19" width="14" height="12" rx="2"/><path class="sc-mullion" d="M-16 -19v12M-23 -13h14"/>' +
                smokeAt(18, -60) + '</g>';
            const potX = 1100;
            const pot = '<g class="sc-near"><path d="M' + (potX - 20) + ' 264c-3-16 3-27 20-27s23 11 20 27z"/><rect x="' + (potX - 26) + '" y="234" width="52" height="6" rx="3"/></g>' +
                '<circle cx="' + potX + '" cy="228" r="46" style="fill:url(#hlGold)"/>' +
                '<g class="sc-lit sc-pulse"><circle cx="' + (potX - 10) + '" cy="231" r="5"/><circle cx="' + (potX + 1) + '" cy="227" r="5"/><circle cx="' + (potX + 12) + '" cy="231" r="5"/></g>';
            const defs = '<defs>' +
                lg('scnWin', [[0, '#fff1c4'], [1, 'var(--sc-light)']]) + rg('scnSpill', [[0, 'var(--sc-light)', 0.5], [1, 'var(--sc-light)', 0]]) +
                lg('hlFar', [[0, mx('var(--sc-glow)', 'var(--sc-far)', 26)], [0.65, 'var(--sc-far)'], [1, 'var(--sc-far)', 0.3]]) +
                lg('hlMid', [[0, mx('var(--sc-glow)', 'var(--sc-far2)', 20)], [1, 'var(--sc-far2)']]) +
                lg('hlNear', [[0, mx('var(--sc-glow)', 'var(--sc-near)', 22)], [1, 'var(--sc-near)']]) +
                lg('hlTree', [[0, mx('var(--sc-glow)', 'var(--sc-far2)', 22)], [1, 'var(--sc-near)']], 'h') +
                lg('hlTreeFar', [[0, mx('var(--sc-glow)', 'var(--sc-far)', 22)], [1, 'var(--sc-far2)']], 'h') +
                lg('hlWall', [[0, '#cdb892'], [1, '#6e5a40']]) + lg('hlThatch', [[0, '#9a7a45'], [1, '#4f3a1c']]) +
                lg('hlMist', [[0, 'var(--sc-glow)', 0], [0.55, 'var(--sc-glow)', 0.2], [1, 'var(--sc-glow)', 0]]) +
                rg('hlGold', [[0, 'var(--sc-light)', 0.4], [1, 'var(--sc-light)', 0]]) +
                '</defs>';
            return defs +
                '<g class="sc-rainbow" data-px=".13" opacity=".2" style="filter:blur(1.2px)">' + rainbow + '</g>' +
                '<g data-px=".1"><path style="fill:url(#hlFar)" d="' + far.d + '"/></g>' +
                '<rect class="sc-mist" x="-120" y="204" width="1840" height="50" style="fill:url(#hlMist)"/>' +
                '<g data-px=".07"><path style="fill:url(#hlMid)" d="' + mid.d + '"/>' + blobTrees(mid, 40, 1600, 62, 9, 16, 'hlTreeFar') + cottage + '</g>' +
                '<g data-px=".04"><path style="fill:url(#hlNear)" d="' + near.d + '"/>' + blobTrees(near, 20, 1600, 130, 14, 24, 'hlTree') + '</g>' +
                '<g class="sc-lit sc-sparkle">' + motes + '</g>' +
                '<path class="sc-grass" d="' + grass + '"/>' + pot;
        },

        sunrise(r, o) {
            // First light over layered, misty ridges and a still lake with the sun's reflection
            let rays = '';
            for (let i = 0; i < 12; i++) {
                const a = Math.PI + (0.12 + i * 0.075 * Math.PI), a2 = a + 0.028, R = 280;
                rays += '<path d="M1290 222L' + f1(1290 + Math.cos(a) * R) + ' ' + f1(222 + Math.sin(a) * R) + 'L' + f1(1290 + Math.cos(a2) * R) + ' ' + f1(222 + Math.sin(a2) * R) + 'Z"/>';
            }
            const r1 = softRidge(r, 214, 30, 40), r2 = softRidge(r, 232, 22, 40), r3 = softRidge(r, 248, 14, 40);
            // lake: the sun's reflection as a column of shrinking, shimmering bars
            let refl = '';
            for (let i = 0; i < 7; i++) refl += '<rect class="sc-shimmer" style="--d:' + f1(i * 0.5) + 's" x="' + f1(1290 - (46 - i * 5)) + '" y="' + (258 + i * 3.4) + '" width="' + (92 - i * 10) + '" height="1.6" rx=".8"/>';
            const bird = (x, y, s, d) => '<path class="sc-flap" style="--d:' + d + 's" transform="translate(' + x + ' ' + y + ') scale(' + s + ')" d="M-9 0q4.5-7 9 0q4.5-7 9 0" fill="none" stroke-width="1.5"/>';
            const lone = '<g style="fill:url(#srTree)"><path d="M' + 520 + ' ' + f1(r2.y(520) + 2) + 'v-30"/><path stroke="none" d="M512 ' + f1(r2.y(520) - 26) + 'q8 -22 16 0q8 2 -3 10q10 8 -4 12h-10q-14 -4 -3 -12q-11 -8 4 -10z"/></g>';
            const defs = '<defs>' +
                lg('srR1', [[0, mx('var(--sc-glow)', 'var(--sc-far)', 40)], [0.7, 'var(--sc-far)'], [1, 'var(--sc-far)', 0.3]]) +
                lg('srR2', [[0, mx('var(--sc-glow)', 'var(--sc-far2)', 30)], [1, 'var(--sc-far2)']]) +
                lg('srR3', [[0, mx('var(--sc-glow)', 'var(--sc-near)', 22)], [1, 'var(--sc-near)']]) +
                lg('srLake', [[0, mx('var(--sc-light)', 'var(--sc-far2)', 16)], [1, 'var(--sc-near)']]) +
                lg('srTree', [[0, 'var(--sc-far2)'], [1, 'var(--sc-near)']]) +
                lg('srRay', [[0, 'var(--sc-light)', 0.2], [1, 'var(--sc-light)', 0]]) +
                lg('srMist', [[0, 'var(--sc-light)', 0], [0.55, 'var(--sc-light)', 0.2], [1, 'var(--sc-light)', 0]]) +
                rg('srHalo', [[0, 'var(--sc-light)', 0.5], [0.4, 'var(--sc-light)', 0.16], [1, 'var(--sc-light)', 0]]) +
                rg('srSun', [[0, '#fffbe6'], [0.7, 'var(--sc-light)'], [1, mx('var(--sc-light)', '#e8a23a', 70)]]) +
                '</defs>';
            return defs +
                '<g data-px=".14"><circle style="fill:url(#srHalo)" cx="1290" cy="222" r="220"/><g class="sc-rays2" style="fill:url(#srRay)">' + rays + '</g><circle style="fill:url(#srSun)" cx="1290" cy="222" r="40"/></g>' +
                '<g class="sc-bird" data-px=".12">' + bird(1170, 128, 1.1, 0) + bird(1212, 106, 0.85, 0.5) + bird(1380, 138, 0.95, 1) + bird(1120, 150, 0.7, 1.5) + '</g>' +
                '<g data-px=".1"><path style="fill:url(#srR1)" d="' + r1.d + '"/></g>' +
                '<rect class="sc-mist" x="-120" y="206" width="1840" height="46" style="fill:url(#srMist)"/>' +
                '<g data-px=".06"><path style="fill:url(#srR2)" d="' + r2.d + '"/>' + lone + '</g>' +
                '<g data-px=".03"><path style="fill:url(#srR3)" d="' + r3.d + '"/></g>' +
                '<rect x="-60" y="256" width="1720" height="30" style="fill:url(#srLake)" opacity=".85"/><g class="sc-reflect">' + refl + '</g>';
        },

        orchard(r, o) {
            // A hazy autumn orchard: painted maple and apple canopies, a red barn with a lit loft, haybales and pumpkins
            const far = softRidge(r, 222, 24, 40), mid = softRidge(r, 244, 16, 40), near = softRidge(r, 262, 8, 40);
            const cols = ['orA', 'orB', 'orC', 'orD'];
            const tree = (x, b, s, grad) => {
                const th = 26 + s * 0.8;
                const ccy = b - th - s * 0.5;
                return '<path style="fill:#2a170a" d="M' + f1(x - 3) + ' ' + f1(b) + 'q1.5 -' + f1(th * 0.5) + ' 0 -' + f1(th) + 'h6q-1.5 ' + f1(th * 0.5) + ' 0 ' + f1(th) + 'z"/>' +
                    '<g style="fill:url(#' + grad + ')"><circle cx="' + f1(x) + '" cy="' + f1(ccy) + '" r="' + f1(s) + '"/><circle cx="' + f1(x - s * 0.72) + '" cy="' + f1(ccy + s * 0.38) + '" r="' + f1(s * 0.68) + '"/><circle cx="' + f1(x + s * 0.74) + '" cy="' + f1(ccy + s * 0.34) + '" r="' + f1(s * 0.7) + '"/><circle cx="' + f1(x - s * 0.1) + '" cy="' + f1(ccy - s * 0.55) + '" r="' + f1(s * 0.6) + '"/></g>' +
                    '<circle cx="' + f1(x - s * 0.3) + '" cy="' + f1(ccy - s * 0.3) + '" r="' + f1(s * 0.42) + '" fill="#ffd27a" opacity=".13"/>';
            };
            let farT = '', nearT = '', fall = '';
            for (let x = 30; x < SCENE_W; x += 70 + r() * 70) { if (edge(x) < 0.2 && r() > 0.3) continue; farT += tree(x, mid.y(x) + 2, (20 + r() * 14) * (0.5 + 0.5 * edge(x)), cols[Math.floor(r() * 4)]); }
            for (let x = 60; x < SCENE_W; x += 100 + r() * 110) {
                const e = edge(x); if (e < 0.3 && r() > 0.25) continue;
                if (x > 1130 && x < 1330) continue; // the barn's yard
                nearT += tree(x, near.y(x) + 3, (30 + r() * 22) * (0.5 + 0.5 * e), cols[Math.floor(r() * 4)]);
                if (r() > 0.4) fall += '<g class="sc-lit sc-pulse" style="--d:' + f1(r() * 5) + 's"><circle cx="' + f1(x + (r() - 0.5) * 50) + '" cy="' + f1(near.y(x) + 4 + r() * 8) + '" r="2"/></g>';
            }
            // the barn
            const bx = 1230, by = mid.y(1230) + 4;
            const barn = '<g transform="translate(' + bx + ' ' + f1(by) + ')">' +
                '<ellipse class="sc-spill" cx="0" cy="3" rx="80" ry="12"/>' +
                '<path style="fill:url(#orBarn)" d="M-40 0V-34L-30 -50Q0 -66 30 -50L40 -34V0Z"/>' +
                '<path style="fill:#2a120a" d="M-44 -34L-32 -54Q0 -70 32 -54L44 -34L40 -34L30 -50Q0 -64 -30 -50L-40 -34Z"/>' +
                '<rect style="fill:#e8dcc4" x="-11" y="-26" width="22" height="26" rx="1"/><path d="M-11 -26L11 0M11 -26L-11 0M-11 -26h22v26h-22z" stroke="#7b2a18" stroke-width="2" fill="none"/>' +
                '<circle class="sc-glowhalo" cx="0" cy="-42" r="16"/><rect class="sc-window sc-flicker" x="-5" y="-47" width="10" height="9" rx="1.5"/>' +
                '<path style="fill:url(#orBarn)" d="M52 0V-58h14V0Z"/><path style="fill:#2a120a" d="M50 -58Q59 -72 68 -58Z"/></g>';
            let hay = '', fence = '';
            [[1160, 0], [1185, 0], [1172, -13]].forEach(([x, up]) => { hay += '<rect x="' + x + '" y="' + f1(near.y(x) - 11 + up) + '" width="22" height="12" rx="3"/>'; });
            for (let x = 1100; x <= 1360; x += 26) { const y = near.y(x) + 2; fence += 'M' + x + ' ' + f1(y) + 'v-17'; }
            fence += 'M1100 ' + f1(near.y(1100) - 12) + 'L1360 ' + f1(near.y(1360) - 12) + 'M1100 ' + f1(near.y(1100) - 6) + 'L1360 ' + f1(near.y(1360) - 6);
            let pumps = '';
            for (let x = 110; x < SCENE_W; x += 150 + r() * 120) if (edge(x) > 0.3) pumps += '<ellipse style="fill:url(#orPump)" cx="' + f1(x) + '" cy="' + f1(near.y(x) + 2) + '" rx="' + f1(11 + r() * 6) + '" ry="9"/>';
            const defs = '<defs>' +
                lg('scnWin', [[0, '#fff1c4'], [1, 'var(--sc-light)']]) + rg('scnSpill', [[0, 'var(--sc-light)', 0.5], [1, 'var(--sc-light)', 0]]) +
                lg('orFar', [[0, mx('var(--sc-light)', 'var(--sc-far)', 22)], [0.65, 'var(--sc-far)'], [1, 'var(--sc-far)', 0.3]]) +
                lg('orMid', [[0, mx('var(--sc-glow)', 'var(--sc-far2)', 20)], [1, 'var(--sc-far2)']]) +
                lg('orNear', [[0, mx('var(--sc-glow)', 'var(--sc-near)', 20)], [1, 'var(--sc-near)']]) +
                rg('orA', [[0, '#f0a43a'], [1, '#a8501a']], ' cx=".4" cy=".35" r=".8"') + rg('orB', [[0, '#d8662a'], [1, '#7e2c12']], ' cx=".4" cy=".35" r=".8"') +
                rg('orC', [[0, '#f3c653'], [1, '#b1731c']], ' cx=".4" cy=".35" r=".8"') + rg('orD', [[0, '#b84a24'], [1, '#5e1f10']], ' cx=".4" cy=".35" r=".8"') +
                lg('orBarn', [[0, '#a8321f'], [1, '#4e150c']]) + rg('orPump', [[0, '#ffa23a'], [1, '#8a3a08']], ' cx=".4" cy=".3" r=".85"') +
                lg('orMist', [[0, 'var(--sc-glow)', 0], [0.55, 'var(--sc-glow)', 0.18], [1, 'var(--sc-glow)', 0]]) +
                '</defs>';
            return defs +
                '<g data-px=".1"><path style="fill:url(#orFar)" d="' + far.d + '"/></g>' +
                '<rect class="sc-mist" x="-120" y="214" width="1840" height="46" style="fill:url(#orMist)"/>' +
                '<g data-px=".06"><path style="fill:url(#orMid)" d="' + mid.d + '"/>' + farT + barn + '</g>' +
                '<g data-px=".03"><path style="fill:url(#orNear)" d="' + near.d + '"/>' + nearT + '<path class="sc-fence" d="' + fence + '"/><g class="sc-hay">' + hay + '</g>' + pumps + fall + '</g>';
        }
    };

    function buildScene(spec, id) {
        const draw = SCENES[spec.type];
        if (!draw) return null;
        let seed = 7;
        for (const ch of id) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
        sceneFlat = window.innerWidth < 768;
        return '<svg viewBox="0 0 ' + SCENE_W + ' ' + SCENE_H + '" preserveAspectRatio="' + (sceneFlat ? 'xMaxYMax' : 'xMidYMax') + ' slice" focusable="false">' + draw(seeded(seed), spec) + '</svg>';
    }

    // ---------- Theme registry ----------
    // window(year) returns [start, end] (inclusive) for the occurrence that starts in `year`.
    const THEMES = [
        {
            id: 'fall',
            name: 'Fall (seasonal)',
            priority: 1,
            accent: '#E8871E',
            window: y => [day(y, 8, 1), day(y, 10, 30)],
            effects: [{ type: 'drift', preset: 'leaves' }]
        },
        {
            id: 'winter',
            scene: { type: 'pines', glow: '#9ADCF0', far: '#16303a', far2: '#0d2420', near: '#07140f', light: '#FFD27A', snow: '#E4F1F8' },
            name: 'Winter (seasonal)',
            priority: 1,
            accent: '#A0DED1',
            window: y => [day(y, 11, 1), day(y + 1, 2, 0)], // Dec 1 – last day of Feb
            effects: [{ type: 'drift', preset: 'snow' }]
        },
        {
            id: 'halloween',
            scene: { type: 'haunt', glow: '#FF7A1A', far: '#2a140a', near: '#090507', light: '#FF8A2A', moon: '#F6E7B8' },
            name: 'Halloween',
            priority: 10,
            skin: 'full',
            // Firelight + moonlight: pumpkin orange carries the charge, a cooled night seafoam keeps
            // the brand's calm counterpoint, midnight blue replaces the violet tertiary
            palette: {
                primary: '#D35400', primaryLight: '#F7902E', primaryDeep: '#A63F00', primaryDark: '#5C2200',
                button: '#C2410C', buttonDeep: '#7C2D12',
                secondary: '#8FD3C3', secondaryMid: '#5FAE9E', secondarySoft: '#A8E0D3', secondaryDark: '#2C5F57', secondaryInk: '#24443F',
                tertiary: '#34508C', tertiaryDeep: '#1E2F5C',
                neon: '#FF7A1A'
            },
            window: y => around(day(y, 9, 31), 4, 1), // Oct 27 – Nov 1
            effects: [{ type: 'bats' }],
            ornament: 'pumpkin',
            cobwebs: true,
            message: {
                text: 'Not every fear is seasonal. Let’s work on the ones that stay.',
                cta: 'Schedule intake'
            }
        },
        {
            id: 'holidays',
            scene: { type: 'pines', glow: '#F5C451', far: '#18303a', far2: '#0c2418', near: '#07140c', light: '#FFC857', snow: '#E8F2F8', xmas: { bulbs: ['#FF4B4B', '#FFC857', '#4FD08A', '#5AB8FF'], red: '#E5383B', green: '#2E9E5B', gold: '#FFC857' } },
            name: 'Winter holidays',
            priority: 10,
            skin: 'full',
            // True Christmas colours: red carries the charge (and glows red in the neon sign), evergreen is the
            // calm counterpoint (BODY glows green), gold is the third voice. Tiny warm-white fairy lights frame the hero
            palette: {
                primary: '#C8102E', primaryLight: '#FF5A5F', primaryDeep: '#9A0E22', primaryDark: '#5E0818',
                button: '#C8102E', buttonDeep: '#7E0A1C',
                secondary: '#1FA34A', secondaryMid: '#2E9E5B', secondarySoft: '#5CD68B', secondaryDark: '#146B3A', secondaryInk: '#0F4A29',
                tertiary: '#8A5A00', tertiaryDeep: '#4A3000',
                neon: '#E3242B'
            },
            signColor: '#F5C451',
            window: y => [day(y, 11, 12), day(y, 11, 27)], // Dec 12 – 27
            effects: [{ type: 'fairy' }],
            ornament: 'tree',
            snowman: true,
            message: {
                text: 'The holidays can hold a lot at once. You don\u2019t have to carry it alone.',
                cta: 'Schedule intake'
            }
        },
        {
            id: 'newyear',
            scene: { type: 'skyline', glow: '#FC31A9', far: '#241638', far2: '#181027', near: '#0a0814', light: '#FFE9A8' },
            name: 'New Year',
            priority: 10,
            // Stays in the everyday brand colours: the pink neon sign is the charge, the teal
            // "Happy New Year" sign the counterpoint
            accent: '#A0DED1',
            window: y => [day(y, 11, 30), day(y + 1, 0, 2)], // Dec 30 – Jan 2
            effects: [{ type: 'drift', preset: 'confetti' }, { type: 'fireworks' }],
            // The year being welcomed: this year in January, otherwise the coming one (Dec 30–31, and previews)
            ornamentText: date => ['Happy New Year', String(date.getMonth() === 0 ? date.getFullYear() : date.getFullYear() + 1)],
            icon: 'sparkle',
            message: {
                text: 'A new year doesn\u2019t need a new you. Just a next step.',
                cta: 'Schedule intake'
            }
        },
        {
            id: 'valentines',
            name: "Valentine's Day",
            priority: 10,
            // Brand colours already are Valentine's; the theme adds hearts and a self-compassion line
            accent: '#FC31A9',
            window: y => around(day(y, 1, 14)), // Feb 11 – 15
            effects: [{ type: 'drift', preset: 'hearts' }],
            ornament: 'heart',
            message: {
                text: 'Start with the relationship you have with yourself.',
                cta: 'Schedule intake'
            }
        },
        {
            id: 'stpatricks',
            scene: { type: 'hills', glow: '#58D68D', far: '#10301c', far2: '#0b2415', near: '#06150c', light: '#FFD769' },
            name: "St. Patrick's Day",
            priority: 10,
            skin: 'full',
            // Emerald carries the charge (deep enough for white button text), the neon burns clover-bright,
            // warm gold is the calm counterpoint and deep sea-teal the third voice
            palette: {
                primary: '#1E8449', primaryLight: '#58D68D', primaryDeep: '#145A32', primaryDark: '#0B3D20',
                button: '#17703C', buttonDeep: '#0B3D20',
                secondary: '#E6D49A', secondaryMid: '#C9B36E', secondarySoft: '#F1E8C8', secondaryDark: '#6B5A22', secondaryInk: '#4A3E17',
                tertiary: '#2F5D62', tertiaryDeep: '#173236',
                neon: '#7CFFA0'
            },
            window: y => around(day(y, 2, 17)), // Mar 14 – 18
            effects: [{ type: 'drift', preset: 'shamrocks' }],
            ornament: 'shamrock',
            message: {
                text: 'Luck is nice. Tools last longer.',
                cta: 'Schedule intake'
            }
        },
        {
            id: 'mhmonth',
            name: 'Mental Health Awareness Month',
            priority: 5,
            // Light touch for a whole month: the green awareness ribbon, no ambient motion
            accent: '#7ED957',
            window: y => [day(y, 4, 1), day(y, 4, 31)], // May
            ornament: 'ribbon',
            message: {
                text: 'May is Mental Health Awareness Month. Reaching out is a strong first step.',
                cta: 'Schedule intake'
            }
        },
        {
            id: 'mothersday',
            name: "Mother's Day",
            priority: 20,
            // Message only: this day is hard for many people, so nothing celebratory
            window: y => around(nthWeekday(y, 4, 0, 2), 1, 0), // Sat + Sun, 2nd Sunday of May
            ornament: 'flower',
            signColor: '#FFB3D1',
            message: {
                text: 'Mother\u2019s Day can hold joy, grief, or both. All of it is welcome here.',
                cta: 'Schedule intake'
            }
        },
        {
            id: 'fathersday',
            name: "Father's Day",
            priority: 20,
            window: y => around(nthWeekday(y, 5, 0, 3), 1, 0), // Sat + Sun, 3rd Sunday of June
            ornament: 'flower',
            signColor: '#FFB3D1',
            message: {
                text: 'Father\u2019s Day can hold joy, grief, or both. All of it is welcome here.',
                cta: 'Schedule intake'
            }
        },
        {
            id: 'july4',
            scene: { type: 'skyline', glow: '#E9506F', far: '#2a1424', far2: '#1b0f1d', near: '#0a0710', light: '#FFE9A8' },
            name: '4th of July',
            priority: 10,
            skin: 'full',
            // The flag's official colours: Old Glory Red #B31942 (buttons and accents), white as the calm
            // counterpoint, Old Glory Blue #0A3161 as the third voice. Lighter tints only where a colour
            // must glow or be read as small text on the dark hero.
            palette: {
                primary: '#B31942', primaryLight: '#E9506F', primaryDeep: '#8C1333', primaryDark: '#5C0C22',
                button: '#B31942', buttonDeep: '#7E1230',
                secondary: '#FFFFFF', secondaryMid: '#9DB0CC', secondarySoft: '#F2F4F8', secondaryDark: '#0A3161', secondaryInk: '#0A3161',
                tertiary: '#0A3161', tertiaryDeep: '#061F3F',
                neon: '#FF3D63'
            },
            window: y => around(day(y, 6, 4)), // Jul 1 – 5
            // Old Glory Blue is too dark to see against the night sky, so the blue bursts use a luminous flag blue
            effects: [{ type: 'fireworks', colors: ['#E9506F', '#FFFFFF', '#5B8CFF'] }],
            ornament: 'star',
            message: {
                text: 'Independence includes the freedom to ask for support.',
                cta: 'Schedule intake'
            }
        },
        {
            id: 'wmhd',
            scene: { type: 'sunrise', glow: '#7ED957', far: '#15290f', far2: '#0f1e0a', near: '#091407', light: '#FFE58A' },
            name: 'World Mental Health Day',
            priority: 10,
            accent: '#7ED957',
            window: y => around(day(y, 9, 10), 2, 1), // Oct 8 – 11
            effects: [{ type: 'drift', preset: 'leaves' }],
            ornament: 'ribbon',
            message: {
                text: 'October 10 is World Mental Health Day. Your mental health matters every day.',
                cta: 'Schedule intake'
            }
        },
        {
            id: 'thanksgiving',
            scene: { type: 'orchard', glow: '#E8871E', far: '#2b1607', far2: '#1c0e05', near: '#0d0703', light: '#FFB347' },
            name: 'Thanksgiving',
            priority: 10,
            accent: '#E8871E',
            window: y => around(nthWeekday(y, 10, 4, 4), 3, 1), // Mon – Fri of Thanksgiving week
            effects: [{ type: 'drift', preset: 'leaves' }],
            ornamentText: () => 'Happy Thanksgiving',
            ornament: 'turkey',
            message: {
                text: 'Gratitude and grief can share the same table. There\u2019s room for both here.',
                cta: 'Schedule intake'
            }
        }
    ];

    const byId = Object.fromEntries(THEMES.map(t => [t.id, t]));

    function windowsFor(theme, year) {
        // Check the occurrence starting this year and last year (for windows that span New Year)
        return [year - 1, year].map(y => theme.window(y));
    }

    function isActive(theme, date) {
        return windowsFor(theme, date.getFullYear())
            .some(([start, end]) => date >= start && date < addDays(end, 1));
    }

    function resolve(date) {
        return THEMES
            .filter(t => isActive(t, date))
            .sort((a, b) => b.priority - a.priority)[0] || null;
    }

    function parseDate(value) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
        return m ? day(+m[1], +m[2] - 1, +m[3]) : null;
    }

    // Exposed for dev/themes.html (the preview gallery)
    const accentOf = theme => (theme.palette && (theme.palette.neon || theme.palette.primary)) || theme.accent || BRAND.primary;
    window.MVThemes = { themes: THEMES, brand: BRAND, resolve, isActive, accentOf, checkContrast, ornaments: ORNAMENTS };
    if (document.currentScript && document.currentScript.hasAttribute('data-no-apply')) return;

    // ---------- Pick the theme ----------
    const params = new URLSearchParams(window.location.search);
    const legacyEffect = { leaves: 'fall', snow: 'winter', none: 'none' }[params.get('effect')];
    const requested = params.get('theme') || legacyEffect;
    const today = parseDate(params.get('date')) || day(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
    const theme = requested === 'none' ? null : (byId[requested] || resolve(today));
    if (!theme) return;

    // ---------- Skin: runs immediately, before first paint ----------
    const root = document.documentElement;
    const accent = accentOf(theme);
    root.setAttribute('data-theme', theme.id);
    root.style.setProperty('--theme-accent', accent);
    root.style.setProperty('--sign-color', theme.signColor || accent);
    if (theme.palette) {
        root.setAttribute('data-skin', theme.skin || 'accent');
        Object.entries(theme.palette).forEach(([role, hex]) => {
            (PALETTE_TOKENS[role] || []).forEach(token => root.style.setProperty(token, hexToTriplet(hex)));
        });
        if (theme.palette.neon) root.style.setProperty('--neon-glow', theme.palette.neon);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', decorate);
    } else {
        decorate();
    }

    // ---------- Decorations: need the DOM ----------
    function decorate() {
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const mobile = window.innerWidth < 768;
        const rand = (min, max) => min + Math.random() * (max - min);
        const pick = list => list[Math.floor(Math.random() * list.length)];
        const hero = document.getElementById('home');

        // Corner cobweb anchored at the top-left (0,0): radial threads plus sagging rings
        function cobwebSVG() {
            const R = 200, spokes = 7, rings = [34, 62, 92, 124, 158, 192];
            const pt = (r, a) => [r * Math.cos(a), r * Math.sin(a)].map(n => n.toFixed(1));
            const angle = i => (Math.PI / 2) * (i / (spokes - 1));
            let d = '';
            for (let i = 0; i < spokes; i++) d += 'M0,0 L' + pt(R, angle(i)).join(',') + ' ';
            rings.forEach((r, k) => {
                const jitter = 1 + (k % 2 ? 0.03 : -0.02);
                d += 'M' + pt(r * jitter, angle(0)).join(',') + ' ';
                for (let i = 1; i < spokes; i++) {
                    const sag = pt(r * 0.86, (angle(i - 1) + angle(i)) / 2);
                    d += 'Q' + sag.join(',') + ' ' + pt(r * jitter, angle(i)).join(',') + ' ';
                }
            });
            return '<svg viewBox="0 0 ' + R + ' ' + R + '"><path d="' + d.trim() + '"/></svg>';
        }

        // ---------- Effects ----------
        const LEAF_SHAPES = [
            // Rounded leaf with center vein
            '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 1.5C6.5 5.5 4 10 4 14.2 4 18.8 7.6 22 12 22s8-3.2 8-7.8C20 10 17.5 5.5 12 1.5z"/><path d="M12 5v17" stroke="rgba(0,0,0,0.18)" stroke-width="1" fill="none"/></svg>',
            // Slender leaf with stem
            '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20.5 3.5C11 3.5 4.5 8.5 4.5 15.5c0 1.6.4 2.9 1 4C14 19.5 20.5 13 20.5 3.5z"/><path d="M3 21c4-5 9-10 15-15" stroke="rgba(0,0,0,0.18)" stroke-width="1" fill="none"/></svg>'
        ];
        const HEART_PATH = 'M12 20.3l-1.3-1.2C6 14.9 3 12.2 3 8.9 3 6.2 5.1 4.1 7.8 4.1c1.5 0 3 .7 4.2 1.9 1.2-1.2 2.7-1.9 4.2-1.9 2.7 0 4.8 2.1 4.8 4.8 0 3.3-3 6-7.7 10.2z';
        const LOBE = 'M12 11C9.6 9.4 8.2 7.8 8.4 6.2 8.6 4.6 10.6 4 12 5.6 13.4 4 15.4 4.6 15.6 6.2 15.8 7.8 14.4 9.4 12 11z';
        const SHAMROCK_FILL = [0, 120, 240].map(r => '<path transform="rotate(' + r + ' 12 11)" d="' + LOBE + '"/>').join('') +
            '<path d="M11.6 11.2h.8c.3 3.4 1.3 6.4 3.2 9.2l-.7.5c-2-2.9-3-6-3.3-9.7z"/>';
        const LEAF_COLORS = ['#D9531E', '#E8871E', '#C0392B', '#B5651D', '#E3A72F', 'var(--primary-pink)'];

        // Drift presets: each returns the CSS variables (and optional markup) for one falling item
        const DRIFT_PRESETS = {
            leaves: {
                count: [14, 7],
                className: 'fall-leaf',
                item: i => ({
                    vars: {
                        '--fall-dur': rand(12, 22) + 's', '--delay': rand(0, 18) + 's',
                        '--size': rand(16, 30) + 'px', '--sway': rand(20, 60) + 'px', '--sway-dur': rand(2.5, 4.5) + 's',
                        '--rot-start': rand(-60, 0) + 'deg', '--rot-end': rand(30, 120) + 'deg', '--flip': '55deg',
                        '--leaf-color': pick(LEAF_COLORS)
                    },
                    html: LEAF_SHAPES[i % LEAF_SHAPES.length]
                })
            },
            hearts: {
                count: [16, 9],
                className: 'fall-leaf',
                item: () => ({
                    vars: {
                        '--fall-dur': rand(15, 24) + 's', '--delay': rand(0, 18) + 's',
                        '--size': rand(12, 22) + 'px', '--sway': rand(16, 40) + 'px', '--sway-dur': rand(3, 5) + 's',
                        '--rot-start': rand(-20, 0) + 'deg', '--rot-end': rand(5, 25) + 'deg', '--flip': '0deg',
                        '--leaf-color': pick(['rgb(var(--c-primary))', 'rgb(var(--c-primary-light))', '#FFFFFF'])
                    },
                    html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="' + HEART_PATH + '"/></svg>'
                })
            },
            shamrocks: {
                count: [16, 9],
                className: 'fall-leaf',
                item: () => ({
                    vars: {
                        '--fall-dur': rand(14, 22) + 's', '--delay': rand(0, 18) + 's',
                        '--size': rand(20, 32) + 'px', '--sway': rand(18, 46) + 'px', '--sway-dur': rand(2.6, 4.4) + 's',
                        '--rot-start': rand(-60, 0) + 'deg', '--rot-end': rand(30, 110) + 'deg', '--flip': '40deg',
                        // bright clover greens: the deep emerald disappears on the dark hero
                        '--leaf-color': pick(['rgb(var(--c-primary-light))', 'var(--neon-glow, #7CFFA0)', '#B9F5CF'])
                    },
                    html: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor">' + SHAMROCK_FILL + '</g></svg>'
                })
            },
            confetti: {
                count: [26, 14],
                className: 'fall-confetti',
                item: () => ({
                    vars: {
                        '--fall-dur': rand(14, 24) + 's', '--delay': rand(0, 16) + 's',
                        '--size': rand(8, 13) + 'px', '--shape': rand(0.45, 1).toFixed(2),
                        '--sway': rand(14, 40) + 'px', '--sway-dur': rand(2.4, 4) + 's',
                        '--rot-start': rand(-90, 0) + 'deg', '--rot-end': rand(60, 180) + 'deg', '--flip': '70deg',
                        '--leaf-color': pick(['rgb(var(--c-primary))', 'rgb(var(--c-primary-light))', 'rgb(var(--c-secondary))', '#FFFFFF'])
                    }
                })
            },
            snow: {
                count: [50, 25],
                className: 'fall-snow',
                item: () => ({
                    vars: {
                        '--fall-dur': rand(10, 20) + 's', '--delay': rand(0, 15) + 's',
                        '--size': rand(3, 8) + 'px', '--sway': rand(10, 35) + 'px', '--sway-dur': rand(3, 6) + 's',
                        '--rot-start': '0deg', '--rot-end': '0deg', '--flip': '0deg',
                        '--opacity': rand(0.5, 0.95).toFixed(2)
                    }
                })
            }
        };

        const setVars = (el, vars) => Object.entries(vars).forEach(([k, v]) => el.style.setProperty(k, v));

        const EFFECTS = {
            // Items drifting down the whole viewport
            drift({ preset }) {
                const p = DRIFT_PRESETS[preset];
                const layer = document.createElement('div');
                layer.className = 'theme-layer theme-drift';
                for (let i = 0; i < p.count[mobile ? 1 : 0]; i++) {
                    const { vars, html } = p.item(i);
                    const item = document.createElement('div');
                    item.className = 'fall-item ' + p.className;
                    setVars(item, Object.assign({ '--x': rand(0, 100) + 'vw' }, vars));
                    const inner = document.createElement('span');
                    inner.className = 'fall-item-inner';
                    if (html) inner.innerHTML = html;
                    item.appendChild(inner);
                    layer.appendChild(item);
                }
                document.body.appendChild(layer);
            },

            // A few bats crossing the hero slowly, behind the content
            // Soft firework blooms in the hero's upper corners, behind the content. Trauma-aware by design:
            // no flash frame, no sound, slow ease-out blooms that drift down and fade, at most two at once.
            // Paused whenever the hero is off-screen, hidden by the decorations toggle, or the tab is hidden.
            fireworks({ colors } = {}) {
                if (!hero) return;
                const canvas = document.createElement('canvas');
                canvas.className = 'theme-layer theme-fireworks';
                hero.insertBefore(canvas, hero.querySelector('.hero-content'));
                const ctx = canvas.getContext('2d');
                const dpr = Math.min(window.devicePixelRatio || 1, 2);
                const css = getComputedStyle(root);
                const token = name => 'rgb(' + css.getPropertyValue(name).trim().split(/\s+/).join(',') + ')';
                const COLORS = colors || [token('--c-primary'), token('--c-primary-light'), token('--c-secondary'), '#FFFFFF'];
                let W = 0, H = 0, bursts = [], visible = false, running = false, nextAt = 0, last = 0;

                const size = () => {
                    W = canvas.clientWidth; H = canvas.clientHeight;
                    canvas.width = W * dpr; canvas.height = H * dpr;
                    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                    measureZones();
                };

                // Bursts open in the free space either side of the headline words; where the words fill the width
                // (phones, small tablets) they sit behind them at reduced strength so the text stays readable
                let zones = [], strength = 1;
                const measureZones = () => {
                    const heroBox = hero.getBoundingClientRect(), titleEl = hero.querySelector('.hero-words');
                    const tb = titleEl ? titleEl.getBoundingClientRect() : { left: W / 2, right: W / 2 };
                    const left = [60, tb.left - heroBox.left - 90], right = [tb.right - heroBox.left + 90, W - 60];
                    zones = [left, right].filter(([a, b]) => b - a >= 160); // room for a whole bloom
                    strength = zones.length ? 1 : 0.6;
                    if (!zones.length) zones = [[W * 0.15, W * 0.85]];
                };

                const launch = now => {
                    const [zx0, zx1] = pick(zones);
                    const x = rand(zx0, zx1);
                    const y = rand(130, Math.min(H * 0.45, 360)); // the band above the service cards
                    const color = pick(COLORS);
                    const n = mobile ? 40 : 72;
                    const sparks = [];
                    for (let i = 0; i < n; i++) {
                        const a = (Math.PI * 2 * i) / n + rand(-0.06, 0.06);
                        const speed = rand(0.72, 1) * (mobile ? 100 : 130);
                        sparks.push({ vx: Math.cos(a) * speed, vy: Math.sin(a) * speed });
                    }
                    bursts.push({ x, y, startY: Math.min(H, 760), color, sparks, born: now });
                };

                const RISE = 0.9, BLOOM = 2.6; // seconds
                const ease = p => 1 - Math.pow(1 - p, 3);

                const frame = now => {
                    if (!running) return;
                    const t = now / 1000;
                    ctx.clearRect(0, 0, W, H);
                    ctx.globalCompositeOperation = 'lighter';
                    if (t >= nextAt && bursts.length < 2) { launch(t); nextAt = t + rand(2.2, 3.8); }
                    bursts = bursts.filter(b => t - b.born < RISE + BLOOM);
                    bursts.forEach(b => {
                        const age = t - b.born;
                        ctx.fillStyle = b.color;
                        ctx.strokeStyle = b.color;
                        ctx.shadowColor = b.color;
                        ctx.lineCap = 'round';
                        if (age < RISE) {
                            // a faint rising streak
                            const p = ease(age / RISE), y = b.startY + (b.y - b.startY) * p;
                            ctx.globalAlpha = 0.55;
                            ctx.shadowBlur = 6;
                            ctx.lineWidth = 2;
                            ctx.beginPath(); ctx.moveTo(b.x, y); ctx.lineTo(b.x, y + 16); ctx.stroke();
                            return;
                        }
                        const p = (age - RISE) / BLOOM;
                        const at = q => ease(Math.min(Math.max(q, 0) * 1.4, 1));
                        const spread = at(p), tail = at(p - 0.07);
                        const fall = 26 * p * p; // gentle gravity
                        ctx.globalAlpha = Math.max(0, strength * Math.pow(1 - p, 1.3));
                        ctx.shadowBlur = 12;
                        ctx.lineWidth = mobile ? 2 : 2.6;
                        ctx.beginPath();
                        b.sparks.forEach(s => {
                            // each spark is a short streak from where it was a moment ago
                            ctx.moveTo(b.x + s.vx * tail, b.y + s.vy * tail + fall * 0.8);
                            ctx.lineTo(b.x + s.vx * spread, b.y + s.vy * spread + fall);
                        });
                        ctx.stroke();
                        // small bright tips: sparkle without a flash
                        ctx.fillStyle = '#FFFFFF';
                        ctx.globalAlpha *= 0.75;
                        ctx.beginPath();
                        b.sparks.forEach(s => {
                            const tx = b.x + s.vx * spread, ty = b.y + s.vy * spread + fall;
                            ctx.moveTo(tx + 1.4, ty);
                            ctx.arc(tx, ty, 1.4, 0, Math.PI * 2);
                        });
                        ctx.fill();
                    });
                    ctx.globalAlpha = 1;
                    ctx.shadowBlur = 0;
                    last = requestAnimationFrame(frame);
                };

                const update = () => {
                    const shouldRun = visible && !document.hidden && !root.classList.contains('decor-hidden');
                    if (shouldRun && !running) { running = true; size(); last = requestAnimationFrame(frame); }
                    if (!shouldRun && running) { running = false; cancelAnimationFrame(last); ctx.clearRect(0, 0, W, H); bursts = []; }
                };
                new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); }).observe(hero);
                if (document.fonts) document.fonts.ready.then(() => { if (W) measureZones(); });
                document.addEventListener('visibilitychange', update);
                new MutationObserver(update).observe(root, { attributes: true, attributeFilter: ['class'] });
                window.addEventListener('resize', () => { if (running) size(); });
            },

            // A wire-free curtain of tiny warm-white lights falling from just under the header, long at the edges and
            // short in the middle so it frames the headline. Soft out-of-focus glows drift behind it. Every light is a
            // pre-baked glow that only fades in and out (opacity only), so ~150 of them stay cheap. Nothing flashes.
            fairy() {
                if (!hero) return;
                const layer = document.createElement('div');
                layer.className = 'theme-fairy';
                layer.setAttribute('aria-hidden', 'true');
                hero.insertBefore(layer, hero.querySelector('.hero-content'));
                const build = () => {
                    layer.textContent = '';
                    const W = hero.clientWidth;
                    const narrow = W < 640, step = narrow ? 26 : 34, gapY = narrow ? 21 : 24, maxN = narrow ? 8 : 10;
                    const frag = document.createDocumentFragment();
                    const add = (cls, vars) => {
                        const el = document.createElement('i');
                        el.className = cls;
                        setVars(el, vars);
                        frag.appendChild(el);
                    };
                    for (let k = 0; k < (narrow ? 5 : 9); k++) {
                        const size = rand(26, narrow ? 54 : 78), edge = Math.random() < 0.5 ? rand(0, 26) : rand(74, 100);
                        add('fb', {
                            left: (Math.random() < 0.75 ? edge : rand(0, 100)) + '%', top: rand(0, 62) + '%',
                            width: size + 'px', height: size + 'px', '--o': rand(0.12, 0.3).toFixed(2),
                            '--dx': rand(-18, 18).toFixed(0) + 'px', '--dy': rand(-12, 12).toFixed(0) + 'px',
                            'animation-duration': rand(14, 24).toFixed(1) + 's,' + rand(6, 11).toFixed(1) + 's',
                            'animation-delay': (-rand(0, 20)).toFixed(1) + 's,' + (-rand(0, 10)).toFixed(1) + 's'
                        });
                    }
                    for (let c = 0, cols = Math.floor(W / step) + 1; c < cols; c++) {
                        const x = c * step + rand(-3, 3), edge = Math.abs(x / W - 0.5) * 2; // 0 centre .. 1 edge
                        const n = Math.max(1, Math.min(maxN, Math.round(1 + (maxN - 1) * Math.pow(edge, 2.1) + rand(-1, 1.2))));
                        for (let k = 0; k < n; k++) {
                            const dur = rand(2.8, 5.6);
                            add('fl' + (Math.random() < 0.16 ? ' fl-big' : ''), {
                                left: x.toFixed(1) + 'px', top: (6 + k * gapY + rand(-3, 3) + (c % 2 ? gapY / 2 : 0)).toFixed(1) + 'px',
                                '--o': (0.55 + 0.45 * (1 - k / (maxN + 2))).toFixed(2),
                                'animation-duration': dur.toFixed(2) + 's',
                                'animation-delay': (-(x / W) * 6 - rand(0, dur)).toFixed(2) + 's'
                            });
                        }
                    }
                    layer.appendChild(frag);
                };
                build();
                let resizeTimer, lastW = hero.clientWidth;
                window.addEventListener('resize', () => {
                    clearTimeout(resizeTimer);
                    resizeTimer = setTimeout(() => { if (hero.clientWidth !== lastW) { lastW = hero.clientWidth; build(); } }, 200);
                });
                // Pause the glow while the hero is off-screen
                if ('IntersectionObserver' in window) {
                    new IntersectionObserver(([entry]) => layer.classList.toggle('paused', !entry.isIntersecting)).observe(hero);
                }
            },

            bats() {
                if (!hero) return;
                const bat = '<svg viewBox="0 0 24 12" aria-hidden="true"><path d="M12 4.2c.5-1.1 1.2-1.8 1.8-2-.1.8.1 1.5.5 2.1C15.8 2.8 18.8 1.7 24 2.1c-2 1.2-3 3-3 5-1.4-.8-3-.6-4 .6-.6-1-1.8-1.4-3-1-.6.8-1.2 1.6-2 2.4-.8-.8-1.4-1.6-2-2.4-1.2-.4-2.4 0-3 1-1-1.2-2.6-1.4-4-.6 0-2-1-3.8-3-5 5.2-.4 8.2.7 9.7 2.2.4-.6.6-1.3.5-2.1.6.2 1.3.9 1.8 2z"/></svg>';
                const layer = document.createElement('div');
                layer.className = 'theme-layer theme-bats';
                for (let i = 0; i < (mobile ? 3 : 5); i++) {
                    const item = document.createElement('div');
                    item.className = 'bat';
                    const rtl = i % 2 === 1;
                    setVars(item, {
                        '--y': rand(8, 70) + '%', '--size': rand(34, 56) + 'px',
                        '--dur': rand(18, 30) + 's', '--delay': rand(0, 20) + 's',
                        '--dir': rtl ? 'reverse' : 'normal', '--bob': rand(1.8, 3.2) + 's'
                    });
                    item.innerHTML = '<span class="bat-bob"><span class="bat-face' + (rtl ? ' bat-rtl' : '') + '">' + bat + '</span></span>';
                    layer.appendChild(item);
                }
                hero.insertBefore(layer, hero.querySelector('.hero-content'));
            }
        };

        if (!reducedMotion && theme.effects) {
            theme.effects.forEach(effect => EFFECTS[effect.type](effect));
            addDecorToggle();
        } else if (theme.effects) {
            // Reduced motion: the fairy-light curtain stays as a still, non-animated accent
            theme.effects.filter(effect => effect.type === 'fairy').forEach(effect => EFFECTS.fairy(effect));
        }

        // ---------- Hero scene: a silhouette horizon behind the hero content ----------
        // Absolutely positioned and non-interactive, so it never moves the headline. Decorative only.
        if (hero && theme.scene) {
            const art = buildScene(theme.scene, theme.id);
            if (art) {
                const scene = document.createElement('div');
                scene.className = 'theme-scene theme-scene-' + theme.scene.type;
                scene.setAttribute('aria-hidden', 'true');
                [['glow', '--sc-glow'], ['far', '--sc-far'], ['far2', '--sc-far2'], ['near', '--sc-near'], ['light', '--sc-light'], ['moon', '--sc-moon'], ['snow', '--sc-snow']]
                    .forEach(([key, prop]) => { if (theme.scene[key]) scene.style.setProperty(prop, theme.scene[key]); });
                if (!theme.scene.far2) scene.style.setProperty('--sc-far2', theme.scene.far);
                scene.innerHTML = art;
                // before the "how it works" panel: on phones the scene becomes a band between the buttons and that panel
                hero.insertBefore(scene, hero.querySelector('.mv-steps') || hero.querySelector('.hero-content'));
                root.classList.add('has-scene');
                // Gentle depth: far layers drift down a little more than near ones as the page scrolls
                const layers = [...scene.querySelectorAll('[data-px]')];
                if (layers.length && !reducedMotion) {
                    let queued = false;
                    const move = () => {
                        queued = false;
                        const y = root.classList.contains('decor-hidden') ? 0 : Math.min(window.scrollY, 900);
                        layers.forEach(g => { g.style.transform = 'translateY(' + (y * g.dataset.px).toFixed(1) + 'px)'; });
                    };
                    window.addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(move); } }, { passive: true });
                }
            }
        }

        // ---------- Message: one line under the hero lede (above the fold) ----------
        // message.approved === false keeps a draft off the live site until it has been signed off
        if (theme.message && theme.message.approved !== false) {
            const openContact = e => {
                if (typeof window.openContactModal === 'function') {
                    e.preventDefault();
                    window.openContactModal();
                }
            };
            const lede = document.querySelector('.hero-lede');
            if (lede) {
                const note = document.createElement('p');
                note.className = 'theme-message';
                const iconArt = ORNAMENTS[theme.icon || theme.ornament];
                if (iconArt) {
                    const icon = document.createElement('span');
                    icon.className = 'theme-message-icon';
                    icon.setAttribute('aria-hidden', 'true');
                    icon.innerHTML = '<svg viewBox="0 0 24 24">' + iconArt + '</svg>';
                    note.appendChild(icon);
                }
                const text = document.createElement('span');
                text.appendChild(document.createTextNode(theme.message.text + ' '));
                const link = document.createElement('a');
                link.href = '#contact';
                link.className = 'theme-message-cta';
                link.textContent = theme.message.cta;
                link.insertAdjacentHTML('beforeend', ' <i class="fas fa-arrow-right" aria-hidden="true"></i>');
                link.addEventListener('click', openContact);
                text.appendChild(link);
                note.appendChild(text);
                lede.insertAdjacentElement('afterend', note);
            }
        }

        // ---------- Greeting: a short neon line (the old text sign's words) above the message ----------
        if (theme.ornamentText) {
            const greet = document.createElement('p');
            greet.className = 'theme-greeting';
            greet.textContent = [].concat(theme.ornamentText(today)).join(' ');
            const anchor = document.querySelector('.theme-message') || document.querySelector('.hero-lede');
            if (anchor) anchor.insertAdjacentElement(anchor.classList.contains('theme-message') ? 'beforebegin' : 'afterend', greet);
        }

        // ---------- Footer cobwebs ----------
        const footer = document.querySelector('.modern-footer');
        if (footer && theme.cobwebs) {
            ['left', 'right'].forEach(side => {
                const web = document.createElement('div');
                web.className = 'theme-cobweb theme-cobweb-' + side;
                web.setAttribute('aria-hidden', 'true');
                web.innerHTML = cobwebSVG();
                footer.appendChild(web);
            });
        }

        // ---------- Footer snowman ----------
        const footerInner = document.querySelector('.modern-footer .footer-inner');
        if (footerInner && theme.snowman) {
            const scene = document.createElement('div');
            scene.className = 'theme-snowman';
            scene.setAttribute('aria-hidden', 'true');
            scene.innerHTML = '<svg viewBox="0 0 64 96">' +
                '<path class="drift" d="M0 92c8-7 20-9 32-9s24 2 32 9z"/>' +
                '<g class="body">' +
                    '<circle cx="32" cy="70" r="15"/><circle cx="32" cy="43" r="11"/><circle cx="32" cy="22" r="8.5"/>' +
                    '<path d="M22.5 15h19M26 15V6.5h12V15"/>' +
                    '<path d="M21 42l-11-7M12.5 36.5l-3.5-1.5M43 42l11-8M51.5 35.8l3-2.3"/>' +
                    '<path class="dots" d="M29 20.5h.01M35 20.5h.01M32 39h.01M32 45h.01M32 64h.01M32 71h.01"/>' +
                '</g>' +
                '<path class="nose" d="M32 23.5l6.5 1.6-6.5 1.1"/>' +
                '<path class="scarf" d="M23.5 31.5c5.5 2.6 11.5 2.6 17 0M37 33l2.5 8.5"/>' +
                '</svg>';
            footerInner.appendChild(scene);
        }

        // ---------- Favicon (ornament on a dark tile, in the accent colour) ----------
        const faviconArt = ORNAMENTS[theme.icon || theme.ornament];
        if (faviconArt) {
            const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' +
                '<rect width="24" height="24" rx="6" fill="#141414"/>' +
                '<g transform="translate(2.4 2.4) scale(0.8)" fill="none" stroke="' + accent + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
                faviconArt + '</g></svg>';
            const icon = document.createElement('link');
            icon.rel = 'icon';
            icon.type = 'image/svg+xml';
            icon.href = 'data:image/svg+xml,' + encodeURIComponent(svg);
            document.head.appendChild(icon);
        }

        // ---------- Visitor control: hide animated decorations (remembered per device) ----------
        // A labelled pill at the foot of the hero ("Snow on · hide"), remembered per device.
        function addDecorToggle() {
            const KEY = 'mv_decor_hidden';
            const root = document.documentElement;
            const read = () => { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } };
            const write = hidden => { try { localStorage.setItem(KEY, hidden ? '1' : '0'); } catch (e) { /* storage unavailable */ } };

            const first = theme.effects[0] || {};
            const NAMES = { snow: 'Snow', leaves: 'Leaves', confetti: 'Confetti', hearts: 'Hearts', shamrocks: 'Shamrocks' };
            const what = first.type === 'drift' ? (NAMES[first.preset] || 'Effects')
                : ({ fireworks: 'Fireworks', bats: 'Bats', fairy: 'Lights' }[first.type] || 'Effects');

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'theme-toggle';
            const render = hidden => {
                root.classList.toggle('decor-hidden', hidden);
                btn.setAttribute('aria-pressed', String(hidden));
                btn.setAttribute('aria-label', hidden ? 'Show seasonal decorations' : 'Hide seasonal decorations');
                btn.innerHTML = '<i class="fas ' + (hidden ? 'fa-wand-magic-sparkles' : 'fa-eye-slash') + '" aria-hidden="true"></i>' +
                    '<span>' + what + (hidden ? ' off \u00b7 show' : ' on \u00b7 hide') + '</span>';
            };
            btn.addEventListener('click', () => {
                const hidden = !root.classList.contains('decor-hidden');
                write(hidden);
                render(hidden);
            });
            render(read());
            (document.querySelector('.hero-content') || document.body).appendChild(btn);
            root.classList.add('has-decor-toggle');
        }
    }
})();

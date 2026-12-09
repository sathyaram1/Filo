/* =========================================================================
 *  ink.js  –  Il tratto dei pezzi: penna sul Quaderno, gesso sulla Lavagna
 *
 *  I disegni (drawings/) sono solo tracce. Qui ogni traccia diventa un
 *  "nastro" pieno con lo spessore che cambia lungo il tratto, come scrive
 *  una mano svelta: in un punto accelera e il tratto si assottiglia, alla
 *  fine spesso la penna si stacca e si affina, le forme chiuse si chiudono
 *  male (un piccolo buco o un tratto che va oltre). Sopra si aggiungono
 *  strisce più chiare (la sfera che scarica) e gocce scure dove la penna
 *  attacca, si ferma o gira. L'inchiostro è un po' trasparente: dove due
 *  tratti si incrociano diventa più scuro.
 *
 *  Tutto deriva da un seme (l'id del pezzo): ogni pezzo è un po' diverso
 *  dagli altri dello stesso tipo, ma è sempre uguale a sé stesso.
 *
 *  Colori, trasparenze e filtri dipendono dal tema e stanno in main.css;
 *  gli spessori stanno qui, perché servono per costruire i nastri.
 * ======================================================================= */

const NS = 'http://www.w3.org/2000/svg';

// Penne del Quaderno (la scelta sta nelle impostazioni) e gesso della Lavagna.
export const PENS = {
    gel: { name: 'Gel cancellabile', stroke: 3, detail: 2.6 },
    biro: { name: 'Biro', stroke: 2.2, detail: 1.9 },
    pennarello: { name: 'Pennarello', stroke: 3.9, detail: 3.3 },
};
// Sul Quaderno si scrive sempre con la biro (la scelta è stata tolta)
export const DEFAULT_PEN = 'biro';
const CHALK = { stroke: 4, detail: 3.4 };

export function isChalk() {
    return typeof document !== 'undefined' && document.body.classList.contains('dark-theme');
}
export function currentPen() {
    const pen = typeof document !== 'undefined' ? document.body.dataset.pen : null;
    return PENS[pen] ? pen : DEFAULT_PEN;
}
function widths() {
    return isChalk() ? CHALK : PENS[currentPen()];
}

// ── Numeri casuali ripetibili ────────────────────────────────────────────

export function hashString(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
}
export function seededRandom(seed) {
    let a = seed | 0;
    return () => {
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const r1 = v => Math.round(v * 10) / 10;

// ── Filtri: tremolio della mano, grana, polvere di gesso ─────────────────
//
// disp = [frequenza, ottave, ampiezza] del tremolio; grain = grana che toglie
// inchiostro qua e là; soft = bordo morbido; dust = polvere attorno al gesso.
// Ogni filtro ha la versione "-live", che trema (impostazione "tratto vivo").
const FILTERS = {
    'ink-gel': { disp: [0.022, 1, 1.3], grain: [0.6, 1, -0.5, 1.25], soft: 0.35 },
    'ink-biro': { disp: [0.02, 1, 1.1], grain: [0.5, 1, -0.45, 1.2] },
    'ink-pennarello': { disp: [0.03, 1, 1.4], soft: 0.6 },
    'ink-chalk': { disp: [0.07, 2, 2.6], grain: [0.85, 2, -2.4, 1.95], dust: true },
    // le scritte piccole dei menu: lo stesso gesso, meno sbriciolato
    'ink-chalk-text': { disp: [0.06, 2, 1.2], grain: [0.9, 2, -1.3, 1.6] },
    // la matita dei menu: quasi ferma, ma con la grana della carta
    'ink-pencil': { disp: [0.05, 1, 0.4], grain: [1.1, 2, -0.8, 1.3] },
};

function filterMarkup(id, s, live) {
    const [f, o, sc] = s.disp;
    const seeds = live ? '<animate attributeName="seed" values="3;8;14" dur="0.54s" calcMode="discrete" repeatCount="indefinite"/>' : '';
    let m = `<filter id="${id}" x="-25%" y="-25%" width="150%" height="150%" color-interpolation-filters="sRGB">`;
    m += `<feTurbulence type="fractalNoise" baseFrequency="${f}" numOctaves="${o}" seed="3" result="n">${seeds}</feTurbulence>`;
    m += `<feDisplacementMap in="SourceGraphic" in2="n" scale="${live ? sc * 1.2 : sc}" xChannelSelector="R" yChannelSelector="G" result="r"/>`;
    let ink = 'r';
    if (s.grain) {
        const [gf, go, k, b] = s.grain;
        m += `<feTurbulence type="fractalNoise" baseFrequency="${gf}" numOctaves="${go}" seed="9" result="g"/>`;
        m += `<feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${k} ${b}" result="ga"/>`;
        m += '<feComposite in="r" in2="ga" operator="in" result="gr"/>';
        ink = 'gr';
    }
    let under = '';
    if (s.dust) {
        m += '<feGaussianBlur in="r" stdDeviation="1.6" result="bl"/>';
        m += '<feColorMatrix in="bl" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 .3 0" result="dust"/>';
        under = '<feMergeNode in="dust"/>';
    }
    if (s.soft) {
        m += `<feGaussianBlur in="${ink}" stdDeviation="${s.soft}" result="sf"/>`;
        ink = 'sf';
    }
    return `${m}<feMerge>${under}<feMergeNode in="${ink}"/></feMerge></filter>`;
}

/** Mette nel documento i filtri dei tratti (una volta sola). */
export function installInkFilters() {
    if (typeof document === 'undefined' || document.getElementById('ink-filters')) return;
    const svg = document.createElementNS(NS, 'svg');
    svg.id = 'ink-filters';
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.position = 'absolute';
    svg.innerHTML = `<defs>${Object.entries(FILTERS)
        .map(([id, s]) => filterMarkup(id, s, false) + filterMarkup(`${id}-live`, s, true)).join('')}</defs>`;
    document.body.appendChild(svg);
}

// ── Geometria delle tracce ───────────────────────────────────────────────

const measure = (() => {
    let probe = null;
    const cache = new Map();
    return d => {
        if (cache.has(d)) return cache.get(d);
        // le scritte a mano cambiano a ogni apertura: la memoria non cresce all'infinito
        if (cache.size > 6000) cache.clear();
        if (!probe) {
            const svg = document.createElementNS(NS, 'svg');
            svg.setAttribute('width', '0');
            svg.setAttribute('height', '0');
            svg.setAttribute('aria-hidden', 'true');
            svg.style.position = 'absolute';
            probe = document.createElementNS(NS, 'path');
            svg.appendChild(probe);
            document.body.appendChild(svg);
        }
        probe.setAttribute('d', d);
        const len = probe.getTotalLength();
        const n = Math.max(10, Math.round(len / 1.5));
        const pts = [];
        for (let i = 0; i <= n; i++) {
            const q = probe.getPointAtLength(len * i / n);
            pts.push({ x: q.x, y: q.y });
        }
        const res = { pts, step: len / n };
        cache.set(d, res);
        return res;
    };
})();

// Spezza la traccia nei sottotratti (un "M" nel mezzo fa saltare i punti).
// (chi ha già i punti, come le lettere di hand.js, li passa in path._sampled)
function runsOf(d, sampled) {
    const { pts, step } = sampled || measure(d);
    const runs = [[pts[0]]];
    for (let i = 1; i < pts.length; i++) {
        if (Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) > step * 4) runs.push([]);
        runs[runs.length - 1].push(pts[i]);
    }
    return runs.filter(r => r.length >= 3).map(run => ({
        run, step,
        closed: Math.hypot(run[0].x - run.at(-1).x, run[0].y - run.at(-1).y) < step * 2,
    }));
}

function smoothNoise(rand, knots = 7) {
    const k = Array.from({ length: knots }, () => rand() * 2 - 1);
    return x => {
        const f = x * (knots - 1), i = Math.min(knots - 2, Math.floor(f));
        const s = (1 - Math.cos((f - i) * Math.PI)) / 2;
        return k[i] * (1 - s) + k[i + 1] * s;
    };
}

function corners(p, step) {
    const w = Math.max(2, Math.round(4 / step)), out = [];
    let last = -99;
    for (let i = w; i < p.length - w; i++) {
        const a = p[i - w], b = p[i], c = p[i + w];
        let turn = Math.abs(Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x));
        if (turn > Math.PI) turn = 2 * Math.PI - turn;
        if (turn > 0.9 && i - last > w * 2) { out.push(i); last = i; }
    }
    return out;
}

// Come scrive una mano svelta: lo spessore di ogni punto del tratto.
function strokePlan({ run, closed, step }, rand) {
    let p = run;
    if (closed) {
        const shift = Math.floor(rand() * (p.length - 1));
        p = p.slice(shift, p.length - 1).concat(p.slice(0, shift + 1));
        if (rand() < 0.55) p = p.slice(0, p.length - Math.min(6, Math.round(p.length * (0.015 + rand() * 0.025))));
        else p = p.concat(p.slice(1, 1 + Math.round(p.length * (0.02 + rand() * 0.05))));
    }
    const n = p.length, nz = smoothNoise(rand);
    const dips = [];
    if (rand() < 0.7) dips.push({ t: 0.2 + rand() * 0.6, d: 0.35 + rand() * 0.3, s: 0.05 + rand() * 0.06 });
    if (rand() < 0.25) dips.push({ t: 0.15 + rand() * 0.7, d: 0.25 + rand() * 0.25, s: 0.04 + rand() * 0.05 });
    const taperEnd = rand() < 0.6, taperStart = rand() < 0.25;
    const w = p.map((_, i) => {
        const x = i / (n - 1 || 1);
        let m = 1 + nz(x) * 0.15;
        m *= 0.85 + 0.15 * Math.min(1, x / 0.06);
        if (taperEnd) m *= 1 - 0.7 * Math.pow(Math.max(0, (x - 0.84) / 0.16), 1.3);
        if (taperStart) m *= 1 - 0.5 * Math.max(0, (0.1 - x) / 0.1);
        for (const dp of dips) m *= 1 - dp.d * Math.exp(-((x - dp.t) ** 2) / (2 * dp.s * dp.s));
        return Math.max(0.18, m);
    });
    return { p, w, corners: corners(p, step) };
}

// Il contorno del nastro: lato sinistro all'andata, punta tonda, lato destro al ritorno.
function ribbonD(plan, width, upto = 1, from = 0) {
    const { p, w } = plan;
    const i0 = Math.floor(from * (p.length - 1));
    const i1 = Math.max(i0 + 1, Math.round(upto * (p.length - 1)));
    if (upto <= 0 || i1 - i0 < 1) return '';
    const left = [], right = [];
    for (let i = i0; i <= i1; i++) {
        const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)];
        const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const nx = -(b.y - a.y) / l, ny = (b.x - a.x) / l, h = width * w[i] / 2;
        left.push(`${r1(p[i].x + nx * h)} ${r1(p[i].y + ny * h)}`);
        right.push(`${r1(p[i].x - nx * h)} ${r1(p[i].y - ny * h)}`);
    }
    const he = r1(width * w[i1] / 2), hs = r1(width * w[i0] / 2);
    return `M${left.join(' L')} A${he} ${he} 0 0 0 ${right.at(-1)} L${right.reverse().join(' L')} A${hs} ${hs} 0 0 0 ${left[0]} Z`;
}

function buildRibbon(rib, k = 1) {
    return rib._plans.map(pl => ribbonD(pl, rib._w, k)).join(' ');
}

const svgEl = cls => {
    const e = document.createElementNS(NS, cls === 'blob' || cls === 'rib-j' ? 'circle' : 'path');
    e.setAttribute('class', cls === 'rib-j' ? 'rib' : cls);
    return e;
};

/**
 * Inchiostra un disegno: per ogni traccia (.ln / .dt) costruisce il nastro,
 * le strisce chiare, le gocce e i giunti negli angoli. Si può richiamare
 * quando cambia la penna o il tema: rifà tutto con lo stesso seme.
 * Le scritte piccole (hand.js) possono fare a meno di strisce e gocce.
 */
export function inkify(root, seed = root?.dataset?.seed || 'x', { streaks = true, blobs = true, joints = true } = {}) {
    if (!root) return;
    root.querySelectorAll('.rib, .rib-s, .blob').forEach(x => x.remove());
    const { stroke, detail } = widths();
    const rand = seededRandom(hashString(String(seed)));
    root.querySelectorAll('.ln, .dt').forEach(path => {
        // data-w: una traccia più o meno premuta (i riquadri dei menu)
        const width = (path.classList.contains('dt') ? detail : stroke) * (Number(path.dataset.w) || 1);
        const plans = runsOf(path.getAttribute('d'), path._sampled).map(r => strokePlan(r, rand));
        const rib = svgEl('rib');
        rib._plans = plans;
        rib._w = width;
        rib.setAttribute('d', buildRibbon(rib));
        path.after(rib);
        let anchor = rib;
        const add = e => { anchor.after(e); anchor = e; };
        for (const pl of plans) {
            const nStreaks = streaks ? 1 + Math.floor(rand() * 3) : 0;
            for (let s = 0; s < nStreaks; s++) {
                const a = rand() * 0.8, b = Math.min(1, a + 0.08 + rand() * 0.22);
                const st = svgEl('rib-s');
                st.setAttribute('d', ribbonD({ p: pl.p, w: pl.w.map(v => v * 0.42) }, width, b, a));
                add(st);
            }
            const drop = (i, big) => {
                if (!blobs) return;
                const c = svgEl('blob');
                c.setAttribute('cx', r1(pl.p[i].x + (rand() - 0.5) * 0.6));
                c.setAttribute('cy', r1(pl.p[i].y + (rand() - 0.5) * 0.6));
                c.setAttribute('r', r1(width * pl.w[i] / 2 * (big ? 0.95 + rand() * 0.3 : 0.7 + rand() * 0.2)));
                add(c);
            };
            if (rand() < 0.7) drop(0, true);
            if (rand() < 0.35) drop(pl.p.length - 1, false);
            for (const i of joints ? pl.corners : []) {
                const j = svgEl('rib-j');
                j.setAttribute('cx', r1(pl.p[i].x));
                j.setAttribute('cy', r1(pl.p[i].y));
                j.setAttribute('r', r1(width * pl.w[i] / 2));
                add(j);
                if (rand() < 0.5) drop(i, true);
            }
        }
    });
}

/**
 * Rifà l'inchiostro di tutti i disegni dentro root (cambio di penna o di tema).
 * Le parole scritte a mano no: js/hand.js le riscrive da sé con il tratto
 * nuovo (e con il loro seme), rifarle qui sarebbe lavoro buttato.
 */
export function reinkAll(root = document) {
    root.querySelectorAll('.drawn:not(.hand-word)').forEach(el => inkify(el));
}

/**
 * Il disegno viene tracciato davanti agli occhi: ogni nastro cresce come se lo
 * tracciasse la penna, poi compaiono gocce, strisce e pupille.
 */
export function drawIn(root, { duration = 700, delay = 0 } = {}) {
    if (!root) return Promise.resolve();
    const ribs = [...root.querySelectorAll('path.rib')].filter(x => x._plans && !x.closest('.xeyes, .cracks'));
    const extras = [...root.querySelectorAll('.dot, .glow, .rib-s, .blob, circle.rib')];
    extras.forEach(x => { x.style.visibility = 'hidden'; });
    ribs.forEach(r => r.setAttribute('d', ''));
    const per = duration * 0.45, gap = duration * 0.5 / Math.max(1, ribs.length);
    // chi rifà il disegno mentre si sta tracciando (js/menu-ink.js, quando
    // cambia misura) sa così quando doveva comparire
    root._drawIn = { from: performance.now() + delay, duration };
    return new Promise(resolve => {
        const t0 = performance.now() + delay;
        const tick = () => {
            const el = performance.now() - t0;
            let all = true;
            ribs.forEach((r, i) => {
                const k = Math.min(1, Math.max(0, (el - i * gap) / per));
                if (k < 1) all = false;
                r.setAttribute('d', buildRibbon(r, 1 - (1 - k) ** 2));
            });
            if (all || !root.isConnected) {
                ribs.forEach(r => r.setAttribute('d', buildRibbon(r)));
                extras.forEach(x => { x.style.visibility = ''; });
                resolve();
            } else {
                setTimeout(tick, 16);
            }
        };
        setTimeout(tick, Math.max(0, delay));
    });
}

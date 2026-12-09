/* =========================================================================
 *  menu-ink.js  –  I segni a penna dei menu
 *
 *  Sottolineature, freccette ed evidenziatore sono tracciati sulla pagina con
 *  la stessa penna dei pezzi (o lo stesso gesso), con le stesse imperfezioni
 *  (js/ink.js). Ogni elemento con data-ink riceve un disegno su misura,
 *  rifatto quando cambia grandezza:
 *
 *    under   una sottolineatura          under2  sottolineatura doppia
 *    entry   una voce del menu (nessun segno fisso)
 *    link    una sottolineatura
 *    choice  una scelta: cerchiata quando è quella attiva (aria-checked)
 *    check   una casella a matita, con la spunta a penna se è accesa
 *    range   la riga su cui scorre il volume
 *    data-ink-pencil: il segno è a matita
 *
 *  Voci, collegamenti e scelte, al passaggio, vengono cerchiati a matita:
 *  il giro si traccia davanti agli occhi.
 *
 *  Il seme cambia a ogni apertura del menu (newInkSeed): gli stessi segni,
 *  ogni volta tracciati un po' diversi, come i pezzi.
 * ======================================================================= */

import { inkify, installInkFilters, hashString, seededRandom, drawIn } from './ink.js';

const NS = 'http://www.w3.org/2000/svg';
const PX = 0.7; // pixel per unità: la stessa scala dei pezzi in una casella di 2×2 quadretti

let nonce = 'a';

function el(name, attrs = {}) {
    const e = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
}

const f = n => n.toFixed(1);

function roughLine(x0, x1, y, r) {
    const j = a => (r() - 0.5) * 2 * a;
    const len = x1 - x0;
    return `M${f(x0 + j(3))} ${f(y + j(1.5))} Q${f(x0 + len * (0.45 + j(0.1)))} ${f(y + j(Math.min(4, len * 0.02)))} ${f(x1 + j(3))} ${f(y + j(2))}`;
}

// Una casella a mano: quattro lati in un colpo, che non si chiude esattamente.
function box(x, y, s, r) {
    const j = a => (r() - 0.5) * 2 * a;
    return `M${f(x + j(1))} ${f(y + j(1))} L${f(x + s + j(1.2))} ${f(y + j(1.2))}`
        + ` L${f(x + s + j(1.2))} ${f(y + s + j(1.2))} L${f(x + j(1.2))} ${f(y + s + j(1.2))}`
        + ` L${f(x + j(1))} ${f(y - 1.5 + j(1))}`;
}

// La spunta: corta in giù, lunga in su, e scappa fuori dalla casella.
function tick(x, y, s, r) {
    const j = a => (r() - 0.5) * 2 * a;
    return `M${f(x + s * 0.12 + j(1))} ${f(y + s * 0.5 + j(1))} L${f(x + s * 0.42 + j(1))} ${f(y + s * 0.88 + j(1))}`
        + ` Q${f(x + s * 0.7)} ${f(y + s * 0.2)} ${f(x + s * 1.3 + j(2))} ${f(y - s * 0.35 + j(2))}`;
}

// Un giro a matita attorno alla scritta: parte in alto a sinistra, fa un
// giro e un pezzetto (non si chiude mai esattamente dove era partito).
function loop(x0, x1, top, bottom, r) {
    const cx = (x0 + x1) / 2, cy = (top + bottom) / 2;
    const rx = (x1 - x0) / 2, ry = (bottom - top) / 2;
    const start = Math.PI * (1.1 + r() * 0.15), turn = Math.PI * 2 * (1.06 + r() * 0.08);
    const n = 48, pts = [];
    const wob = r() * 6.28;
    for (let i = 0; i <= n; i++) {
        const t = start - turn * i / n;
        const c = Math.cos(t), s = Math.sin(t);
        // quasi un rettangolo con gli angoli tondi, che si allarga un po' alla fine
        const k = 1 + 0.07 * (i / n) + 0.03 * Math.sin(t * 3 + wob);
        const sx = Math.sign(c) * Math.abs(c) ** 0.7, sy = Math.sign(s) * Math.abs(s) ** 0.7;
        pts.push(`${f(cx + sx * rx * k)} ${f(cy + sy * ry * k)}`);
    }
    return `M${pts.join(' L')}`;
}

function trace(parent, d, { w = 1, cls = '' } = {}) {
    if (parent.dataset?.pencil) cls = `${cls} pencil`.trim();
    const g = el('g', cls ? { class: cls } : {});
    const path = el('path', { class: 'ln', d });
    if (w !== 1) path.dataset.w = w;
    g.appendChild(path);
    parent.appendChild(g);
}

// Dove sta la scritta dentro l'elemento: la riga principale.
function textBox(target) {
    const label = target.querySelector('.menu-btn__label');
    if (!label) return { x: 0, y: 0, w: target.offsetWidth, h: target.offsetHeight };
    return { x: label.offsetLeft, y: label.offsetTop, w: label.offsetWidth, h: label.offsetHeight };
}

function draw(target, force = false) {
    const kind = target.dataset.ink;
    const w = target.offsetWidth, h = target.offsetHeight;
    if (!w || !h) return;
    const size = `${w}x${h}`;
    const seed = `menu:${target.id || target.textContent.trim().slice(0, 40)}:${nonce}`;
    let svg = target.querySelector(':scope > svg.ink-frame');
    if (!force && svg && svg.dataset.size === size && svg.dataset.kind === kind && svg.dataset.seed === seed) return;

    const r = seededRandom(hashString(`${seed}:${kind}`));
    const W = w / PX, H = h / PX;
    if (!svg) {
        svg = el('svg', { class: 'ink-frame drawn', 'aria-hidden': 'true', focusable: 'false' });
        target.prepend(svg);
    }
    // il segno si stava ancora tracciando (la pagina si sta scrivendo)?
    // (con force è un seme nuovo: chi lo chiede lo traccia da sé)
    const pending = !force && svg._drawIn && performance.now() < svg._drawIn.from + svg._drawIn.duration ? svg._drawIn : null;
    svg.dataset.size = size;
    svg.dataset.kind = kind;
    svg.dataset.seed = seed;
    svg.setAttribute('viewBox', `0 0 ${f(W)} ${f(H)}`);
    svg.replaceChildren();

    const t = textBox(target);
    const tx = t.x / PX, ty = t.y / PX, tw = t.w / PX;
    const ink = el('g', { class: 'ink-g' });
    if (target.hasAttribute('data-ink-pencil')) ink.dataset.pencil = '1';
    svg.appendChild(ink);
    if (kind === 'entry' || kind === 'link' || kind === 'choice') {
        const pad = kind === 'choice' ? 5 : 8;
        const [x0, x1] = kind === 'link' ? [tx, tx + tw] : [0, W];
        trace(ink, loop(x0 - pad, x1 + pad, -4, H + 4, r), { w: kind === 'choice' ? 0.7 : 0.55, cls: 'loop pencil' });
    }
    if (kind === 'check') {
        const side = Math.min(H * 0.62, 26), y = (H - side) / 2 + H * 0.04;
        trace(ink, box(3, y, side, r), { w: 0.6, cls: 'pencil' });
        trace(ink, tick(3, y, side, r), { w: 0.9, cls: 'tick' });
    } else if (kind === 'range') {
        trace(ink, roughLine(W * 0.02, W * 0.98, H / 2, r), { w: 0.6, cls: 'pencil' });
        trace(ink, `M${f(W * 0.02)} ${f(H / 2 - 5)} L${f(W * 0.02 + 0.5)} ${f(H / 2 + 5)} M${f(W * 0.98)} ${f(H / 2 - 5)} L${f(W * 0.98 - 0.5)} ${f(H / 2 + 5)}`, { w: 0.5, cls: 'pencil' });
    } else if (kind === 'link') {
        trace(ink, roughLine(W * 0.04, W * 0.96, H + 1, r), { w: 0.6, cls: 'pencil' });
    } else if (kind === 'under' || kind === 'under2') {
        trace(ink, roughLine(W * 0.02, W * 0.98, H + 3, r), { w: 1.1 });
        if (kind === 'under2') trace(ink, roughLine(W * 0.08, W * 0.9, H + 9, r), { w: 0.8, cls: 'pass2' });
    }
    inkify(svg, seed);
    // Rifatto a metà scrittura (arrivano i caratteri e le misure cambiano):
    // il segno nuovo si traccia quando toccava a quello vecchio, non compare
    // già finito prima della sua parola.
    if (pending) drawIn(svg, { duration: pending.duration, delay: Math.max(0, pending.from - performance.now()) });
}

let observer = null;
let mutations = null;

/** Disegna (o ridisegna) tutti gli elementi con data-ink dentro root. */
export function inkMenus(root = document, { force = false } = {}) {
    installInkFilters();
    observer ??= new ResizeObserver(entries => entries.forEach(e => draw(e.target)));
    // chi cambia il testo di un pulsante (textContent) cancella anche il disegno
    mutations ??= new MutationObserver(list => list.forEach(m => draw(m.target)));
    root.querySelectorAll('[data-ink]').forEach(target => {
        if (!target._inkObserved) {
            observer.observe(target);
            mutations.observe(target, { childList: true });
            target._inkObserved = true;
            // il giro a matita si traccia ogni volta che ci si passa sopra
            const circle = () => {
                const g = target.querySelector(':scope > svg.ink-frame .loop');
                if (g && !target.disabled) drawIn(g, { duration: 420 });
            };
            target.addEventListener('pointerenter', circle);
            target.addEventListener('focus', circle);
        }
        draw(target, force);
    });
}

/** Un seme nuovo: i segni vengono ritracciati un po' diversi. */
export function newInkSeed(root = document) {
    nonce = Math.random().toString(36).slice(2, 7);
    inkMenus(root, { force: true });
}

function start() {
    inkMenus();
    // i caratteri scritti a mano arrivano dopo: le misure cambiano
    document.fonts?.ready.then(() => inkMenus());
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();

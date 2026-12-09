/* =========================================================================
 *  hand.js  –  La scrittura a mano dei menu
 *
 *  Un carattere fatto di sole tracce, come i disegni dei pezzi: ogni lettera
 *  è uno o più colpi di penna (la linea centrale), e js/ink.js li trasforma
 *  in inchiostro con lo stesso tratto, le stesse gocce e lo stesso tremolio.
 *
 *  Ogni lettera scritta è un po' diversa dalle altre uguali: più alta o più
 *  bassa, più o meno inclinata, un po' sopra o sotto la riga, con le curve
 *  spostate di poco. Il seme cambia a ogni apertura del menu (newHandSeed).
 *
 *  Si scrive a mano ogni elemento con data-hand ("pen" o "pencil"): il testo
 *  vero resta per chi usa un lettore di schermo (.hand-sr), il disegno va a
 *  parole, così le righe vanno a capo da sole. Le parole con caratteri che
 *  il carattere non conosce restano nel carattere normale.
 * ======================================================================= */

import { inkify, hashString, seededRandom, installInkFilters, isChalk, currentPen } from './ink.js';
import { writeIn } from './write-in.js';
import { fxEnabled } from './board-fx.js';

const NS = 'http://www.w3.org/2000/svg';

// Unità: 100 = un em. Riga di base a 0, in alto è negativo.
// x-height 44, maiuscole e aste 64–68, discendenti 22.
const TOP = -84, BOTTOM = 30;

// [avanzamento, tracce]
const GLYPHS = {
    a: [34, ['M28 -36 C24 -45 6 -46 3 -26 C1 -6 20 -1 28 -14', 'M29 -44 C29 -30 28 -14 30 -4 C31 0 33 0 35 -2']],
    b: [32, ['M5 -68 C5 -44 4 -20 5 0', 'M5 -24 C9 -40 29 -46 29 -22 C29 -2 12 2 5 -6']],
    c: [31, ['M26 -37 C20 -46 3 -44 3 -22 C3 -2 20 0 27 -9']],
    d: [34, ['M28 -30 C22 -46 3 -44 3 -22 C3 -2 22 0 28 -14', 'M29 -68 C29 -44 28 -20 30 -3 C31 0 33 0 35 -2']],
    e: [30, ['M4 -22 L27 -24 C28 -38 19 -45 12 -44 C3 -43 2 -30 3 -20 C5 -4 20 1 28 -8']],
    f: [22, ['M20 -64 C15 -70 7 -68 7 -56 L7 0', 'M0 -42 L18 -43']],
    g: [32, ['M27 -34 C22 -46 3 -44 3 -24 C3 -8 22 -8 27 -20', 'M28 -44 C28 -24 28 -4 27 8 C25 24 6 24 3 12']],
    h: [32, ['M5 -68 L5 0', 'M5 -26 C10 -42 27 -48 27 -28 L27 0']],
    i: [12, ['M6 -42 C6 -30 5 -12 6 0', 'M6 -58 L6.6 -55']],
    j: [16, ['M10 -42 C10 -20 10 0 9 10 C8 22 0 22 -2 14', 'M10 -58 L10.6 -55']],
    k: [30, ['M5 -68 L5 0', 'M26 -44 C18 -34 12 -28 5 -20', 'M11 -26 C16 -16 21 -6 28 0']],
    l: [12, ['M6 -68 C6 -44 5 -16 6 -4 C6 0 9 1 11 -1']],
    m: [46, ['M5 -44 L5 0', 'M5 -30 C8 -44 23 -48 23 -30 L23 0', 'M23 -30 C26 -44 41 -48 41 -30 L41 0']],
    n: [32, ['M5 -44 L5 0', 'M5 -28 C9 -44 27 -48 27 -28 L27 0']],
    o: [32, ['M18 -44 C6 -45 2 -32 3 -20 C4 -6 12 1 19 0 C28 -1 30 -12 29 -24 C28 -38 22 -44 14 -43']],
    p: [32, ['M5 -44 L5 22', 'M5 -30 C10 -44 29 -48 29 -24 C29 -4 12 2 5 -10']],
    q: [32, ['M27 -32 C22 -46 3 -44 3 -24 C3 -4 22 -2 27 -14', 'M28 -44 L28 22']],
    r: [24, ['M5 -44 L5 0', 'M5 -28 C9 -40 16 -45 23 -42']],
    s: [26, ['M23 -38 C19 -45 6 -46 5 -36 C4 -26 22 -26 23 -12 C24 0 8 2 2 -6']],
    t: [22, ['M9 -62 C9 -40 8 -16 9 -6 C10 0 16 0 20 -3', 'M1 -42 L20 -43']],
    u: [32, ['M5 -44 C4 -26 4 -4 15 -1 C23 1 27 -8 27 -20', 'M27 -44 C27 -28 27 -10 29 -2 C30 0 32 0 33 -1']],
    v: [30, ['M2 -44 C7 -30 11 -14 15 0 C19 -14 23 -30 28 -44']],
    w: [44, ['M2 -44 C5 -30 8 -14 11 0 C14 -12 18 -26 22 -34 C26 -26 30 -12 33 0 C36 -14 39 -30 42 -44']],
    x: [28, ['M3 -44 C10 -30 17 -14 25 0', 'M25 -44 C17 -30 10 -14 3 0']],
    y: [30, ['M3 -44 C6 -30 10 -16 16 -4', 'M27 -44 C22 -24 16 -4 12 8 C8 20 2 22 -1 16']],
    z: [28, ['M3 -43 L25 -44 L3 0 L26 -1']],

    A: [40, ['M2 0 C8 -22 14 -44 20 -64 C26 -44 32 -22 38 0', 'M9 -22 L31 -23']],
    B: [36, ['M5 -64 L5 0', 'M5 -64 C22 -66 30 -60 30 -50 C30 -38 18 -34 6 -34 C24 -35 33 -28 33 -17 C33 -4 20 0 5 0']],
    C: [40, ['M36 -54 C30 -66 4 -68 3 -34 C2 -4 26 4 37 -10']],
    D: [40, ['M5 -64 L5 0', 'M5 -64 C28 -66 37 -50 37 -32 C37 -12 26 0 5 0']],
    E: [32, ['M28 -64 L5 -64 L5 0 L29 0', 'M5 -33 L24 -34']],
    F: [30, ['M28 -64 L5 -64 L5 0', 'M5 -34 L23 -35']],
    G: [42, ['M36 -54 C30 -66 4 -68 3 -34 C2 -4 26 4 36 -10 L37 -28 L23 -28']],
    H: [38, ['M5 -64 L5 0', 'M33 -64 L33 0', 'M5 -33 L33 -34']],
    I: [14, ['M7 -64 L7 0']],
    J: [28, ['M24 -64 C24 -40 24 -20 22 -10 C19 2 6 2 2 -10']],
    K: [34, ['M5 -64 L5 0', 'M30 -64 C20 -48 12 -38 5 -28', 'M12 -36 C18 -22 24 -10 32 0']],
    L: [30, ['M5 -64 L5 0 L28 0']],
    M: [48, ['M4 0 L6 -64 L24 -26 L42 -64 L44 0']],
    N: [40, ['M5 0 L5 -64 L35 0 L35 -64']],
    O: [44, ['M24 -64 C8 -65 2 -46 3 -30 C4 -10 14 1 23 0 C36 -1 41 -16 41 -34 C40 -54 32 -64 18 -62']],
    P: [34, ['M5 0 L5 -64 C24 -66 31 -58 31 -48 C31 -36 20 -30 5 -31']],
    Q: [44, ['M24 -64 C8 -65 2 -46 3 -30 C4 -10 14 1 23 0 C36 -1 41 -16 41 -34 C40 -54 32 -64 18 -62', 'M26 -14 L40 4']],
    R: [36, ['M5 0 L5 -64 C24 -66 31 -58 31 -48 C31 -36 20 -32 6 -32', 'M14 -32 C20 -22 26 -10 33 0']],
    S: [32, ['M29 -56 C24 -66 5 -67 4 -50 C3 -36 28 -36 29 -18 C30 -2 10 2 2 -8']],
    T: [36, ['M2 -64 L34 -65', 'M18 -64 L18 0']],
    U: [38, ['M5 -64 C4 -40 3 -6 18 -1 C32 2 33 -20 33 -40 L33 -64']],
    V: [38, ['M2 -64 C8 -44 13 -22 19 0 C25 -22 30 -44 36 -64']],
    W: [54, ['M2 -64 L13 0 L27 -44 L41 0 L52 -64']],
    X: [36, ['M3 -64 L33 0', 'M33 -64 L3 0']],
    Y: [36, ['M2 -64 L18 -32 L34 -64', 'M18 -32 L18 0']],
    Z: [36, ['M3 -63 L32 -64 L3 0 L33 -1']],

    0: [32, ['M17 -62 C6 -62 3 -44 3 -30 C3 -12 8 0 16 0 C26 0 29 -16 29 -32 C29 -50 24 -62 14 -60']],
    1: [22, ['M5 -50 L14 -62 L14 0']],
    2: [30, ['M4 -50 C6 -62 26 -66 26 -48 C26 -32 10 -18 3 0 L28 0']],
    3: [30, ['M4 -56 C10 -66 27 -64 26 -50 C25 -38 16 -36 11 -35 C24 -35 29 -26 28 -16 C27 -2 10 2 2 -8']],
    4: [32, ['M22 -62 L2 -18 L30 -19', 'M22 -62 L22 0']],
    5: [30, ['M27 -62 L7 -62 L5 -36 C12 -42 28 -40 28 -20 C28 -2 10 2 3 -8']],
    6: [30, ['M24 -60 C12 -64 3 -48 3 -26 C3 -6 12 0 17 0 C26 0 28 -10 28 -18 C28 -32 12 -36 4 -22']],
    7: [28, ['M3 -62 L27 -62 C20 -44 14 -24 11 0']],
    8: [30, ['M15 -34 C4 -36 4 -62 15 -62 C26 -62 26 -36 15 -34 C3 -32 2 0 15 0 C28 0 28 -32 15 -34']],
    9: [30, ['M26 -44 C22 -30 4 -32 4 -46 C4 -60 26 -66 26 -46 C26 -30 24 -10 18 0']],

    '.': [10, ['M5 -1.5 L5.6 0']],
    ',': [10, ['M6 -2 C6 2 5 6 2 9']],
    ':': [10, ['M5 -31 L5.6 -29.5', 'M5 -1.5 L5.6 0']],
    ';': [10, ['M5 -31 L5.6 -29.5', 'M6 -2 C6 2 5 6 2 9']],
    '·': [12, ['M6 -23 L6.6 -21.5']],
    '!': [12, ['M6 -64 C6 -48 6 -30 6 -16', 'M6 -2 L6.6 -0.5']],
    '?': [26, ['M4 -52 C6 -66 24 -66 23 -50 C22 -38 12 -36 12 -20', 'M12 -2 L12.6 -0.5']],
    "'": [9, ['M5 -66 L3 -54']],
    '’': [9, ['M5 -66 L3 -54']],
    '"': [14, ['M4 -66 L3 -56', 'M11 -66 L10 -56']],
    '-': [20, ['M3 -22 L17 -23']],
    '–': [28, ['M3 -22 L25 -23']],
    '—': [36, ['M3 -22 L33 -23']],
    '(': [16, ['M13 -68 C2 -52 2 4 13 18']],
    ')': [16, ['M3 -68 C14 -52 14 4 3 18']],
    '/': [24, ['M22 -66 L2 10']],
    '+': [28, ['M14 -38 L14 -8', 'M3 -23 L25 -23']],
    '%': [36, ['M28 -64 L6 0', 'M9 -62 C3 -62 3 -46 9 -46 C15 -46 15 -62 9 -62', 'M27 -18 C21 -18 21 -2 27 -2 C33 -2 33 -18 27 -18']],
    '@': [46, ['M31 -30 C28 -40 16 -38 16 -26 C16 -16 28 -16 31 -26 L32 -18 C34 -12 42 -14 42 -28 C42 -46 30 -54 22 -54 C10 -54 3 -42 3 -28 C3 -10 16 0 26 0 C32 0 36 -2 39 -4']],
    '#': [34, ['M12 -54 L8 0', 'M25 -54 L21 0', 'M3 -38 L31 -38', 'M2 -16 L30 -16']],
    '&': [36, ['M33 0 C20 -14 6 -30 8 -48 C9 -62 24 -62 24 -52 C24 -42 4 -36 4 -18 C4 -2 22 2 32 -18']],
    '<': [24, ['M21 -40 L4 -22 L21 -4']],
    '>': [24, ['M3 -40 L20 -22 L3 -4']],
    '=': [26, ['M3 -30 L23 -31', 'M3 -15 L23 -16']],
    '_': [30, ['M1 4 L29 3']],
    '*': [26, ['M13 -70 L13 -38', 'M1 -62 L25 -46', 'M25 -62 L1 -46']],
    '→': [36, ['M2 -22 C12 -23 22 -22 32 -22', 'M24 -30 L33 -22 L24 -14']],
    '←': [36, ['M34 -22 C24 -23 14 -22 4 -22', 'M12 -30 L3 -22 L12 -14']],
};

// Lettere accentate: la lettera di base più l'accento (grave o acuto)
const ACCENTS = { 'à': 'a`', 'è': 'e`', 'é': "e'", 'ì': 'i`', 'í': "i'", 'ò': 'o`', 'ó': "o'", 'ù': 'u`', 'ú': "u'",
    'À': 'A`', 'È': 'E`', 'É': "E'", 'Ì': 'I`', 'Ò': 'O`', 'Ù': 'U`' };

function glyph(ch) {
    if (GLYPHS[ch]) return GLYPHS[ch];
    const acc = ACCENTS[ch];
    if (!acc) return null;
    const [adv, strokes] = GLYPHS[acc[0]];
    const upper = acc[0] === acc[0].toUpperCase();
    const cx = adv / 2, y = upper ? -72 : -52;
    // la i perde il puntino
    const base = acc[0] === 'i' ? strokes.slice(0, 1) : strokes;
    const mark = acc[1] === '`'
        ? `M${cx - 4} ${y - 9} L${cx + 3} ${y}`
        : `M${cx + 4} ${y - 9} L${cx - 3} ${y}`;
    return [adv, [...base, mark]];
}

export const canWrite = text => [...text].every(ch => ch === ' ' || glyph(ch));

// ── Una lettera scritta ──────────────────────────────────────────────────

const ARGS = { M: 2, L: 2, Q: 4, C: 6 };

const WIDE = 1.2; // le tracce sono disegnate strette: qui prendono la loro larghezza

// I punti lungo la traccia, a passo costante: ink.js li usa così come sono
// (misurarli nel documento con getPointAtLength sarebbe molto più lento).
function sample(segs, step) {
    const fine = [];
    for (const s of segs) {
        if (s.length === 1) { fine.push(s[0]); continue; }
        const [p0, ...rest] = s;
        const n = rest.length === 1 ? 2 : 12;
        for (let i = 1; i <= n; i++) {
            const t = i / n, u = 1 - t;
            let x, y;
            if (rest.length === 1) {
                x = p0.x + (rest[0].x - p0.x) * t; y = p0.y + (rest[0].y - p0.y) * t;
            } else if (rest.length === 2) {
                x = u * u * p0.x + 2 * u * t * rest[0].x + t * t * rest[1].x;
                y = u * u * p0.y + 2 * u * t * rest[0].y + t * t * rest[1].y;
            } else {
                x = u * u * u * p0.x + 3 * u * u * t * rest[0].x + 3 * u * t * t * rest[1].x + t * t * t * rest[2].x;
                y = u * u * u * p0.y + 3 * u * u * t * rest[0].y + 3 * u * t * t * rest[1].y + t * t * t * rest[2].y;
            }
            fine.push({ x, y });
        }
    }
    // lunghezza totale, poi un punto ogni `step`
    const acc = [0];
    for (let i = 1; i < fine.length; i++) acc.push(acc[i - 1] + Math.hypot(fine[i].x - fine[i - 1].x, fine[i].y - fine[i - 1].y));
    const len = acc.at(-1);
    const n = Math.max(6, Math.round(len / step));
    const pts = [];
    let j = 1;
    for (let i = 0; i <= n; i++) {
        const target = len * i / n;
        while (j < acc.length - 1 && acc[j] < target) j++;
        const a = fine[j - 1], b = fine[j], seg = acc[j] - acc[j - 1] || 1;
        const k = Math.min(1, Math.max(0, (target - acc[j - 1]) / seg));
        pts.push({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
    }
    return { pts, step: len / n };
}

// Sposta di poco ogni punto della traccia (le curve non vengono mai uguali)
// e le dà la forma della lettera: larghezza, altezza, inclinazione, rotazione.
// Tutto sui punti e non con una trasformazione, così il tratto resta uguale.
// Restituisce la traccia (d) e i suoi punti a passo costante.
function wobble(d, r, amt, f, step) {
    const tok = d.match(/[MLQC]|-?\d*\.?\d+/g);
    const phase = r() * 6.28, freq = 0.05 + r() * 0.06, warp = amt * (0.6 + r() * 0.8);
    const sh = Math.tan(f.slant * Math.PI / 180), cs = Math.cos(f.rot), sn = Math.sin(f.rot);
    let out = '', i = 0;
    const segs = [];
    let last = null;
    while (i < tok.length) {
        const cmd = tok[i++];
        const n = ARGS[cmd];
        out += cmd;
        const seg = cmd === 'M' ? [] : [last];
        for (let k = 0; k < n; k += 2) {
            let x = +tok[i + k], y = +tok[i + k + 1];
            x += (r() - 0.5) * amt + Math.sin(y * freq + phase) * warp * 0.6;
            y += (r() - 0.5) * amt;
            x = x * f.sx; y = y * f.sy;
            x -= y * sh;
            const cx = f.cx, cy = -20;
            const rx = cx + (x - cx) * cs - (y - cy) * sn, ry = cy + (x - cx) * sn + (y - cy) * cs;
            out += `${(rx + f.x).toFixed(1)} ${(ry + f.y).toFixed(1)} `;
            seg.push({ x: rx + f.x, y: ry + f.y });
        }
        last = seg.at(-1);
        segs.push(seg);
        i += n;
    }
    return { d: out.trim(), sampled: sample(segs, step) };
}

function el(name, attrs = {}) {
    const e = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
}

/**
 * Scrive una parola: un <svg> alto quanto una riga, largo quanto serve.
 * style: { slant (gradi), tight (spaziatura), spacing (unità in più fra le
 * lettere, per il letter-spacing), w (spessore del tratto per ink.js) }
 */
function writeWord(word, seed, style) {
    const r = seededRandom(hashString(seed));
    const svg = el('svg', { class: 'hand-word drawn', 'aria-hidden': 'true', focusable: 'false' });
    const ink = el('g', { class: 'ink-g' });
    svg.appendChild(ink);
    let x = 2;
    // la riga ondeggia un po' lungo la parola
    const drift = (r() - 0.5) * 5, wave = r() * 6.28;
    // qualche parola viene un po' più grande o più piccola delle altre
    const size = 1 + (r() - 0.5) * 0.1;
    [...word].forEach((ch, i) => {
        const [adv, strokes] = glyph(ch);
        const sx = WIDE * size * (1 + (r() - 0.5) * 0.14);
        const f = {
            sx, sy: size * (1 + (r() - 0.5) * 0.2),
            slant: style.slant + (r() - 0.5) * 8,
            rot: (r() - 0.5) * 0.09,
            cx: adv * sx / 2,
            x, y: (r() - 0.5) * 4 + drift * (i / Math.max(1, word.length - 1)) + Math.sin(i * 0.9 + wave) * 1.4,
        };
        const line = (d, amt, g, w) => {
            const t = wobble(d, r, amt, g, style.step);
            const p = el('path', { class: 'ln', d: t.d });
            p._sampled = t.sampled;
            p.dataset.w = w;
            ink.appendChild(p);
        };
        for (const d of strokes) line(d, 3, f, style.w);
        // ripassata: la mano torna sulla stessa lettera, quasi nello stesso punto
        if (style.passes > 1) {
            const f2 = { ...f, x: f.x + (r() - 0.3) * 1.6, y: f.y + (r() - 0.5) * 1.4 };
            for (const d of strokes) line(d, 1.6, f2, (style.w * 0.8).toFixed(2));
        }
        x += adv * sx * style.tight + 3 + (r() - 0.5) * 2.5 + style.spacing;
    });
    const W = x + 2;
    // lo skew sposta le aste: un po' di margine a destra, fuori dal conto della larghezza
    svg.setAttribute('viewBox', `0 ${TOP} ${W.toFixed(1)} ${BOTTOM - TOP}`);
    svg.style.width = `${(W / 100).toFixed(3)}em`;
    // a questa grandezza strisce chiare, gocce e giunti non si vedono (e
    // costano: sono migliaia di elementi); il titolo, grande, li tiene
    const big = style.passes > 1;
    inkify(svg, seed, { streaks: big, blobs: big, joints: big });
    return svg;
}

// ── Gli elementi scritti a mano ──────────────────────────────────────────

let nonce = 'a';
const PX = { pen: 2.8, pencil: 1.7 }; // spessore (px) a parità di penna gel: con la biro ~2 e ~1.25

function sourceText(target) {
    if (target._hand && target.querySelector(':scope > .hand-sr')) return target._hand.text;
    let text = '';
    target.childNodes.forEach(n => { if (n.nodeType === 3) text += n.textContent; });
    return text.replace(/\s+/g, ' ').trim();
}

// Quello che serve sapere dell'elemento prima di scriverlo. Si legge per
// tutti prima di scrivere qualcosa: leggere dopo ogni scrittura obbligherebbe
// il browser a ricalcolare gli stili ogni volta.
function look(target) {
    const cs = getComputedStyle(target);
    return { fontSize: cs.fontSize, textTransform: cs.textTransform, letterSpacing: cs.letterSpacing };
}

// Qualcuno ci ha messo dentro altri elementi (innerHTML): lì non si scrive,
// altrimenti si cancellerebbe quello che c'è.
const foreign = target => [...target.children].some(c => !c.matches('svg.ink-frame, .hand-sr, .hand-line'));

function write(target, force = false, cs = look(target)) {
    if (foreign(target)) {
        target._hand = null;
        return;
    }
    const text = sourceText(target);
    const fs = parseFloat(cs.fontSize) || 16;
    const kind = target.dataset.hand === 'pencil' ? 'pencil' : 'pen';
    const shown = cs.textTransform === 'uppercase' ? text.toUpperCase() : text;
    const key = `${shown}|${fs}|${kind}|${nonce}|${isChalk() ? 'chalk' : currentPen()}`;
    if (!force && target._hand?.key === key && target.querySelector(':scope > .hand-sr')) return;

    const keep = [...target.children].filter(c => c.matches('svg.ink-frame'));
    const sr = document.createElement('span');
    sr.className = 'hand-sr';
    sr.textContent = text;
    const line = document.createElement('span');
    line.className = 'hand-line';
    line.setAttribute('aria-hidden', 'true');

    const seedBase = `${target.id || target.className}:${text}:${nonce}`;
    const r = seededRandom(hashString(seedBase));
    const pressed = Number(target.dataset.handPress) || 1;
    const style = {
        kind,
        slant: -4 + (r() - 0.5) * 4,
        tight: 0.93 + r() * 0.06,
        passes: pressed > 1.2 ? 2 : 1,
        // un punto ogni pixel circa: di più non si vede
        step: Math.max(1.5, 1 / (fs / 100)),
        spacing: (parseFloat(cs.letterSpacing) || 0) / fs * 100,
        // lo spessore resta lo stesso in pixel qualunque sia la grandezza del testo
        w: (PX[kind] * pressed / (3 * fs / 100)).toFixed(2),
    };
    shown.split(' ').filter(Boolean).forEach((word, i, all) => {
        if (canWrite(word)) {
            line.appendChild(writeWord(word, `${seedBase}:${i}`, style));
        } else {
            const plain = document.createElement('span');
            plain.className = 'hand-plain';
            plain.textContent = word;
            line.appendChild(plain);
        }
        if (i < all.length - 1) line.appendChild(document.createTextNode(' '));
    });

    target.replaceChildren(...keep, sr, line);
    target._hand = { key, text };
}

let mutations = null;

// Un testo cambiato dal codice (l'accesso, il codice per l'amico, il
// messaggio di una finestra) si scrive davanti agli occhi, come il resto del
// foglio. Non nella partita: il turno cambia a ogni mossa.
function writesInPlace(target) {
    return fxEnabled()
        && target.getClientRects().length > 0
        && !target.closest('.container, .mobile-layout')
        && !!target.closest('.main-menu, .sheet-page');
}

function watchTexts() {
    mutations ??= new MutationObserver(list => {
        const seen = new Set();
        for (const m of list) {
            const t = m.target.nodeType === 3 ? m.target.parentElement : m.target;
            const target = t?.closest('[data-hand]');
            if (!target || seen.has(target)) continue;
            // chi cambia il testo (textContent) lascia un nodo di testo nudo
            const bare = [...target.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
            if (bare || !target.querySelector(':scope > .hand-line')) {
                seen.add(target);
                target._hand = null;
                write(target, true);
                if (writesInPlace(target)) writeIn([target], { budget: 700, delay: 60, title: 'h1, h2' });
            }
        }
    });
}

// Prima si legge com'è fatto ogni elemento, poi si scrive (vedi look()).
function writeTargets(targets, force = false) {
    const looks = targets.map(look);
    targets.forEach((target, i) => {
        if (!target._handObserved) {
            mutations.observe(target, { childList: true, characterData: true, subtree: true });
            target._handObserved = true;
        }
        write(target, force, looks[i]);
    });
}

/** Scrive a mano ogni elemento con data-hand dentro root. */
export function handwrite(root = document, { force = false } = {}) {
    installInkFilters();
    watchTexts();
    writeTargets([...root.querySelectorAll('[data-hand]')], force);
}

// Cambio di penna o di tema: si riscrive subito quello che si vede; il resto
// (le pagine chiuse, la partita) a pezzetti, quando il browser è libero.
// Una pagina che si apre prima viene comunque riscritta da chi la apre
// (js/sheet-pages.js, js/home-sheet.js): write() salta ciò che è già giusto.
let rewriteRun = 0;
const idle = window.requestIdleCallback
    ? (f) => window.requestIdleCallback(f, { timeout: 500 })
    : (f) => setTimeout(() => f({ timeRemaining: () => 12 }), 30);

function rewriteForNewInk() {
    installInkFilters();
    watchTexts();
    const run = ++rewriteRun;
    const all = [...document.querySelectorAll('[data-hand]')];
    const shown = all.filter(t => t.getClientRects().length > 0);
    writeTargets(shown);
    const shownSet = new Set(shown);
    const rest = all.filter(t => !shownSet.has(t));
    const step = (deadline) => {
        if (run !== rewriteRun) return;
        do {
            const chunk = rest.splice(0, 12).filter(t => t.isConnected);
            writeTargets(chunk);
        } while (rest.length && deadline.timeRemaining() > 4);
        if (rest.length) idle(step);
    };
    if (rest.length) idle(step);
}

/** Un seme nuovo: le stesse parole, scritte un po' diverse. */
export function newHandSeed(root = document) {
    nonce = Math.random().toString(36).slice(2, 7);
    handwrite(root, { force: true });
}

function start() {
    handwrite();
    // cambio di penna o di tema: si riscrive con il tratto nuovo (le altre
    // classi del body non cambiano il tratto: non serve ripassare tutto)
    let ink = `${isChalk()}|${currentPen()}`;
    new MutationObserver(() => {
        const now = `${isChalk()}|${currentPen()}`;
        if (now === ink) return;
        ink = now;
        rewriteForNewInk();
    }).observe(document.body, { attributes: true, attributeFilter: ['class', 'data-pen'] });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();

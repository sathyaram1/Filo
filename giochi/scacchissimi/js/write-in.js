/* =========================================================================
 *  write-in.js  –  Una pagina scritta davanti agli occhi
 *
 *  Prende le scritte a mano (js/hand.js) e i segni a penna (js/menu-ink.js)
 *  di una pagina e li traccia uno dopo l'altro, parola per parola, come la
 *  mano che scrive: le sottolineature dopo la loro parola, le caselle prima.
 *  Tutto si adatta a un tempo totale (budget), così una pagina lunga non ci
 *  mette più di una corta.
 * ======================================================================= */

import { drawIn } from './ink.js';

// Quanto ci mette la mano, per lettera (ms): la penna con calma, la matita
// svelta, il titolo premuto e ripassato.
const PER_LETTER = { title: 110, pen: 60, pencil: 32 };

const shown = n => n.getClientRects().length > 0;

/**
 * Traccia le scritte di ogni elemento di `roots`, nell'ordine dato.
 * `title`: selettore delle scritte che vanno ripassate con calma.
 * Restituisce quando finisce (ms da adesso).
 */
export function writeIn(roots, { budget = 1600, title = '.menu-title, h1, h2', delay = 100 } = {}) {
    const strokes = [];
    for (const el of roots) {
        if (!el || !shown(el)) continue;
        const words = [...el.querySelectorAll('svg.hand-word')].filter(shown);
        const frames = [el, ...el.querySelectorAll('[data-ink]')]
            .map(t => t.querySelector(':scope > svg.ink-frame')).filter(f => f && shown(f));
        const before = new Map(), after = new Map();
        const add = (map, w, f) => map.set(w, [...(map.get(w) || []), f]);
        for (const f of frames) {
            const owner = f.parentElement;
            const mine = words.filter(w => owner.contains(w));
            if (owner.dataset.ink === 'check' && mine.length) add(before, mine[0], f);
            else if (mine.length) add(after, mine.at(-1), f);
            else {
                // senza parole (la riga del volume): dopo quello che la precede
                const prev = words.filter(w => w.compareDocumentPosition(owner) & Node.DOCUMENT_POSITION_FOLLOWING).at(-1);
                if (prev) add(after, prev, f); else add(before, words[0], f);
            }
        }
        const frameMs = 5 * PER_LETTER.pen;
        for (const w of words) {
            (before.get(w) || []).forEach(f => strokes.push({ svg: f, ms: frameMs }));
            const kind = w.closest('[data-hand]')?.dataset.hand;
            const per = w.closest(title) ? PER_LETTER.title : PER_LETTER[kind] || PER_LETTER.pen;
            const letters = w.querySelectorAll('.ln').length / 1.6;
            strokes.push({ svg: w, ms: Math.max(90, letters * per) });
            (after.get(w) || []).forEach(f => strokes.push({ svg: f, ms: frameMs }));
        }
        (before.get(undefined) || []).forEach(f => strokes.push({ svg: f, ms: frameMs }));
    }
    const sum = strokes.reduce((s, x) => s + x.ms, 0) || 1;
    const k = Math.min(1, budget / sum);
    let t = delay;
    for (const { svg, ms } of strokes) {
        drawIn(svg, { duration: ms * k * 1.6, delay: t });
        t += ms * k;
    }
    return t;
}

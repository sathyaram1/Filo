/* =========================================================================
 *  piece-art.js  –  Aspetto dei pezzi
 *
 *  Ogni pezzo è un disegno sulla pagina, senza gettone: le tracce stanno in
 *  js/drawings, il tratto (penna o gesso, con le sue imperfezioni) lo fa
 *  js/ink.js. Il seme è l'id del pezzo: tre Sgusci sono tre disegni un po'
 *  diversi, ma ognuno resta uguale a sé stesso per tutta la partita.
 * ======================================================================= */

import { BLACK, WHITE, P_INFO } from './constants.js';
import { DRAWINGS } from './drawings/index.js';
import { circ, S } from './drawings/kit.js';
import { inkify, installInkFilters } from './ink.js';

// Un disegno di riserva, se mai mancasse quello di un tipo.
const FALLBACK = () => S(circ(50, 55, 26));

export function hasDrawing(type) {
    return Boolean(DRAWINGS[type]);
}

/**
 * Crea il disegno di un pezzo:
 * <div class="token drawn white|black"> › .token__pose › .token__anim › svg.
 * .token__pose tiene le pose (selezione), .token__anim le animazioni brevi.
 * Serve sia sulla scacchiera sia in galleria, mini-scacchiera e pannelli.
 */
export function createToken(type, player = WHITE, { seed = type, alt } = {}) {
    installInkFilters();
    const info = P_INFO[type];
    const token = document.createElement('div');
    token.className = `token drawn ${player === BLACK ? BLACK : WHITE}`;
    if (info?.isKing) token.classList.add('is-king');
    token.dataset.type = type;
    token.dataset.seed = `${type}:${seed}`;
    token.setAttribute('role', 'img');
    token.setAttribute('aria-label', alt ?? info?.name ?? type);
    const draw = DRAWINGS[type] || FALLBACK;
    token.innerHTML = '<div class="token__pose"><div class="token__anim">'
        + '<svg class="token__art" viewBox="7 5 86 86" aria-hidden="true" focusable="false">'
        + `<g class="ink-g">${draw()}</g></svg></div></div>`;
    inkify(token);
    return token;
}

// Mescola un colore esadecimale con un altro (k = quota del secondo).
function mixHex(a, b, k) {
    const rgb = h => {
        const s = String(h).trim().replace('#', '');
        const f = s.length === 3 ? s.split('').map(c => c + c).join('') : s;
        return [0, 2, 4].map(i => parseInt(f.slice(i, i + 2), 16) || 0);
    };
    const [x, y] = [rgb(a), rgb(b)];
    return `#${x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Il disegno di un pezzo come immagine, per chi disegna su canvas (lo sfondo
 * dei menu). I colori vanno passati: fuori dalla pagina il CSS non vale.
 */
export function drawingImage(type, player, seed, { ink = '#2f4fb0', alpha = 0.85, streak = 0.5, blob = 0.55, size = 160 } = {}) {
    const token = createToken(type, player, { seed });
    const svg = token.querySelector('svg.token__art').cloneNode(true);
    svg.querySelectorAll('.ln, .dt, .xeyes, .cracks, .glow').forEach(e => e.remove());
    const paint = (sel, fill, opacity) => svg.querySelectorAll(sel).forEach(e => {
        e.setAttribute('fill', fill);
        e.setAttribute('fill-opacity', opacity);
    });
    paint('.rib, .dot', ink, alpha);
    paint('.rib-s', mixHex(ink, '#ffffff', 0.55), streak);
    paint('.blob', mixHex(ink, '#000000', 0.3), blob);
    svg.removeAttribute('class');
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    svg.setAttribute('width', size);
    svg.setAttribute('height', size);
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
    return img;
}

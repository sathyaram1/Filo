/* =========================================================================
 *  home-sheet.js  –  La home come un foglio di appunti
 *
 *  Niente riquadri: titolo, voci e collegamenti sono scritti a mano qua e là
 *  sul foglio (js/hand.js). Come su una pagina vera, non è tutto allineato né
 *  distribuito con ordine: dove si è cominciato a scrivere le cose stanno
 *  strette, poi lo spazio è finito o è rimasto vuoto. Nel vuoto giocano i
 *  pezzi dello sfondo (js/paper-bg.js).
 *
 *  A ogni apertura del menu il foglio parte bianco e tutto viene scritto in
 *  un paio di secondi, parola per parola, nell'ordine della disposizione;
 *  lettere e segni hanno un seme nuovo, ogni scritta è storta in modo un po'
 *  diverso. Le posizioni restano quelle. I pezzi arrivano a pagina scritta.
 *
 *  Su schermi stretti le voci restano una sotto l'altra (css/main.css) e la
 *  pagina viene solo scritta.
 * ======================================================================= */

import { newInkSeed, inkMenus } from './menu-ink.js';
import { newHandSeed, handwrite } from './hand.js';
import { writeIn } from './write-in.js';
import { fxEnabled } from './board-fx.js';
import './home-settings.js';

// Il riquadro in cui sta tutto, in quadretti (su uno schermo piccolo; sui
// grandi tutto cresce, vedi layout()).
const FRAME = { w: 42, h: 26 };

// Dove sta ogni cosa: [elemento, x, y (quadretti dall'angolo), { tilt (gradi),
// w (larghezza massima in quadretti: va a capo), inline (nota accanto alla voce) }].
// L'ordine è quello in cui la mano le scrive.
//
// Le voci a sinistra, fitte, con la nota accanto; il sottotitolo stretto dopo
// il titolo; a destra l'accesso e sotto le impostazioni, piccole; in fondo la
// nota dell'asterisco. Al centro resta il vuoto dove giocano i pezzi.
const LAYOUT = [
    ['.menu-title', 2, 1.6, { tilt: -3 }],
    ['.menu-tagline', 16.6, 2.4, { tilt: -4, w: 11.5 }],
    ['.menu-card--people .menu-card__title', 2.6, 7, { tilt: -1 }],
    ['#local-game-btn', 2, 8.2, { inline: true, w: 27 }],
    ['#friend-game-btn', 2.3, 9.7, { inline: true, w: 27, tilt: 0.5 }],
    ['#ranked-game-btn', 2, 11.2, { inline: true, w: 27, tilt: -0.3 }],
    ['.menu-card--machines .menu-card__title', 3, 14.3, { tilt: -0.5 }],
    ['#arena-challenge-btn', 2.6, 15.5, { inline: true, w: 23, tilt: 0.4 }],
    ['#llm-challenge-btn', 3, 18.4, { inline: true, w: 23 }],
    ['#auth-panel', 29.5, 1, { tilt: 1.5, w: 9 }],
    ['#home-settings', 30.5, 7.6, { tilt: 1.2, w: 11 }],
    ['#results-btn', 3.4, 23.6, { tilt: -1 }],
];
// I sottomenu stanno dove c'erano le voci.
const SUBMENUS = [['#friend-menu', 2.6, 7], ['#ranked-menu', 2.6, 7]];

// Quanto dura la scrittura della pagina (ms): la prima volta con calma.
const TOTAL = { first: 2600, again: 1200 };

// I nomi scartati sotto al titolo, nell'ordine dell'HTML: da dove partono
// (fx in larghezze del titolo, x e y in em del titolo), inclinazione,
// grandezza e quanto se ne vede ancora (la gomma non li ha presi tutti
// allo stesso modo). Il primo sta proprio sotto al titolo, riscritto lì sopra.
const GHOSTS = [
    { fx: 0, x: -0.05, y: 0.08, rot: 2, k: 0.85, a: 0.8 },
    { fx: 0, x: 0.2, y: -0.52, rot: -3, k: 0.6, a: 1 },
    { fx: 0.7, x: 0, y: -0.38, rot: 3.5, k: 0.7, a: 0.9 },
    { fx: 0.1, x: 0, y: 0.62, rot: -2, k: 0.6, a: 0.85 },
    { fx: 1, x: 0.25, y: 0.34, rot: -3.5, k: 0.48, a: 0.7 },
];

const rand = (a, b) => a + Math.random() * (b - a);

// Il sottotitolo non finisce mai: ogni parola un po' più piccola della
// precedente, come chi arriva in fondo alla riga e stringe. Grandezze in em
// del sottotitolo, dalla prima all'ultima parola (curve < 1: cala subito);
// sulla Lavagna il gesso è più spesso e le ultime restano più grandi.
const SHRINK = { from: 1.3, to: 0.26, toChalk: 0.36, curve: 0.7 };

function shrinkTagline(p) {
    const words = p.textContent.trim().split(/\s+/);
    const size = (t, to) => (SHRINK.from - (SHRINK.from - to) * t ** SHRINK.curve).toFixed(3);
    p.replaceChildren();
    words.forEach((word, i) => {
        const t = i / Math.max(1, words.length - 1);
        const s = document.createElement('span');
        s.dataset.hand = 'pencil';
        s.style.setProperty('--s', size(t, SHRINK.to));
        s.style.setProperty('--s-chalk', size(t, SHRINK.toChalk));
        s.textContent = word;
        p.append(s, ' ');
    });
    handwrite(p);
}

class HomeSheet {
    constructor(menu) {
        this.menu = menu;
        this.nav = menu.querySelector('.menu-buttons');
        this.title = menu.querySelector('.menu-title');
        this.ghosts = menu.querySelector('.menu-title-ghosts');
        this.wasVisible = false;
        const tagline = menu.querySelector('.menu-tagline');
        if (tagline) shrinkTagline(tagline);
        this.items = LAYOUT.concat(SUBMENUS).map(([sel, x, y, o = {}]) => ({ el: menu.querySelector(sel), x, y, o }))
            .filter(i => i.el);
        this.items.forEach(({ el, o }) => el.classList.toggle('is-inline', !!o.inline));

        let t = null;
        window.addEventListener('resize', () => {
            clearTimeout(t);
            t = setTimeout(() => this.layout(), 150);
        });
        // Il menu (o l'elenco delle voci) torna visibile: si riscrive.
        const watch = new MutationObserver(() => this._visibility());
        watch.observe(menu, { attributes: true, attributeFilter: ['style'] });
        if (this.nav) watch.observe(this.nav, { attributes: true, attributeFilter: ['style'] });
        document.fonts?.ready.then(() => this.layout());
        this._visibility();
    }

    _visible() {
        return this.menu.style.display !== 'none' && getComputedStyle(this.menu).display !== 'none';
    }

    _visibility() {
        const visible = this._visible() && (!this.nav || this.nav.style.display !== 'none');
        if (visible && !this.wasVisible) this.open();
        this.wasVisible = visible;
    }

    // ── Disposizione ─────────────────────────────────────────────────────────

    layout() {
        const q = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--grid')) || 26;
        const cols = Math.floor(window.innerWidth / q);
        const rows = Math.floor(window.innerHeight / q);
        // su schermi più grandi scritte e distanze crescono insieme
        const hs = Math.min(1.35, (cols - 4) / FRAME.w, rows / FRAME.h);
        const fits = hs >= 0.97;
        this.menu.classList.toggle('is-sheet', fits);
        this.menu.style.setProperty('--hs', fits ? hs.toFixed(3) : '1');
        if (!fits) {
            this.items.forEach(({ el }) => { el.style.left = el.style.top = el.style.maxWidth = ''; });
            this._placeGhosts();
            return;
        }
        // il riquadro al centro, lasciando libero il margine rosso a sinistra
        const u = q * hs;
        const x0 = Math.max(4 * q, (cols * q - FRAME.w * u) / 2);
        const y0 = Math.max(0, (rows * q - FRAME.h * u) / 2);
        const origin = this.menu.getBoundingClientRect();
        for (const { el, x, y, o } of this.items) {
            el.style.maxWidth = o.w ? `${Math.round(o.w * u)}px` : '';
            el.style.left = `${Math.round(x0 + x * u - origin.left + this.menu.scrollLeft)}px`;
            el.style.top = `${Math.round(y0 + y * u - origin.top + this.menu.scrollTop)}px`;
        }
        this._placeGhosts();
    }

    // I nomi cancellati stanno dove sta il titolo, grandi e storti come lui.
    _placeGhosts() {
        const { ghosts: g, title: t } = this;
        if (!g || !t) return;
        const font = getComputedStyle(t);
        Object.assign(g.style, {
            left: `${t.offsetLeft}px`, top: `${t.offsetTop}px`,
            width: `${t.offsetWidth}px`, height: `${t.offsetHeight}px`,
            fontFamily: font.fontFamily, fontSize: font.fontSize, fontWeight: font.fontWeight,
        });
        for (const v of ['--tilt', '--nudge']) g.style.setProperty(v, t.style.getPropertyValue(v));
    }

    // A ogni apertura i nomi cancellati si spostano un poco, alcuni sono a
    // matita, e la gomma è passata in un'altra direzione.
    _scatterGhosts() {
        this.ghosts?.querySelectorAll(':scope > span').forEach((s, i) => {
            const g = GHOSTS[i % GHOSTS.length];
            s.style.setProperty('--fx', g.fx);
            s.style.setProperty('--x', `${(g.x + rand(-0.12, 0.12)).toFixed(2)}em`);
            s.style.setProperty('--y', `${(g.y + rand(-0.06, 0.06)).toFixed(2)}em`);
            s.style.setProperty('--rot', `${(g.rot + rand(-1.2, 1.2)).toFixed(1)}deg`);
            s.style.setProperty('--k', g.k.toFixed(2));
            s.style.setProperty('--a', g.a.toFixed(2));
            s.style.setProperty('--rub', `${Math.round(rand(60, 120))}deg`);
            s.style.setProperty('--rub-at', `${Math.round(rand(30, 70))}%`);
            s.classList.toggle('is-accent', Math.random() < 0.35);
        });
    }

    // ── Scrittura ────────────────────────────────────────────────────────────

    // Il foglio parte bianco e le scritte vengono tracciate una dopo l'altra,
    // parola per parola; poi arrivano i pezzi.
    open() {
        const root = document.documentElement;
        // ogni scritta storta a modo suo, ogni volta un po' diversa
        this.items.forEach(({ el, o }) => {
            el.style.setProperty('--tilt', `${((o.tilt || 0) + rand(-0.7, 0.7)).toFixed(2)}deg`);
            el.style.setProperty('--nudge', `${Math.round(rand(-3, 3))}px`);
            el.style.setProperty('--nudge-y', `${Math.round(rand(-2, 2))}px`);
        });
        this._scatterGhosts();
        this.layout();              // i nomi cancellati prendono la grandezza del titolo...
        newHandSeed(this.menu);     // ...poi tutto si riscrive con lettere nuove
        this.layout();
        newInkSeed(this.menu);

        if (!fxEnabled()) {
            root.classList.remove('sheet-writing', 'sheet-blank');
            return;
        }
        root.classList.add('sheet-writing');
        // i segni a penna prendono le misure definitive prima di essere tracciati
        inkMenus(this.menu);
        this._write();
    }

    _write() {
        const root = document.documentElement;
        // la prima volta con calma, poi (tornando da un sottomenu) più svelto
        const budget = this.opened ? TOTAL.again : TOTAL.first;
        this.opened = true;
        const t = writeIn(this.items.map(i => i.el), { budget, title: '.menu-title' });
        // drawIn ha già svuotato ogni tratto: si può togliere il foglio bianco
        root.classList.remove('sheet-blank');
        clearTimeout(this.doneTimer);
        this.doneTimer = setTimeout(() => root.classList.remove('sheet-writing'), t + 400);
    }
}

function start() {
    const menu = document.getElementById('main-menu');
    if (!menu || window.__homeSheet) return;
    window.__homeSheet = new HomeSheet(menu);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();

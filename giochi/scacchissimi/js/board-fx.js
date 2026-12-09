/* =========================================================================
 *  board-fx.js  –  Animazioni della scacchiera
 *
 *  A ogni render la UI passa i pezzi appena disegnati: il confronto con il
 *  render precedente (per id) dice chi si è mosso, chi è stato catturato, chi
 *  è comparso, chi si è evoluto o è stato zombificato, e ognuno riceve la sua
 *  animazione. Così funziona per qualunque origine della mossa: click, AI,
 *  avversario online, annulla.
 *
 *  I pezzi sono disegni (js/drawings) con parti mobili riconoscibili per
 *  classe: occhi, zampe, braccia, testa, ali, onde. Le animazioni muovono
 *  quelle parti, quindi valgono per tutti i pezzi che le hanno.
 *
 *  Dopo ogni mossa restano, fino alla mossa seguente:
 *  - la freccia dell'ultima mossa, dritta se in linea, ad arco nei salti;
 *  - il residuo di chi è stato mangiato, sotto a chi l'ha preso: l'ombra
 *    della penna cancellata sul Quaderno, l'alone del gesso sulla Lavagna.
 *
 *  Le case cariche hanno un fulmine piccolo nell'angolo (chargeMark); ogni
 *  tanto chi le carica trasmette e tutti i fulmini tremolano insieme, a onda
 *  da chi li carica.
 *
 *  Serve anche allo sfondo dei menu (js/sheet-board.js): lì la scacchiera
 *  è grande quanto il foglio e resta muta (opzioni cols, rows, sound).
 *
 *  Solo aspetto: non legge né modifica le regole del gioco.
 * ======================================================================= */

import { BOARD_WIDTH, BOARD_HEIGHT, SETUP, WHITE, BLACK } from './constants.js';
import { createToken } from './piece-art.js';
import { drawIn, isChalk, hashString, seededRandom } from './ink.js';
import { play } from './sound.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
// Unità dei livelli SVG: 100 per casella, la stessa scala dei disegni dei
// pezzi, così il filtro dell'inchiostro trema allo stesso modo.
const U = 100;

// Come si sposta ciascun tipo di pezzo.
const HOPPERS = new Set(['NECROMANTIDE', 'CICACIARA', 'REGINA_TERRORMITE', 'FORBICISSIMA', 'ZOMPINO', 'CAVALLO', 'LEAP', 'KICK', 'LANCE']);
const ROLLERS = new Set(['CERVOROLLANTE']);
const CHARGERS = new Set(['CERVOCERONTE']);
const SCUTTLERS = new Set(['TERMITICI', 'TERMICIDIALI', 'ONISCOGLIO', 'ONISCONTRO', 'SGUSCIOPENDRA']);
const ROBOTS = new Set(['CROWN', 'SPARK', 'BEAM', 'JET', 'BEACON', 'SLIDE', 'DRIFT', 'BLAST', 'LEAP', 'SEED', 'WARD', 'KICK', 'LANCE', 'SEND', 'COURIER']);
const CLASSICS = new Set(['PEDONE', 'TORRE', 'CAVALLO', 'ALFIERE', 'REGINA', 'RE']);
const KINGS = new Set(['SGUSCIOPENDRA', 'RE', 'CROWN']);
// Chi colpisce con falci o pinze.
const SLASHERS = new Set(['NECROMANTIDE', 'FORBICISSIMA', 'REGINA_TERRORMITE', 'TERMICIDIALI']);

// Chi può evolvere, e in cosa (serve anche a riconoscere le evoluzioni che
// sostituiscono il pezzo con uno nuovo, con un altro id).
export const EVOLVES_TO = {
    CERVOCERONTE: ['CERVOROLLANTE'],
    PEDONE: ['REGINA', 'TORRE', 'ALFIERE', 'CAVALLO'],
    SPARK: ['BEACON'],
    ONISCOGLIO: ['ONISCONTRO'],
    TERMITICI: ['TERMICIDIALI'],
};

// Oltre questo numero di cambi è un caricamento, non una mossa: niente animazioni.
const MAX_CHANGES = 16;

const reducedMotion = typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

export function fxEnabled() {
    if (reducedMotion?.matches) return false;
    return !document.body.classList.contains('no-anim');
}

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const chebyshev = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const samePos = (a, b) => a.x === b.x && a.y === b.y;
const aligned = (a, b) => a.x === b.x || a.y === b.y || Math.abs(a.x - b.x) === Math.abs(a.y - b.y);

function snapshot(pieces) {
    const map = new Map();
    for (const p of pieces || []) {
        if (!p?.position) continue;
        map.set(String(p.id), { id: String(p.id), type: p.type, player: p.player, x: p.position.x, y: p.position.y, timer: p.timer || 0 });
    }
    return map;
}

// p sta sul segmento dritto (o diagonale) fra from e to, estremi esclusi?
function onPath(from, to, p) {
    if (!aligned(from, to)) return false;
    const dx = Math.sign(to.x - from.x), dy = Math.sign(to.y - from.y);
    let x = from.x + dx, y = from.y + dy, guard = 0;
    while ((x !== to.x || y !== to.y) && guard++ < 12) {
        if (x === p.x && y === p.y) return true;
        x += dx; y += dy;
    }
    return false;
}

function motionOf(type) {
    if (HOPPERS.has(type)) return 'hop';
    if (ROLLERS.has(type)) return 'roll';
    if (CHARGERS.has(type)) return 'charge';
    if (SCUTTLERS.has(type)) return 'scuttle';
    if (ROBOTS.has(type)) return 'glide';
    return 'slide';
}

function strikeOf(type) {
    if (SLASHERS.has(type)) return 'slash';
    if (ROBOTS.has(type)) return 'zap';
    if (HOPPERS.has(type)) return 'stomp';
    return 'bite';
}

function deathOf(type) {
    if (type === 'SGUSCIO') return 'crack';
    if (ROBOTS.has(type)) return 'short';
    if (CLASSICS.has(type)) return 'topple';
    if (HOPPERS.has(type)) return 'jump';
    return 'fall';
}

// Un valore numerico dal tema (le animazioni non leggono le variabili CSS da sole).
function cssNumber(name, fallback) {
    const v = parseFloat(getComputedStyle(document.body).getPropertyValue(name));
    return Number.isFinite(v) ? v : fallback;
}

function svgEl(name, attrs = {}) {
    const el = document.createElementNS(SVG_NS, name);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
}

// ── Piccoli aiuti sulle parti di un disegno ──────────────────────────────

const partsOf = (token, sel) => (token ? [...token.querySelectorAll(sel)] : []);
const animOf = (token) => token?.querySelector('.token__anim') || null;

function rotate(els, degs, opts) {
    els.forEach((el, i) => el.animate(degs.map(d => ({ transform: `rotate(${typeof d === 'function' ? d(i) : d}deg)` })), opts));
}

function blink(token) {
    const eyes = partsOf(token, '.eye');
    if (!eyes.length) return false;
    const once = (delay = 0) => eyes.forEach(e => e.animate([
        { transform: 'scaleY(1)' }, { offset: 0.45, transform: 'scaleY(.1)' }, { transform: 'scaleY(1)' },
    ], { duration: 170, delay }));
    once();
    if (Math.random() < 0.25) once(280);
    return true;
}

/**
 * Il segno di una casa carica: un fulmine piccolo nell'angolo in alto a
 * destra, dove il pezzo non lo copre. Il seme è la casella, così ogni
 * fulmine è un po' diverso dagli altri e resta sempre uguale.
 */
export function chargeMark(x, y) {
    const r = seededRandom(hashString(`charge:${x}:${y}`));
    const f = n => n.toFixed(1);
    const j = () => (r() - 0.5) * 2;
    const bx = 80 + r() * 4, by = 7 + r() * 3, s = 0.85 + r() * 0.25;
    const d = `M${f(bx + 7 * s + j())} ${f(by)} L${f(bx - s)} ${f(by + 13 * s + j())}`
        + ` L${f(bx + 9 * s)} ${f(by + 12 * s + j())} L${f(bx + 2 * s + j())} ${f(by + 26 * s)}`;
    const svg = svgEl('svg', { class: 'charge-mark', viewBox: '0 0 100 100', 'aria-hidden': 'true' });
    const bolt = svgEl('g', { class: 'bolt' });
    bolt.appendChild(svgEl('path', { d }));
    svg.appendChild(bolt);
    return svg;
}

// Il fulmine sfarfalla due volte, come una lampadina che si accende.
function flicker(mark, delay) {
    const bolt = mark.querySelector('.bolt');
    if (!bolt) return;
    const rest = getComputedStyle(bolt).opacity;
    bolt.animate([
        { opacity: rest }, { offset: 0.15, opacity: 1 }, { offset: 0.3, opacity: 0.25 },
        { offset: 0.45, opacity: 1 }, { offset: 0.7, opacity: 1 }, { opacity: rest },
    ], { duration: 650, delay });
}

// Gesti a riposo: ognuno usa le parti che il disegno ha.
const GESTURES = {
    ant: t => rotate(partsOf(t, '.ant'), [0, -20, 10, -14, 0], { duration: 650 }),
    arm: t => {
        const arms = partsOf(t, '.arm-r').concat(partsOf(t, '.arm-l')).slice(0, 1);
        const sign = arms[0]?.classList.contains('arm-l') ? 1 : -1;
        rotate(arms, [0, 26 * sign, 16 * sign, 26 * sign, 0], { duration: 900 });
    },
    head: t => rotate(partsOf(t, '.head'), [0, -13, -13, 3, 0], { duration: 1300, easing: 'ease-in-out' }),
    wing: t => rotate(partsOf(t, '.wing'), [0, -14, 4, -12, 0], { duration: 520 }),
    pupil: t => partsOf(t, '.pupil').forEach(p => p.animate(['0', '-4px', '-4px', '4px', '4px', '0'].map(x => ({ transform: `translateX(${x})` })), { duration: 1400, easing: 'ease-in-out' })),
    legs: t => {
        rotate(partsOf(t, '.leg-a'), [0, 12, -9, 0], { duration: 420 });
        rotate(partsOf(t, '.leg-b'), [0, -12, 9, 0], { duration: 420 });
    },
    waves: t => partsOf(t, '.wave').forEach((w, i) => w.animate([{ opacity: 1 }, { opacity: 0.15 }, { opacity: 1 }], { duration: 700, delay: i * 120 })),
    hop: t => animOf(t)?.animate([
        { transform: 'translateY(0) scale(1,1)' }, { offset: 0.2, transform: 'translateY(2%) scale(1.12,.86)' },
        { offset: 0.5, transform: 'translateY(-14%) scale(.94,1.08)' }, { offset: 0.8, transform: 'translateY(1%) scale(1.1,.9)' },
        { transform: 'translateY(0) scale(1,1)' },
    ], { duration: 560 }),
    rock: t => {
        const shell = partsOf(t, '.shell');
        rotate(shell.length ? shell : [animOf(t)].filter(Boolean), [0, -6, 5, -3, 1.5, 0], { duration: 1100, easing: 'ease-in-out' });
    },
    bob: t => animOf(t)?.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-4%)' }, { transform: 'translateY(0)' }], { duration: 900, easing: 'ease-in-out' }),
};

function gestureFor(token) {
    const type = token.dataset.type;
    if (type === 'SGUSCIO') return 'rock';
    const options = [];
    if (token.querySelector('.ant')) options.push('ant');
    if (token.querySelector('.arm-l, .arm-r')) options.push('arm');
    if (token.querySelector('.head')) options.push('head');
    if (token.querySelector('.wing')) options.push('wing');
    if (token.querySelector('.pupil')) options.push('pupil');
    if (token.querySelector('.leg-a')) options.push('legs');
    if (token.querySelector('.wave')) options.push('waves');
    if (HOPPERS.has(type)) options.push('hop');
    if (!options.length) options.push('bob');
    return pick(options);
}

export class BoardFx {
    /** Un solo animatore per scacchiera, anche se la UI viene ricreata. */
    static for(board, opts) {
        if (!board) return null;
        if (!board._fx) board._fx = new BoardFx(board, opts);
        return board._fx;
    }

    constructor(board, { cols = BOARD_WIDTH, rows = BOARD_HEIGHT, sound = true } = {}) {
        this.board = board;
        this.cols = cols;
        this.rows = rows;
        this.sound = sound;
        this.last = null;
        this.lastChecked = null;
        this.busyUntil = 0;
        this.marks = [];   // freccia e residui dell'ultima mossa
        this.gen = 0;      // cresce a ogni mossa: i residui in ritardo sanno se sono ancora attuali
        this._scheduleIdle();
        this._scheduleCharge();
    }

    /** Ferma i gesti a riposo (la scacchiera non serve più). */
    stop() {
        clearTimeout(this._idleTimer);
        clearTimeout(this._chargeTimer);
        this._idleTimer = this._chargeTimer = null;
        this.stopped = true;
    }

    /** Prende i pezzi così come sono, senza animare niente. */
    sync(pieces) {
        this.last = snapshot(pieces);
    }

    /**
     * Rimette la scacchiera in pari in silenzio: niente animazioni né suoni,
     * solo i segni dell'ultima mossa presi dalla storia. Serve alla
     * scacchiera che era nascosta (desktop o telefono) quando torna visibile:
     * non ha visto le mosse fatte nel frattempo e non deve rigiocarle.
     */
    resync(pieces, { checkedPlayer = null, history = null } = {}) {
        this._ensureLayers();
        this._clearMarks();
        this.last = snapshot(pieces);
        this.lastChecked = checkedPlayer || null;
        this.lastHistory = Array.isArray(history) ? history.length : null;
        this._restoreLastMove(history, this.last);
    }

    _sfx(name, opts) {
        if (this.sound) play(name, opts);
    }

    /**
     * Da chiamare dopo aver ridisegnato i pezzi.
     * history: le istantanee di inizio turno (Game.turnHistoryStates), per
     * rimettere la freccia dell'ultima mossa quando la partita viene caricata.
     * rewind: lo stato è tornato indietro (Indietro): chi sparisce non è
     * stato catturato. Si riconosce anche da solo, se la storia si accorcia.
     */
    update(pieces, { phase = null, checkedPlayer = null, history = null, rewind = false } = {}) {
        const next = snapshot(pieces);
        const prev = this.last;
        const prevChecked = this.lastChecked;
        const prevHistory = this.lastHistory;
        this.last = next;
        this.lastChecked = checkedPlayer || null;
        this.lastHistory = Array.isArray(history) ? history.length : null;
        this._ensureLayers();

        if (!prev) {
            this._restoreLastMove(history, next);
            if (next.size && fxEnabled()) this._intro(next);
            return;
        }
        const diff = this._diff(prev, next);
        if (rewind || (prevHistory != null && this.lastHistory != null && this.lastHistory < prevHistory)) {
            this._clearMarks();
            if (diff.total && diff.total <= MAX_CHANGES && fxEnabled()) this._rewind(diff);
            this._restoreLastMove(history, next);
            return;
        }
        if (diff.total > MAX_CHANGES) {
            this._clearMarks();
            this._restoreLastMove(history, next);
            return;
        }

        let settle = 0;
        if (diff.total > 0) {
            this._clearMarks();
            if (fxEnabled()) settle = this._play(diff, phase);
            else this._staticMarks(diff, next);
        }
        if (checkedPlayer && checkedPlayer !== prevChecked) {
            const king = [...next.values()].find(p => p.player === checkedPlayer && KINGS.has(p.type));
            if (king && fxEnabled()) setTimeout(() => this._checkMark(king), settle + 60);
            this._sfx('check', { delay: settle + 60 });
        }
    }

    // ── Confronto fra due render ─────────────────────────────────────────────

    _diff(prev, next) {
        const moved = [];
        const evolved = [];
        const conversions = [];
        let removed = [];
        let added = [];

        for (const [id, a] of prev) {
            const b = next.get(id);
            if (!b) { removed.push(a); continue; }
            const didMove = !samePos(a, b);
            if (didMove) moved.push({ from: a, to: b });
            if (a.type !== b.type) evolved.push({ from: a, to: b, moved: didMove });
        }
        for (const [id, b] of next) if (!prev.has(id)) added.push(b);

        // Un pezzo sparito e uno comparso possono essere lo stesso pezzo che si
        // è trasformato (evoluzione con nuovo id) o una vittima zombificata.
        for (const r of [...removed]) {
            if (r.type === 'SGUSCIO' && r.timer > 0) continue; // scudo temporaneo che scade
            let a = added.find(x => samePos(x, r) && !(x.type === 'SGUSCIO' && x.timer > 0));
            if (a && a.player === r.player) {
                evolved.push({ from: r, to: a, moved: false });
            } else if (a) {
                conversions.push({ victim: r, born: a });
            } else {
                a = added.find(x => x.player === r.player && (EVOLVES_TO[r.type] || []).includes(x.type));
                if (!a) continue;
                evolved.push({ from: r, to: a, moved: true });
                moved.push({ from: r, to: a });
            }
            removed = removed.filter(x => x !== r);
            added = added.filter(x => x !== a);
        }

        const total = moved.length + removed.length + added.length + evolved.length + conversions.length;
        return { moved, evolved, conversions, removed, added, total };
    }

    _play(diff, phase) {
        const next = this.last;
        const gen = this.gen;
        let end = 0;

        const movers = diff.moved.map(m => {
            const capture = diff.removed.some(v => samePos(v, m.to));
            const duration = this._animateMove(m, capture);
            this._arrow(m.from, m.to, m.to.player, duration);
            end = Math.max(end, duration);
            return { ...m, duration };
        });
        if (movers.length) this._sfx('move');
        const moverAt = (pos) => movers.find(m => samePos(m.to, pos));
        const strikes = new Map();
        const strike = (actor, victim, delay) => {
            if (!actor) return;
            if (!strikes.has(actor.id)) strikes.set(actor.id, { actor, victims: [], delay });
            strikes.get(actor.id).victims.push(victim);
        };

        for (const v of diff.removed) {
            if (v.type === 'SGUSCIO' && v.timer > 0) {
                this._expire(v, 120);
                continue;
            }
            const lander = moverAt(v);
            if (lander) {
                const style = strikeOf(lander.to.type);
                const impact = lander.duration * (style === 'zap' ? 0.35 : 0.62);
                if (style === 'zap') this._zap(lander.from, v, 40);
                this._capture(v, impact, { attacker: lander.to, from: lander.from, style, gen });
                end = Math.max(end, impact + 1200);
                continue;
            }
            const passer = movers.find(m => onPath(m.from, m.to, v));
            if (passer) {
                // Il movimento rallenta verso la fine: quando passa di qui?
                const along = chebyshev(passer.from, v) / Math.max(1, chebyshev(passer.from, passer.to));
                const t = passer.duration * (1 - Math.pow(1 - along, 0.4));
                this._capture(v, t, { attacker: passer.to, from: passer.from, style: 'crush', gen });
                end = Math.max(end, t + 1200);
                continue;
            }
            // Cattura "a distanza" (abilità): chi l'ha fatta colpisce da dov'è.
            const actor = this._nearestEnemy(next, v);
            const actorMove = actor && movers.find(m => m.to.id === actor.id);
            const t0 = actorMove ? actorMove.duration : 0;
            strike(actor, v, t0);
            this._capture(v, t0 + 260, { attacker: actor, style: actor ? strikeOf(actor.type) : 'bite', gen, ranged: true });
            end = Math.max(end, t0 + 1400);
        }

        const born = new Set(diff.conversions.map(c => c.born.id));
        diff.conversions.forEach((c, i) => {
            strike(this._nearestEnemy(next, c.victim, c.born.player, born), c.victim, 0);
            this._convert(c.victim, c.born, 260, i === 0, gen);
            end = Math.max(end, 1500);
        });
        if (strikes.size || diff.conversions.length) this._sfx('ability');

        // Chi ha colpito più vittime insieme fa un gesto solo, verso il loro centro.
        for (const { actor, victims, delay } of strikes.values())
            this._strike(actor, victims, delay);

        for (const e of diff.evolved) {
            const mover = movers.find(m => m.to.id === e.to.id);
            const t = (mover ? mover.duration : 0) + 40;
            this._evolve(e.to, t);
            end = Math.max(end, t + 900);
        }

        const dropSpots = movers.map(m => m.from);
        for (const a of diff.added) {
            if (phase === SETUP) this._stamp(a);
            else if (a.type === 'SGUSCIO' && a.timer > 0) this._shieldUp(a, end * 0.5);
            else if (dropSpots.some(p => samePos(p, a))) this._drop(a, 140);
            else this._appear(a, Math.max(120, end * 0.7));
            end = Math.max(end, 700);
        }
        if (diff.added.length) this._sfx('place');

        this.busyUntil = performance.now() + end + 200;
        return end;
    }

    // Animazioni spente: solo i segni che restano (freccia e residui), fermi.
    _staticMarks(diff, next) {
        for (const m of diff.moved) this._arrow(m.from, m.to, m.to.player, 0);
        for (const v of diff.removed) {
            if (v.type === 'SGUSCIO' && v.timer > 0) continue;
            this._residue(v, this.gen, { still: true });
        }
        for (const c of diff.conversions) this._residue(c.victim, this.gen, { still: true, zombie: true });
        void next;
    }

    // Indietro: si torna com'era, senza catture né suoni. Chi si era mosso
    // torna al suo posto, chi non c'era più ricompare, chi era arrivato dopo
    // sbiadisce e basta: nessun residuo.
    _rewind(diff) {
        let end = 0;
        for (const m of diff.moved) end = Math.max(end, this._slideBack(m));
        const fadeIn = p => {
            const token = this._pieceEl(p.id)?.querySelector('.token');
            token?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out', fill: 'backwards' });
        };
        const fadeOut = p => {
            const g = this._ghost(p, this.under);
            g.piece.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease-in', fill: 'forwards' })
                .finished.then(() => g.cell.remove()).catch(() => g.cell.remove());
        };
        diff.added.forEach(fadeIn);
        diff.removed.forEach(fadeOut);
        diff.conversions.forEach(c => { fadeOut(c.victim); fadeIn(c.born); });
        diff.evolved.forEach(e => fadeIn(e.to));
        this.busyUntil = performance.now() + Math.max(end, 320) + 200;
    }

    // Uno spostamento semplice, senza gesti: per tornare indietro.
    _slideBack(m) {
        const el = this._pieceEl(m.to.id);
        const a = this._square(m.from)?.getBoundingClientRect();
        const b = this._square(m.to)?.getBoundingClientRect();
        if (!el || !a || !b) return 0;
        const duration = 280;
        el.animate([
            { transform: `translate(${(a.left - b.left).toFixed(1)}px, ${(a.top - b.top).toFixed(1)}px)` },
            { transform: 'none' },
        ], { duration, easing: 'cubic-bezier(.3,.7,.3,1)' });
        return duration;
    }

    // Partita appena caricata: la freccia e i residui dell'ultima mossa dalla storia.
    _restoreLastMove(history, current) {
        if (!Array.isArray(history) || history.length < 2) return;
        const a = snapshot(history[history.length - 2]?.pieces);
        const b = snapshot(history[history.length - 1]?.pieces);
        if (!a.size || !b.size) return;
        const diff = this._diff(a, b);
        if (!diff.total || diff.total > MAX_CHANGES) return;
        // la storia è indietro rispetto a ciò che si vede? allora niente segni
        for (const m of diff.moved) {
            const now = current.get(m.to.id);
            if (!now || !samePos(now, m.to)) return;
        }
        this._staticMarks(diff, b);
    }

    // ── Movimento ────────────────────────────────────────────────────────────

    _animateMove(m, isCapture) {
        const el = this._pieceEl(m.to.id);
        const fromSq = this._square(m.from);
        const toSq = this._square(m.to);
        if (!el || !fromSq || !toSq) return 0;

        const a = fromSq.getBoundingClientRect();
        const b = toSq.getBoundingClientRect();
        const dx = a.left - b.left;
        const dy = a.top - b.top;
        const size = b.width || 40;
        const len = Math.hypot(dx, dy) || 1;
        const ux = -dx / len, uy = -dy / len; // direzione del movimento sullo schermo
        const d = chebyshev(m.from, m.to);
        const kind = motionOf(m.from.type);
        const token = el.querySelector('.token');
        const body = animOf(token);
        const t = (x, y, extra = '') => `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) ${extra}`;

        let duration = Math.min(620, 260 + 60 * d);
        let frames;
        let easing = 'cubic-bezier(.25,.8,.3,1)';

        if (kind === 'hop') {
            // rincorsa ferma sulla casa di partenza, poi il salto ad arco
            const h = size * (0.35 + 0.12 * Math.min(d, 4));
            frames = [{ offset: 0, transform: t(dx, dy) }, { offset: 0.16, transform: t(dx, dy) }];
            for (let i = 1; i <= 10; i++) {
                const s = i / 10;
                const lift = 4 * s * (1 - s);
                frames.push({ offset: 0.16 + 0.84 * s, transform: t(dx * (1 - s), dy * (1 - s) - h * lift) });
            }
            duration += 160;
            easing = 'linear';
            body?.animate([
                { offset: 0, transform: 'scale(1,1)' },
                { offset: 0.14, transform: 'scale(1.14,.82)' },
                { offset: 0.3, transform: 'scale(.9,1.14)' },
                { offset: 0.75, transform: 'scale(1,1)' },
                { offset: 1, transform: 'scale(1,1)' },
            ], { duration });
            rotate(partsOf(token, '.leg-a'), [0, 18, -6, 0], { duration });
            rotate(partsOf(token, '.leg-b'), [0, -18, 6, 0], { duration });
            rotate(partsOf(token, '.arm-l'), [0, 36, 36, 0], { duration });
            rotate(partsOf(token, '.arm-r'), [0, -36, -36, 0], { duration });
            rotate(partsOf(token, '.wing'), [0, -24, 8, -24, 8, -20, 0], { duration });
        } else if (kind === 'charge') {
            frames = [
                { offset: 0, transform: t(dx, dy) },
                { offset: 0.22, transform: t(dx - ux * size * 0.14, dy - uy * size * 0.14, 'scale(1.06, .94)') },
                { offset: 0.84, transform: t(ux * size * 0.08, uy * size * 0.08) },
                { offset: 1, transform: t(0, 0) },
            ];
            duration += 120;
            easing = 'ease-in-out';
            this._paddle(token, duration, 0.11);
        } else {
            frames = [{ transform: t(dx, dy) }, { transform: t(0, 0) }];
            if (kind === 'glide') easing = 'cubic-bezier(.65,0,.25,1)';
        }

        el.classList.add('is-moving');
        const anim = el.animate(frames, { duration, easing });
        anim.finished.then(() => {
            el.classList.remove('is-moving');
            this._squash(body);
        }).catch(() => {});

        if (kind === 'roll') {
            const turns = Math.max(1, Math.round(d / 2)) * (ux + uy >= 0 ? 1 : -1);
            body?.animate([{ transform: 'rotate(0deg)' }, { transform: `rotate(${turns * 360}deg)` }], { duration, easing });
        } else if (kind === 'scuttle') {
            this._paddle(token, duration, 0.12);
            body?.animate([0, -5, 4, -4, 3, 0].map(r => ({ transform: `rotate(${r}deg)` })), { duration, easing: 'linear' });
        } else if (kind === 'glide') {
            const lean = Math.sign(ux) * 7;
            const buzz = [0, 1.6, -1.6, 0].map(x => ({ transform: `translateX(${x}%) rotate(${lean}deg)` }));
            body?.animate(buzz, { duration: 80, iterations: Math.max(1, Math.round(duration / 80)) });
            partsOf(token, '.wave').forEach(w => w.animate([{ opacity: 1 }, { offset: 0.15, opacity: 0.15 }, { offset: 0.85, opacity: 0.15 }, { opacity: 1 }], { duration }));
        } else if (kind === 'slide') {
            const lean = Math.sign(ux) * 6;
            body?.animate([{ transform: 'rotate(0)' }, { offset: 0.3, transform: `rotate(${lean}deg)` }, { offset: 0.8, transform: `rotate(${-lean / 2}deg)` }, { transform: 'rotate(0)' }], { duration });
            if (partsOf(token, '.leg-a').length) this._paddle(token, duration, 0.14);
        }
        void isCapture;
        return duration;
    }

    // Zampe che remano, in due gruppi alterni.
    _paddle(token, duration, step) {
        const n = Math.max(2, Math.round(duration / 1000 / step));
        const swing = s => Array.from({ length: n + 1 }, (_, i) => (i === 0 || i === n ? 0 : (i % 2 ? 16 : -16) * s));
        rotate(partsOf(token, '.leg-a'), swing(1), { duration });
        rotate(partsOf(token, '.leg-b'), swing(-1), { duration });
    }

    _squash(body) {
        body?.animate([
            { transform: 'scale(1.12, .88)' },
            { offset: 0.6, transform: 'scale(.97, 1.03)' },
            { transform: 'none' },
        ], { duration: 220, easing: 'ease-out' });
    }

    // Un colpo a distanza (abilità): falci, raggio o spinta, verso le vittime.
    _strike(actor, targets, delay) {
        const el = this._pieceEl(actor.id);
        const token = el?.querySelector('.token');
        const a = this._square(actor)?.getBoundingClientRect();
        const rects = targets.map(t => this._square(t)?.getBoundingClientRect()).filter(Boolean);
        if (!token || !a || !rects.length) return;
        const style = strikeOf(actor.type);
        if (style === 'zap') {
            targets.forEach((v, i) => this._zap(actor, v, delay + i * 60));
            partsOf(token, '.glow').forEach(g => g.animate([{ opacity: 0 }, { opacity: 0.8 }, { opacity: 0 }], { duration: 600, delay }));
            return;
        }
        if (style === 'slash' && token.querySelector('.arm-l, .arm-r')) {
            const opts = { duration: 520, delay, easing: 'ease-in-out' };
            rotate(partsOf(token, '.arm-l'), [0, 50, -36, 0], opts);
            rotate(partsOf(token, '.arm-r'), [0, -50, 36, 0], opts);
            targets.forEach(v => setTimeout(() => this._slash(v, actor.player), delay + 200));
        }
        const dx = rects.reduce((sum, r) => sum + r.left, 0) / rects.length - a.left;
        const dy = rects.reduce((sum, r) => sum + r.top, 0) / rects.length - a.top;
        const len = Math.hypot(dx, dy) || 1;
        const reach = Math.min(len * 0.35, a.width * 0.3);
        animOf(token)?.animate([
            { transform: 'none' },
            { offset: 0.35, transform: `translate(${(-dx / len) * reach * 0.25}px, ${(-dy / len) * reach * 0.25}px)` },
            { offset: 0.6, transform: `translate(${(dx / len) * reach}px, ${(dy / len) * reach}px) scale(1.08)` },
            { transform: 'none' },
        ], { duration: 420, delay, easing: 'ease-in-out' });
    }

    // ── Catture: chi attacca colpisce, chi è preso reagisce, poi viene cancellato ──

    _capture(victim, delay, { attacker = null, from = null, style = 'bite', gen = this.gen, ranged = false } = {}) {
        // La vittima resta sotto ai pezzi: chi arriva ci passa sopra.
        const g = this._ghost(victim, this.under);
        const token = g.token;
        g.cell.classList.add('fx-victim');

        // si spaventa appena vede arrivare l'attaccante
        animOf(token)?.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-8%)' }, { transform: 'translateY(0)' }], { duration: 240, easing: 'ease-out' });

        setTimeout(() => {
            const atk = attacker ? this._pieceEl(attacker.id)?.querySelector('.token') : null;
            if (!ranged && atk) this._impact(atk, style, victim, from);
            this._sfx('capture');
            const react = this._die(g, victim, style);
            setTimeout(() => this._erase(g, victim, gen), react);
        }, delay);
    }

    // Il gesto di chi attacca, nel momento in cui arriva sulla vittima.
    _impact(token, style, victim, from) {
        const body = animOf(token);
        if (style === 'stomp') {
            body?.animate([
                { transform: 'translateY(0) scale(1.15,.82)' },
                { offset: 0.45, transform: 'translateY(-24%) scale(.95,1.06)' },
                { offset: 0.85, transform: 'translateY(0) scale(1.1,.9)' },
                { transform: 'none' },
            ], { duration: 480 });
        } else if (style === 'slash') {
            rotate(partsOf(token, '.arm-l'), [40, -34, 0], { duration: 360 });
            rotate(partsOf(token, '.arm-r'), [-40, 34, 0], { duration: 360 });
            this._slash(victim, token.classList.contains(BLACK) ? BLACK : WHITE);
        } else if (style === 'bite' && from) {
            const kx = Math.sign(victim.x - from.x) * 10, ky = Math.sign(victim.y - from.y) * 10;
            body?.animate([{ transform: 'none' }, { offset: 0.4, transform: `translate(${kx}%, ${ky}%)` }, { transform: 'none' }], { duration: 300 });
            rotate(partsOf(token, '.head'), [0, 12, 0], { duration: 300 });
        }
    }

    // La reazione di chi viene preso. Restituisce quanto dura.
    _die(g, victim, style) {
        const token = g.token;
        const body = animOf(token);
        if (style === 'stomp' || style === 'crush') {
            token.classList.add('is-dead');
            body?.animate([{ transform: 'scale(1,1)' }, { transform: 'scale(1.3,.45)' }], { duration: 120, fill: 'forwards' });
            return 360;
        }
        const kind = deathOf(victim.type);
        if (kind === 'crack') {
            token.classList.add('is-cracked');
            body?.animate([0, 3, -3, 2, -1, 0].map(x => ({ transform: `translateX(${x}%)` })), { duration: 280 });
            body?.animate([{ transform: 'scale(1,1)' }, { transform: 'scale(1.1,.7)' }], { duration: 260, delay: 280, easing: 'ease-in', fill: 'forwards' });
            return 560;
        }
        token.classList.add('is-dead');
        if (kind === 'short') {
            this._sparks(victim);
            body?.animate([0, 5, -5, 4, -4, 2, 0].map(x => ({ transform: `translateX(${x}%) rotate(${x / 2}deg)` })), { duration: 420 });
            return 440;
        }
        if (kind === 'jump') {
            body?.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-18%) scale(.95,1.08)' }, { transform: 'translateY(0) scale(1.12,.84)' }], { duration: 340, fill: 'forwards' });
            return 360;
        }
        // topple (classici) e fall (insetti): cadono di lato
        const side = Math.random() < 0.5 ? -1 : 1;
        rotate(partsOf(token, '.arm-l'), [0, 34], { duration: 300, fill: 'forwards' });
        rotate(partsOf(token, '.arm-r'), [0, -34], { duration: 300, fill: 'forwards' });
        if (kind === 'fall') this._paddle(token, 560, 0.08);
        body?.animate([
            { transform: 'rotate(0)' },
            { offset: 0.3, transform: `rotate(${-10 * side}deg)` },
            { transform: `rotate(${88 * side}deg) translateY(4%)` },
        ], { duration: 540, easing: 'cubic-bezier(.5,0,.8,.6)', fill: 'forwards' });
        return 560;
    }

    // Cancellato: sul Quaderno la gomma lascia l'ombra della penna, sulla
    // Lavagna il cancellino spalma il gesso. Il residuo resta fino alla mossa dopo.
    _erase(g, victim, gen) {
        const token = g.token;
        const art = token.querySelector('.token__art');
        const body = animOf(token);
        this._sfx('erase');
        let done;
        if (!isChalk()) {
            this._crumbs(victim, 7);
            body?.animate([0, 4, -4, 4, -3, 3, 0].map(x => ({ transform: `translateX(${x}%)` })), { duration: 560, composite: 'add' });
            done = art?.animate([{ opacity: 1 }, { opacity: cssNumber('--ghost-alpha', 0.28) }], { duration: 560, easing: 'ease-in', fill: 'forwards' });
        } else {
            const smudge = document.createElement('div');
            smudge.className = `fx-smudge ${victim.player === BLACK ? BLACK : WHITE}`;
            g.cell.prepend(smudge);
            smudge.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 520, fill: 'forwards' });
            body?.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(24%)' }], { duration: 520, composite: 'add', fill: 'forwards' });
            done = art?.animate([{ opacity: 1, filter: 'blur(0px)' }, { opacity: 0, filter: 'blur(6px)' }], { duration: 520, fill: 'forwards' });
        }
        const keep = () => {
            if (gen !== this.gen || !g.cell.isConnected) { g.cell.remove(); return; }
            g.cell.classList.add('fx-residue');
            this.marks.push(g.cell);
        };
        (done?.finished || Promise.resolve()).then(keep, keep);
    }

    // Residuo senza animazione (caricamento o animazioni spente).
    _residue(victim, gen, { zombie = false } = {}) {
        const g = this._ghost(victim, this.under);
        g.cell.classList.add('fx-victim', 'fx-residue');
        g.token.classList.add(deathOf(victim.type) === 'crack' ? 'is-cracked' : 'is-dead');
        if (isChalk()) {
            const smudge = document.createElement('div');
            smudge.className = `fx-smudge ${victim.player === BLACK ? BLACK : WHITE}${zombie ? ' is-zombie' : ''}`;
            g.cell.prepend(smudge);
            g.token.style.opacity = '0';
        } else {
            g.token.classList.add('is-ghost');
        }
        if (gen === this.gen) this.marks.push(g.cell);
        else g.cell.remove();
    }

    _expire(p, delay) {
        const g = this._ghost(p, this.under, 'is-temporary');
        g.piece.animate([
            { opacity: 0.6, transform: 'none' },
            { opacity: 0, transform: 'scale(.6) rotate(-20deg)' },
        ], { duration: 320, delay, fill: 'forwards', easing: 'ease-in' })
            .finished.then(() => g.cell.remove()).catch(() => g.cell.remove());
    }

    _convert(victim, born, delay, withNote, gen) {
        // la vittima muore come le altre, poi al suo posto viene disegnato il nato
        this._capture(victim, delay, { style: 'slash', gen, ranged: true });
        const token = this._pieceEl(born.id)?.querySelector('.token');
        if (token) {
            token.style.visibility = 'hidden';
            setTimeout(() => {
                token.style.visibility = '';
                drawIn(token, { duration: 520 });
                this._squash(animOf(token));
            }, delay + 900);
        }
        if (withNote) setTimeout(() => this._note(born, 'zombi!', 'zombie'), delay + 1000);
    }

    // ── Comparse ─────────────────────────────────────────────────────────────

    _stamp(p) {
        const token = this._pieceEl(p.id)?.querySelector('.token');
        if (!token) return;
        drawIn(token, { duration: 600 }).then(() => this._squash(animOf(token)));
        setTimeout(() => this._inkTicks(p), 420);
    }

    _drop(p, delay) {
        const token = this._pieceEl(p.id)?.querySelector('.token');
        if (token) drawIn(token, { duration: 420, delay });
    }

    _shieldUp(p, delay) {
        const token = this._pieceEl(p.id)?.querySelector('.token');
        if (token) drawIn(token, { duration: 380, delay });
    }

    _appear(p, delay) {
        const token = this._pieceEl(p.id)?.querySelector('.token');
        if (token) drawIn(token, { duration: 560, delay });
    }

    _evolve(p, delay) {
        const token = this._pieceEl(p.id)?.querySelector('.token');
        if (token) {
            // il pezzo nuovo viene ridisegnato sopra, tratto per tratto
            drawIn(token, { duration: 620, delay });
            animOf(token)?.animate([
                { transform: 'scale(.85)' },
                { offset: 0.55, transform: 'scale(1.18)' },
                { transform: 'none' },
            ], { duration: 760, delay, fill: 'backwards', easing: 'ease-out' });
        }
        setTimeout(() => {
            this._burst(p);
            this._note(p, 'evolve!', 'evolve');
            this._sfx('ability');
        }, delay + 380);
    }

    _intro(next) {
        const list = [...next.values()].sort((a, b) => (a.y - b.y) || (a.x - b.x));
        const step = Math.min(30, 900 / Math.max(1, list.length));
        list.forEach((p, i) => {
            const token = this._pieceEl(p.id)?.querySelector('.token');
            if (token) drawIn(token, { duration: 520, delay: 60 + i * step });
        });
        this.busyUntil = performance.now() + 60 + list.length * step + 700;
    }

    // ── Segni ───────────────────────────────────────────────────────────────

    // Freccia dell'ultima mossa: dritta se in linea, ad arco nei salti o
    // quando passerebbe sopra un altro pezzo. Resta fino alla mossa dopo.
    _arrow(from, to, player, duration) {
        const svg = this.under?.querySelector('svg.fx-trails');
        if (!svg) return;
        const x0 = (from.x + 0.5) * U, y0 = (from.y + 0.5) * U, x1 = (to.x + 0.5) * U, y1 = (to.y + 0.5) * U;
        const len = Math.hypot(x1 - x0, y1 - y0) || 1;
        const ux = (x1 - x0) / len, uy = (y1 - y0) / len;
        const nx = -uy, ny = ux;
        let jumps = false;
        if (aligned(from, to)) {
            for (const p of this.last?.values() || []) if (onPath(from, to, p)) { jumps = true; break; }
        }
        const curved = !aligned(from, to) || jumps;
        const side = ((from.x * 7 + from.y * 3 + to.x) % 2) ? 1 : -1;
        const bend = curved ? Math.min(38, len * 0.22) * side : 0;
        const sx = x0 + ux * 15, sy = y0 + uy * 15;
        const ex = x1 - ux * 36 + nx * bend * 0.35, ey = y1 - uy * 36 + ny * bend * 0.35;
        const cx = (sx + ex) / 2 + nx * bend * 1.6, cy = (sy + ey) / 2 + ny * bend * 1.6;
        const r = v => v.toFixed(1);

        const g = svgEl('g', { class: `fx-trail ${player === BLACK ? BLACK : WHITE}` });
        const dot = svgEl('path', { d: `M${r(x0 - 6)} ${r(y0)} a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0`, pathLength: '1' });
        const line = svgEl('path', { d: `M${r(sx)} ${r(sy)} Q${r(cx)} ${r(cy)} ${r(ex)} ${r(ey)}`, pathLength: '1' });
        const second = svgEl('path', { class: 'fx-trail__second', d: `M${r(sx + nx * 2)} ${r(sy + ny * 2)} Q${r(cx + nx * 3)} ${r(cy + ny * 3)} ${r(ex + nx * 1.5)} ${r(ey + ny * 1.5)}`, pathLength: '1' });
        const tl = Math.hypot(ex - cx, ey - cy) || 1, tx = (ex - cx) / tl, ty = (ey - cy) / tl;
        const heads = [1, -1].map(s => {
            const ang = 0.5 * s, l = 18;
            const wx = -tx * Math.cos(ang) + ty * Math.sin(ang), wy = -tx * Math.sin(ang) - ty * Math.cos(ang);
            return svgEl('path', { d: `M${r(ex + wx * l)} ${r(ey + wy * l)} L${r(ex)} ${r(ey)}`, pathLength: '1' });
        });
        g.append(dot, line, second, ...heads);
        svg.appendChild(g);
        this.marks.push(g);

        if (duration > 0) {
            const draw = (el, delay, dur) => el.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: dur, delay, easing: 'ease-out', fill: 'backwards' });
            draw(dot, 0, 120);
            draw(line, 80, duration * 0.9);
            draw(second, 80 + duration * 0.25, duration * 0.75);
            heads.forEach((h, i) => draw(h, duration * 0.9 + i * 80, 110));
            g.animate([{ opacity: 1 }, { offset: 0.6, opacity: 1 }, { opacity: cssNumber('--trail-rest', 0.55) }], { duration: duration + 1600, fill: 'forwards' });
        } else {
            g.style.opacity = String(cssNumber('--trail-rest', 0.55));
        }
    }

    _clearMarks() {
        this.gen++;
        const old = this.marks;
        this.marks = [];
        old.forEach(el => {
            el.animate([{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }], { duration: 320, fill: 'forwards' })
                .finished.then(() => el.remove()).catch(() => el.remove());
        });
    }

    _zap(from, victim, delay) {
        const svg = this._fxSvg();
        if (!svg) return;
        const A = { x: (from.x + 0.5) * U, y: (from.y + 0.35) * U }, B = { x: (victim.x + 0.5) * U, y: (victim.y + 0.5) * U };
        const len = Math.hypot(B.x - A.x, B.y - A.y) || 1;
        const nx = -(B.y - A.y) / len, ny = (B.x - A.x) / len;
        let d = `M${A.x.toFixed(1)} ${A.y.toFixed(1)}`;
        const steps = Math.max(4, Math.round(len / 20));
        for (let i = 1; i < steps; i++) {
            const t = i / steps, o = (i % 2 ? 9 : -9);
            d += ` L${(A.x + (B.x - A.x) * t + nx * o).toFixed(1)} ${(A.y + (B.y - A.y) * t + ny * o).toFixed(1)}`;
        }
        d += ` L${B.x.toFixed(1)} ${B.y.toFixed(1)}`;
        const ray = svgEl('path', { class: 'fx-zap', d, pathLength: '1' });
        svg.appendChild(ray);
        ray.animate([{ strokeDashoffset: 1, opacity: 1 }, { offset: 0.3, strokeDashoffset: 0, opacity: 1 }, { offset: 0.5, opacity: 0.2 }, { offset: 0.7, opacity: 1 }, { strokeDashoffset: 0, opacity: 0 }], { duration: 520, delay, fill: 'both' })
            .finished.then(() => ray.remove()).catch(() => ray.remove());
    }

    _slash(pos, player) {
        const svg = this._fxSvg();
        if (!svg) return;
        const cx = (pos.x + 0.5) * U, cy = (pos.y + 0.5) * U;
        [[-32, -24, 0, -6, 30, 30], [-26, -34, 6, -12, 34, 20]].forEach(([ax, ay, qx, qy, bx, by], i) => {
            const p = svgEl('path', {
                class: `fx-slash ${player === BLACK ? BLACK : WHITE}`,
                d: `M${cx + ax} ${cy + ay} Q${cx + qx} ${cy + qy} ${cx + bx} ${cy + by}`,
                pathLength: '1',
            });
            svg.appendChild(p);
            p.animate([{ strokeDashoffset: 1, opacity: 1 }, { offset: 0.35, strokeDashoffset: 0, opacity: 1 }, { strokeDashoffset: 0, opacity: 0 }], { duration: 650, delay: i * 70, fill: 'both' })
                .finished.then(() => p.remove()).catch(() => p.remove());
        });
    }

    _sparks(pos) {
        const svg = this._fxSvg();
        if (!svg) return;
        [[-30, -28], [32, -20], [-26, 24], [30, 26]].forEach(([dx, dy], i) => {
            const x = (pos.x + 0.5) * U + dx, y = (pos.y + 0.5) * U + dy, s = Math.sign(dx) * 6;
            const p = svgEl('path', { class: 'fx-spark', d: `M${x} ${y} l${s} -6 l${-s / 2} 6 l${s} -6` });
            svg.appendChild(p);
            p.animate([{ opacity: 0 }, { opacity: 1 }, { opacity: 0 }, { opacity: 1 }, { opacity: 0 }], { duration: 420, delay: i * 60, fill: 'both' })
                .finished.then(() => p.remove()).catch(() => p.remove());
        });
    }

    _crumbs(p, count) {
        const cell = this._cell(p, this.over);
        for (let i = 0; i < count; i++) {
            const c = document.createElement('span');
            c.className = 'fx-crumb';
            cell.appendChild(c);
            const angle = rand(0.2, Math.PI - 0.2);
            const r = rand(35, 70);
            c.animate([
                { transform: 'translate(-50%, -50%) scale(1)', opacity: 0.9 },
                { transform: `translate(calc(-50% + ${Math.cos(angle) * r}%), calc(-50% + ${Math.sin(angle) * r}%)) rotate(${rand(-180, 180)}deg) scale(.5)`, opacity: 0 },
            ], { duration: rand(520, 760), delay: rand(0, 200), easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'both' });
        }
        setTimeout(() => cell.remove(), 1000);
    }

    _inkTicks(p) {
        const cell = this._cell(p, this.over);
        const svg = svgEl('svg', { class: 'fx-ticks', viewBox: '-50 -50 100 100' });
        for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2 + rand(-0.25, 0.25);
            const r0 = 52, r1 = 64 + rand(0, 8);
            svg.appendChild(svgEl('line', {
                x1: Math.cos(a) * r0, y1: Math.sin(a) * r0,
                x2: Math.cos(a) * r1, y2: Math.sin(a) * r1,
            }));
        }
        cell.appendChild(svg);
        svg.animate([{ opacity: 1, transform: 'scale(.8)' }, { opacity: 0, transform: 'scale(1.15)' }], { duration: 420, fill: 'forwards' })
            .finished.then(() => cell.remove()).catch(() => cell.remove());
    }

    _burst(p) {
        const cell = this._cell(p, this.over);
        const svg = svgEl('svg', { class: 'fx-burst', viewBox: '-50 -50 100 100' });
        for (let i = 0; i < 10; i++) {
            const a = (i / 10) * Math.PI * 2;
            const r0 = 50, r1 = 70 + (i % 2) * 12;
            svg.appendChild(svgEl('line', {
                x1: Math.cos(a) * r0, y1: Math.sin(a) * r0,
                x2: Math.cos(a) * r1, y2: Math.sin(a) * r1, pathLength: '1',
            }));
        }
        cell.appendChild(svg);
        svg.querySelectorAll('line').forEach((l, i) => {
            l.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 260, delay: i * 18, fill: 'backwards' });
        });
        svg.animate([{ opacity: 1 }, { offset: 0.6, opacity: 1 }, { opacity: 0 }], { duration: 900, fill: 'forwards' })
            .finished.then(() => cell.remove()).catch(() => cell.remove());
    }

    _note(p, text, variant = '') {
        if (!this.over) return;
        const cell = this._cell(p, this.over);
        const note = document.createElement('span');
        note.className = `fx-note ${variant ? `fx-note--${variant}` : ''}`;
        note.textContent = text;
        cell.appendChild(note);
        note.animate([
            { opacity: 0, transform: 'translate(-50%, 10%) rotate(-8deg) scale(.8)' },
            { offset: 0.2, opacity: 1, transform: 'translate(-50%, -20%) rotate(-8deg) scale(1)' },
            { offset: 0.8, opacity: 1, transform: 'translate(-50%, -45%) rotate(-6deg)' },
            { opacity: 0, transform: 'translate(-50%, -70%) rotate(-6deg)' },
        ], { duration: 1500, easing: 'ease-out', fill: 'forwards' })
            .finished.then(() => cell.remove()).catch(() => cell.remove());
    }

    _checkMark(king) {
        this._note(king, 'scacco!', 'check');
        const token = this._pieceEl(king.id)?.querySelector('.token');
        blink(token);
        animOf(token)?.animate([
            { transform: 'none' },
            { offset: 0.2, transform: 'rotate(-10deg) scale(1.08)' },
            { offset: 0.4, transform: 'rotate(8deg)' },
            { offset: 0.6, transform: 'rotate(-6deg)' },
            { offset: 0.8, transform: 'rotate(4deg)' },
            { transform: 'none' },
        ], { duration: 600, easing: 'ease-in-out' });
    }

    // ── A riposo: ogni tanto un pezzo sbatte gli occhi o fa un gesto ─────────

    _scheduleIdle() {
        clearTimeout(this._idleTimer);
        if (this.stopped) return;
        this._idleTimer = setTimeout(() => this._idleTick(), rand(1500, 3200));
    }

    _idleTick() {
        try {
            if (fxEnabled() && !document.hidden && this.board.offsetParent !== null && performance.now() > this.busyUntil) {
                const tokens = [...this.board.querySelectorAll('.piece .token')]
                    .filter(t => !t.dataset.idle && !t.closest('.square.selected') && !t.closest('.is-moving'));
                if (tokens.length) {
                    const token = pick(tokens);
                    token.dataset.idle = '1';
                    if (!(token.querySelector('.eye') && Math.random() < 0.55 && blink(token)))
                        GESTURES[gestureFor(token)]?.(token);
                    setTimeout(() => { delete token.dataset.idle; }, 1500);
                }
            }
        } finally {
            this._scheduleIdle();
        }
    }

    // ── Case cariche: ogni tanto chi carica trasmette ────────────────────────

    _scheduleCharge() {
        clearTimeout(this._chargeTimer);
        if (this.stopped) return;
        this._chargeTimer = setTimeout(() => this._chargeTick(), rand(9000, 14000));
    }

    // Le onde e la luce di chi carica pulsano, poi tutti i fulmini tremolano,
    // prima i più vicini (data-d è la distanza da chi carica la casa).
    _chargeTick() {
        try {
            const marks = [...this.board.querySelectorAll('.square > .charge-mark')];
            if (marks.length && fxEnabled() && !document.hidden && this.board.offsetParent !== null && performance.now() > this.busyUntil) {
                this.board.querySelectorAll('.piece.is-charger .token').forEach(t => {
                    GESTURES.waves(t);
                    partsOf(t, '.glow').forEach(g => g.animate([{ opacity: 0 }, { opacity: 0.6 }, { opacity: 0 }], { duration: 800 }));
                });
                marks.forEach(m => flicker(m, 220 + (Number(m.dataset.d) || 1) * 120));
            }
        } finally {
            this._scheduleCharge();
        }
    }

    // ── Utilità DOM ──────────────────────────────────────────────────────────

    _ensureLayers() {
        if (!this.under || this.under.parentNode !== this.board) {
            this.under = document.createElement('div');
            this.under.className = 'fx-layer fx-under';
            this.under.appendChild(svgEl('svg', {
                class: 'fx-trails',
                viewBox: `0 0 ${this.cols * U} ${this.rows * U}`,
                preserveAspectRatio: 'none',
            }));
            this.board.appendChild(this.under);
            this.marks = [];
        }
        if (!this.over || this.over.parentNode !== this.board) {
            this.over = document.createElement('div');
            this.over.className = 'fx-layer fx-over';
            this.over.appendChild(svgEl('svg', {
                class: 'fx-strokes',
                viewBox: `0 0 ${this.cols * U} ${this.rows * U}`,
                preserveAspectRatio: 'none',
            }));
            this.board.appendChild(this.over);
        }
    }

    _fxSvg() {
        return this.over?.querySelector('svg.fx-strokes') || null;
    }

    _pieceEl(id) {
        return this.board.querySelector(`.piece[data-id="${id}"]`);
    }

    _square(pos) {
        return this.board.querySelector(`.square[data-x="${pos.x}"][data-y="${pos.y}"]`);
    }

    // Una cella dei livelli d'effetto, sovrapposta alla casella (x, y).
    _cell(pos, layer) {
        const cell = document.createElement('div');
        cell.className = 'fx-cell';
        cell.style.left = `${(pos.x / this.cols) * 100}%`;
        cell.style.top = `${(pos.y / this.rows) * 100}%`;
        cell.style.width = `${100 / this.cols}%`;
        cell.style.height = `${100 / this.rows}%`;
        layer.appendChild(cell);
        return cell;
    }

    // Copia di un pezzo che non c'è più, per animarne l'uscita di scena.
    // Stesso seme del pezzo vero: è lo stesso identico disegno.
    _ghost(p, layer, extraClass = '') {
        const cell = this._cell(p, layer);
        const piece = document.createElement('div');
        piece.className = `fx-piece ${p.type.toLowerCase()} ${extraClass}`.trim();
        const token = createToken(p.type, p.player || WHITE, { seed: p.id });
        piece.appendChild(token);
        cell.appendChild(piece);
        return { cell, piece, token };
    }

    _nearestEnemy(state, victim, ofPlayer = null, exclude = null) {
        let best = null, bestD = 3;
        for (const p of state.values()) {
            if (ofPlayer ? p.player !== ofPlayer : p.player === victim.player) continue;
            if (exclude?.has(p.id)) continue;
            const d = chebyshev(p, victim);
            if (d > 0 && d < bestD) { best = p; bestD = d; }
        }
        return best;
    }
}

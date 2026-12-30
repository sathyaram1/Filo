/* =========================================================================
 *  paper-bg.js  –  Sfondo dei menu
 *
 *  Il foglio è una scacchiera: le caselle sono quadrati di 2×2 quadretti,
 *  allineati alla griglia disegnata dal CSS. Ci giocano
 *  insetti e pezzi classici, a turno bianco e nero, con le loro vere mosse
 *  e le animazioni della partita (js/board-fx.js): salti, catture,
 *  zombificazioni, evoluzioni, la freccia dell'ultima mossa.
 *
 *  Le regole sono quelle del gioco, semplificate: niente scacco, i re non
 *  si mangiano, gli sciami (Termitici e Termicidiali) si muovono insieme.
 *  Ognuno sceglie la mossa secondo il suo carattere: la Necromantide
 *  zombifica appena può, i Termicidiali attaccano, la Cicaciara scappa,
 *  gli onischi si muovono poco, alfiere, torre e regina vanno lontano.
 *
 *  Le scritte e i pulsanti dei menu sono ostacoli: le caselle che toccano
 *  sono chiuse, i pezzi ci girano intorno. Gira solo mentre è visibile un
 *  menu; con le animazioni spente i pezzi restano fermi.
 * ======================================================================= */

import { WHITE, BLACK } from './constants.js';
import { createToken } from './piece-art.js';
import { BoardFx, fxEnabled } from './board-fx.js';
import './home-sheet.js'; // la home è scritta sullo stesso foglio

const MENU_IDS = ['main-menu', 'llm-menu', 'arena-menu', 'results-menu', 'settings-page'];
// Cosa occupa il foglio in un menu: i pezzi non ci passano sopra.
const BLOCKERS = [
    ':scope > *:not(.menu-buttons):not(.menu-header):not([style*="display: none"])',
    '.menu-header > *', '.menu-buttons > *:not(.menu-card):not(.menu-footer)', '.menu-card > *',
    '.menu-footer > *',
].join(', ');

const KING8 = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
const ORTH = [[1, 0], [-1, 0], [0, -1], [0, 1]];
const DIAG = [[1, -1], [-1, -1], [1, 1], [-1, 1]];
const DIAG2 = DIAG.map(([x, y]) => [2 * x, 2 * y]);
const KNIGHT = [[1, -2], [2, -1], [2, 1], [1, 2], [-1, 2], [-2, 1], [-2, -1], [-1, -2]];
const TWO8 = KING8.map(([x, y]) => [2 * x, 2 * y]);

const KINGS = new Set(['SGUSCIOPENDRA', 'RE']);
const LONG = new Set(['ALFIERE', 'TORRE', 'REGINA']);
// Chi il Cervorollante travolge rotolando (come nel gioco)
const CRUSHABLE = new Set(['ZOMPINO', 'TERMITICI', 'TERMICIDIALI']);
const EVOLVE = { CERVOCERONTE: 'CERVOROLLANTE', ONISCOGLIO: 'ONISCONTRO', PEDONE: 'REGINA', TERMITICI: 'TERMICIDIALI' };
// Quanto spesso tocca a ciascuno: gli onischi si muovono poco
const ACTIVITY = { ONISCOGLIO: 0.12, ONISCONTRO: 0.25, SGUSCIOPENDRA: 0.5, RE: 0.5 };

// Chi compare sul foglio (i robot per ora no), con quanta frequenza.
// Gli sciami arrivano in gruppo.
const CAST = [
    ['NECROMANTIDE', 3], ['CICACIARA', 3], ['FORBICISSIMA', 3], ['ZOMPINO', 2],
    ['REGINA_TERRORMITE', 2], ['CERVOCERONTE', 2], ['CERVOROLLANTE', 1],
    ['ONISCOGLIO', 2], ['ONISCONTRO', 1], ['SGUSCIOPENDRA', 1],
    ['TERMITICI', 2], ['TERMICIDIALI', 1],
    ['PEDONE', 3], ['TORRE', 1], ['CAVALLO', 2], ['ALFIERE', 2], ['REGINA', 1], ['RE', 1],
];
const SWARM_SIZE = { TERMITICI: 4, TERMICIDIALI: 3 };
const MAX_SHELLS = 3; // Sgusci lasciati dalla Cicaciara, per colore: i più vecchi svaniscono

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const other = (player) => (player === WHITE ? BLACK : WHITE);
const key = (x, y) => `${x},${y}`;
const dist = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

function weighted(items, weightOf) {
    let total = 0;
    for (const it of items) total += weightOf(it);
    let r = Math.random() * total;
    for (const it of items) {
        r -= weightOf(it);
        if (r <= 0) return it;
    }
    return items[items.length - 1];
}

class SheetBoard {
    constructor() {
        this.root = document.createElement('div');
        this.root.className = 'sheet-board';
        this.root.setAttribute('aria-hidden', 'true');
        document.body.prepend(this.root);

        this.k = 2; // quadretti per lato di una casella
        this.pieces = [];
        this.els = new Map();
        this.blocked = new Set();
        this.turn = WHITE;
        this.nextId = 1;
        this.running = false;
        this.timer = null;

        this._build();
        let resizeTimer = null;
        window.addEventListener('resize', () => {
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(() => this._build(), 300);
        });
        document.addEventListener('scroll', () => { this.blockedAt = 0; }, { capture: true, passive: true });
        document.addEventListener('visibilitychange', () => this._check());
        // Un pezzo toccato si muove: dove andare lo sceglie lui, a modo suo.
        document.addEventListener('click', e => this._touch(e));
        // La manina sopra un pezzo: un quadratino trasparente con il cursore
        // giusto, posato sulla casella del pezzo. (Prima era una classe sul
        // <body>: ogni passaggio su un pezzo svegliava chi osserva le sue
        // classi, cioè la scrittura a mano e le impostazioni, e ricalcolava gli
        // stili di tutta la pagina, perché il cursore si eredita: un intoppo di
        // un decimo di secondo a ogni passaggio.) Il clic passa lo stesso:
        // lo ascolta il documento.
        this.hot = document.createElement('div');
        this.hot.className = 'sheet-board__hot';
        this.hot.setAttribute('aria-hidden', 'true');
        this.hot.hidden = true;
        document.body.appendChild(this.hot);
        document.addEventListener('pointermove', e => {
            if (e.pointerType !== 'mouse') return;
            const p = this._pieceAt(e);
            const at = p ? `${p.position.x},${p.position.y}` : '';
            if (at === this.hotAt) return;
            this.hotAt = at;
            this.hot.hidden = !p;
            if (p) {
                this.hot.style.width = this.hot.style.height = `${this.cell}px`;
                this.hot.style.transform = `translate(${p.position.x * this.cell}px, ${p.position.y * this.cell}px)`;
            }
        }, { passive: true });
        // la rotella deve far scorrere la pagina, non fermarsi sul quadratino
        document.addEventListener('wheel', () => { this.hot.hidden = true; this.hotAt = ''; }, { passive: true });
        setInterval(() => this._check(), 400);
        this._check();
    }

    // ── La scacchiera ────────────────────────────────────────────────────────

    _build() {
        const grid = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--grid')) || 26;
        this.cell = grid * this.k;
        this.cols = Math.floor(window.innerWidth / this.cell);
        this.rows = Math.floor(window.innerHeight / this.cell);

        this.fx?.stop();
        this.board?.remove();
        this.board = document.createElement('div');
        this.board.className = 'sheet-board__grid';
        this.board.style.setProperty('--cell', `${this.cell}px`);
        this.board.style.gridTemplateColumns = `repeat(${this.cols}, ${this.cell}px)`;
        this.squares = [];
        for (let y = 0; y < this.rows; y++) {
            for (let x = 0; x < this.cols; x++) {
                const sq = document.createElement('div');
                sq.className = 'square';
                sq.dataset.x = x;
                sq.dataset.y = y;
                this.squares.push(sq);
            }
        }
        this.board.append(...this.squares);
        this.root.appendChild(this.board);
        this.fx = new BoardFx(this.board, { cols: this.cols, rows: this.rows, sound: false });
        this.board._fx = this.fx;

        // I pezzi rimasti dentro al foglio vengono ridisegnati.
        this.els.clear();
        this.pieces = this.pieces.filter(p => p.position.x < this.cols && p.position.y < this.rows);
        this.blockedAt = 0;
        this.drawn = false;
    }

    _square(x, y) {
        return this.squares[y * this.cols + x] || null;
    }

    // ── Ciclo di vita ────────────────────────────────────────────────────────

    _visibleMenus() {
        if (document.body.classList.contains('mobile-active')) return [];
        return MENU_IDS.map(id => document.getElementById(id))
            .filter(el => el && el.style.display !== 'none' && getComputedStyle(el).display !== 'none');
    }

    _check() {
        const menus = this._visibleMenus();
        this.root.style.display = menus.length ? '' : 'none';
        if (!menus.length || document.hidden) {
            this._hideHot();
            this.running = false;
            clearTimeout(this.timer);
            return;
        }
        this._refreshBlocked(menus);
        // la pagina si sta scrivendo (home-sheet.js): i pezzi arrivano dopo
        if (document.documentElement.classList.contains('sheet-writing')) {
            this.running = false;
            clearTimeout(this.timer);
            return;
        }
        if (!this.drawn) {
            this._populate(true);
            this._render();
            this.drawn = true;
        }
        if (!this.running) {
            this.running = true;
            this._schedule(900);
        }
    }

    _hideHot() {
        if (!this.hot || this.hot.hidden) return;
        this.hot.hidden = true;
        this.hotAt = '';
    }

    _schedule(delay) {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this._tick(), delay);
    }

    _tick() {
        if (!this.running) return;
        const wait = Math.max(0, this.fx.busyUntil - performance.now());
        if (wait > 0) return this._schedule(wait + 60);
        if (fxEnabled()) {
            this._hideHot(); // i pezzi si spostano: il quadratino si ricalcola alla prossima mossa del mouse
            this._turn();
            this._populate(false);
            this._render();
        }
        // da soli si muovono con calma; chi vuole li smuove toccandoli
        this._schedule(rand(1800, 3800));
    }

    // Il pezzo sotto il puntatore, se il clic non era per una scritta del menu.
    _pieceAt(e) {
        if (!this.running || !this.drawn || !fxEnabled()) return null;
        if (e.target.closest?.('button, a, input, select, textarea, label, [data-ink], [role], .menu-title-ghosts')) return null;
        const x = Math.floor(e.clientX / this.cell), y = Math.floor(e.clientY / this.cell);
        if (!this._open(x, y)) return null;
        this._index();
        return this._at(x, y);
    }

    _touch(e) {
        const p = this._pieceAt(e);
        if (!p || this.fx.busyUntil > performance.now()) return;
        this._hideHot();
        const danger = this._reach(other(p.player));
        if (p.type === 'TERMITICI') {
            // lo sciame si muove tutto insieme, anche se ne tocchi uno solo
            const advance = this._swarmAdvance(p.player);
            if (advance) this._applyAdvance(advance);
            else {
                const moves = this._moves(p);
                if (!moves.length) return;
                this._apply(this._best(moves, danger));
            }
        } else if (p.type === 'TERMICIDIALI') {
            this._swarmMove(p.player, danger);
        } else {
            const moves = this._moves(p);
            if (!moves.length) return;
            this._apply(this._best(moves, danger));
        }
        this._render();
        // la prossima mossa spontanea aspetta un po'
        this._schedule(rand(1800, 3800));
    }

    // Le caselle toccate da scritte e pulsanti sono chiuse. Chi si ritrova
    // sotto (menu cambiato, pagina scorsa) sparisce in silenzio.
    _refreshBlocked(menus) {
        const now = performance.now();
        if (now - (this.blockedAt || 0) < 500) return;
        this.blockedAt = now;
        // le scritte a mano escono un po' dal loro rettangolo: un margine
        const pad = 4;
        const blocked = new Set();
        for (const menu of menus) {
            for (const el of menu.querySelectorAll(BLOCKERS)) {
                if (el.offsetParent === null) continue;
                const r = el.getBoundingClientRect();
                if (!r.width || !r.height) continue;
                const x0 = Math.max(0, Math.floor((r.left - pad) / this.cell));
                const x1 = Math.min(this.cols - 1, Math.floor((r.right + pad) / this.cell));
                const y0 = Math.max(0, Math.floor((r.top - pad) / this.cell));
                const y1 = Math.min(this.rows - 1, Math.floor((r.bottom + pad) / this.cell));
                for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) blocked.add(key(x, y));
            }
        }
        this.blocked = blocked;
        const buried = this.pieces.filter(p => blocked.has(key(p.position.x, p.position.y)));
        if (!buried.length) return;
        this.pieces = this.pieces.filter(p => !buried.includes(p));
        for (const p of buried) {
            const el = this.els.get(p.id);
            this.els.delete(p.id);
            if (!el) continue;
            if (fxEnabled()) el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300 }).finished.then(() => el.remove(), () => el.remove());
            else el.remove();
        }
        this.fx.sync(this.pieces);
    }

    // ── Chi c'è sul foglio ───────────────────────────────────────────────────

    _open(x, y) {
        return x >= 0 && y >= 0 && x < this.cols && y < this.rows && !this.blocked.has(key(x, y));
    }

    _at(x, y) {
        return this.occ.get(key(x, y)) || null;
    }

    _index() {
        this.occ = new Map(this.pieces.map(p => [key(p.position.x, p.position.y), p]));
    }

    _freeCells() {
        const cells = [];
        for (let y = 0; y < this.rows; y++)
            for (let x = 0; x < this.cols; x++)
                if (this._open(x, y) && !this._at(x, y)) cells.push({ x, y });
        return cells;
    }

    _add(type, player, position, extra = {}) {
        const p = { id: `s${this.nextId++}`, type, player, position: { ...position }, timer: 0, moved: false, ...extra };
        this.pieces.push(p);
        this.occ?.set(key(position.x, position.y), p);
        return p;
    }

    _remove(p) {
        this.pieces = this.pieces.filter(q => q !== p);
        if (this.occ?.get(key(p.position.x, p.position.y)) === p) this.occ.delete(key(p.position.x, p.position.y));
    }

    // Il foglio si ripopola piano: un pezzo (o uno sciame) per volta, al
    // colore che ne ha meno. All'inizio si riempie tutto insieme.
    _populate(all) {
        this._index();
        const free = this._freeCells();
        const target = Math.max(6, Math.min(32, Math.round(free.length / 11)));
        let guard = all ? 60 : 1;
        while (this.pieces.length < target && guard-- > 0) {
            const whites = this.pieces.filter(p => p.player === WHITE).length;
            const blacks = this.pieces.length - whites;
            const player = whites === blacks ? pick([WHITE, BLACK]) : (whites < blacks ? WHITE : BLACK);
            const [type] = weighted(CAST, ([, w]) => w);
            if (!this._spawn(type, player)) this._spawn('ZOMPINO', player);
        }
    }

    _spawn(type, player) {
        const free = this._freeCells();
        if (!free.length) return false;
        const size = SWARM_SIZE[type];
        if (!size) {
            this._add(type, player, pick(free));
            return true;
        }
        // uno sciame nasce in fila, su caselle libere vicine
        for (let tries = 0; tries < 12; tries++) {
            const start = pick(free);
            const row = [];
            for (let i = 0; i < size; i++) {
                const x = start.x + i;
                if (!this._open(x, start.y) || this._at(x, start.y)) break;
                row.push({ x, y: start.y });
            }
            if (row.length === size) {
                row.forEach(pos => this._add(type, player, pos));
                return true;
            }
        }
        return false;
    }

    // ── Mosse ────────────────────────────────────────────────────────────────

    // Le mosse di un pezzo: { p, to, victims, zombify? }.
    _moves(p) {
        const out = [];
        const { x, y } = p.position;
        const f = p.player === WHITE ? -1 : 1;
        const enemy = o => o && o.player !== p.player && !KINGS.has(o.type);
        // true se la casella era libera (chi scivola può proseguire)
        const add = (tx, ty, { capture = true } = {}) => {
            if (!this._open(tx, ty)) return false;
            const o = this._at(tx, ty);
            if (!o) {
                out.push({ p, to: { x: tx, y: ty }, victims: [] });
                return true;
            }
            if (capture && enemy(o)) out.push({ p, to: { x: tx, y: ty }, victims: [o] });
            return false;
        };
        const leap = (offs, opts) => offs.forEach(([dx, dy]) => add(x + dx, y + dy, opts));
        const slide = dirs => dirs.forEach(([dx, dy]) => {
            for (let k = 1; add(x + dx * k, y + dy * k); k++);
        });

        switch (p.type) {
            case 'SGUSCIO':
                break;
            case 'SGUSCIOPENDRA': case 'RE': case 'ONISCONTRO': case 'TERMICIDIALI':
                leap(KING8);
                break;
            case 'ONISCOGLIO':
                add(x, y + f);
                break;
            case 'ZOMPINO':
                leap(DIAG);
                break;
            case 'FORBICISSIMA':
                leap(DIAG);
                leap(DIAG2);
                break;
            case 'CAVALLO':
                leap(KNIGHT);
                break;
            case 'TORRE':
                slide(ORTH);
                break;
            case 'ALFIERE':
                slide(DIAG);
                break;
            case 'REGINA':
                slide(KING8);
                break;
            case 'CICACIARA':
                leap(TWO8, { capture: false });
                leap(KNIGHT, { capture: false });
                break;
            case 'REGINA_TERRORMITE':
                leap(TWO8);
                leap(KNIGHT);
                break;
            case 'NECROMANTIDE': {
                leap(KNIGHT);
                const prey = [-1, 0, 1].map(dx => this._open(x + dx, y + f) && this._at(x + dx, y + f)).filter(enemy);
                if (prey.length) out.push({ p, to: { x, y }, victims: prey, zombify: true });
                break;
            }
            case 'TERMITICI':
                // da soli solo di lato o indietro; avanti si va tutti insieme (_swarm)
                leap([[1, 0], [-1, 0], [0, -f], [1, -f], [-1, -f]], { capture: false });
                break;
            case 'PEDONE':
                if (this._open(x, y + f) && !this._at(x, y + f)) {
                    out.push({ p, to: { x, y: y + f }, victims: [] });
                    if (!p.moved && this._open(x, y + 2 * f) && !this._at(x, y + 2 * f))
                        out.push({ p, to: { x, y: y + 2 * f }, victims: [] });
                }
                for (const dx of [-1, 1]) {
                    const o = this._open(x + dx, y + f) && this._at(x + dx, y + f);
                    if (enemy(o)) out.push({ p, to: { x: x + dx, y: y + f }, victims: [o] });
                }
                break;
            case 'CERVOCERONTE':
                add(x + 1, y);
                add(x - 1, y);
                this._charge(p, out);
                break;
            case 'CERVOROLLANTE':
                for (const dir of KING8) this._roll(p, dir, out);
                break;
        }
        return out;
    }

    // Il Cervoceronte carica in avanti fino all'ostacolo; se è un nemico lo
    // travolge e rimbalza indietro di due.
    _charge(p, out) {
        const { x, y } = p.position;
        const f = p.player === WHITE ? -1 : 1;
        for (let k = 1; ; k++) {
            const ty = y + f * k;
            const o = this._open(x, ty) ? this._at(x, ty) : null;
            if (!this._open(x, ty) || (o && (o.player === p.player || KINGS.has(o.type)))) {
                if (k > 1) out.push({ p, to: { x, y: ty - f }, victims: [] });
                return;
            }
            if (!o) continue;
            let by = ty - 2 * f;
            if (!this._open(x, by) || (this._at(x, by) && this._at(x, by) !== p)) by = ty - f;
            out.push({ p, to: { x, y: by }, victims: [o] });
            return;
        }
    }

    // Il Cervorollante rotola finché non trova un ostacolo: gusci, zompini e
    // termiti nemici li travolge, un altro nemico lo mangia e si ferma.
    _roll(p, [dx, dy], out) {
        const { x, y } = p.position;
        const path = [];
        for (let k = 1; ; k++) {
            const tx = x + dx * k, ty = y + dy * k;
            if (!this._open(tx, ty)) break;
            const o = this._at(tx, ty);
            if (o && (o.type === 'SGUSCIO' || (o.player !== p.player && CRUSHABLE.has(o.type)))) {
                path.push({ x: tx, y: ty, o });
                continue;
            }
            if (o && o.player !== p.player && !KINGS.has(o.type)) {
                path.push({ x: tx, y: ty, o });
                out.push({ p, to: { x: tx, y: ty }, victims: path.filter(c => c.o).map(c => c.o) });
                return;
            }
            if (o) break;
            path.push({ x: tx, y: ty, o: null });
        }
        // si ferma sull'ultima casella libera
        while (path.length && path[path.length - 1].o) path.pop();
        if (path.length) out.push({ p, to: path[path.length - 1], victims: path.filter(c => c.o).map(c => c.o) });
    }

    // Case dove il colore `player` potrebbe arrivare alla prossima mossa.
    _reach(player) {
        const cells = new Set();
        for (const q of this.pieces) {
            if (q.player !== player) continue;
            for (const m of this._moves(q)) cells.add(key(m.to.x, m.to.y));
        }
        return cells;
    }

    // Quanti nemici avrebbe davanti la Necromantide stando in `pos`.
    _preyAhead(p, pos) {
        const f = p.player === WHITE ? -1 : 1;
        let n = 0;
        for (const dx of [-1, 0, 1]) {
            const o = this._open(pos.x + dx, pos.y + f) && this._at(pos.x + dx, pos.y + f);
            if (o && o.player !== p.player && !KINGS.has(o.type)) n++;
        }
        return n;
    }

    _nearest(pos, player) {
        let best = Infinity;
        for (const q of this.pieces) if (q.player === player && q.type !== 'SGUSCIO') best = Math.min(best, dist(pos, q.position));
        return best;
    }

    // Il carattere di ciascuno: quanto gli piace una mossa.
    _score(m, danger) {
        const { p } = m;
        let s = Math.random() + (m.victims.length ? 1.6 * m.victims.length : 0);
        if (p.type === 'NECROMANTIDE') {
            // zombifica appena può, e intanto va a mettersi davanti alle prede
            if (m.zombify) s += 20;
            else s += this._preyAhead(p, m.to) * 1.5;
        }
        if (p.type === 'TERMICIDIALI') s += m.victims.length * 8 - this._nearest(m.to, other(p.player)) * 0.8;
        if (LONG.has(p.type)) s += dist(p.position, m.to) * 0.25;
        if (p.type === 'CICACIARA') {
            const here = danger.has(key(p.position.x, p.position.y)) || this._nearest(p.position, other(p.player)) <= 2;
            if (here) s += this._nearest(m.to, other(p.player)) * 1.2 + (danger.has(key(m.to.x, m.to.y)) ? 0 : 3);
        } else if (danger.has(key(m.to.x, m.to.y)) && !m.victims.length) {
            s -= 0.5;
        }
        return s;
    }

    _best(moves, danger) {
        let best = null, top = -Infinity;
        for (const m of moves) {
            const s = this._score(m, danger);
            if (s > top) { best = m; top = s; }
        }
        return best;
    }

    _turn() {
        this._index();
        this._expireShells();
        const player = this.turn;
        this.turn = other(player);
        const danger = this._reach(other(player));

        const units = [];
        for (const p of this.pieces) {
            if (p.player !== player || p.type === 'TERMICIDIALI' || p.type === 'TERMITICI') continue;
            const moves = this._moves(p);
            if (!moves.length) continue;
            let w = ACTIVITY[p.type] ?? 1;
            if (moves.some(m => m.zombify)) w *= 5;
            else if (moves.some(m => m.victims.length)) w *= 2.2;
            units.push({ kind: 'single', p, moves, w });
        }
        // Termitici: di solito avanzano tutti insieme, ogni tanto uno si sposta di lato
        const advance = this._swarmAdvance(player);
        const sidesteps = this.pieces.filter(p => p.player === player && p.type === 'TERMITICI').flatMap(p => this._moves(p));
        if (advance && (Math.random() < 0.8 || !sidesteps.length)) units.push({ kind: 'advance', w: advance.victims.length ? 3 : 1.5 });
        else if (sidesteps.length) units.push({ kind: 'single', moves: sidesteps, w: 1 });
        if (this.pieces.some(p => p.player === player && p.type === 'TERMICIDIALI'))
            units.push({ kind: 'swarm', w: 1.6 });
        if (!units.length) return;

        const unit = weighted(units, u => u.w);
        if (unit.kind === 'single') {
            this._apply(this._best(unit.moves, danger));
        } else if (unit.kind === 'advance') {
            this._applyAdvance(this._swarmAdvance(player));
        } else {
            this._swarmMove(player, danger);
        }
    }

    _apply(m) {
        const { p } = m;
        const from = { ...p.position };
        if (m.zombify) {
            // le vittime diventano Zompini del suo colore
            for (const v of m.victims) {
                this._remove(v);
                this._add('ZOMPINO', p.player, v.position);
            }
            return;
        }
        m.victims.forEach(v => this._remove(v));
        if (m.to.x === from.x && m.to.y === from.y) return;
        this.occ.delete(key(from.x, from.y));
        p.position = { x: m.to.x, y: m.to.y };
        p.moved = true;
        this.occ.set(key(p.position.x, p.position.y), p);
        if (p.type === 'CICACIARA') this._add('SGUSCIO', p.player, from, { born: performance.now() });
        if (p.type === 'REGINA_TERRORMITE' && m.victims.length) this._add('TERMITICI', p.player, from);
        this._evolve(p);
    }

    // Arrivato in fondo al foglio, chi può evolve (i Termitici tutti insieme).
    _evolve(p) {
        const next = EVOLVE[p.type];
        const edge = p.player === WHITE ? 0 : this.rows - 1;
        if (!next || p.position.y !== edge) return;
        if (p.type === 'TERMITICI') {
            this.pieces.filter(q => q.type === 'TERMITICI' && q.player === p.player).forEach(q => { q.type = next; });
        } else {
            p.type = next;
        }
    }

    // Termitici: avanzano tutti di una casella, prima quelli davanti.
    _swarmAdvance(player) {
        const f = player === WHITE ? -1 : 1;
        const list = this.pieces.filter(p => p.player === player && p.type === 'TERMITICI')
            .sort((a, b) => (a.position.y - b.position.y) * -f);
        if (!list.length) return null;
        const taken = new Map(this.occ);
        const steps = [], victims = [];
        for (const t of list) {
            const to = { x: t.position.x, y: t.position.y + f };
            if (!this._open(to.x, to.y)) continue;
            const o = taken.get(key(to.x, to.y));
            if (o && (o.player === player || KINGS.has(o.type))) continue;
            if (o) victims.push(o);
            taken.delete(key(t.position.x, t.position.y));
            taken.set(key(to.x, to.y), t);
            steps.push({ t, to });
        }
        return steps.length ? { steps, victims } : null;
    }

    _applyAdvance({ steps, victims }) {
        victims.forEach(v => this._remove(v));
        for (const { t, to } of steps) {
            this.occ.delete(key(t.position.x, t.position.y));
            t.position = to;
            this.occ.set(key(to.x, to.y), t);
        }
        steps.forEach(({ t }) => this._evolve(t));
    }

    // Termicidiali: si muovono tutti, uno per volta, e attaccano.
    _swarmMove(player, danger) {
        const list = this.pieces.filter(p => p.player === player && p.type === 'TERMICIDIALI');
        for (const t of list) {
            if (!this.pieces.includes(t)) continue;
            const moves = this._moves(t);
            if (!moves.length) continue;
            this._apply(this._best(moves, danger));
        }
    }

    // Troppi Sgusci: i più vecchi svaniscono (come gli scudi a tempo).
    _expireShells() {
        this.pieces.filter(p => p.type === 'SGUSCIO' && p.timer > 0).forEach(p => this._remove(p));
        for (const player of [WHITE, BLACK]) {
            const shells = this.pieces.filter(p => p.type === 'SGUSCIO' && p.player === player)
                .sort((a, b) => (a.born || 0) - (b.born || 0));
            shells.slice(0, Math.max(0, shells.length - MAX_SHELLS)).forEach(p => { p.timer = 1; });
        }
    }

    // ── Disegno ──────────────────────────────────────────────────────────────

    // Mette i pezzi nelle caselle riusando, per id, quelli già disegnati:
    // BoardFx confronta con il render precedente e anima le differenze.
    _render() {
        const alive = new Set();
        for (const p of this.pieces) {
            alive.add(p.id);
            let el = this.els.get(p.id);
            if (el && el.dataset.type !== p.type) {
                el.replaceChildren(createToken(p.type, p.player, { seed: p.id }));
                el.dataset.type = p.type;
                el.className = `piece ${p.type.toLowerCase()}`;
            }
            if (!el) {
                el = document.createElement('div');
                el.className = `piece ${p.type.toLowerCase()}`;
                el.dataset.id = p.id;
                el.dataset.type = p.type;
                el.appendChild(createToken(p.type, p.player, { seed: p.id }));
                this.els.set(p.id, el);
            }
            const sq = this._square(p.position.x, p.position.y);
            if (sq && el.parentNode !== sq) sq.appendChild(el);
        }
        for (const [id, el] of this.els) {
            if (alive.has(id)) continue;
            el.remove();
            this.els.delete(id);
        }
        this.fx.update(this.pieces);
    }
}

function start() {
    if (window.__paperBackground) return;
    window.__paperBackground = new SheetBoard();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();

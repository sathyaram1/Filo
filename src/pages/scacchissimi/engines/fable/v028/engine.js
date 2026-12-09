/**
 * FABLE v024 — "Squadra Raider + velocità" (base: v019)
 *
 * Contenuto identico a v019 nel PIANO; core più veloce (~+20% NPS a parità
 * di posizioni, warm): eval a passata singola, ricerca ad anelli della
 * casella vuota per la cicaciara, costo `c` e indice zobrist `zi` cacheati
 * sui pezzi, mosse a forma uniforme {pid,x,y,t,d,s} con ordering in place,
 * hash senza allocazioni. Unica modifica comportamentale: commit
 * dell'iterazione parziale al timeout (la PV è cercata per prima).
 * Identità verificata: evaluate = v019 su 4748 posizioni; undo self-test
 * 5505 mosse 0 err.
 *
 * (Sotto: la documentazione storica del simulatore, invariata da v003.)
 *
 * FABLE v003 — "Termite Wall + simulatore proprio"
 *
 * Il collo di bottiglia delle versioni precedenti era la simulazione del gioco
 * stesso (getGameState/loadGameState + getValidMoves con getPieceAt lineare).
 * Questa versione replica ESATTAMENTE le semantiche di pieces.js/game.js in un
 * simulatore leggero (stato piatto, nessuna (de)serializzazione), verificato
 * per equivalenza contro il motore reale su partite casuali.
 *
 * Semantiche replicate (comprese le stranezze dell'implementazione):
 *  - reazioni Forbicissima ricorsive con iterazione su snapshot dell'array
 *    (comprese le "reazioni dalla tomba");
 *  - Cervoceronte: carica frontale, cattura + rimbalzo di 2, ordine
 *    mossa-poi-distruzione;
 *  - Cervorollante: distruzione lungo il percorso di SGUSCIO (di chiunque) e
 *    ZOMPINO/TERMITICI/TERMICIDIALI nemici;
 *  - Termitici: avanzata di gruppo (ordinata per riga, cattura frontale),
 *    evoluzione GLOBALE che converte tutti i termitici (anche nemici!) in
 *    Termicidiali del giocatore che evolve;
 *  - Termicidiali: catena di mosse con fase dedicata (restare bloccati a metà
 *    catena = sconfitta per assenza di mosse);
 *  - Cicaciara: mossa extra dopo una cattura subita, sguscio permanente
 *    lasciato sulla casella di partenza;
 *  - Oniscoglio/Oniscontro: sgusci-scudo (timer 1) generati a inizio del turno
 *    avversario; scadenza degli sgusci a timer;
 *  - Pedone: doppio passo che può catturare (non controlla la destinazione),
 *    promozione automatica a REGINA;
 *  - Sgusciopendra: teletrasporto su qualsiasi sguscio alleato;
 *  - endTurn non soppresso: evoluzioni, controllo re, transizioni di fase.
 *
 * Non replicato (gestito dalla ricerca): il rilevamento matto/stallo di
 * endTurn (playerHasLegalTurn). La ricerca vede la cattura del re un ply dopo
 * e tratta "nessuna mossa pseudo-legale" come sconfitta.
 */

const WHITE = 'white';
const BLACK = 'black';
const SETUP = 'setup';
const PLAY = 'play';
const TERMICIDIALI_MOVE = 'termicidiali_move';
const CICACIARA_MOVE = 'mossa_extra_cicaciara';
const WHITE_WIN = 'WHITE_WIN';
const BLACK_WIN = 'BLACK_WIN';
const DRAW = 'draw';
const TERMINAL = [WHITE_WIN, BLACK_WIN, DRAW];

const W = 8;
const H = 10;
const WIN = 1000000;

// Ordine identico a constants.js (conta per i find() sulle liste di mosse).
const DIRS = [
    { x: 0, y: -1 }, { x: 1, y: -1 }, { x: 1, y: 0 }, { x: 1, y: 1 },
    { x: 0, y: 1 }, { x: -1, y: 1 }, { x: -1, y: 0 }, { x: -1, y: -1 },
];
const DIAG = [{ x: 1, y: -1 }, { x: 1, y: 1 }, { x: -1, y: 1 }, { x: -1, y: -1 }]; // NE,SE,SW,NW
const ORTH = [{ x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }];   // N,E,S,W
const KNIGHT = [
    { x: 1, y: -2 }, { x: 2, y: -1 }, { x: 2, y: 1 }, { x: 1, y: 2 },
    { x: -1, y: 2 }, { x: -2, y: 1 }, { x: -2, y: -1 }, { x: -1, y: -2 },
];

const COST = {
    SGUSCIO: 1, CERVOCERONTE: 6, CERVOROLLANTE: 10, ONISCOGLIO: 1,
    ONISCONTRO: 6, FORBICISSIMA: 5, NECROMANTIDE: 6, ZOMPINO: 1,
    CICACIARA: 2, TERMITICI: 9, TERMICIDIALI: 15, REGINA_TERRORMITE: 9,
    SGUSCIOPENDRA: 3, PEDONE: 1, TORRE: 5, CAVALLO: 3, ALFIERE: 3,
    REGINA: 9, RE: 1, CROWN: 7,
};
const KING_TYPES = new Set(['SGUSCIOPENDRA', 'RE', 'CROWN']);

function opponentOf(p) { return p === WHITE ? BLACK : WHITE; }
function inBoard(x, y) { return x >= 0 && x < W && y >= 0 && y < H; }
function fwdY(player) { return player === WHITE ? -1 : 1; }
function lastRowOf(player) { return player === WHITE ? 0 : H - 1; }

// ─── Simulatore ──────────────────────────────────────────────────────────────

class Sim {
    constructor() {
        this.pieces = [];       // ordine di inserzione = ordine dell'array reale
        this.phase = PLAY;
        this.current = WHITE;
        this.lastCapture = false;
        this.hasTermEvolve = false;
        this.moved = [];        // termicidialiMovedThisTurn
        this.nextId = 0;
        // Scacchiera incrementale: board[sq] = pezzo che at() deve restituire
        // (il primo in ordine d'array). overflow = pezzi impilati (rari).
        this.board = new Array(W * H).fill(undefined);
        this.overflow = [];
    }

    _rebuildBoard() {
        this.board.fill(undefined);
        this.overflow.length = 0;
        for (const p of this.pieces) {
            const sq = p.y * W + p.x;
            if (this.board[sq] === undefined) this.board[sq] = p;
            else this.overflow.push(p);
        }
    }

    _boardAdd(p) {
        const sq = p.y * W + p.x;
        if (this.board[sq] === undefined) this.board[sq] = p;
        else this.overflow.push(p);
    }

    _boardRemove(p) {
        const sq = p.y * W + p.x;
        if (this.board[sq] === p) {
            this.board[sq] = undefined;
            if (this.overflow.length) {
                // promuovi il pezzo impilato con indice d'array più basso
                let bestIdx = -1, best;
                for (let i = 0; i < this.overflow.length; i++) {
                    const q = this.overflow[i];
                    if (q.y * W + q.x === sq) {
                        const ai = this.pieces.indexOf(q);
                        if (bestIdx === -1 || ai < bestIdx) { bestIdx = ai; best = q; }
                    }
                }
                if (best) {
                    this.board[sq] = best;
                    this.overflow.splice(this.overflow.indexOf(best), 1);
                }
            }
        } else {
            const i = this.overflow.indexOf(p);
            if (i !== -1) this.overflow.splice(i, 1);
        }
    }

    _boardMove(p, x, y) {
        this._boardRemove(p);
        p.x = x;
        p.y = y;
        this._boardAdd(p);
    }

    static fromGame(game) {
        const s = new Sim();
        s.phase = game.phase;
        s.current = game.currentPlayer;
        s.lastCapture = !!game.lastTurnCapture;
        s.hasTermEvolve = !!game.hasTermiticiEvolve;
        s.moved = [...(game.termicidialiMovedThisTurn || [])];
        let maxId = -1;
        for (const p of game.pieces) {
            if (!p || !p.position) continue;
            s.pieces.push({
                id: p.id, type: p.type, player: p.player,
                x: p.position.x, y: p.position.y,
                timer: p.timer || 0, c: COST[p.type] || 0, zi: pieceZi(p.type, p.player),
            });
            if (p.id > maxId) maxId = p.id;
        }
        s.nextId = maxId + 1;
        s._rebuildBoard();
        return s;
    }

    snapshot() {
        return {
            pieces: this.pieces.map((p) => ({ id: p.id, type: p.type, player: p.player, x: p.x, y: p.y, timer: p.timer, c: p.c, zi: p.zi })),
            phase: this.phase, current: this.current,
            lastCapture: this.lastCapture, hasTermEvolve: this.hasTermEvolve,
            moved: this.moved.length ? [...this.moved] : this.moved,
            nextId: this.nextId,
        };
    }

    restore(s) {
        this.pieces = s.pieces.map((p) => ({ id: p.id, type: p.type, player: p.player, x: p.x, y: p.y, timer: p.timer, c: p.c, zi: p.zi }));
        this.phase = s.phase;
        this.current = s.current;
        this.lastCapture = s.lastCapture;
        this.hasTermEvolve = s.hasTermEvolve;
        this.moved = s.moved.length ? [...s.moved] : [];
        this.nextId = s.nextId;
        this._rebuildBoard();
    }

    /** Primo pezzo in ordine d'array sulla casella (come game.getPieceAt). */
    at(x, y) {
        if (x < 0 || x >= W || y < 0 || y >= H) return undefined;
        return this.board[y * W + x];
    }

    hasKing(player) {
        for (const p of this.pieces)
            if (p.player === player && KING_TYPES.has(p.type)) return true;
        return false;
    }

    king(player) {
        for (const p of this.pieces)
            if (p.player === player && KING_TYPES.has(p.type)) return p;
        return null;
    }

    /** canOccupySquare: vuota, nemica, o SGUSCIO alleato (niente crown in AI mode). */
    canOccupy(piece, t) {
        if (!t) return true;
        if (t.player !== piece.player) return true;
        return t.type === 'SGUSCIO';
    }

    // ── cattura con reazioni Forbicissima (semantica snapshot dell'array) ────
    capture(captured, source) {
        if (!captured) return;
        this.pieces = this.pieces.filter((p) => p.id !== captured.id);
        this._boardRemove(captured);
        this.lastCapture = true;
        const snap = this.pieces; // reazioni iterate su questo array "congelato"
        for (let i = 0; i < snap.length; i++) {
            const p = snap[i];
            if (p.type !== 'FORBICISSIMA') continue;
            const dx = Math.abs(captured.x - p.x);
            const dy = Math.abs(captured.y - p.y);
            if (dx <= 1 && dy <= 1 && captured.player === p.player) {
                for (const d of DIRS) {
                    const tx = p.x + d.x, ty = p.y + d.y;
                    if (!inBoard(tx, ty)) continue;
                    const t = this.at(tx, ty);
                    if (t && t.player !== p.player)
                        this.capture(t, p);
                }
            }
        }
    }

    basicMove(piece, x, y) {
        const captured = this.at(x, y);
        this._boardMove(piece, x, y);
        if (captured)
            this.capture(captured, piece);
    }

    // ── generazione mosse (ordine identico a pieces.js) ──────────────────────

    /** mossa(): BASE se vuota, CATTURA se occupata. */
    _mossa(out, pid, x, y) {
        out.push({ pid, x, y, t: this.at(x, y) ? 'CATTURA' : 'BASE', d: 0, s: 0 });
    }

    movesForPiece(p, out) {
        const me = p.player;
        switch (p.type) {
            case 'SGUSCIO':
                break;
            case 'CERVOCERONTE': {
                // laterali
                for (const dx of [1, -1]) {
                    const nx = p.x + dx;
                    if (inBoard(nx, p.y)) {
                        const t = this.at(nx, p.y);
                        if (!t || this.canOccupy(p, t))
                            this._mossa(out, p.id, nx, p.y);
                    }
                }
                // carica frontale
                const fy = fwdY(me);
                const last = lastRowOf(me);
                let cx = p.x, cy = p.y;
                for (;;) {
                    cy += fy;
                    if (!inBoard(cx, cy)) break;
                    const t = this.at(cx, cy);
                    if (!t) {
                        if (cy === last) { this._mossa(out, p.id, cx, cy); break; }
                        continue;
                    } else if (t.player === me && t.type !== 'SGUSCIO') {
                        this._mossa(out, p.id, cx, cy - fy);
                        break;
                    } else {
                        out.push({ pid: p.id, x: cx, y: cy, t: 'DISTRUZIONE', d: 0, s: 0 });
                        const fyy = cy - 2 * fy;
                        if (inBoard(cx, fyy)) {
                            const ft = this.at(cx, fyy);
                            if (!ft || ft.player !== me || ft.type === 'SGUSCIO') {
                                this._mossa(out, p.id, cx, fyy);
                                break;
                            }
                        }
                        this._mossa(out, p.id, cx, cy - fy);
                        break;
                    }
                }
                break;
            }
            case 'CERVOROLLANTE': {
                // Le mosse di atterraggio portano `d` = valore distrutto lungo
                // il percorso (dal punto di vista di `me`: nemici positivi,
                // sgusci propri negativi), così ordering e qsearch trattano
                // gli sweep come mosse rumorose anche se atterrano sul vuoto.
                for (const d of DIRS) {
                    let nx = p.x, ny = p.y;
                    let destro = 0;
                    for (;;) {
                        nx += d.x; ny += d.y;
                        const px = nx - d.x, py = ny - d.y;
                        if (!inBoard(nx, ny)) {
                            if (px !== p.x || py !== p.y) {
                                this._mossa(out, p.id, px, py);
                                if (destro) out[out.length - 1].d = destro;
                            }
                            break;
                        }
                        const t = this.at(nx, ny);
                        if (!t) continue;
                        if (t.type === 'SGUSCIO' || (t.player !== me &&
                            (t.type === 'ZOMPINO' || t.type === 'TERMICIDIALI' || t.type === 'TERMITICI'))) {
                            out.push({ pid: p.id, x: nx, y: ny, t: 'DISTRUZIONE', d: 0, s: 0 });
                            destro += (t.player !== me ? 1 : -1) * t.c;
                            continue;
                        } else if (t.player !== me) {
                            this._mossa(out, p.id, nx, ny);
                            if (destro) out[out.length - 1].d = destro;
                            break;
                        } else {
                            if (px !== p.x || py !== p.y) {
                                this._mossa(out, p.id, px, py);
                                if (destro) out[out.length - 1].d = destro;
                            }
                            break;
                        }
                    }
                }
                break;
            }
            case 'ONISCOGLIO': {
                const ny = p.y + fwdY(me);
                if (inBoard(p.x, ny)) {
                    const t = this.at(p.x, ny);
                    if (!t || this.canOccupy(p, t))
                        this._mossa(out, p.id, p.x, ny);
                }
                break;
            }
            case 'ONISCONTRO':
            case 'TERMICIDIALI': {
                for (const d of DIRS) {
                    const nx = p.x + d.x, ny = p.y + d.y;
                    if (!inBoard(nx, ny)) continue;
                    const t = this.at(nx, ny);
                    if (!t || this.canOccupy(p, t))
                        this._mossa(out, p.id, nx, ny);
                }
                break;
            }
            case 'FORBICISSIMA': {
                for (const d of DIAG) {
                    let nx = p.x + d.x, ny = p.y + d.y;
                    if (inBoard(nx, ny)) {
                        const t = this.at(nx, ny);
                        if (!t || this.canOccupy(p, t))
                            this._mossa(out, p.id, nx, ny);
                    }
                    nx = p.x + 2 * d.x; ny = p.y + 2 * d.y;
                    if (inBoard(nx, ny)) {
                        const t = this.at(nx, ny);
                        if (!t || this.canOccupy(p, t))
                            this._mossa(out, p.id, nx, ny);
                    }
                }
                break;
            }
            case 'NECROMANTIDE': {
                for (const d of KNIGHT) {
                    const nx = p.x + d.x, ny = p.y + d.y;
                    if (!inBoard(nx, ny)) continue;
                    const t = this.at(nx, ny);
                    if (!t || this.canOccupy(p, t))
                        this._mossa(out, p.id, nx, ny);
                }
                const fy = fwdY(me);
                for (const dx of [0, -1, 1]) { // Front, Front-Left, Front-Right
                    const nx = p.x + dx, ny = p.y + fy;
                    if (!inBoard(nx, ny)) continue;
                    const t = this.at(nx, ny);
                    if (t && t.player !== me)
                        out.push({ pid: p.id, x: nx, y: ny, t: 'ZOMBIFICA', d: 0, s: 0 });
                }
                break;
            }
            case 'ZOMPINO': {
                for (const d of DIAG) {
                    const nx = p.x + d.x, ny = p.y + d.y;
                    if (!inBoard(nx, ny)) continue;
                    const t = this.at(nx, ny);
                    if (!t || this.canOccupy(p, t))
                        this._mossa(out, p.id, nx, ny);
                }
                break;
            }
            case 'CICACIARA': {
                for (const d of DIRS) {
                    const nx = p.x + 2 * d.x, ny = p.y + 2 * d.y;
                    if (!inBoard(nx, ny)) continue;
                    const t = this.at(nx, ny);
                    if (!t || (t.type === 'SGUSCIO' && t.player === me))
                        out.push({ pid: p.id, x: nx, y: ny, t: 'SPOSTAMENTO', d: 0, s: 0 });
                }
                for (const d of KNIGHT) {
                    const nx = p.x + d.x, ny = p.y + d.y;
                    if (!inBoard(nx, ny)) continue;
                    const t = this.at(nx, ny);
                    if (!t || (t.type === 'SGUSCIO' && t.player === me))
                        out.push({ pid: p.id, x: nx, y: ny, t: 'SPOSTAMENTO', d: 0, s: 0 });
                }
                break;
            }
            case 'TERMITICI': {
                for (const d of DIRS) {
                    if ((me === WHITE && d.y === -1) || (me === BLACK && d.y === 1))
                        continue;
                    const nx = p.x + d.x, ny = p.y + d.y;
                    if (!inBoard(nx, ny)) continue;
                    const t = this.at(nx, ny);
                    if (!t || t.type === 'SGUSCIO')
                        out.push({ pid: p.id, x: nx, y: ny, t: 'SPOSTAMENTO', d: 0, s: 0 });
                }
                // frontale: NESSUN controllo inBoard (come l'originale)
                const nx = p.x, ny = p.y + fwdY(me);
                const t = inBoard(nx, ny) ? this.at(nx, ny) : undefined;
                if (!t || t.type === 'SGUSCIO' || t.player !== me)
                    out.push({ pid: p.id, x: nx, y: ny, t: t ? 'CATTURA' : 'BASE', d: 0, s: 0 });
                break;
            }
            case 'REGINA_TERRORMITE': {
                for (const d of DIRS) {
                    const nx = p.x + 2 * d.x, ny = p.y + 2 * d.y;
                    if (!inBoard(nx, ny)) continue;
                    const t = this.at(nx, ny);
                    if (!t || this.canOccupy(p, t))
                        this._mossa(out, p.id, nx, ny);
                }
                for (const d of KNIGHT) {
                    const nx = p.x + d.x, ny = p.y + d.y;
                    if (!inBoard(nx, ny)) continue;
                    const t = this.at(nx, ny);
                    if (!t || this.canOccupy(p, t))
                        this._mossa(out, p.id, nx, ny);
                }
                break;
            }
            case 'SGUSCIOPENDRA': {
                for (const d of DIRS) {
                    const nx = p.x + d.x, ny = p.y + d.y;
                    if (!inBoard(nx, ny)) continue;
                    const t = this.at(nx, ny);
                    if (!t || t.player !== me)
                        this._mossa(out, p.id, nx, ny);
                }
                for (const q of this.pieces)
                    if (q.type === 'SGUSCIO' && q.player === me)
                        this._mossa(out, p.id, q.x, q.y);
                break;
            }
            case 'PEDONE': {
                const fy = fwdY(me);
                let first = false;
                const ny = p.y + fy;
                if (inBoard(p.x, ny)) {
                    const t = this.at(p.x, ny);
                    if (!t || (t.player === me && t.type === 'SGUSCIO')) {
                        out.push({ pid: p.id, x: p.x, y: ny, t: 'SPOSTAMENTO', d: 0, s: 0 });
                        first = true;
                    }
                }
                for (const dx of [1, -1]) {
                    const cx = p.x + dx, cy = p.y + fy;
                    if (!inBoard(cx, cy)) continue;
                    const t = this.at(cx, cy);
                    if (t && this.canOccupy(p, t))
                        this._mossa(out, p.id, cx, cy);
                }
                if (first) {
                    const dy2 = p.y + 2 * fy;
                    if ((me === BLACK && p.y < 3) || (me === WHITE && p.y >= 7))
                        out.push({ pid: p.id, x: p.x, y: dy2, t: 'SPOSTAMENTO', d: 0, s: 0 });
                }
                break;
            }
            case 'TORRE':
            case 'ALFIERE':
            case 'REGINA': {
                const dirs = p.type === 'TORRE' ? ORTH : p.type === 'ALFIERE' ? DIAG : DIRS;
                for (const d of dirs) {
                    let nx = p.x, ny2 = p.y;
                    for (;;) {
                        nx += d.x; ny2 += d.y;
                        if (!inBoard(nx, ny2)) break;
                        const t = this.at(nx, ny2);
                        if (!t) { this._mossa(out, p.id, nx, ny2); continue; }
                        if (this.canOccupy(p, t)) this._mossa(out, p.id, nx, ny2);
                        break;
                    }
                }
                break;
            }
            case 'CAVALLO': {
                for (const d of KNIGHT) {
                    const nx = p.x + d.x, ny = p.y + d.y;
                    if (!inBoard(nx, ny)) continue;
                    const t = this.at(nx, ny);
                    if (!t || this.canOccupy(p, t))
                        this._mossa(out, p.id, nx, ny);
                }
                break;
            }
            case 'RE': {
                for (const d of DIRS) {
                    const nx = p.x + d.x, ny = p.y + d.y;
                    if (!inBoard(nx, ny)) continue;
                    const t = this.at(nx, ny);
                    if (!t || t.player !== me || t.type === 'SGUSCIO')
                        this._mossa(out, p.id, nx, ny);
                }
                break;
            }
            default:
                break;
        }
    }

    /** Mosse pseudo-legali della fase corrente per `player`, senza marker. */
    genMoves(player) {
        const raw = [];
        if (TERMINAL.includes(this.phase))
            return raw;
        if (this.phase === CICACIARA_MOVE) {
            for (const p of this.pieces)
                if (p.player === player && p.type === 'CICACIARA')
                    this.movesForPiece(p, raw);
        } else if (this.phase === TERMICIDIALI_MOVE) {
            for (const p of this.pieces)
                if (p.player === player && p.type === 'TERMICIDIALI' && !this.moved.includes(p.id))
                    this.movesForPiece(p, raw);
        } else {
            for (const p of this.pieces)
                if (p.player === player)
                    this.movesForPiece(p, raw);
        }
        // filtra marker e mosse fuori board / su se stessi (non giocabili)
        const out = [];
        for (const m of raw) {
            if (m.t === 'DISTRUZIONE') continue;
            if (!inBoard(m.x, m.y)) continue;
            const piece = this.byId(m.pid);
            if (piece && piece.x === m.x && piece.y === m.y) continue; // auto-cattura cervoceronte
            out.push(m);
        }
        return out;
    }

    byId(id) {
        for (const p of this.pieces)
            if (p.id === id) return p;
        return undefined;
    }

    // ── applicazione mosse (replica executeMove + endTurn) ───────────────────

    make(m) {
        const piece = this.byId(m.pid);
        if (!piece) return;
        const me = piece.player;
        switch (piece.type) {
            case 'CERVOCERONTE': {
                if (m.x !== piece.x) { // laterale
                    this.basicMove(piece, m.x, m.y);
                } else { // frontale: ricalcola come l'originale
                    const raw = [];
                    this.movesForPiece(piece, raw);
                    const distruzione = raw.find((q) => q.t === 'DISTRUZIONE');
                    const dest = raw.find((q) => (q.t === 'BASE' || q.t === 'CATTURA') && q.x === piece.x);
                    const stays = dest && dest.x === piece.x && dest.y === piece.y;
                    if (dest && !stays)
                        this.basicMove(piece, dest.x, dest.y);
                    if (distruzione) {
                        const victim = this.at(distruzione.x, distruzione.y);
                        if (victim && victim.id !== piece.id)
                            this.capture(victim, piece);
                    }
                }
                this.endTurn();
                break;
            }
            case 'CERVOROLLANTE': {
                if (m.x === piece.x && m.y === piece.y) return;
                const dx = Math.sign(m.x - piece.x);
                const dy = Math.sign(m.y - piece.y);
                let cx = piece.x + dx, cy = piece.y + dy;
                while (cx !== m.x || cy !== m.y) {
                    const onPath = this.at(cx, cy);
                    if (onPath)
                        this.capture(onPath, piece);
                    cx += dx; cy += dy;
                }
                this.basicMove(piece, m.x, m.y);
                this.endTurn();
                break;
            }
            case 'NECROMANTIDE': {
                if (m.t === 'ZOMBIFICA') {
                    const raw = [];
                    this.movesForPiece(piece, raw);
                    for (const zm of raw) {
                        if (zm.t !== 'ZOMBIFICA') continue;
                        const target = this.at(zm.x, zm.y);
                        const zomp = { id: this.nextId++, type: 'ZOMPINO', player: me, x: zm.x, y: zm.y, timer: 0, c: COST.ZOMPINO || 0, zi: pieceZi('ZOMPINO', me) };
                        this.pieces.push(zomp);
                        this._boardAdd(zomp);
                        if (target)
                            this.capture(target, piece);
                    }
                } else {
                    this.basicMove(piece, m.x, m.y);
                }
                this.endTurn();
                break;
            }
            case 'CICACIARA': {
                const ox = piece.x, oy = piece.y;
                const wasCic = this.phase === CICACIARA_MOVE;
                if (wasCic) this.lastCapture = false;
                this.basicMove(piece, m.x, m.y);
                const shell = { id: this.nextId++, type: 'SGUSCIO', player: me, x: ox, y: oy, timer: 0, c: COST.SGUSCIO || 0, zi: pieceZi('SGUSCIO', me) };
                this.pieces.push(shell);
                this._boardAdd(shell);
                if (wasCic)
                    this.phase = PLAY;
                else
                    this.endTurn();
                break;
            }
            case 'TERMITICI': {
                if (m.t === 'SPOSTAMENTO') {
                    this.basicMove(piece, m.x, m.y);
                } else {
                    // Avanzata di gruppo con flag=true (semantica REALE osservata):
                    // getValidMoves(game,false) dentro il loop ripristina lo stato
                    // con loadGameState, rendendo STALE tutti i riferimenti del
                    // gruppo. basicMove muove i fantasmi (nessun movimento reale)
                    // ma getPieceAt cattura DAVVERO il pezzo sulla casella di
                    // arrivo. Risultato: nessun termitico si muove, ma ogni
                    // pezzo direttamente davanti a un termitico (nemico o
                    // sguscio qualsiasi) viene catturato. Uno "sbarramento".
                    const group = this.pieces.filter((p) => p.type === 'TERMITICI' && p.player === me);
                    group.sort((a, b) => me === WHITE ? a.y - b.y : b.y - a.y);
                    for (const t of group) {
                        const raw = [];
                        this.movesForPiece(t, raw);
                        const adv = raw.find((q) => q.t !== 'SPOSTAMENTO' && q.t !== 'DISTRUZIONE');
                        if (adv && inBoard(adv.x, adv.y)) {
                            const victim = this.at(adv.x, adv.y);
                            if (victim && victim.id !== t.id)
                                this.capture(victim, t);
                        }
                    }
                }
                this.endTurn();
                break;
            }
            case 'TERMICIDIALI': {
                this.basicMove(piece, m.x, m.y);
                this.moved.push(piece.id);
                this.phase = TERMICIDIALI_MOVE;
                const count = this.pieces.filter((p) => p.player === me && p.type === 'TERMICIDIALI').length;
                if (this.moved.length === count) {
                    this.phase = PLAY;
                    this.moved = [];
                    this.endTurn();
                }
                break;
            }
            case 'REGINA_TERRORMITE': {
                const ox = piece.x, oy = piece.y;
                const target = this.at(m.x, m.y);
                if (!target || target.player === me) {
                    this.basicMove(piece, m.x, m.y);
                } else {
                    this.basicMove(piece, m.x, m.y);
                    const term = { id: this.nextId++, type: 'TERMITICI', player: me, x: ox, y: oy, timer: 0, c: COST.TERMITICI || 0, zi: pieceZi('TERMITICI', me) };
                    this.pieces.push(term);
                    this._boardAdd(term);
                }
                this.endTurn();
                break;
            }
            default: {
                this.basicMove(piece, m.x, m.y);
                this.endTurn();
                break;
            }
        }
    }

    endTurn() {
        // 1. evoluzioni (iterazione su snapshot, come il forEach reale)
        const snap = this.pieces;
        for (let i = 0; i < snap.length; i++) {
            const p = snap[i];
            if (this.canEvolve(p))
                this.evolve(p);
        }

        // 2. il giocatore CORRENTE senza re perde
        let hasK = false;
        for (const p of this.pieces)
            if (p.player === this.current && KING_TYPES.has(p.type)) { hasK = true; break; }
        if (!hasK)
            this.phase = this.current === WHITE ? BLACK_WIN : WHITE_WIN;

        // 3. cambio giocatore
        this.current = opponentOf(this.current);

        // 4. cicaciara: mossa extra dopo una cattura subita
        if (this.lastCapture && this.pieces.some((p) => p.player === this.current && p.type === 'CICACIARA')) {
            this.phase = CICACIARA_MOVE;
            // non soppresso: se la cicaciara non ha mosse, torna PLAY
            const cicMoves = [];
            for (const p of this.pieces)
                if (p.player === this.current && p.type === 'CICACIARA')
                    this.movesForPiece(p, cicMoves);
            if (cicMoves.length === 0)
                this.phase = PLAY;
        }
        this.lastCapture = false;

        // 5. abilità di inizio turno (snapshot)
        const snap2 = this.pieces;
        for (let i = 0; i < snap2.length; i++) {
            const p = snap2[i];
            if (p.type === 'SGUSCIO') {
                if (this.current === p.player && p.timer === 1) {
                    this.pieces = this.pieces.filter((q) => q.id !== p.id);
                    this._boardRemove(p);
                }
            } else if (p.type === 'ONISCOGLIO') {
                if (p.player !== this.current) {
                    const dy = p.y + fwdY(p.player);
                    if (inBoard(p.x, dy))
                        this._spawnShellAt(p, p.x, dy);
                }
            } else if (p.type === 'ONISCONTRO') {
                if (p.player !== this.current) {
                    for (const d of DIRS) {
                        const nx = p.x + d.x, ny = p.y + d.y;
                        if (inBoard(nx, ny))
                            this._spawnShellAt(p, nx, ny);
                    }
                }
            }
        }
        // (il rilevamento matto/stallo di endTurn è delegato alla ricerca)
    }

    _spawnShellAt(owner, x, y) {
        const t = this.at(x, y);
        if (!t || (t.type === 'SGUSCIO' && t.player !== owner.player)) {
            if (t) {
                // startTurnAbility dello sguscio nemico: scade se tocca al suo proprietario
                if (this.current === t.player && t.timer === 1) {
                    this.pieces = this.pieces.filter((q) => q.id !== t.id);
                    this._boardRemove(t);
                }
            }
            const shell = { id: this.nextId++, type: 'SGUSCIO', player: owner.player, x, y, timer: 1, c: COST.SGUSCIO || 0, zi: pieceZi('SGUSCIO', owner.player) };
            this.pieces.push(shell);
            this._boardAdd(shell);
        }
    }

    canEvolve(p) {
        if (p.type === 'TERMITICI') {
            return (p.player === WHITE && p.y === 0) ||
                   (p.player === BLACK && p.y === H - 1) ||
                   this.hasTermEvolve;
        }
        return (p.player === WHITE && p.y === 0) ||
               (p.player === BLACK && p.y === H - 1);
    }

    evolve(p) {
        switch (p.type) {
            case 'CERVOCERONTE': {
                this.pieces = this.pieces.filter((q) => q.id !== p.id);
                this._boardRemove(p);
                const ev = { id: this.nextId++, type: 'CERVOROLLANTE', player: p.player, x: p.x, y: p.y, timer: 0, c: COST.CERVOROLLANTE || 0, zi: pieceZi('CERVOROLLANTE', p.player) };
                this.pieces.push(ev);
                this._boardAdd(ev);
                break;
            }
            case 'ONISCOGLIO': {
                this.pieces = this.pieces.filter((q) => q.id !== p.id);
                this._boardRemove(p);
                const ev = { id: p.id, type: 'ONISCONTRO', player: p.player, x: p.x, y: p.y, timer: 0, c: COST.ONISCONTRO || 0, zi: pieceZi('ONISCONTRO', p.player) };
                this.pieces.push(ev);
                this._boardAdd(ev);
                break;
            }
            case 'TERMITICI': {
                this.hasTermEvolve = true;
                const snap = this.pieces;
                for (let i = 0; i < snap.length; i++) {
                    const q = snap[i];
                    if (q.type === 'TERMITICI') {
                        this.pieces = this.pieces.filter((r) => r.id !== q.id);
                        this._boardRemove(q);
                        const ev = { id: q.id, type: 'TERMICIDIALI', player: p.player, x: q.x, y: q.y, timer: q.timer, c: COST.TERMICIDIALI || 0, zi: pieceZi('TERMICIDIALI', p.player) };
                        this.pieces.push(ev);
                        this._boardAdd(ev);
                    }
                }
                break;
            }
            case 'PEDONE': {
                this.pieces = this.pieces.filter((q) => q.id !== p.id);
                this._boardRemove(p);
                const ev = { id: this.nextId++, type: 'REGINA', player: p.player, x: p.x, y: p.y, timer: 0, c: COST.REGINA || 0, zi: pieceZi('REGINA', p.player) };
                this.pieces.push(ev);
                this._boardAdd(ev);
                break;
            }
            default:
                break;
        }
    }

    // ── make/unmake economico per mosse semplici (porting da v008) ───────────
    //
    // Sui board saturi la stragrande maggioranza delle mosse sono shuffle:
    // nessuna cattura, nessuno spawn, nessuna evoluzione, nessun cambio di
    // fase. Per queste basta muovere il pezzo e flippare il giocatore; l'undo
    // è il movimento inverso. Tutto il resto passa da snapshot/restore.

    /**
     * Il NODO consente il percorso economico? Richiede: fase PLAY, nessuna
     * cattura pendente (lastCapture false — la mossa extra della cicaciara
     * può lasciarlo true), entrambi i re vivi, nessun oniscoglio/oniscontro
     * (startTurnAbility genera sgusci), nessuno sguscio a timer (scadenze),
     * nessun termitico con evoluzione globale pendente.
     */
    cheapStatus() {
        if (this.phase !== PLAY || this.lastCapture)
            return false;
        let wK = false, bK = false;
        for (const p of this.pieces) {
            const t = p.type;
            if (t === 'ONISCOGLIO' || t === 'ONISCONTRO')
                return false;
            if (t === 'SGUSCIO') {
                if (p.timer === 1) return false;
                continue;
            }
            if (t === 'TERMITICI' && this.hasTermEvolve)
                return false;
            if (KING_TYPES.has(t)) {
                if (p.player === WHITE) wK = true; else bK = true;
            }
        }
        return wK && bK;
    }

    /**
     * Prova la mossa sul percorso economico. Restituisce il record di undo o
     * null se la mossa non è idonea (il chiamante usa il percorso normale).
     * Da chiamare SOLO se cheapStatus() è vero per il nodo.
     */
    tryCheapMake(m) {
        if (m.t !== 'BASE' && m.t !== 'SPOSTAMENTO')
            return null;
        const piece = this.byId(m.pid);
        if (!piece)
            return null;
        if (this.at(m.x, m.y) !== undefined)
            return null; // qualsiasi occupante = cattura = percorso normale
        const t = piece.type;
        if (t === 'CERVOROLLANTE' || t === 'CICACIARA' || t === 'TERMICIDIALI' || t === 'SGUSCIO')
            return null;
        if (t === 'CERVOCERONTE' && m.x === piece.x)
            return null; // carica frontale: executeMove rideriva le mosse
        if (t === 'TERMITICI' && m.t !== 'SPOSTAMENTO')
            return null; // avanzata di gruppo
        // evoluzione all'arrivo
        if (m.y === lastRowOf(piece.player) &&
            (t === 'CERVOCERONTE' || t === 'ONISCOGLIO' || t === 'PEDONE' || t === 'TERMITICI'))
            return null;
        const undo = { piece, fx: piece.x, fy: piece.y };
        this._boardMove(piece, m.x, m.y);
        this.current = opponentOf(this.current);
        return undo;
    }

    undoCheap(u) {
        this._boardMove(u.piece, u.fx, u.fy);
        this.current = opponentOf(this.current);
    }

    /** Firma per test di equivalenza (senza id: gli spawn hanno id diversi). */
    signature() {
        const ps = this.pieces
            .map((p) => `${p.type}:${p.player}:${p.x},${p.y}:${p.timer}`)
            .sort()
            .join('|');
        return `${this.phase}/${this.current}/${this.lastCapture ? 1 : 0}/${this.hasTermEvolve ? 1 : 0}/${ps}`;
    }
}

// ─── valutazione ─────────────────────────────────────────────────────────────

/**
 * Distanza Chebyshev dalla casella vuota più vicina, per anelli crescenti.
 * Identica al vecchio scan completo delle 80 caselle, ma sui board aperti
 * del meta raider esce quasi sempre al primo anello (~8 letture vs 80).
 */
function nearestEmptyDist(board, cx, cy) {
    for (let r = 1; r <= 9; r++) {
        const x0 = cx - r, x1 = cx + r, y0 = cy - r, y1 = cy + r;
        const xa = x0 < 0 ? 0 : x0, xb = x1 >= W ? W - 1 : x1;
        if (y0 >= 0) for (let x = xa; x <= xb; x++) if (board[y0 * W + x] === undefined) return r;
        if (y1 < H) for (let x = xa; x <= xb; x++) if (board[y1 * W + x] === undefined) return r;
        const ya = y0 + 1 < 0 ? 0 : y0 + 1, yb = y1 - 1 >= H ? H - 1 : y1 - 1;
        if (x0 >= 0) for (let y = ya; y <= yb; y++) if (board[y * W + x0] === undefined) return r;
        if (x1 < W) for (let y = ya; y <= yb; y++) if (board[y * W + x1] === undefined) return r;
    }
    return 99;
}

function evaluate(sim, me) {
    const opp = opponentOf(me);
    let myKing = null, oppKing = null;
    let score = 0;
    // Passata UNICA su sim.pieces (v024): raccoglie tutto ciò che le vecchie
    // 4 passate ricavavano (materiale, re, cicaciare, regine, conteggi cibo/
    // CR/muro e la lista del cibo nemico per il gradiente della regina).
    const pieces = sim.pieces;
    const myCicaciare = [];
    const myQueens = [];
    const oppQueensArr = [];
    const oppFoodArr = [];
    let myFood = 0, oppFood = 0;
    let myCR = 0, oppCR = 0, myWallFood = 0, oppWallFood = 0;
    for (let i = 0; i < pieces.length; i++) {
        const p = pieces[i];
        const t = p.type;
        const mine = p.player === me;
        score += (mine ? 1 : -1) * p.c * 100;
        if (t === 'SGUSCIO' || t === 'ZOMPINO' || t === 'ONISCOGLIO') {
            if (mine) myFood++;
            else { oppFood++; oppFoodArr.push(p); }
        } else if (t === 'REGINA_TERRORMITE') {
            if (mine) myQueens.push(p); else oppQueensArr.push(p);
        } else if (t === 'CERVOROLLANTE') {
            if (mine) myCR++; else oppCR++;
        } else if (t === 'TERMITICI' || t === 'TERMICIDIALI') {
            if (mine) myWallFood++; else oppWallFood++;
        } else if (t === 'CICACIARA') {
            if (mine) myCicaciare.push(p);
        } else if (t === 'RE' || t === 'SGUSCIOPENDRA' || t === 'CROWN') {
            if (mine) myKing = p; else oppKing = p;
        }
    }
    // Stati "zombie" (bug reale: la vittoria da cattura del re viene
    // SOVRASCRITTA dalla fase mossa-extra-cicaciara se il senza-re CATTURA e
    // l'avversario ha una cicaciara → la partita può proseguire senza re fino
    // all'aggiudicazione, che i re li IGNORA). Quindi: re nemico mancante =
    // bonus enorme MA NON terminale — si continua a giocare bene (materiale,
    // caccia alla vittoria dichiarata); re mio mancante = malus enorme ma si
    // lotta per l'aggiudicazione (difesa zombie: catturare per non far mai
    // dichiarare la vittoria). La ricerca vede la dichiarazione vera tramite
    // la fase del sim (endTurn replicato), che domina il bonus (WIN-1 > BIG).
    const BIG = 300000;
    if (!oppKing) score += BIG;
    if (!myKing) score -= BIG;
    if (!oppKing || !myKing) return score;

    // riparo del re: alleati adiacenti
    let shelter = 0;
    for (const d of DIRS) {
        const t = sim.at(myKing.x + d.x, myKing.y + d.y);
        if (t && t.player === me) shelter++;
        const t2 = sim.at(oppKing.x + d.x, oppKing.y + d.y);
        if (t2 && t2.player === opp) shelter--;
    }
    score += shelter * 10;

    // Razzia: la Regina Terrormite trasforma gli sgusci nemici in termitici
    // (+10/cattura). Due termini:
    // 1. gradiente verso il cibo più vicino (per uscire dall'orizzonte);
    // 2. BONUS DI ESISTENZA proporzionale al cibo rimasto: la regina vale il
    //    suo costo PIÙ il raccolto futuro, quindi non va scambiata alla pari
    //    finché c'è cibo (in v010 si faceva mangiare da un termitico dopo 3
    //    razzie: "pareggio" per l'eval, disastro per il raccolto).
    // Simmetrico: vale anche per le regine avversarie contro il mio cibo.
    {
        const oppQueens = oppQueensArr.length;
        // Il Cervorollante vale il suo costo PIÙ il raccolto che può falciare
        // (sgusci di chiunque, termitici/termicidiali/zompini nemici, senza
        // fermarsi). Finché c'è cibo non va scambiato alla pari. Simmetrico.
        if (myCR)
            score += Math.min(220, oppFood * 6 + oppWallFood * 12) * Math.min(myCR, 2);
        if (oppCR)
            score -= Math.min(220, myFood * 6 + myWallFood * 12) * Math.min(oppCR, 2);
        if (myQueens.length && oppFood) {
            score += Math.min(oppFood * 35, 280) * Math.min(myQueens.length, 2);
            let bestD = 99;
            for (let qi = 0; qi < myQueens.length; qi++) {
                const q = myQueens[qi];
                for (let fi = 0; fi < oppFoodArr.length; fi++) {
                    const p = oppFoodArr[fi];
                    const dx = Math.abs(p.x - q.x), dy = Math.abs(p.y - q.y);
                    const d = dx > dy ? dx : dy;
                    if (d < bestD) bestD = d;
                }
            }
            if (bestD < 99)
                score -= bestD * 8;
        }
        if (oppQueens && myFood)
            score -= Math.min(myFood * 35, 280) * Math.min(oppQueens, 2);

        // Sicurezza re vs CR: un CR nemico cattura il re se ha una LINEA
        // (riga/colonna/diagonale) in cui ogni pezzo intermedio è perforabile
        // (sgusci di chiunque, miei zompini/termitici/termicidiali). Solo un
        // pezzo che FERMA lo slide protegge: un mio pezzo non-perforabile o
        // un pezzo LORO non-sguscio. Penalità per ogni raggio aperto del mio
        // re (e bonus simmetrico sui raggi aperti del re nemico).
        if (oppCR || myCR) {
            const openRays = (king, enemySide) => {
                let open = 0;
                for (const d of DIRS) {
                    let x = king.x + d.x, y = king.y + d.y;
                    let blocked = false;
                    while (x >= 0 && x < W && y >= 0 && y < H) {
                        const t = sim.board[y * W + x];
                        if (t !== undefined && t.type !== 'SGUSCIO') {
                            if (t.player === enemySide) {
                                // pezzo del lato del CR: blocca il suo slide
                                // (tranne che sia il CR stesso: linea aperta)
                                if (t.type !== 'CERVOROLLANTE') blocked = true;
                                break;
                            }
                            // pezzo del lato del re: blocca solo se non perforabile
                            if (t.type !== 'ZOMPINO' && t.type !== 'TERMITICI' && t.type !== 'TERMICIDIALI') {
                                blocked = true;
                                break;
                            }
                        }
                        x += d.x; y += d.y;
                    }
                    if (!blocked) open++;
                }
                return open;
            };
            if (oppCR) score -= openRays(myKing, opp) * 18;
            if (myCR) score += openRays(oppKing, me) * 18;
        }
        // Sicurezza re vs regina nemica: è un leaper (2 caselle/cavallo),
        // il riparo non la ferma — conta solo la DISTANZA (o ucciderla).
        // Vista in seed3 self-play: 218 vs 52 di materiale e re catturato.
        for (let qi = 0; qi < oppQueensArr.length; qi++) {
            const p = oppQueensArr[qi];
            const dx = Math.abs(p.x - myKing.x), dy = Math.abs(p.y - myKing.y);
            const d = dx > dy ? dx : dy;
            if (d < 5) score -= (5 - d) * 25;
        }
        for (let qi = 0; qi < myQueens.length; qi++) {
            const p = myQueens[qi];
            const dx = Math.abs(p.x - oppKing.x), dy = Math.abs(p.y - oppKing.y);
            const d = dx > dy ? dx : dy;
            if (d < 5) score += (5 - d) * 25;
        }
    }

    // Pompa: attira la cicaciara verso la casella vuota più vicina, così il
    // riempimento continua anche oltre l'orizzonte di ricerca.
    if (myCicaciare.length) {
        const board = sim.board;
        for (let ci = 0; ci < myCicaciare.length; ci++) {
            const cic = myCicaciare[ci];
            const best = nearestEmptyDist(board, cic.x, cic.y);
            if (best < 99)
                score -= best * 6;
        }
    }
    return score;
}

// ─── ricerca ─────────────────────────────────────────────────────────────────

class Timeout extends Error {}

// Tavola Zobrist: chiavi per (tipo, giocatore, x, y) + stato di fase.
const TYPE_INDEX = {};
{
    let i = 0;
    for (const t of Object.keys(COST))
        TYPE_INDEX[t] = i++;
}
const ZOBRIST = (() => {
    let s = 0x9e3779b9;
    const next = () => {
        s ^= s << 13; s >>>= 0;
        s ^= s >>> 17;
        s ^= s << 5; s >>>= 0;
        return s >>> 0;
    };
    const n = Object.keys(COST).length * 2 * W * H;
    const t1 = new Uint32Array(n), t2 = new Uint32Array(n);
    for (let i = 0; i < n; i++) { t1[i] = next(); t2[i] = next(); }
    const misc1 = new Uint32Array(64), misc2 = new Uint32Array(64);
    for (let i = 0; i < 64; i++) { misc1[i] = next(); misc2[i] = next(); }
    return { t1, t2, misc1, misc2 };
})();
const PHASE_INDEX = { [PLAY]: 0, [TERMICIDIALI_MOVE]: 1, [CICACIARA_MOVE]: 2, [SETUP]: 3, [WHITE_WIN]: 4, [BLACK_WIN]: 5, [DRAW]: 6 };

function pieceZi(type, player) {
    return ((TYPE_INDEX[type] || 0) * 2 + (player === WHITE ? 0 : 1)) * W * H;
}

const HASH_OUT = { h1: 0, h2: 0 };

function hashSim(sim) {
    let h1 = 0, h2 = 0;
    const pieces = sim.pieces;
    for (let i = 0; i < pieces.length; i++) {
        const p = pieces[i];
        const idx = p.zi + p.y * W + p.x;
        h1 ^= ZOBRIST.t1[idx];
        h2 ^= ZOBRIST.t2[idx];
        if (p.timer === 1) { h1 = (h1 + 0x85ebca6b) >>> 0; h2 = (h2 + 0xc2b2ae35) >>> 0; }
    }
    const m = ((PHASE_INDEX[sim.phase] || 0) << 3) | ((sim.current === WHITE ? 0 : 1) << 2) |
        ((sim.lastCapture ? 1 : 0) << 1) | (sim.hasTermEvolve ? 1 : 0);
    h1 ^= ZOBRIST.misc1[m & 63];
    h2 ^= ZOBRIST.misc2[m & 63];
    h1 = (h1 + sim.moved.length * 0x27d4eb2f) >>> 0;
    HASH_OUT.h1 = h1 >>> 0; HASH_OUT.h2 = h2 >>> 0;
    return HASH_OUT;
}

const TT_EXACT = 0, TT_LOWER = 1, TT_UPPER = 2;

class Searcher {
    constructor(sim, me, deadline) {
        this.sim = sim;
        this.me = me;
        this.deadline = deadline;
        this.nodes = 0;
        this.killers = [];
        this.tt = new Map();
        // history heuristic: mossa quieta che ha causato cutoff → priorità
        this.history = new Map();
    }

    histKey(m) { return (m.pid << 7) | (m.y * W + m.x); }

    order(moves, depth, prevBest) {
        const sim = this.sim;
        const killer = this.killers[depth];
        for (let i = 0; i < moves.length; i++) {
            const m = moves[i];
            let s = 0;
            if (prevBest && m.pid === prevBest.pid && m.x === prevBest.x && m.y === prevBest.y && m.t === prevBest.t)
                s = 1000000;
            else if (m.t === 'CATTURA' || m.t === 'ZOMBIFICA' || (m.d && m.d > 0)) {
                const victim = sim.at(m.x, m.y);
                s = 10000 + (victim ? victim.c * 10 : 0) + (m.d ? m.d * 10 : 0);
                const mover = sim.byId(m.pid);
                if (mover) s -= mover.c;
            } else if (killer && m.pid === killer.pid && m.x === killer.x && m.y === killer.y)
                s = 5000;
            else
                s = this.history.get(this.histKey(m)) || 0;
            m.s = s;
        }
        moves.sort((a, b) => b.s - a.s);
        return moves;
    }

    /** Quiescence: solo catture, con stand-pat. */
    qsearch(alpha, beta, qdepth) {
        if ((++this.nodes & 255) === 0 && Date.now() > this.deadline)
            throw new Timeout();
        const sim = this.sim;
        const me = this.me;

        if (TERMINAL.includes(sim.phase))
            return sim.phase === DRAW ? 0
                : (sim.phase === WHITE_WIN) === (me === WHITE) ? WIN - 1 : -WIN + 1;
        // (niente scorciatoia hasKing: gli stati senza re NON sono terminali
        // nel gioco reale — v. bug overwrite cicaciara; decide la fase.)

        const standPat = evaluate(sim, me);
        if (qdepth <= 0)
            return standPat;
        const side = sim.current;
        const maximizing = side === me;
        if (maximizing) {
            if (standPat >= beta) return standPat;
            if (standPat > alpha) alpha = standPat;
        } else {
            if (standPat <= alpha) return standPat;
            if (standPat < beta) beta = standPat;
        }

        const moves = sim.genMoves(side);
        if (moves.length === 0)
            return side === me ? -WIN + 2 : WIN - 2;
        const captures = [];
        for (let i = 0; i < moves.length; i++) {
            const m = moves[i];
            if (m.t === 'CATTURA' || m.t === 'ZOMBIFICA' || (m.d && m.d >= 9)) {
                // Gli sweep "quieti" del Cervorollante entrano in quiescence
                // solo se falciano materiale sostanzioso (>=9: un pezzo di
                // muro), altrimenti l'offerta infinita di sweep sugli sgusci
                // gonfierebbe l'albero.
                const victim = sim.at(m.x, m.y);
                m.s = (victim ? victim.c : 0) + (m.d || 0);
                captures.push(m);
            }
        }
        if (captures.length === 0)
            return standPat;
        captures.sort((a, b) => b.s - a.s);

        let best = standPat;
        const snap = sim.snapshot();
        for (const m of captures) {
            sim.make(m);
            const val = this.qsearch(alpha, beta, qdepth - 1);
            sim.restore(snap);
            if (maximizing) {
                if (val > best) best = val;
                if (val > alpha) alpha = val;
            } else {
                if (val < best) best = val;
                if (val < beta) beta = val;
            }
            if (beta <= alpha) break;
        }
        return best;
    }

    search(depth, alpha, beta) {
        if ((++this.nodes & 255) === 0 && Date.now() > this.deadline)
            throw new Timeout();
        const sim = this.sim;
        const me = this.me;

        if (TERMINAL.includes(sim.phase))
            return sim.phase === DRAW ? 0
                : (sim.phase === WHITE_WIN) === (me === WHITE) ? WIN - 1 : -WIN + 1;
        // (niente scorciatoia hasKing: gli stati senza re NON sono terminali
        // nel gioco reale — v. bug overwrite cicaciara; decide la fase.)
        if (depth <= 0)
            return this.qsearch(alpha, beta, 6);

        // TT probe
        const { h1, h2 } = hashSim(sim);
        const entry = this.tt.get(h1);
        let ttMove = null;
        if (entry && entry.h2 === h2) {
            ttMove = entry.best;
            if (entry.depth >= depth) {
                if (entry.flag === TT_EXACT)
                    return entry.value;
                if (entry.flag === TT_LOWER && entry.value > alpha) alpha = entry.value;
                else if (entry.flag === TT_UPPER && entry.value < beta) beta = entry.value;
                if (alpha >= beta)
                    return entry.value;
            }
        }

        const side = sim.current;
        const moves = sim.genMoves(side);
        if (moves.length === 0)
            return side === me ? -WIN + 2 : WIN - 2;

        const ordered = this.order(moves, depth, ttMove);
        const maximizing = side === me;
        let best = maximizing ? -Infinity : Infinity;
        let bestMove = null;
        const alpha0 = alpha, beta0 = beta;
        const cheapNode = sim.cheapStatus();
        let snap = null; // lazy: serve solo per i figli non-economici

        for (let i = 0; i < ordered.length; i++) {
            const m = ordered[i];
            const quiet = m.t !== 'CATTURA' && m.t !== 'ZOMBIFICA' && !(m.d && m.d >= 9);
            const u = cheapNode ? sim.tryCheapMake(m) : null;
            if (!u) {
                if (!snap) snap = sim.snapshot();
                sim.make(m);
            }
            let val;
            // LMR: mosse quiete tardive cercate ridotte con finestra nulla;
            // se sorprendono, ricerca piena.
            if (depth >= 3 && i >= 3 && quiet) {
                if (maximizing) {
                    val = this.search(depth - 2, alpha, alpha + 1);
                    if (val > alpha)
                        val = this.search(depth - 1, alpha, beta);
                } else {
                    val = this.search(depth - 2, beta - 1, beta);
                    if (val < beta)
                        val = this.search(depth - 1, alpha, beta);
                }
            } else {
                val = this.search(depth - 1, alpha, beta);
            }
            if (u) sim.undoCheap(u);
            else sim.restore(snap);
            if (maximizing) {
                if (val > best) { best = val; bestMove = m; }
                if (val > alpha) alpha = val;
            } else {
                if (val < best) { best = val; bestMove = m; }
                if (val < beta) beta = val;
            }
            if (beta <= alpha) {
                if (quiet) {
                    this.killers[depth] = m;
                    const k = this.histKey(m);
                    this.history.set(k, (this.history.get(k) || 0) + depth * depth);
                }
                break;
            }
        }

        // TT store
        let flag = TT_EXACT;
        if (best <= alpha0) flag = TT_UPPER;
        else if (best >= beta0) flag = TT_LOWER;
        const old = this.tt.get(h1);
        if (!old || old.depth <= depth)
            this.tt.set(h1, { h2, depth, value: best, flag, best: bestMove });
        return best;
    }

    rootSearch(rootMoves, maxDepth) {
        const sim = this.sim;
        let bestMove = null;
        let bestVal = -Infinity;
        const snap = sim.snapshot();

        for (let depth = 1; depth <= maxDepth; depth++) {
            let curBest = null;
            let curVal = -Infinity;
            let alpha = -Infinity;
            const ordered = this.order(rootMoves, depth, bestMove);
            try {
                for (const m of ordered) {
                    sim.restore(snap);
                    sim.make(m);
                    const val = this.search(depth - 1, alpha, Infinity);
                    if (val > curVal) {
                        curVal = val;
                        curBest = m;
                        if (val > alpha) alpha = val;
                    }
                }
            } catch (e) {
                sim.restore(snap);
                if (e instanceof Timeout) {
                    // Commit dell'iterazione parziale: l'ordering mette la PV
                    // in testa, quindi curBest è la PV riverificata a questa
                    // profondità o una mossa che l'ha superata — mai peggio
                    // del best della profondità precedente.
                    if (curBest !== null) {
                        bestMove = curBest;
                        bestVal = curVal;
                    }
                    break;
                }
                throw e;
            }
            sim.restore(snap);
            if (curBest !== null) {
                bestMove = curBest;
                bestVal = curVal;
            }
            if (Date.now() > this.deadline || bestVal >= WIN - 10)
                break;
        }
        return { move: bestMove, value: bestVal };
    }
}

// ─── piazzamento (euristica come v001) ───────────────────────────────────────

const X_ORDER = [4, 3, 5, 2, 6, 1, 7, 0];

function zoneRows(player) { return player === WHITE ? [7, 8, 9] : [0, 1, 2]; }
function backRow(player) { return player === WHITE ? 9 : 0; }

function freeSquaresFor(game, type, player) {
    const prev = game.selectedPieceType;
    game.selectedPieceType = type;
    const out = [];
    for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++)
            if (game.isValidPlacement({ x, y }, player))
                out.push({ x, y });
    game.selectedPieceType = prev;
    return out;
}

function countFreeOwn(game, player) {
    let n = 0;
    for (const y of zoneRows(player))
        for (let x = 0; x < W; x++)
            if (!game.getPieceAt({ x, y }))
                n++;
    return n;
}

function countFreeNeutral(game) {
    let n = 0;
    for (let y = 3; y <= 6; y++)
        for (let x = 0; x < W; x++)
            if (!game.getPieceAt({ x, y }))
                n++;
    return n;
}

const X_ORDER_EDGE = [7, 0, 6, 1, 5, 2, 4, 3];

function pickSquare(game, type, player, preferredRows, xOrder = X_ORDER) {
    const free = freeSquaresFor(game, type, player);
    if (free.length === 0) return null;
    for (const row of preferredRows)
        for (const x of xOrder)
            if (free.some((p) => p.x === x && p.y === row))
                return { x, y: row };
    return free[0];
}

/**
 * Piazzamento REATTIVO del Cervorollante (v027): mira al re nemico già
 * piazzato. Priorità per ogni riga candidata: stessa COLONNA del re
 * (lo sweep di apertura lo infila perforando sgusci/muro), poi la
 * DIAGONALE esatta, poi l'ordine centrale standard. Nei mirror l'apertura
 * è una corsa: chi è allineato per primo detta il duello (matto
 * d'apertura visto nelle tracce v019, ply 23).
 */
function pickSquareCR(game, player, preferredRows) {
    const free = freeSquaresFor(game, 'CERVOROLLANTE', player);
    if (free.length === 0) return null;
    let ek = null;
    for (const p of game.pieces) {
        if (!p || !p.position) continue;
        if (p.player !== player && (p.type === 'RE' || p.type === 'SGUSCIOPENDRA' || p.type === 'CROWN')) {
            ek = p.position;
            break;
        }
    }
    if (!ek) return pickSquare(game, 'CERVOROLLANTE', player, preferredRows);
    for (const row of preferredRows) {
        const dy = Math.abs(row - ek.y);
        const rank = (x) => (x === ek.x ? 0 : Math.abs(x - ek.x) === dy ? 1 : 2);
        let best = null, bestKey = Infinity;
        for (let i = 0; i < X_ORDER.length; i++) {
            const x = X_ORDER[i];
            if (!free.some((p) => p.x === x && p.y === row)) continue;
            const key = rank(x) * 100 + i;
            if (key < bestKey) { bestKey = key; best = { x, y: row }; }
        }
        if (best) return best;
    }
    return free[0];
}

function preferredRowsFor(type, player) {
    const fy = fwdY(player);
    const back = backRow(player);
    const front = back + 2 * fy;
    const mid = back + fy;
    switch (type) {
        case 'SGUSCIOPENDRA':
        case 'RE':
            return [back, mid];
        case 'TERMITICI':
            return [front, mid, back];
        case 'TERMICIDIALI':
            return [mid, front, back];
        case 'SGUSCIO':
            // Righe neutre SICURE prima (le tre più vicine), poi la quarta
            // neutra (sotto tiro dei termitici nemici ma pur sempre denial),
            // e SOLO INFINE la zona propria: uno sguscio in zona ruba una
            // casella a uno sciame di termitici (-54 statico potenziale).
            return [front + fy, front + 2 * fy, front + 3 * fy, front + 4 * fy, front, mid, back];
        case 'CICACIARA':
            return [mid, back, front];
        case 'NECROMANTIDE':
            // Accanto al re (ultima riga, centro): pezzo NON perforabile dal
            // CR nemico — blocca meccanicamente un raggio di matto verso il
            // re. Tutti i tentativi di king-safety nell'EVAL sono falliti
            // (v015, x-esc, v023); questo è un blocco fisico, non un termine.
            return [back, mid, front];
        case 'REGINA_TERRORMITE':
            // In prima linea: da lì le righe neutre (il cibo) sono a 1-2 salti.
            return [front, mid, back];
        case 'CERVOROLLANTE':
            // In prima linea: colonne/diagonali aperte verso le righe neutre
            // (gli sgusci non lo bloccano: li distrugge passando).
            return [front, mid, back];
        default:
            return [mid, front, back];
    }
}

function choosePlacementImpl(game) {
    const me = game.currentPlayer;

    if (game.swarmPlacementCount > 0 && game.swarmPieceType) {
        const type = game.swarmPieceType;
        const pos = pickSquare(game, type, me, preferredRowsFor(type, me));
        return pos ? { pieceType: type, position: pos } : null;
    }

    const avail = game.AvailablePieces(me).filter((a) => a.available).map((a) => a.type);
    if (avail.length === 0) return null;

    const myPieces = game.pieces.filter((p) => p.player === me);
    const freeOwn = countFreeOwn(game, me);
    const cicaciaraCount = myPieces.filter((p) => p.type === 'CICACIARA').length;
    const termiticiCount = myPieces.filter((p) => p.type === 'TERMITICI').length;
    const queenCount = myPieces.filter((p) => p.type === 'REGINA_TERRORMITE').length;
    const points = game.points[me];

    // SQUADRA RAIDER (v019): RE 1 + 2 CICACIARE 4 + 2 CERVOROLLANTI 20 +
    // REGINA 9 + NECROMANTIDE 6 = 40 esatti. NIENTE sciami, NIENTE sgusci:
    // nell'era-CR il muro è cibo per il CR nemico e refurtiva per la SUA
    // evoluzione globale; gli sgusci sono +10 a razzia per la SUA regina.
    // Qui i loro raider muoiono di fame mentre i miei falciano ~130 di
    // materiale statico indifeso. Le cicaciare pompano (+1/mossa) e danno
    // alla ricerca la mossa extra dopo ogni cattura subita.
    // Ripieghi (libro invadente): priorità CR > regina > NEC > 2a cicaciara;
    // se il libro ha già dato sciami, si tengono (materiale gratis) ma non
    // se ne comprano altri; punti avanzati → sgusci (ultima spiaggia).
    const crCount = myPieces.filter((p) => p.type === 'CERVOROLLANTE').length;
    const necCount = myPieces.filter((p) => p.type === 'NECROMANTIDE').length;

    let type = null;
    if (myPieces.length === 0) {
        // RE (1 pt): i 2 punti risparmiati vs SGUSCIOPENDRA pagano la 2a cic.
        type = avail.includes('RE') ? 'RE'
            : avail.includes('SGUSCIOPENDRA') ? 'SGUSCIOPENDRA' : avail[0];
    } else if (cicaciaraCount < 1 && avail.includes('CICACIARA')) {
        // La pompa/riciclo + mossa extra su ogni cattura subita.
        type = 'CICACIARA';
    } else if (crCount < 2 && points >= 10 && avail.includes('CERVOROLLANTE')) {
        type = 'CERVOROLLANTE';
    } else if (queenCount < 1 && points >= 9 && avail.includes('REGINA_TERRORMITE')) {
        type = 'REGINA_TERRORMITE';
    } else if (necCount < 1 && points >= 6 && avail.includes('NECROMANTIDE')) {
        // Cavallo + cattura multipla frontale (3 caselle → zompini propri):
        // non-perforabile, quindi anche scudo contro il CR nemico.
        type = 'NECROMANTIDE';
    } else if (cicaciaraCount < 2 && points >= 2 && avail.includes('CICACIARA')) {
        type = 'CICACIARA';
    } else if (avail.includes('SGUSCIO')) {
        // Ultima spiaggia per punti spaiati (dovrebbe essere raro).
        type = 'SGUSCIO';
    } else {
        let best = null, bestCost = -1;
        for (const t of avail) {
            const c = COST[t] || 0;
            if (c > bestCost && freeSquaresFor(game, t, me).length > 0) {
                best = t; bestCost = c;
            }
        }
        type = best;
    }

    if (!type) return null;
    // La cicaciara pompa meglio partendo dal bordo (meno intasamento al centro).
    const xOrder = type === 'CICACIARA' ? X_ORDER_EDGE : X_ORDER;
    const pos = type === 'CERVOROLLANTE'
        ? pickSquareCR(game, me, preferredRowsFor(type, me))
        : pickSquare(game, type, me, preferredRowsFor(type, me), xOrder);
    if (!pos) {
        for (const t of avail) {
            const p = pickSquare(game, t, me, preferredRowsFor(t, me));
            if (p) return { pieceType: t, position: p };
        }
        return null;
    }
    return { pieceType: type, position: pos };
}

// ─── radice: mosse reali → sim ───────────────────────────────────────────────

/** Mosse pseudo-legali dal gioco REALE (garantite eseguibili dall'arena). */
function realRootMoves(game, player) {
    const out = [];
    let pieces;
    if (game.phase === CICACIARA_MOVE)
        pieces = game.pieces.filter((p) => p.player === player && p.type === 'CICACIARA');
    else if (game.phase === TERMICIDIALI_MOVE) {
        const moved = new Set(game.termicidialiMovedThisTurn || []);
        pieces = game.pieces.filter((p) => p.player === player && p.type === 'TERMICIDIALI' && !moved.has(p.id));
    } else
        pieces = game.pieces.filter((p) => p.player === player);

    for (const piece of pieces) {
        if (!piece.position) continue;
        let moves;
        try {
            moves = piece.getValidMoves(game, true) || [];
        } catch (e) {
            continue;
        }
        for (const move of moves) {
            if (move.type === 'DISTRUZIONE') continue;
            if (!inBoard(move.x, move.y)) continue;
            if (move.x === piece.position.x && move.y === piece.position.y) continue;
            out.push({ pieceId: piece.id, move });
        }
    }
    return out;
}

function chooseMoveImpl(game, budgetMs) {
    const start = Date.now();
    const deadline = start + Math.max(20, Math.min(budgetMs * 0.9, budgetMs - 10));
    const me = game.currentPlayer;

    game._sideEffectsDepth = 1;
    const rootMoves = realRootMoves(game, me);
    if (rootMoves.length === 0)
        return null;
    if (rootMoves.length === 1)
        return { pieceId: rootMoves[0].pieceId, move: rootMoves[0].move };

    const sim = Sim.fromGame(game);
    const simMoves = rootMoves.map((rm) => ({
        pid: rm.pieceId,
        x: rm.move.x,
        y: rm.move.y,
        t: rm.move.type,
        real: rm,
    }));

    // guardia catena termicidiali: escludi mosse che portano a catene incompletabili
    const hasTermicidiali = sim.pieces.some((p) => p.player === me && p.type === 'TERMICIDIALI');
    let candidates = simMoves;
    if (hasTermicidiali) {
        const snap = sim.snapshot();
        const safe = simMoves.filter((m) => {
            const piece = sim.byId(m.pid);
            if (!piece || piece.type !== 'TERMICIDIALI') return true;
            sim.restore(snap);
            sim.make(m);
            let guard = 0;
            let ok = true;
            while (sim.phase === TERMICIDIALI_MOVE && sim.current === me && guard++ < 12) {
                const chainMoves = sim.genMoves(me);
                if (chainMoves.length === 0) { ok = false; break; }
                sim.make(chainMoves[0]);
            }
            sim.restore(snap);
            return ok;
        });
        if (safe.length > 0)
            candidates = safe;
    }

    const searcher = new Searcher(sim, me, deadline);
    const { move } = searcher.rootSearch(candidates, 9);
    const chosen = move || candidates[0];
    return { pieceId: chosen.real.pieceId, move: chosen.real.move };
}

// ─── interfaccia ─────────────────────────────────────────────────────────────

export default {
    id: 'fable/v028',
    name: 'Squadra Raider XXVIII — gioco post-cattura-re (partite zombie)',

    choosePlacement(game, budgetMs) {
        try {
            return choosePlacementImpl(game);
        } catch (e) {
            const me = game.currentPlayer;
            const types = game.swarmPlacementCount > 0 && game.swarmPieceType
                ? [game.swarmPieceType]
                : game.AvailablePieces(me).filter((a) => a.available).map((a) => a.type);
            for (const t of types) {
                const free = freeSquaresFor(game, t, me);
                if (free.length > 0)
                    return { pieceType: t, position: free[0] };
            }
            return null;
        }
    },

    chooseMove(game, budgetMs) {
        try {
            return chooseMoveImpl(game, budgetMs);
        } catch (e) {
            try {
                game._sideEffectsDepth = 1;
                const moves = realRootMoves(game, game.currentPlayer);
                return moves.length ? { pieceId: moves[0].pieceId, move: moves[0].move } : null;
            } catch (e2) {
                return null;
            }
        }
    },
};

// esportazioni per i test di equivalenza
export { Sim, evaluate, Searcher, realRootMoves };

/**
 * sonnet/v002 — motore alpha-beta scritto da zero per Artropodi Scacchistici.
 *
 * Non importa js/ai.js (proibito dal contratto). Importa solo Game (per
 * clonare stati durante la ricerca) e le costanti di fase/giocatore da
 * js/constants.js: fanno parte del motore di gioco stesso, non sono una
 * dipendenza esterna, e girano identiche in Node e nel browser.
 *
 * Rispetto a v001 (0.500 poi 0.400 contro _baseline su due batch da 10
 * partite, mai un bug ma nemmeno un vantaggio dimostrato): un replay mossa-
 * per-mossa di una sconfitta pesante ha mostrato che le partite si
 * decidono quasi sempre in fase di piazzamento + primi scambi — il
 * centrocampo spesso si blocca in una posizione statica per centinaia di
 * mosse fino al limite, aggiudicata al materiale che era già fissato molto
 * prima. `bestOfCandidates` normalizzava il punteggio dividendolo per il
 * costo del pezzo (come js/ai.js): con un bonus posizionale dell'ordine di
 * pochi decimi, dividere per 9-15 lo rende trascurabile, spingendo verso
 * eserciti fatti di sciami economici invece di pezzi di battaglia. Qui la
 * normalizzazione è rimossa e il peso di pointsDiff è calibrato a 1.0 così
 * il costo speso e il materiale guadagnato si annullano a vicenda,
 * lasciando decidere l'euristica posizionale pura. Vedi NOTES.md.
 *
 * Idee chiave rispetto a un semplice alpha-beta:
 *  - "nessuna mossa legale in PLAY = sconfitta immediata" viene rilevato
 *    dalla ricerca stessa (non solo dal motore di gioco a fine turno, che
 *    durante la ricerca ha gli side-effect sospesi e non lo farebbe).
 *  - le catture del Re non vengono mai scartate dal filtro "cattura
 *    sfavorevole" della quiescence, altrimenti un Re catturabile da un pezzo
 *    costoso sfuggirebbe alla ricerca tattica.
 *  - niente rivalidazione delle mosse pseudo-legali con getValidMoves() reale
 *    a fine ricerca: quel percorso passa da canCompleteTurnSafely, che su
 *    sciami affollati può costare centinaia di ms a chiamata (vedi commento
 *    su finalizeMove) — il rischio di sforare il budget supera il beneficio.
 */

import { Game } from '../../../js/game.js';
import {
    WHITE, PLAY, CICACIARA_MOVE, TERMICIDIALI_MOVE,
    WHITE_WIN, BLACK_WIN, DRAW, BOARD_WIDTH, BOARD_HEIGHT,
} from '../../../js/constants.js';

const WIN_SCORE = 100000;
const KING_DANGER_VALUE = 40; // valore "pericolo" del Re nell'euristica di esposizione (non economico)
const QUIESCENCE_DEPTH = 4;
const TERMINAL_PHASES = new Set([WHITE_WIN, BLACK_WIN, DRAW]);

const ORTHO = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];
const DIAG = [{ x: 1, y: 1 }, { x: 1, y: -1 }, { x: -1, y: 1 }, { x: -1, y: -1 }];
const ALL8 = [...ORTHO, ...DIAG];

// ─── Utilità di base ──────────────────────────────────────────────────────

function inBoard(x, y) {
    return x >= 0 && x < BOARD_WIDTH && y >= 0 && y < BOARD_HEIGHT;
}
function chebyshev(a, b) {
    return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}
function materialCost(game, type) {
    const info = game.pieceTypes[type];
    if (!info) return 0;
    return info.cost / (info.swarmCount || 1);
}
function dangerCost(game, type) {
    const info = game.pieceTypes[type];
    if (!info) return 0;
    if (info.isKing) return KING_DANGER_VALUE;
    return info.cost / (info.swarmCount || 1);
}

/** Nuovo Game "scratch" pronto per la ricerca: mode locale (niente
 * trigger AI/LLM), side-effect sospesi (niente controlli costosi di
 * scacco/promozione/stallo dentro endTurn). */
function freshChild(pieceTypes, state) {
    const g = new Game(pieceTypes);
    // loadGameState sovrascrive mode dallo snapshot (che porta 'AI' dal gioco
    // reale): va impostato 'local' DOPO, altrimenti handleSetupClick può
    // scatenare triggerAlphaBetaAI (chiama ai.js — proibito — via setTimeout
    // ricorsivo, mai neutralizzato per i Game costruiti a mano).
    g._sideEffectsDepth = 1;
    g.loadGameState(state);
    g.mode = 'local';
    g.triggerAlphaBetaAI = () => {};
    g.LLMPlay = async () => {};
    return g;
}

/** Mosse pseudo-legali del giocatore, già filtrate dai marker non eseguibili
 * (es. "DISTRUZIONE" del Cervoceronte) e arricchite col riferimento al pezzo. */
function generateMoves(game, player) {
    const raw = game._generatePhaseMoves(player);
    if (!raw.length) return [];
    const byId = new Map();
    for (const p of game.pieces) byId.set(p.id, p);
    const out = [];
    for (const entry of raw) {
        const mv = entry.move;
        if (mv && mv.type === 'DISTRUZIONE') continue;
        const piece = byId.get(entry.pieceId);
        if (!piece) continue;
        out.push({ pieceId: entry.pieceId, move: mv, piece });
    }
    return out;
}

function traceLines(game, pos, dirs) {
    let controlled = 0;
    const hits = [];
    for (const d of dirs) {
        let cx = pos.x + d.x, cy = pos.y + d.y;
        while (inBoard(cx, cy)) {
            controlled++;
            const p = game.getPieceAt({ x: cx, y: cy });
            if (p) { hits.push(p); break; }
            cx += d.x; cy += d.y;
        }
    }
    return { controlled, hits };
}

// ─── Valutazione statica (usata in profondità nella ricerca: deve restare
// economica) ─────────────────────────────────────────────────────────────

function exposureScore(game, mine, theirs, costFn) {
    let total = 0;
    for (const p of mine) {
        const val = costFn(p.type);
        if (val <= 0) continue;
        let allies = 0;
        for (const a of mine) {
            if (a === p) continue;
            if (chebyshev(a.position, p.position) <= 1) allies++;
        }
        let threats = 0;
        let cheapestThreat = Infinity;
        for (const t of theirs) {
            if (chebyshev(t.position, p.position) <= 2) {
                threats++;
                const c = costFn(t.type);
                if (c < cheapestThreat) cheapestThreat = c;
            }
        }
        if (threats === 0) continue;
        if (allies === 0) total += val;
        else if (cheapestThreat < val) total += (val - cheapestThreat);
        else if (threats > allies) total += val * 0.25;
    }
    return total;
}

function evolutionBonus(game, player) {
    let bonus = 0;
    const opponent = game.getOpponent(player);
    const oppPointsLeft = game.points[opponent] || 0;
    const dir = player === WHITE ? -1 : 1;

    for (const p of game.pieces) {
        if (p.player !== player) continue;

        if (p.type === 'CERVOCERONTE') {
            let obstacles = 0, blocker = false;
            let cy = p.position.y + dir;
            while (cy >= 0 && cy < BOARD_HEIGHT) {
                const at = game.getPieceAt({ x: p.position.x, y: cy });
                if (at) {
                    obstacles++;
                    if (at.type === 'ONISCOGLIO' || at.type === 'ONISCONTRO') blocker = true;
                }
                cy += dir;
            }
            let base;
            if (blocker || obstacles >= 2) base = 0;
            else if (obstacles === 1) base = 1.0;
            else base = 2.5;
            bonus += base * Math.max(0, 1 - oppPointsLeft / 40);
        } else if (p.type === 'ONISCOGLIO') {
            const startRow = player === WHITE ? BOARD_HEIGHT - 1 : 0;
            const rows = Math.abs(p.position.y - startRow) / (BOARD_HEIGHT - 1);
            bonus += rows * (materialCost(game, 'ONISCONTRO') - materialCost(game, 'ONISCOGLIO'));
        }
    }

    const termitici = game.pieces.filter(p => p.player === player && p.type === 'TERMITICI').length;
    const termicidiali = game.pieces.filter(p => p.player === player && p.type === 'TERMICIDIALI').length;
    if (termitici > 0) bonus += 7 * Math.pow(termitici / 6, 1.5);
    if (termicidiali > 0) bonus += 13 * Math.pow(termicidiali / 4, 1.5);

    return bonus;
}

function synergyBonus(game, player) {
    let bonus = 0;
    const hasSgusciopendra = game.pieces.some(p => p.player === player && p.type === 'SGUSCIOPENDRA');
    if (hasSgusciopendra) {
        let count = game.pieces.filter(p => p.player === player && p.type === 'SGUSCIO').length;
        if (game.pieces.some(p => p.player === player && p.type === 'CICACIARA')) count *= 1.5;
        let v = -1.5;
        for (let i = 0; i < count; i++) v += Math.pow(0.7, i);
        bonus += v;
    }
    for (const p of game.pieces) {
        if (p.player !== player || p.type !== 'FORBICISSIMA') continue;
        let allies = 0;
        for (let dx = -1; dx <= 1; dx++)
            for (let dy = -1; dy <= 1; dy++) {
                if (dx === 0 && dy === 0) continue;
                const at = game.getPieceAt({ x: p.position.x + dx, y: p.position.y + dy });
                if (at && at.player === player) allies++;
            }
        bonus += allies * 0.12;
    }
    return bonus;
}

function mobilityBonus(game, player) {
    let bonus = 0;
    for (const p of game.pieces) {
        if (p.player !== player) continue;
        const info = game.pieceTypes[p.type];
        const n = info?.relativeMoves?.length || 0;
        bonus += n * 0.008;
        if (p.position.x >= 2 && p.position.x <= 5 && p.position.y >= 3 && p.position.y <= 6)
            bonus += n * 0.012;
    }
    return bonus;
}

function evaluate(game, rootPlayer) {
    if (game.phase === (rootPlayer === WHITE ? WHITE_WIN : BLACK_WIN)) return WIN_SCORE;
    if (game.phase === (rootPlayer === WHITE ? BLACK_WIN : WHITE_WIN)) return -WIN_SCORE;
    if (game.phase === DRAW) return 0;

    const opponent = game.getOpponent(rootPlayer);
    const mine = game.pieces.filter(p => p.player === rootPlayer && p.position);
    const theirs = game.pieces.filter(p => p.player === opponent && p.position);

    let score = 0;

    let myMaterial = 0, oppMaterial = 0;
    for (const p of mine) myMaterial += materialCost(game, p.type);
    for (const p of theirs) oppMaterial += materialCost(game, p.type);
    score += (myMaterial - oppMaterial);

    const myExposure = exposureScore(game, mine, theirs, t => dangerCost(game, t));
    const oppExposure = exposureScore(game, theirs, mine, t => dangerCost(game, t));
    score += oppExposure * 0.15 - myExposure * 0.45;

    score += evolutionBonus(game, rootPlayer) - evolutionBonus(game, opponent);
    score += synergyBonus(game, rootPlayer) - synergyBonus(game, opponent);
    score += mobilityBonus(game, rootPlayer) - mobilityBonus(game, opponent);

    const myKing = game.pieces.find(p => p.player === rootPlayer && game.pieceTypes[p.type]?.isKing);
    const oppKing = game.pieces.find(p => p.player === opponent && game.pieceTypes[p.type]?.isKing);
    if (myKing) {
        const homeRow = rootPlayer === WHITE ? BOARD_HEIGHT - 1 : 0;
        score -= Math.abs(myKing.position.y - homeRow) / 15;
    }
    if (oppKing) {
        const homeRow = opponent === WHITE ? BOARD_HEIGHT - 1 : 0;
        score += Math.abs(oppKing.position.y - homeRow) / 15;
    }

    return score;
}

// ─── Ordinamento mosse e killer moves ─────────────────────────────────────

function moveKey(m) {
    return `${m.pieceId}:${m.move.x},${m.move.y}`;
}

function makeKillerTable() {
    return new Map(); // depth -> [key, key]
}
function isKiller(table, depth, m) {
    const slot = table.get(depth);
    return !!slot && (slot[0] === moveKey(m) || slot[1] === moveKey(m));
}
function storeKiller(table, depth, m) {
    const key = moveKey(m);
    let slot = table.get(depth);
    if (!slot) { slot = [null, null]; table.set(depth, slot); }
    if (slot[0] === key) return;
    slot[1] = slot[0];
    slot[0] = key;
}

function orderMoves(game, moves, depth, killers) {
    const scored = moves.map(m => {
        const target = game.getPieceAt(m.move);
        const isCapture = !!(target && target.player !== m.piece.player);
        let priority = 0;
        if (isCapture) {
            const isKingCap = !!game.pieceTypes[target.type]?.isKing;
            if (isKingCap) priority = 1_000_000;
            else priority = 50_000 + (materialCost(game, target.type) - materialCost(game, m.piece.type)) * 100;
        } else if (isKiller(killers, depth, m)) {
            priority = 40_000;
        } else {
            const lastRow = m.piece.player === WHITE ? 0 : BOARD_HEIGHT - 1;
            if (m.move.y === lastRow) priority = 20_000;
        }
        return { m, priority };
    });
    scored.sort((a, b) => b.priority - a.priority);
    return scored.map(s => s.m);
}

// ─── Quiescence ────────────────────────────────────────────────────────────

function quiescence(game, alpha, beta, rootPlayer, qdepth, deadline) {
    const standPat = evaluate(game, rootPlayer);
    if (qdepth <= 0 || Date.now() > deadline) return standPat;

    const maximizing = game.currentPlayer === rootPlayer;
    if (maximizing) {
        if (standPat >= beta) return beta;
        if (standPat > alpha) alpha = standPat;
    } else {
        if (standPat <= alpha) return alpha;
        if (standPat < beta) beta = standPat;
    }

    const moves = generateMoves(game, game.currentPlayer);
    const captures = [];
    for (const m of moves) {
        const target = game.getPieceAt(m.move);
        if (!target || target.player === m.piece.player) continue;
        const isKingCap = !!game.pieceTypes[target.type]?.isKing;
        const see = materialCost(game, target.type) - materialCost(game, m.piece.type);
        // Le catture del Re non si scartano mai: non è uno scambio di
        // materiale, finisce la partita.
        if (!isKingCap && see < -1) continue;
        captures.push({ m, isKingCap, see });
    }
    if (captures.length === 0) return maximizing ? alpha : beta;
    captures.sort((a, b) => (Number(b.isKingCap) - Number(a.isKingCap)) || (b.see - a.see));

    const nodeState = game.getGameState(true);
    for (const c of captures) {
        if (Date.now() > deadline) break;
        const child = freshChild(game.pieceTypes, nodeState);
        const piece = child.pieces.find(p => p.id === c.m.pieceId);
        if (!piece) continue;
        piece.executeMove(c.m.move, child, false);

        const val = quiescence(child, alpha, beta, rootPlayer, qdepth - 1, deadline);
        if (maximizing) {
            if (val >= beta) return beta;
            if (val > alpha) alpha = val;
        } else {
            if (val <= alpha) return alpha;
            if (val < beta) beta = val;
        }
    }
    return maximizing ? alpha : beta;
}

// ─── Alpha-beta principale ────────────────────────────────────────────────

function alphaBeta(game, depth, alpha, beta, rootPlayer, deadline, killers) {
    if (Date.now() > deadline) return evaluate(game, rootPlayer);
    if (TERMINAL_PHASES.has(game.phase)) return evaluate(game, rootPlayer);
    if (depth === 0) return quiescence(game, alpha, beta, rootPlayer, QUIESCENCE_DEPTH, deadline);

    const moves = generateMoves(game, game.currentPlayer);
    if (moves.length === 0) {
        // Regola: chi non ha mosse legali nel proprio turno perde. Zero mosse
        // pseudo-legali implica zero mosse legali (il legale è un
        // sottoinsieme). Nelle fasi bonus (Cicaciara/Termicidiali) invece
        // zero mosse significa solo "fase saltata", non sconfitta: durante la
        // ricerca (side-effect sospesi) il motore di gioco non la corregge da
        // solo, quindi qui va trattata come quiete, non come terminale.
        if (game.phase === PLAY)
            return game.currentPlayer === rootPlayer ? -WIN_SCORE : WIN_SCORE;
        return evaluate(game, rootPlayer);
    }

    const ordered = orderMoves(game, moves, depth, killers);
    const nodeState = game.getGameState(true);
    const maximizing = game.currentPlayer === rootPlayer;
    let best = maximizing ? -Infinity : Infinity;

    for (const m of ordered) {
        if (Date.now() > deadline) break;
        const child = freshChild(game.pieceTypes, nodeState);
        const piece = child.pieces.find(p => p.id === m.pieceId);
        if (!piece) continue;
        piece.executeMove(m.move, child, false);

        const val = alphaBeta(child, depth - 1, alpha, beta, rootPlayer, deadline, killers);

        if (maximizing) {
            if (val > best) best = val;
            if (val > alpha) alpha = val;
        } else {
            if (val < best) best = val;
            if (val < beta) beta = val;
        }
        if (alpha >= beta) {
            storeKiller(killers, depth, m);
            break;
        }
    }
    return best;
}

// ─── Root: chooseMove ──────────────────────────────────────────────────────

// NB: niente rivalidazione con getValidMoves() reale qui. Quel percorso
// passa da game.validMove -> canCompleteTurnSafely, una ricerca con un cap a
// nodi (non a tempo) che su sciami Termitici/Termicidiali affollati può
// costare centinaia di ms per singola chiamata (bug noto, vedi git log): con
// budget di poche decine di ms rischia di sforare il tempo molto più del
// beneficio di sicurezza che offre. La ricerca lavora già su mosse
// pseudo-legali e l'euristica di esposizione del Re scoraggia i suicidi.
function finalizeMove(cand) {
    return { pieceId: cand.pieceId, move: cand.move };
}

function chooseMove(game, budgetMs) {
    const start = Date.now();
    const deadline = start + Math.max(5, budgetMs * 0.80);
    const rootPlayer = game.currentPlayer;

    const rootMoves = generateMoves(game, rootPlayer);
    if (rootMoves.length === 0) return null;
    if (rootMoves.length === 1) return finalizeMove(rootMoves[0]);

    const rootState = game.getGameState(true);
    const killers = makeKillerTable();

    let ranked = orderMoves(game, rootMoves, 0, killers).map(m => ({ m, score: 0 }));
    let bestMove = ranked[0].m;

    for (let depth = 1; depth <= 24; depth++) {
        if (depth > 1 && Date.now() > start + budgetMs * 0.5) break;

        const order = ranked.map(r => r.m);
        let alpha = -Infinity;
        const beta = Infinity;
        let currentBest = null;
        let currentScore = -Infinity;
        const currentRanked = [];
        let aborted = false;

        for (const m of order) {
            if (Date.now() > deadline) { aborted = true; break; }
            const child = freshChild(game.pieceTypes, rootState);
            const piece = child.pieces.find(p => p.id === m.pieceId);
            if (!piece) continue;
            piece.executeMove(m.move, child, false);

            const val = alphaBeta(child, depth - 1, alpha, beta, rootPlayer, deadline, killers);
            currentRanked.push({ m, score: val });
            if (val > currentScore) {
                currentScore = val;
                currentBest = m;
                if (val > alpha) alpha = val;
            }
        }

        if (currentBest) {
            if (!aborted) {
                bestMove = currentBest;
                ranked = currentRanked.sort((a, b) => b.score - a.score);
                if (currentScore >= WIN_SCORE - 1000) break;
            } else if (currentRanked.length === ranked.length) {
                // Depth abortita ma abbiamo comunque visto tutte le mosse
                // radice con alpha-beta parziale: aggiorna comunque l'ordine.
                bestMove = currentBest;
                ranked = currentRanked.sort((a, b) => b.score - a.score);
            }
        }
        if (Date.now() > deadline) break;
    }

    return finalizeMove(bestMove);
}

// ─── Root: choosePlacement ──────────────────────────────────────────────────

function ownRows(player) {
    return player === WHITE ? [BOARD_HEIGHT - 3, BOARD_HEIGHT - 2, BOARD_HEIGHT - 1] : [0, 1, 2];
}
const NEUTRAL_ROWS = [3, 4, 5, 6];

function emptyPositions(game, rows) {
    const out = [];
    for (const y of rows)
        for (let x = 0; x < BOARD_WIDTH; x++)
            if (!game.getPieceAt({ x, y })) out.push({ x, y });
    return out;
}

function placementHeuristic(game, type, pos, player, king) {
    const opponent = game.getOpponent(player);
    let score = (3.5 - Math.abs(pos.x - 3.5)) * 0.05;

    if (king && ['ONISCOGLIO', 'ONISCONTRO', 'SGUSCIO', 'ZOMPINO'].includes(type)) {
        const d = chebyshev(king.position, pos);
        if (d <= 2) score += 0.9 - d * 0.2;
    }

    switch (type) {
        case 'SGUSCIO': {
            if (king) {
                for (const ep of game.pieces) {
                    if (ep.player !== opponent) continue;
                    if ((ep.type === 'TORRE' || ep.type === 'CERVOROLLANTE' || ep.type === 'REGINA' || ep.type === 'REGINA_TERRORMITE' || ep.type === 'CERVOCERONTE') &&
                        (ep.position.x === king.position.x || ep.position.y === king.position.y)) {
                        const onLine = (ep.position.x === king.position.x && pos.x === king.position.x) ||
                            (ep.position.y === king.position.y && pos.y === king.position.y);
                        if (onLine) score += 0.7;
                    }
                    if ((ep.type === 'ALFIERE' || ep.type === 'CERVOROLLANTE' || ep.type === 'REGINA' || ep.type === 'REGINA_TERRORMITE') &&
                        Math.abs(ep.position.x - king.position.x) === Math.abs(ep.position.y - king.position.y)) {
                        const dx1 = Math.sign(king.position.x - ep.position.x), dy1 = Math.sign(king.position.y - ep.position.y);
                        const dx2 = pos.x - ep.position.x, dy2 = pos.y - ep.position.y;
                        if (Math.abs(dx2) === Math.abs(dy2) && Math.sign(dx2) === dx1 && Math.sign(dy2) === dy1) score += 0.6;
                    }
                }
            }
            for (const ap of game.pieces)
                if (ap.player === player && ap.type === 'FORBICISSIMA' && chebyshev(ap.position, pos) === 1) score += 0.4;
            break;
        }
        case 'CERVOCERONTE': {
            for (const ep of game.pieces)
                if (ep.player === opponent && (ep.type === 'ONISCOGLIO' || ep.type === 'ONISCONTRO') && ep.position.x === pos.x)
                    score -= 0.8;
            break;
        }
        case 'CERVOROLLANTE': case 'REGINA': case 'REGINA_TERRORMITE': case 'TORRE': case 'ALFIERE': {
            const dirs = type === 'ALFIERE' ? DIAG : (type === 'TORRE' ? ORTHO : ALL8);
            const { controlled, hits } = traceLines(game, pos, dirs);
            score += controlled * 0.02;
            for (const h of hits) if (h.player === opponent) score += 0.5;
            const oppKing = game.pieces.find(p => p.player === opponent && game.pieceTypes[p.type]?.isKing);
            if (oppKing) {
                const dx = oppKing.position.x - pos.x, dy = oppKing.position.y - pos.y;
                const straight = (type !== 'ALFIERE') && (dx === 0 || dy === 0);
                const diagonal = (type !== 'TORRE') && Math.abs(dx) === Math.abs(dy);
                if (straight || diagonal) score += 1.0;
            }
            break;
        }
        case 'FORBICISSIMA': case 'CICACIARA': {
            let allies = 0;
            for (const p of game.pieces) if (p.player === player && chebyshev(p.position, pos) === 1) allies++;
            score += allies * (type === 'FORBICISSIMA' ? 0.35 : 0.15);
            if (type === 'CICACIARA' && king) score += chebyshev(king.position, pos) > 3 ? 0.3 : -0.1;
            break;
        }
        case 'TERMITICI': case 'TERMICIDIALI': {
            let allies = 0;
            for (const p of game.pieces) if (p.player === player && p.type === type && chebyshev(p.position, pos) <= 1) allies++;
            score += allies * 0.4;
            for (const ep of game.pieces)
                if (ep.player === opponent && (ep.type === 'CERVOROLLANTE' || ep.type === 'REGINA') && ep.position.x === pos.x)
                    score -= 0.3;
            break;
        }
        case 'NECROMANTIDE': {
            for (const ep of game.pieces)
                if (ep.player === opponent && ['ONISCOGLIO', 'ONISCONTRO', 'CICACIARA', 'TERMITICI'].includes(ep.type))
                    score += 0.15;
            break;
        }
        default: break;
    }
    return score;
}

// NB: niente normalizzazione per costo qui (era `raw / cost`, come in
// js/ai.js). Con pointsDiff pesato ~1.0, spendere c punti sottrae ~c da
// pointsDiff mentre il materiale guadagnato in staticScore vale +c: i due
// termini si annullano quasi esattamente, lasciando decidere l'euristica
// posizionale/tattica pura. Dividere per il costo dopo, invece, penalizza
// sistematicamente i pezzi costosi (un bonus posizionale di pochi decimi
// diventa trascurabile una volta diviso per 9-15): è quello che succedeva
// in v001, e in partite reali produceva eserciti fatti quasi solo di
// sciami economici (Sguscio/Termitici), materialmente deboli a centro
// partita. Vedi NOTES.md.
function bestOfCandidates(game, player, candidates, deadline, weight) {
    const opponent = game.getOpponent(player);
    const baseState = game.getGameState(true);
    let best = null, bestScore = -Infinity;

    for (const cand of candidates) {
        if (Date.now() > deadline) break;
        const scratch = freshChild(game.pieceTypes, baseState);
        scratch.selectedPieceType = cand.type;
        scratch.handleSetupClick(cand.pos);

        const staticScore = evaluate(scratch, player);
        const pointsDiff = (scratch.points[player] - scratch.points[opponent]);
        const raw = cand.h + staticScore + pointsDiff * weight;

        if (raw > bestScore) {
            bestScore = raw;
            best = { pieceType: cand.type, position: cand.pos };
        }
    }
    return best;
}

function chooseKingPlacement(game, player) {
    const kingTypes = game.AvailablePieces(player).filter(p => p.available && game.pieceTypes[p.type]?.isKing);
    const preferred = kingTypes.find(k => k.type === 'SGUSCIOPENDRA') || kingTypes[0];
    if (!preferred) return null;
    const rows = ownRows(player);
    const middleRow = rows[1];
    const positions = emptyPositions(game, [middleRow, ...rows]);
    if (!positions.length) return null;
    positions.sort((a, b) => Math.abs(a.x - 3.5) - Math.abs(b.x - 3.5));
    return { pieceType: preferred.type, position: positions[0] };
}

function chooseSwarmPlacement(game, player, swarmType, deadline) {
    const rows = swarmType === 'SGUSCIO' ? [...ownRows(player), ...NEUTRAL_ROWS] : ownRows(player);
    const positions = emptyPositions(game, rows);
    if (!positions.length) return null;
    const king = game.getKingPiece(player);
    const candidates = positions.map(pos => ({ type: swarmType, pos, h: placementHeuristic(game, swarmType, pos, player, king) }));
    candidates.sort((a, b) => b.h - a.h);
    const best = bestOfCandidates(game, player, candidates.slice(0, 10), deadline, 0.02);
    return best || { pieceType: swarmType, position: positions[0] };
}

function choosePlacement(game, budgetMs) {
    const start = Date.now();
    const deadline = start + Math.max(5, budgetMs * 0.85);
    const player = game.currentPlayer;

    if (!game.hasKing(player)) return chooseKingPlacement(game, player);
    if (game.swarmPlacementCount > 0 && game.swarmPieceType)
        return chooseSwarmPlacement(game, player, game.swarmPieceType, deadline);

    const available = game.AvailablePieces(player).filter(p => p.available);
    if (available.length === 0) return null;

    const king = game.getKingPiece(player);
    const ownPositions = emptyPositions(game, ownRows(player));
    const extraForSguscio = emptyPositions(game, NEUTRAL_ROWS);
    if (ownPositions.length === 0 && extraForSguscio.length === 0) return null;

    const TOP_K = 6;
    const shortlist = [];
    for (const { type } of available) {
        const positions = type === 'SGUSCIO' ? [...ownPositions, ...extraForSguscio] : ownPositions;
        if (!positions.length) continue;
        const scored = positions.map(pos => ({ type, pos, h: placementHeuristic(game, type, pos, player, king) }));
        scored.sort((a, b) => b.h - a.h);
        shortlist.push(...scored.slice(0, TOP_K));
    }
    if (!shortlist.length) return null;
    shortlist.sort((a, b) => b.h - a.h);

    const best = bestOfCandidates(game, player, shortlist, deadline, 1.0);
    if (best) return best;

    // Ripiego deterministico: primo tipo/posizione disponibile.
    const fallbackPositions = ownPositions.length ? ownPositions : extraForSguscio;
    return fallbackPositions.length ? { pieceType: available[0].type, position: fallbackPositions[0] } : null;
}

export default {
    id: 'sonnet/v002',
    name: 'Sonnet v002 — piazzamento senza normalizzazione-per-costo',
    choosePlacement,
    chooseMove,
};

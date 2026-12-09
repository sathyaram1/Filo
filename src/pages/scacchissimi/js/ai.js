import {
    CICACIARA_MOVE, TERMICIDIALI_MOVE, PLAY, SETUP,
    BLACK_WIN, WHITE_WIN, DRAW, BLACK, WHITE,
    INITIAL_POINTS, BOARD_WIDTH, BOARD_HEIGHT, P_INFO,
} from './constants.js';
import { Game } from './game.js';
import { getForwardDirection } from './pieces.js';
import { isMoveSafe } from './decision-check.js';

// ─── Configurazione ───────────────────────────────────────────────
const MAX_QUIESCENCE_DEPTH = 2;
let AI_TIME_BUDGET_MS = 4000;           // budget per mossa (ms) — modificabile via UI
const ESTIMATED_REMAINING_MOVES = 30;   // stima mosse restanti per gestione tempo

// ─── Contatore posizioni valutate (esposto per UI) ───────────────
let aiStats = { positions: 0, depth: 0, running: false, lastTime: 0 };
function getAiStats() { return aiStats; }
function setAiTimeBudget(ms) { AI_TIME_BUDGET_MS = Math.max(500, Math.min(30000, ms)); }
function getAiTimeBudget() { return AI_TIME_BUDGET_MS; }

// ─── Killer Moves Table ───────────────────────────────────────────
// 2 slot per livello di profondità
let killerMoves = [];
function resetKillers(maxDepth) {
    killerMoves = Array.from({ length: maxDepth + 1 }, () => [null, null]);
}
function storeKiller(depth, move) {
    if (!move) return;
    const slot = killerMoves[depth];
    if (!slot) return;
    const key = moveKey(move);
    if (slot[0] && moveKey(slot[0]) === key) return;
    slot[1] = slot[0];
    slot[0] = move;
}
function isKiller(depth, move) {
    const slot = killerMoves[depth];
    if (!slot) return false;
    const key = moveKey(move);
    return (slot[0] && moveKey(slot[0]) === key) || (slot[1] && moveKey(slot[1]) === key);
}
function moveKey(m) {
    if (!m || !m.piece || !m.move) return '';
    return `${m.piece.id}_${m.move.x}_${m.move.y}`;
}

// ─── Utilità ──────────────────────────────────────────────────────
function getOpponent(player) {
    return player === WHITE ? BLACK : WHITE;
}

function getAllPossibleMovesForPlayer(game, player, pseudoLegal = false) {
    const allMoves = [];
    let piecesToConsider = [];

    if (game.phase === CICACIARA_MOVE)
        piecesToConsider = game.pieces.filter(p => p.player === player && p.type === "CICACIARA");
    else if (game.phase === TERMICIDIALI_MOVE)
        piecesToConsider = game.pieces.filter(
            p => p.player === player && p.type === "TERMICIDIALI" && !game.termicidialiMovedThisTurn.includes(p.id)
        );
    else
        piecesToConsider = game.pieces.filter(p => p.player === player);

    for (const piece of piecesToConsider) {
        if (!piece.position) continue;
        // pseudoLegal=true: mosse pseudo-legali (senza validazione scacco) — molto più veloce per la ricerca AI
        // pseudoLegal=false: mosse legali complete (con validazione scacco) — per la mossa finale
        const validMoves = pseudoLegal ? piece.getValidMoves(game, true) : piece.getValidMoves(game);
        for (const move of validMoves) {
            // Filtra mosse non-eseguibili (es. DISTRUZIONE del Cervorollante — sono marker, non mosse reali)
            if (move.type === 'DISTRUZIONE') continue;
            allMoves.push({ piece, move });
        }
    }
    return allMoves;
}

// ─── Static Exchange Evaluation (SEE) ─────────────────────────────
// Valuta il risultato netto di una catena di catture su una casella
function see(game, targetPos, attackerPiece, player) {
    const atkCost = getPieceCost(attackerPiece.type);
    const target = game.getPieceAt(targetPos);
    if (!target) return 0;
    const targetCost = getPieceCost(target.type);

    // Raccogli tutti gli attaccanti/difensori sulla casella
    const attackers = []; // {player, cost}
    const defender = target.player;

    for (const p of game.pieces) {
        if (p.id === attackerPiece.id) continue;
        if (p.id === target.id) continue;
        const moves = p.getValidMoves(game, true);
        const canReach = moves.some(m => m.x === targetPos.x && m.y === targetPos.y);
        if (canReach)
            attackers.push({ player: p.player, cost: getPieceCost(p.type) });
    }

    // Ordina per costo crescente (il più economico cattura per primo)
    const atkSide = attackers.filter(a => a.player === player).sort((a, b) => a.cost - b.cost);
    const defSide = attackers.filter(a => a.player === defender).sort((a, b) => a.cost - b.cost);

    // Simula la catena di catture
    const gains = [targetCost]; // primo guadagno: valore del pezzo catturato
    let currentPieceValue = atkCost;
    let atkIdx = 0, defIdx = 0;
    let side = 1; // 1 = difensore risponde, 0 = attaccante risponde

    while (true) {
        if (side === 1) {
            if (defIdx >= defSide.length) break;
            gains.push(currentPieceValue);
            currentPieceValue = defSide[defIdx++].cost;
        } else {
            if (atkIdx >= atkSide.length) break;
            gains.push(currentPieceValue);
            currentPieceValue = atkSide[atkIdx++].cost;
        }
        side = 1 - side;
    }

    // Negamax sulla catena
    while (gains.length > 1) {
        const last = gains.pop();
        gains[gains.length - 1] = Math.max(0, gains[gains.length - 1] - last);
    }
    return gains[0];
}

function getPieceCost(type) {
    const info = P_INFO[type];
    if (!info) return 0;
    const sw = info.swarmCount || 1;
    return info.cost / sw;
}

// ─── Funzione di Valutazione (spec completa) ──────────────────────
function evaluateBoard(game, aiPlayer) {
    aiStats.positions++;
    // Condizioni terminali
    if (game.phase === BLACK_WIN) return aiPlayer === BLACK ? 100000 : -100000;
    if (game.phase === WHITE_WIN) return aiPlayer === WHITE ? 100000 : -100000;
    if (game.phase === DRAW) return 0;

    const opponent = getOpponent(aiPlayer);
    let score = 0;

    // Pre-calcolo: pezzi per giocatore (filtra pezzi senza posizione — rimossi durante la ricerca)
    const aiPieces = game.pieces.filter(p => p.player === aiPlayer && p.position);
    const oppPieces = game.pieces.filter(p => p.player === opponent && p.position);

    // ── 1. Materiale ──────────────────────────────────────────────
    const termiticiTypes = new Set(["TERMITICI", "TERMICIDIALI"]);
    let aiMaterial = 0, oppMaterial = 0;
    for (const p of aiPieces) {
        if (termiticiTypes.has(p.type)) continue;
        aiMaterial += getPieceCost(p.type);
    }
    for (const p of oppPieces) {
        if (termiticiTypes.has(p.type)) continue;
        oppMaterial += getPieceCost(p.type);
    }
    score += (aiMaterial - oppMaterial);

    // ── 2. Sicurezza pezzi ──────────────────────────────────────────
    // Penalità asimmetrica: i pezzi propri in pericolo pesano PIÙ del bonus offensivo.
    // Questo evita che l'AI sacrifichi pezzi costosi per catture "vantaggiose" non protette.
    const aiThreat = calcHangingScore(game, aiPieces, oppPieces);   // Pezzi AI minacciati da avversario
    const oppThreat = calcHangingScore(game, oppPieces, aiPieces);  // Pezzi avversario minacciati da AI
    // Peso difensivo 2.5x superiore a quello offensivo
    score += oppThreat * 0.15 - aiThreat * 0.40;

    // ── 3. (Pressione — ora incorporata in calcHangingScore) ──────

    // ── 4. Punti rimanenti — solo fase di piazzamento ─────────────
    if (game.phase === SETUP) {
        score += (game.points[aiPlayer] - game.points[opponent]) * 1.05;
    }

    // ── 5. Sgusci per Sgusciopendra ──────────────────────────────
    score += calcSgusciBonus(game, aiPlayer) - calcSgusciBonus(game, opponent);

    // ── 6. Evoluzione — Pezzi lenti (Oniscoglio) ─────────────────
    score += calcOniscoglioEvolution(game, aiPlayer) - calcOniscoglioEvolution(game, opponent);

    // ── 7. Evoluzione — Cervoceronte ──────────────────────────────
    score += calcCervoceronteEvolution(game, aiPlayer) - calcCervoceronteEvolution(game, opponent);

    // ── 8. Controllo del campo ────────────────────────────────────
    score += calcFieldControl(game, aiPlayer) - calcFieldControl(game, opponent);

    // ── 9. Minaccia al Re nemico (+0.7) ───────────────────────────
    if (isKingThreatened(game, opponent))
        score += 0.7;
    if (isKingThreatened(game, aiPlayer))
        score -= 0.7;

    // ── 10. Proprio Re in presa (penalità enorme — mosse pseudo-legali) ──
    if (isKingCapturable(game, aiPlayer))
        score -= 90000;
    if (isKingCapturable(game, opponent))
        score += 90000;

    // ── 11. Posizionamento del Re ─────────────────────────────────
    score += calcKingPosition(game, aiPlayer) - calcKingPosition(game, opponent);

    // ── 12. Forbicissima (+0.1 per pezzo alleato adiacente) ──────
    score += calcForbicissimaBonus(game, aiPlayer) - calcForbicissimaBonus(game, opponent);

    // ── 13. Termitici — Sinergia ──────────────────────────────────
    const aiTermitici = aiPieces.filter(p => p.type === "TERMITICI").length;
    const oppTermitici = oppPieces.filter(p => p.type === "TERMITICI").length;
    if (aiTermitici > 0) score += 9 * Math.pow(aiTermitici / 6, 1.5);
    if (oppTermitici > 0) score -= 9 * Math.pow(oppTermitici / 6, 1.5);

    // ── 14. Termicidiali — Sinergia ──────────────────────────────
    const aiTermicidiali = aiPieces.filter(p => p.type === "TERMICIDIALI").length;
    const oppTermicidiali = oppPieces.filter(p => p.type === "TERMICIDIALI").length;
    if (aiTermicidiali > 0) score += 15 * Math.pow(aiTermicidiali / 4, 1.5);
    if (oppTermicidiali > 0) score -= 15 * Math.pow(oppTermicidiali / 4, 1.5);

    return score;
}

// ── Helper: Punteggio pezzi esposti (proxy leggero basato su prossimità) ──
// Calcola quanto i `targetPieces` sono minacciati dai `threatPieces`.
// Tiene conto di: costo del bersaglio, costo dell'attaccante, protezione alleata.
// Ritorna un punteggio grezzo (più alto = più pezzi esposti).
function calcHangingScore(game, targetPieces, threatPieces) {
    let total = 0;

    for (const target of targetPieces) {
        if (!target.position) continue;
        const targetCost = getPieceCost(target.type);
        if (targetCost < 1) continue; // Ignora pezzi senza valore

        // Conta alleati adiacenti (proxy per difensori)
        let nearbyAllies = 0;
        let cheapestAlly = Infinity;
        for (const ally of targetPieces) {
            if (ally.id === target.id || !ally.position) continue;
            const dx = Math.abs(ally.position.x - target.position.x);
            const dy = Math.abs(ally.position.y - target.position.y);
            if (dx <= 1 && dy <= 1) {
                nearbyAllies++;
                const allyCost = getPieceCost(ally.type);
                if (allyCost < cheapestAlly) cheapestAlly = allyCost;
            }
        }

        // Cerca minacce nemiche
        let cheapestThreat = Infinity;
        let numThreats = 0;
        for (const threat of threatPieces) {
            if (!threat.position) continue;
            const dx = Math.abs(threat.position.x - target.position.x);
            const dy = Math.abs(threat.position.y - target.position.y);
            const dist = Math.max(dx, dy); // Chebyshev
            // Proxy di portata: pedoni/sguscio d≤1, cavallo d≤2+Manhattan≤3, pezzi a lungo raggio d≤2
            const inRange = dist <= 2;
            if (!inRange) continue;
            const threatCost = getPieceCost(threat.type);
            numThreats++;
            if (threatCost < cheapestThreat) cheapestThreat = threatCost;
        }

        if (numThreats === 0) continue;

        if (nearbyAllies === 0) {
            // Pezzo completamente scoperto (hanging): penalità proporzionale al valore
            total += targetCost;
        } else if (cheapestThreat < targetCost) {
            // Pezzo difeso ma attaccante più economico: scambio sfavorevole per il difensore
            total += (targetCost - cheapestThreat);
        } else if (numThreats > nearbyAllies) {
            // Sovraccarico difensivo: più attaccanti che difensori
            total += targetCost * 0.3;
        }
    }

    return total;
}

// ── Helper: Pressione (versione leggera — evita getValidMoves O(n²)) ──
function calcPressure(game, attacker, defender) {
    let pressure = 0;
    const defPieces = game.pieces.filter(p => p.player === defender && p.position);
    const atkPieces = game.pieces.filter(p => p.player === attacker && p.position);

    // Per ogni pezzo difensore, stima la pressione usando prossimità
    for (const defPiece of defPieces) {
        if (!defPiece.position) continue;
        const cost = getPieceCost(defPiece.type);
        if (cost <= 0) continue;

        // Conta alleati adiacenti (proxy veloce per "difensori")
        let nearbyDefenders = 0;
        for (const ally of defPieces) {
            if (ally.id === defPiece.id || !ally.position) continue;
            const dx = Math.abs(ally.position.x - defPiece.position.x);
            const dy = Math.abs(ally.position.y - defPiece.position.y);
            if (dx <= 1 && dy <= 1) nearbyDefenders++;
        }

        // Pezzi con un solo difensore adiacente → vulnerabili
        if (nearbyDefenders !== 1) continue;

        // Controlla se un attaccante è abbastanza vicino da minacciare
        for (const atk of atkPieces) {
            if (!atk.position) continue;
            const dx = Math.abs(atk.position.x - defPiece.position.x);
            const dy = Math.abs(atk.position.y - defPiece.position.y);
            // Proxy: cavallo a distanza 3 Manhattan, altri a distanza 2 Chebyshev
            const inRange = (dx + dy <= 3) || (dx <= 2 && dy <= 2);
            if (inRange && getPieceCost(atk.type) < cost) {
                pressure += cost / 10;
                break;
            }
        }
    }
    return pressure;
}

// ── Helper: Sgusci per Sgusciopendra ──────────────────────────────
function calcSgusciBonus(game, player) {
    const hasKing = game.pieces.some(p => p.player === player && (p.type === "SGUSCIOPENDRA"));
    if (!hasKing) return 0;

    let sgusciCount = game.pieces.filter(p => p.player === player && p.type === "SGUSCIO").length;
    const hasCicaciara = game.pieces.some(p => p.player === player && p.type === "CICACIARA");
    if (hasCicaciara) sgusciCount *= 2;

    // Formula: partendo da −2, il primo aggiunge +1.0, il secondo +0.7, il terzo +0.49, etc.
    let value = -2;
    for (let i = 0; i < sgusciCount; i++)
        value += Math.pow(0.7, i);

    return value;
}

// ── Helper: Evoluzione Oniscoglio ─────────────────────────────────
function calcOniscoglioEvolution(game, player) {
    let bonus = 0;
    const forward = getForwardDirection(player);
    const lastRow = player === WHITE ? 0 : BOARD_HEIGHT - 1;
    const startRow = player === WHITE ? BOARD_HEIGHT - 1 : 0;

    for (const p of game.pieces.filter(pp => pp.player === player && pp.type === "ONISCOGLIO" && pp.position)) {
        if (!p.position) continue;
        const costEvo = P_INFO["ONISCONTRO"].cost;
        const costBase = P_INFO["ONISCOGLIO"].cost;
        const totalRows = BOARD_HEIGHT - 1;
        const rowsAdvanced = Math.abs(p.position.y - startRow);
        bonus += (costEvo - costBase) * (rowsAdvanced / totalRows);
    }
    return bonus;
}

// ── Helper: Evoluzione Cervoceronte ───────────────────────────────
function calcCervoceronteEvolution(game, player) {
    let bonus = 0;
    const opponent = getOpponent(player);
    const lastRow = player === WHITE ? 0 : BOARD_HEIGHT - 1;
    const dir = player === WHITE ? -1 : 1;

    for (const p of game.pieces.filter(pp => pp.player === player && pp.type === "CERVOCERONTE" && pp.position)) {
        if (!p.position) continue;
        let obstaclesOnPath = 0;
        let hasBlocker = false;
        let cy = p.position.y + dir;

        while (cy >= 0 && cy < BOARD_HEIGHT) {
            const blocker = game.getPieceAt({ x: p.position.x, y: cy });
            if (blocker) {
                obstaclesOnPath++;
                if (blocker.type === "ONISCOGLIO" || blocker.type === "ONISCONTRO")
                    hasBlocker = true;
            }
            cy += dir;
        }

        let baseValue;
        if (hasBlocker || obstaclesOnPath >= 2) baseValue = 0;
        else if (obstaclesOnPath === 1) baseValue = 1.0;
        else baseValue = 3.0;

        // Moltiplicatore: × (1 − punti_disponibili_nemico / 40)
        const mult = 1 - (game.points[opponent] || 0) / INITIAL_POINTS;
        bonus += baseValue * Math.max(0, mult);
    }
    return bonus;
}

// ── Helper: Controllo del campo (stima leggera) ──────────────────
function calcFieldControl(game, player) {
    let control = 0;
    for (const p of game.pieces.filter(pp => pp.player === player && pp.position)) {
        // Stima caselle controllate in base al tipo, senza chiamare getValidMoves
        const info = P_INFO[p.type];
        if (!info) continue;
        const moveCount = info.relativeMoves ? info.relativeMoves.length : 0;
        control += moveCount * 0.01;
        // Bonus per pezzi nel centro
        if (p.position.x >= 2 && p.position.x <= 5 && p.position.y >= 3 && p.position.y <= 6)
            control += moveCount * 0.02;
    }
    return control;
}

// ── Helper: Re minacciato (versione leggera — niente getValidMoves) ──
// Stima se il re è sotto attacco in base alla prossimità e tipo dei pezzi nemici
function isKingThreatened(game, player) {
    const king = game.pieces.find(p => p.player === player && p.position && P_INFO[p.type]?.isKing);
    if (!king) return false;
    const opponent = getOpponent(player);
    const kx = king.position.x, ky = king.position.y;

    for (const p of game.pieces) {
        if (p.player !== opponent || !p.position) continue;
        const px = p.position.x, py = p.position.y;
        const dx = Math.abs(px - kx), dy = Math.abs(py - ky);

        // Pezzi a distanza 1 (Chebyshev) → quasi certamente minacciano
        if (dx <= 1 && dy <= 1) return true;

        // Cavallo: distanza Manhattan 3 con dx>0 && dy>0
        if (p.type === 'CAVALLO' || p.type === 'ZOMPINO') {
            if ((dx === 2 && dy === 1) || (dx === 1 && dy === 2)) return true;
        }

        // Sliding rook (torre, cervoceronte, regina, cervorollante, regina_terrormite)
        if (isSlidingRook(p.type) && (dx === 0 || dy === 0)) {
            // Controlla se la linea è libera
            const stepX = dx === 0 ? 0 : Math.sign(px - kx);
            const stepY = dy === 0 ? 0 : Math.sign(py - ky);
            let blocked = false;
            let cx = kx + stepX, cy = ky + stepY;
            while (cx !== px || cy !== py) {
                if (game.getPieceAt({ x: cx, y: cy })) { blocked = true; break; }
                cx += stepX; cy += stepY;
            }
            if (!blocked) return true;
        }

        // Sliding bishop (alfiere, regina, cervorollante, regina_terrormite)
        if (isSlidingBishop(p.type) && dx === dy && dx > 0) {
            const stepX = Math.sign(px - kx), stepY = Math.sign(py - ky);
            let blocked = false;
            let cx = kx + stepX, cy = ky + stepY;
            while (cx !== px || cy !== py) {
                if (game.getPieceAt({ x: cx, y: cy })) { blocked = true; break; }
                cx += stepX; cy += stepY;
            }
            if (!blocked) return true;
        }
    }
    return false;
}

// ── Helper: Re catturabile (tocca all'avversario) ─────────────────
function isKingCapturable(game, player) {
    // Il re è "in presa" se tocca all'avversario e il re è minacciato
    if (game.currentPlayer === player) return false; // tocca a noi, non siamo in presa
    return isKingThreatened(game, player);
}

// ── Helper: Posizionamento del Re ─────────────────────────────────
function calcKingPosition(game, player) {
    const king = game.pieces.find(p => p.player === player && p.position && P_INFO[p.type]?.isKing);
    if (!king) return 0;
    // Riga 0 = fondo per nero, riga 9 = fondo per bianco
    const homeRow = player === WHITE ? BOARD_HEIGHT - 1 : 0;
    const rowsAdvanced = Math.abs(king.position.y - homeRow);
    return -(rowsAdvanced / 10);
}

// ── Helper: Forbicissima ──────────────────────────────────────────
function calcForbicissimaBonus(game, player) {
    let bonus = 0;
    const forbicissime = game.pieces.filter(p => p.player === player && p.position && p.type === "FORBICISSIMA");
    for (const f of forbicissime) {
        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                if (dx === 0 && dy === 0) continue;
                const adj = game.getPieceAt({ x: f.position.x + dx, y: f.position.y + dy });
                if (adj && adj.player === player)
                    bonus += 0.1;
            }
        }
    }
    return bonus;
}

// ─── Ordinamento Mosse ────────────────────────────────────────────
function orderMoves(moves, game, aiPlayer, depth) {
    const scored = moves.map(m => {
        let priority = 0;
        const target = game.getPieceAt(m.move);
        const isCapture = target && target.player !== m.piece.player;
        const isTermicidiale = m.piece.type === "TERMICIDIALI" || m.piece.type === "TERMITICI";

        // 1. Cattura del Re nemico — massima priorità
        if (isCapture && P_INFO[target.type]?.isKing)
            return { m, priority: 1000000 };

        // 6. Super-mosse Termicidiali/Termitici — ultime
        if (isTermicidiale && game.phase === TERMICIDIALI_MOVE) {
            priority = -100000;
            if (isCapture) {
                if (P_INFO[target.type]?.isKing)
                    priority += 50000;
                else
                    priority += getPieceCost(target.type) * 100;
            }
            return { m, priority };
        }

        // 2. Catture con MVV-LVA (senza SEE per performance)
        if (isCapture) {
            const mvvlva = getPieceCost(target.type) - getPieceCost(m.piece.type);
            // MVV-LVA: catture di pezzi costosi con pezzi economici prima
            priority = 50000 + mvvlva * 100;
            return { m, priority };
        }

        // 3. Killer moves
        if (isKiller(depth, m)) {
            priority = 40000;
            return { m, priority };
        }

        // 4. Evoluzioni
        const lastRow = m.piece.player === WHITE ? 0 : BOARD_HEIGHT - 1;
        if (m.move.y === lastRow && canEvolveType(m.piece.type))
            priority = 30000;

        // 5. Mosse che minacciano il Re nemico
        else if (threatensKing(game, m, aiPlayer))
            priority = 20000;

        return { m, priority };
    });

    scored.sort((a, b) => b.priority - a.priority);
    return scored.map(s => s.m);
}

function canEvolveType(type) {
    return type === "TERMITICI" || type === "PEDONE" || type === "CERVOCERONTE" || type === "ONISCOGLIO";
}

function threatensKing(game, move, aiPlayer) {
    // Stima veloce: il pezzo dopo la mossa potrebbe raggiungere il re nemico?
    const opponent = getOpponent(move.piece.player);
    const oppKing = game.pieces.find(p => p.player === opponent && p.position && P_INFO[p.type]?.isKing);
    if (!oppKing) return false;
    // Distanza di Manhattan come proxy rapido
    const dist = Math.abs(move.move.x - oppKing.position.x) + Math.abs(move.move.y - oppKing.position.y);
    return dist <= 3;
}

// ─── Quiescence Search ───────────────────────────────────────────
function quiescence(game, alpha, beta, aiPlayer, qdepth, startTime, timeBudget) {
    // Stand-pat score
    const standPat = evaluateBoard(game, aiPlayer);

    // Partita finita (re preso; scambio dei re = patta, 0): non si cattura
    // oltre, come in alphaBeta.
    if (qdepth <= 0 || [WHITE_WIN, BLACK_WIN, DRAW].includes(game.phase))
        return standPat;
    // Time/position check — esce se il budget è scaduto
    if ((startTime && timeBudget && Date.now() - startTime > timeBudget) || aiStats.positions > MAX_POSITIONS)
        return standPat;

    const isMaximizing = game.currentPlayer === aiPlayer;

    if (isMaximizing) {
        if (standPat >= beta) return beta;
        if (standPat > alpha) alpha = standPat;
    } else {
        if (standPat <= alpha) return alpha;
        if (standPat < beta) beta = standPat;
    }

    // Genera solo catture (pseudo-legali per velocità)
    const allMoves = getAllPossibleMovesForPlayer(game, game.currentPlayer, true);
    const captures = allMoves.filter(m => {
        const target = game.getPieceAt(m.move);
        return target && target.player !== m.piece.player;
    });

    // Ordina per MVV-LVA (leggero, senza SEE per performance)
    // Filtra catture ovviamente perdenti (attaccante costa molto più del bersaglio)
    const orderedCaptures = captures
        .map(m => {
            const targetCost = getPieceCost(game.getPieceAt(m.move).type);
            const attackerCost = getPieceCost(m.piece.type);
            return { m, score: targetCost - attackerCost };
        })
        .filter(c => c.score >= -1) // Scarta catture dove si perde troppo
        .sort((a, b) => b.score - a.score)
        .map(c => c.m);

    if (orderedCaptures.length === 0)
        return standPat;

    // Cache dello stato una volta per nodo (evita deep-copy ripetute)
    const qNodeState = game.getGameState(true);

    for (const currentMove of orderedCaptures) {
        // Budget scaduto: come in alphaBeta, i fratelli restanti non si
        // esplorano (la ricerca in corso verrà comunque scartata o troncata)
        if ((startTime && timeBudget && Date.now() - startTime > timeBudget) || aiStats.positions > MAX_POSITIONS)
            break;
        const tempGame = new Game(P_INFO);
        tempGame._sideEffectsDepth = 1; // Suppress BEFORE loadGameState to avoid expensive getValidMoves
        tempGame.loadGameState(qNodeState);
        const piece = tempGame.pieces.find(p => p.id === currentMove.piece.id);
        if (!piece) continue;
        piece.executeMove(currentMove.move, tempGame, false);

        const val = quiescence(tempGame, alpha, beta, aiPlayer, qdepth - 1, startTime, timeBudget);

        if (isMaximizing) {
            if (val >= beta) return beta;
            if (val > alpha) alpha = val;
        } else {
            if (val <= alpha) return alpha;
            if (val < beta) beta = val;
        }
    }

    return isMaximizing ? alpha : beta;
}

// ─── Alpha-Beta con Quiescence ───────────────────────────────────
function alphaBeta(game, depth, alpha, beta, aiPlayer, startTime, timeBudget) {
    // Controllo tempo e posizioni
    if (Date.now() - startTime > timeBudget || aiStats.positions > MAX_POSITIONS)
        return evaluateBoard(game, aiPlayer);

    if ([WHITE_WIN, BLACK_WIN, DRAW].includes(game.phase))
        return evaluateBoard(game, aiPlayer);

    // Profondità 0 → quiescence
    if (depth === 0)
        return quiescence(game, alpha, beta, aiPlayer, MAX_QUIESCENCE_DEPTH, startTime, timeBudget);

    const possibleMoves = getAllPossibleMovesForPlayer(game, game.currentPlayer, true);

    if (possibleMoves.length === 0)
        return evaluateBoard(game, aiPlayer);

    const orderedMoves = orderMoves(possibleMoves, game, aiPlayer, depth);
    const isMaximizing = game.currentPlayer === aiPlayer;
    // Cache dello stato una volta per nodo (evita deep-copy ripetute per ogni mossa figlia)
    const nodeState = game.getGameState(true);

    if (isMaximizing) {
        let maxEval = -Infinity;
        for (const currentMove of orderedMoves) {
            if (Date.now() - startTime > timeBudget || aiStats.positions > MAX_POSITIONS) break;
            const tempGame = new Game(P_INFO);
            tempGame._sideEffectsDepth = 1;
            tempGame.loadGameState(nodeState);
            const piece = tempGame.pieces.find(p => p.id === currentMove.piece.id);
            if (!piece) continue;
            piece.executeMove(currentMove.move, tempGame, false);

            const val = alphaBeta(tempGame, depth - 1, alpha, beta, aiPlayer, startTime, timeBudget);
            if (val > maxEval) maxEval = val;
            if (val > alpha) alpha = val;
            if (beta <= alpha) {
                const target = game.getPieceAt(currentMove.move);
                if (!target || target.player === currentMove.piece.player)
                    storeKiller(depth, currentMove);
                break;
            }
        }
        return maxEval;
    } else {
        let minEval = Infinity;
        for (const currentMove of orderedMoves) {
            if (Date.now() - startTime > timeBudget || aiStats.positions > MAX_POSITIONS) break;
            const tempGame = new Game(P_INFO);
            tempGame._sideEffectsDepth = 1;
            tempGame.loadGameState(nodeState);
            const piece = tempGame.pieces.find(p => p.id === currentMove.piece.id);
            if (!piece) continue;
            piece.executeMove(currentMove.move, tempGame, false);

            const val = alphaBeta(tempGame, depth - 1, alpha, beta, aiPlayer, startTime, timeBudget);
            if (val < minEval) minEval = val;
            if (val < beta) beta = val;
            if (beta <= alpha) {
                const target = game.getPieceAt(currentMove.move);
                if (!target || target.player === currentMove.piece.player)
                    storeKiller(depth, currentMove);
                break;
            }
        }
        return minEval;
    }
}

// ─── Iterative Deepening con Limite di Tempo ─────────────────────
const MAX_POSITIONS = 50000; // Limite di sicurezza posizioni totali

// Tentativi della ricerca che scarta via via le mosse illegali trovate, prima
// di filtrare per legalità tutte le mosse alla radice (più caro).
const MAX_LAZY_LEGAL_RETRIES = 3;
// Tempo minimo di ogni ricerca dopo la prima: MIN_RETRY_BUDGET_MS, ma mai più
// di un quarto del budget (con i budget brevi dell'arena tre ricerche da
// 200 ms sforerebbero il limite di 3x) né meno di MIN_RETRY_FLOOR_MS.
const MIN_RETRY_BUDGET_MS = 200;
const MIN_RETRY_FLOOR_MS = 20;

/**
 * La mossa migliore per il giocatore di turno.
 *
 * options.legalRootOnly: la mossa restituita è legale (non lascia il proprio
 * re catturabile a fine turno, vedi isMoveSafe). La ricerca usa
 * mosse pseudo-legali e di solito scarta da sé quelle che perdono il re; la
 * mossa scelta si verifica (costa una sola validazione) e, se è illegale, si
 * scarta e si cerca di nuovo nel tempo che resta. Senza l'opzione il
 * comportamento è quello di prima: mossa pseudo-legale, anche illegale.
 *
 * options.exact (con legalRootOnly): la verifica della mossa scelta è quella
 * completa di game.validMove sulla sola mossa, la stessa di getValidMoves e
 * dell'arena. Differisce da isMoveSafe solo quando il turno continua dopo la
 * mossa (Termicidiali, mossa extra della Cicaciara): lì si esplorano i modi di
 * finire il turno. La usa la baseline dell'arena (engines/_baseline), che
 * perde a tavolino per ogni mossa che getValidMoves non ammette.
 */
function findBestMove(game, maxDepth, timeBudgetMs, options = {}) {
    if (!options.legalRootOnly)
        return searchBestMove(game, maxDepth, timeBudgetMs);

    const exact = !!options.exact;
    const startTime = Date.now();
    const timeBudget = timeBudgetMs || AI_TIME_BUDGET_MS;
    const minRetry = Math.max(MIN_RETRY_FLOOR_MS, Math.min(MIN_RETRY_BUDGET_MS, timeBudget / 4));
    const elapsed = () => Date.now() - startTime;
    const remaining = () => Math.max(minRetry, timeBudget - elapsed());
    const excluded = new Set();
    for (let attempt = 0; attempt < MAX_LAZY_LEGAL_RETRIES; attempt++) {
        const best = searchBestMove(game, maxDepth, remaining(), { excluded });
        // null: nessuna mossa rimasta, o tempo finito prima di valutarne
        // una; lo decide il filtro qui sotto.
        if (!best)
            break;
        if (isLegalRootMove(game, best, exact))
            return best;
        excluded.add(moveKey(best));
    }
    // Molte mosse illegali (tipicamente sotto scacco): si filtrano tutte con
    // la verifica veloce, poi si cerca solo fra quelle.
    const legal = new Map();
    for (const m of getAllPossibleMovesForPlayer(game, game.currentPlayer, true)) {
        const key = moveKey(m);
        if (!excluded.has(key) && !legal.has(key) && isMoveSafe(game, m.piece.id, m.move))
            legal.set(key, m);
    }
    while (legal.size > 0) {
        // A tempo scaduto niente più ricerche: la prima mossa rimasta.
        const best = (elapsed() < timeBudget
            && searchBestMove(game, maxDepth, remaining(), { onlyKeys: new Set(legal.keys()) }))
            || legal.values().next().value;
        if (!exact || isLegalRootMove(game, best, true))
            return best;
        legal.delete(moveKey(best));
    }
    return null;
}

/**
 * La mossa (pseudo-legale, del giocatore di turno) è legale? Verifica veloce
 * (isMoveSafe), o completa (exact: game.validMove sulla sola mossa, vedi
 * findBestMove).
 */
function isLegalRootMove(game, candidate, exact = false) {
    if (!exact)
        return isMoveSafe(game, candidate.piece.id, candidate.move);
    const piece = game.pieces.find(p => p.id === candidate.piece.id);
    return !!piece && game.validMove([candidate.move], piece).length > 0;
}

function searchBestMove(game, maxDepth, timeBudgetMs, { excluded = null, onlyKeys = null } = {}) {
    const startTime = Date.now();
    const timeBudget = timeBudgetMs || AI_TIME_BUDGET_MS;
    const aiPlayer = game.currentPlayer;

    aiStats = { positions: 0, depth: 0, running: true, lastTime: 0 };

    let bestMove = null;
    let bestValue = -Infinity;

    // Usa mosse pseudo-legali per velocità; la ricerca penalizza mosse che lasciano il re in scacco
    let possibleMoves = getAllPossibleMovesForPlayer(game, aiPlayer, true);
    if (excluded || onlyKeys)
        possibleMoves = possibleMoves.filter(m =>
            (!excluded || !excluded.has(moveKey(m))) && (!onlyKeys || onlyKeys.has(moveKey(m))));
    if (possibleMoves.length === 0) { aiStats.running = false; return null; }
    if (possibleMoves.length === 1) { aiStats.running = false; return possibleMoves[0]; }

    // Salva lo stato una volta sola (non cambia durante la ricerca)
    const rootState = game.getGameState(true);

    const maxSearchDepth = maxDepth || 20; // cap alto, limitato dal tempo
    resetKillers(maxSearchDepth);

    for (let depth = 1; depth <= maxSearchDepth; depth++) {
        if (Date.now() - startTime > timeBudget * 0.7) break;
        if (aiStats.positions > MAX_POSITIONS) break;

        let currentBestMove = null;
        let currentBestValue = -Infinity;
        let alpha = -Infinity;
        const beta = Infinity;

        const orderedMoves = depth === 1
            ? orderMoves(possibleMoves, game, aiPlayer, depth)
            : reorderWithBestFirst(possibleMoves, bestMove, game, aiPlayer, depth);

        let depthAborted = false;
        for (const currentMove of orderedMoves) {
            if (Date.now() - startTime > timeBudget) break;
            if (aiStats.positions > MAX_POSITIONS) break;

            try {
                const tempGame = new Game(P_INFO);
                tempGame._sideEffectsDepth = 1;
                tempGame.loadGameState(rootState);
                const piece = tempGame.pieces.find(p => p.id === currentMove.piece.id);
                if (!piece) continue;
                piece.executeMove(currentMove.move, tempGame, false);

                const val = alphaBeta(tempGame, depth - 1, alpha, beta, aiPlayer, startTime, timeBudget);

                if (val > currentBestValue) {
                    currentBestValue = val;
                    currentBestMove = currentMove;
                    alpha = Math.max(alpha, val);
                }
            } catch (e) {
                console.warn(`AI search error at depth ${depth}:`, e.message);
                depthAborted = true;
                break;
            }
        }

        if (depthAborted) break;

        // Solo se la profondità è stata completata senza timeout
        if (Date.now() - startTime <= timeBudget && currentBestMove) {
            bestMove = currentBestMove;
            bestValue = currentBestValue;
            aiStats.depth = depth;
            console.log(`AI depth ${depth}: best=${bestValue.toFixed(2)} positions=${aiStats.positions}`);

            // Mossa chiaramente dominante → interrompi
            if (bestValue >= 99000) break;
        } else if (currentBestMove && !bestMove) {
            bestMove = currentBestMove;
        }
    }

    aiStats.lastTime = Date.now() - startTime;
    aiStats.running = false;
    console.log(`AI search completed in ${aiStats.lastTime}ms, ${aiStats.positions} positions, depth ${aiStats.depth}`);
    return bestMove;
}

// Riordina mettendo la mossa migliore del livello precedente per prima
function reorderWithBestFirst(moves, bestPrev, game, aiPlayer, depth) {
    if (!bestPrev) return orderMoves(moves, game, aiPlayer, depth);
    const ordered = orderMoves(moves, game, aiPlayer, depth);
    const bestKey = moveKey(bestPrev);
    const idx = ordered.findIndex(m => moveKey(m) === bestKey);
    if (idx > 0) {
        const [best] = ordered.splice(idx, 1);
        ordered.unshift(best);
    }
    return ordered;
}

// ─── Euristiche di Piazzamento per Tipo ──────────────────────────

// Helper: restituisce gli Sgusci virtuali generati da Oniscogli/Oniscontri
// (gli Oniscogli generano uno Sguscio davanti, gli Oniscontri intorno)
function getVirtualShellPositions(game, player) {
    const shells = [];
    const fwd = player === WHITE ? -1 : 1;
    for (const p of game.pieces) {
        if (p.player !== player) continue;
        if (p.type === 'ONISCOGLIO') {
            const vs = { x: p.position.x, y: p.position.y + fwd };
            if (vs.y >= 0 && vs.y < BOARD_HEIGHT && !game.getPieceAt(vs))
                shells.push(vs);
        } else if (p.type === 'ONISCONTRO') {
            for (let dx = -1; dx <= 1; dx++) {
                for (let dy = -1; dy <= 1; dy++) {
                    if (dx === 0 && dy === 0) continue;
                    const vs = { x: p.position.x + dx, y: p.position.y + dy };
                    if (vs.x >= 0 && vs.x < BOARD_WIDTH && vs.y >= 0 && vs.y < BOARD_HEIGHT && !game.getPieceAt(vs))
                        shells.push(vs);
                }
            }
        }
    }
    return shells;
}

// Helper: controlla se una posizione è su una linea retta (riga, colonna, diagonale) tra due punti
function isOnLine(from, to, pos) {
    const dx1 = to.x - from.x, dy1 = to.y - from.y;
    const dx2 = pos.x - from.x, dy2 = pos.y - from.y;
    // Stesso segmento?
    if (dx1 === 0 && dx2 === 0) return Math.sign(dy2) === Math.sign(dy1) && Math.abs(dy2) < Math.abs(dy1);
    if (dy1 === 0 && dy2 === 0) return Math.sign(dx2) === Math.sign(dx1) && Math.abs(dx2) < Math.abs(dx1);
    if (Math.abs(dx1) === Math.abs(dy1) && Math.abs(dx2) === Math.abs(dy2))
        return Math.sign(dx2) === Math.sign(dx1) && Math.sign(dy2) === Math.sign(dy1) && Math.abs(dx2) < Math.abs(dx1);
    return false;
}

// Helper: controlla se un pezzo è un sliding piece di tipo specificato
function isSlidingRook(type) { return type === 'TORRE' || type === 'CERVOCERONTE' || type === 'REGINA' || type === 'CERVOROLLANTE' || type === 'REGINA_TERRORMITE'; }
function isSlidingBishop(type) { return type === 'ALFIERE' || type === 'REGINA' || type === 'CERVOROLLANTE' || type === 'REGINA_TERRORMITE'; }

// Helper: controlla se pos blocca una linea orizz/vert da attacker verso target
function blocksOrthogonalLine(attackerPos, targetPos, pos) {
    // Stessa colonna
    if (attackerPos.x === targetPos.x && pos.x === attackerPos.x) {
        const minY = Math.min(attackerPos.y, targetPos.y), maxY = Math.max(attackerPos.y, targetPos.y);
        return pos.y > minY && pos.y < maxY;
    }
    // Stessa riga
    if (attackerPos.y === targetPos.y && pos.y === attackerPos.y) {
        const minX = Math.min(attackerPos.x, targetPos.x), maxX = Math.max(attackerPos.x, targetPos.x);
        return pos.x > minX && pos.x < maxX;
    }
    return false;
}

// Helper: controlla se pos blocca una diagonale da attacker verso target
function blocksDiagonalLine(attackerPos, targetPos, pos) {
    const dx = targetPos.x - attackerPos.x, dy = targetPos.y - attackerPos.y;
    if (Math.abs(dx) !== Math.abs(dy) || dx === 0) return false;
    const stepX = Math.sign(dx), stepY = Math.sign(dy);
    const pdx = pos.x - attackerPos.x, pdy = pos.y - attackerPos.y;
    if (Math.abs(pdx) !== Math.abs(pdy) || pdx === 0) return false;
    return Math.sign(pdx) === stepX && Math.sign(pdy) === stepY && Math.abs(pdx) < Math.abs(dx);
}

// Helper: distanza di Chebyshev
function dist(a, b) { return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)); }

// Helper: conta caselle controllate su linee aperte da una posizione (per pezzi sliding)
function countControlledSquares(game, pos, orthogonal, diagonal) {
    let count = 0;
    const dirs = [];
    if (orthogonal) dirs.push({ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 });
    if (diagonal) dirs.push({ x: 1, y: 1 }, { x: -1, y: 1 }, { x: 1, y: -1 }, { x: -1, y: -1 });
    for (const d of dirs) {
        let cx = pos.x + d.x, cy = pos.y + d.y;
        while (cx >= 0 && cx < BOARD_WIDTH && cy >= 0 && cy < BOARD_HEIGHT) {
            count++;
            if (game.getPieceAt({ x: cx, y: cy })) break;
            cx += d.x; cy += d.y;
        }
    }
    return count;
}

// Helper: controlla se una colonna è aperta (nessun pezzo proprio), semi-aperta (solo nemici), o bloccata
function columnStatus(game, x, player) {
    let ownPiece = false, enemyPiece = false;
    for (let y = 0; y < BOARD_HEIGHT; y++) {
        const p = game.getPieceAt({ x, y });
        if (p) {
            if (p.player === player) ownPiece = true;
            else enemyPiece = true;
        }
    }
    if (!ownPiece && !enemyPiece) return 'open';
    if (!ownPiece && enemyPiece) return 'semi-open';
    return 'blocked';
}

// Helper: trova il Re di un giocatore
function findKing(game, player) {
    return game.pieces.find(p => p.player === player && p.position && P_INFO[p.type]?.isKing);
}

// Helper: controlla se una posizione ha un Oniscoglio/Oniscontro nemico sulla colonna
function hasOniscoOnColumn(game, x, opponent) {
    for (let y = 0; y < BOARD_HEIGHT; y++) {
        const p = game.getPieceAt({ x, y });
        if (p && p.player === opponent && (p.type === 'ONISCOGLIO' || p.type === 'ONISCONTRO'))
            return true;
    }
    return false;
}

// ── Euristica per-tipo ──────────────────────────────────────────
function placementHeuristic(game, pieceType, pos, aiPlayer) {
    const opponent = getOpponent(aiPlayer);
    const myKing = findKing(game, aiPlayer);
    const oppKing = findKing(game, opponent);
    const myPieces = game.pieces.filter(p => p.player === aiPlayer);
    const oppPieces = game.pieces.filter(p => p.player === opponent);
    const oppVirtualShells = getVirtualShellPositions(game, opponent);
    const myVirtualShells = getVirtualShellPositions(game, aiPlayer);

    // Helper locale: controlla se una posizione ha uno sguscio virtuale
    const hasVirtualShellAt = (shells, px, py) => shells.some(s => s.x === px && s.y === py);
    // Helper locale: c'è un pezzo o sguscio virtuale che blocca?
    const isBlockedAt = (px, py) => {
        if (game.getPieceAt({ x: px, y: py })) return true;
        return hasVirtualShellAt(oppVirtualShells, px, py) || hasVirtualShellAt(myVirtualShells, px, py);
    };

    let score = 0;

    switch (pieceType) {

    // ── FAZIONE INSETTI ──────────────────────────────────────────

    case 'SGUSCIO': {
        let hasUse = false;
        // Blocca linea di attacco Torre/Cervorollante nemico verso il Re
        if (myKing) {
            for (const ep of oppPieces) {
                if (isSlidingRook(ep.type) && blocksOrthogonalLine(ep.position, myKing.position, pos)) {
                    score += 1.0; hasUse = true;
                }
                if (isSlidingBishop(ep.type) && blocksDiagonalLine(ep.position, myKing.position, pos)) {
                    score += 0.8; hasUse = true;
                }
            }
            // Blocca colonna di Cervoceronte nemico
            for (const ep of oppPieces) {
                if (ep.type === 'CERVOCERONTE' && ep.position.x === pos.x) {
                    score += 0.3; hasUse = true;
                }
            }
        }
        // Adiacente alla Forbicissima alleata
        for (const ap of myPieces) {
            if (ap.type === 'FORBICISSIMA' && dist(ap.position, pos) === 1) {
                score += 0.5; hasUse = true;
            }
        }
        if (!hasUse) score -= 0.3;
        break;
    }

    case 'ONISCOGLIO': {
        // Colonna con Torre/Cervoceronte nemico
        for (const ep of oppPieces) {
            if ((ep.type === 'TORRE' || ep.type === 'CERVOCERONTE') && ep.position.x === pos.x)
                score += 2.0;
        }
        // Prossimità al Re
        if (myKing) {
            const d = dist(myKing.position, pos);
            if (d <= 1) score += 1.0;
            else if (d <= 2) score += 0.6;
            else if (d <= 3) score += 0.3;
            // Davanti al Re spostato di 1 a dx o sx
            const fwd = aiPlayer === WHITE ? -1 : 1;
            if ((pos.x === myKing.position.x + 1 || pos.x === myKing.position.x - 1) && pos.y === myKing.position.y + fwd)
                score += 0.5;
        }
        // Malus se la casella davanti (dove genera lo sguscio) è già occupata da alleato o sguscio virtuale
        {
            const fwd = aiPlayer === WHITE ? -1 : 1;
            const frontPos = { x: pos.x, y: pos.y + fwd };
            if (frontPos.y >= 0 && frontPos.y < BOARD_HEIGHT) {
                const pieceAt = game.getPieceAt(frontPos);
                if ((pieceAt && pieceAt.player === aiPlayer) || hasVirtualShellAt(myVirtualShells, frontPos.x, frontPos.y))
                    score -= 0.1;
            }
        }
        break;
    }

    case 'ONISCONTRO': {
        if (myKing) {
            const d = dist(myKing.position, pos);
            if (d <= 2) score += 2.0;
            // Sguscio virtuale copre casella non protetta adiacente al Re
            for (let dx = -1; dx <= 1; dx++) {
                for (let dy = -1; dy <= 1; dy++) {
                    if (dx === 0 && dy === 0) continue;
                    const adj = { x: myKing.position.x + dx, y: myKing.position.y + dy };
                    if (adj.x >= 0 && adj.x < BOARD_WIDTH && adj.y >= 0 && adj.y < BOARD_HEIGHT) {
                        if (dist(pos, adj) === 1 && !game.getPieceAt(adj))
                            score += 1.2;
                    }
                }
            }
        }
        // Malus per caselle adiacenti occupate da alleati o sgusci virtuali
        // (l'Oniscontro genera sgusci nelle 8 caselle intorno: se sono già occupate, lo sguscio è sprecato)
        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                if (dx === 0 && dy === 0) continue;
                const adj = { x: pos.x + dx, y: pos.y + dy };
                if (adj.x < 0 || adj.x >= BOARD_WIDTH || adj.y < 0 || adj.y >= BOARD_HEIGHT) continue;
                const pieceAt = game.getPieceAt(adj);
                if ((pieceAt && pieceAt.player === aiPlayer) || hasVirtualShellAt(myVirtualShells, adj.x, adj.y))
                    score -= 0.1;
            }
        }
        // Sguscio virtuale blocca pezzo nemico a lungo raggio
        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                if (dx === 0 && dy === 0) continue;
                const shellPos = { x: pos.x + dx, y: pos.y + dy };
                if (shellPos.x < 0 || shellPos.x >= BOARD_WIDTH || shellPos.y < 0 || shellPos.y >= BOARD_HEIGHT) continue;
                if (myKing) {
                    for (const ep of oppPieces) {
                        if (isSlidingRook(ep.type) && blocksOrthogonalLine(ep.position, myKing.position, shellPos))
                            score += 1.0;
                        if (isSlidingBishop(ep.type) && blocksDiagonalLine(ep.position, myKing.position, shellPos))
                            score += 1.0;
                    }
                }
            }
        }
        break;
    }

    case 'CICACIARA': {
        // Bonus globali (non posizionali)
        if (myPieces.some(p => p.type === 'SGUSCIOPENDRA')) score += 1.0;
        if (myPieces.some(p => p.type === 'FORBICISSIMA')) score += 0.6;
        // Distanza dal Re > 4
        if (myKing && dist(myKing.position, pos) > 4) score += 0.3;
        // Prima linea penalità (riga più avanzata delle proprie 3)
        const frontRow = aiPlayer === BLACK ? 2 : BOARD_HEIGHT - 3;
        if (pos.y === frontRow) score -= 0.5;
        // Adiacente a Forbicissima
        for (const ap of myPieces) {
            if (ap.type === 'FORBICISSIMA' && dist(ap.position, pos) === 1)
                score += 0.7;
        }
        break;
    }

    case 'FORBICISSIMA': {
        // Per ogni pezzo alleato adiacente
        for (const ap of myPieces) {
            if (dist(ap.position, pos) === 1)
                score += 0.4;
        }
        // Primo Sguscio alleato adiacente (auto-attivazione)
        const adjSguscio = myPieces.find(p => p.type === 'SGUSCIO' && dist(p.position, pos) === 1);
        if (adjSguscio) score += 0.6;
        // Due Forbicissime sovrapposte
        const otherForb = myPieces.filter(p => p.type === 'FORBICISSIMA');
        for (const f of otherForb) {
            if (dist(f.position, pos) <= 3) score -= 0.3;
        }
        break;
    }

    case 'CERVOCERONTE': {
        // Colonna bloccata da Oniscoglio/Oniscontro nemico
        if (hasOniscoOnColumn(game, pos.x, opponent)) score -= 1.0;
        break;
    }

    case 'CERVOROLLANTE': {
        // Sgusci nemici sulla traiettoria (verranno distrutti)
        const dirs = [
            { x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 },
            { x: 1, y: 1 }, { x: -1, y: 1 }, { x: 1, y: -1 }, { x: -1, y: -1 }
        ];
        let controlledCount = 0;
        for (const d of dirs) {
            let cx = pos.x + d.x, cy = pos.y + d.y;
            while (cx >= 0 && cx < BOARD_WIDTH && cy >= 0 && cy < BOARD_HEIGHT) {
                const p = game.getPieceAt({ x: cx, y: cy });
                controlledCount++;
                if (p) {
                    if (p.player === opponent && p.type === 'SGUSCIO') score += 0.2;
                    break;
                }
                cx += d.x; cy += d.y;
            }
        }
        score += controlledCount * 0.02;
        // Re nemico raggiungibile in linea retta
        if (oppKing) {
            const dx = oppKing.position.x - pos.x, dy = oppKing.position.y - pos.y;
            if (dx === 0 || dy === 0 || Math.abs(dx) === Math.abs(dy))
                score += 1.0;
        }
        break;
    }

    case 'NECROMANTIDE': {
        // Per ogni tipo di pezzo nemico specifico
        for (const ep of oppPieces) {
            if (ep.type === 'TERMITICI') score += 0.1;
            else if (ep.type === 'ONISCOGLIO') score += 0.1;
            else if (ep.type === 'ONISCONTRO') score += 0.3;
            else if (ep.type === 'CICACIARA') score += 0.2;
        }
        break;
    }

    case 'ZOMPINO': {
        // Difende pezzo alleato in diagonale
        const diagDirs = [{ x: 1, y: -1 }, { x: -1, y: -1 }, { x: 1, y: 1 }, { x: -1, y: 1 }];
        for (const d of diagDirs) {
            const target = { x: pos.x + d.x, y: pos.y + d.y };
            const p = game.getPieceAt(target);
            if (p && p.player === aiPlayer) {
                // Stima rapida: il pezzo è difeso se ha un altro alleato adiacente
                const isDefended = myPieces.some(ap =>
                    !(ap.position.x === pos.x && ap.position.y === pos.y) &&
                    ap.id !== p.id && dist(ap.position, target) <= 1
                );
                score += isDefended ? 0.1 : 0.3;
            }
        }
        break;
    }

    case 'TERMITICI': {
        // I Termitici vengono gestiti come pattern di sciame, bonus base per posizione
        // (il pattern scoring è in findBestPlacement per lo sciame completo)
        // Centro
        if (pos.x >= 3 && pos.x <= 6) score += 0.1;
        // Cervorollante nemico sulla traiettoria → penalità
        for (const ep of oppPieces) {
            if (ep.type === 'CERVOROLLANTE' && ep.position.x === pos.x)
                score -= 0.33; // -2.0 diviso per 6 (sciame)
        }
        break;
    }

    case 'TERMICIDIALI': {
        // Penalità costo/efficacia
        score -= 3.0;
        // Se l'avversario non ha pezzi a lungo raggio
        const hasLongRange = oppPieces.some(p =>
            p.type === 'TORRE' || p.type === 'ALFIERE' || p.type === 'REGINA' ||
            p.type === 'CERVOROLLANTE' || p.type === 'CERVOCERONTE'
        );
        if (!hasLongRange) score += 1.0;
        // Se l'avversario ha Cervorollante
        if (oppPieces.some(p => p.type === 'CERVOROLLANTE')) score -= 2.0;
        break;
    }

    case 'REGINA_TERRORMITE': {
        // Per ogni Sguscio nemico
        for (const ep of oppPieces) {
            if (ep.type === 'SGUSCIO') score += 0.1;
        }
        break;
    }

    // ── FAZIONE CLASSICA ─────────────────────────────────────────

    case 'PEDONE': {
        const fwd = aiPlayer === WHITE ? -1 : 1;
        const lastRow = aiPlayer === WHITE ? 0 : BOARD_HEIGHT - 1;
        // Colonna libera verso ultima riga
        let columnFree = true;
        let cy = pos.y + fwd;
        while (cy >= 0 && cy < BOARD_HEIGHT) {
            if (game.getPieceAt({ x: pos.x, y: cy })) { columnFree = false; break; }
            cy += fwd;
        }
        if (columnFree) score += 0.8;
        // Difende altro pezzo alleato in diagonale
        for (const d of [{ x: 1, y: fwd }, { x: -1, y: fwd }]) {
            const target = { x: pos.x + d.x, y: pos.y + d.y };
            const p = game.getPieceAt(target);
            if (p && p.player === aiPlayer) score += 0.3;
        }
        // Pedoni in catena diagonale
        for (const d of [{ x: 1, y: -fwd }, { x: -1, y: -fwd }]) {
            const behind = { x: pos.x + d.x, y: pos.y + d.y };
            const p = game.getPieceAt(behind);
            if (p && p.player === aiPlayer && p.type === 'PEDONE') score += 0.6;
        }
        // Pedone isolato
        const hasAdjacentPawn = myPieces.some(p =>
            p.type === 'PEDONE' && Math.abs(p.position.x - pos.x) === 1
        );
        if (!hasAdjacentPawn) score -= 0.2;
        break;
    }

    case 'ALFIERE': {
        const diagDirs = [{ x: 1, y: 1 }, { x: -1, y: 1 }, { x: 1, y: -1 }, { x: -1, y: -1 }];
        let totalControlled = 0;
        for (const d of diagDirs) {
            let cx = pos.x + d.x, cy = pos.y + d.y;
            let lineOpen = true;
            while (cx >= 0 && cx < BOARD_WIDTH && cy >= 0 && cy < BOARD_HEIGHT) {
                const p = game.getPieceAt({ x: cx, y: cy });
                totalControlled++;
                if (p) {
                    if (p.player === aiPlayer && p.type === 'PEDONE') score -= 0.3;
                    if (p.player === opponent && p.type === 'SGUSCIO') score -= 0.5;
                    if (hasVirtualShellAt(oppVirtualShells, cx, cy)) score -= 0.5;
                    lineOpen = false;
                }
                // Diagonale raggiunge il Re nemico
                if (oppKing && cx === oppKing.position.x && cy === oppKing.position.y)
                    score += 2.0;
                // Diagonale raggiunge pezzo nemico ≥ 5 punti
                if (p && p.player === opponent && getPieceCost(p.type) >= 5)
                    score += 1.0;
                if (p) break;
                cx += d.x; cy += d.y;
            }
        }
        score += totalControlled * 0.05;
        // Coppia di alfieri
        const otherBishop = myPieces.find(p => p.type === 'ALFIERE');
        if (otherBishop) {
            const thisParity = (pos.x + pos.y) % 2;
            const otherParity = (otherBishop.position.x + otherBishop.position.y) % 2;
            if (thisParity !== otherParity) score += 0.4;
        }
        break;
    }

    case 'CAVALLO': {
        // Caselle centrali 4×4
        if (pos.x >= 2 && pos.x <= 5 && pos.y >= 3 && pos.y <= 6) score += 0.8;
        // Bordo
        if (pos.x === 0 || pos.x === BOARD_WIDTH - 1) score -= 0.5;
        // Angolo
        if ((pos.x === 0 || pos.x === BOARD_WIDTH - 1) && (pos.y === 0 || pos.y === BOARD_HEIGHT - 1)) score -= 1.0;
        break;
    }

    case 'TORRE': {
        const colStat = columnStatus(game, pos.x, aiPlayer);
        if (colStat === 'open') score += 1.5;
        else if (colStat === 'semi-open') score += 1.0;
        else score -= 0.3;
        // Riga aperta verso Re nemico
        if (oppKing && oppKing.position.y === pos.y) score += 1.5;
        // Caselle controllate su linee aperte
        score += countControlledSquares(game, pos, true, false) * 0.03;
        // Coppia di torri stessa riga/colonna aperta
        const otherTower = myPieces.find(p => p.type === 'TORRE');
        if (otherTower && (otherTower.position.x === pos.x || otherTower.position.y === pos.y))
            score += 0.5;
        // Colonna con Oniscoglio nemico
        if (hasOniscoOnColumn(game, pos.x, opponent)) score -= 0.8;
        break;
    }

    case 'REGINA': {
        // Linee aperte con bersaglio nemico
        let openLines = 0;
        const allDirs = [
            { x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 },
            { x: 1, y: 1 }, { x: -1, y: 1 }, { x: 1, y: -1 }, { x: -1, y: -1 }
        ];
        for (const d of allDirs) {
            let cx = pos.x + d.x, cy = pos.y + d.y;
            while (cx >= 0 && cx < BOARD_WIDTH && cy >= 0 && cy < BOARD_HEIGHT) {
                const p = game.getPieceAt({ x: cx, y: cy });
                if (p) {
                    if (p.player === opponent) { score += 0.8; openLines++; }
                    break;
                }
                cx += d.x; cy += d.y;
            }
        }
        // Posizione centrale con ≥ 4 linee aperte
        if (openLines >= 4 && pos.x >= 2 && pos.x <= 5) score += 1.5;
        // Re nemico raggiungibile
        if (oppKing) {
            const dx = oppKing.position.x - pos.x, dy = oppKing.position.y - pos.y;
            if (dx === 0 || dy === 0 || Math.abs(dx) === Math.abs(dy))
                score += 2.0;
        }
        // In prima linea senza difesa (stima rapida: nessun alleato adiacente)
        const frontRow = aiPlayer === BLACK ? 2 : BOARD_HEIGHT - 3;
        if (pos.y === frontRow) {
            const hasNearbyDefender = myPieces.some(p => dist(p.position, pos) <= 1);
            if (!hasNearbyDefender) score -= 2.0;
        }
        break;
    }

    default:
        break;
    }

    return score;
}


// ─── Piazzamento ──────────────────────────────────────────────────
function findBestPlacement(game, timeBudget = 1000) {
    const aiPlayer = game.currentPlayer;
    aiStats = { positions: 0, depth: 0, running: true, lastTime: 0 };
    const startTime = Date.now();

    // Piazzamento RE obbligatorio
    const aiHasKing = game.pieces.some(p => p.player === aiPlayer && P_INFO[p.type]?.isKing);
    if (!aiHasKing) {
        const kingPiece = game.AvailablePieces(aiPlayer).find(p => P_INFO[p.type]?.isKing && p.available);
        if (kingPiece) {
            // Piazza il Re in una posizione centrale della riga più arretrata
            const backRow = aiPlayer === BLACK ? 0 : BOARD_HEIGHT - 1;
            const randomX = Math.floor(1 + Math.random() * (BOARD_WIDTH - 2));
            return { pieceType: kingPiece.type, position: { x: randomX, y: backRow } };
        }
    }

    // Se siamo nel mezzo di uno sciame, piazza la prossima copia
    if (game.swarmPlacementCount > 0 && game.swarmPieceType) {
        return findBestSwarmPosition(game, game.swarmPieceType, aiPlayer);
    }

    // Genera caselle vuote per zona
    const validPositions = [];
    const setupRows = aiPlayer === BLACK ? [0, 1, 2] : [BOARD_HEIGHT - 3, BOARD_HEIGHT - 2, BOARD_HEIGHT - 1];
    const neutralRows = [3, 4, 5, 6];
    for (const y of setupRows) {
        for (let x = 0; x < BOARD_WIDTH; x++) {
            if (!game.getPieceAt({ x, y })) validPositions.push({ x, y });
        }
    }
    const sguscioExtraPositions = [];
    for (const y of neutralRows) {
        for (let x = 0; x < BOARD_WIDTH; x++) {
            if (!game.getPieceAt({ x, y })) sguscioExtraPositions.push({ x, y });
        }
    }

    // Per ogni tipo di pezzo disponibile, calcola le top 4 caselle per euristica
    const availablePieces = game.AvailablePieces(aiPlayer).filter(p => p.available);
    const candidatesPerType = new Map();

    for (const pieceInfo of availablePieces) {
        const positions = pieceInfo.type === 'SGUSCIO'
            ? [...validPositions, ...sguscioExtraPositions]
            : validPositions;

        const scored = positions.map(pos => ({
            pieceType: pieceInfo.type,
            position: pos,
            heurScore: placementHeuristic(game, pieceInfo.type, pos, aiPlayer)
        }));

        scored.sort((a, b) => b.heurScore - a.heurScore);
        candidatesPerType.set(pieceInfo.type, scored.slice(0, 4));
    }

    // Raccogli tutti i candidati (top 4 per tipo)
    const allCandidates = [];
    for (const [, candidates] of candidatesPerType)
        allCandidates.push(...candidates);

    // Valuta ogni candidato: euristica + evaluateBoard statica (no minimax — troppo lento in setup)
    let bestMove = null;
    let bestScore = -Infinity;

    // Cache dello stato per evitare cloni ripetuti
    const savedState = game.getGameState(true);

    for (const candidate of allCandidates) {
        // A fine setup ogni simulazione clona 60+ pezzi: senza questo controllo
        // il piazzamento sfora il budget e in arena perde a tavolino.
        if (bestMove && Date.now() - startTime > timeBudget * 0.8) break;
        const tempGame = new Game(P_INFO);
        tempGame._sideEffectsDepth = 1; // Suppress BEFORE loadGameState
        tempGame.loadGameState(savedState);
        tempGame._sideEffectsDepth = 0; // Re-enable for handleSetupClick simulation
        tempGame.mode = 'local'; // Evita ricorsione AI dentro la simulazione
        // Una simulazione non salva e non aggiorna lo schermo: senza questo ogni
        // candidato riscriveva il salvataggio (anche su Firestore) con uno
        // stato ipotetico.
        tempGame.aggiorna = () => {};
        tempGame.save = async () => {};
        // Se il candidato chiude il piazzamento, endTurn cerca un turno legale
        // (fino a migliaia di nodi su una scacchiera piena): secondi per
        // candidato, oltre ogni budget. Qui il risultato non conta (la fase
        // si forza a PLAY subito sotto e evaluateBoard non legge lo scacco),
        // quindi lo si salta: lo stato valutato resta identico.
        tempGame.playerHasLegalTurn = () => true;
        tempGame.isInCheck = () => false;
        tempGame.selectedPieceType = candidate.pieceType;
        tempGame.handleSetupClick(candidate.position);

        // Punteggio euristico per-tipo + valutazione statica
        tempGame.phase = PLAY;
        const staticScore = evaluateBoard(tempGame, aiPlayer);
        const rawScore = candidate.heurScore + staticScore;

        // Normalizza per costo: misura efficienza (punti di score per punto speso)
        // Così un Pedone che dà +3 di bonus (costo 1) batte una Regina che dà +9 (costo 9)
        const pieceCost = getPieceCost(candidate.pieceType) || 1;
        const finalScore = rawScore / pieceCost;

        if (finalScore > bestScore) {
            bestScore = finalScore;
            bestMove = { pieceType: candidate.pieceType, position: candidate.position };
        }
    }

    aiStats.lastTime = Date.now() - startTime;
    aiStats.running = false;
    return bestMove;
}

// Trova la migliore posizione per la prossima copia di un pezzo sciame
function findBestSwarmPosition(game, swarmType, aiPlayer) {
    const setupRows = aiPlayer === BLACK ? [0, 1, 2] : [BOARD_HEIGHT - 3, BOARD_HEIGHT - 2, BOARD_HEIGHT - 1];
    const neutralRows = [3, 4, 5, 6];
    const positions = [];
    const rows = swarmType === 'SGUSCIO' ? [...setupRows, ...neutralRows] : setupRows;

    for (const y of rows) {
        for (let x = 0; x < BOARD_WIDTH; x++) {
            if (!game.getPieceAt({ x, y })) positions.push({ x, y });
        }
    }

    // Se la zona di piazzamento è satura non esiste una casella legale:
    // restituire null è l'unica risposta onesta (un oggetto con position
    // undefined farebbe esplodere handleSetupClick a valle).
    if (positions.length === 0) return null;

    let bestPos = positions[0];
    let bestScore = -Infinity;

    // Per Termitici: favorire adiacenza con i pezzi già piazzati dello sciame
    const alreadyPlaced = game.pieces.filter(p => p.player === aiPlayer && p.type === swarmType);

    for (const pos of positions) {
        let score = placementHeuristic(game, swarmType, pos, aiPlayer);

        // Bonus adiacenza per sciami (Termitici, Termicidiali)
        if (swarmType === 'TERMITICI' || swarmType === 'TERMICIDIALI') {
            for (const placed of alreadyPlaced) {
                const d = dist(placed.position, pos);
                if (d === 1) score += 0.5;       // adiacente ortogonale/diagonale
                else if (d === 2) score += 0.1;
            }
        }

        // Per Sgusci sciame: bonus se copre linee diverse dai precedenti
        if (swarmType === 'SGUSCIO') {
            const coversNewLine = alreadyPlaced.every(p => p.position.x !== pos.x && p.position.y !== pos.y);
            if (coversNewLine) score += 0.3;
        }

        if (score > bestScore) {
            bestScore = score;
            bestPos = pos;
        }
    }

    return { pieceType: swarmType, position: bestPos };
}

// Valutazione di piazzamento legacy (usata come fallback se servisse)
function evaluatePlacement(game, aiPlayer) {
    let totalScore = 0;
    const opponent = getOpponent(aiPlayer);
    for (const piece of game.pieces) {
        const hScore = placementHeuristic(game, piece.type, piece.position, piece.player === aiPlayer ? aiPlayer : opponent);
        if (piece.player === aiPlayer)
            totalScore += hScore;
        else
            totalScore -= hScore;
    }
    return totalScore;
}

export { getAllPossibleMovesForPlayer, evaluateBoard, findBestMove, alphaBeta, findBestPlacement, evaluatePlacement, getAiStats, setAiTimeBudget, getAiTimeBudget };

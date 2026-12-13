/**
 * HAIKU Engine v031
 * v023 with threat detection for non-capture moves
 * Moves that threaten enemy pieces are prioritized
 */

const WHITE = "white";
const BLACK = "black";

function getOpponent(player) {
    return player === WHITE ? BLACK : WHITE;
}

const PIECE_COSTS = {
    SGUSCIO: 1,
    ONISCOGLIO: 1,
    ZOMPINO: 1,
    CICACIARA: 2,
    FORBICISSIMA: 5,
    CERVOCERONTE: 6,
    NECROMANTIDE: 7,
    REGINA_TERRORMITE: 9,
    TERMITICI: 1.5,
    CERVOROLLANTE: 12,
    TERMICIDIALI: 3.75,
    SGUSCIOPENDRA: 3,
};

function findKing(game, player) {
    return game.pieces.find(p => p.player === player && p.type === "SGUSCIOPENDRA");
}

function getKingThreats(game, player) {
    const king = findKing(game, player);
    if (!king || !king.position) return 0;

    let threats = 0;
    const opponent = getOpponent(player);
    for (const piece of game.pieces) {
        if (piece.player !== opponent || !piece.position) continue;
        const moves = piece.getValidMoves(game, true) || [];
        if (moves.some(m => m.x === king.position.x && m.y === king.position.y)) {
            threats++;
        }
    }
    return threats;
}

function countMaterial(game, player) {
    let value = 0;
    for (const piece of game.pieces) {
        if (piece.player === player && piece.position) {
            value += PIECE_COSTS[piece.type] || 0;
        }
    }
    return value;
}

function evaluatePosition(game, player) {
    let score = 0;

    const myMat = countMaterial(game, player);
    const oppMat = countMaterial(game, getOpponent(player));
    score += (myMat - oppMat) * 20;

    const myKing = findKing(game, player);
    const oppKing = findKing(game, getOpponent(player));

    if (!myKing || !myKing.position) return -5000;
    if (!oppKing || !oppKing.position) return 5000;

    const myThreats = getKingThreats(game, player);
    const oppThreats = getKingThreats(game, getOpponent(player));

    score -= myThreats * 100;
    score += oppThreats * 100;

    const myCount = game.pieces.filter(p => p.player === player && p.position).length;
    const oppCount = game.pieces.filter(p => p.player === getOpponent(player) && p.position).length;
    score += (myCount - oppCount) * 5;

    let myMoves = 0, oppMoves = 0;
    for (const piece of game.pieces) {
        if (!piece.position) continue;
        const moves = piece.getValidMoves(game, true) || [];
        if (piece.player === player) myMoves += moves.length;
        else oppMoves += moves.length;
    }
    score += (myMoves - oppMoves) * 0.2;

    return score;
}

// Count how many enemy pieces are under attack after a move
function countThreatenedPieces(game, player, afterMove) {
    let count = 0;
    let totalThreatValue = 0;

    const opponent = getOpponent(player);
    for (const piece of game.pieces) {
        if (piece.player !== opponent || !piece.position) continue;

        const moves = piece.getValidMoves(game, true) || [];
        if (moves.some(m => m.x === afterMove.x && m.y === afterMove.y)) {
            count++;
            totalThreatValue += PIECE_COSTS[piece.type] || 0;
        }
    }

    return { count, totalThreatValue };
}

function getAvailableMoves(game, player) {
    const checks = [];
    const captures = [];
    const threats = [];    // Moves that threaten pieces
    const nonCaptures = [];

    const opponent = getOpponent(player);
    const oppKing = findKing(game, opponent);

    for (const piece of game.pieces) {
        if (!piece.position || piece.player !== player) continue;
        const validMoves = piece.getValidMoves(game, true) || [];

        for (const move of validMoves) {
            if (move.type === "DISTRUZIONE") continue;

            const target = game.getPieceAt(move);

            if (oppKing && oppKing.position && move.x === oppKing.position.x && move.y === oppKing.position.y) {
                checks.push({ piece, move });
            } else if (target && target.player !== player) {
                captures.push({ piece, move });
            } else {
                // Check if this move threatens pieces
                const threat = countThreatenedPieces(game, player, move);
                if (threat.count > 0) {
                    threats.push({ piece, move, threatCount: threat.count, threatValue: threat.totalThreatValue });
                } else {
                    nonCaptures.push({ piece, move });
                }
            }
        }
    }

    // Sort captures by value
    captures.sort((a, b) => {
        const aTarget = game.getPieceAt(a.move);
        const bTarget = game.getPieceAt(b.move);
        const aCost = PIECE_COSTS[aTarget.type] || 0;
        const bCost = PIECE_COSTS[bTarget.type] || 0;
        if (aCost !== bCost) return bCost - aCost;
        const aCapCost = PIECE_COSTS[a.piece.type] || 0;
        const bCapCost = PIECE_COSTS[b.piece.type] || 0;
        return aCapCost - bCapCost;
    });

    // Sort threats by total threatened value
    threats.sort((a, b) => b.threatValue - a.threatValue);

    return [...checks, ...captures, ...threats, ...nonCaptures];
}

function scoreMoveWithLookahead(game, player, piece, move, depth = 1) {
    let score = 0;

    const target = game.getPieceAt(move);
    if (target && target.player === getOpponent(player)) {
        score += PIECE_COSTS[target.type] * 15;
        const capturerCost = PIECE_COSTS[piece.type] || 0;
        const targetCost = PIECE_COSTS[target.type] || 0;
        if (targetCost > capturerCost) score += 10;
        else if (targetCost < capturerCost) score -= 5;
    }

    if (!target) {
        // Bonus for threatening moves
        const threat = countThreatenedPieces(game, player, move);
        if (threat.count > 0) {
            score += Math.min(threat.totalThreatValue * 5, 20);
        }

        const distToCenter = Math.abs(move.x - 3.5);
        score += (4 - distToCenter) * 0.5;

        if (piece.type === "ONISCOGLIO" || piece.type === "CICACIARA" || piece.type === "CERVOCERONTE") {
            if (player === WHITE && move.y > piece.position.y) score += 1.5;
            if (player === BLACK && move.y < piece.position.y) score += 1.5;
        }
    }

    const opponent = getOpponent(player);
    let attackCount = 0;
    for (const oppPiece of game.pieces) {
        if (oppPiece.player !== opponent || !oppPiece.position) continue;
        const oppMoves = oppPiece.getValidMoves(game, true) || [];
        if (oppMoves.some(m => m.x === move.x && m.y === move.y)) {
            attackCount++;
        }
    }

    if (attackCount > 0 && !target) {
        let defendCount = 0;
        for (const myPiece of game.pieces) {
            if (myPiece.player !== player || !myPiece.position || myPiece.id === piece.id) continue;
            const myMoves = myPiece.getValidMoves(game, true) || [];
            if (myMoves.some(m => m.x === move.x && m.y === move.y)) {
                defendCount++;
            }
        }
        if (defendCount === 0) {
            score -= attackCount * 8;
        }
    }

    return score;
}

function choosePlacement(game, budgetMs) {
    const player = game.currentPlayer;
    const available = game.AvailablePieces(player) || [];
    if (!available.length) return null;

    const pieceTypes = available.filter(p => p.available).map(p => p.type);
    if (!pieceTypes.length) return null;

    const sorted = pieceTypes.sort((a, b) => (PIECE_COSTS[b] || 0) - (PIECE_COSTS[a] || 0));

    for (const type of sorted) {
        const positions = [];
        for (let x = 0; x < 8; x++) {
            for (let y = 0; y < 10; y++) {
                if (player === WHITE && y > 2) continue;
                if (player === BLACK && y < 7) continue;

                game.selectedPieceType = type;
                if (game.isValidPlacement({ x, y }, player)) {
                    positions.push({ x, y });
                }
            }
        }

        if (positions.length > 0) {
            const scored = positions.map(pos => {
                let score = 0;
                const distToCenter = Math.abs(pos.x - 3.5);
                score += Math.max(0, 6 - distToCenter);

                if (type === "SGUSCIO") {
                    score += Math.min(pos.x, 7 - pos.x) * 0.5;
                } else if (type === "FORBICISSIMA") {
                    score += 3;
                } else if (type === "TERMITICI") {
                    if (player === WHITE) score += pos.y * 2;
                    else score += (9 - pos.y) * 2;
                } else {
                    if (player === WHITE) score += pos.y * 1.5;
                    else score += (9 - pos.y) * 1.5;
                }

                return { pos, score };
            });

            scored.sort((a, b) => b.score - a.score);
            if (scored[0]?.pos) {
                return { pieceType: type, position: scored[0].pos };
            }
        }
    }

    return null;
}

function chooseMove(game, budgetMs) {
    const player = game.currentPlayer;

    const moves = getAvailableMoves(game, player);
    if (moves.length === 0) return null;

    const scoredMoves = moves.map(({ piece, move }) => ({
        piece,
        move,
        score: scoreMoveWithLookahead(game, player, piece, move, 1),
    }));

    scoredMoves.sort((a, b) => b.score - a.score);

    if (scoredMoves.length > 0) {
        return {
            pieceId: scoredMoves[0].piece.id,
            move: scoredMoves[0].move,
        };
    }

    return null;
}

export default {
    id: 'haiku/v031',
    name: 'HAIKU v031: Threat detection for non-captures',

    choosePlacement(game, budgetMs) {
        return choosePlacement(game, budgetMs);
    },

    chooseMove(game, budgetMs) {
        return chooseMove(game, budgetMs);
    },
};

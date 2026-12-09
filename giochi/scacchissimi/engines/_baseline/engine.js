/**
 * Motore di riferimento: l'AI scritta a mano che il gioco usa già
 * (arthropod-chess/js/ai.js), adattata al contratto dell'arena.
 *
 * È l'ancora del sistema ELO: la sua valutazione è fissata a 1500 e non viene
 * mai ricalcolata, così i punteggi restano confrontabili nel tempo. Va toccato
 * il meno possibile: ogni modifica sposta la scala e richiede di rimisurare
 * tutta la classifica (npm run arena:remeasure).
 *
 * Modificato il 26 settembre 2026: prima proponeva la mossa pseudo-legale
 * trovata dalla ricerca, senza verificare il re alla radice, e perdeva a
 * tavolino circa una partita su quattro per "mossa non legale". Ora la mossa
 * scelta è verificata come fa l'arena (legalRootOnly + exact: vedi
 * findBestMove in ai.js) e il piazzamento con isValidPlacement. L'ancora
 * resta a 1500, ma i numeri misurati prima di quella data non sono sulla
 * stessa scala.
 */

import { findBestMove, findBestPlacement } from '../../js/ai.js';

/** I tipi acquistabili adesso (o la copia dello sciame aperto). */
function placeableTypes(game) {
    return game.swarmPlacementCount > 0 && game.swarmPieceType
        ? [game.swarmPieceType]
        : game.AvailablePieces(game.currentPlayer).filter((p) => p.available).map((p) => p.type);
}

/** La casella è valida per quel tipo? (isValidPlacement legge selectedPieceType: SGUSCIO) */
function isValidSquare(game, pieceType, position) {
    const previous = game.selectedPieceType;
    game.selectedPieceType = pieceType;
    const ok = game.isValidPlacement(position, game.currentPlayer);
    game.selectedPieceType = previous;
    return ok;
}

/** Il primo piazzamento legale, o null se la zona è satura. */
function firstLegalPlacement(game) {
    for (const pieceType of placeableTypes(game))
        for (let y = 0; y < 10; y++)
            for (let x = 0; x < 8; x++)
                if (isValidSquare(game, pieceType, { x, y }))
                    return { pieceType, position: { x, y } };
    return null;
}

export default {
    id: '_baseline/v000',
    name: 'Baseline (alpha-beta scritta a mano)',

    choosePlacement(game, budgetMs) {
        const placement = findBestPlacement(game, budgetMs);
        // Rete di sicurezza: findBestPlacement sceglie fra caselle libere
        // della zona giusta, ma un piazzamento illegale perde a tavolino e
        // null rinuncia ai punti residui: se non va, il primo legale.
        if (placement?.position && placeableTypes(game).includes(placement.pieceType)
            && isValidSquare(game, placement.pieceType, placement.position))
            return { pieceType: placement.pieceType, position: placement.position };
        return firstLegalPlacement(game);
    },

    chooseMove(game, budgetMs) {
        const best = findBestMove(game, undefined, budgetMs, { legalRootOnly: true, exact: true });
        if (!best || !best.piece) return null;
        return { pieceId: best.piece.id, move: best.move };
    },
};

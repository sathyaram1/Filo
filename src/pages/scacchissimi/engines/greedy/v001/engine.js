/**
 * Motore di riferimento: cattura sempre il pezzo più costoso raggiungibile,
 * altrimenti avanza verso il campo avversario. Nessuna ricerca in profondità.
 *
 * È il gradino intermedio della scala: batte nettamente il motore casuale ma
 * non regge una ricerca vera.
 *
 * Autonomo per contratto: nessun import, usa solo i metodi dell'oggetto game.
 */

function makeRng(seed) {
    let a = (seed >>> 0) || 1;
    return function rng() {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * Seme ricavato dallo stato ricevuto (pezzi, punti, fase, turno): stessa
 * posizione, stessa scelta. Niente stato globale fra una chiamata e l'altra,
 * né fra partite diverse (regola 4 del contratto).
 */
function seedFrom(game, salt) {
    let h = salt >>> 0;
    const mix = (value) => {
        const text = String(value);
        for (let i = 0; i < text.length; i++)
            h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
    };
    mix(game.phase);
    mix(game.currentPlayer);
    mix(game.points?.white);
    mix(game.points?.black);
    mix(game.swarmPlacementCount);
    for (const p of game.pieces) mix(`${p.id}${p.type}${p.player}${p.position?.x},${p.position?.y};`);
    return h;
}

/**
 * Le mosse pseudo-legali di questa fase: solo i pezzi che il gioco lascia
 * muovere adesso (_generatePhaseMoves: tutti in PLAY, solo la Cicaciara nella
 * mossa extra, solo i Termicidiali non ancora mossi). Le DISTRUZIONE senza
 * azione sono segnaposto, non mosse: eseguirle non cambia nulla.
 * La legalità (il proprio re non resta catturabile) si verifica dopo, una
 * mossa alla volta e solo finché serve: getValidMoves su ogni pezzo a ogni
 * mossa costava troppo sulle scacchiere affollate e sforava il budget.
 */
function phaseMoves(game) {
    return game._generatePhaseMoves(game.currentPlayer)
        .filter(({ move }) => !(move.type === 'DISTRUZIONE' && !move.action));
}

/**
 * La mossa è legale? È la verifica di getValidMoves (game.validMove) sulla
 * sola mossa, identica a quella dell'arena. Il pezzo si cerca ogni volta:
 * la verifica ricarica lo stato.
 */
function isLegal(game, pieceId, move) {
    const piece = game.pieces.find((p) => p.id === pieceId);
    return !!piece && game.validMove([move], piece).length > 0;
}

const costOf = (game, type) => game.pieceTypes?.[type]?.cost ?? 0;

/** Il Nero avanza verso y crescenti, il Bianco verso y decrescenti. */
const forward = (player) => (player === 'black' ? 1 : -1);

function bestBy(list, score, rng) {
    let best = null;
    let bestScore = -Infinity;
    for (const item of list) {
        const value = score(item) + rng() * 0.01; // rompe le parità senza dominare
        if (value > bestScore) { bestScore = value; best = item; }
    }
    return best;
}

export default {
    id: 'greedy/v001',
    name: 'Cattura avida',

    choosePlacement(game) {
        const player = game.currentPlayer;
        const types = game.swarmPlacementCount > 0 && game.swarmPieceType
            ? [game.swarmPieceType]
            : game.AvailablePieces(player).filter((p) => p.available).map((p) => p.type);

        const options = [];
        const previous = game.selectedPieceType;
        for (const type of types) {
            game.selectedPieceType = type;
            for (let y = 0; y < 10; y++)
                for (let x = 0; x < 8; x++)
                    if (game.isValidPlacement({ x, y }, player))
                        options.push({ pieceType: type, position: { x, y } });
        }
        game.selectedPieceType = previous;
        if (options.length === 0) return null;

        // Preferisce i pezzi costosi (più forti) e le colonne centrali.
        return bestBy(options, (o) =>
            costOf(game, o.pieceType) + (3.5 - Math.abs(o.position.x - 3.5)) * 0.3,
            makeRng(seedFrom(game, 0xc0ffee)));
    },

    chooseMove(game) {
        const player = game.currentPlayer;
        const dir = forward(player);
        const rng = makeRng(seedFrom(game, 0xc0ffee));
        const options = [];

        for (const { pieceId, move } of phaseMoves(game)) {
            const piece = game.pieces.find((p) => p.id === pieceId);
            const target = game.getPieceAt(move);
            const capture = target && target.player !== player ? costOf(game, target.type) : 0;
            const advance = (move.y - piece.position.y) * dir * 0.15;
            // rng rompe le parità senza dominare
            options.push({ pieceId, move, value: capture * 10 + advance + rng() * 0.01 });
        }

        // In ordine di preferenza, la prima mossa legale.
        options.sort((a, b) => b.value - a.value);
        for (const option of options)
            if (isLegal(game, option.pieceId, option.move))
                return { pieceId: option.pieceId, move: option.move };
        return null;
    },
};

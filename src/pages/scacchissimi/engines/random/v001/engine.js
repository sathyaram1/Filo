/**
 * Motore di riferimento: gioca una mossa legale a caso.
 *
 * Non partecipa al benchmark dei modelli — serve come estremo inferiore della
 * scala di difficoltà e come controllo di sanità (qualunque motore serio deve
 * batterlo in modo schiacciante).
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

const pick = (list, rng) => list[Math.floor(rng() * list.length)];

function legalPlacements(game) {
    const player = game.currentPlayer;
    const out = [];
    const types = game.swarmPlacementCount > 0 && game.swarmPieceType
        ? [game.swarmPieceType]
        : game.AvailablePieces(player).filter((p) => p.available).map((p) => p.type);

    const previous = game.selectedPieceType;
    for (const type of types) {
        game.selectedPieceType = type; // isValidPlacement lo legge (regola Sguscio)
        for (let y = 0; y < 10; y++)
            for (let x = 0; x < 8; x++)
                if (game.isValidPlacement({ x, y }, player))
                    out.push({ pieceType: type, position: { x, y } });
    }
    game.selectedPieceType = previous;
    return out;
}

/**
 * Le mosse legali di questa fase: solo i pezzi che il gioco lascia muovere
 * adesso (_generatePhaseMoves: tutti in PLAY, solo la Cicaciara nella mossa
 * extra, solo i Termicidiali non ancora mossi), con le loro mosse legali
 * (getValidMoves). Le DISTRUZIONE senza azione sono segnaposto, non mosse:
 * eseguirle non cambia nulla.
 */
function legalMoves(game) {
    const player = game.currentPlayer;
    const pieceIds = [...new Set(game._generatePhaseMoves(player).map((m) => m.pieceId))];
    const out = [];
    for (const pieceId of pieceIds) {
        // getValidMoves può ricaricare lo stato: il pezzo si cerca ogni volta
        const piece = game.pieces.find((p) => p.id === pieceId);
        if (!piece) continue;
        for (const move of piece.getValidMoves(game) ?? []) {
            if (move.type === 'DISTRUZIONE' && !move.action) continue;
            out.push({ pieceId, piece, move });
        }
    }
    return out;
}

export default {
    id: 'random/v001',
    name: 'Mosse casuali',

    choosePlacement(game) {
        const options = legalPlacements(game);
        return options.length ? pick(options, makeRng(seedFrom(game, 0x5eed))) : null;
    },

    chooseMove(game) {
        const options = legalMoves(game);
        if (!options.length) return null;
        const { pieceId, move } = pick(options, makeRng(seedFrom(game, 0x5eed)));
        return { pieceId, move };
    },
};

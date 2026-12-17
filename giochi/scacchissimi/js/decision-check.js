/**
 * Validazione delle decisioni di un giocatore automatico (motore dell'arena,
 * AI interna, modello linguistico) contro ciò che il gioco permette ADESSO.
 *
 * La usano l'arena (arena/harness.js) e la partita nel browser (game.js): le
 * regole non sono reimplementate qui. I piazzamenti vengono da
 * AvailablePieces/isValidPlacement, le mosse da _generatePhaseMoves (i pezzi
 * che possono muovere in questa fase: tutti in PLAY, solo la Cicaciara nella
 * mossa extra, solo i Termicidiali non ancora mossi) e da
 * piece.getValidMoves(game) (le mosse legali di quel pezzo). Le verifiche
 * delle mosse girano su una copia isolata (cloneForEngine), così la partita
 * vera non risente di effetti collaterali della generazione.
 *
 * Importa solo constants.js: game.js importa questo file, e non deve nascere
 * un ciclo.
 */

import { BOARD_WIDTH, BOARD_HEIGHT, CICACIARA_MOVE, TERMICIDIALI_MOVE } from './constants.js';

/** Decisione rifiutata: nell'arena perde a tavolino chi l'ha proposta. */
export class IllegalDecision extends Error {}

function isSquare(pos) {
    return pos !== null && typeof pos === 'object'
        && Number.isInteger(pos.x) && Number.isInteger(pos.y)
        && pos.x >= 0 && pos.x < BOARD_WIDTH && pos.y >= 0 && pos.y < BOARD_HEIGHT;
}

function describe(value) {
    try {
        const text = JSON.stringify(value);
        if (text === undefined) return String(value);
        return text.length > 80 ? `${text.slice(0, 77)}...` : text;
    } catch {
        return Object.prototype.toString.call(value);
    }
}

/** Copia di un oggetto del gioco, senza riferimenti condivisi con la sonda. */
function plain(value) {
    return JSON.parse(JSON.stringify(value));
}

/**
 * Il valore proposto coincide con quello del gioco?
 * Si confrontano solo i campi che il gioco definisce (ricorsivamente): i campi
 * in più di chi propone sono ignorati, tanto si esegue l'oggetto del gioco.
 */
function sameValue(fromGame, proposed) {
    if (fromGame === null || typeof fromGame !== 'object') return Object.is(fromGame, proposed);
    if (proposed === null || typeof proposed !== 'object') return false;
    if (Array.isArray(fromGame) !== Array.isArray(proposed)) return false;
    if (Array.isArray(fromGame) && fromGame.length !== proposed.length) return false;
    return Object.keys(fromGame).every((key) => sameValue(fromGame[key], proposed[key]));
}

/**
 * BASE e CATTURA non sono mosse diverse: sono l'etichetta che il gioco
 * (mossa() in pieces.js) dà a uno spostamento semplice secondo che la casella
 * d'arrivo sia vuota o occupata, e l'esecuzione non la legge. Gli altri tipi
 * (SPOSTAMENTO dei Termitici, DISTRUZIONE, ZOMBIFICA, ...) cambiano invece ciò
 * che la mossa fa, e vanno indicati esattamente.
 */
const PLAIN_MOVE_TYPES = new Set(['BASE', 'CATTURA']);

/**
 * Fra le mosse del gioco, quella che la mossa proposta identifica, o null.
 * Casella uguale; ogni campo in più del gioco (consumeChargeFrom, allyId, ...)
 * uguale se chi propone lo indica; poi il tipo: quello esatto se c'è,
 * altrimenti uno spostamento semplice se è stato scritto BASE/CATTURA. Un campo
 * omesso è tollerato come nell'interfaccia, che conosce solo la casella
 * cliccata. Si restituisce sempre l'oggetto del gioco: i campi in più di chi
 * propone non vengono mai eseguiti.
 */
export function findMove(moves, proposed) {
    const onSquare = moves.filter((m) => m.x === proposed.x && m.y === proposed.y
        && Object.keys(m).every((key) => key === 'x' || key === 'y' || key === 'type'
            || proposed[key] === undefined || sameValue(m[key], proposed[key])));
    if (onSquare.length === 0) return null;
    const type = proposed.type;
    const exact = onSquare.find((m) => m.type === type);
    if (exact) return exact;
    if (type === undefined || PLAIN_MOVE_TYPES.has(type)) {
        const plainMove = onSquare.find((m) => PLAIN_MOVE_TYPES.has(m.type));
        if (plainMove) return plainMove;
        if (type === undefined) return onSquare[0];
    }
    return null;
}

/**
 * I tipi che il giocatore di turno può comprare adesso, secondo il gioco:
 * AvailablePieces (costo, maxCount, re per primo) oppure, a sciame aperto,
 * solo le copie dello sciame.
 */
export function placeableTypes(game) {
    return game.swarmPlacementCount > 0 && game.swarmPieceType
        ? [game.swarmPieceType]
        : game.AvailablePieces(game.currentPlayer).filter((p) => p.available).map((p) => p.type);
}

/** Tutti i piazzamenti legali per il giocatore di turno. */
export function legalPlacements(game) {
    const player = game.currentPlayer;
    const out = [];

    // Durante uno sciame è obbligatorio piazzare lo stesso tipo.
    const types = placeableTypes(game);

    const previousSelection = game.selectedPieceType;
    for (const type of types) {
        // isValidPlacement legge selectedPieceType (regola extra dello SGUSCIO).
        game.selectedPieceType = type;
        for (let y = 0; y < BOARD_HEIGHT; y++) {
            for (let x = 0; x < BOARD_WIDTH; x++) {
                const position = { x, y };
                if (game.isValidPlacement(position, player))
                    out.push({ pieceType: type, position });
            }
        }
    }
    game.selectedPieceType = previousSelection;
    return out;
}

/**
 * Valida un piazzamento. Restituisce il piazzamento normalizzato (dati propri,
 * non quelli di chi propone), o lancia IllegalDecision.
 */
export function checkPlacement(game, decision) {
    if (decision === null || typeof decision !== 'object')
        throw new IllegalDecision(`piazzamento malformato: ${describe(decision)}`);
    const { pieceType, position } = decision;
    if (typeof pieceType !== 'string')
        throw new IllegalDecision(`tipo di pezzo malformato: ${describe(pieceType)}`);
    if (!isSquare(position))
        throw new IllegalDecision(`casella malformata o fuori dalla scacchiera: ${describe(position)}`);

    const types = placeableTypes(game);
    if (!types.includes(pieceType)) {
        throw new IllegalDecision(
            `${pieceType} non è acquistabile adesso (acquistabili: ${types.join(', ') || 'nessuno'})`);
    }
    const ok = legalPlacements(game).some((option) => option.pieceType === pieceType
        && option.position.x === position.x && option.position.y === position.y);
    if (!ok)
        throw new IllegalDecision(`${pieceType} non si può piazzare in (${position.x},${position.y})`);

    return { pieceType, position: { x: position.x, y: position.y } };
}

/**
 * Verifica veloce di legalità: la mossa non lascia il proprio re catturabile
 * a fine turno (o prende il re avversario: sempre legale, anche se nella
 * stessa mossa cade il proprio, e allora è patta). È la verifica di game.validMove, tranne quando il turno
 * continua dopo la mossa (altri Termicidiali da muovere, la mossa normale dopo
 * quella extra della Cicaciara): lì validMove esplora tutti i modi di finire
 * il turno (canCompleteTurnSafely, secondi per mossa con un gruppo di
 * Termicidiali), qui la mossa si accetta e le mosse seguenti del turno si
 * verificano a loro volta. Serve a chi decide durante la partita (AI interna,
 * motori e modello nel browser); l'arena usa la verifica completa.
 */
export function isMoveSafe(game, pieceId, move) {
    const probe = game.cloneForEngine();
    const player = probe.currentPlayer;
    const opponent = probe.getOpponent(player);
    let safe = false;
    probe.withoutSideEffects(() => {
        const piece = probe.pieces.find((p) => p.id === pieceId);
        if (!piece || !probe.hasKing(player))
            return;
        piece.executeMove(move, probe, false);
        // Prendere il re avversario si può sempre, anche perdendo il proprio
        // nella stessa mossa (scambio dei re: patta), come in validMove.
        if (!probe.hasKing(opponent)) {
            safe = true;
            return;
        }
        if (!probe.hasKing(player))
            return;
        if (probe.currentPlayer === player) {
            safe = true;
            return;
        }
        safe = !probe.isInCheck(player);
    });
    return safe;
}

/**
 * Valida una mossa. Restituisce { pieceId, move } con la mossa COME LA DEFINISCE
 * IL GIOCO, o lancia IllegalDecision.
 * quick: legalità con isMoveSafe invece delle mosse legali complete del pezzo
 * (per la partita nel browser; l'arena usa la verifica completa).
 */
export function checkMove(game, decision, { quick = false } = {}) {
    if (decision === null || typeof decision !== 'object')
        throw new IllegalDecision(`decisione malformata: ${describe(decision)}`);
    const { pieceId, move } = decision;
    if (move === null || typeof move !== 'object' || !isSquare(move))
        throw new IllegalDecision(`mossa malformata o fuori dalla scacchiera: ${describe(move)}`);

    const player = game.currentPlayer;
    const probe = game.cloneForEngine();
    const owner = probe.pieces.find((p) => p.id === pieceId);
    if (!owner)
        throw new IllegalDecision(`pezzo ${describe(pieceId)} inesistente`);
    if (owner.player !== player)
        throw new IllegalDecision(`${owner.type}#${pieceId} è un pezzo dell'avversario`);

    const phaseMoves = probe._generatePhaseMoves(player);
    const pseudo = phaseMoves.filter((m) => m.pieceId === pieceId).map((m) => m.move);
    if (pseudo.length === 0) {
        const why = probe.phase === CICACIARA_MOVE ? 'nella mossa extra muove solo la Cicaciara'
            : probe.phase === TERMICIDIALI_MOVE ? 'in questa fase muovono solo i Termicidiali non ancora mossi'
            : 'il pezzo non ha mosse';
        throw new IllegalDecision(`${owner.type}#${pieceId} non può muovere adesso: ${why}`);
    }
    const target = `${owner.type}#${pieceId} in (${move.x},${move.y})${typeof move.type === 'string' ? ` [${move.type.slice(0, 24)}]` : ''}`;
    const pseudoMove = findMove(pseudo, move);
    if (!pseudoMove)
        throw new IllegalDecision(`${target}: il pezzo non si muove così`);
    if (quick) {
        if (!isMoveSafe(game, pieceId, pseudoMove))
            throw new IllegalDecision(`${target}: mossa non legale, lascerebbe il proprio re catturabile`);
        return { pieceId, move: plain(pseudoMove) };
    }

    // Mosse legali del pezzo secondo il gioco: le pseudo-legali meno quelle che
    // lasciano il proprio re catturabile. Si cerca di nuovo il pezzo: la
    // generazione delle mosse può ricaricare lo stato della sonda e lasciare
    // riferimenti vecchi.
    const piece = probe.pieces.find((p) => p.id === pieceId);
    const legal = piece.getValidMoves(probe) || [];
    const chosen = findMove(legal, move);
    if (!chosen)
        throw new IllegalDecision(`${target}: mossa non legale, lascerebbe il proprio re catturabile`);
    return { pieceId, move: plain(chosen) };
}

/**
 * Le mosse del giocatore di turno nella fase attuale che passano isMoveSafe,
 * come { pieceId, move }, senza le DISTRUZIONE senza azione (segnaposto che
 * non si eseguono). Per l'ultima risorsa dell'AI e per l'elenco mandato al
 * modello linguistico; limit ferma la raccolta.
 */
export function safePhaseMoves(game, { limit = Infinity } = {}) {
    const player = game.currentPlayer;
    const probe = game.cloneForEngine();
    const out = [];
    for (const { pieceId, move } of probe._generatePhaseMoves(player)) {
        if (out.length >= limit)
            break;
        if (move.type === 'DISTRUZIONE' && !move.action)
            continue;
        if (isMoveSafe(game, pieceId, move))
            out.push({ pieceId, move: plain(move) });
    }
    return out;
}

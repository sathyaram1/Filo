// ============================================================
// Stato di gioco online: forma unica per scrivere e per leggere.
//
// Quello che arriva da Firestore lo ha scritto l'altro giocatore (o chiunque
// abbia aggirato il client): prima di arrivare a loadGameState passa da qui,
// che tiene solo i campi noti con valori ammessi e scarta il resto. La stessa
// funzione prepara lo stato da inviare, così uno stato scritto e riletto dà
// lo stesso risultato e il confronto fra i due è affidabile.
//
// Online lo stato NON contiene la chat (sta in games/{id}/messages), né la
// selezione locale, né le richieste (stanno nel campo `offer` della partita),
// e la storia per l'annullamento è limitata agli ultimi ONLINE_HISTORY_LIMIT
// turni: il documento resta piccolo per tutta la partita.
// ============================================================
import {
    P_INFO, WHITE, BLACK, SETUP, PLAY, CICACIARA_MOVE, TERMICIDIALI_MOVE,
    WHITE_WIN, BLACK_WIN, DRAW, BOARD_WIDTH, BOARD_HEIGHT,
} from './constants.js';
import { FAMILIES, cleanFamilies, isValidChoice } from './families.js';

export const ONLINE_HISTORY_LIMIT = 40;
export const ONLINE_PHASES = [SETUP, PLAY, CICACIARA_MOVE, TERMICIDIALI_MOVE, WHITE_WIN, BLACK_WIN, DRAW];
export const TERMINAL_PHASES = [WHITE_WIN, BLACK_WIN, DRAW];
const MAX_PIECES = BOARD_WIDTH * BOARD_HEIGHT;

const isColor = (c) => c === WHITE || c === BLACK;
const isPieceType = (t) => typeof t === 'string' && Object.prototype.hasOwnProperty.call(P_INFO, t);

function int(value, min, max, fallback) {
    return Number.isInteger(value) && value >= min && value <= max ? value : fallback;
}

function finite(value, min, max, fallback) {
    return typeof value === 'number' && Number.isFinite(value)
        ? Math.min(Math.max(value, min), max)
        : fallback;
}

function normalizePiece(p) {
    if (!p || typeof p !== 'object') return null;
    if (!isPieceType(p.type) || !isColor(p.player)) return null;
    const x = p.position?.x;
    const y = p.position?.y;
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= BOARD_WIDTH || y < 0 || y >= BOARD_HEIGHT) return null;
    if (!Number.isInteger(p.id) || p.id < 0 || p.id > 1e7) return null;
    return {
        id: p.id,
        type: p.type,
        player: p.player,
        position: { x, y },
        timer: finite(p.timer, -1000, 1000, 0),
        chargeCooldown: int(p.chargeCooldown, 0, 1000, 0),
    };
}

// Fazioni: opzioni (almeno una, fra quelle note) e scelta (valida fra le
// opzioni, oppure null se il giocatore non ha ancora scelto).
function normalizeFamilies(s) {
    const options = {};
    const chosen = {};
    for (const color of [WHITE, BLACK]) {
        const opts = cleanFamilies(s.familyOptions?.[color]);
        options[color] = opts && opts.length ? opts : [...FAMILIES];
        const pick = cleanFamilies(s.families?.[color]);
        chosen[color] = pick && isValidChoice(pick, options[color]) ? pick : null;
    }
    return { familyOptions: options, families: chosen };
}

/**
 * Un'istantanea (senza storia). null se il nucleo non è valido: turno o
 * fase sconosciuti, pezzi malformati o con lo stesso id.
 */
export function normalizeOnlineSnapshot(s, meta = {}) {
    if (!s || typeof s !== 'object') return null;
    if (!isColor(s.currentPlayer) || !ONLINE_PHASES.includes(s.phase)) return null;
    if (!Array.isArray(s.pieces) || s.pieces.length > MAX_PIECES) return null;
    const pieces = [];
    const ids = new Set();
    for (const raw of s.pieces) {
        const piece = normalizePiece(raw);
        if (!piece || ids.has(piece.id)) return null;
        ids.add(piece.id);
        pieces.push(piece);
    }
    const points = s.points && typeof s.points === 'object' ? s.points : {};
    const moved = Array.isArray(s.termicidialiMovedThisTurn) ? s.termicidialiMovedThisTurn : [];
    return {
        mode: 'online',
        gameCode: typeof meta.gameCode === 'string' ? meta.gameCode : (typeof s.gameCode === 'string' ? s.gameCode : ''),
        status: 'active',
        matchType: (meta.matchType ?? s.matchType) === 'ranked' ? 'ranked' : 'friend',
        ranked: (meta.ranked ?? s.ranked) === true,
        phase: s.phase,
        currentPlayer: s.currentPlayer,
        points: {
            [WHITE]: finite(points[WHITE], -1000, 1000, 0),
            [BLACK]: finite(points[BLACK], -1000, 1000, 0),
        },
        pieces,
        selectedPieceType: null,
        swarmPlacementCount: int(s.swarmPlacementCount, 0, 50, 0),
        setupTurnCounter: int(s.setupTurnCounter, 0, 1e6, 1),
        swarmPieceType: isPieceType(s.swarmPieceType) ? s.swarmPieceType : null,
        termicidialiMovedThisTurn: moved.filter((id) => Number.isInteger(id) && ids.has(id)).slice(0, MAX_PIECES),
        lastTurnCapture: s.lastTurnCapture === true,
        // Per giocatore; i documenti vecchi avevano un flag unico.
        termiticiEvolved: {
            [WHITE]: s.termiticiEvolved ? s.termiticiEvolved[WHITE] === true : s.hasTermiticiEvolve === true,
            [BLACK]: s.termiticiEvolved ? s.termiticiEvolved[BLACK] === true : s.hasTermiticiEvolve === true,
        },
        ...normalizeFamilies(s),
        selectedPieceId: null,
        checkedPlayer: isColor(s.checkedPlayer) ? s.checkedPlayer : null,
        model: '',
        strategy: '',
    };
}

/** Stato completo online: istantanea più storia (limitata) per l'annullamento. */
export function normalizeOnlineState(s, meta = {}) {
    const core = normalizeOnlineSnapshot(s, meta);
    if (!core) return null;
    const history = Array.isArray(s.turnHistoryStates) ? s.turnHistoryStates.slice(-ONLINE_HISTORY_LIMIT) : [];
    core.turnHistoryStates = history
        .map((snapshot) => normalizeOnlineSnapshot(snapshot, meta))
        .filter(Boolean);
    return core;
}

export function winnerForPhase(phase) {
    if (phase === WHITE_WIN) return WHITE;
    if (phase === BLACK_WIN) return BLACK;
    if (phase === DRAW) return 'draw';
    return null;
}

/** Fase finale corrispondente al risultato scritto nella partita, o null. */
export function phaseForResult(result) {
    const winner = result?.winner;
    if (winner === WHITE) return WHITE_WIN;
    if (winner === BLACK) return BLACK_WIN;
    if (winner === 'draw') return DRAW;
    return null;
}

/** Proposta in corso (patta o annullamento), o null. */
export function normalizeOffer(offer) {
    if (!offer || typeof offer !== 'object') return null;
    if (offer.type !== 'draw' && offer.type !== 'undo') return null;
    if (!isColor(offer.by)) return null;
    return { type: offer.type, by: offer.by };
}

/**
 * Serializzazione con le chiavi in ordine: Firestore restituisce le mappe con
 * le chiavi ordinate, quindi un JSON.stringify diretto vedrebbe differenze
 * anche fra due stati identici.
 */
export function stableStringify(value) {
    return JSON.stringify(value, (key, val) => (val && typeof val === 'object' && !Array.isArray(val))
        ? Object.keys(val).sort().reduce((acc, k) => { acc[k] = val[k]; return acc; }, {})
        : val);
}

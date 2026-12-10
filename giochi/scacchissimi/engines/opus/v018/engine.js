/**
 * opus/v018 — il piazzamento usa il suo tempo.
 *
 * `PP.shortlist` da 4 a 12 e `PP.sdepth` da 3 a 4: il secondo giro di ricerca
 * sul piazzamento guarda dodici caselle invece di quattro, e le guarda un ply
 * più a fondo.
 *
 * Non è una taratura, è un buco misurato. `lab/placeprobe.mjs` cronometra
 * `choosePlacement`: con i valori vecchi un piazzamento costava **9.8ms di
 * media, mediana 6ms**, contro un tetto di 130ms (il 65% di 200). Il
 * piazzamento usava l'8% del suo budget e restituiva il resto. Con
 * shortlist 12 / sdepth 4 la media sale a 50ms e il p90 arriva al tetto: il
 * tempo che c'era viene speso.
 *
 * E che quel tempo comprasse qualcosa era già dimostrato dall'altra parte:
 * spegnere del tutto il termine tattico (`tactic: 0`, solo euristica) fa
 * **0.419** contro v017, cioè -57 ELO. La ricerca di piazzamento vale molto;
 * semplicemente non le era mai stato dato da lavorare.
 *
 * Perché il tentativo di alzare la QUOTA di budget (0.65 -> 0.85) era caduto
 * nella sessione 4 con uno 0.487: non era binding. Alzare un tetto che nessuno
 * tocca non cambia una riga di gioco, e quello 0.487 era rumore puro. La
 * manopola giusta era il lavoro, non il permesso.
 *
 * Le due varianti vicine, sullo stesso blocco di semi dove questa fa 0.544:
 *
 *     shortlist 24, sdepth 3  (tutte le caselle, meno a fondo)   0.500
 *     shortlist  6, sdepth 6  (poche caselle, molto a fondo)     0.519
 *
 * Larghezza da sola non paga, profondità da sola nemmeno: paga la coppia.
 *
 * Contro v017, 200ms, libro 4, quattro blocchi da 40 coppie indipendenti:
 *
 *     0.544 / 0.556 / 0.537 / 0.537  =>  0.543 [0.529, 0.558]  su 160 coppie
 *
 * ~+30 ELO, e con una dispersione fra blocchi (sd 0.009) dieci volte più
 * piccola del solito: quando un effetto è vero e grosso, i blocchi smettono
 * di litigare fra loro.
 *
 * ── storia precedente ───────────────────────────────────────────────────────
 *
 * opus/v017 — la REGINA prima della sesta torre.
 *
 * Una sola riga di differenza, nel piano di acquisto. Era
 *
 *     ALFIERE 1, TORRE 6, REGINA 1, ...
 *
 * cioè: la REGINA figurava nel piano ma non si comprava quasi mai, perché sei
 * torri (30 punti) più un alfiere (3) esaurivano da sole quello che il libro
 * ci lasciava. Ora è
 *
 *     ALFIERE 1, TORRE 5, REGINA 1, TORRE 6, ...
 *
 * La sesta torre resta nel piano, ma dopo la regina: quando i punti bastano si
 * compra la REGINA (9), altrimenti la torre come prima. Nelle armate bianche
 * su dodici semi la regina passa da «quasi mai» a sette volte su dodici.
 *
 * Perché la sesta torre è il pezzo giusto da cui prendere i punti: la misura
 * degli avanzi (sessione 4) diceva già che «una settima torre vale due
 * alfieri», cioè che al margine le torri rendono poco. La REGINA costa quasi
 * il doppio di una torre ma vede otto direzioni invece di quattro, ed è il
 * pezzo che il piazzamento sa sfruttare meglio: `aim` premia le linee sgombre
 * verso la zona del re avversario, e la regina è l'unico pezzo che può
 * puntarla sia in colonna sia in diagonale.
 *
 * La controprova che è un massimo e non una direzione: la stessa idea spinta
 * un passo più in là — REGINA dopo la QUARTA torre, quindi comprata ancora
 * più spesso — fa 0.450 sullo stesso blocco di semi dove questa fa 0.569.
 * Cinque torri più la regina è la punta, non l'inizio di una salita.
 *
 * Misure a 200ms, libro a 4 plies, blocchi da 40 coppie di semi indipendenti,
 * su DUE basi diverse (la modifica è stata sviluppata su v015 e riprovata da
 * zero su v016, che nel frattempo era arrivata dall'altra sessione):
 *
 *     contro v015   0.569 0.481 0.544 0.506 0.525 0.525  =>  0.525 [0.501, 0.549]  240 coppie
 *     contro v016   0.500 0.537 0.563 0.537 0.494        =>  0.526 [0.501, 0.551]  200 coppie
 *
 * ~+18 ELO, replicato. Due stime indipendenti che cadono a tre millesimi
 * l'una dall'altra sono la ragione per cui questa è passata dove `guard: 6`
 * (0.524, e in discesa blocco dopo blocco) non era passata.
 *
 * ── storia precedente ───────────────────────────────────────────────────────
 *
 * opus/v016 — igiene della ricerca, e lo scudo che non vale materiale.
 *
 * Quattro cose piccole, tutte sulla stessa idea: non buttare via lavoro già
 * fatto, e non inseguire materiale che non esiste.
 *
 *  1. L'ULTIMA ITERAZIONE INTERROTTA non si butta più. L'approfondimento
 *     iterativo comincia l'iterazione successiva e la abbandona quando scade
 *     il tempo — circa un quinto del tempo di pensiero. La radice però cerca
 *     le mosse nell'ordine dell'iterazione precedente e SCARTA il valore
 *     della mossa interrotta (il break sta prima del push), quindi quello che
 *     resta sono mosse cercate per intero a profondità maggiore: si tiene.
 *  2. LA QUIESCENZA USA LA TABELLA DI TRASPOSIZIONE. Le posizioni di
 *     quiescenza si ripetono moltissimo (le stesse catture in ordini diversi
 *     portano alla stessa posizione) e la tabella c'era già: qui si sonda con
 *     profondità 0 e ci si scrive il risultato.
 *  3. LA MOSSA DI RISPOSTA (countermove). Se una mossa tranquilla ha appena
 *     fatto un taglio contro una certa mossa avversaria, quella coppia si
 *     ripete in tutto l'albero: è l'unica euristica di ordinamento che
 *     mancava (killer e storia c'erano).
 *  4. LO SCUDO NON È MATERIALE. Gli Sguscio seminati da Oniscoglio e
 *     Oniscontro (v014) spariscono da soli al turno dopo e ricompaiono a
 *     quello dopo ancora. Contarli come materiale faceva oscillare la
 *     valutazione di mezza torre a ogni ply e faceva inseguire alla
 *     quiescenza catture che l'avversario annulla gratis. Ora valgono zero e
 *     la quiescenza non li guarda: restano ostacoli sul board, che è quello
 *     che sono.
 *
 * Al banco (`lab/bench.js` con profondità fissa 9, dieci posizioni): il tempo
 * per arrivare alla stessa profondità scende da 368ms a 322ms (-12%) e il
 * caso peggiore da 1266ms a 808ms.
 *
 * Contro v015, 200ms, libro a 4 plies, quattro blocchi di semi indipendenti:
 *
 *     0.512 / 0.530 / 0.517 / 0.527  =>  0.521 [0.502, 0.541]  su 400 coppie
 *
 * ~+15 ELO. È un effetto piccolo e ci sono volute quattrocento coppie per
 * separarlo da zero: la lezione della sessione è che sotto i +25 ELO un
 * blocco da sessanta coppie non decide niente, e che quattro blocchi tutti
 * dalla stessa parte valgono più di un blocco fortunato.
 *
 * ── storia precedente ───────────────────────────────────────────────────────
 * opus/v014 — il simulatore vede quello che il gioco fa DAVVERO a fine turno.
 *
 * Due regole intere mancavano al simulatore, e succedono a ogni mossa:
 *
 *  1. EVOLUZIONE. Ogni pezzo arrivato sulla propria ultima riga si trasforma:
 *     PEDONE -> REGINA (da 1 punto a 9), CERVOCERONTE -> CERVOROLLANTE,
 *     ONISCOGLIO -> ONISCONTRO. Il Cervoceronte ci arriva anche in una mossa
 *     sola, perché scivola in avanti fino all'ostacolo.
 *  2. ABILITÀ DI INIZIO TURNO. Oniscoglio e Oniscontro di chi ha appena mosso
 *     seminano uno SGUSCIO su ogni casella libera davanti (Oniscoglio) o
 *     adiacente (Oniscontro, fino a otto). Quegli Sguscio hanno timer 1 e si
 *     tolgono da soli all'inizio del turno del proprietario: esistono
 *     esattamente durante il turno avversario. È uno scudo che si rigenera —
 *     le torri avversarie si fermano lì invece di arrivare al re.
 *
 * Il libro di aperture dell'arena mette in campo pezzi a caso, quindi in una
 * partita su due c'è almeno un pezzo che promuove o che semina, e la ricerca
 * lavorava su una scacchiera che non esisteva.
 *
 * Non era emerso prima perché `lab/difftest.js` confronta il simulatore col
 * gioco dentro `withoutSideEffects`, dove il gioco NON fa nessuna delle due
 * cose. Lo strumento che lo vede è `lab/livetest.mjs`, che gioca mosse vere:
 * su 25 partite a piazzamento casuale, v013 divergeva dal gioco in 22 partite
 * (quasi tutte al primo ply), v014 in 13 e su 2,4 volte più posizioni.
 *
 * Una sottigliezza che costa partite se la si sbaglia: la LEGALITÀ, per il
 * gioco, si giudica dentro `withoutSideEffects` (`game.validMove`), cioè
 * senza scudi e senza evoluzioni. Il flag `suppress` spegne le due regole solo
 * nel filtro di legalità, che così resta identico a quello dell'arbitro
 * (`lab/legaltest.js`: 0 divergenze su 1465 mosse, come v012 e v013).
 *
 * Misure a 200ms, libro a 4 plies:
 *
 *     contro v012, 40 coppie (semi 61000)   0.544 [0.501, 0.586]
 *     contro v012, 60 coppie (semi 62000)   0.571 [0.517, 0.624]
 *     contro v013, 60 coppie (semi 63000)   0.558 [0.506, 0.611]
 *     contro v013, 60 coppie (semi 64000)   0.542 [0.482, 0.601]
 *     cumulato contro v013, 120 coppie      0.550                  ~+35 ELO
 *
 * Il resto è v013.
 *
 * ── storia precedente ───────────────────────────────────────────────────────
 * opus/v005 — l'esercito cambia: REGINA + sei TORRI al posto dei
 * Cervorollanti.
 *
 * Fino a v004 il piano di acquisto era guidato dal costo di piazzamento, e
 * comprava due CERVOROLLANTE (10 l'uno) prima della REGINA. Ma il
 * Cervorollante non si ferma dove vuole: scivola al massimo e si ferma solo
 * davanti a un ostacolo. Con i valori di gioco introdotti in v004, per punto
 * speso la TORRE rende 12 e la REGINA 12.2, contro gli 8.5 del Cervorollante.
 * Rifacendo la prova con la nuova valutazione, l'esercito di torri vince:
 *
 *     REGINA + 6 TORRE               0.681 [0.583, 0.780]  contro v004
 *     REGINA + 3 TORRE + alfieri...  0.625 [0.520, 0.730]
 *     1 CERVOROLLANTE + REGINA + ... 0.525
 *     3 CERVOROLLANTE                0.400
 *
 * Il Cervorollante resta forte contro il muro di Sguscio della baseline (li
 * attraversa tutti in una mossa), ma contro un avversario con pezzi veri la
 * rigidità si paga. Resta nel piano dopo alfieri e cavalli, per quando la
 * REGINA non è disponibile.
 *
 * Il resto è v004: simulatore proprio verificato contro il gioco, tabella di
 * trasposizione, PVS, valutazione con valore di gioco separato dal costo.
 *
 * Nessun import: gira identico in Node e nel browser.
 */

// ── Costanti del gioco (duplicate: il contratto vieta gli import) ────────────
const WHITE = 'white';
const BLACK = 'black';
const PLAY = 'play';
const CICACIARA_MOVE = 'mossa_extra_cicaciara';
const TERMICIDIALI_MOVE = 'termicidiali_move';
const GAME_WHITE_WIN = 'WHITE_WIN';
const GAME_BLACK_WIN = 'BLACK_WIN';
const KING_TYPES = { SGUSCIOPENDRA: 1, RE: 1, CROWN: 1 };

// Solo per il punteggio delle caselle di piazzamento (il simulatore usa le
// proprie tabelle di direzione).
const DIRS8 = [
    { x: 0, y: -1 }, { x: 1, y: -1 }, { x: 1, y: 0 }, { x: 1, y: 1 },
    { x: 0, y: 1 }, { x: -1, y: 1 }, { x: -1, y: 0 }, { x: -1, y: -1 },
];
const DIRS_ORTH = [DIRS8[0], DIRS8[2], DIRS8[4], DIRS8[6]];
const DIRS_DIAG = [DIRS8[1], DIRS8[3], DIRS8[5], DIRS8[7]];
const KNIGHT = [
    { x: 1, y: -2 }, { x: 2, y: -1 }, { x: 2, y: 1 }, { x: 1, y: 2 },
    { x: -1, y: 2 }, { x: -2, y: 1 }, { x: -2, y: -1 }, { x: -1, y: -2 },
];

// ── Piazzamento ─────────────────────────────────────────────────────────────
// L'ordine di acquisto non cambia l'esercito, cambia QUANDO ogni pezzo sceglie
// la sua casella. Il gioco fa piazzare chi ha più punti residui, quindi
// tenersi i pezzi cari per ultimi significa sceglierne la casella sapendo
// dove sta tutto il resto — proprio e avversario. La REGINA è il pezzo la cui
// casella conta di più, ed era quello piazzato per primo e più al buio.
const BUY_PLAN = [
    { type: 'ALFIERE', max: 1 },
    { type: 'TORRE', max: 5 },
    { type: 'REGINA', max: 1 },
    { type: 'TORRE', max: 6 },
    { type: 'ALFIERE', max: 3 },
    { type: 'CAVALLO', max: 3 },
    { type: 'CERVOROLLANTE', max: 2 },
    { type: 'NECROMANTIDE', max: 1 },
    { type: 'CERVOCERONTE', max: 2 },
    { type: 'ONISCOGLIO', max: 4 },
    { type: 'PEDONE', max: 6 },
    { type: 'SGUSCIO', max: 30 },
];
const KING_PREFERENCE = ['RE', 'SGUSCIOPENDRA', 'CROWN'];



// ── Ponte fra il gioco e il simulatore ──────────────────────────────────────

function inBoard(p) {
    return p && p.x >= 0 && p.x < BOARD_W && p.y >= 0 && p.y < BOARD_H;
}
function costOf(game, type) {
    const info = game.pieceTypes && game.pieceTypes[type];
    return info ? info.cost : 0;
}
function isKingType(type) {
    return KING_TYPES[type] === 1;
}
function forwardY(player) {
    return player === WHITE ? -1 : 1;
}
function homeRows(player) {
    return player === WHITE ? [7, 8, 9] : [0, 1, 2];
}
function frontRow(player) {
    return player === WHITE ? 7 : 2;
}
function findKing(game, player) {
    for (const p of game.pieces) if (p.player === player && isKingType(p.type)) return p;
    return null;
}

function costTable(game) {
    const costs = new Int32Array(TYPE_NAMES.length);
    for (let i = 0; i < TYPE_NAMES.length; i++) costs[i] = costOf(game, TYPE_NAMES[i]);
    return costs;
}

/** Costruisce il simulatore dallo stato del gioco. null se incontra un tipo
 *  sconosciuto (i pezzi robot, che in modalità 'AI' non sono acquistabili). */
// Un solo simulatore riusato fra una mossa e l'altra: allocare ~900 KB di
// array tipizzati a ogni chiamata metteva pressione inutile sul garbage
// collector, che nel profilo si vedeva.
let cachedSim = null;

function buildSim(game) {
    const pieces = game.pieces;
    const needed = pieces.length + 96;
    let sim;
    if (cachedSim && cachedSim.cap >= needed) {
        sim = cachedSim;
        sim.cost = costTable(game);
        sim.reset();
    } else {
        sim = new Sim(needed + 64, costTable(game));
        cachedSim = sim;
    }
    for (const p of pieces) {
        const t = TYPE_INDEX[p.type];
        if (t === undefined) return null;
        const x = p.position.x, y = p.position.y;
        const cell = (x >= 0 && x < BOARD_W && y >= 0 && y < BOARD_H) ? y * BOARD_W + x : -1;
        if (cell < 0) return null;                 // pezzo fuori dal board
        sim.add(t, p.player === WHITE ? 0 : 1, cell, p.id, p.timer === 1 && p.type === 'SGUSCIO');
    }
    sim.phase = game.phase === CICACIARA_MOVE ? PH_CICACIARA
        : game.phase === TERMICIDIALI_MOVE ? PH_TERMICIDIALI
        : game.phase === GAME_WHITE_WIN ? PH_WHITE_WIN
        : game.phase === GAME_BLACK_WIN ? PH_BLACK_WIN : PH_PLAY;
    sim.turn = game.currentPlayer === WHITE ? 0 : 1;
    sim.lastCapture = game.lastTurnCapture ? 1 : 0;
    // Il gioco tiene gli ID; qui si lavora con gli indici, perché l'evoluzione
    // dei Termitici può produrre Termicidiali con ID duplicati.
    const moved = game.termicidialiMovedThisTurn || [];
    const seen = [];
    for (const id of moved)
        for (let i = 0; i < sim.n; i++)
            if (sim.gid[i] === id && seen.indexOf(i) === -1) { seen.push(i); break; }
    sim.movedTerm = seen;
    return sim;
}

/** Traduce una mossa del simulatore nel formato che l'arena applica. */
function toGameMove(sim, m) {
    const idx = m & 1023;
    const cell = (m >> 10) & 127;
    const kind = (m >> 17) & 7;
    return {
        pieceId: sim.gid[idx],
        move: { x: cell % BOARD_W, y: (cell / BOARD_W) | 0, type: KIND_NAMES[kind] },
    };
}

// ── Legalità ────────────────────────────────────────────────────────────────
/**
 * Il gioco scarta le mosse che lasciano il re catturabile; l'arena non lo
 * verifica, ma giocarle sarebbe barare. Si controlla solo la mossa scelta.
 * Se dopo la mossa il turno resta al giocatore (Termicidiali, mossa extra
 * della Cicaciara) `validMove` chiama `canCompleteTurnSafely`, che esplora
 * fino a 4000 nodi serializzando lo stato: più caro dell'intero budget.
 */
function isLegal(game, decision) {
    let piece = null;
    for (const p of game.pieces) if (p.id === decision.pieceId) { piece = p; break; }
    if (!piece) return false;
    if (piece.type === 'TERMICIDIALI' || game.phase === CICACIARA_MOVE) return true;
    try {
        return game.validMove([decision.move], piece).length > 0;
    } catch (e) {
        return true;
    }
}

/** Rete di sicurezza: se il simulatore non è costruibile, una mossa avida
 *  sull'API del gioco. Non deve succedere in modalità 'AI'. */
function greedyFallback(game) {
    const me = game.currentPlayer;
    let best = null;
    let bestScore = -Infinity;
    for (const piece of game.pieces) {
        if (piece.player !== me) continue;
        if (game.phase === TERMICIDIALI_MOVE && piece.type !== 'TERMICIDIALI') continue;
        let moves;
        try { moves = piece.getValidMoves(game, true) || []; } catch (e) { continue; }
        for (const m of moves) {
            if (!inBoard(m)) continue;
            if (m.type === 'DISTRUZIONE') continue;
            if (m.x === piece.position.x && m.y === piece.position.y) continue;
            const target = game.getPieceAt(m);
            const s = target && target.player !== me ? costOf(game, target.type) : 0;
            if (s > bestScore) { bestScore = s; best = { pieceId: piece.id, move: m }; }
        }
    }
    return best;
}

const BOARD_W = 8;
const BOARD_H = 10;
const NCELL = BOARD_W * BOARD_H;

// ── Tipi ────────────────────────────────────────────────────────────────────
const TYPE_NAMES = [
    'SGUSCIO', 'CERVOCERONTE', 'CERVOROLLANTE', 'ONISCOGLIO', 'ONISCONTRO',
    'FORBICISSIMA', 'NECROMANTIDE', 'ZOMPINO', 'CICACIARA', 'TERMITICI',
    'TERMICIDIALI', 'REGINA_TERRORMITE', 'SGUSCIOPENDRA', 'PEDONE', 'TORRE',
    'CAVALLO', 'ALFIERE', 'REGINA', 'RE',
];
const TYPE_INDEX = {};
for (let i = 0; i < TYPE_NAMES.length; i++) TYPE_INDEX[TYPE_NAMES[i]] = i;

/**
 * Valore di GIOCO dei pezzi, in decimi di punto, distinto dal costo di
 * piazzamento. Servono entrambi: il costo è il criterio con cui l'arena
 * aggiudica al limite di mosse, ma non dice quanto vale un pezzo in partita.
 * La REGINA (9) si ferma dove vuole, il CERVOROLLANTE (10) no — scivola al
 * massimo — quindi in partita vale meno di quanto costa. Un TERMITICO costa 9
 * perché lo sciame ne piazza sei, ma da solo muove di una casella.
 */
const PLAY_VALUE = new Int32Array([
    4,    // SGUSCIO — non si muove: vale il blocco, non un pezzo
    70,   // CERVOCERONTE — arriva in fondo in una mossa e diventa CERVOROLLANTE
    85,   // CERVOROLLANTE
    14,   // ONISCOGLIO — semina scudi ogni turno, e in fondo diventa ONISCONTRO
    50,   // ONISCONTRO
    40,   // FORBICISSIMA
    60,   // NECROMANTIDE
    10,   // ZOMPINO
    12,   // CICACIARA — non può catturare
    12,   // TERMITICI
    35,   // TERMICIDIALI
    70,   // REGINA_TERRORMITE
    30,   // SGUSCIOPENDRA
    16,   // PEDONE — in fondo diventa REGINA
    60,   // TORRE
    35,   // CAVALLO
    35,   // ALFIERE
    110,  // REGINA
    10,   // RE
]);
// Peso del valore di gioco contro quello di aggiudicazione (su 100).
const PLAY_WEIGHT = 70;

const T_SGUSCIO = 0, T_CERVOCERONTE = 1, T_CERVOROLLANTE = 2, T_ONISCOGLIO = 3,
      T_ONISCONTRO = 4, T_FORBICISSIMA = 5, T_NECROMANTIDE = 6, T_ZOMPINO = 7,
      T_CICACIARA = 8, T_TERMITICI = 9, T_TERMICIDIALI = 10,
      T_REGINA_TERRORMITE = 11, T_SGUSCIOPENDRA = 12, T_PEDONE = 13,
      T_TORRE = 14, T_CAVALLO = 15, T_ALFIERE = 16, T_REGINA = 17, T_RE = 18;

// ── Fasi ────────────────────────────────────────────────────────────────────
const PH_PLAY = 0, PH_CICACIARA = 1, PH_TERMICIDIALI = 2,
             PH_WHITE_WIN = 3, PH_BLACK_WIN = 4;

// ── Tipi di mossa ───────────────────────────────────────────────────────────
const K_BASE = 0, K_CATTURA = 1, K_SPOSTAMENTO = 2, K_ZOMBIFICA = 3;
const KIND_NAMES = ['BASE', 'CATTURA', 'SPOSTAMENTO', 'ZOMBIFICA'];

// ── Direzioni ───────────────────────────────────────────────────────────────
// Stesso ordine di Object.values(DIRECTIONS) in constants.js: conta, perché
// alcune generazioni del gioco dipendono dall'ordine delle mosse prodotte.
const DX = [0, 1, 1, 1, 0, -1, -1, -1];
const DY = [-1, -1, 0, 1, 1, 1, 0, -1];
const DIAG = [1, 3, 5, 7];
const ORTH = [0, 2, 4, 6];
const KDX = [1, 2, 2, 1, -1, -2, -2, -1];
const KDY = [-2, -1, 1, 2, 2, 1, -1, -2];

const MOVE_STRIDE = 512;
const MAX_PLY_BUF = 44;
const MAX_MOVES = MOVE_STRIDE;

function encode(idx, cell, kind) {
    return idx | (cell << 10) | (kind << 17);
}
const moveIdx = (m) => m & 1023;
const moveCell = (m) => (m >> 10) & 127;
const moveKind = (m) => (m >> 17) & 7;

// ── Registro di undo ────────────────────────────────────────────────────────
const OP_CELL = 0;   // (cella, occupante precedente)
const OP_POS = 1;    // (indice, cella precedente)
const OP_ALIVE = 2;  // (indice) — era vivo
const OP_TYPE = 3;   // (indice, tipo precedente) — evoluzione

class Sim {
    constructor(capacity, costByType) {
        this.cap = capacity;
        this.type = new Int32Array(capacity);
        this.owner = new Int8Array(capacity);
        this.cell = new Int32Array(capacity);
        this.alive = new Uint8Array(capacity);
        this.gid = new Int32Array(capacity);
        // Sguscio nato da un'abilità: vive solo il turno avversario.
        this.temp = new Uint8Array(capacity);
        this.n = 0;

        this.board = new Int32Array(NCELL).fill(-1);
        this.cost = costByType;               // Int32Array indicizzato per tipo

        this.phase = PH_PLAY;
        this.turn = 0;                        // 0 bianco, 1 nero
        this.lastCapture = 0;
        this.movedTerm = [];

        this.jop = new Int32Array(1 << 13);
        this.ja = new Int32Array(1 << 13);
        this.jb = new Int32Array(1 << 13);
        this.jn = 0;
        this.marks = [];
        this.markTerm = [];

        this.buf = new Int32Array(MOVE_STRIDE * MAX_PLY_BUF);

        this.material = [0, 0];
        this.play = [0, 0];
        this.movers = [0, 0];
        this.kings = [0, 0];
        this.kingIdx = [-1, -1];
        this.cicaciare = [0, 0];
        this.termicidiali = [0, 0];
        this.forbici = [0, 0];
        this.advance = [0, 0];
        this.evolvables = 0;
        this.spawners = [0, 0];
        this.tempAlive = 0;
        // 1 = effetti collaterali spenti, come withoutSideEffects del gioco.
        this.suppress = 0;
        this.h1 = 0;
        this.h2 = 0;
    }

    /** XOR della chiave di (tipo, colore, casella): è la sua stessa inversa. */
    xorPiece(i, cell) {
        if (cell < 0) return;
        const k = (this.type[i] * 2 + this.owner[i]) * NCELL + cell;
        this.h1 ^= ZOB_LO[k];
        this.h2 ^= ZOB_HI[k];
    }

    /** Riporta il simulatore a vuoto senza riallocare gli array. */
    reset() {
        this.n = 0;
        this.board.fill(-1);
        this.phase = PH_PLAY;
        this.turn = 0;
        this.lastCapture = 0;
        this.movedTerm = [];
        this.jn = 0;
        this.marks.length = 0;
        this.markTerm.length = 0;
        this.material[0] = this.material[1] = 0;
        this.play[0] = this.play[1] = 0;
        this.movers[0] = this.movers[1] = 0;
        this.kings[0] = this.kings[1] = 0;
        this.kingIdx[0] = this.kingIdx[1] = -1;
        this.cicaciare[0] = this.cicaciare[1] = 0;
        this.termicidiali[0] = this.termicidiali[1] = 0;
        this.forbici[0] = this.forbici[1] = 0;
        this.advance[0] = this.advance[1] = 0;
        this.evolvables = 0;
        this.spawners[0] = this.spawners[1] = 0;
        this.tempAlive = 0;
        this.h1 = 0;
        this.h2 = 0;
    }

    // ── costruzione ─────────────────────────────────────────────────────────
    add(type, owner, cell, gid, temp) {
        const i = this.n++;
        this.temp[i] = temp ? 1 : 0;
        this.type[i] = type;
        this.owner[i] = owner;
        this.cell[i] = cell;
        this.alive[i] = 1;
        this.gid[i] = gid;
        if (cell >= 0 && this.board[cell] < 0) this.board[cell] = i;
        this.xorPiece(i, cell);
        this.credit(i, 1);
        return i;
    }

    credit(i, sign) {
        // Vedi in testa al file: lo scudo non è materiale.
        if (this.temp[i]) { this.tempAlive += sign; return; }
        const o = this.owner[i];
        const t = this.type[i];
        this.material[o] += sign * this.cost[t];
        this.play[o] += sign * PLAY_VALUE[t];
        if (t !== T_SGUSCIO) this.movers[o] += sign;
        if (t === T_PEDONE || t === T_CERVOCERONTE || t === T_ONISCOGLIO) this.evolvables += sign;
        if (t === T_ONISCOGLIO || t === T_ONISCONTRO) this.spawners[o] += sign;
        if (t === T_SGUSCIOPENDRA || t === T_RE) {
            this.kings[o] += sign;
            this.kingIdx[o] = sign > 0 ? i : -1;
        }
        else if (t === T_CICACIARA) this.cicaciare[o] += sign;
        else if (t === T_TERMICIDIALI) this.termicidiali[o] += sign;
        else if (t === T_FORBICISSIMA) this.forbici[o] += sign;
        if (this.cost[t] > 1) {
            const c = this.cell[i];
            if (c >= 0) this.advance[o] += sign * (o === 0 ? 9 - ((c / BOARD_W) | 0) : ((c / BOARD_W) | 0));
        }
    }

    // ── registro ────────────────────────────────────────────────────────────
    setCell(cell, occupant) {
        this.jop[this.jn] = OP_CELL;
        this.ja[this.jn] = cell;
        this.jb[this.jn] = this.board[cell];
        this.jn++;
        this.board[cell] = occupant;
    }

    setPos(i, cell) {
        this.jop[this.jn] = OP_POS;
        this.ja[this.jn] = i;
        this.jb[this.jn] = this.cell[i];
        this.jn++;
        if (this.cost[this.type[i]] > 1) {
            const o = this.owner[i];
            const oldY = (this.cell[i] / BOARD_W) | 0;
            const newY = (cell / BOARD_W) | 0;
            this.advance[o] += o === 0 ? (oldY - newY) : (newY - oldY);
        }
        this.xorPiece(i, this.cell[i]);
        this.xorPiece(i, cell);
        this.cell[i] = cell;
    }

    /**
     * Evoluzione: il pezzo resta lo stesso (stessa casella, stesso indice)
     * ma cambia tipo. Va registrata nel giornale come tutto il resto,
     * altrimenti l'undo riporta indietro la posizione e lascia il tipo
     * nuovo — e la chiave di Zobrist non torna al suo valore.
     */
    setType(i, t) {
        this.jop[this.jn] = OP_TYPE;
        this.ja[this.jn] = i;
        this.jb[this.jn] = this.type[i];
        this.jn++;
        this.xorPiece(i, this.cell[i]);
        this.credit(i, -1);
        this.type[i] = t;
        this.credit(i, 1);
        this.xorPiece(i, this.cell[i]);
    }

    /**
     * Il fine turno del gioco fa evolvere OGNI pezzo arrivato sulla propria
     * ultima riga, per entrambi i colori. Il contatore evolvables tiene la
     * scansione a costo zero quando sul board non c'è niente che promuove.
     */
    evolveAll() {
        if (this.evolvables === 0) return;
        for (let i = 0; i < this.n; i++) {
            if (!this.alive[i]) continue;
            const t = this.type[i];
            if (t !== T_PEDONE && t !== T_CERVOCERONTE && t !== T_ONISCOGLIO) continue;
            const c = this.cell[i];
            if (c < 0) continue;
            const y = (c / BOARD_W) | 0;
            if (y !== (this.owner[i] === 0 ? 0 : BOARD_H - 1)) continue;
            this.setType(i, t === T_PEDONE ? T_REGINA
                : t === T_CERVOCERONTE ? T_CERVOROLLANTE : T_ONISCONTRO);
        }
    }

    /**
     * Abilità di inizio turno, nell'ordine del gioco: prima spariscono gli
     * Sguscio temporanei di chi sta per muovere, poi seminano i pezzi di chi
     * ha appena mosso.
     */
    startTurnAbilities(cur, next) {
        const n0 = this.n;
        if (this.tempAlive > 0) {
            for (let i = 0; i < n0; i++)
                if (this.temp[i] && this.alive[i] && this.owner[i] === next) this.kill(i);
        }
        if (this.spawners[cur] === 0) return;
        for (let i = 0; i < n0; i++) {
            if (!this.alive[i] || this.owner[i] !== cur) continue;
            const t = this.type[i];
            if (t !== T_ONISCOGLIO && t !== T_ONISCONTRO) continue;
            const c = this.cell[i];
            if (c < 0) continue;
            const x0 = c % BOARD_W, y0 = (c / BOARD_W) | 0;
            if (t === T_ONISCOGLIO) {
                const y = y0 + (cur === 0 ? -1 : 1);
                if (y < 0 || y >= BOARD_H) continue;
                const d = y * BOARD_W + x0;
                if (this.board[d] < 0) this.spawn(T_SGUSCIO, cur, d, 1);
            } else {
                for (let k = 0; k < 8; k++) {
                    const x = x0 + DX[k], y = y0 + DY[k];
                    if (x < 0 || x >= BOARD_W || y < 0 || y >= BOARD_H) continue;
                    const d = y * BOARD_W + x;
                    if (this.board[d] < 0) this.spawn(T_SGUSCIO, cur, d, 1);
                }
            }
        }
    }

    kill(i) {
        this.jop[this.jn] = OP_ALIVE;
        this.ja[this.jn] = i;
        this.jb[this.jn] = 0;
        this.jn++;
        this.alive[i] = 0;
        this.credit(i, -1);
        this.xorPiece(i, this.cell[i]);
        const c = this.cell[i];
        if (c >= 0 && this.board[c] === i) this.setCell(c, -1);
    }

    pushMark() {
        // `movedTerm` non si muta mai sul posto: si sostituisce con un array
        // nuovo, così l'undo basta che ripristini il riferimento (svuotarlo a
        // fine turno coordinato sarebbe altrimenti irreversibile).
        this.marks.push(this.jn, this.phase, this.turn, this.lastCapture, this.n);
        this.markTerm.push(this.movedTerm);
    }

    unmake() {
        const marks = this.marks;
        const n0 = marks.pop();
        const lastCapture = marks.pop();
        const turn = marks.pop();
        const phase = marks.pop();
        const jn0 = marks.pop();

        // I pezzi creati durante la mossa spariscono: le loro celle sono già
        // registrate nel giornale, qui basta scartarli dal conteggio.
        while (this.n > n0) {
            this.n--;
            if (this.alive[this.n]) {
                this.credit(this.n, -1);
                this.xorPiece(this.n, this.cell[this.n]);
            }
            this.alive[this.n] = 0;
        }
        for (let k = this.jn - 1; k >= jn0; k--) {
            const op = this.jop[k];
            if (op === OP_CELL) this.board[this.ja[k]] = this.jb[k];
            else if (op === OP_POS) {
                const i = this.ja[k];
                const back = this.jb[k];
                if (i < this.n) {
                    if (this.cost[this.type[i]] > 1) {
                        const o = this.owner[i];
                        const oldY = (this.cell[i] / BOARD_W) | 0;
                        const newY = (back / BOARD_W) | 0;
                        this.advance[o] += o === 0 ? (oldY - newY) : (newY - oldY);
                    }
                    this.xorPiece(i, this.cell[i]);
                    this.xorPiece(i, back);
                }
                this.cell[i] = back;
            }
            else if (op === OP_TYPE) {
                const i = this.ja[k];
                if (i < this.n && this.alive[i]) {
                    this.xorPiece(i, this.cell[i]);
                    this.credit(i, -1);
                    this.type[i] = this.jb[k];
                    this.credit(i, 1);
                    this.xorPiece(i, this.cell[i]);
                } else if (i < this.n) this.type[i] = this.jb[k];
            }
            else if (op === OP_ALIVE) {
                const i = this.ja[k];
                if (i < this.n && !this.alive[i]) {
                    this.alive[i] = 1;
                    this.credit(i, 1);
                    this.xorPiece(i, this.cell[i]);
                }
            }
        }
        this.jn = jn0;
        this.movedTerm = this.markTerm.pop();
        this.phase = phase;
        this.turn = turn;
        this.lastCapture = lastCapture;
    }

    // ── regole di base ──────────────────────────────────────────────────────
    canOccupy(mine, target) {
        return target < 0 || this.owner[target] !== mine || this.type[target] === T_SGUSCIO;
    }

    /** `basicMove` di game.js: il pezzo si sposta e POI si applica la cattura. */
    basicMove(i, dest) {
        const from = this.cell[i];
        const victim = this.board[dest];
        if (from >= 0 && this.board[from] === i) this.setCell(from, -1);
        this.setPos(i, dest);
        this.setCell(dest, i);
        if (victim >= 0 && victim !== i) this.capture(victim);
    }

    /**
     * `capture` di game.js: rimuove il pezzo e poi lascia reagire tutte le
     * Forbicissime — la reazione cattura a sua volta, quindi ricorre.
     */
    capture(victim) {
        if (!this.alive[victim]) return;
        const vcell = this.cell[victim];
        const vowner = this.owner[victim];
        this.kill(victim);
        this.lastCapture = 1;
        // La reazione a catena esiste solo se c'è una Forbicissima in campo;
        // senza il contatore questa scansione costerebbe a ogni cattura.
        if (this.forbici[0] + this.forbici[1] === 0) return;

        const vx = vcell % BOARD_W;
        const vy = (vcell / BOARD_W) | 0;
        const n = this.n;
        for (let f = 0; f < n; f++) {
            if (!this.alive[f] || this.type[f] !== T_FORBICISSIMA) continue;
            if (this.owner[f] !== vowner) continue;
            const fc = this.cell[f];
            const fx = fc % BOARD_W;
            const fy = (fc / BOARD_W) | 0;
            if (Math.abs(vx - fx) > 1 || Math.abs(vy - fy) > 1) continue;
            for (let d = 0; d < 8; d++) {
                const x = fx + DX[d];
                const y = fy + DY[d];
                if (x < 0 || x >= BOARD_W || y < 0 || y >= BOARD_H) continue;
                const t = this.board[y * BOARD_W + x];
                if (t >= 0 && this.alive[t] && this.owner[t] !== this.owner[f]) this.capture(t);
            }
        }
    }

    /**
     * `endTurn` con effetti soppressi. L'ordine è quello del gioco: prima il
     * controllo del re di CHI HA MOSSO, poi il cambio di giocatore, poi
     * l'eventuale fase CICACIARA_MOVE — che **sovrascrive** la fase di
     * vittoria. È un bug del gioco, e va replicato.
     */
    endTurn() {
        if (this.suppress) {
            // Fine turno come lo vede game.validMove: niente evoluzioni,
            // niente scudi. Serve solo al filtro di legalità.
            const c0 = this.turn;
            if (this.kings[c0] === 0) this.phase = c0 === 0 ? PH_BLACK_WIN : PH_WHITE_WIN;
            this.turn = c0 ^ 1;
            if (this.lastCapture && this.cicaciare[this.turn] > 0) this.phase = PH_CICACIARA;
            this.lastCapture = 0;
            return;
        }
        this.evolveAll();
        const cur = this.turn;
        if (this.kings[cur] === 0) this.phase = cur === 0 ? PH_BLACK_WIN : PH_WHITE_WIN;
        const next = cur ^ 1;
        this.turn = next;
        if (this.lastCapture && this.cicaciare[next] > 0) this.phase = PH_CICACIARA;
        this.lastCapture = 0;
        this.startTurnAbilities(cur, next);
    }

    // ── esecuzione delle mosse ──────────────────────────────────────────────
    doMove(m) {
        this.pushMark();
        const i = moveIdx(m);
        const dest = moveCell(m);
        const kind = moveKind(m);
        switch (this.type[i]) {
            case T_CERVOCERONTE:
                // `executeMove` distingue solo per colonna: x diversa = mossa
                // laterale normale, x uguale = scansione frontale ricalcolata.
                if (dest % BOARD_W !== this.cell[i] % BOARD_W) {
                    this.basicMove(i, dest);
                    this.endTurn();
                } else this.doCervoceronte(i);
                break;
            case T_CERVOROLLANTE: this.doCervorollante(i, dest); break;
            case T_NECROMANTIDE:
                if (kind === K_ZOMBIFICA) this.doZombify(i);
                else this.basicMove(i, dest);
                this.endTurn();
                break;
            case T_CICACIARA: this.doCicaciara(i, dest); break;
            case T_TERMITICI:
                if (kind === K_SPOSTAMENTO) this.basicMove(i, dest);
                else this.doTermiticiAdvance(i);
                this.endTurn();
                break;
            case T_TERMICIDIALI: this.doTermicidiali(i, dest); break;
            case T_REGINA_TERRORMITE: this.doReginaTerrormite(i, dest); break;
            default: this.basicMove(i, dest); this.endTurn();
        }
    }

    /**
     * Scansione frontale del Cervoceronte: restituisce (atterraggio, vittima).
     * Serve sia alla generazione sia all'esecuzione, perché `executeMove` del
     * gioco ricalcola la mossa da sé ignorando le coordinate ricevute.
     */
    cervoceronteFront(i) {
        const me = this.owner[i];
        const fy = me === 0 ? -1 : 1;
        const lastRow = me === 0 ? 0 : BOARD_H - 1;
        const c0 = this.cell[i];
        const x = c0 % BOARD_W;
        let y = (c0 / BOARD_W) | 0;
        for (;;) {
            y += fy;
            if (y < 0 || y >= BOARD_H) return { landing: -1, victim: -1 };
            const c = y * BOARD_W + x;
            const t = this.board[c];
            if (t < 0) {
                if (y === lastRow) return { landing: c, victim: -1 };
                continue;
            }
            if (this.owner[t] === me && this.type[t] !== T_SGUSCIO)
                return { landing: (y - fy) * BOARD_W + x, victim: -1 };
            // Catturabile: si torna indietro di 2, o di 1 se non c'è spazio.
            const by = y - 2 * fy;
            if (by >= 0 && by < BOARD_H) {
                const bc = by * BOARD_W + x;
                const bt = this.board[bc];
                if (bt < 0 || this.owner[bt] !== me || this.type[bt] === T_SGUSCIO)
                    return { landing: bc, victim: c };
            }
            return { landing: (y - fy) * BOARD_W + x, victim: c };
        }
    }

    doCervoceronte(i) {
        const from = this.cell[i];
        const r = this.cervoceronteFront(i);
        if (r.landing >= 0 && r.landing !== from) this.basicMove(i, r.landing);
        if (r.victim >= 0) {
            const v = this.board[r.victim];
            if (v >= 0) this.capture(v);
        }
        this.endTurn();
    }

    doCervorollante(i, dest) {
        const from = this.cell[i];
        const x0 = from % BOARD_W, y0 = (from / BOARD_W) | 0;
        const x1 = dest % BOARD_W, y1 = (dest / BOARD_W) | 0;
        const sx = Math.sign(x1 - x0), sy = Math.sign(y1 - y0);
        let x = x0 + sx, y = y0 + sy;
        while (x !== x1 || y !== y1) {
            const t = this.board[y * BOARD_W + x];
            if (t >= 0) this.capture(t);
            x += sx; y += sy;
        }
        this.basicMove(i, dest);
        this.endTurn();
    }

    doZombify(i) {
        const me = this.owner[i];
        const fy = me === 0 ? -1 : 1;
        const c0 = this.cell[i];
        const x0 = c0 % BOARD_W, y0 = (c0 / BOARD_W) | 0;
        for (let k = -1; k <= 1; k++) {
            const x = x0 + k;
            const y = y0 + fy;
            if (x < 0 || x >= BOARD_W || y < 0 || y >= BOARD_H) continue;
            const c = y * BOARD_W + x;
            const t = this.board[c];
            if (t < 0 || this.owner[t] === me) continue;
            // Il gioco crea lo Zompino PRIMA di catturare: getPieceAt trova
            // ancora la vittima, che viene rimossa subito dopo.
            this.capture(t);
            this.spawn(T_ZOMPINO, me, c);
        }
    }

    doCicaciara(i, dest) {
        const from = this.cell[i];
        const wasExtra = this.phase === PH_CICACIARA;
        if (wasExtra) this.lastCapture = 0;
        this.basicMove(i, dest);
        this.spawn(T_SGUSCIO, this.owner[i], from);
        if (wasExtra) this.phase = PH_PLAY;   // resta il turno dello stesso giocatore
        else this.endTurn();
    }

    doTermiticiAdvance(i) {
        const me = this.owner[i];
        const fy = me === 0 ? -1 : 1;
        // Il gioco ordina i termitici per y (crescente per il bianco) e fa
        // avanzare ciascuno di una casella, se può.
        const order = [];
        for (let k = 0; k < this.n; k++)
            if (this.alive[k] && this.type[k] === T_TERMITICI && this.owner[k] === me) order.push(k);
        order.sort((a, b) => me === 0
            ? (this.cell[a] - this.cell[b])
            : (this.cell[b] - this.cell[a]));
        for (const k of order) {
            if (!this.alive[k]) continue;
            const c = this.cell[k];
            const x = c % BOARD_W;
            const y = ((c / BOARD_W) | 0) + fy;
            if (y < 0 || y >= BOARD_H) continue;
            const nc = y * BOARD_W + x;
            const t = this.board[nc];
            if (t < 0 || this.type[t] === T_SGUSCIO || this.owner[t] !== me) this.basicMove(k, nc);
        }
    }

    doTermicidiali(i, dest) {
        this.basicMove(i, dest);
        this.movedTerm = this.movedTerm.concat(i);
        this.phase = PH_TERMICIDIALI;
        const me = this.owner[i];
        if (this.movedTerm.length === this.termicidiali[me]) {
            this.phase = PH_PLAY;
            this.movedTerm = [];
            this.endTurn();
        }
    }

    doReginaTerrormite(i, dest) {
        const from = this.cell[i];
        const me = this.owner[i];
        const t = this.board[dest];
        const enemy = t >= 0 && this.owner[t] !== me;
        this.basicMove(i, dest);
        if (enemy) this.spawn(T_TERMITICI, me, from);
        this.endTurn();
    }

    spawn(type, owner, cell, temp) {
        if (this.n >= this.cap) return -1;
        const i = this.n++;
        this.temp[i] = temp ? 1 : 0;
        this.type[i] = type;
        this.owner[i] = owner;
        this.cell[i] = cell;
        this.alive[i] = 1;
        this.gid[i] = -1;
        if (cell >= 0 && this.board[cell] < 0) this.setCell(cell, i);
        this.xorPiece(i, cell);
        this.credit(i, 1);
        return i;
    }

    // ── generazione delle mosse ─────────────────────────────────────────────
    /** Scrive le mosse pseudo-legali del giocatore di turno in buf[off..). */
    generate(off) {
        const player = this.turn;
        let k = off;
        const buf = this.buf;

        if (this.phase === PH_TERMICIDIALI) {
            for (let i = 0; i < this.n; i++) {
                if (!this.alive[i] || this.owner[i] !== player) continue;
                if (this.type[i] !== T_TERMICIDIALI) continue;
                if (this.movedTerm.indexOf(i) !== -1) continue;
                k = this.genPiece(i, buf, k);
            }
            return k;
        }

        if (this.phase === PH_CICACIARA) {
            for (let i = 0; i < this.n; i++) {
                if (!this.alive[i] || this.owner[i] !== player) continue;
                if (this.type[i] !== T_CICACIARA) continue;
                k = this.genPiece(i, buf, k);
            }
            if (k > off) return k;
            this.phase = PH_PLAY;   // il gioco vero tornerebbe a PLAY da solo
        }

        const cap = off + MOVE_STRIDE - 64;
        for (let i = 0; i < this.n; i++) {
            if (!this.alive[i] || this.owner[i] !== player) continue;
            if (k >= cap) break;
            k = this.genPiece(i, buf, k);
        }
        return k;
    }

    push(buf, k, i, cell, kind) {
        buf[k] = encode(i, cell, kind);
        return k + 1;
    }

    kindAt(cell) {
        return this.board[cell] < 0 ? K_BASE : K_CATTURA;
    }

    genPiece(i, buf, k) {
        const t = this.type[i];
        const me = this.owner[i];
        const c0 = this.cell[i];
        const x0 = c0 % BOARD_W;
        const y0 = (c0 / BOARD_W) | 0;

        switch (t) {
            case T_SGUSCIO:
                return k;

            case T_CERVOCERONTE: {
                for (const d of [2, 6]) {                       // E, W
                    const x = x0 + DX[d], y = y0 + DY[d];
                    if (x < 0 || x >= BOARD_W) continue;
                    const c = y * BOARD_W + x;
                    if (this.canOccupy(me, this.board[c])) k = this.push(buf, k, i, c, this.kindAt(c));
                }
                // Anche l'atterraggio sulla PROPRIA casella è una mossa del
                // gioco: passa il turno senza muovere (alleato davanti) o
                // cattura restando fermo (nemico adiacente e rimbalzo chiuso).
                const r = this.cervoceronteFront(i);
                if (r.landing >= 0)
                    k = this.push(buf, k, i, r.landing, r.victim >= 0 ? K_CATTURA : this.kindAt(r.landing));
                return k;
            }

            case T_CERVOROLLANTE: {
                for (let d = 0; d < 8; d++) {
                    let x = x0, y = y0;
                    for (;;) {
                        const px = x, py = y;
                        x += DX[d]; y += DY[d];
                        if (x < 0 || x >= BOARD_W || y < 0 || y >= BOARD_H) {
                            if (px !== x0 || py !== y0) k = this.push(buf, k, i, py * BOARD_W + px, K_BASE);
                            break;
                        }
                        const c = y * BOARD_W + x;
                        const o = this.board[c];
                        if (o < 0) continue;
                        const ot = this.type[o];
                        if (ot === T_SGUSCIO ||
                            (this.owner[o] !== me &&
                             (ot === T_ZOMPINO || ot === T_TERMICIDIALI || ot === T_TERMITICI)))
                            continue;                          // attraversa: non è destinazione
                        if (this.owner[o] !== me) { k = this.push(buf, k, i, c, K_CATTURA); break; }
                        if (px !== x0 || py !== y0) k = this.push(buf, k, i, py * BOARD_W + px, K_BASE);
                        break;
                    }
                }
                return k;
            }

            case T_ONISCOGLIO: {
                const y = y0 + (me === 0 ? -1 : 1);
                if (y < 0 || y >= BOARD_H) return k;
                const c = y * BOARD_W + x0;
                if (this.canOccupy(me, this.board[c])) k = this.push(buf, k, i, c, this.kindAt(c));
                return k;
            }

            case T_ONISCONTRO:
            case T_TERMICIDIALI: {
                for (let d = 0; d < 8; d++) {
                    const x = x0 + DX[d], y = y0 + DY[d];
                    if (x < 0 || x >= BOARD_W || y < 0 || y >= BOARD_H) continue;
                    const c = y * BOARD_W + x;
                    if (this.canOccupy(me, this.board[c])) k = this.push(buf, k, i, c, this.kindAt(c));
                }
                return k;
            }

            case T_FORBICISSIMA: {
                for (const d of DIAG) {
                    for (let s = 1; s <= 2; s++) {
                        const x = x0 + DX[d] * s, y = y0 + DY[d] * s;
                        if (x < 0 || x >= BOARD_W || y < 0 || y >= BOARD_H) continue;
                        const c = y * BOARD_W + x;
                        if (this.canOccupy(me, this.board[c])) k = this.push(buf, k, i, c, this.kindAt(c));
                    }
                }
                return k;
            }

            case T_NECROMANTIDE: {
                for (let d = 0; d < 8; d++) {
                    const x = x0 + KDX[d], y = y0 + KDY[d];
                    if (x < 0 || x >= BOARD_W || y < 0 || y >= BOARD_H) continue;
                    const c = y * BOARD_W + x;
                    if (this.canOccupy(me, this.board[c])) k = this.push(buf, k, i, c, this.kindAt(c));
                }
                const fy = me === 0 ? -1 : 1;
                const y = y0 + fy;
                if (y >= 0 && y < BOARD_H) {
                    // Ordine del gioco: fronte, fronte-sinistra, fronte-destra.
                    // Tutte le ZOMBIFICA producono lo stesso effetto, se ne
                    // tiene una sola, ma la casella deve coincidere con quella
                    // che il gioco riporta per prima.
                    for (const dx of [0, -1, 1]) {
                        const x = x0 + dx;
                        if (x < 0 || x >= BOARD_W) continue;
                        const c = y * BOARD_W + x;
                        const o = this.board[c];
                        if (o >= 0 && this.owner[o] !== me) {
                            k = this.push(buf, k, i, c, K_ZOMBIFICA);
                            break;
                        }
                    }
                }
                return k;
            }

            case T_ZOMPINO: {
                for (const d of DIAG) {
                    const x = x0 + DX[d], y = y0 + DY[d];
                    if (x < 0 || x >= BOARD_W || y < 0 || y >= BOARD_H) continue;
                    const c = y * BOARD_W + x;
                    if (this.canOccupy(me, this.board[c])) k = this.push(buf, k, i, c, this.kindAt(c));
                }
                return k;
            }

            case T_CICACIARA: {
                for (let d = 0; d < 8; d++) {
                    const x = x0 + DX[d] * 2, y = y0 + DY[d] * 2;
                    if (x < 0 || x >= BOARD_W || y < 0 || y >= BOARD_H) continue;
                    const c = y * BOARD_W + x;
                    const o = this.board[c];
                    if (o < 0 || (this.type[o] === T_SGUSCIO && this.owner[o] === me))
                        k = this.push(buf, k, i, c, K_SPOSTAMENTO);
                }
                for (let d = 0; d < 8; d++) {
                    const x = x0 + KDX[d], y = y0 + KDY[d];
                    if (x < 0 || x >= BOARD_W || y < 0 || y >= BOARD_H) continue;
                    const c = y * BOARD_W + x;
                    const o = this.board[c];
                    if (o < 0 || (this.type[o] === T_SGUSCIO && this.owner[o] === me))
                        k = this.push(buf, k, i, c, K_SPOSTAMENTO);
                }
                return k;
            }

            case T_TERMITICI: {
                const fy = me === 0 ? -1 : 1;
                for (let d = 0; d < 8; d++) {
                    // Il gioco esclude la direzione IN AVANTI da queste mosse
                    // (l'avanzata è generata a parte e muove tutto lo sciame);
                    // quelle laterali e all'indietro restano.
                    if (DY[d] === fy) continue;
                    const x = x0 + DX[d], y = y0 + DY[d];
                    if (x < 0 || x >= BOARD_W || y < 0 || y >= BOARD_H) continue;
                    const c = y * BOARD_W + x;
                    const o = this.board[c];
                    if (o < 0 || this.type[o] === T_SGUSCIO) k = this.push(buf, k, i, c, K_SPOSTAMENTO);
                }
                const y = y0 + fy;
                if (y >= 0 && y < BOARD_H) {                    // il gioco non controlla il board
                    const c = y * BOARD_W + x0;
                    const o = this.board[c];
                    if (o < 0 || this.type[o] === T_SGUSCIO || this.owner[o] !== me)
                        k = this.push(buf, k, i, c, this.kindAt(c));
                }
                return k;
            }

            case T_REGINA_TERRORMITE: {
                for (let d = 0; d < 8; d++) {
                    const x = x0 + DX[d] * 2, y = y0 + DY[d] * 2;
                    if (x < 0 || x >= BOARD_W || y < 0 || y >= BOARD_H) continue;
                    const c = y * BOARD_W + x;
                    if (this.canOccupy(me, this.board[c])) k = this.push(buf, k, i, c, this.kindAt(c));
                }
                for (let d = 0; d < 8; d++) {
                    const x = x0 + KDX[d], y = y0 + KDY[d];
                    if (x < 0 || x >= BOARD_W || y < 0 || y >= BOARD_H) continue;
                    const c = y * BOARD_W + x;
                    if (this.canOccupy(me, this.board[c])) k = this.push(buf, k, i, c, this.kindAt(c));
                }
                return k;
            }

            case T_SGUSCIOPENDRA:
            case T_RE: {
                // Differenza sottile fra i due re: il RE può entrare su uno
                // Sguscio ALLEATO adiacente, la SGUSCIOPENDRA no — ma può
                // saltare su qualsiasi Sguscio alleato del board. Generare
                // entrambe le cose per la Sgusciopendra duplicherebbe le
                // caselle adiacenti, che il gioco elenca una volta sola.
                const king = t === T_RE;
                for (let d = 0; d < 8; d++) {
                    const x = x0 + DX[d], y = y0 + DY[d];
                    if (x < 0 || x >= BOARD_W || y < 0 || y >= BOARD_H) continue;
                    const c = y * BOARD_W + x;
                    const o = this.board[c];
                    if (o < 0 || this.owner[o] !== me || (king && this.type[o] === T_SGUSCIO))
                        k = this.push(buf, k, i, c, this.kindAt(c));
                }
                if (!king) {
                    for (let j = 0; j < this.n; j++) {
                        if (!this.alive[j] || this.type[j] !== T_SGUSCIO || this.owner[j] !== me) continue;
                        k = this.push(buf, k, i, this.cell[j], this.kindAt(this.cell[j]));
                    }
                }
                return k;
            }

            case T_PEDONE: {
                const fy = me === 0 ? -1 : 1;
                let first = false;
                const y1 = y0 + fy;
                if (y1 >= 0 && y1 < BOARD_H) {
                    const c = y1 * BOARD_W + x0;
                    const o = this.board[c];
                    if (o < 0 || (this.owner[o] === me && this.type[o] === T_SGUSCIO)) {
                        k = this.push(buf, k, i, c, K_SPOSTAMENTO);
                        first = true;
                    }
                }
                for (const dx of [1, -1]) {
                    const x = x0 + dx;
                    if (x < 0 || x >= BOARD_W || y1 < 0 || y1 >= BOARD_H) continue;
                    const c = y1 * BOARD_W + x;
                    const o = this.board[c];
                    if (o >= 0 && this.canOccupy(me, o)) k = this.push(buf, k, i, c, K_CATTURA);
                }
                if (first) {
                    const y2 = y0 + 2 * fy;
                    const onStart = (me === 1 && y0 < 3) || (me === 0 && y0 >= 7);
                    // Il gioco non controlla né board né occupazione: la mossa
                    // fuori board va scartata qui, altrimenti l'indice esplode.
                    if (onStart && y2 >= 0 && y2 < BOARD_H)
                        k = this.push(buf, k, i, y2 * BOARD_W + x0, K_SPOSTAMENTO);
                }
                return k;
            }

            case T_TORRE: return this.genSlide(i, buf, k, ORTH);
            case T_ALFIERE: return this.genSlide(i, buf, k, DIAG);
            case T_REGINA: return this.genSlide(i, buf, k, [0, 1, 2, 3, 4, 5, 6, 7]);

            case T_CAVALLO: {
                for (let d = 0; d < 8; d++) {
                    const x = x0 + KDX[d], y = y0 + KDY[d];
                    if (x < 0 || x >= BOARD_W || y < 0 || y >= BOARD_H) continue;
                    const c = y * BOARD_W + x;
                    if (this.canOccupy(me, this.board[c])) k = this.push(buf, k, i, c, this.kindAt(c));
                }
                return k;
            }

            default:
                return k;
        }
    }

    genSlide(i, buf, k, dirs) {
        const me = this.owner[i];
        const c0 = this.cell[i];
        const x0 = c0 % BOARD_W;
        const y0 = (c0 / BOARD_W) | 0;
        for (const d of dirs) {
            let x = x0, y = y0;
            for (;;) {
                x += DX[d]; y += DY[d];
                if (x < 0 || x >= BOARD_W || y < 0 || y >= BOARD_H) break;
                const c = y * BOARD_W + x;
                const o = this.board[c];
                if (o < 0) { k = this.push(buf, k, i, c, K_BASE); continue; }
                if (this.canOccupy(me, o)) k = this.push(buf, k, i, c, K_CATTURA);
                break;
            }
        }
        return k;
    }
}


// ── Chiavi di Zobrist e tabella di trasposizione ────────────────────────────
// La chiave dipende da (tipo, colore, casella) e non dall'identità del pezzo:
// due posizioni raggiunte per strade diverse collidono come devono. Le voci
// restano valide fra una mossa e l'altra, quindi la tabella non si azzera mai.
const ZOB_SLOTS = TYPE_NAMES.length * 2 * NCELL;
const ZOB_LO = new Int32Array(ZOB_SLOTS);
const ZOB_HI = new Int32Array(ZOB_SLOTS);
const ZOB_TURN = [0, 0];
const ZOB_PHASE = [0, 0, 0, 0, 0];
const ZOB_ME = [0, 0];
const ZOB_CAPTURE = [0, 0];
const ZOB_TERM = new Int32Array(8);
(function seedZobrist() {
    let a = 0x9e3779b9;
    const next = () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return (t ^ (t >>> 14)) | 0;
    };
    for (let i = 0; i < ZOB_SLOTS; i++) { ZOB_LO[i] = next(); ZOB_HI[i] = next(); }
    ZOB_TURN[1] = next();
    for (let i = 1; i < 5; i++) ZOB_PHASE[i] = next();
    ZOB_ME[1] = next();
    ZOB_CAPTURE[1] = next();
    for (let i = 1; i < 8; i++) ZOB_TERM[i] = next();
})();

const TT_BITS = 19;
const TT_SIZE = 1 << TT_BITS;
const TT_MASK = TT_SIZE - 1;
const ttCheck = new Int32Array(TT_SIZE);
const ttValue = new Int32Array(TT_SIZE);
const ttMove = new Int32Array(TT_SIZE);
const ttMeta = new Int32Array(TT_SIZE);   // (profondità+1)<<2 | bandiera
const TT_EXACT = 0, TT_LOWER = 1, TT_UPPER = 2;

// ── Valutazione ─────────────────────────────────────────────────────────────
const WIN = 1e7;
const INF = 1e9;

/**
 * Punteggio dal punto di vista di `me`, in centesimi di punto di materiale.
 * Il materiale usa il costo di piazzamento perché è lo stesso criterio con cui
 * l'arena aggiudica la partita al limite di mosse.
 */
function evaluate(sim, me) {
    const opp = me ^ 1;
    const mk = sim.kingIdx[me];
    const ok = sim.kingIdx[opp];
    // Materiale: media pesata fra valore di gioco e costo di piazzamento.
    let score = (sim.play[me] - sim.play[opp]) * PLAY_WEIGHT / 10
              + (sim.material[me] - sim.material[opp]) * (100 - PLAY_WEIGHT)
              + (sim.advance[me] - sim.advance[opp]) * 2;
    if (ok < 0) return WIN + score;
    if (mk < 0) return -WIN + score;

    const okc = sim.cell[ok], mkc = sim.cell[mk];
    const board = sim.board;

    // Pressione sul re: invece di scorrere tutti i pezzi si guardano le 25
    // caselle attorno a ciascun re. Su un board affollato costa molto meno.
    score += kingZone(sim, mkc, me, -1) + kingZone(sim, okc, opp, 1);

    // Il re senza caselle libere è a un passo dallo stallo, che qui si perde.
    let air = 0;
    const mkx = mkc % BOARD_W, mky = (mkc / BOARD_W) | 0;
    const okx = okc % BOARD_W, oky = (okc / BOARD_W) | 0;
    for (let d = 0; d < 8; d++) {
        let x = mkx + DX[d], y = mky + DY[d];
        if (x >= 0 && x < BOARD_W && y >= 0 && y < BOARD_H && board[y * BOARD_W + x] < 0) air++;
        x = okx + DX[d]; y = oky + DY[d];
        if (x >= 0 && x < BOARD_W && y >= 0 && y < BOARD_H && board[y * BOARD_W + x] < 0) air--;
    }
    return score + air * 6;
}

/**
 * Pezzi nemici del re che sta in `cell`, pesati per vicinanza.
 * `sign` è +1 se stringere quel re fa punteggio per noi.
 */
function kingZone(sim, cell, kingOwner, sign) {
    const board = sim.board;
    const kx = cell % BOARD_W, ky = (cell / BOARD_W) | 0;
    let total = 0;
    for (let dy = -2; dy <= 2; dy++) {
        const y = ky + dy;
        if (y < 0 || y >= BOARD_H) continue;
        const row = y * BOARD_W;
        const ady = dy < 0 ? -dy : dy;
        for (let dx = -2; dx <= 2; dx++) {
            const x = kx + dx;
            if (x < 0 || x >= BOARD_W) continue;
            const p = board[row + x];
            if (p < 0 || sim.owner[p] === kingOwner) continue;
            const adx = dx < 0 ? -dx : dx;
            total += 3 - (adx > ady ? adx : ady);
        }
    }
    return sign * total * 8;
}

/**
 * Replica di `game.validMove` per una sola mossa, ma sul simulatore.
 *
 * La regola del gioco: una mossa è illegale se lascia il proprio re
 * catturabile, e `isInCheck` è letteralmente «esiste una mossa pseudo-legale
 * avversaria che finisce sulla casella del re». Qui costa un make/unmake e una
 * generazione; sull'API del gioco costa una serializzazione dello stato più
 * una ricarica PER MOSSA — decine di millisecondi su un budget di 200, cioè
 * un quarto del tempo di pensiero speso a verificare invece che a pensare.
 *
 * Quando dopo la mossa il turno NON passa (Termicidiali, mossa extra della
 * Cicaciara) il gioco chiama `canCompleteTurnSafely`, che esplora fino a 4000
 * nodi: lì si rinuncia al controllo, esattamente come faceva v006.
 */
/**
 * Tipi per cui «il re è catturabile» equivale a «esiste una mossa avversaria
 * che FINISCE sulla casella del re».
 *
 * Non vale per tutti. Il CERVOROLLANTE, muovendosi, cattura qualunque pezzo
 * incontri lungo il percorso — alleato compreso — e la sua destinazione è
 * un'altra casella: un controllo basato sulla destinazione non lo vede. Il
 * test `lab/legaltest.js` trova esattamente queste divergenze, e sono l'unico
 * caso in cui il filtro veloce direbbe «legale» dove il gioco dice «illegale».
 *
 * Con l'esercito attuale (RE + REGINA + 6 TORRE) nessuno dei due schieramenti
 * ha pezzi fuori da questa lista, quindi la strada veloce si prende sempre;
 * se un giorno l'esercito cambia, si ricade da sola sulla verifica lenta
 * dell'API del gioco invece di giocare una mossa illegale.
 */
const SIMPLE_LEGALITY = new Uint8Array(TYPE_NAMES.length);
for (const t of ['SGUSCIO', 'ONISCOGLIO', 'ONISCONTRO', 'ZOMPINO', 'SGUSCIOPENDRA',
                 'PEDONE', 'TORRE', 'CAVALLO', 'ALFIERE', 'REGINA', 'RE'])
    SIMPLE_LEGALITY[TYPE_INDEX[t]] = 1;

/** Vero se OGNI pezzo vivo sul board ha legalità decidibile dalla destinazione. */
function legalityIsSimple(sim) {
    for (let i = 0; i < sim.n; i++)
        if (sim.alive[i] && !SIMPLE_LEGALITY[sim.type[i]]) return false;
    return true;
}

function simLegal(sim, m, off) {
    const mover = sim.turn;
    // Vedi in testa al file: l'arbitro giudica la legalità senza scudi.
    sim.suppress = 1;
    sim.doMove(m);
    let ok = true;
    if (sim.kingIdx[mover] < 0) ok = false;
    else if (sim.kingIdx[mover ^ 1] >= 0 && sim.turn === (mover ^ 1)) {
        const kc = sim.cell[sim.kingIdx[mover]];
        const to = sim.generate(off);
        for (let k = off; k < to; k++)
            if (((sim.buf[k] >> 10) & 127) === kc) { ok = false; break; }
    }
    sim.unmake();
    sim.suppress = 0;
    return ok;
}

// ── Attacchi per raggio (senza generare le mosse) ───────────────────────────
/**
 * «La casella C è attaccata dal colore B?» risposta senza generare mosse.
 *
 * Serve al concetto di SCACCO, che il motore finora non aveva: la ricerca è
 * pseudo-legale e si accorge del re solo quando viene catturato. Sapere che il
 * proprio re è sotto attacco permette di ESTENDERE la ricerca lì (le partite
 * si decidono per cattura del re, 37 su 48) e di NON potare le risposte allo
 * scacco.
 *
 * Vale solo per i tipi la cui minaccia è decidibile per raggi. Se sul board
 * c'è qualunque altra cosa il concetto si spegne da solo, come già fa il
 * filtro di legalità veloce.
 */
const RAY_ATTACKS = new Uint8Array(TYPE_NAMES.length);
for (const t of ['SGUSCIO', 'PEDONE', 'TORRE', 'CAVALLO', 'ALFIERE', 'REGINA', 'RE'])
    RAY_ATTACKS[TYPE_INDEX[t]] = 1;

function attacksAreSimple(sim) {
    for (let i = 0; i < sim.n; i++)
        if (sim.alive[i] && !RAY_ATTACKS[sim.type[i]]) return false;
    return true;
}

function isAttacked(sim, cell, by) {
    const board = sim.board, type = sim.type, owner = sim.owner;
    const x0 = cell % BOARD_W, y0 = (cell / BOARD_W) | 0;
    for (let d = 0; d < 8; d++) {
        const dx = DX[d], dy = DY[d];
        const diag = (d & 1) === 1;
        let x = x0 + dx, y = y0 + dy, first = true;
        for (;;) {
            if (x < 0 || x >= BOARD_W || y < 0 || y >= BOARD_H) break;
            const p = board[y * BOARD_W + x];
            if (p >= 0) {
                if (owner[p] === by) {
                    const t = type[p];
                    if (t === T_REGINA) return true;
                    if (diag ? t === T_ALFIERE : t === T_TORRE) return true;
                    if (first) {
                        if (t === T_RE) return true;
                        // Il PEDONE cattura in diagonale, in avanti soltanto.
                        if (diag && t === T_PEDONE && y0 === y + (by === 0 ? -1 : 1)) return true;
                    }
                }
                break;
            }
            x += dx; y += dy; first = false;
        }
    }
    for (let d = 0; d < 8; d++) {
        const x = x0 + KDX[d], y = y0 + KDY[d];
        if (x < 0 || x >= BOARD_W || y < 0 || y >= BOARD_H) continue;
        const p = board[y * BOARD_W + x];
        if (p >= 0 && owner[p] === by && type[p] === T_CAVALLO) return true;
    }
    return false;
}

// ── Ricerca ─────────────────────────────────────────────────────────────────
const MAX_PLY = 40;
// Interruttori delle potature selettive: costanti, così il compilatore le
// ripiega e le ablazioni costano una riga invece di un ramo a runtime.
const F_CHECK_EXT = true;    // estensione quando il proprio re è attaccato
const F_FUTILITY = true;     // potatura di futilità sulle mosse tranquille
const F_LMP = true;          // potatura per conteggio di mosse
const F_DELTA = false;        // potatura delta in quiescenza
const F_ASPIRATION = true;   // finestre di aspirazione alla radice
// Margini in unità di valutazione (una TORRE vale ~570, una REGINA ~1040).
const FUT_MARGIN = [0, 250, 520, 900];
const LMP_COUNT = [0, 7, 12, 20];
const DELTA_MARGIN = 220;
let sharedHistory = null;
let sharedCounter = null;
let sharedScratch = null;

class Searcher {
    constructor(sim, me, deadline) {
        this.sim = sim;
        this.me = me;
        this.deadline = deadline;
        this.nodes = 0;
        this.aborted = false;
        // Lo scacco si sa riconoscere solo se ogni pezzo vivo ha minaccia
        // decidibile per raggi; altrimenti estensioni e potature che ne
        // dipendono restano spente.
        this.canCheck = F_CHECK_EXT && attacksAreSimple(sim);
        this.extLimit = 0;
        this.killers = new Int32Array(MAX_PLY * 2).fill(-1);
        this.rootMoves = null;
        if (!sharedHistory || sharedHistory.length < sim.cap * NCELL)
            sharedHistory = new Int32Array(sim.cap * NCELL);
        else sharedHistory.fill(0);
        this.history = sharedHistory;
        if (!sharedCounter || sharedCounter.length < sim.cap * NCELL)
            sharedCounter = new Int32Array(sim.cap * NCELL).fill(-1);
        else sharedCounter.fill(-1);
        this.counter = sharedCounter;
        if (!sharedScratch || sharedScratch.length < sim.buf.length)
            sharedScratch = new Int32Array(sim.buf.length);
        this.scratch = sharedScratch;
    }

    timeUp() {
        if (this.aborted) return true;
        if ((this.nodes & 255) === 0 && Date.now() >= this.deadline) {
            this.aborted = true;
            return true;
        }
        return false;
    }

    /** Chiave del nodo: posizione + turno + fase + chi sta massimizzando. */
    nodeKey() {
        const sim = this.sim;
        const t = sim.movedTerm.length;
        return sim.h1 ^ ZOB_TURN[sim.turn] ^ ZOB_PHASE[sim.phase] ^ ZOB_ME[this.me]
             ^ ZOB_CAPTURE[sim.lastCapture] ^ ZOB_TERM[t > 7 ? 7 : t];
    }

    terminal(depth) {
        const ph = this.sim.phase;
        if (ph === PH_WHITE_WIN) return this.me === 0 ? WIN + depth : -WIN - depth;
        if (ph === PH_BLACK_WIN) return this.me === 1 ? WIN + depth : -WIN - depth;
        return null;
    }

    /**
     * Assegna un punteggio a buf[from..to) senza ordinare: la mossa migliore
     * si estrae poi a domanda con `pick`. Con i tagli che arrivano dopo una o
     * due mosse, ordinare tutta la lista sarebbe lavoro buttato.
     */
    score(from, to, ply, ttBest, cm) {
        const sim = this.sim;
        const buf = sim.buf;
        const scratch = this.scratch;
        const k0 = this.killers[ply * 2];
        const k1 = this.killers[ply * 2 + 1];
        const counter = cm === undefined ? -1 : cm;
        const mover = sim.turn;
        for (let k = from; k < to; k++) {
            const m = buf[k];
            const cell = (m >> 10) & 127;
            const idx = m & 1023;
            const victim = sim.board[cell];
            let s = 0;
            if (victim >= 0 && victim !== idx) {
                const c = PLAY_VALUE[sim.type[victim]];
                if (sim.type[victim] === T_SGUSCIOPENDRA || sim.type[victim] === T_RE) s = 900000;
                else if (sim.owner[victim] === mover) s = -c * 6;
                // Vittima grossa con pezzo piccolo prima: se la cattura è
                // sbagliata, perderci poco costa meno.
                else s = 100000 + c * 10 - PLAY_VALUE[sim.type[idx]];
            }
            if (((m >> 17) & 7) === K_ZOMBIFICA) s += 150000;
            if (m === ttBest) s += 2000000;
            else if (s === 0) {
                if (m === k0) s = 60000;
                else if (m === k1) s = 50000;
                else if (m === counter) s = 45000;
                else {
                    const h = this.history[idx * NCELL + cell];
                    s = h > 40000 ? 40000 : h;
                }
            }
            scratch[k] = s;
        }
    }

    /**
     * Ordina buf[from..to) per punteggio decrescente.
     * Provata anche la selezione a domanda (scegliere il massimo residuo a
     * ogni iterazione, per non ordinare ciò che il taglio non guarderà): è
     * risultata più lenta, perché rilegge la coda della lista a ogni mossa.
     */
    sortMoves(from, to) {
        const buf = this.sim.buf;
        const sc = this.scratch;
        for (let k = from + 1; k < to; k++) {
            const m = buf[k];
            const v = sc[k];
            let j = k - 1;
            while (j >= from && sc[j] < v) { buf[j + 1] = buf[j]; sc[j + 1] = sc[j]; j--; }
            buf[j + 1] = m;
            sc[j + 1] = v;
        }
    }

    /** Quiescenza sulle sole catture; le fasi a mosse forzate non hanno stand-pat. */
    quiesce(alpha, beta, ply, qdepth) {
        this.nodes++;
        const t = this.terminal(0);
        if (t !== null) return t;
        const sim = this.sim;
        const stand = evaluate(sim, this.me);
        if (qdepth <= 0 || sim.phase !== PH_PLAY || this.timeUp()) return stand;
        // Le posizioni di quiescenza si ripetono: le catture si possono
        // fare in ordini diversi e finiscono nella stessa posizione.
        const key = this.nodeKey();
        const slot = key & TT_MASK;
        const check = (sim.h2 ^ Math.imul(key, 0x9E3779B1)) | 0;
        let qBest = -1;
        const meta = ttMeta[slot];
        if (meta !== 0 && ttCheck[slot] === check) {
            qBest = ttMove[slot];
            const v = ttValue[slot];
            const flag = meta & 3;
            if (flag === TT_EXACT) return v;
            if (flag === TT_LOWER && v >= beta) return v;
            if (flag === TT_UPPER && v <= alpha) return v;
        }

        const maximizing = sim.turn === this.me;
        const alpha0q = alpha, beta0q = beta;
        if (maximizing) {
            if (stand >= beta) return stand;
            if (stand > alpha) alpha = stand;
        } else {
            if (stand <= alpha) return stand;
            if (stand < beta) beta = stand;
        }

        const from = ply * MOVE_STRIDE;
        const to = sim.generate(from);
        // Tiene solo le catture di pezzi avversari. Potatura delta: una
        // cattura che, anche se fosse gratis, non porterebbe il punteggio
        // dentro la finestra è lavoro buttato.
        let w = from;
        for (let k = from; k < to; k++) {
            const m = sim.buf[k];
            const cell = (m >> 10) & 127;
            const victim = sim.board[cell];
            const idx = m & 1023;
            if (((m >> 17) & 7) === K_ZOMBIFICA) { sim.buf[w++] = m; continue; }
            if (victim < 0 || victim === idx || sim.owner[victim] === sim.turn) continue;
            if (sim.temp[victim]) continue;   // ricompare al turno dopo
            if (F_DELTA && alpha > -WIN / 2 && beta < WIN / 2) {
                const t = sim.type[victim];
                if (t !== T_RE && t !== T_SGUSCIOPENDRA) {
                    const gain = PLAY_VALUE[t] * PLAY_WEIGHT / 10
                               + sim.cost[t] * (100 - PLAY_WEIGHT) + DELTA_MARGIN;
                    if (maximizing ? stand + gain <= alpha : stand - gain >= beta) continue;
                }
            }
            sim.buf[w++] = m;
        }
        if (w === from) return stand;
        this.score(from, w, ply, qBest);
        this.sortMoves(from, w);

        let best = stand;
        let bestQ = -1;
        for (let k = from; k < w; k++) {
            const m = sim.buf[k];
            sim.doMove(m);
            const v = this.quiesce(alpha, beta, ply + 1, qdepth - 1);
            sim.unmake();
            if (maximizing) {
                if (v > best) { best = v; bestQ = m; }
                if (best > alpha) alpha = best;
            } else {
                if (v < best) { best = v; bestQ = m; }
                if (best < beta) beta = best;
            }
            if (alpha >= beta) break;
            if (this.aborted) break;
        }
        if (!this.aborted && best < WIN / 2 && best > -WIN / 2) {
            const flag = best <= alpha0q ? TT_UPPER : (best >= beta0q ? TT_LOWER : TT_EXACT);
            const prevMeta = ttMeta[slot];
            if (prevMeta === 0 || ttCheck[slot] !== check || (prevMeta >> 2) - 1 <= 0) {
                ttCheck[slot] = check;
                ttValue[slot] = best;
                ttMove[slot] = bestQ;
                ttMeta[slot] = (1 << 2) | flag;
            }
        }
        return best;
    }

    search(depth, alpha, beta, ply, canNull, prev) {
        this.nodes++;
        const t = this.terminal(depth);
        if (t !== null) return t;
        if (this.timeUp()) return evaluate(this.sim, this.me);

        const sim = this.sim;
        // Scacco: il proprio re è catturabile dall'avversario. Si estende di
        // un ply, perché la variante è forzata e il gioco si decide lì.
        let inCheck = false;
        if (this.canCheck && sim.phase === PH_PLAY) {
            const ki = sim.kingIdx[sim.turn];
            if (ki >= 0) inCheck = isAttacked(sim, sim.cell[ki], sim.turn ^ 1);
        }
        if (inCheck && ply < this.extLimit) depth++;

        if (depth <= 0) return this.quiesce(alpha, beta, ply, 5);
        if (ply >= MAX_PLY - 2) return evaluate(this.sim, this.me);

        const key = this.nodeKey();
        const slot = key & TT_MASK;
        // La verifica mescola anche turno/fase/colore: senza, due posizioni
        // con gli stessi pezzi ma turno diverso si confonderebbero.
        const check = (sim.h2 ^ Math.imul(key, 0x9E3779B1)) | 0;
        let ttBest = -1;
        const meta = ttMeta[slot];
        if (meta !== 0 && ttCheck[slot] === check) {
            ttBest = ttMove[slot];
            if ((meta >> 2) - 1 >= depth) {
                const v = ttValue[slot];
                const flag = meta & 3;
                if (flag === TT_EXACT) return v;
                if (flag === TT_LOWER && v >= beta) return v;
                if (flag === TT_UPPER && v <= alpha) return v;
            }
        }

        const maximizing = sim.turn === this.me;

        // Mossa nulla: si regala il tratto all'avversario. Se la posizione
        // resta comunque oltre la finestra, non vale la pena espanderla.
        // Lo zugzwang qui è un rischio reale — restare senza mosse fa PERDERE —
        // quindi la si prova solo se chi muove ha almeno tre pezzi mobili.
        if (canNull && !inCheck && depth >= 3 && sim.phase === PH_PLAY && sim.movers[sim.turn] >= 3) {
            const stand = evaluate(sim, this.me);
            if (maximizing ? stand >= beta : stand <= alpha) {
                const R = depth > 6 ? 3 : 2;
                const savedTurn = sim.turn, savedCap = sim.lastCapture;
                sim.turn ^= 1;
                sim.lastCapture = 0;
                const v = maximizing
                    ? this.search(depth - 1 - R, beta - 1, beta, ply + 1, false)
                    : this.search(depth - 1 - R, alpha, alpha + 1, ply + 1, false);
                sim.turn = savedTurn;
                sim.lastCapture = savedCap;
                if (!this.aborted && (maximizing ? v >= beta : v <= alpha)) return v;
            }
        }

        const from = ply * MOVE_STRIDE;
        const to = sim.generate(from);
        if (to === from) return maximizing ? -WIN - depth : WIN + depth; // senza mosse si perde

        const cmSlot = prev === undefined || prev < 0 ? -1
            : (prev & 1023) * NCELL + ((prev >> 10) & 127);
        this.score(from, to, ply, ttBest, cmSlot < 0 ? -1 : this.counter[cmSlot]);
        this.sortMoves(from, to);
        const alpha0 = alpha;
        const beta0 = beta;
        let best = maximizing ? -INF : INF;
        let bestMove = sim.buf[from];
        const canReduce = depth >= 3 && to - from > 6;

        // Potature selettive: valgono solo in posizione tranquilla (nessuno
        // scacco in corso) e lontano dai punteggi di matto, dove un margine
        // fisso non ha senso.
        const selective = !inCheck && depth <= 3 && sim.phase === PH_PLAY
            && alpha > -WIN / 2 && beta < WIN / 2;
        let futile = false;
        if (F_FUTILITY && selective) {
            const stand = evaluate(sim, this.me);
            futile = maximizing ? stand + FUT_MARGIN[depth] <= alpha
                                : stand - FUT_MARGIN[depth] >= beta;
        }
        const lmpLimit = F_LMP && selective ? LMP_COUNT[depth] : 1e9;
        let quietSeen = 0;

        for (let k = from; k < to; k++) {
            const m = sim.buf[k];
            const cell = (m >> 10) & 127;
            const victim = sim.board[cell];
            const quiet = victim < 0 && ((m >> 17) & 7) !== K_ZOMBIFICA;
            if (quiet && k > from) {
                if (futile) continue;
                if (++quietSeen > lmpLimit) continue;
            }

            sim.doMove(m);
            let v;
            if (k === from) {
                v = this.search(depth - 1, alpha, beta, ply + 1, true, m);
            } else {
                // LMR sulle mosse tranquille in fondo alla lista, poi finestra
                // nulla: si riesamina per intero solo ciò che sorprende.
                // LMR: più la mossa è in fondo alla lista d'ordinamento, meno
                // vale la pena guardarla a fondo. La riduzione cresce a
                // scalini invece di restare fissa a 1: con otto pezzi a lungo
                // raggio la lista è lunghissima e la coda è quasi tutta rumore.
                let child = depth - 1;
                if (canReduce && quiet) {
                    const late = k - from;
                    let r = 0;
                    if (late >= 4) r = 1;
                    if (late >= 10) r = 2;
                    if (late >= 20 && depth >= 5) r = 3;
                    if (late >= 32 && depth >= 7) r = 4;
                    child = depth - 1 - r;
                    if (child < 1) child = 1;
                }
                if (maximizing) {
                    v = this.search(child, alpha, alpha + 1, ply + 1, true, m);
                    if (v > alpha && (child < depth - 1 || v < beta))
                        v = this.search(depth - 1, alpha, beta, ply + 1, true, m);
                } else {
                    v = this.search(child, beta - 1, beta, ply + 1, true, m);
                    if (v < beta && (child < depth - 1 || v > alpha))
                        v = this.search(depth - 1, alpha, beta, ply + 1, true, m);
                }
            }
            sim.unmake();

            if (maximizing) {
                if (v > best) { best = v; bestMove = m; }
                if (best > alpha) alpha = best;
            } else {
                if (v < best) { best = v; bestMove = m; }
                if (best < beta) beta = best;
            }
            if (alpha >= beta) {
                if (quiet) {
                    if (this.killers[ply * 2] !== m) {
                        this.killers[ply * 2 + 1] = this.killers[ply * 2];
                        this.killers[ply * 2] = m;
                    }
                    this.history[(m & 1023) * NCELL + cell] += depth * depth;
                    if (cmSlot >= 0) this.counter[cmSlot] = m;
                }
                break;
            }
            if (this.aborted) break;
        }

        // I punteggi di matto dipendono dalla distanza: riusarli a profondità
        // diverse falserebbe la classifica, quindi non si memorizzano.
        if (!this.aborted && best < WIN / 2 && best > -WIN / 2) {
            const flag = best <= alpha0 ? TT_UPPER : (best >= beta0 ? TT_LOWER : TT_EXACT);
            const prev = ttMeta[slot];
            if (prev === 0 || ttCheck[slot] !== check || (prev >> 2) - 1 <= depth) {
                ttCheck[slot] = check;
                ttValue[slot] = best;
                ttMove[slot] = bestMove;
                ttMeta[slot] = ((depth + 1) << 2) | flag;
            }
        }
        return best;
    }

    /** Radice: restituisce la classifica delle mosse. */
    root(depth, previous) {
        const sim = this.sim;
        let to;
        if (this.rootMoves) {
            // Radice già ripulita dalle mosse illegali: cercare una mossa che
            // lascia il re in presa è lavoro buttato, e sceglierla sarebbe
            // barare.
            to = this.rootMoves.length;
            for (let k = 0; k < to; k++) sim.buf[k] = this.rootMoves[k];
        } else {
            to = sim.generate(0);
        }
        if (to === 0) return null;
        this.score(0, to, 0, previous === undefined ? -1 : previous);
        this.sortMoves(0, to);

        const moves = Array.prototype.slice.call(sim.buf.subarray(0, to));
        const scored = [];
        let alpha = -INF;
        for (let k = 0; k < moves.length; k++) {
            const m = moves[k];
            sim.doMove(m);
            let v;
            if (k === 0 || alpha <= -INF / 2) {
                v = this.search(depth - 1, alpha, INF, 1, true);
            } else {
                // Sonda a finestra nulla: si riapre solo ciò che supera alpha.
                v = this.search(depth - 1, alpha, alpha + 1, 1, true);
                if (v > alpha) v = this.search(depth - 1, alpha, INF, 1, true);
            }
            sim.unmake();
            if (this.aborted && scored.length > 0) break;
            scored.push({ m, v });
            if (v > alpha) alpha = v;
        }
        if (!scored.length) return null;
        scored.sort((a, b) => b.v - a.v);
        return { list: scored, complete: !this.aborted };
    }
}

// ── Piazzamento ─────────────────────────────────────────────────────────────
/**
 * Il piazzamento decide l'apertura e finora era l'unica parte del motore che
 * non guardava mai la scacchiera dell'avversario — e che buttava via tutto il
 * suo `budgetMs`. Qui ogni casella candidata viene valutata con la STESSA
 * quiescenza che usa la ricerca: si piazza il pezzo, si passa il tratto
 * all'avversario e si guarda quanto materiale gli si regala. È una SEE vera,
 * gratis, invece di una regola scritta a mano.
 *
 * Il resto è posizionale, e i pesi sono in centesimi di punto come la
 * valutazione, così i due pezzi del punteggio sono confrontabili: perdere una
 * TORRE vale circa -570, quindi nessun bonus posizionale può giustificarlo.
 */
const PP = {
    open: 10,        // apertura (mobilità) della casella
    center: 6,       // preferenza per le colonne centrali
    front: 0,        // riga più avanzata della propria zona
    kingRow: 55,     // per riga di arretramento del RE
    kingCenter: -10, // preferenza di colonna del RE (negativa = verso il bordo)
    guard: 14,       // vicinanza dei pezzi al proprio re
    qdepth: 4,       // profondità della quiescenza di piazzamento
    // Secondo giro sulle migliori caselle con una RICERCA vera invece della
    // sola quiescenza. La quiescenza guarda le catture immediate; due ply
    // vedono anche «l'avversario ci porta contro un pezzo e io rispondo».
    // Non si può fare su tutte le caselle — sarebbero ~24 ricerche, il budget
    // finirebbe a metà lista e il resto resterebbe su una scala diversa —
    // quindi si prende una rosa ristretta e la si riordina fra sé.
    sdepth: 4,       // 0 = niente secondo giro
    shortlist: 12,
    tactic: 1,       // moltiplicatore del termine tattico (0 = solo euristica)
    defend: 0,       // bonus per ogni pezzo alleato che copre la casella
    shelter: 0,      // penalità per ogni direzione sgombra verso il proprio re
    myturn: 0,       // % di peso sulla quiescenza col tratto a ME (minacce)
    aim: 45,         // linea sgombra verso la ZONA del re avversario
};

function legalSquares(game, type, player) {
    const previous = game.selectedPieceType;
    game.selectedPieceType = type;
    const out = [];
    for (let y = 0; y < BOARD_H; y++)
        for (let x = 0; x < BOARD_W; x++) {
            const pos = { x, y };
            if (game.isValidPlacement(pos, player)) out.push(pos);
        }
    game.selectedPieceType = previous;
    return out;
}

const SLIDERS = {
    REGINA: DIRS8, CERVOROLLANTE: DIRS8, TORRE: DIRS_ORTH, ALFIERE: DIRS_DIAG,
};
const STEPPERS = {
    CAVALLO: KNIGHT, NECROMANTIDE: KNIGHT, ONISCONTRO: DIRS8, TERMICIDIALI: DIRS8,
    ZOMPINO: DIRS_DIAG, FORBICISSIMA: DIRS_DIAG, REGINA_TERRORMITE: KNIGHT,
    SGUSCIOPENDRA: DIRS8, RE: DIRS8,
};

function openness(game, type, pos, player) {
    const slide = SLIDERS[type];
    if (slide) {
        let n = 0;
        for (let d = 0; d < slide.length; d++) {
            const dir = slide[d];
            for (let s = 1; s <= 5; s++) {
                const q = { x: pos.x + dir.x * s, y: pos.y + dir.y * s };
                if (!inBoard(q)) break;
                if (game.getPieceAt(q)) break;
                n++;
            }
        }
        return n * 0.35;
    }
    const step = STEPPERS[type];
    if (step) {
        let n = 0;
        for (let d = 0; d < step.length; d++) {
            const q = { x: pos.x + step[d].x, y: pos.y + step[d].y };
            if (inBoard(q) && !game.getPieceAt(q)) n++;
        }
        return n * 0.6;
    }
    const dir = forwardY(player);
    let n = 0;
    for (let s = 1; s <= 6; s++) {
        const q = { x: pos.x, y: pos.y + dir * s };
        if (!inBoard(q) || game.getPieceAt(q)) break;
        n++;
    }
    return n * 0.5;
}

/**
 * Vero se un pezzo di tipo `type` messo in `pos` batterebbe SUBITO la casella
 * `target` lungo una linea sgombra. Serve al piazzamento, non alla ricerca:
 * quando il pezzo caro sceglie la casella per ultimo, il re avversario è già
 * sul board e puntarlo da lontano è un'informazione che prima non c'era.
 */
function clearLineTo(game, type, pos, target) {
    const dx = Math.sign(target.x - pos.x), dy = Math.sign(target.y - pos.y);
    const adx = Math.abs(target.x - pos.x), ady = Math.abs(target.y - pos.y);
    if (adx === 0 && ady === 0) return false;
    const orth = adx === 0 || ady === 0;
    const diag = adx === ady;
    if (!orth && !diag) return false;
    if (type === 'TORRE' && !orth) return false;
    if (type === 'ALFIERE' && !diag) return false;
    if (type !== 'TORRE' && type !== 'ALFIERE' && type !== 'REGINA') return false;
    let x = pos.x + dx, y = pos.y + dy;
    while (x !== target.x || y !== target.y) {
        if (game.getPieceAt({ x, y })) return false;
        x += dx; y += dy;
    }
    return true;
}

function placementHeuristic(game, type, pos, player, king, foeKing) {
    let s = openness(game, type, pos, player) * PP.open;
    s += (3.5 - Math.abs(pos.x - 3.5)) * PP.center;
    if (pos.y === frontRow(player)) s += PP.front;
    if (isKingType(type)) {
        // Distanza dalla riga di contatto: 0 = in prima linea, 2 = in fondo.
        const back = player === WHITE ? pos.y - 7 : 2 - pos.y;
        s += back * PP.kingRow;
        s += (3.5 - Math.abs(pos.x - 3.5)) * PP.kingCenter;
    } else if (king) {
        const d = Math.max(Math.abs(pos.x - king.position.x), Math.abs(pos.y - king.position.y));
        if (d <= 2) s += PP.guard * (3 - d);
    }
    if (type === 'SGUSCIO' && homeRows(player).indexOf(pos.y) === -1) s -= 60;
    if (PP.aim && foeKing) {
        // Non solo la casella del re: anche le sue vicine. Il re si muove, e
        // una linea che copre tre caselle della sua zona vale più di una che
        // ne inchioda una sola.
        let hits = 0;
        const kx = foeKing.position.x, ky = foeKing.position.y;
        for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                const x = kx + dx, y = ky + dy;
                if (x < 0 || x > 7 || y < 0 || y > 9) continue;
                if (clearLineTo(game, type, pos, { x, y })) hits++;
            }
        }
        if (hits) s += PP.aim * hits / 3;
    }
    return s;
}

// La quiescenza di piazzamento riusa un solo Searcher: il costruttore azzera
// l'euristica della storia, e rifarlo per ognuna delle ~24 caselle candidate
// costerebbe più della ricerca stessa.
let placeSearcher = null;

/**
 * Materiale che l'avversario incassa (o restituisce) se muove ORA, con il
 * pezzo candidato già in campo. null quando la posizione non è valutabile:
 * a inizio piazzamento manca un re e la valutazione andrebbe a WIN.
 */
/**
 * Direzioni in cui il proprio re è raggiungibile senza un blocco amico: la
 * quiescenza vede solo chi lo attacca ADESSO, questo conta le corsie che i
 * pezzi non ancora piazzati potranno usare. Un raggio conta se arriva al
 * bordo o incontra un pezzo nemico prima di uno alleato.
 */
function kingOpenLines(sim, me) {
    const ki = sim.kingIdx[me];
    if (ki < 0) return 0;
    const kc = sim.cell[ki];
    const kx = kc % BOARD_W, ky = (kc / BOARD_W) | 0;
    let open = 0;
    for (let d = 0; d < 8; d++) {
        let x = kx, y = ky;
        for (;;) {
            x += DX[d]; y += DY[d];
            if (x < 0 || x >= BOARD_W || y < 0 || y >= BOARD_H) { open++; break; }
            const o = sim.board[y * BOARD_W + x];
            if (o < 0) continue;
            if (sim.owner[o] !== me) open++;
            break;
        }
    }
    return open;
}

function placementTactic(game, type, pos, player, deadline, depth) {
    const t = TYPE_INDEX[type];
    if (t === undefined) return null;
    const sim = buildSim(game);
    if (!sim) return null;
    const me = player === WHITE ? 0 : 1;
    const cell = pos.y * BOARD_W + pos.x;
    if (sim.board[cell] >= 0) return null;
    const guarded = PP.defend ? defendersOf(sim, me, cell) : 0;
    sim.add(t, me, cell, -1);
    if (sim.kingIdx[0] < 0 || sim.kingIdx[1] < 0) return null;
    if (sim.n < 3) return null;
    sim.turn = me ^ 1;
    sim.phase = PH_PLAY;
    if (!placeSearcher || placeSearcher.sim !== sim) {
        placeSearcher = new Searcher(sim, me, deadline);
    } else {
        placeSearcher.me = me;
        placeSearcher.deadline = deadline;
        placeSearcher.aborted = false;
    }
    const q = depth
        ? placeSearcher.search(depth, -INF, INF, 0, true)
        : placeSearcher.quiesce(-INF, INF, 0, PP.qdepth);
    let value = q;
    if (PP.myturn) {
        // Dopo il piazzamento muove il BIANCO: valutare sempre col tratto
        // all'avversario sopravvaluta il pericolo (un pezzo "appeso" quando
        // tocca a me non è appeso: lo sposto o lo difendo) e non premia mai le
        // minacce che il piazzamento crea. Si mescolano le due letture.
        sim.turn = me;
        placeSearcher.aborted = false;
        const q2 = depth
            ? placeSearcher.search(depth, -INF, INF, 0, true)
            : placeSearcher.quiesce(-INF, INF, 0, PP.qdepth);
        value = (q * (100 - PP.myturn) + q2 * PP.myturn) / 100;
    }
    return value + guarded * PP.defend - (PP.shelter ? kingOpenLines(sim, me) * PP.shelter : 0);
}

/**
 * Quanti miei pezzi già in campo coprono `cell`. Si conta PRIMA di piazzare,
 * con la casella ancora vuota: un pezzo a lungo raggio non genera mai una
 * mossa sulla casella di un proprio pezzo (si ferma prima), quindi chiedere
 * "chi può arrivarci" a casella occupata darebbe sempre zero.
 */
function defendersOf(sim, me, cell) {
    const savedTurn = sim.turn;
    sim.turn = me;
    const to = sim.generate(0);
    let n = 0;
    for (let k = 0; k < to; k++)
        if (((sim.buf[k] >> 10) & 127) === cell) n++;
    sim.turn = savedTurn;
    return n;
}

/** Ripiego senza simulatore: la prima casella legale ragionevole. */
function simplePlacement(game) {
    const player = game.currentPlayer;
    const swarming = game.swarmPlacementCount > 0 && game.swarmPieceType;
    const available = swarming
        ? [game.swarmPieceType]
        : game.AvailablePieces(player).filter((p) => p.available).map((p) => p.type);
    const king = findKing(game, player);
    const ordered = king
        ? available
        : KING_PREFERENCE.filter((t) => available.indexOf(t) !== -1).concat(available);
    for (const type of ordered) {
        const squares = legalSquares(game, type, player);
        if (!squares.length) continue;
        let pick = squares[0];
        let ps = -Infinity;
        const foeKing = findKing(game, player === WHITE ? BLACK : WHITE);
        for (const pos of squares) {
            const s = placementHeuristic(game, type, pos, player, king, foeKing);
            if (s > ps) { ps = s; pick = pos; }
        }
        return { pieceType: type, position: pick };
    }
    return null;
}

function choosePlacementInternal(game, budgetMs) {
    const player = game.currentPlayer;
    const swarming = game.swarmPlacementCount > 0 && game.swarmPieceType;
    const available = game.AvailablePieces(player)
        .filter((p) => p.available)
        .map((p) => p.type);

    let types;
    if (swarming) types = [game.swarmPieceType];
    else if (game.pieces.filter((p) => p.player === player).length === 0) {
        types = KING_PREFERENCE.filter((t) => available.indexOf(t) !== -1);
        if (!types.length) types = available;
    } else {
        const counts = {};
        for (const p of game.pieces) if (p.player === player) counts[p.type] = (counts[p.type] || 0) + 1;
        types = [];
        for (const entry of BUY_PLAN) {
            if (available.indexOf(entry.type) === -1) continue;
            if ((counts[entry.type] || 0) >= entry.max) continue;
            types = [entry.type];
            break;
        }
        if (!types.length) {
            const sorted = available.slice().sort((a, b) => costOf(game, b) - costOf(game, a));
            types = sorted.length ? [sorted[0]] : [];
        }
    }
    if (!types.length) return null;

    const budget = typeof budgetMs === 'number' && budgetMs > 0 ? budgetMs : 200;
    const deadline = Date.now() + budget * 0.65;
    const king = findKing(game, player);
    const foeKing = findKing(game, player === WHITE ? BLACK : WHITE);
    const scored = [];
    for (const type of types) {
        for (const pos of legalSquares(game, type, player)) {
            const base = placementHeuristic(game, type, pos, player, king, foeKing);
            const tactic = placementTactic(game, type, pos, player, deadline, 0);
            scored.push({ type, pos, base, s: base + (tactic === null ? 0 : tactic * PP.tactic) });
        }
    }
    if (scored.length) {
        scored.sort((a, b) => b.s - a.s);
        if (PP.sdepth && scored.length > 1) {
            // Si confrontano fra loro SOLO le caselle rivalutate: mescolare un
            // punteggio di ricerca con uno di quiescenza sarebbe confrontare
            // due scale diverse, ed è l'errore che rende inutile un secondo
            // giro interrotto a metà dal tempo.
            const k = scored.length < PP.shortlist ? scored.length : PP.shortlist;
            const deep = [];
            for (let i = 0; i < k; i++) {
                if (i >= 2 && Date.now() >= deadline) break;
                const c = scored[i];
                const t = placementTactic(game, c.type, c.pos, player, deadline, PP.sdepth);
                if (t !== null) deep.push({ type: c.type, pos: c.pos, s: c.base + t * PP.tactic });
            }
            if (deep.length >= 2) {
                deep.sort((a, b) => b.s - a.s);
                return { pieceType: deep[0].type, position: deep[0].pos };
            }
        }
        return { pieceType: scored[0].type, position: scored[0].pos };
    }

    for (const type of available) {
        const squares = legalSquares(game, type, player);
        if (squares.length) {
            let pick = squares[0];
            let ps = -Infinity;
            for (const pos of squares) {
                const s = placementHeuristic(game, type, pos, player, king);
                if (s > ps) { ps = s; pick = pos; }
            }
            return { pieceType: type, position: pick };
        }
    }
    return null;
}

// ── Interfaccia ─────────────────────────────────────────────────────────────
export default {
    id: 'opus/v018',
    name: 'il piazzamento usa il suo tempo',

    choosePlacement(game, budgetMs) {
        try {
            const d = choosePlacementInternal(game, budgetMs);
            if (d) return d;
        } catch (e) {
            // Cadere qui e restituire null significherebbe FORFEIT: l'arena
            // applica la regola di saturazione e i punti residui sono persi.
            // Meglio una casella qualsiasi che nessuna casella.
        }
        try {
            return simplePlacement(game);
        } catch (e) {
            return null;
        }
    },

    chooseMove(game, budgetMs) {
        const started = Date.now();
        const budget = typeof budgetMs === 'number' && budgetMs > 0 ? budgetMs : 200;
        // 0.85 e non 0.95: l'arena squalifica chi supera 3x il budget (600ms
        // su 200) misurando il tempo di parete, e la scadenza si controlla ogni
        // 256 nodi, cioè ogni frazione di millisecondo. Il margine serve solo
        // contro una sospensione del processo sotto carico. Era 0.7 da quando
        // un quarto del budget se ne andava dentro `game.validMove`: quella
        // spesa non c'è più da v007.
        const deadline = started + budget * 0.85;

        let sim = null;
        try {
            sim = buildSim(game);
        } catch (e) {
            sim = null;
        }
        if (!sim) return greedyFallback(game);

        // Radice legale, calcolata una volta sola. Se è vuota non ci sono
        // mosse legali: per regola si perde, e null è la risposta giusta.
        let roots = null;
        try {
            if (!legalityIsSimple(sim)) throw new Error('legalità non banale');
            const scratchOff = (MAX_PLY_BUF - 2) * MOVE_STRIDE;
            const end = sim.generate(0);
            const all = Array.prototype.slice.call(sim.buf.subarray(0, end));
            roots = [];
            for (const m of all) if (simLegal(sim, m, scratchOff)) roots.push(m);
            if (!roots.length) return null;
        } catch (e) {
            roots = null;
        }

        let ranked = null;
        try {
            const searcher = new Searcher(sim, sim.turn, deadline);
            searcher.rootMoves = roots;
            let previous = -1;
            for (let depth = 1; depth <= 24; depth++) {
                // Tetto alle estensioni: al massimo si raddoppia la profondità
                // nominale, altrimenti una catena di scacchi non finisce più.
                searcher.extLimit = depth * 2;
                const res = searcher.root(depth, previous);
                if (!res) return null;                       // nessuna mossa: si perde
                // Vedi in testa al file: la lista parziale contiene solo
                // mosse cercate per intero, e a profondità maggiore.
                if (res.complete || !ranked || res.list.length > 1) ranked = res.list;
                previous = ranked[0].m;
                if (!res.complete) break;
                if (ranked[0].v >= WIN || ranked[0].v <= -WIN) break;
                if (Date.now() >= deadline) break;
            }
        } catch (e) {
            ranked = null;
        }

        if (!ranked || !ranked.length) {
            const end = sim.generate(0);
            if (end === 0) return null;
            return toGameMove(sim, sim.buf[0]);
        }

        // La radice era già filtrata: la migliore è legale per costruzione e
        // non serve più interrogare l'API del gioco.
        if (roots) return toGameMove(sim, ranked[0].m);
        const hardStop = started + budget * 0.95;
        const limit = ranked.length < 6 ? ranked.length : 6;
        for (let i = 0; i < limit; i++) {
            const decision = toGameMove(sim, ranked[i].m);
            if (Date.now() > hardStop) return decision;
            if (isLegal(game, decision)) return decision;
        }
        return toGameMove(sim, ranked[0].m);
    },
};

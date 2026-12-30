import {
    SETUP, PLAY, CICACIARA_MOVE, TERMICIDIALI_MOVE, BLACK_WIN, WHITE_WIN, DRAW,
    WHITE, BLACK, INITIAL_POINTS, BOARD_WIDTH, BOARD_HEIGHT, P_INFO, LOCAL_SAVE_KEY,
    LLM_SYSTEM_PROMPT, TOKEN_LIMIT, RETRY_LIMIT, DIRECTIONS,
} from './constants.js';
import { createPiece, isRobotType, getPerPieceCost, ROBOT_TYPES, getForwardDirection, getBackwardDirection, mossa } from './pieces.js';
import { findBestMove, findBestPlacement, getAiStats, setAiTimeBudget, getAiTimeBudget } from './ai.js';
import { checkMove, checkPlacement, legalPlacements, safePhaseMoves } from './decision-check.js';
import { normalizeOnlineState, normalizeOffer, phaseForResult, stableStringify, ONLINE_HISTORY_LIMIT } from './online-state.js';
import { FAMILIES, FAMILY_LIMIT, COMPUTER_FAMILIES, familyOf, cleanFamilies, isValidChoice, computerChoice, familiesLabel, engineFamilies } from './families.js';

const MAX_CHAT_MESSAGES = 100;
const MAX_CHAT_MESSAGE_LENGTH = 1200;
const LEGAL_TURN_NODE_LIMIT = 4000;
// Attesa massima di una risposta del modello linguistico. Il server
// (functions/index.js) chiude la function a 120 s e la richiesta a OpenRouter a
// 110 s: il client aspetta un po' di più, così un errore arriva sempre dal
// server con il suo motivo invece di un "deadline-exceeded" anticipato.
const LLM_CALL_TIMEOUT_MS = 130000;
// Mosse legali elencate nel prompt del modello: bastano, e il testo resta corto.
const LLM_MAX_LISTED_MOVES = 200;
const TERMINAL_PHASES = [WHITE_WIN, BLACK_WIN, DRAW];
// Mosse simulate al massimo per vedere se una reazione della Forbicissima
// mangia il re (isInCheck); oltre si risponde come attacksSquare.
const REACTION_NODE_LIMIT = 200;
// Mosse simulate al massimo per finire un gruppo di Termicidiali
// (_termicidialiCanEndSafely); oltre si è permissivi, come LEGAL_TURN_NODE_LIMIT.
const TERMICIDIALI_NODE_LIMIT = 3000;
// Caselle strettamente fra a e b, se sono sulla stessa riga, colonna o
// diagonale; altrimenti nessuna.
function lineBetween(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    if (!(dx === 0 || dy === 0 || Math.abs(dx) === Math.abs(dy)) || (dx === 0 && dy === 0))
        return [];
    const sx = Math.sign(dx), sy = Math.sign(dy);
    const squares = [];
    for (let x = a.x + sx, y = a.y + sy; x !== b.x || y !== b.y; x += sx, y += sy)
        squares.push({ x, y });
    return squares;
}
// Chiave di una posizione per le ricerche: pezzi (con id), fase, turno.
function stateKey(state) {
    const pieces = state.pieces.map(p => `${p.id}:${p.type}:${p.player}:${p.position.x},${p.position.y}:${p.timer}`).sort();
    return [state.phase, state.currentPlayer, state.lastTurnCapture,
        [...state.termicidialiMovedThisTurn].sort().join(','), pieces.join(';')].join('|');
}
// Uno snapshot di getGameState ricorda da quale partita e da quali oggetti
// Piece viene (chiavi Symbol: JSON, Firebase e copie non le vedono).
// loadGameState riusa quegli oggetti invece di ricrearli: chi ha in mano un
// pezzo prima di una simulazione (validMove, isInCheck...) lo ritrova ancora
// in partita, con i valori ripristinati.
const STATE_OWNER = Symbol('stateOwner');
const PIECE_REFS = Symbol('pieceRefs'); // stesso ordine di state.pieces

class Game {//aggiungere pareggio per troppe mosse
    constructor(pieceTypesData, mode = 'local', gameCode = null, model='', { onStateChange, onPromotionChoice, localPlayerColor, engine, engineBudgetMs, familyOptions, families } = {}) {
        // Callbacks per disaccoppiare dalla UI
        this._onStateChange = onStateChange || (() => {});
        this._onPromotionChoice = onPromotionChoice || null;
        this.localPlayerColor = localPlayerColor || null;

        // Motore avversario intercambiabile. Se assente si usa l'AI interna
        // (ai.js). Deve esporre choosePlacement(game, budgetMs) e
        // chooseMove(game, budgetMs) — vedi arena/contract.md.
        this.engine = engine || null;
        // Senza un budget esplicito vale quello del cursore «tempo AI» del
        // momento (vedi il getter engineBudgetMs), non quello di inizio partita.
        this.engineBudgetMs = engineBudgetMs;
        this.aiThinking = false;
        this._aiTimer = null; // il timer del prossimo turno dell'AI (al massimo uno)
        this._llmBusy = false; // un giro dell'LLM in corso (al massimo uno)

        this.pieceTypes = pieceTypesData; // Salva riferimento
        this.selectedPieceType = null;
        this.swarmPlacementCount = 0; // Contatore per le copie rimanenti dello sciame
        this.setupTurnCounter = 1; // ID per raggruppare mosse setup nello stesso turno logico
        this.swarmPieceType = null; // Tipo di pezzo dello sciame
        this.pieces = []; // Array di tutte le istanze Piece presenti
        this.selectedPiece = null; // Pezzo attualmente selezionato dall'utente
        this.validMoves = []; // Array delle mosse valide (ora include mosse speciali) per il pezzo selezionato

        this.phase = SETUP;
        this.currentPlayer = WHITE;
        this.termicidialiMovedThisTurn = []; // array di id dei Termicidiali mossi in questo turno
        this.lastTurnCapture = false; // un pezzo di chi sta per muovere è stato catturato nel turno appena giocato
        this.termiticiEvolved = { [WHITE]: false, [BLACK]: false }; // per giocatore: i suoi Termitici sono già evoluti
        this.checkedPlayer = null;
        this.points = {
            [WHITE]:  INITIAL_POINTS,
            [BLACK]: INITIAL_POINTS 
        };
        this.chatMessages = [];
        // Fazioni: fra quali può scegliere ciascuno (familyOptions) e quali ha
        // scelto (families, null finché non sceglie). Vedi families.js.
        // Contro un motore dell'arena: solo le fazioni che conosce, per tutti e due.
        if (!familyOptions && engine) {
            const known = engineFamilies(engine);
            familyOptions = { [WHITE]: known, [BLACK]: known };
        }
        this._initFamilies(mode, familyOptions, families);
        //   Online Game State  
        this.mode = mode ||''; // 'local' or 'online'
        this.gameCode = gameCode||''; // Game code if online
        this.status = 'waiting'; // 'waiting', 'active', 'finished', 'aborted' (per online)
        this.matchType = 'casual';
        this.ranked = false;
        this.request = { // Stato richiesta
            requestedBy: null, // WHITE or BLACK
            type: null // null, undo, draw
        };
        // Sincronizzazione online: versione del documento letta dal server,
        // ultimo stato scritto/letto (per non riscrivere lo stesso stato),
        // turno nello stato salvato sul server, esito della partita.
        this.onlineVersion = 0;
        this._onlineStateKey = null;
        this._onlineSaveScheduled = false;
        this._remoteTurn = null;
        this.onlineFinished = false;
        this.onlineResult = null;
        this.onlinePlayers = { [WHITE]: null, [BLACK]: null };
        this.onlineLastMoveAtMs = null;

        // Storia degli stati per l'annullamento del turno
        this.turnHistoryStates = [];
        this._pushHistorySnapshot();

        //LLM
        this.model = model;
        this.strategy = '';

        // Controllo effetti collaterali (UI/salvataggi) durante simulazioni
        this._sideEffectsDepth = 0;

        this._legalTurnSearchWarned = false;
    }

    get engineBudgetMs() {
        return this._engineBudgetMs || getAiTimeBudget();
    }
    set engineBudgetMs(ms) {
        this._engineBudgetMs = Number.isFinite(ms) && ms > 0 ? ms : null;
    }

    isSideEffectsSuppressed() {
        return this._sideEffectsDepth > 0;
    }
    withoutSideEffects(callback) {
        this._sideEffectsDepth++;
        try {
            return callback();
        } finally {
            this._sideEffectsDepth--;
        }
    }

    /**
     * Copia isolata dello stato, da consegnare a un motore esterno.
     * Il motore può mutarla quanto vuole: la partita vera non ne risente, e non
     * può leggere nulla che non sia nello stato serializzabile.
     */
    cloneForEngine() {
        const snapshot = this.getGameState(true);
        const copy = new Game(this.pieceTypes, this.mode);
        copy.triggerAlphaBetaAI = () => {};
        copy.LLMPlay = async () => {};
        // La copia non salva mai: una simulazione del motore con gli effetti
        // attivi finirebbe nel salvataggio al posto della partita vera.
        copy.save = async () => {};
        copy.aggiorna = () => {};
        // Sopprimere PRIMA di loadGameState evita il ricalcolo costoso delle
        // mosse valide (stesso accorgimento usato in ai.js).
        copy._sideEffectsDepth = 1;
        copy.loadGameState(snapshot);
        copy._sideEffectsDepth = 0;
        // I motori scritti prima delle regole per giocatore leggono ancora il
        // vecchio flag unico: vero se l'evoluzione dei Termitici c'era stata,
        // di chiunque. Lo si calcola dallo stato attuale, anche dopo le loro
        // simulazioni sulla copia.
        Object.defineProperty(copy, 'hasTermiticiEvolve', {
            get() { return !!(this.termiticiEvolved[WHITE] || this.termiticiEvolved[BLACK]); },
            set(value) { // chi lo scriveva lo usava come flag globale
                this.termiticiEvolved = { [WHITE]: !!value, [BLACK]: !!value };
            },
            configurable: true,
            enumerable: false,
        });
        return copy;
    }

    handleBoardClick(pos) {
        if (this.aiThinking || this._llmBusy) return; // Ignora click durante il turno dell'AI o del modello
        if (this.phase === CICACIARA_MOVE) {
            this.handleCicaciaraExtraClick(pos);
        } else if (this.phase === SETUP) {
            this.handleSetupClick(pos);
        } else if (this.phase === TERMICIDIALI_MOVE) {
            this.handleTermicidialiClick(pos);
        } else if (this.phase === PLAY) {
            this.handlePlayClick(pos);
        }
    }

    //FAZIONI
    /**
     * Le opzioni di partenza: contro il computer solo le fazioni che conosce,
     * altrimenti tutte. Una sola opzione è già una scelta fatta; il computer
     * (il Nero, in AI e LLM) sceglie subito.
     */
    _initFamilies(mode, familyOptions, families) {
        const computer = mode === 'AI' || mode === 'LLM';
        const fallback = computer ? COMPUTER_FAMILIES : FAMILIES;
        const opts = player => {
            const list = cleanFamilies(familyOptions?.[player]);
            return list && list.length ? list : [...fallback];
        };
        this.familyOptions = { [WHITE]: opts(WHITE), [BLACK]: opts(BLACK) };
        this.families = { [WHITE]: null, [BLACK]: null };
        [WHITE, BLACK].forEach(player => {
            const chosen = cleanFamilies(families?.[player]);
            if (chosen && isValidChoice(chosen, this.familyOptions[player]))
                this.families[player] = chosen;
        });
        if (computer && !this.families[BLACK])
            this.families[BLACK] = computerChoice(this.familyOptions[BLACK]);
        this._autoChooseFamilies();
    }
    /** Chi ha una sola fazione possibile non deve scegliere. */
    _autoChooseFamilies() {
        [WHITE, BLACK].forEach(player => {
            if (!this.families[player] && this.familyOptions[player].length === 1)
                this.families[player] = [...this.familyOptions[player]];
        });
    }
    /** Le fazioni dei pezzi che il giocatore ha già in campo. */
    familiesUsedBy(player) {
        return cleanFamilies(this.pieces.filter(p => p.player === player).map(p => familyOf(p.type))) || [];
    }
    /** Le fazioni da cui il giocatore può comprare adesso. */
    familiesFor(player) {
        return this.families[player] || this.familyOptions[player];
    }
    /**
     * Il giocatore deve ancora scegliere le fazioni? Solo nel piazzamento. Con
     * più di FAMILY_LIMIT opzioni non può piazzare finché non sceglie; con
     * meno (contro il computer) la scelta è facoltativa ma l'interfaccia la
     * propone comunque all'inizio.
     */
    needsFamilyChoice(player) {
        return this.phase === SETUP && !this.families[player] && this.familyOptions[player].length > 1
            && !this._beyondFamilyLimit(player);
    }
    _familyChoiceBlocksPlacement(player) {
        return this.phase === SETUP && !this.families[player] && this.familyOptions[player].length > FAMILY_LIMIT
            && !this._beyondFamilyLimit(player);
    }
    /**
     * Salvataggi di prima delle fazioni: chi ha già in campo pezzi di più di
     * FAMILY_LIMIT fazioni non potrebbe sceglierne nessuna valida. Finisce il
     * piazzamento come allora, senza limite.
     */
    _beyondFamilyLimit(player) {
        return !this.families[player] && this.familiesUsedBy(player).length > FAMILY_LIMIT;
    }
    /**
     * Sceglie le fazioni di un giocatore: da 1 a FAMILY_LIMIT, fra le sue
     * opzioni, prima di aver piazzato qualsiasi pezzo e una volta sola.
     * Restituisce true se la scelta è stata registrata.
     */
    chooseFamilies(player, list) {
        if (this.phase !== SETUP || this.families[player])
            return false;
        if (this.mode === 'online' && (player !== this.localPlayerColor || this.currentPlayer !== player))
            return false;
        const chosen = cleanFamilies(list);
        if (!isValidChoice(chosen, this.familyOptions[player]))
            return false;
        // Chi ha già pezzi in campo (salvataggi di prima delle fazioni) deve
        // tenere le loro fazioni.
        if (this.familiesUsedBy(player).some(f => !chosen.includes(f)))
            return false;
        this.families[player] = chosen;
        this.selectedPieceType = null;
        this.aggiorna();
        return true;
    }

    //PIAZZAMENTO
    AvailablePieces(player) {
        const availableList = [];
        const playerPieces = this.pieces.filter(p => p.player === player);
        const families = this.familiesFor(player);
        const blocked = this._familyChoiceBlocksPlacement(player);

    // Itera su tutti i tipi di pezzi
        Object.entries(this.pieceTypes).forEach(([type, pieceInfo]) => {
            if (!families.includes(familyOf(type))) return; // solo le fazioni del giocatore
            const available = !blocked &&
                             pieceInfo.cost <= this.points[player] &&                  //costo
                             playerPieces.filter(p => p.type === type).length < pieceInfo.maxCount &&   //numero masismo
                             (playerPieces.length === 0? pieceInfo.isKing : !pieceInfo.isKing);         // RE
            availableList.push({ type, available });
        });
        return availableList;
    }
    handleSetupClick(pos) {
    //Interrompe l'elaborazione del click
        if (this.mode === 'online' && this.currentPlayer !== this.localPlayerColor)
                return; 
        if (this.swarmPlacementCount > 0 && this.swarmPieceType) {
            this.selectedPieceType = this.swarmPieceType;
        }
        if (!this.selectedPieceType)
             return;
        if (!this.isValidPlacement(pos, this.currentPlayer))
             return;
        const placingType = this.selectedPieceType;
        const pieceInfo = this.pieceTypes[placingType]; // cache
        if (!pieceInfo)
            return;
        // Fuori da uno sciame il pezzo dev'essere disponibile adesso: fazioni,
        // costo, re per primo e uno solo. L'interfaccia lo garantisce già; qui
        // vale per chiunque chiami il motore.
        if (this.swarmPlacementCount === 0 &&
            !this.AvailablePieces(this.currentPlayer).some(p => p.type === placingType && p.available))
            return;

        //Gestione Piazzamento Sciame  
        if (this.swarmPlacementCount > 0) {
            // Place the swarm copy (no cost deduction)
            const piece = createPiece(placingType, this.currentPlayer, pos); // Usa l'oggetto 'pos' direttamente
            this.pieces.push(piece); // Aggiungi il pezzo alla pieces
            this.swarmPlacementCount--;
        }
        else {//  Gestione Piazzamento Normale (o primo pezzo dello sciame)
            const piece = createPiece(placingType, this.currentPlayer, pos);

            this.pieces.push(piece); 
            this.points[this.currentPlayer] -= pieceInfo.cost; // Sottrarre costo totale
            if (pieceInfo.swarmCount > 1){// Inizializza il contatore per le copie rimanenti
                this.swarmPlacementCount = pieceInfo.swarmCount - 1; 
                this.swarmPieceType = placingType; 
            }
        }

        if (this.swarmPlacementCount === 0){
            this.swarmPieceType = null; 
            this.endPlacement();//controlla se è finito il piazzamento 
        }
        else{
            // Sciame rimasto senza caselle: le copie residue vanno perse.
            if (!this.hasAnyValidPlacement(this.currentPlayer)) {
                this.swarmPlacementCount = 0;
                this.swarmPieceType = null;
                this.endPlacement();
                return;
            }
            this.aggiorna();
            if(this.mode === 'LLM' && this.currentPlayer === BLACK) // Se è il turno del LLM, inizia la sua mossa
                this.LLMPlay();
            if(this.mode === 'AI' && this.currentPlayer === BLACK) // Se è il turno del LLM, inizia la sua mossa
                this.triggerAlphaBetaAI();
        }
    }
    endPlacement() {
        this.selectedPieceType = null;
        this.applySetupSaturation();

        const canStillPlace = player => this._familyChoiceBlocksPlacement(player)
            ? this.points[player] > 0
            : this.AvailablePieces(player).some(p => p.available);
        if (!canStillPlace(WHITE) && !canStillPlace(BLACK)) {
            this.phase = PLAY; // Cambia fase a PLAY
            // Il Bianco esegue la prima mossa, chiunque abbia piazzato per ultimo:
            // endTurn passa il turno, quindi si parte dal Nero.
            this.currentPlayer = BLACK;
            this.endTurn(true); // endTurn chiamerà aggiorna e salverà lo stato
        } else 
            this.determineNextPlayerInSetup();
    }
    determineNextPlayerInSetup() {
        const actualPlayer = this.currentPlayer;
        if (this.points[WHITE] > this.points[BLACK])
            this.currentPlayer = WHITE;
        else if (this.points[BLACK] > this.points[WHITE]) 
            this.currentPlayer = BLACK;
        
        this.request = { requestedBy: null, type: null };

        this._pushHistorySnapshot();
        this.aggiorna();

        if(this.mode === 'LLM' && this.currentPlayer === BLACK) // Se è il turno del LLM, inizia la sua mossa
            this.LLMPlay();
        if(this.mode === 'AI' && this.currentPlayer === BLACK) // Se è il turno del LLM, inizia la sua mossa
            this.triggerAlphaBetaAI();
        
        this.aggiorna();
    }
    /** C'e' almeno una casella dove il giocatore puo' piazzare qualcosa? */
    hasAnyValidPlacement(player) {
        const types = this.swarmPlacementCount > 0 && this.swarmPieceType
            ? [this.swarmPieceType]
            : this.AvailablePieces(player).filter(p => p.available).map(p => p.type);
        const previous = this.selectedPieceType;
        try {
            for (const type of types) {
                this.selectedPieceType = type; // isValidPlacement lo legge (regola Sguscio)
                for (let y = 0; y < 10; y++)
                    for (let x = 0; x < 8; x++)
                        if (this.isValidPlacement({ x, y }, player))
                            return true;
            }
            return false;
        } finally {
            this.selectedPieceType = previous;
        }
    }
    /**
     * Regola di saturazione: chi ha ancora pezzi disponibili ma nessuna
     * casella valida perde i punti residui e smette di piazzare. Senza spazio
     * non si piazza: un giocatore attento non arriva mai in questo stato.
     */
    applySetupSaturation() {
        [WHITE, BLACK].forEach(player => {
            if (this.points[player] > 0 &&
                this.AvailablePieces(player).some(p => p.available) &&
                !this.hasAnyValidPlacement(player))
                this.points[player] = 0;
        });
    }
    /**
     * Applica la saturazione al giocatore corrente: perde i punti residui e
     * le eventuali copie sciame in sospeso, e il piazzamento prosegue.
     */
    forfeitPlacement() {
        this.swarmPlacementCount = 0;
        this.swarmPieceType = null;
        this.points[this.currentPlayer] = 0;
        this.endPlacement();
    }
    isValidPlacement(pos, player) {
        if (this.getPieceAt(pos)) return false; // Casella già occupata 

        const playerRows = player === WHITE ? [7, 8, 9] : [0, 1, 2];
        const neutralRows = [3, 4, 5, 6];
        if (this.selectedPieceType === 'SGUSCIO' && neutralRows.includes(pos.y)) //riga valida extra sguscio
            return true; 
        return playerRows.includes(pos.y); // Controlla se la riga è valida
    }    

//fase di gioco
    getChargeProvidersAt(pos){
        if (!pos)
            return [];
        return this.pieces.filter(piece => piece && piece.isProvidingCharge(this) && piece.providesChargeTo(pos, this));
    }
    isSquareCharged(pos){
        return this.getChargeProvidersAt(pos).length > 0;
    }
    consumeChargeAt(pos){
        const providers = this.getChargeProvidersAt(pos);
        if (!providers.length)
            return;
        providers.forEach(provider => provider.consumeCharge());
    }
    getAllChargedSquares(){
        const charged = new Set();
        this.pieces.forEach(piece => {
            if (!piece || !piece.isProvidingCharge(this))
                return;
            if (typeof piece.enumerateChargedSquares === 'function') {
                (piece.enumerateChargedSquares(this) || []).forEach(pos => {
                    if (pos && pos.x >= 0 && pos.x < BOARD_WIDTH && pos.y >= 0 && pos.y < BOARD_HEIGHT)
                        charged.add(`${pos.x},${pos.y}`);
                });
            } else {
                for (let y = 0; y < BOARD_HEIGHT; y++) {
                    for (let x = 0; x < BOARD_WIDTH; x++) {
                        const coord = { x, y };
                        if (piece.providesChargeTo(coord, this))
                            charged.add(`${coord.x},${coord.y}`);
                    }
                }
            }
        });
        return Array.from(charged).map(key => {
            const [xStr, yStr] = key.split(',');
            return { x: Number(xStr), y: Number(yStr) };
        });
    }
    tickChargeCooldownForPlayer(player){
        if (!player)
            return;
        this.pieces.forEach(piece => {
            if (piece && piece.player === player)
                piece.tickChargeCooldown();
        });
    }

    capture(capturedPiece, source = null, fromPosition = null) {
        if(!capturedPiece) return; // Controlla se i parametri sono validi
        this.removeCaptured(capturedPiece, source);
        this.reactToCapture(capturedPiece, source, fromPosition);
    }
    // Prima metà di capture: il pezzo esce di scena, senza reazioni. Il
    // Cervorollante la usa lungo la corsa e fa reagire a corsa finita.
    removeCaptured(capturedPiece, source = null) {
        const capturingPiece = source && typeof source === 'object' ? source : null;
        if (capturedPiece && typeof capturedPiece.onCaptured === 'function')
            capturedPiece.onCaptured(this, capturingPiece);
        this.pieces = this.pieces.filter(p => p.id !== capturedPiece.id); // Rimuove per ID
        // Mossa extra della Cicaciara: conta solo la cattura di un pezzo
        // dell'avversario di chi muove, non le autocatture (Sguscio proprio...)
        if (capturedPiece.player !== this.currentPlayer)
            this.lastTurnCapture = true;
    }
    // Seconda metà di capture: le reazioni alla cattura (Forbicissima) e la
    // chiamata di un robot della Corona.
    reactToCapture(capturedPiece, source = null, fromPosition = null) {
        const capturingPiece = source && typeof source === 'object' ? source : null;
        // per ogni pezzo chiama handle reacriveabilitis
        this.pieces.forEach(p => {
                if (!this.pieces.includes(p)) // catturato da una reazione precedente: non reagisce più
                    return;
                p.handleReactiveAbilities(this, capturedPiece); // Passa la posizione del pezzo catturato
        });
        if (capturingPiece)
            this._handleFriendlySummon(capturingPiece, capturedPiece, fromPosition);
    }
    basicMove(piece, newPosition) {      
        // Controlla se c'� un pezzo da catturare nella destinazione
        const capturedPiece = this.getPieceAt(newPosition);
        const fromPosition = { x: piece.position.x, y: piece.position.y };
        piece.position = newPosition;
        if (capturedPiece) 
            this.capture(capturedPiece, piece, fromPosition);
    }
    _handleFriendlySummon(capturingPiece, capturedPiece, fromPosition) {
        if (!capturingPiece || !capturedPiece)
            return;
        if (capturingPiece.player !== capturedPiece.player)
            return;
        if (!this.hasCrown(capturingPiece.player))
            return;
        if (typeof getPerPieceCost !== 'function' || typeof createPiece !== 'function' || typeof ROBOT_TYPES === 'undefined')
            return;
        const capturedCost = getPerPieceCost(capturedPiece.type);
        if (!Number.isFinite(capturedCost))
            return;
        const candidates = Array.from(ROBOT_TYPES).filter(type => type !== 'CROWN' && getPerPieceCost(type) < capturedCost);
        if (!candidates.length)
            return;
        candidates.sort((a, b) => getPerPieceCost(b) - getPerPieceCost(a));
        const selectedType = candidates[0];
        const spawnPositions = [];
        if (fromPosition && !this.getPieceAt(fromPosition))
            spawnPositions.push({ x: fromPosition.x, y: fromPosition.y });
        const homeRows = capturingPiece.player === WHITE ? [7, 8, 9] : [0, 1, 2];
        for (const y of homeRows) {
            for (let x = 0; x < BOARD_WIDTH; x++) {
                if (!this.getPieceAt({ x, y }))
                    spawnPositions.push({ x, y });
            }
        }
        if (!spawnPositions.length) {
            for (let y = 0; y < BOARD_HEIGHT; y++) {
                for (let x = 0; x < BOARD_WIDTH; x++) {
                    if (!this.getPieceAt({ x, y }))
                        spawnPositions.push({ x, y });
                }
            }
        }
        const spawnPos = spawnPositions.find(Boolean);
        if (!spawnPos)
            return;
        const newPiece = createPiece(selectedType, capturingPiece.player, { x: spawnPos.x, y: spawnPos.y });
        if (newPiece)
            this.pieces.push(newPiece);
    }
getPieceAt(pos) {
        if (!pos || typeof pos.x !== 'number' || typeof pos.y !== 'number') 
            return undefined;
        
        return this.pieces.find((p) => {
            if (!p || !p.position)
                return false;
            return p.position.x === pos.x && p.position.y === pos.y;
        });
    }
    getOpponent(player) {
        return player === WHITE ? BLACK : WHITE;
    }
    hasCrown(player){
        return this.pieces.some(p => p && p.player === player && p.type === 'CROWN');
    }
    canFriendlyCapture(player){
        return this.hasCrown(player);
    }
    getKingPiece(player) {
        return this.pieces.find(p => (p.type === 'SGUSCIOPENDRA' || p.type === 'RE' || p.type === 'CROWN') && p.player === player) || null;
    }
    hasKing(player) {
        return !!this.getKingPiece(player);
    }
    /**
     * La partita finisce appena un re viene catturato, chiunque sia a
     * perderlo (anche chi sta muovendo). Se nella stessa mossa spariscono
     * entrambi i re è patta. Restituisce true se la partita è finita.
     */
    checkKingCapture() {
        if ([WHITE_WIN, BLACK_WIN, DRAW].includes(this.phase))
            return true;
        const whiteKing = this.hasKing(WHITE);
        const blackKing = this.hasKing(BLACK);
        if (whiteKing && blackKing)
            return false;
        if (!whiteKing && !blackKing)
            this.phase = DRAW;
        else
            this.phase = whiteKing ? WHITE_WIN : BLACK_WIN;
        return true;
    }
    handlePlayClick(pos) {
        const clickedPiece = this.getPieceAt(pos);

        if (this.selectedPiece) {
            // Pezzo selezionato: verifica se il click è una mossa valida (ora include anche le mosse speciali)
            const validMove = this.validMoves.find(move => move.x === pos.x && move.y === pos.y);
            if (validMove)
                this.selectedPiece.executeMove(validMove, this,true);
            else {
                this.clearSelection();
                if (clickedPiece && clickedPiece.player === this.currentPlayer) 
                    this.selectPiece(pos);
            }
        } else if (clickedPiece && clickedPiece.player === this.currentPlayer)
                this.selectPiece(pos);

        this.aggiorna();
    }
    handleTermicidialiClick(pos) {
        const clickedPiece = this.getPieceAt(pos); // Usa getPieceAt
        const piece = this.selectedPiece;
        if (piece && piece.type === 'TERMICIDIALI') {
            // A Termicidiali is selected, check if the click is a valid move
            const validMove = this.validMoves.find(m => m.x === pos.x && m.y === pos.y); // Rinominato 'move' a 'm' per evitare shadowing
            if (validMove)
                piece.executeMove(validMove, this,true);
        } else if (clickedPiece && clickedPiece.player === this.currentPlayer && clickedPiece.type==="TERMICIDIALI" && !this.termicidialiMovedThisTurn.includes(clickedPiece.id))
            this.selectPiece(pos); 
        this.aggiorna();
    }
    handleCicaciaraExtraClick(pos) {
        const clickedPiece = this.getPieceAt(pos); // Usa getPieceAt
    
        if (this.selectedPiece && this.selectedPiece.type === 'CICACIARA') {
            const validMove = this.validMoves.find(move => move.x === pos.x && move.y === pos.y);
            if (validMove)
                this.selectedPiece.executeMove(validMove, this, true);
            this.clearSelection(); 
        }else if (clickedPiece && clickedPiece.player === this.currentPlayer && clickedPiece.type==="CICACIARA")
            this.selectPiece(pos);

        this.aggiorna();
    }
    endTurn(flag) {
        const suppressSideEffects = this.isSideEffectsSuppressed();

        // Controllo Promozione (Pedone, Oniscoglio) — skip durante ricerca AI
        if (!suppressSideEffects) {
            this.pieces.forEach(p=>{
                if(p.canEvolve(this))
                    p.evolve(this);
            });
        }

        // se un giocatore non ha il re o lo sguscio in gioco
        this.checkKingCapture();

        if (!suppressSideEffects)
            this.clearSelection();

        //inverti giocatore attuale
        this.currentPlayer = this.currentPlayer === WHITE ? BLACK : WHITE;
        if (!suppressSideEffects)
            this.tickChargeCooldownForPlayer(this.currentPlayer);
        //gestione cicaciara
        if(this.lastTurnCapture && ![WHITE_WIN, BLACK_WIN, DRAW].includes(this.phase) && // a partita finita non si gioca più
           this.pieces.filter(p => p.player === this.currentPlayer).find(p => p.type === 'CICACIARA'))
            this.phase= CICACIARA_MOVE;
        if (this.phase === CICACIARA_MOVE) {
            if (!suppressSideEffects) {
                const cicaciaraMoves = this._generatePhaseMoves(this.currentPlayer);
                if (cicaciaraMoves.length === 0)
                    this.phase = PLAY;
            } else {
                // Durante la ricerca AI, assumi che la cicaciara possa muovere (verranno generate mosse nel nodo figlio)
                // Se non ci sono catture possibili, la fase tornerà PLAY al prossimo turno
            }
        }
        this.lastTurnCapture=false;

        //controllo abilità inizio turno (skip durante la ricerca AI per performance)
        if (!suppressSideEffects) {
            this.pieces.forEach(p=>{
                p.startTurnAbility(this);
            });
        }

        if (!suppressSideEffects) {
            if (![WHITE_WIN, BLACK_WIN, DRAW].includes(this.phase)) {
                const evaluablePhase = this.phase === PLAY || this.phase === CICACIARA_MOVE || this.phase === TERMICIDIALI_MOVE;
                const defender = this.currentPlayer;
                const attacker = this.getOpponent(defender);
                if (evaluablePhase && this.hasKing(defender) && this.hasKing(attacker)) {
                    const inCheck = this.isInCheck(defender);
                    // Sempre, con qualsiasi numero di pezzi: la ricerca si ferma
                    // al primo turno legale trovato, quindi di solito costa poco.
                    const hasLegalTurn = this.playerHasLegalTurn(defender);

                    this.checkedPlayer = inCheck ? defender : null;
                    if (!hasLegalTurn) {
                        // Regola: chi non ha mosse legali perde, con o senza
                        // scacco. Lo stallo-patta produceva ~79% di patte fra
                        // motori deboli (board bloccati); cosi' il segnale e'
                        // molto piu' forte e il gioco cambia poco.
                        this.phase = attacker === WHITE ? WHITE_WIN : BLACK_WIN;
                        this.checkedPlayer = null;
                    }
                } else {
                    this.checkedPlayer = null;
                }
            } else {
                this.checkedPlayer = null;
            }
        }

        if (!suppressSideEffects)
            this.request = { requestedBy: null, type: null };
        // Salva lo stato all'inizio del nuovo turno, solo se non è una fase terminale
        if (![WHITE_WIN, BLACK_WIN, DRAW].includes(this.phase) && !suppressSideEffects)
            this._pushHistorySnapshot();

        if(flag && !suppressSideEffects) // flag è un parametro passato a endTurn, di solito true per aggiornare UI
            this.aggiorna();

        // Attiva l'AI se è il suo turno (fase PLAY, CICACIARA_MOVE, TERMICIDIALI_MOVE)
        if (!suppressSideEffects && ![WHITE_WIN, BLACK_WIN, DRAW, SETUP].includes(this.phase)) {
            if (this.mode === 'AI' && this.currentPlayer === BLACK)
                this.triggerAlphaBetaAI();
            if (this.mode === 'LLM' && this.currentPlayer === BLACK)
                this.LLMPlay();
        }
    }

    //gestione salvataggi
    getGameState(clear=false) {// Restituisce lo stato del gioco in un formato serializzabile. se si passa true non da hystory
        const state = {
            mode: this.mode,
            gameCode: this.gameCode,
            status: this.status,
            matchType: this.matchType,
            ranked: Boolean(this.ranked),
            phase: this.phase,
            currentPlayer: this.currentPlayer,
            points: {
                [WHITE]: this.points[WHITE],
                [BLACK]: this.points[BLACK]
            },
            pieces: this.pieces.map(p => ({
                id: p.id,
                type: p.type,
                player: p.player,
                position: { ...p.position },
                timer: p.timer, // AGGIUNTO timer
                chargeCooldown: p.chargeCooldown ?? 0
            })),
            selectedPieceType: this.selectedPieceType,
            swarmPlacementCount: this.swarmPlacementCount,
            setupTurnCounter: this.setupTurnCounter,
            swarmPieceType: this.swarmPieceType,
            termicidialiMovedThisTurn: [...this.termicidialiMovedThisTurn],
            lastTurnCapture: this.lastTurnCapture,
            termiticiEvolved: { [WHITE]: !!this.termiticiEvolved[WHITE], [BLACK]: !!this.termiticiEvolved[BLACK] },
            familyOptions: { [WHITE]: [...this.familyOptions[WHITE]], [BLACK]: [...this.familyOptions[BLACK]] },
            families: {
                [WHITE]: this.families[WHITE] ? [...this.families[WHITE]] : null,
                [BLACK]: this.families[BLACK] ? [...this.families[BLACK]] : null,
            },
            selectedPieceId: this.selectedPiece ? this.selectedPiece.id : null,
            checkedPlayer: this.checkedPlayer,
            request: { ...this.request },
            model: this.model||'',
            strategy: this.strategy||'',
            chatMessages: this.chatMessages.slice(-MAX_CHAT_MESSAGES).map(message => ({
                id: message.id,
                text: message.text,
                author: message.author,
                playerColor: message.playerColor,
                timestamp: message.timestamp
            })),
        };
        // Il motore avversario (arena), per riprendere la partita contro di lui
        // dopo un ricaricamento. Solo se c'è: gli altri stati restano uguali.
        if (this.engine && typeof this.engine.id === 'string')
            state.engineId = this.engine.id;
     if (!clear)
        state.turnHistoryStates = [...this.turnHistoryStates];
    state[STATE_OWNER] = this;
    state[PIECE_REFS] = this.pieces.slice(); // gli oggetti d'origine, riusati da loadGameState
    return state;
    }
    loadGameState(gameState) {// Carica lo stato del gioco da un oggetto serializzabile
        if (!gameState)
            return;
        const suppressSideEffects = this.isSideEffectsSuppressed();
        // --- Load Core State & Metadata ---
        this.mode = gameState.mode;
        this.gameCode = gameState.gameCode;
        this.status = gameState.status;
        this.matchType = gameState.matchType || this.matchType || 'casual';
        this.ranked = Boolean(gameState.ranked);
        this.phase = gameState.phase;
        this.currentPlayer = gameState.currentPlayer;

        // --- Load Player State ---
        this.points = { // Sovrascrive l'oggetto players esistente
            [WHITE]: gameState.points[WHITE],
            [BLACK]: gameState.points[BLACK]
        };
        
        // --- Load Pieces ---
        // Uno snapshot di questa stessa partita riporta indietro gli oggetti da
        // cui è stato preso (vedi PIECE_REFS): i riferimenti già in giro restano validi.
        const pieceRefs = gameState[STATE_OWNER] === this ? gameState[PIECE_REFS] : null;
        this.pieces = gameState.pieces.map((pieceData, index) => {
            if (!pieceData)
                return null;
            // Assicura che timer sia un numero; usa 0 se pieceData.timer non è definito o non è un numero valido.
            const pieceTimer = (typeof pieceData.timer === 'number' && !isNaN(pieceData.timer)) ? pieceData.timer : 0;
            const pieceChargeCooldown = (typeof pieceData.chargeCooldown === 'number' && !isNaN(pieceData.chargeCooldown)) ? pieceData.chargeCooldown : 0;
            const previous = pieceRefs ? pieceRefs[index] : null;
            if (previous && previous.id === pieceData.id && previous.type === pieceData.type) {
                previous.restoreState(pieceData.player, { ...pieceData.position }, pieceTimer, pieceChargeCooldown);
                return previous;
            }
            const newPiece = createPiece(
                pieceData.type,
                pieceData.player,
                pieceData.position,
                pieceData.id,
                pieceTimer, // Passa il timer recuperato (o default)
                pieceChargeCooldown
            );
            return newPiece;
        }).filter(p => p != null); // Filtra via qualsiasi null (es. da tipi di pezzi sconosciuti in createPiece)

        // --- Load Setup State ---
        this.selectedPieceType = gameState.selectedPieceType;
        this.swarmPlacementCount = gameState.swarmPlacementCount;
        this.setupTurnCounter = gameState.setupTurnCounter;
        this.swarmPieceType = gameState.swarmPieceType;

        // --- Load Play / Special State ---
        // Copia: le simulazioni vi aggiungono id e non devono sporcare lo snapshot
        this.termicidialiMovedThisTurn = [...(gameState.termicidialiMovedThisTurn || [])];
        this.lastTurnCapture = gameState.lastTurnCapture;
        const evolved = gameState.termiticiEvolved;
        const legacyEvolved = !!gameState.hasTermiticiEvolve; // salvataggi vecchi: un solo flag per entrambi
        this.termiticiEvolved = {
            [WHITE]: evolved ? !!evolved[WHITE] : legacyEvolved,
            [BLACK]: evolved ? !!evolved[BLACK] : legacyEvolved
        };
        this.checkedPlayer = gameState.checkedPlayer || null;
        this._loadFamilies(gameState);
        // Online (e nelle istantanee della storia) lo stato non porta la chat:
        // quella in corso resta com'è.
        if (Array.isArray(gameState.chatMessages))
            this.chatMessages = gameState.chatMessages
                .filter(msg => msg && typeof msg.text === 'string')
                .map(msg => ({
                    id: msg.id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                    text: msg.text,
                    author: msg.author || 'Giocatore',
                    playerColor: msg.playerColor,
                    timestamp: typeof msg.timestamp === 'number' ? msg.timestamp : Date.now()
                })).slice(-MAX_CHAT_MESSAGES);

        // --- Load Online State ---
        this.request = { ...gameState.request };
        // --- Load Turn History States ---
        // Gli snapshot di getGameState(true) (simulazioni) non hanno la storia:
        // in quel caso si tiene quella attuale invece di azzerarla.
        if (Array.isArray(gameState.turnHistoryStates))
            this.turnHistoryStates = [...gameState.turnHistoryStates];

        // --- Load Selection & Recalculate Valid Moves ---
        this.selectedPiece = this.pieces.find(p => p.id === gameState.selectedPieceId) || null;
        if (this.selectedPiece && !suppressSideEffects)
            this.validMoves = this.selectedPiece.getValidMoves(this);
        else
            this.validMoves = [];

        this.model = gameState.model;
        this.strategy = gameState.strategy; 

        //aggiornamento UI dopo il caricamento dello stato, senza salvare di nuovo
        if (!this.isSideEffectsSuppressed())
            this._onStateChange();
    }

    /**
     * Fazioni dallo stato. I salvataggi di prima delle fazioni non le hanno:
     * le opzioni vengono dalla modalità, la scelta dai pezzi già piazzati
     * (se sono al massimo di due fazioni); chi non ha ancora pezzi sceglie.
     */
    _loadFamilies(gameState) {
        const saved = gameState.families;
        const options = gameState.familyOptions;
        // Via veloce (le simulazioni caricano stati di continuo): uno stato
        // scritto da getGameState è già pulito. Quelli online li ripulisce
        // online-state.js prima di arrivare qui.
        if (options && saved && Array.isArray(options[WHITE]) && Array.isArray(options[BLACK])) {
            this.familyOptions = { [WHITE]: [...options[WHITE]], [BLACK]: [...options[BLACK]] };
            this.families = {
                [WHITE]: Array.isArray(saved[WHITE]) ? [...saved[WHITE]] : null,
                [BLACK]: Array.isArray(saved[BLACK]) ? [...saved[BLACK]] : null,
            };
            return;
        }
        // Contro un motore le opzioni sono le fazioni che conosce (vedi il costruttore).
        const engineOptions = this.engine
            ? { [WHITE]: engineFamilies(this.engine), [BLACK]: engineFamilies(this.engine) }
            : null;
        if (options || saved) {
            this._initFamilies(this.mode, options || engineOptions, saved);
            return;
        }
        const inferred = {};
        [WHITE, BLACK].forEach(player => {
            const used = this.familiesUsedBy(player);
            if (used.length === FAMILY_LIMIT)
                inferred[player] = used;
        });
        this._initFamilies(this.mode, engineOptions, inferred);
        // Una partita già iniziata con tre fazioni resta com'era: nessun limite.
        if (this.phase !== SETUP)
            [WHITE, BLACK].forEach(player => {
                if (!this.families[player])
                    this.familyOptions[player] = [...FAMILIES];
            });
    }

    addChatMessage({ text, playerColor = null, authorName = 'Giocatore' } = {}) {
        if (typeof text !== 'string')
            return;

        const trimmed = text.trim();
        if (!trimmed)
            return;

        const limitedText = trimmed.slice(0, MAX_CHAT_MESSAGE_LENGTH).trim();
        if (!limitedText)
            return;

        const normalizedColor = playerColor === WHITE || playerColor === BLACK ? playerColor : null;
        // Online la chat è una sottocollezione della partita: il messaggio
        // torna a entrambi dall'ascolto della chat, senza toccare lo stato.
        if (this.mode === 'online') {
            if (typeof window.sendOnlineChatMessage === 'function')
                window.sendOnlineChatMessage(this.gameCode, { text: limitedText, color: normalizedColor || this.localPlayerColor })
                    .catch(error => console.error('[Game.js] Messaggio di chat non inviato:', error));
            return;
        }
        const timestamp = Date.now();
        const message = {
            id: `${timestamp}-${Math.random().toString(36).slice(2, 8)}`,
            text: limitedText,
            author: authorName || 'Giocatore',
            playerColor: normalizedColor,
            timestamp
        };

        const recentMessages = this.chatMessages.slice(-MAX_CHAT_MESSAGES + 1);
        recentMessages.push(message);
        this.chatMessages = recentMessages;
        this.aggiorna();
    }
    getOfflineSave() {// Carica lo stato del gioco da localStorage
        try {
            const savedData = localStorage.getItem(LOCAL_SAVE_KEY);
            if (savedData === null) 
                return null; // Nessun salvataggio trovato
            return JSON.parse(savedData); // Prova a parsare il JSON
        } catch (error) {
            console.error("[Offline Load] Errore durante il recupero o il parsing dello stato da localStorage:", error);
            localStorage.removeItem(LOCAL_SAVE_KEY);
            return null; // Errore o dato corrotto
        }
    }
    async save() {
        if (this.isSideEffectsSuppressed())
            return;
        const gameState = this.getGameState();
        if (!gameState) { // Lancia un errore se non si può ottenere lo stato
            console.error("[Game.js] save: Stato del gioco non disponibile per il salvataggio.");
            throw new Error("Stato del gioco non disponibile per il salvataggio.");
        }

        if (this.mode === 'local' || this.mode === 'LLM' || this.mode === 'AI') {
            const persistence = window.LocalGamePersistence;
            if (persistence && typeof persistence.saveLocalGameState === 'function') {
                try {
                    await persistence.saveLocalGameState(gameState);
                } catch (error) {
                    console.error("[Game.js] save: Errore salvataggio della partita locale:", error);
                    alert("Errore: impossibile salvare la partita. Verifica la connessione o lo spazio disponibile.");
                    throw error;
                }
            } else {
                try {
                    localStorage.setItem(LOCAL_SAVE_KEY, JSON.stringify(gameState));
                } catch (error) {
                    console.error("[Game.js] save: Errore salvataggio in localStorage:", error);
                    alert("Errore: Impossibile salvare la partita localmente. Lo spazio di archiviazione potrebbe essere pieno.");
                    throw error;
                }
            }
        } else if (this.mode === 'online') {
            if (!this.gameCode) {
                console.error("[Game.js] save: Impossibile salvare online: gameCode mancante!");
                throw new Error("Impossibile salvare online: gameCode mancante!");
            }
            // Più aggiorna() nello stesso click (mossa, fine turno, ...)
            // diventano una sola scrittura, con lo stato finale.
            if (!this._onlineSaveScheduled) {
                this._onlineSaveScheduled = true;
                Promise.resolve().then(() => this._flushOnlineSave());
            }
        }
    }

    /** Stato da inviare online: niente chat, selezione o richieste; storia limitata. */
    getOnlineState() {
        return normalizeOnlineState(this.getGameState(), {
            gameCode: this.gameCode,
            matchType: this.matchType,
            ranked: this.ranked,
        });
    }

    async _flushOnlineSave() {
        this._onlineSaveScheduled = false;
        if (this.mode !== 'online' || this.onlineFinished || this.isSideEffectsSuppressed())
            return;
        // Nello stato salvato tocca all'avversario: le regole rifiuterebbero
        // la scrittura (e non c'è nulla di nostro da scrivere).
        if (this._remoteTurn && this.localPlayerColor && this._remoteTurn !== this.localPlayerColor)
            return;
        const state = this.getOnlineState();
        if (!state) {
            console.error('[Game.js] Stato online non valido: non inviato.');
            return;
        }
        const key = stableStringify(state);
        // Solo selezione, o nulla di cambiato: nessuna scrittura.
        if (key === this._onlineStateKey)
            return;
        if (this.turnHistoryStates.length > ONLINE_HISTORY_LIMIT)
            this.turnHistoryStates = this.turnHistoryStates.slice(-ONLINE_HISTORY_LIMIT);
        this._onlineStateKey = key;
        this.onlineVersion += 1;
        this._remoteTurn = state.currentPlayer;
        if (state.phase === WHITE_WIN || state.phase === BLACK_WIN || state.phase === DRAW)
            this.onlineFinished = true;
        try {
            // Anche lo stato finale va inviato: è così che l'avversario
            // scopre di aver perso (o che la partita è patta).
            await window.writeOnlineGameState(this.gameCode, state, this.onlineVersion);
        } catch (error) {
            // Rifiutata (l'altro ha scritto prima, o non era il nostro turno
            // nello stato del server): ci si riallinea al server.
            console.warn("[Game.js] Scrittura online rifiutata, riallineamento allo stato del server:", error?.code || error);
            this._onlineStateKey = null;
            await this.resyncOnline();
            if (error?.code !== 'permission-denied' && error?.code !== 'failed-precondition')
                alert("Errore di sincronizzazione con il server. La partita potrebbe non essere aggiornata.");
        }
    }

    async resyncOnline() {
        if (typeof window.getFirestoreGameState !== 'function')
            return;
        const data = await window.getFirestoreGameState(this.gameCode);
        if (data && this.applyOnlineSnapshot(data, { force: true }))
            this._onStateChange();
    }

    /**
     * Applica il documento partita (già ripulito da firebase.js). Restituisce
     * true se qualcosa di visibile è cambiato.
     */
    applyOnlineSnapshot(data, { force = false } = {}) {
        if (!data || !data.gameState)
            return false;
        let changed = false;
        this.onlineVersion = data.version || 0;
        this.onlinePlayers = { [WHITE]: data.player1Id || null, [BLACK]: data.player2Id || null };
        this.onlineLastMoveAtMs = data.lastMoveAt?.toMillis?.() ?? this.onlineLastMoveAtMs;
        this._remoteTurn = data.gameState.currentPlayer;

        const incomingKey = stableStringify(data.gameState);
        const current = this.getOnlineState();
        if (force || !current || stableStringify(current) !== incomingKey) {
            this.loadGameState(data.gameState);
            changed = true;
        }
        this._onlineStateKey = incomingKey;

        const offer = normalizeOffer(data.offer);
        const request = offer ? { requestedBy: offer.by, type: offer.type } : { requestedBy: null, type: null };
        if (request.type !== this.request?.type || request.requestedBy !== this.request?.requestedBy)
            changed = true;
        this.request = request;

        const finished = data.status === 'finished';
        const resultPhase = phaseForResult(data.result);
        if (finished !== this.onlineFinished || (resultPhase && this.phase !== resultPhase))
            changed = true;
        this.onlineFinished = finished;
        this.onlineResult = data.result || null;
        if (finished && resultPhase) {
            this.phase = resultPhase;
            this.clearSelection();
        }
        return changed;
    }
    aggiorna(){//sincronizza e aggiorna dom
        if (this.isSideEffectsSuppressed())
            return;
        this.save();
        this._onStateChange();
    }
//ALTRI BOTTONI
    async requestUndo() {
        if (this.mode === 'local' || this.mode === 'LLM' || this.mode === 'AI')
            this.undo(); // Azione diretta in locale
        else {
            // Online l'annullamento lo chiede chi ha appena mosso (quando tocca
            // all'altro), una richiesta alla volta.
            if (this.onlineFinished || this.request?.type || this.currentPlayer === this.localPlayerColor)
                return;
            await this._sendOnlineOffer({ type: 'undo', by: this.localPlayerColor });
        }
    }
    async rejectUndo() {
        if (this.mode === 'online') {
            await this._sendOnlineOffer(null);
            return;
        }
        this.request = { requestedBy: null, type: null };
        this.aggiorna();
    }
    /**
     * Torna all'inizio di un turno precedente (la storia ha uno snapshot per
     * ogni inizio turno).
     * - A metà turno (sciame in corso, Termicidiali già mossi) o a partita
     *   finita si torna all'inizio del turno in corso; altrimenti a quello prima.
     * - Contro l'AI o un LLM si torna sempre a un turno di chi gioca: si
     *   annulla anche la risposta del computer, che se no avrebbe il turno e
     *   non muoverebbe più. Se prima non c'è nessun turno suo, il computer
     *   rigioca da lì.
     */
    undo() {
        // mentre il computer pensa la sua mossa arriverebbe su uno stato cambiato
        if (this.aiThinking || this._llmBusy)
            return;
        // Online si annulla solo accettando la richiesta dell'avversario.
        if (this.mode === 'online'
            && (this.onlineFinished || this.request?.type !== 'undo' || this.request.requestedBy === this.localPlayerColor))
            return;
        const history = this.turnHistoryStates;
        let target = history.length - 1;
        if (target < 0)
            return;
        if (this._sameTurnState(history[target]))
            target--;
        const computerMode = this.mode === 'AI' || this.mode === 'LLM';
        const human = this.localPlayerColor || WHITE; // il computer gioca sempre il Nero
        if (computerMode)
            while (target > 0 && history[target].currentPlayer !== human)
                target--;
        if (target < 0)
            return;
        this.turnHistoryStates = history.slice(0, target + 1);
        const stateToLoad = this._cloneSnapshot(this.turnHistoryStates[target]);
        if (!stateToLoad)
            return;
        stateToLoad.turnHistoryStates = this.turnHistoryStates.map(snapshot => this._cloneSnapshot(snapshot));
        this.undoCount = (this.undoCount || 0) + 1; // la UI lo guarda per non animare catture
        this.loadGameState(stateToLoad);
        this.request = { requestedBy: null, type: null };
        this.aggiorna();
        if (computerMode && this.currentPlayer !== human) {
            if (this.mode === 'AI') this.triggerAlphaBetaAI();
            else this.LLMPlay();
        }
    }
    // Lo stato attuale è ancora quello di inizio turno salvato nella storia?
    _sameTurnState(snapshot) {
        if (!snapshot)
            return false;
        const key = s => JSON.stringify([
            s.phase, s.currentPlayer, s.points?.[WHITE], s.points?.[BLACK], s.swarmPlacementCount || 0,
            // la scelta delle fazioni conta come un'azione del turno: annullarla
            // riporta all'inizio del turno, non a quello prima
            s.families?.[WHITE] || null, s.families?.[BLACK] || null,
            (s.pieces || []).map(p => [p.id, p.type, p.player, p.position?.x, p.position?.y, p.timer || 0]),
        ]);
        return key(snapshot) === key(this.getGameState(true));
    }
    // Proposta, ritiro o rifiuto online: campo `offer` della partita, che
    // l'altro vede subito. Lo stato di gioco non si tocca.
    async _sendOnlineOffer(offer) {
        const previous = this.request;
        this.request = offer ? { requestedBy: offer.by, type: offer.type } : { requestedBy: null, type: null };
        this._onStateChange();
        try {
            await window.setOnlineOffer(this.gameCode, offer);
        } catch (error) {
            console.warn('[Game.js] Richiesta online non accettata dal server:', error?.code || error);
            this.request = previous;
            await this.resyncOnline();
        }
    }
    _isGameOver() {
        return this.phase === WHITE_WIN || this.phase === BLACK_WIN || this.phase === DRAW;
    }
    // Chiude la partita online con un risultato (patta accettata, abbandono,
    // vittoria per abbandono). Il server la registra e ne calcola l'ELO.
    async _finishOnline(action, phase) {
        try {
            await action();
        } catch (error) {
            console.warn('[Game.js] Chiusura della partita rifiutata dal server:', error?.code || error);
            await this.resyncOnline();
            return false;
        }
        this.onlineFinished = true;
        this.request = { requestedBy: null, type: null };
        this.phase = phase;
        this.clearSelection();
        this._onStateChange();
        return true;
    }
    async requestDraw() {
        if (this._isGameOver())
            return;
        if (this.mode === 'online') {
            if (this.onlineFinished || this.request?.type)
                return;
            await this._sendOnlineOffer({ type: 'draw', by: this.localPlayerColor });
            return;
        }
        // Due giocatori sulla stessa scacchiera: basta che siano d'accordo.
        if (this.mode === 'local') {
            if (!window.confirm('Dichiarate la partita patta?'))
                return;
            this.phase = DRAW;
            this.clearSelection();
            this.aggiorna();
        }
        // Contro AI o LLM la patta non c'è (il pulsante è nascosto).
    }
    async acceptDraw() {
        if (this.mode !== 'online' || this.onlineFinished)
            return;
        if (this.request?.type !== 'draw' || this.request.requestedBy === this.localPlayerColor)
            return;
        await this._finishOnline(() => window.acceptOnlineDraw(this.gameCode), DRAW);
    }
    async rejectDraw() {
        if (this.mode !== 'online' || this.request?.type !== 'draw')
            return;
        await this._sendOnlineOffer(null);
    }
    // Abbandono: vince l'avversario.
    async resign() {
        if (this._isGameOver())
            return;
        if (this.mode === 'online') {
            if (this.onlineFinished || !this.localPlayerColor)
                return;
            if (!window.confirm('Abbandoni la partita? La vittoria va all\'avversario.'))
                return;
            const winnerPhase = this.localPlayerColor === WHITE ? BLACK_WIN : WHITE_WIN;
            await this._finishOnline(() => window.resignOnlineGame(this.gameCode, this.localPlayerColor), winnerPhase);
            return;
        }
        let loser = this.currentPlayer;
        if (this.mode === 'AI' || this.mode === 'LLM') {
            // Si abbandona nel proprio turno, non mentre l'avversario pensa.
            loser = this.localPlayerColor || WHITE;
            if (this.aiThinking || this.currentPlayer !== loser)
                return;
            if (!window.confirm('Abbandoni la partita?'))
                return;
        } else if (!window.confirm(`Il ${loser === WHITE ? 'Bianco' : 'Nero'} abbandona la partita?`)) {
            return;
        }
        this.phase = loser === WHITE ? BLACK_WIN : WHITE_WIN;
        this.clearSelection();
        this.aggiorna();
    }
    // Vittoria per abbandono dell'avversario (online): le regole la
    // concedono solo se tocca a lui e non si fa vivo da un po' (ora del server).
    async claimAbandonVictory() {
        if (this.mode !== 'online' || this.onlineFinished || !this.localPlayerColor)
            return false;
        if (this.currentPlayer === this.localPlayerColor)
            return false;
        const winnerPhase = this.localPlayerColor === WHITE ? WHITE_WIN : BLACK_WIN;
        return this._finishOnline(() => window.claimOnlineAbandon(this.gameCode, this.localPlayerColor), winnerPhase);
    }

    _cloneSnapshot(state) {
        return state ? JSON.parse(JSON.stringify(state)) : null;
    }

    _pushHistorySnapshot() {
        const snapshot = this.getGameState(true);
        if (!snapshot)
            return;
        // La chat non fa parte della storia: annullare una mossa non la
        // riporta indietro, e le istantanee restano piccole.
        delete snapshot.chatMessages;
        this.turnHistoryStates.push(snapshot);
    }

//helper
    selectPiece(pos) {
        this.clearSelection();
        const piece = this.getPieceAt(pos);
        if (!piece) // Nessun pezzo sulla casella cliccata
            return; 
        this.selectedPiece = piece; 
        this.validMoves = piece.getValidMoves(this);
        this.aggiorna();    
    }
    clearSelection() {
        this.selectedPiece = null;
        this.validMoves = [];
    }
    getValidMovesForPieceAt(pos) {
        const piece = this.getPieceAt(pos);
        if (piece) 
            return piece.getValidMoves(this);
        return [];
    }

    /**
     * Il re di player è sotto scacco: nel prossimo turno l'avversario ha un
     * modo vero di mangiarlo (mossa extra della Cicaciara compresa, e le
     * reazioni della Forbicissima). I robot contano solo per attacksSquare.
     */
    isInCheck(player, stateSnapshot = null) {
        const originalState = this.getGameState(true);
        let result = false;

        this.withoutSideEffects(() => {
            if (stateSnapshot)
                this.loadGameState(stateSnapshot);
            result = this._kingCanBeTaken(player);
        });

        this.withoutSideEffects(() => this.loadGameState(originalState));
        return result;
    }
    // Lavora sullo stato corrente e lo cambia: lo ripristina il chiamante.
    _kingCanBeTaken(player) {
        const attacker = this.getOpponent(player);
        if (!this.getKingPiece(player))
            return true;
        // Tocca già all'attaccante con la mossa extra della Cicaciara (il
        // difensore gli ha appena preso un pezzo): prima la Cicaciara, poi il
        // turno normale.
        const extraMove = this.currentPlayer === attacker && this.phase === CICACIARA_MOVE;

        // Nelle simulazioni endTurn non fa evolvere i pezzi, nella partita
        // vera sì: l'Oniscoglio arrivato in fondo è già Oniscontro quando
        // l'attaccante muove, e i suoi scudi coprono le 8 caselle intorno.
        // (Le altre evoluzioni non cambiano chi può mangiare il re.)
        this.pieces.forEach(p => {
            if (p.type === 'ONISCOGLIO' && p.canEvolve(this))
                p.evolve(this);
        });

        // Il re verrebbe preso al turno dell'attaccante, non adesso: a
        // quel punto gli Sguscio temporanei dell'attaccante sono spariti e
        // Oniscoglio/Oniscontro del difensore hanno seminato i loro scudi.
        this.currentPlayer = attacker;
        this.pieces.forEach(p => p.startTurnAbility(this));

        if (extraMove) {
            const extraMoves = this._generatePhaseMoves(attacker);
            if (extraMoves.length) {
                const base = this.getGameState(true);
                // La Cicaciara lascia uno Sguscio: il Cervorollante ci passa
                // attraverso, il Cervoceronte lo distrugge e rimbalza.
                return extraMoves.some(({ pieceId, move }) => {
                    this.loadGameState(base);
                    this.pieces.find(p => p.id === pieceId).executeMove(move, this, false);
                    if (!this.hasKing(player))
                        return true; // anche se perde il suo: scambio dei re, patta
                    if (!this.hasKing(attacker))
                        return false; // mossa che l'attaccante non può giocare
                    return this._attackerMoveTakesKing(player, attacker);
                });
            }
        }
        this.phase = PLAY;
        return this._attackerMoveTakesKing(player, attacker);
    }
    // Turno normale dell'attaccante (fase PLAY, tocca a lui).
    _attackerMoveTakesKing(player, attacker) {
        const kingPos = { ...this.getKingPiece(player).position };
        const attacks = piece => piece.player === attacker && piece.attacksSquare(this, kingPos);
        // Una Forbicissima del difensore può rendere finta la minaccia: la sua
        // reazione prende il Termitico prima che avanzi. Se invece prende
        // anche il re dell'attaccante la minaccia resta vera (scambio dei re:
        // la mossa si può giocare e la partita è patta), e il Cervorollante
        // non lo ferma più: lei reagisce a corsa finita. Solo con lei in
        // gioco si giocano per davvero le mosse che arrivano sul re.
        // I robot restano come prima: basta attacksSquare.
        if (!this.pieces.some(p => p.player === player && p.type === 'FORBICISSIMA')) {
            if (this.pieces.some(attacks))
                return true;
        } else {
            const direct = this.pieces.filter(attacks);
            if (direct.length && (direct.some(p => isRobotType(p.type)) ||
                this._directCaptureTakesKing(player, attacker, direct, kingPos)))
                return true;
        }
        // Una Forbicissima dell'attaccante vicina al re lo mangia reagendo alla
        // cattura di un pezzo del suo stesso colore (uno Sguscio preso da un
        // pezzo amico, o una catena di reazioni). Per arrivare accanto al re
        // può muoversi di 2 in diagonale: oltre 3 caselle non c'è pericolo.
        const forbicissimaNear = this.pieces.some(p => p.player === attacker && p.type === 'FORBICISSIMA' &&
            Math.max(Math.abs(p.position.x - kingPos.x), Math.abs(p.position.y - kingPos.y)) <= 3);
        return forbicissimaNear && this._captureTakesKing(player, attacker, { nodes: REACTION_NODE_LIMIT });
    }
    _directCaptureTakesKing(player, attacker, direct, kingPos) {
        const state = this.getGameState(true);
        const candidates = [];
        direct.forEach(piece => (piece.getValidMoves(this, true) || []).forEach(move => {
            if (move.x === kingPos.x && move.y === kingPos.y)
                candidates.push({ pieceId: piece.id, move });
        }));
        const taken = candidates.some(({ pieceId, move }) => {
            this.loadGameState(state);
            this.pieces.find(p => p.id === pieceId).executeMove(move, this, false);
            return !this.hasKing(player); // anche perdendo il proprio: patta
        });
        this.loadGameState(state);
        return taken;
    }
    // Senza catture non ci sono reazioni: si giocano per davvero le sole mosse
    // dell'attaccante che possono catturare (anche i gruppi di Termicidiali).
    _captureTakesKing(player, attacker, budget) {
        const state = this.getGameState(true);
        const candidates = [];
        this._generatePhasePieces(attacker).forEach(piece => {
            (piece.getValidMoves(this, true) || []).forEach(move => {
                if (this._moveMayCapture(piece, move))
                    candidates.push({ pieceId: piece.id, move });
            });
        });
        for (const { pieceId, move } of candidates) {
            if (--budget.nodes < 0)
                return false;
            this.loadGameState(state);
            const piece = this.pieces.find(p => p.id === pieceId);
            if (!piece)
                continue;
            piece.executeMove(move, this, false);
            if (!this.hasKing(player))
                return true; // anche perdendo il proprio: scambio dei re, patta
            if (!this.hasKing(attacker))
                continue;
            if (this.currentPlayer === attacker && this.phase === TERMICIDIALI_MOVE &&
                this._captureTakesKing(player, attacker, budget))
                return true;
        }
        return false;
    }
    /**
     * Resto di un turno di Termicidiali (fase TERMICIDIALI_MOVE, tocca a
     * player): c'è un modo di muovere i Termicidiali rimasti e finire il
     * turno col re al sicuro (o prendendo il re avversario)? true/false, null
     * se la ricerca supera il limite. Lavora sullo stato corrente e lo cambia.
     *
     * Gli ordini possibili di 7-8 Termicidiali sono milioni. Si provano solo
     * quelli che possono cambiare la risposta (vedi _termicidialiPlan), le
     * posizioni già viste non si rifanno, e ci si ferma appena una minaccia
     * sul re non la può più toccare nessuno.
     */
    _termicidialiCanEndSafely(player) {
        const opponent = this.getOpponent(player);
        const memo = new Map();
        const limit = {};
        let budget = TERMICIDIALI_NODE_LIMIT;
        // Prendere il re avversario va sempre bene, anche perdendo il proprio
        // nella stessa mossa (scambio dei re: patta).
        const turnEndSafe = () => !this.hasKing(opponent) || (this.hasKing(player) && !this.isInCheck(player));
        const solve = () => {
            if (!this.hasKing(opponent))
                return true;
            if (!this.hasKing(player))
                return false;
            if (this.currentPlayer !== player || this.phase !== TERMICIDIALI_MOVE)
                return turnEndSafe();
            const state = this.getGameState(true);
            const key = stateKey(state);
            if (memo.has(key))
                return memo.get(key);
            const plan = this._termicidialiPlan(player);
            let result = false;
            if (plan.unsafe) {
                result = false;
            } else if (!plan.ids.length) {
                // Restano solo Termicidiali che non cambiano la risposta: li si
                // muove come capita (se non possono, il turno finisce qui).
                result = this._moveIdleTermicidiali(player) ? solve() : turnEndSafe();
            } else {
                const options = plan.ids.map(id => ({ id, moves: this.pieces.find(p => p.id === id).getValidMoves(this, true) || [] }));
                if (!options.some(option => option.moves.length)) {
                    result = turnEndSafe(); // nessuno può muovere: come _exploreTurn
                } else {
                    search: for (const { id, moves } of options) {
                        for (const move of moves) {
                            if (--budget < 0)
                                throw limit;
                            this.loadGameState(state);
                            this.pieces.find(p => p.id === id).executeMove(move, this, false);
                            if (solve()) {
                                result = true;
                                break search;
                            }
                        }
                    }
                }
            }
            memo.set(key, result);
            return result;
        };
        try {
            return solve();
        } catch (error) {
            if (error === limit)
                return null;
            throw error;
        }
    }
    // Muove, uno per volta, i Termicidiali rimasti senza catturare nulla.
    // false se si blocca prima della fine del turno.
    _moveIdleTermicidiali(player) {
        while (this.currentPlayer === player && this.phase === TERMICIDIALI_MOVE) {
            let moved = false;
            for (const piece of this._generatePhasePieces(player)) {
                const move = (piece.getValidMoves(this, true) || []).find(m => !this.getPieceAt(m));
                if (move) {
                    piece.executeMove(move, this, false);
                    moved = true;
                    break;
                }
            }
            if (!moved)
                return false;
        }
        return true;
    }
    /**
     * Quali Termicidiali rimasti possono cambiare la risposta di
     * _termicidialiCanEndSafely? { ids, unsafe }. unsafe: c'è una minaccia sul
     * re che nessuno di loro può più toccare, quindi nessun modo di finire il
     * turno è sicuro.
     *
     * Contano le "caselle calde": quelle fra il re e un pezzo avversario che
     * lo può prendere in linea (Torre, Alfiere, Regina, Cervorollante,
     * Cervoceronte) e le caselle dei pezzi che lo minacciano; se il difensore
     * ha una Forbicissima, anche le caselle intorno a lei e quelle dove i
     * pezzi avversari catturano insieme al re (fronte dei Termitici e della
     * Necromantide). Un Termicidiale conta se può entrare, uscire o catturare
     * in una casella calda, se ha una cattura qualsiasi, o se è a due caselle
     * da uno che conta (possono contendersi una casella, o bloccarsi). Gli
     * altri, comunque si muovano, lasciano la risposta com'è: si muovono per
     * ultimi, in un modo qualsiasi.
     * Con robot in gioco, una Cicaciara avversaria (mossa extra) o una
     * Forbicissima avversaria che può reagire contano tutti.
     */
    _termicidialiPlan(player) {
        const opponent = this.getOpponent(player);
        const kingPos = this.getKingPiece(player).position;
        const remaining = this._generatePhasePieces(player);
        const distance = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
        const guardians = this.pieces.filter(p => p.player === player && p.type === 'FORBICISSIMA');
        const guarded = guardians.length > 0;
        const scissors = this.pieces.filter(p => p.player === opponent && p.type === 'FORBICISSIMA');
        const hasCicaciara = this.pieces.some(p => p.player === opponent && p.type === 'CICACIARA');
        // Robot, o Forbicissime dei due colori che possono reagire a catena:
        // contano tutti.
        const complex = this.pieces.some(p => isRobotType(p.type)) ||
            scissors.some(f => guardians.some(g => distance(f.position, g.position) <= 2));
        if (complex)
            return { unsafe: false, ids: remaining.map(p => p.id) };

        const hot = [];
        // Mossa extra della Cicaciara già guadagnata dall'avversario: contano
        // le caselle dove può atterrare (è obbligatoria: occuparle gliela
        // cambia) e quelle intorno alle sue Forbicissime (se atterra su uno
        // Sguscio accanto a loro, reagiscono prima della mossa normale).
        const extraMove = hasCicaciara && this.lastTurnCapture;
        if (extraMove) {
            this.pieces.filter(p => p.player === opponent && p.type === 'CICACIARA').forEach(c => {
                for (let dx = -2; dx <= 2; dx++)
                    for (let dy = -2; dy <= 2; dy++)
                        hot.push({ x: c.position.x + dx, y: c.position.y + dy });
            });
            scissors.forEach(f => hot.push(...Object.values(DIRECTIONS).map(dir => ({ x: f.position.x + dir.x, y: f.position.y + dir.y }))));
        }
        const threats = [];
        const around = pos => Object.values(DIRECTIONS).map(dir => ({ x: pos.x + dir.x, y: pos.y + dir.y })).concat([{ ...pos }]);
        // Una Forbicissima avversaria vicina al re reagisce a una cattura a
        // due caselle da lei (anche dove atterra lei stessa): contano quelle
        // caselle e le linee dei pezzi avversari che ci arrivano.
        const reactionZone = [];
        scissors.filter(f => distance(f.position, kingPos) <= 3).forEach(f => {
            for (let x = f.position.x - 2; x <= f.position.x + 2; x++)
                for (let y = f.position.y - 2; y <= f.position.y + 2; y++)
                    if (x >= 0 && x < BOARD_WIDTH && y >= 0 && y < BOARD_HEIGHT)
                        reactionZone.push({ x, y });
        });
        hot.push(...reactionZone);
        this.pieces.forEach(piece => {
            if (piece.player === opponent && reactionZone.length && ['TORRE', 'ALFIERE', 'REGINA', 'CERVOROLLANTE', 'CERVOCERONTE'].includes(piece.type))
                reactionZone.forEach(target => hot.push(...lineBetween(piece.position, target)));
            if (piece.player === opponent) {
                let squares = this._threatSquares(piece, kingPos);
                // Il Cervorollante distrugge i Termicidiali che trova sulla
                // strada: non lo fermano, e le reazioni di una Forbicissima
                // arrivano a corsa finita, col re già preso. Conta solo prenderlo.
                if (squares && piece.type === 'CERVOROLLANTE')
                    squares = [{ ...piece.position }];
                if (squares) {
                    hot.push(...squares);
                    threats.push({ piece, squares });
                }
                if (guarded && (piece.type === 'TERMITICI' || piece.type === 'NECROMANTIDE')) {
                    const forward = piece.player === WHITE ? -1 : 1;
                    const sides = piece.type === 'NECROMANTIDE' ? [-1, 0, 1] : [0];
                    sides.forEach(dx => hot.push({ x: piece.position.x + dx, y: piece.position.y + forward }));
                }
            } else if (guarded && piece.type === 'FORBICISSIMA') {
                hot.push(...around(piece.position));
            }
        });
        const touches = (piece, squares) => squares.some(sq => distance(piece.position, sq) <= 1);
        const relevant = new Set(remaining
            .filter(t => touches(t, hot) || (t.getValidMoves(this, true) || []).some(m => this.getPieceAt(m)))
            .map(t => t.id));
        let grown = true;
        while (grown) {
            grown = false;
            remaining.forEach(t => {
                if (!relevant.has(t.id) && remaining.some(r => relevant.has(r.id) && distance(r.position, t.position) <= 2)) {
                    relevant.add(t.id);
                    grown = true;
                }
            });
        }

        const enemyKing = this.getKingPiece(opponent);
        const canTakeKing = remaining.some(t => distance(t.position, enemyKing.position) <= 1);
        // Prendere un pezzo avversario gli dà la mossa extra della
        // Cicaciara, che è obbligatoria e può anche chiudergli la linea.
        const givesExtraMove = hasCicaciara && remaining.some(t => (t.getValidMoves(this, true) || [])
            .some(m => { const target = this.getPieceAt(m); return target && target.player === opponent; }));
        // La Cicaciara atterra a due caselle al massimo: può chiudere solo le
        // linee che passano lì vicino.
        const cicaciaras = this.pieces.filter(p => p.player === opponent && p.type === 'CICACIARA');
        const blockableByExtraMove = piece => (givesExtraMove || extraMove) &&
            lineBetween(piece.position, kingPos).some(sq => cicaciaras.some(c => distance(c.position, sq) <= 2));
        if (!canTakeKing) {
            // Una minaccia che nessun Termicidiale rimasto può toccare resta
            // fino a fine turno. Con una Forbicissima del difensore vale solo
            // se lei è lontana dalle catture che la minaccia comporta (il re,
            // la strada, il fronte dei Termitici e della Necromantide).
            const captureSquares = piece => {
                const squares = [kingPos, ...lineBetween(piece.position, kingPos)];
                const forward = piece.player === WHITE ? -1 : 1;
                if (piece.type === 'CERVOCERONTE') // l'ostacolo davanti, distrutto nel rimbalzo
                    squares.push({ x: piece.position.x, y: piece.position.y + forward });
                if (piece.type === 'NECROMANTIDE')
                    [-1, 0, 1].forEach(dx => squares.push({ x: piece.position.x + dx, y: piece.position.y + forward }));
                if (piece.type === 'TERMITICI')
                    this.pieces.filter(p => p.player === opponent && p.type === 'TERMITICI')
                        .forEach(p => squares.push({ x: p.position.x, y: p.position.y + forward }));
                return squares;
            };
            const lasting = ({ piece, squares }) => !blockableByExtraMove(piece) && !remaining.some(t => touches(t, piece.type === 'CERVOROLLANTE' ? [piece.position] : squares)) &&
                !guardians.some(g => captureSquares(piece).some(sq => distance(g.position, sq) <= 1));
            const candidates = threats.filter(lasting);
            if (candidates.length) {
                const attacking = this._attackersAtTurnStart(player);
                if (candidates.some(({ piece }) => attacking.has(piece.id)))
                    return { unsafe: true, ids: [] };
            }
        }
        return { unsafe: false, ids: remaining.filter(t => relevant.has(t.id)).map(t => t.id) };
    }
    // Le caselle la cui occupazione decide se `piece` (avversario) può
    // prendere il re in kingPos, compresa la sua; null se non può mai (il
    // re non si muove durante il turno). Per i pezzi che saltano conta solo
    // la loro casella (si può catturarli).
    _threatSquares(piece, kingPos) {
        const dx = kingPos.x - piece.position.x;
        const dy = kingPos.y - piece.position.y;
        const straight = dx === 0 || dy === 0;
        const diagonal = Math.abs(dx) === Math.abs(dy);
        const between = () => {
            const squares = [{ ...piece.position }];
            const sx = Math.sign(dx), sy = Math.sign(dy);
            for (let x = piece.position.x + sx, y = piece.position.y + sy; x !== kingPos.x || y !== kingPos.y; x += sx, y += sy)
                squares.push({ x, y });
            return squares;
        };
        switch (piece.type) {
            case 'TORRE':
                return straight ? between() : null;
            case 'ALFIERE':
                return diagonal ? between() : null;
            case 'REGINA':
            case 'CERVOROLLANTE':
                return straight || diagonal ? between() : null;
            case 'CERVOCERONTE': {
                const forward = piece.player === WHITE ? -1 : 1;
                if (dy === 0 && Math.abs(dx) === 1)
                    return [{ ...piece.position }];
                if (dx === 0 && Math.sign(dy) === forward)
                    return between();
                if (dx === 0 && dy === -forward) // re subito dietro: rimbalza se davanti c'è un ostacolo
                    return [{ ...piece.position }, { x: piece.position.x, y: piece.position.y + forward }];
                return null;
            }
            case 'ONISCOGLIO': // in fondo è già Oniscontro quando tocca a lui (vedi _kingCanBeTaken)
                if (piece.canEvolve(this))
                    return Math.max(Math.abs(dx), Math.abs(dy)) === 1 ? [{ ...piece.position }] : null;
                return piece.attacksSquare(this, kingPos) ? [{ ...piece.position }] : null;
            default:
                return piece.attacksSquare(this, kingPos) ? [{ ...piece.position }] : null;
        }
    }
    // Gli id dei pezzi avversari che prenderebbero il re se il turno finisse
    // adesso (dopo le abilità d'inizio turno, come in _kingCanBeTaken).
    _attackersAtTurnStart(player) {
        const state = this.getGameState(true);
        const attacker = this.getOpponent(player);
        this.currentPlayer = attacker;
        this.phase = PLAY;
        this.pieces.forEach(p => {
            if (p.type === 'ONISCOGLIO' && p.canEvolve(this))
                p.evolve(this);
        });
        this.pieces.forEach(p => p.startTurnAbility(this));
        const kingPos = this.getKingPiece(player).position;
        const ids = new Set(this.pieces.filter(p => p.player === attacker && p.attacksSquare(this, kingPos)).map(p => p.id));
        this.loadGameState(state);
        return ids;
    }
    _moveMayCapture(piece, move) {
        if (this.getPieceAt(move))
            return true; // anche uno Sguscio proprio
        switch (piece.type) {
            case 'CERVOROLLANTE':
                return true; // distrugge lungo il percorso
            case 'CERVOCERONTE':
                return move.x === piece.position.x; // mossa frontale: distrugge l'ostacolo
            case 'TERMITICI':
                return move.type !== 'SPOSTAMENTO'; // avanzata di gruppo
            default:
                return false;
        }
    }
    _generatePhaseMoves(player) {
        const moves = [];
        this._generatePhasePieces(player).forEach(piece => {
            const pseudoMoves = piece.getValidMoves(this, true) || [];
            pseudoMoves.forEach(move => {
                moves.push({ pieceId: piece.id, move });
            });
        });
        return moves;
    }
    // I pezzi che il giocatore può muovere nella fase attuale
    _generatePhasePieces(player) {
        if ([WHITE_WIN, BLACK_WIN, DRAW].includes(this.phase))
            return [];

        if (this.phase === TERMICIDIALI_MOVE) {
            const movedIds = new Set(this.termicidialiMovedThisTurn || []);
            return this.pieces.filter(p => p.player === player && p.type === 'TERMICIDIALI' && !movedIds.has(p.id));
        }

        if (this.phase === CICACIARA_MOVE)
            return this.pieces.filter(p => p.player === player && p.type === 'CICACIARA');

        if (this.phase === PLAY)
            return this.pieces.filter(p => p.player === player);

        return [];
    }
    _exploreTurn(player, stateSnapshot, options = {}) {
        const {
            pruneBranch,
            evaluateImmediateSuccess,
            evaluateTurnEnd,
            // Il resto di un gruppo di Termicidiali lo decide
            // _termicidialiCanEndSafely invece dell'albero di tutti gli ordini
            // (vedi lì): true/false, o null se supera il suo limite.
            finishTermicidiali,
            maxNodes = Infinity
        } = options;
        const termicidialiLeft = () => finishTermicidiali &&
            this.currentPlayer === player && this.phase === TERMICIDIALI_MOVE;

        const stack = [{ state: stateSnapshot, movesPlayed: 0 }];
        let exploredNodes = 0;

        while (stack.length > 0) {
            if (++exploredNodes > maxNodes)
                return null;

            const node = stack.pop();
            this.loadGameState(node.state);

            if (pruneBranch && pruneBranch(this, node))
                continue;

            if (evaluateImmediateSuccess && evaluateImmediateSuccess(this, node))
                return true;

            if (termicidialiLeft()) {
                const finished = finishTermicidiali(this);
                if (finished !== false)
                    return finished;
                continue;
            }

            if (this.currentPlayer !== player || [WHITE_WIN, BLACK_WIN, DRAW].includes(this.phase)) {
                if (evaluateTurnEnd && evaluateTurnEnd(this, node))
                    return true;
                continue;
            }

            // Mosse generate un pezzo alla volta e turni conclusi valutati
            // subito: la risposta arriva spesso al primo turno completo, senza
            // generare ed eseguire tutte le mosse del nodo.
            const pieceIds = this._generatePhasePieces(player).map(p => p.id);
            let nodeLoaded = true; // lo stato corrente è ancora quello del nodo?
            let anyMove = false;
            for (const pieceId of pieceIds) {
                if (!nodeLoaded) {
                    this.loadGameState(node.state);
                    nodeLoaded = true;
                }
                const movingPiece = this.pieces.find(p => p.id === pieceId);
                const pseudoMoves = movingPiece ? (movingPiece.getValidMoves(this, true) || []) : [];
                for (const move of pseudoMoves) {
                    anyMove = true;
                    if (!nodeLoaded)
                        this.loadGameState(node.state);
                    nodeLoaded = false;
                    const piece = this.pieces.find(p => p.id === pieceId);
                    if (!piece)
                        continue;

                    piece.executeMove(move, this, false);
                    const childNode = { state: null, movesPlayed: node.movesPlayed + 1 };

                    if (pruneBranch && pruneBranch(this, childNode))
                        continue;

                    if (evaluateImmediateSuccess && evaluateImmediateSuccess(this, childNode))
                        return true;

                    if (this.currentPlayer !== player || [WHITE_WIN, BLACK_WIN, DRAW].includes(this.phase)) {
                        if (++exploredNodes > maxNodes)
                            return null;
                        if (evaluateTurnEnd && evaluateTurnEnd(this, childNode))
                            return true;
                        continue;
                    }

                    if (termicidialiLeft()) {
                        if (++exploredNodes > maxNodes)
                            return null;
                        const finished = finishTermicidiali(this);
                        if (finished !== false)
                            return finished;
                        continue;
                    }

                    childNode.state = this.getGameState(true);
                    stack.push(childNode);
                }
            }
            if (!anyMove) {
                if (!nodeLoaded)
                    this.loadGameState(node.state);
                if (evaluateTurnEnd && evaluateTurnEnd(this, node))
                    return true;
            }
        }

        return false;
    }
    canCompleteTurnSafely(player, initialState) {
        const originalState = this.getGameState(true);
        const opponent = this.getOpponent(player);
        let result = false;

        this.withoutSideEffects(() => {
            const outcome = this._exploreTurn(player, initialState, {
                // Perdere il proprio re si può solo prendendo anche quello
                // avversario (scambio dei re, patta): evaluateImmediateSuccess.
                pruneBranch: game => !game.hasKing(player) && game.hasKing(opponent),
                evaluateImmediateSuccess: game => !game.hasKing(opponent),
                evaluateTurnEnd: game => {
                    if (!game.hasKing(player))
                        return false;
                    const snapshot = game.getGameState(true);
                    return !game.isInCheck(player, snapshot);
                },
                // Senza questo cap l'albero dei turni coordinati (sciami di
                // Termitici/Termicidiali su board pieni) esplode: milioni di
                // nodi, ognuno con uno snapshot completo dello stato -> OOM.
                finishTermicidiali: game => game._termicidialiCanEndSafely(player),
                maxNodes: LEGAL_TURN_NODE_LIMIT
            });
            // null = limite raggiunto senza risposta certa: si e' permissivi,
            // come in playerHasLegalTurn. Nel peggiore dei casi si concede una
            // mossa rischiosa; la partita si decide comunque per cattura del re.
            result = outcome === null ? true : outcome;
        });

        this.withoutSideEffects(() => this.loadGameState(originalState));
        return result;
    }
    playerHasLegalTurn(player) {
        const originalState = this.getGameState(true);
        const opponent = this.getOpponent(player);
        let result = false;
        let limitReached = false;

        this.withoutSideEffects(() => {
            const outcome = this._exploreTurn(player, originalState, {
                pruneBranch: game => !game.hasKing(player) && game.hasKing(opponent), // come canCompleteTurnSafely
                evaluateImmediateSuccess: game => !game.hasKing(opponent),
                evaluateTurnEnd: (game, context) => {
                    if (context.movesPlayed === 0)
                        return false;
                    if (!game.hasKing(player))
                        return false;
                    const snapshot = game.getGameState(true);
                    return !game.isInCheck(player, snapshot);
                },
                finishTermicidiali: game => game._termicidialiCanEndSafely(player),
                maxNodes: LEGAL_TURN_NODE_LIMIT
            });

            if (outcome === null) {
                limitReached = true;
                result = true;
            } else {
                result = outcome;
            }
        });

        this.withoutSideEffects(() => this.loadGameState(originalState));

        if (limitReached && !this._legalTurnSearchWarned) {
            console.warn('[Game] playerHasLegalTurn reached exploration limit, assuming legal move exists.');
            this._legalTurnSearchWarned = true;
        }

        return result;
    }
    validMove(moves, piece) {
        if (!Array.isArray(moves) || moves.length === 0)
            return [];

        const player = piece.player;
        const opponent = this.getOpponent(player);
        const originalState = this.getGameState(true);
        const previousSelectedPieceId = this.selectedPiece ? this.selectedPiece.id : null;
        const previousValidMoves = this.validMoves;
        const legalMoves = [];

        for (const move of moves) {
            let isLegal = false;

            this.withoutSideEffects(() => {
                this.loadGameState(originalState);
                const simPiece = this.pieces.find(p => p.id === piece.id);
                if (!simPiece || !this.hasKing(player))
                    return;

                simPiece.executeMove(move, this, false);
                // Prendere il re avversario si può sempre, anche perdendo il
                // proprio nella stessa mossa (scambio dei re: patta).
                if (!this.hasKing(opponent)) {
                    isLegal = true;
                    return;
                }
                if (!this.hasKing(player))
                    return;

                const postMoveState = this.getGameState(true);
                if (this.currentPlayer === opponent)
                    isLegal = !this.isInCheck(player, postMoveState);
                else
                    isLegal = this.canCompleteTurnSafely(player, postMoveState);
            });

            if (isLegal)
                legalMoves.push(move);
        }

        this.withoutSideEffects(() => this.loadGameState(originalState));
        const restoredPiece = previousSelectedPieceId != null ? this.pieces.find(p => p.id === previousSelectedPieceId) : null;
        this.selectedPiece = restoredPiece || null;
        this.validMoves = previousValidMoves || [];
        return legalMoves;
    }
    // In cosa può diventare un pezzo che promuove (la UI lo chiede prima della mossa).
    getPromotionTypes(piece) {
        return piece?.type === 'PEDONE' ? ['REGINA', 'TORRE', 'ALFIERE', 'CAVALLO'] : [];
    }
    showPromotionModal(pieceToPromote) {
        const validPromotionTypes = this.getPromotionTypes(pieceToPromote);

        if (this._onPromotionChoice) {
            this._onPromotionChoice(pieceToPromote, validPromotionTypes, (promotionType) => {
                this.completePromotion(pieceToPromote, promotionType);
            });
        } else {
            // Fallback: promuovi al primo tipo valido
            if (validPromotionTypes.length > 0) {
                 console.warn(`No promotion callback, auto-promoting ${pieceToPromote.type} to ${validPromotionTypes[0]}`);
                 this.completePromotion(pieceToPromote, validPromotionTypes[0]);
            }
        }
    }
    completePromotion(originalPiece, promotionType) {
        const player = originalPiece.player;
        const originalType = originalPiece.type; // Salva tipo originale per la storia

        // Rimuovi il pezzo originale
        this.pieces = this.pieces.filter(p => p.id !== originalPiece.id); // Rimuove per ID

        // Crea e piazza il pezzo promosso
        const promotedPiece = createPiece(promotionType, player, originalPiece.position);
        this.pieces.push(promotedPiece);

    }

//gestione LLM
    /** Tocca al modello linguistico? (gioca sempre il Nero, sulla partita ancora sullo schermo) */
    _isLLMTurn() {
        return this.mode === 'LLM' && this.currentPlayer === BLACK
            && !TERMINAL_PHASES.includes(this.phase) && this._isLiveGame();
    }
    /**
     * Gioca il turno del modello: una richiesta per decisione (piazzamento,
     * copia dello sciame, mossa, mossa extra, Termicidiale), finché tocca al
     * Nero. Un solo giro alla volta: le chiamate annidate (sciame, cambio di
     * turno nel piazzamento, endTurn) arrivano mentre questo gira e vengono
     * ignorate, il ciclo qui sotto prosegue da sé.
     * Se il modello fallisce (RETRY_LIMIT risposte non valide o un errore del
     * servizio) lo si dice al giocatore e la decisione la prende l'AI del
     * gioco; alla decisione successiva si riprova con il modello.
     */
    async LLMPlay() {
        if (!this._isLLMTurn() || this._llmBusy)
            return;
        this._llmBusy = true;
        let fallback = false;
        try {
            while (this._isLLMTurn()) {
                const before = this._turnSignature();
                // In Filo (js/filo.js) senza rete o senza una chiave il modello non si chiama: muove l'AI del gioco.
                const spento = this._llmSpentoOra();
                if (fallback || spento) {
                    const placing = this.phase === SETUP;
                    this._playAiDecision();
                    // nel piazzamento l'AI prende un pezzo (con le sue copie),
                    // in gioco finisce il turno (mosse extra comprese)
                    if (placing && this.swarmPlacementCount === 0)
                        fallback = false;
                } else {
                    const failure = await this._askLLMForMove();
                    if (failure) {
                        if (!failure.spento) this._reportLLMFailure(failure);
                        fallback = true;
                        continue;
                    }
                }
                if (this._isLLMTurn() && this._turnSignature() === before) {
                    console.error('[LLMPlay] Il turno del modello non ha cambiato nulla: mi fermo.');
                    break;
                }
            }
        } catch (err) {
            console.error('[LLMPlay] Errore durante il turno del modello:', err);
            this._reportLLMFailure(err, { fallback: false });
        } finally {
            this._llmBusy = false;
        }
    }
    /**
     * Chiede una decisione al modello e la applica, con al massimo RETRY_LIMIT
     * tentativi. Restituisce null se è andata (o se la partita è cambiata
     * mentre si aspettava la risposta), altrimenti l'errore da mostrare.
     */
    async _askLLMForMove() {
        let errore = '';
        for (let tentativo = 1; tentativo <= RETRY_LIMIT; tentativo++) {
            let userPrompt = this.buildUserPrompt();
            if (errore)
                userPrompt += `\nLa tua risposta precedente non era valida, riprova.\nERRORE NELLA RISPOSTA PRECEDENTE: ${errore}`;
            const stateBefore = this._turnSignature();
            let response;
            try {
                response = await this.callLLM(userPrompt);
            } catch (err) {
                return err; // errore del servizio: riprovare subito non serve
            }
            // Annulla, menu, fine partita mentre si aspettava: la risposta non vale più
            if (!this._isLLMTurn() || this._turnSignature() !== stateBefore)
                return null;
            errore = await this.applyLLMMove(response);
            if (!errore) {
                console.log('RISPOSTA:', response, '\n', this.points[BLACK]);
                return null;
            }
            console.warn(`ERRORE N ${tentativo} \n MOTIVO: ${errore} \n RISPOSTA:`, response);
        }
        return new Error(`${RETRY_LIMIT} risposte non valide di fila (l'ultima: ${errore})`);
    }
    /** Perché adesso il modello non si può chiamare ('' se si può); detto in chat una volta per motivo. */
    _llmSpentoOra() {
        const motivo = (typeof window !== 'undefined' && window.filoScacchissimi?.motivoSpento?.(this.model)) || '';
        if (motivo && motivo !== this._llmSpentoDetto)
            this.addChatMessage({ text: `${motivo} Intanto il Nero lo muove l'AI del gioco.`, authorName: 'Sistema' });
        this._llmSpentoDetto = motivo;
        return motivo;
    }
    /** Il modello ha fallito: lo si dice in chat e nell'avviso degli errori. */
    _reportLLMFailure(err, { fallback = true } = {}) {
        const reason = err?.message || String(err);
        console.error('[LLMPlay] Il modello non ha dato una mossa valida:', err);
        const text = fallback
            ? `Il modello non ha dato una mossa valida (${reason}). Questa mossa la gioca l'AI del gioco; alla prossima si riprova con il modello.`
            : `Il modello si è fermato per un errore (${reason}).`;
        this.addChatMessage({ text, authorName: 'Sistema' });
        if (typeof window !== 'undefined' && typeof window.handleError === 'function')
            window.handleError(err instanceof Error ? err : new Error(reason), 'Modello linguistico');
    }
    async callLLM(userPrompt) {
    try {
        // La function risponde solo a chi è entrato (anche in forma anonima).
        if (typeof window.signInAnonymouslyIfNeeded === 'function')
            await window.signInAnonymouslyIfNeeded();
        // Il timeout predefinito del client (70 s) è più corto di quello del
        // server: lo si porta oltre, vedi LLM_CALL_TIMEOUT_MS.
        const callLLMFunction = window.firebaseFunctions.httpsCallable('callLLM', { timeout: LLM_CALL_TIMEOUT_MS });
        const result = await callLLMFunction({
            model: this.model,
            userPrompt: userPrompt,
            systemPrompt: LLM_SYSTEM_PROMPT,
            generationConfig: {
				maxOutputTokens: TOKEN_LIMIT,
				temperature: 0.7,
			},
        });
        return result.data;
    } catch (error) {
        console.error('Errore chiamata LLM:', error);
        const wrapped = new Error(`Errore LLM: ${error.message}`);
        wrapped.code = error.code;
        wrapped.spento = Boolean(error.spento);
        throw wrapped;
    }
}
    buildUserPrompt() {
        const lines = [];
        if (this.phase === SETUP && this.swarmPlacementCount > 0) {
            const name = P_INFO[this.swarmPieceType]?.name ?? this.swarmPieceType;
            lines.push(`PHASE: posizionamento sciame (tipo: ${name}, pezzi rimanenti da piazzare: ${this.swarmPlacementCount})`);
        } else
            lines.push(`PHASE: ${this.phase}`);
        lines.push(`BOARD:\n${this.buildBoardString()}`);

        if (this.phase === SETUP) {
            lines.push(`POINTS: Bianco=${this.points[WHITE]} Nero=${this.points[BLACK]}`);
            lines.push(`FAZIONI: tu (Nero)=${familiesLabel(this.familiesFor(BLACK))}; avversario (Bianco)=${familiesLabel(this.familiesFor(WHITE))}. Puoi comprare solo pezzi delle tue fazioni.`);
            lines.push(`AVAILABLE: ${this.buildAvailablePiecesList() || 'nessuno'}`);
            lines.push('Rispondi con "NomePezzo casella" (es. "Torre b9"): piazzi sulle righe 8, 9 e 10 (lo Sguscio anche sulle righe 4-7).');
        } else {
            let filter = null;
            if (this.phase === CICACIARA_MOVE) {
                filter = 'cicaciara';
                lines.push('Mossa extra: puoi muovere solo la Cicaciara.');
            } else if (this.phase === TERMICIDIALI_MOVE) {
                filter = 'termicidiali';
                lines.push('Movimento coordinato: muovi un Termicidiale che non hai ancora mosso in questo turno.');
            }
            lines.push(`MOVES: ${this.buildMovesList(filter) || 'nessuna'}`);
            lines.push('Rispondi con una mossa della lista MOVES, in notazione casella di partenza + casella di arrivo (es. e9e7).');
        }
        return lines.join('\n');
    }
        /**
         * Mosse legali del giocatore di turno, "e9e7,...". type ('cicaciara',
         * 'termicidiali' o null) restringe ai pezzi di quel tipo; in ogni caso
         * muovono solo i pezzi che la fase attuale permette (safePhaseMoves,
         * senza le mosse-segnaposto). Al massimo LLM_MAX_LISTED_MOVES.
         */
        buildMovesList(type) {
            const wanted = type ? String(type).toUpperCase() : null;
            const moves = new Set();
            for (const { pieceId, move } of safePhaseMoves(this)) {
                if (moves.size >= LLM_MAX_LISTED_MOVES)
                    break;
                const piece = this.pieces.find(p => p.id === pieceId);
                if (!piece || (wanted && piece.type !== wanted))
                    continue;
                moves.add(`${this.posToFileRank(piece.position)}${this.posToFileRank(move)}`);
            }
            return [...moves].join(',');
        }
        buildBoardString() {
            const whitePieces = [];
            const blackPieces = [];

            this.pieces.forEach(piece => {
                // Il colore si legge dal maiuscolo del tipo; le case restano
                // minuscole, come le vuole la risposta (e2e4)
                const pos = this.posToFileRank(piece.position);
                if (piece.player === WHITE)
                    whitePieces.push(`${piece.type.toUpperCase()} ${pos}`);
                else
                    blackPieces.push(`${piece.type.toLowerCase()} ${pos}`);

            });

            const result = [];
            if (whitePieces.length > 0) {
                result.push(`Bianchi: ${whitePieces.join(', ')}`);
            }
            if (blackPieces.length > 0) {
                result.push(`Neri: ${blackPieces.join(', ')}`);
            }

            return result.join('\n');
        }
        buildAvailablePiecesList() {
            if (this.swarmPlacementCount>0)
                return `${P_INFO[this.swarmPieceType]?.name ?? this.swarmPieceType}`;
            else
                return this.AvailablePieces(this.currentPlayer).filter(p => p.available)
                    .map(p => `${P_INFO[p.type].name}(${P_INFO[p.type].cost})`).join(',');
        }

/** Il tipo di pezzo che il modello ha scritto: nome ("Regina Terrormite") o tipo ("REGINA_TERRORMITE"). */
_pieceTypeFromName(text) {
    const wanted = String(text || '').trim().toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ');
    return Object.keys(P_INFO).find(type =>
        P_INFO[type].name.toLowerCase() === wanted || type.toLowerCase().replace(/_/g, ' ') === wanted) || null;
}
async applyLLMMove(response) {
    //    Il contenuto del tag <plan> verrà ignorato.
    if (typeof response !== 'string')
        return 'risposta vuota o non testuale.';
    const moveRegex = /<move>([^]*?)<\/move>/i;
    const moveMatch = response.match(moveRegex);
    // Se non troviamo il tag <move>, la risposta non è valida.
    if (!moveMatch || !moveMatch[1] || !moveMatch[1].trim())
        return `Formato risposta non valido, tag <move> mancante o vuoto nella risposta.`;
    const moveText = moveMatch[1].trim();

    // Applichiamo la logica della mossa in base alla fase di gioco.
    if (this.phase === SETUP) {
        const setupMoveParts = moveText.match(
            /([A-Za-zÀ-ÿ_][A-Za-zÀ-ÿ_\s]*?)\s+([a-h](?:10|[1-9]))(?![0-9])/i,
        );
        if (!setupMoveParts)
            return `formato di setup "${moveText}" non valido all'interno del tag <move> (atteso "NomePezzo casella", es. "Torre b9").`;

        const pieceName = setupMoveParts[1].trim();
        const posStr = setupMoveParts[2].trim();

        const pieceType = this._pieceTypeFromName(pieceName);
        if (!pieceType)
            return `il nome del pezzo (${pieceName}) non esiste.`;
        if (this.swarmPlacementCount > 0 && this.swarmPieceType) {
            // Copie dello sciame: sono già pagate, anche con i punti a zero
            if (pieceType !== this.swarmPieceType)
                return `stai piazzando le copie dello sciame: devi piazzare ${P_INFO[this.swarmPieceType].name} (ne restano ${this.swarmPlacementCount}).`;
        } else {
            const available = this.AvailablePieces(this.currentPlayer).find(p => p.type === pieceType);
            if (!available || !available.available)
                return `il pezzo selezionato (${pieceName}) non è disponibile.`;
        }

        const pos = this.fileRankToPos(posStr);
        if (!pos)
            return `la posizione "${posStr}" non è valida.`;
        if (this.getPieceAt(pos))
            return `la casella selezionata (${posStr}) è occupata.`;
        let placement;
        try {
            placement = checkPlacement(this, { pieceType, position: pos });
        } catch (err) {
            return `la casella selezionata (${posStr}) non è valida per il piazzamento di ${P_INFO[pieceType].name}.`;
        }

        this.selectedPieceType = placement.pieceType;
        this.handleSetupClick(placement.position);
    } else {
        // Fase di gioco
        const gameMoveParts = moveText.match(
            /([a-h](?:10|[1-9]))\s*[-x]?\s*([a-h](?:10|[1-9]))(?![0-9])/i,
        );
        if (!gameMoveParts) {
            return `formato mossa "${moveText}" non valido all'interno del tag <move>.`;
        }
        const from = this.fileRankToPos(gameMoveParts[1]);
        const to = this.fileRankToPos(gameMoveParts[2]);

        if (!from || !to) {
            return `una delle posizioni in "${moveText}" non è valida.`;
        }

        const piece = this.getPieceAt(from);
        if (!piece) {
            return `non c'è nessun pezzo in ${gameMoveParts[1]}.`;
        }
        if (piece.player !== this.currentPlayer) {
            return `il pezzo in ${gameMoveParts[1]} non è tuo.`;
        }

        // Fase (mossa extra: solo la Cicaciara; Termicidiali: solo quelli non
        // ancora mossi) e legalità, come per i motori dell'arena
        let checked;
        try {
            checked = checkMove(this, { pieceId: piece.id, move: { x: to.x, y: to.y } }, { quick: true });
        } catch (err) {
            return `${moveText} non è una mossa valida adesso: ${err.message}.`;
        }
        if (!this._moveHasEffect(checked))
            return `${moveText} non cambia nulla sulla scacchiera: scegli un'altra mossa.`;

        const livePiece = this.pieces.find(p => p.id === checked.pieceId);
        livePiece.executeMove(checked.move, this, true);
    }

    // Se tutto è andato a buon fine, restituisce una stringa vuota (nessun errore).
    return "";
}

        /** "e9" (anche "E9") -> { x, y }; null se non è una casella della scacchiera */
        fileRankToPos(fr) {
            const m = /^([a-h])(10|[1-9])$/i.exec(String(fr ?? '').trim());
            if (!m)
                return null;
            const x = 'abcdefgh'.indexOf(m[1].toLowerCase());
            const y = 10 - parseInt(m[2], 10);
            return { x, y };
        }
        posToFileRank({ x, y }) {
            const file = 'abcdefgh'[x];
            const rank = (10-y).toString();
            return `${file}${rank}`;
        }

//gestione AI
    /** Firma dello stato che ogni decisione deve cambiare: se resta uguale, la decisione non ha fatto nulla. */
    _turnSignature() {
        const pieces = this.pieces
            .map(p => `${p.id}:${p.type}:${p.player}:${p.position?.x},${p.position?.y}`)
            .sort()
            .join('|');
        return `${this.phase}/${this.currentPlayer}/${this.points[WHITE]}/${this.points[BLACK]}/` +
            `${this.swarmPlacementCount}/${(this.termicidialiMovedThisTurn || []).join(',')}/${pieces}`;
    }
    /** È ancora la partita sullo schermo? Tornando al menu o avviandone un'altra non lo è più. */
    _isLiveGame() {
        const current = typeof window !== 'undefined' ? window.gameInstance : null;
        return !current || current === this;
    }
    /** Tocca all'AI (o al motore dell'arena)? Gioca sempre il Nero. */
    _isAiTurn() {
        return this.mode === 'AI' && this.currentPlayer === BLACK
            && !TERMINAL_PHASES.includes(this.phase) && this._isLiveGame();
    }
    /** La mossa cambia qualcosa? Si prova su una copia (es. DISTRUZIONE del Cervorollante è solo un segnaposto). */
    _moveHasEffect({ pieceId, move }) {
        const probe = this.cloneForEngine();
        const before = probe._turnSignature();
        probe.withoutSideEffects(() => {
            const piece = probe.pieces.find(p => p.id === pieceId);
            if (piece)
                piece.executeMove(move, probe, false);
        });
        return probe._turnSignature() !== before;
    }

    /** Dopo aver ripreso una partita salvata: se toccava all'AI o al modello, riparte. */
    resumeOpponentTurn() {
        if (this.mode === 'AI')
            this.triggerAlphaBetaAI();
        else if (this.mode === 'LLM')
            this.LLMPlay();
    }

triggerAlphaBetaAI() {
  if (!this._isAiTurn())
    return;
  // Un solo turno dell'AI alla volta: resta prenotato (aiThinking) dal timer
  // fino alla fine della sua decisione. Le chiamate annidate mentre gioca
  // (sciame, determineNextPlayerInSetup, endTurn) vengono ignorate: se tocca
  // ancora all'AI, _runAiTurn prenota il turno successivo da sé.
  if (this.aiThinking) return;

  console.log(`AI is thinking during ${this.phase} phase...`);
  this.aiThinking = true;
  this._aiTimer = setTimeout(() => this._runAiTurn(), 100);
}
_runAiTurn() {
  this._aiTimer = null;
  let progressed = false;
  try {
    // Mentre il timer aspettava il turno può essere cambiato (annulla), la
    // partita finita o la pagina tornata al menu.
    if (!this._isAiTurn())
      return;
    const before = this._turnSignature();
    this._playAiDecision();
    progressed = this._turnSignature() !== before;
    if (!progressed)
      throw new Error("il turno dell'AI non ha cambiato nulla");
  } catch (e) {
    console.error("AI Error (caught):", e?.message, e?.stack);
    if (typeof window !== 'undefined' && typeof window.handleError === 'function')
      window.handleError(e, "Turno dell'AI");
  } finally {
    this.aiThinking = false;
  }
  // Tocca ancora all'AI (altri punti, copie dello sciame, mossa extra, altri
  // Termicidiali): il turno successivo si prenota solo da qui.
  if (progressed)
    this.triggerAlphaBetaAI();
}
/** Una decisione dell'AI (o del motore) per il Nero, nella fase attuale. */
_playAiDecision() {
  if (this.phase === SETUP)
    this._playAiPlacement();
  else
    this._playAiMove();
}
_aiName() {
  return this.engine ? `motore ${this.engine.id || 'senza nome'}` : 'AI interna';
}
/**
 * Un piazzamento: quello del motore se il gioco lo permette, altrimenti
 * quello dell'AI interna (findBestPlacement), altrimenti il primo legale.
 * Senza caselle valide i punti residui vanno persi (saturazione).
 */
_playAiPlacement() {
  let placement = null;
  if (this.engine) {
    let proposed = null;
    try {
      proposed = this.engine.choosePlacement(this.cloneForEngine(), this.engineBudgetMs);
    } catch (e) {
      console.error(`[AI] ${this._aiName()}: errore nel piazzamento:`, e);
    }
    placement = this._acceptPlacement(proposed, this._aiName());
  }
  if (!placement)
    placement = this._acceptPlacement(findBestPlacement(this), 'AI interna');
  if (!placement)
    placement = legalPlacements(this)[0] || null;
  if (!placement) {
    // Saturazione: nessuna casella disponibile, i punti residui vanno persi.
    console.warn("AI senza caselle di piazzamento: punti residui persi.");
    this.forfeitPlacement();
    return;
  }
  console.log(`AI places ${placement.pieceType} at ${this.posToFileRank(placement.position)}`);
  this.selectedPieceType = placement.pieceType;
  this.handleSetupClick(placement.position);
}
_acceptPlacement(proposed, who) {
  if (!proposed)
    return null;
  try {
    return checkPlacement(this, proposed);
  } catch (e) {
    console.warn(`[AI] ${who}: piazzamento rifiutato (${e.message}).`);
    return null;
  }
}
/**
 * Una mossa: quella del motore se il gioco la permette in questa fase,
 * altrimenti quella dell'AI interna, altrimenti la prima legale. Senza mosse
 * legali: nella mossa extra la Cicaciara resta ferma, fra i Termicidiali se
 * ne muove uno comunque (il gruppo deve muovere), in gioco il Nero perde
 * (regola: chi non ha mosse legali perde).
 */
_playAiMove() {
  let chosen = null;
  if (this.engine) {
    let proposed = null;
    try {
      proposed = this.engine.chooseMove(this.cloneForEngine(), this.engineBudgetMs);
    } catch (e) {
      console.error(`[AI] ${this._aiName()}: errore nella scelta della mossa:`, e);
    }
    if (!proposed)
      console.warn(`[AI] ${this._aiName()}: nessuna mossa proposta, decide l'AI interna.`);
    chosen = this._acceptMove(proposed, this._aiName());
  }
  if (!chosen) {
    const best = findBestMove(this, undefined, undefined, { legalRootOnly: true });
    chosen = this._acceptMove(best && best.piece ? { pieceId: best.piece.id, move: best.move } : null, 'AI interna');
  }
  if (!chosen)
    chosen = safePhaseMoves(this).find(m => this._moveHasEffect(m)) || null;
  if (!chosen && this.phase === CICACIARA_MOVE) {
    console.warn("AI: la Cicaciara non ha mosse legali, la mossa extra salta.");
    this.phase = PLAY;
    this.aggiorna();
    return;
  }
  if (!chosen && this.phase === TERMICIDIALI_MOVE) {
    const forced = this._generatePhaseMoves(this.currentPlayer)
      .filter(m => !(m.move.type === 'DISTRUZIONE' && !m.move.action));
    if (forced.length)
      chosen = { pieceId: forced[0].pieceId, move: forced[0].move };
  }
  if (!chosen) {
    console.warn("AI has no legal moves: Black loses.");
    this.phase = WHITE_WIN;
    this.checkedPlayer = null;
    this.aggiorna();
    return;
  }
  const pieceToMove = this.pieces.find(p => p.id === chosen.pieceId);
  console.log(`AI moves ${pieceToMove.type} to ${this.posToFileRank(chosen.move)}`);
  pieceToMove.executeMove(chosen.move, this, true);
}
_acceptMove(proposed, who) {
  if (!proposed)
    return null;
  try {
    const checked = checkMove(this, proposed, { quick: true });
    if (!this._moveHasEffect(checked))
      throw new Error('la mossa non cambia nulla');
    return checked;
  } catch (e) {
    console.warn(`[AI] ${who}: mossa rifiutata (${e.message}).`);
    return null;
  }
}
}

export { Game };




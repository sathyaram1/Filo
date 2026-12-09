/* =========================================================================
 *  ui.js  –  UI Manager unico
 * ======================================================================= */

import {
    SETUP, PLAY, CICACIARA_MOVE, TERMICIDIALI_MOVE, BLACK_WIN, WHITE_WIN, DRAW,
    WHITE, BLACK, BOARD_WIDTH, BOARD_HEIGHT, P_INFO, INITIAL_POINTS,
    LLM_MODELS, CHAT_ASSISTANT_MODEL, CHAT_ASSISTANT_MAX_TOKENS, CHAT_SYSTEM_PROMPT,
} from './constants.js';
import { getAiStats, setAiTimeBudget, getAiTimeBudget } from './ai.js';
import { REMATCH_ENGINE_KEY } from './engine-registry.js';
import { createToken } from './piece-art.js';
import { FAMILY_INFO, FAMILY_LIMIT, familiesLabel } from './families.js';
import { BoardFx, EVOLVES_TO, chargeMark } from './board-fx.js';
import { play } from './sound.js';
import { SESSION_KEYS } from './boot.js';
import { storageRemove } from './persistence.js';

const CHAT_MESSAGE_MAX_LENGTH = 240;
const CHAT_LOCAL_HEADER = 'Assistente AI';
const LEFT_PANEL_MIN = 220;
const RIGHT_PANEL_MIN = 220;
const CENTER_PANEL_MIN = 420;
const SIDE_PANEL_MAX_RATIO = 1 / 3;
const PANEL_EDGE_DRAG_THRESHOLD = 14;
const RIGHT_SUB_PANEL_MIN = 140;
const SUB_PANEL_EDGE_DRAG_THRESHOLD = 20;

class UIManager {
    constructor(gameInstance, { mode = 'local', gameCode = null, localPlayerColor = null } = {}) {
        this.game = gameInstance;
        this.mode = mode;
        this.code = gameCode;
        this.localPlayerColor = localPlayerColor;
        this.firebaseListenerUnsubscribe = null;
        this.hover = null;
        this.lastInfoData = null;
        this.lastChatMessageId = null;
        this.chatRulesText = this._extractRulesText();
        this.chatPiecesReference = this._buildPiecesReference();
        this.gameResultNotified = false;
        this.victoryModalVisible = false;
        this._resizeState = null;
        this._rightPanelRatio = 0.5;

        this._cacheDOM();
        this._initResizablePanels();
        if (!this.dom.chessboard.querySelector('.square')) {
            this._buildChessboard();
        }
        this._bindGlobalEventListeners();
        this._initAiStatsCard();
        this.syncDOMWithGameState();

        if (this.mode === 'online' && this.code) {
            this._startFirebaseListener();
        }
    }

syncDOMWithGameState() {
    const g = this.game, d = this.dom;
    this.clearHighlights();

    // "Tocca a te": contro l'AI o online, quando l'avversario ha finito.
    if (this.localPlayerColor && this._lastTurnPlayer && g.currentPlayer !== this._lastTurnPlayer
        && g.currentPlayer === this.localPlayerColor && ![BLACK_WIN, WHITE_WIN, DRAW].includes(g.phase))
        play('turn', { delay: 450 });
    this._lastTurnPlayer = g.currentPlayer;

    // Determina se ruotare la scacchiera
    this._updateBoardOrientation();

    const isMobileView = window.innerWidth <= 768;

    // Cambio di layout (telefono ruotato, finestra ridimensionata): la
    // scacchiera che era nascosta non ha visto le mosse fatte nel frattempo e
    // si rimette in pari in silenzio, senza rigiocarle.
    const layout = isMobileView ? 'mobile' : 'desktop';
    this._boardQuiet = Boolean(this._layout && this._layout !== layout);
    this._layout = layout;
    // Indietro appena premuto: chi sparisce dalla scacchiera non è catturato.
    const undoCount = g.undoCount || 0;
    this._boardRewind = this._undoSeen != null && undoCount !== this._undoSeen;
    this._undoSeen = undoCount;

    if (isMobileView) {
        this._showMobileLayout();
        this._updateMobileInterface(g);
    } else {
        this._showDesktopLayout();
        this._updateDesktopInterface(g);
    }

    // Gestione prompt online (comune)
    if (this.mode === 'online')
        this._handleOnlinePrompts(g);
    else
        this._hideAllPrompts();
    this._updateGameEndControls();
    
    this._highlightPendingExtraMoves();

    // Game over
    if (g.phase === BLACK_WIN || g.phase === WHITE_WIN || g.phase === DRAW) 
        this._showGameOver(g);
    
    this._updateChat(g.chatMessages);
}
_updateBoardOrientation() {
    let shouldFlip = false;
    
    if (this.mode === 'online')// In modalità online, ruota se il giocatore locale è nero
        shouldFlip = this.localPlayerColor === BLACK;
    
    // Applica la rotazione a entrambe le scacchiere
    if (shouldFlip) {
        this.dom.chessboard?.classList.add('flipped');
        this.dom.mobileChessboard?.classList.add('flipped');
    } else {
        this.dom.chessboard?.classList.remove('flipped');
        this.dom.mobileChessboard?.classList.remove('flipped');
    }
}



_showMobileLayout() {
    document.body.classList.add('mobile-active');
    this._hide(this.dom.gameLayout);
    this._hide(document.querySelector('.container'));
    this._hide(document.getElementById('main-menu'));
    this._show(this.dom.mobileLayout);
    this.dom.mobileLayout.classList.add('active');
}

_showDesktopLayout() {
    document.body.classList.remove('mobile-active');
    this._hide(this.dom.mobileLayout);
    this.dom.mobileLayout?.classList.remove('active');
    this._show(this.dom.gameLayout);
    this._show(document.querySelector('.container'));
    this._hide(document.getElementById('main-menu'));
}

_updateMobileInterface(g) {
    // Aggiorna barra superiore
    this._updateMobileTopBar(g);
    
    // Aggiorna scacchiera mobile
    this._updateMobileBoard(g);
    
    // Aggiorna sezioni in base alla fase
    if (g.phase === SETUP) {
        this._show(this.dom.mobilePieceGallery);
        const choosing = g.needsFamilyChoice(g.currentPlayer);
        this.dom.mobilePieceGallery?.classList.toggle('choosing-families', choosing);
        if (choosing)
            this._renderFamilyPicker(this.dom.mobilePiecesGrid, g, { mobile: true });
        else
            this._renderMobilePieceGallery(g);
    } else {
        this._hide(this.dom.mobilePieceGallery);
    }

    if (this.dom.mobileMoveHistory) {
        this._show(this.dom.mobileMoveHistory);
        this._renderMobileMoveHistory(g.turnHistoryStates);
    }
    
    // Aggiorna pannello info
    this._updateMobileInfoPanel(g);
}

_updateDesktopInterface(g) {
    // Logica desktop esistente semplificata
    this._renderDesktopTurnPhaseInfo(g.phase, g.currentPlayer, g.selectedPiece, g.checkedPlayer);
    this._renderScores(g.points[WHITE], g.points[BLACK]);
    this._renderFamiliesLine(g);
    this.renderBoard();

    const isSetupPhase = g.phase === SETUP;
    if (this.dom.playerScoresDesktop)
        this.dom.playerScoresDesktop.style.display = isSetupPhase ? '' : 'none';
    if (this.dom.postSetupPanel)
        this.dom.postSetupPanel.classList.remove('hidden');
    
    if (g.phase === SETUP) {
        this._show(this.dom.pieceGallery);
        if (g.needsFamilyChoice(g.currentPlayer)) {
            this._renderFamilyPicker(this.dom.pieceGallery, g);
        } else {
            this._renderPieceGallery(this.dom.pieceGallery, false);
            this.highlightValidPlacements();
        }
    } else {
        this._hide(this.dom.pieceGallery);
    }

    if (this.dom.moveHistory)
        this._show(this.dom.moveHistory);
    this._show(this.dom.movesList);
    if (this.dom.capturedPanel) {
        if (isSetupPhase)
            this._hide(this.dom.capturedPanel);
        else {
            this._show(this.dom.capturedPanel);
            this._renderCaptured(g);
        }
    }

    this._renderHistory(g.turnHistoryStates);
    
    this._clearInfoPanel();
    if (g.selectedPiece) {
        this._renderInfoPanel(g.pieceTypes[g.selectedPiece.type], g.selectedPiece);
    } else if (g.selectedPieceType) {
        const pieceTypeDataForSelected = g.pieceTypes[g.selectedPieceType];
        if (pieceTypeDataForSelected) {
            this._renderInfoPanel(pieceTypeDataForSelected, null);
        }
    }
    
    if (g.phase !== SETUP) this.showMoves();
}

_updateMobileTopBar(g) {
    let phaseText = '';
    switch (g.phase) {
        case SETUP: phaseText = 'Piazzamento'; break;
        case PLAY: phaseText = 'Gioco'; break;
        case TERMICIDIALI_MOVE: phaseText = 'Mov. Termicidiali'; break;
        case CICACIARA_MOVE: phaseText = 'Cicaciara Extra'; break;
        case DRAW: phaseText = 'Patta'; break;
        case WHITE_WIN: phaseText = 'Vince il Bianco'; break;
        case BLACK_WIN: phaseText = 'Vince il Nero'; break;
        default: phaseText = 'Gioco'; break;
    }
    
    if (this.dom.mobilePhaseText) {
        // Costruito con nodi e textContent: turno e scacco arrivano anche
        // dallo stato online, che non va mai interpretato come HTML.
        const checkTarget = g.checkedPlayer === WHITE ? 'Bianco' : 'Nero';
        const isChecked = g.checkedPlayer === g.currentPlayer;
        const box = document.createElement('div');
        box.className = 'phase-box';
        if (g.currentPlayer === WHITE || g.currentPlayer === BLACK) box.classList.add(g.currentPlayer);
        if (isChecked) box.classList.add('in-check');
        box.append(phaseText);
        if (g.checkedPlayer) {
            const label = document.createElement('div');
            label.className = 'check-label';
            label.textContent = `Scacco a ${checkTarget}`;
            box.appendChild(label);
        }
        // fazioni in breve (I = Insetti, C = Classici, R = Robot), sempre visibili
        const short = list => (list || []).map(f => FAMILY_INFO[f]?.name[0]).join('+');
        if (g.families?.[WHITE] || g.families?.[BLACK]) {
            const fam = document.createElement('div');
            fam.className = 'families-mini';
            fam.textContent = [g.families[WHITE] && `○ ${short(g.families[WHITE])}`, g.families[BLACK] && `● ${short(g.families[BLACK])}`].filter(Boolean).join('  ');
            fam.title = [g.families[WHITE] && `Bianco: ${familiesLabel(g.families[WHITE])}`, g.families[BLACK] && `Nero: ${familiesLabel(g.families[BLACK])}`].filter(Boolean).join(' · ');
            box.appendChild(fam);
        }
        this.dom.mobilePhaseText.replaceChildren(box);
    }
    
    if (this.dom.mobileWhitePoints) this.dom.mobileWhitePoints.textContent = g.points[WHITE];
    if (this.dom.mobileBlackPoints) this.dom.mobileBlackPoints.textContent = g.points[BLACK];
    if (this.dom.mobileScoresContainer)
        this.dom.mobileScoresContainer.style.display = g.phase === SETUP ? '' : 'none';
}

_updateMobileBoard(g) {
    if (!this.dom.mobileChessboard.querySelector('.square')) {
        this._buildMobileChessboard();
    }
    this._renderMobileBoard(g);
    if (g.phase === SETUP) {
        this._highlightMobileValidPlacements(g);
    }
    if (g.phase !== SETUP) {
        this._showMobileMoves(g);
    }
}

_buildMobileChessboard() {
    const b = this.dom.mobileChessboard;
    b.innerHTML = '';
    for (let y = 0; y < BOARD_HEIGHT; y++) {
        for (let x = 0; x < BOARD_WIDTH; x++) {
            const sq = document.createElement('div');
            sq.className = `square ${(x + y) % 2 ? 'dark' : 'light'}`;
            sq.dataset.x = x;
            sq.dataset.y = y;
            b.appendChild(sq);
        }
    }
}

    _renderMobileBoard(g) {
        const board = this.dom.mobileChessboard;
        if (!board) return;

        this._syncChargeMarks(board, g);

        this._syncBoardPieces(board, (x, y) => this._getMobileSquareElement(x, y));
    }

    // Case cariche: la classe e, dentro la casella, il fulmine (board-fx lo fa
    // tremolare). data-d è la distanza da chi carica la casa, così il
    // tremolio parte da lì.
    _syncChargeMarks(board, g) {
        const charged = new Map((g.getAllChargedSquares() || []).map(pos => [`${pos.x},${pos.y}`, pos]));
        board.querySelectorAll('.square[data-x]').forEach(sq => {
            const pos = charged.get(`${sq.dataset.x},${sq.dataset.y}`);
            sq.classList.toggle('charged-square', Boolean(pos));
            // la casa su cui sta chi carica non prende il fulmine (il BEAM
            // carica anche la sua), a meno che la carichi qualcun altro
            const dist = pos ? g.getChargeProvidersAt(pos)
                .map(p => Math.max(Math.abs(p.position.x - pos.x), Math.abs(p.position.y - pos.y)))
                .filter(d => d > 0) : [];
            let mark = sq.querySelector(':scope > .charge-mark');
            if (!dist.length) {
                mark?.remove();
                return;
            }
            if (!mark) {
                mark = chargeMark(pos.x, pos.y);
                sq.prepend(mark);
            }
            mark.dataset.d = Math.min(...dist);
        });
    }

    // Mette sulla scacchiera i pezzi della partita riusando, per id, quelli già
    // disegnati: la UI ridisegna più volte per ogni click, e ricreare i pezzi
    // ogni volta interromperebbe le animazioni appena partite.
    _syncBoardPieces(board, squareAt) {
        const g = this.game;
        const existing = new Map();
        board.querySelectorAll('.square > .piece').forEach(el => existing.set(el.dataset.id, el));
        board.querySelectorAll('.square.king-in-check').forEach(el => el.classList.remove('king-in-check'));
        const checkedPlayer = g.checkedPlayer;

        g.pieces.forEach((piece) => {
            const squareElement = squareAt(piece.position.x, piece.position.y);
            if (!squareElement) return;
            const key = String(piece.id);
            let el = existing.get(key);
            if (el && el.dataset.type === piece.type && el.dataset.player === piece.player)
                existing.delete(key);
            else
                el = this._createPieceElement(piece);
            this._applyPieceState(el, piece);
            if (el.parentNode !== squareElement)
                squareElement.appendChild(el);
            if (checkedPlayer && piece.player === checkedPlayer && g.pieceTypes[piece.type]?.isKing)
                squareElement.classList.add('king-in-check');
        });
        existing.forEach(el => el.remove());
        const fx = BoardFx.for(board);
        const fxState = { phase: g.phase, checkedPlayer, history: g.turnHistoryStates };
        if (this._boardQuiet)
            fx?.resync(g.pieces, fxState);
        else
            fx?.update(g.pieces, { ...fxState, rewind: this._boardRewind });
    }

    // Un pezzo sulla scacchiera: <div class="piece …"> con dentro il gettone.
    _createPieceElement(piece) {
        const pieceElement = document.createElement('div');
        pieceElement.className = `piece ${piece.type.toLowerCase()} ${piece.player}`;
        pieceElement.dataset.id = piece.id;
        pieceElement.dataset.type = piece.type;
        pieceElement.dataset.player = piece.player;
        pieceElement.draggable = false;

        if (!this.game.pieceTypes[piece.type])
            console.warn(`Dati non trovati per il tipo di pezzo: ${piece.type}`);
        pieceElement.appendChild(createToken(piece.type, piece.player, {
            seed: piece.id,
            alt: this.game.pieceTypes[piece.type]?.name || piece.type,
        }));
        return pieceElement;
    }

    // Stati che cambiano da un turno all'altro senza cambiare il pezzo.
    _applyPieceState(el, piece) {
        el.classList.toggle('sguscio-temporaneo', piece.type === 'SGUSCIO' && piece.timer > 0);
        el.classList.toggle('piece-charged', this._isPieceCharged(piece));
        el.classList.toggle('is-charger', Boolean(piece.isProvidingCharge?.(this.game)));
        el.classList.toggle('can-evolve', Boolean(EVOLVES_TO[piece.type] && piece.canEvolve?.(this.game)));
    }

_getMobileSquareElement(x, y) {
    return this.dom.mobileChessboard.querySelector(`.square[data-x="${x}"][data-y="${y}"]`);
}

_renderMobilePieceGallery(g) {
    const container = this.dom.mobilePiecesGrid;
    if (!container) return;
    
    const availMap = new Map(g.AvailablePieces(g.currentPlayer).map(o => [o.type, o.available]));
    this._empty(container);
    container.style.display = ''; // la scelta delle fazioni lo aveva messo a block
    
    Object.entries(g.pieceTypes)
        .sort(([, a], [, b]) => a.cost - b.cost)
        .forEach(([type, data]) => {
            if (!availMap.has(type)) return; // Nascondi pezzi non presenti (es. robot in modalità AI)
            const btn = document.createElement('button');
            btn.className = 'piece-option';
            btn.dataset.type = type;
            const available = availMap.get(type);
            if (!available) btn.classList.add('not-available');
            if (type === g.selectedPieceType) btn.classList.add('piece-selected');
            if (!available) btn.disabled = true;
            
            const displayColor = this.localPlayerColor || g.currentPlayer || WHITE;
            btn.appendChild(createToken(type, displayColor, { alt: data.name }));
            btn.title = `${data.name} (${data.cost})`;
            this._markSwarm(btn, type);
            container.appendChild(btn);
        });
}

/** Chi sceglie le fazioni del giocatore di turno su questo schermo? */
_choosesHere(g, player) {
    if (g.mode === 'online') return player === this.localPlayerColor;
    if (g.mode === 'AI' || g.mode === 'LLM') return player === WHITE;
    return true;
}

/**
 * Scelta delle fazioni, al posto della galleria finché il giocatore di turno
 * non ha scelto: una scheda per fazione (il suo re e due pezzi), al massimo
 * FAMILY_LIMIT, poi Conferma. La scelta dell'altro giocatore, se c'è, si vede.
 */
_renderFamilyPicker(container, g, { mobile = false } = {}) {
    if (!container) return;
    const player = g.currentPlayer;
    const other = player === WHITE ? BLACK : WHITE;
    const who = player === WHITE ? 'Bianco' : 'Nero';
    const otherWho = other === WHITE ? 'Il Bianco' : 'Il Nero';
    // Pezzi già in campo (salvataggi di prima delle fazioni): le loro fazioni
    // sono obbligatorie, già segnate e fisse.
    const required = g.familiesUsedBy(player);
    if (!this._familyDraft || this._familyDraft.player !== player)
        this._familyDraft = { player, list: [...required], error: '' };
    const draft = this._familyDraft;
    // un nuovo disegno (stato aggiornato mentre si sceglie) non deve far
    // perdere il punto in cui si era con la tastiera
    const focused = container.contains(document.activeElement) ? document.activeElement.dataset.family : null;

    this._empty(container);
    container.style.display = 'block';
    const picker = document.createElement('div');
    picker.className = `family-picker${mobile ? ' family-picker--mobile' : ''}`;
    container.appendChild(picker);

    const line = (cls, text) => {
        const p = document.createElement('p');
        p.className = cls;
        p.textContent = text;
        picker.appendChild(p);
        return p;
    };
    if (g.families[other])
        line('family-picker__other', `${otherWho} gioca con ${familiesLabel(g.families[other])}.`);
    if (!this._choosesHere(g, player)) {
        line('family-picker__title', `${who}: sta scegliendo le fazioni…`);
        return;
    }
    line('family-picker__title', `${who}: scegli le tue fazioni`);
    const max = Math.min(FAMILY_LIMIT, g.familyOptions[player].length);
    line('family-picker__hint', max > 1 ? `al massimo ${max}: compri solo pezzi di queste` : 'compri solo pezzi di questa');
    if (required.length)
        line('family-picker__hint', `Hai già in campo pezzi di: ${familiesLabel(required)}.`);
    const status = line('family-picker__status', draft.error || '');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');

    const options = document.createElement('div');
    options.className = 'family-picker__options';
    picker.appendChild(options);
    const confirm = document.createElement('button');
    confirm.type = 'button';
    confirm.className = 'family-picker__confirm';
    confirm.textContent = 'Conferma';

    const refresh = () => {
        options.querySelectorAll('.family-option').forEach(btn => {
            const on = draft.list.includes(btn.dataset.family);
            btn.classList.toggle('chosen', on);
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        confirm.disabled = draft.list.length === 0;
    };

    for (const family of g.familyOptions[player]) {
        const info = FAMILY_INFO[family];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'family-option';
        btn.dataset.family = family;
        btn.title = info.name;
        btn.setAttribute('aria-label', info.name);
        if (required.includes(family)) btn.classList.add('required');
        const art = document.createElement('span');
        art.className = 'family-option__art';
        art.setAttribute('aria-hidden', 'true');
        [info.king, ...info.sample].forEach(type => {
            const cell = document.createElement('span');
            cell.className = 'family-option__piece';
            cell.appendChild(createToken(type, player, { alt: g.pieceTypes[type]?.name ?? type }));
            art.appendChild(cell);
        });
        const name = document.createElement('span');
        name.className = 'family-option__name';
        name.textContent = info.name;
        btn.append(art, name);
        btn.addEventListener('click', () => {
            const i = draft.list.indexOf(family);
            if (i >= 0 && !required.includes(family)) draft.list.splice(i, 1);
            else if (i < 0 && draft.list.length < max) draft.list.push(family);
            else {
                btn.classList.remove('shake');
                void btn.offsetWidth;
                btn.classList.add('shake');
                status.textContent = i >= 0
                    ? `${info.name}: hai già pezzi di questa fazione.`
                    : `Al massimo ${max} fazioni: togline una prima.`;
                return;
            }
            status.textContent = '';
            refresh();
        });
        options.appendChild(btn);
    }
    confirm.addEventListener('click', () => {
        if (!draft.list.length) return;
        if (g.chooseFamilies(player, [...draft.list])) {
            this._familyDraft = null;
            return;
        }
        draft.error = 'Scelta non valida: controlla le fazioni segnate.';
        this.syncDOMWithGameState();
    });
    picker.appendChild(confirm);
    refresh();
    if (focused)
        (focused ? options.querySelector(`[data-family="${focused}"]`) : null)?.focus();
}

_updateMobileInfoPanel(g) {
    if (g.selectedPieceType && g.pieceTypes[g.selectedPieceType]) {
        this._show(this.dom.mobileInfoPanel);
        this._renderMobileInfoPanel(g.pieceTypes[g.selectedPieceType]);
    } else if (g.selectedPiece && g.pieceTypes[g.selectedPiece.type]) {
        this._show(this.dom.mobileInfoPanel);
        this._renderMobileInfoPanel(g.pieceTypes[g.selectedPiece.type]);
    } else {
        this._hide(this.dom.mobileInfoPanel);
    }
}

_renderMobileInfoPanel(data) {
    if (!data) return;
    if (this.dom.mobileInfoTitle) this.dom.mobileInfoTitle.textContent = data.name;
    if (this.dom.mobileInfoContent) {
        this.dom.mobileInfoContent.innerHTML = `
            <div class="mobile-info-container">
                <div class="mobile-info-text">
                    <p><strong>Costo:</strong> ${data.cost}</p>
                    <p><strong>Sciame:</strong> ${data.swarmCount || data.maxCount || 1}</p>
                    <p><strong>Descrizione:</strong> ${data.description || 'Nessuna descrizione disponibile'}</p>
                </div>
                <div class="mobile-info-miniboard">
                    <div id="mobile-mini-chessboard" class="mobile-mini-chessboard"></div>
                </div>
            </div>
        `;
        
        // Riutilizza la logica desktop che già funziona
        this._renderMiniChessboard(document.getElementById('mobile-mini-chessboard'), data);
    }
}

_renderMiniChessboard(miniBoard, data) {
    if (!miniBoard || !data) return;
    
    // Questa è la stessa logica usata in _renderInfoPanel per il desktop
    this._empty(miniBoard);
    const S = 5, C = 2;
    const relMoves = Array.isArray(data.relativeMoves) ? data.relativeMoves : [];
    
    for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
            const sq = document.createElement('div');
            sq.className = 'mini-square ' + ((x + y) % 2 ? 'dark' : 'light');
            if (x === C && y === C) {
                let displayPlayerColor = WHITE; // Default
                if (this.mode === 'local') {
                    displayPlayerColor = this.game.currentPlayer || WHITE;
                } else { // online / llm / ai
                    displayPlayerColor = this.localPlayerColor || WHITE;
                }
                sq.appendChild(createToken(data.type || data.name, displayPlayerColor, { alt: data.name }));
            } else if (relMoves.some(m => m.dx === x - C && m.dy === y - C)) {
                sq.classList.add('highlight-move');
            }
            miniBoard.appendChild(sq);
        }
    }
}

_renderMobileMoveHistory(history) {
    const container = this.dom.mobileMovesList;
    if (!container) return;
    this._empty(container);
    if (!Array.isArray(history)) return;

    let displayIndex = 1;
    for (let i = 1; i < history.length; i++) {
        const formatted = this._fmtMove(history, i);
        if (!formatted) continue;
        const div = document.createElement('div');
        div.className = 'move-entry';
        div.textContent = `${displayIndex}. ${formatted}`;
        container.appendChild(div);
        displayIndex++;
    }
    if (displayIndex === 1) {
        const placeholder = document.createElement('div');
        placeholder.className = 'move-entry move-entry--placeholder';
        placeholder.textContent = 'Nessuna azione registrata';
        container.appendChild(placeholder);
    }
    container.scrollTop = container.scrollHeight;
}

    _highlightMobileValidPlacements(g) {
        if (g.phase !== SETUP || !g.selectedPieceType) return;
        if (this._shouldSuppressOpponentHighlights()) return;
        for (let y = 0; y < BOARD_HEIGHT; y++) {
            for (let x = 0; x < BOARD_WIDTH; x++) {
                if (g.isValidPlacement({ x, y }, g.currentPlayer)) {
                    const sq = this._getMobileSquareElement(x, y);
                    if (sq) sq.classList.add('valid-placement');
            }
        }
    }
}

    _showMobileMoves(g) {
        this._clearMobileHighlights();
        if (this._shouldSuppressOpponentHighlights()) return;
        let piece = null;
        if (g.selectedPiece) piece = g.selectedPiece;
        if (!piece || piece.player !== g.currentPlayer) return;
    
    const selectedSquare = this._getMobileSquareElement(piece.position.x, piece.position.y);
    if (selectedSquare) selectedSquare.classList.add('selected');
    
    piece.getValidMoves(g).forEach(move => {
        const moveSquare = this._getMobileSquareElement(move.x, move.y);
        if (moveSquare) moveSquare.classList.add(move.type);
    });
}

_clearMobileHighlights() {
    this.dom.mobileChessboard.querySelectorAll('.square.BASE, .square.CATTURA, .square.ZOMBIFICA, .square.DISTRUZIONE, .square.SPOSTAMENTO, .square.selected, .square.valid-placement')
        .forEach(el => {
            el.classList.remove('BASE', 'CATTURA', 'ZOMBIFICA', 'DISTRUZIONE', 'SPOSTAMENTO', 'selected', 'valid-placement');
        });
}

_handleOnlinePrompts(g) {
    const opponentColor = this.localPlayerColor === WHITE ? BLACK : WHITE;
    const opponentName = opponentColor === WHITE ? 'Bianco' : 'Nero';

    // Correggi per usare g.request invece di g.undoRequestedBy
    if (g.request && g.request.type === 'undo') {
        if (g.request.requestedBy === opponentColor) {
            this.showUndoPrompt(opponentName);
        } else if (g.request.requestedBy === this.localPlayerColor) {
            this.showRequestSentIndicator();
        }
    } else {
        this.hideUndoPrompt();
        this.hideRequestSentIndicator();
    }

    // Stessa logica per draw se implementata
    if (g.request && g.request.type === 'draw') {
        if (g.request.requestedBy === opponentColor) {
            this.showDrawPrompt(opponentName);
        } else if (g.request.requestedBy === this.localPlayerColor) {
            this.showRequestSentIndicator();
        }
    } else if (g.request?.type !== 'undo') { // Non nascondere se c'è richiesta undo
        this.hideDrawPrompt();
    }
    this._refreshChatRequestsVisibility();
}

_hideAllPrompts() {
    this.hideUndoPrompt();
    this.hideDrawPrompt();
    this.hideUndoTurnPrompt();
    this.hideRequestSentIndicator();
    this.hideUndoTurnRequestSentIndicator();
}

    _buildChessboard () {
        const b = this.dom.chessboard;
        b.innerHTML = '';                              
        for (let y = 0; y < BOARD_HEIGHT; y++) {
          for (let x = 0; x < BOARD_WIDTH; x++) {
            const sq = document.createElement('div');
            sq.className = `square ${(x + y) % 2 ? 'dark' : 'light'}`;
            sq.dataset.x = x;
            sq.dataset.y = y;
            b.appendChild(sq);
          }
        }
    }
    
    highlightValidPlacements () {
        if (this.game.phase !== SETUP || !this.game.selectedPieceType) return;
        if (this._shouldSuppressOpponentHighlights()) return;
        for (let y = 0; y < BOARD_HEIGHT; y++) {
            for (let x = 0; x < BOARD_WIDTH; x++) {
                if (this.game.isValidPlacement({ x, y }, this.game.currentPlayer)) {
                    const sq = this.getSquareElement(x, y);
                    if (sq) sq.classList.add('valid-placement');
                }
            }
        }
    }

    clearHighlights() {
        document.querySelectorAll('.square.BASE, .square.CATTURA,  .square.ZOMBIFICAZIONE, .square.DISTRUZIONE, .square.SPOSTAMENTO, .square.selected, .square.valid-placement, .square.ZOMBIFICA, .square.extra-move-pending')
            .forEach(el => {
                el.classList.remove('BASE', 'CATTURA', 'ZOMBIFICAZIONE', 'DISTRUZIONE', 'SPOSTAMENTO', 'selected', 'valid-placement', 'ZOMBIFICA', 'extra-move-pending');
            });
    }

    _shouldSuppressOpponentHighlights() {
        if (this.mode !== 'LLM' && this.mode !== 'online') return false;
        if (!this.localPlayerColor) return false;
        return this.game.currentPlayer !== this.localPlayerColor;
    }

    renderBoard() {
        const board = this.dom.chessboard;
        if (!board) return;

        this._syncChargeMarks(board, this.game);

        this._syncBoardPieces(board, (x, y) => this.getSquareElement(x, y));
    }

    showMoves(){
        this.clearHighlights();
        if (this._shouldSuppressOpponentHighlights()) return;
        let piece = null;
        if (this.game.selectedPiece) piece = this.game.selectedPiece;
        else if (this.hover) piece = this.game.getPieceAt(this.hover);
        if (!piece || piece.player !== this.game.currentPlayer) return; 
        this.getSquareElement(piece.position.x, piece.position.y).classList.add('selected');
        piece.getValidMoves(this.game).forEach(move => {
            this.getSquareElement(move.x, move.y).classList.add(move.type);
        });
    }

    _applyExtraMoveHighlight(position) {
        if (!position || typeof position.x !== 'number' || typeof position.y !== 'number')
            return;
        const square = this.getSquareElement(position.x, position.y);
        if (square)
            square.classList.add('extra-move-pending');
        if (this.dom?.mobileChessboard) {
            const mobileSquare = this._getMobileSquareElement(position.x, position.y);
            if (mobileSquare)
                mobileSquare.classList.add('extra-move-pending');
        }
    }

    _highlightPendingExtraMoves() {
        const g = this.game;
        if (!g)
            return;

        if (g.phase === CICACIARA_MOVE) {
            g.pieces
                .filter(piece => piece && piece.player === g.currentPlayer && piece.type === 'CICACIARA')
                .forEach(piece => this._applyExtraMoveHighlight(piece.position));
            return;
        }

        if (g.phase === TERMICIDIALI_MOVE) {
            const movedIds = Array.isArray(g.termicidialiMovedThisTurn) ? g.termicidialiMovedThisTurn : [];
            g.pieces
                .filter(piece =>
                    piece &&
                    piece.player === g.currentPlayer &&
                    piece.type === 'TERMICIDIALI' &&
                    !movedIds.includes(piece.id)
                )
                .forEach(piece => this._applyExtraMoveHighlight(piece.position));
        }
    }

    getSquareElement(x, y) {
        return this.dom.chessboard.querySelector(`.square[data-x="${x}"][data-y="${y}"]`);
    }

    _isPieceCharged(piece) {
        if (!piece || typeof piece.isCharged !== 'function')
            return false;
        if (typeof isRobotType === 'function')
            return isRobotType(piece.type) && piece.isCharged();
        return false;
    }

_cacheDOM () {
    const $ = id => document.getElementById(id);
    this.dom = {
        // Elementi esistenti
        chessboard      : $('chessboard'),
        pieceGallery    : $('piece-gallery'), 
        pieceGalleryMobileContainer: document.querySelector('.piece-gallery-mobile-container'),
        pieceGalleryMobile: $('piece-gallery-mobile'), 
        movesList       : $('moves-list'),
        moveHistory    : $('move-history'),
        postSetupPanel  : $('post-setup-panel'),
        capturedPanel   : $('captured-pieces-panel'),
        aiStatsCard     : $('ai-stats-card'),
        aiStatsIndicator: $('ai-stats-indicator'),
        aiStatsPositions: $('ai-stats-positions'),
        aiStatsDepth    : $('ai-stats-depth'),
        aiStatsTime     : $('ai-stats-time'),
        aiTimeSlider    : $('ai-time-slider'),
        aiTimeLabel     : $('ai-time-label'),
        gameLayout      : document.querySelector('.game-layout'),
        leftColumn      : document.getElementById('left-column'),
        centerColumn    : document.querySelector('.center-column'),
        rightColumn     : document.getElementById('info-panel'),
        leftResizer     : document.getElementById('left-panel-resizer'),
        rightResizer    : document.getElementById('right-panel-resizer'),
        mobileTopBar    : document.querySelector('.mobile-top-bar'),
        
        // Nuovi elementi mobile
        mobileLayout    : document.querySelector('.mobile-layout'),
        mobileContent   : document.querySelector('.mobile-content'),
        mobileChessboard: $('mobile-chessboard'),
        mobilePieceGallery: $('mobile-piece-gallery'),
        mobilePiecesGrid: $('mobile-pieces-grid'),
        mobileInfoPanel : $('mobile-info-panel'),
        mobileInfoTitle : $('mobile-info-title'),
        mobileInfoContent: $('mobile-info-content'),
        mobileMoveHistory: $('mobile-move-history'),
        mobilePhaseText : $('mobile-phase-text'),
        mobileWhitePoints: $('mobile-white-points'),
        mobileBlackPoints: $('mobile-black-points'),
        mobileScoresContainer: document.querySelector('.mobile-scores'),
        mobileMovesList : $('mobile-moves-list'),
        
        // Controlli esistenti
        desktopTurnPhaseText: $('desktop-turn-phase-text'),
        desktopGameInfoContainer: document.querySelector('.left-column .game-info-container'),
        playerScoresDesktop: document.querySelector('.left-column .player-scores'),
        whitePoints     : $('white-points'),
        blackPoints     : $('black-points'),
        whiteCaptured   : $('white-captured-display'),
        blackCaptured   : $('black-captured-display'),
        infoPanelContent: $('piece-info-content'),
        infoPanelBody   : $('piece-info-body'),
        infoPanelToggle : $('info-panel-toggle'),
        infoTitle       : $('info-panel-title'),
        infoCost        : $('piece-cost-info'),
        infoSwarm       : $('piece-swarm-info'),
        miniBoard       : $('mini-chessboard'),
        moveDesc        : $('movement-description'),
        abilityList     : $('ability-details'),
        abilityButtons  : $('ability-buttons'),
        undoBtn         : $('undo-btn'),
        drawBtn         : $('draw-btn'),
        resignBtn       : $('resign-btn'),
        mobileResignBtn : $('mobile-resign-btn'),
        claimWinBtn     : $('claim-win-btn'),
        mobileClaimWinBtn: $('mobile-claim-win-btn'),
        
        // Prompt online
        undoPrompt              : $('undo-prompt'),
        undoRequester           : $('undo-requester'),
        undoAcceptBtn           : $('undo-accept-btn'),
        undoRejectBtn           : $('undo-reject-btn'),
        requestSentIndicator    : $('request-sent-indicator'),
        drawPrompt              : $('draw-prompt'),
        drawRequester           : $('draw-requester'),
        drawAcceptBtn           : $('draw-accept-btn'),
        drawRejectBtn           : $('draw-reject-btn'),
        undoTurnPrompt          : $('undo-turn-prompt'),
        undoTurnRequester       : $('undo-turn-requester'),
        undoTurnAcceptBtn       : $('undo-turn-accept-btn'),
        undoTurnRejectBtn       : $('undo-turn-reject-btn'),
        undoTurnRequestSentIndicator: $('undo-turn-request-sent-indicator'),
        // Prompt online mobile
        mobileUndoPrompt        : $('mobile-undo-prompt'),
        mobileUndoRequester     : $('mobile-undo-requester'),
        mobileUndoAcceptBtn     : $('mobile-undo-accept-btn'),
        mobileUndoRejectBtn     : $('mobile-undo-reject-btn'),
        mobileDrawPrompt        : $('mobile-draw-prompt'),
        mobileDrawRequester     : $('mobile-draw-requester'),
        mobileDrawAcceptBtn     : $('mobile-draw-accept-btn'),
        mobileDrawRejectBtn     : $('mobile-draw-reject-btn'),
        mobileRequestSentIndicator: $('mobile-request-sent-indicator'),
        mobilePromptsContainer  : document.querySelector('.mobile-prompts-container'),

        // Chat di supporto
        supportChatContainer    : $('support-chat'),
        supportChatTitle        : document.querySelector('#support-chat .support-chat__header h4'),
        supportChatBody         : $('support-chat-body'),
        supportChatMessages     : $('support-chat-messages'),
        supportChatForm         : $('support-chat-form'),
        supportChatInput        : $('support-chat-input'),
        supportChatToggle       : $('support-chat-toggle'),
        supportChatActions      : document.getElementById('support-chat-actions'),
        supportChatRequests     : document.getElementById('support-chat-requests'),
        mobileSupportChatContainer: $('support-chat-mobile'),
        mobileSupportChatTitle  : document.querySelector('#support-chat-mobile .support-chat__header h4'),
        mobileSupportChatBody   : $('support-chat-mobile-body'),
        mobileSupportChatMessages: $('support-chat-mobile-messages'),
        mobileSupportChatForm   : $('support-chat-mobile-form'),
        mobileSupportChatInput  : $('support-chat-mobile-input'),
        mobileSupportChatToggle : $('support-chat-mobile-toggle'),
        mobileSupportChatHeader : $('support-chat-mobile-header'),
        mobileSupportChatBadge  : $('support-chat-mobile-badge'),
        mobileMoreBtn           : $('mobile-more-btn'),
        mobileGameMenu          : $('mobile-game-menu'),

        // Modale vittoria
        victoryModal           : $('victory-modal'),
        victoryTitle           : $('victory-modal-title'),
        victoryMessage         : $('victory-modal-message'),
        victoryHelperText      : $('victory-modal-helper'),
        victoryRematchBtn      : $('victory-rematch-btn'),
        victoryMenuBtn         : $('victory-menu-btn')
      };
      this.dom.chessboardContainer     = this.dom.chessboard;
      this.dom.abilityButtonsContainer = this.dom.abilityButtons;
      this._refreshChatRequestsVisibility();
      this._applyRightPanelLayout();
  }

    _initAiStatsCard() {
        const d = this.dom;
        if (!d.aiStatsCard) return;

        // Mostra la card solo in modalità AI
        const isAiMode = this.mode === 'AI' || this.mode === 'LLM';
        d.aiStatsCard.style.display = isAiMode ? '' : 'none';
        if (!isAiMode) return;

        // Slider per tempo massimo (vale anche per i motori dell'arena: la
        // partita legge il budget a ogni mossa, vedi Game.engineBudgetMs)
        if (d.aiTimeSlider) {
            d.aiTimeSlider.value = getAiTimeBudget();
            d.aiTimeLabel.textContent = (getAiTimeBudget() / 1000).toFixed(1) + 's';
            d.aiTimeSlider.addEventListener('input', () => {
                const val = parseInt(d.aiTimeSlider.value, 10);
                setAiTimeBudget(val);
                d.aiTimeLabel.textContent = (val / 1000).toFixed(1) + 's';
            });
        }

        // Polling stats ogni 200ms
        this._aiStatsPollId = setInterval(() => {
            const stats = getAiStats();
            if (d.aiStatsPositions) d.aiStatsPositions.textContent = stats.positions.toLocaleString();
            if (d.aiStatsDepth) d.aiStatsDepth.textContent = stats.depth || '—';
            if (d.aiStatsTime) d.aiStatsTime.textContent = stats.lastTime ? stats.lastTime + 'ms' : '—';
            if (d.aiStatsIndicator) {
                d.aiStatsIndicator.className = 'ai-stats-card__indicator' + (stats.running ? ' thinking' : (stats.lastTime ? ' done' : ''));
            }
        }, 200);
    }

    _initResizablePanels() {
        const { gameLayout, leftColumn, centerColumn, rightColumn } = this.dom;
        if (!gameLayout || !centerColumn)
            return;

        const isVisible = (element) => {
            if (!element)
                return false;
            return window.getComputedStyle(element).display !== 'none';
        };
        const chatPanel = this.dom.supportChatContainer;
        const infoPanel = this.dom.infoPanelContent;

        const setCursorMode = (mode) => {
            document.body.classList.remove('resizing-horizontal', 'resizing-vertical');
            if (mode === 'horizontal')
                document.body.classList.add('resizing-horizontal');
            else if (mode === 'vertical')
                document.body.classList.add('resizing-vertical');
        };

        const onPointerMove = (event) => {
            if (!this._resizeState)
                return;
            this._handleResizeMove(event);
        };

        const stopResize = () => {
            if (!this._resizeState)
                return;
            const { target, pointerId, type } = this._resizeState;
            if (pointerId != null && target?.hasPointerCapture(pointerId))
                target.releasePointerCapture(pointerId);
            this._resizeState = null;
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', stopResize);
            window.removeEventListener('pointercancel', stopResize);
            setCursorMode(null);
            if (type === 'right-sub')
                this._applyRightPanelLayout();
        };

        const startResize = (type, event) => {
            if (type === 'left' && (!leftColumn || !isVisible(leftColumn)))
                return;
            if (type === 'right' && (!rightColumn || !isVisible(rightColumn)))
                return;

            const target = event.currentTarget;
            if (!target)
                return;

            event.preventDefault();
            event.stopPropagation();

            const leftRect = isVisible(leftColumn) ? leftColumn.getBoundingClientRect() : null;
            const centerRect = centerColumn.getBoundingClientRect();
            const rightRect = isVisible(rightColumn) ? rightColumn.getBoundingClientRect() : null;
            const layoutRect = gameLayout.getBoundingClientRect();
            const layoutStyles = window.getComputedStyle(gameLayout);
            const columnGap = parseFloat(layoutStyles.columnGap) || 0;
            const columnCount = (isVisible(leftColumn) ? 1 : 0) + 1 + (isVisible(rightColumn) ? 1 : 0);

            target.setPointerCapture(event.pointerId);

            this._resizeState = {
                type,
                target,
                pointerId: event.pointerId,
                startX: event.clientX,
                startLeftWidth: leftRect ? leftRect.width : 0,
                startCenterWidth: centerRect.width,
                startRightWidth: rightRect ? rightRect.width : 0,
                layoutWidth: layoutRect?.width || window.innerWidth,
                columnGap,
                columnCount
            };

            setCursorMode('horizontal');
            window.addEventListener('pointermove', onPointerMove);
            window.addEventListener('pointerup', stopResize);
            window.addEventListener('pointercancel', stopResize);
        };

        const isNearEdge = (rect, event, edge) => {
            if (!rect)
                return false;
            if (edge === 'left')
                return (event.clientX - rect.left) <= PANEL_EDGE_DRAG_THRESHOLD;
            return (rect.right - event.clientX) <= PANEL_EDGE_DRAG_THRESHOLD;
        };

        const isNearHorizontalEdge = (rect, event, edge) => {
            if (!rect)
                return false;
            if (edge === 'top')
                return (event.clientY - rect.top) <= SUB_PANEL_EDGE_DRAG_THRESHOLD;
            return (rect.bottom - event.clientY) <= SUB_PANEL_EDGE_DRAG_THRESHOLD;
        };

        const canResizeSubPanels = () => {
            if (!chatPanel || !infoPanel)
                return false;
            if (window.innerWidth <= 768)
                return false;
            return !chatPanel.classList.contains('collapsed') && !infoPanel.classList.contains('collapsed');
        };

        const startSubResize = (event) => {
            if (!canResizeSubPanels())
                return;

            const target = event.currentTarget;
            if (!target)
                return;

            const chatRect = chatPanel.getBoundingClientRect();
            const infoRect = infoPanel.getBoundingClientRect();
            const totalHeight = chatRect.height + infoRect.height;
            if (totalHeight <= 0)
                return;

            event.preventDefault();
            event.stopPropagation();

            target.setPointerCapture(event.pointerId);

            const minLimit = Math.min(RIGHT_SUB_PANEL_MIN, totalHeight / 2);

            this._resizeState = {
                type: 'right-sub',
                target,
                pointerId: event.pointerId,
                startY: event.clientY,
                startChatHeight: chatRect.height,
                totalSubHeight: totalHeight,
                minChat: minLimit,
                minInfo: minLimit
            };

            setCursorMode('vertical');
            window.addEventListener('pointermove', onPointerMove);
            window.addEventListener('pointerup', stopResize);
            window.addEventListener('pointercancel', stopResize);
        };

        leftColumn?.addEventListener('pointerdown', (event) => {
            if (!centerColumn || !isVisible(leftColumn))
                return;
            if (typeof event.button === 'number' && event.button !== 0)
                return;
            const rect = leftColumn.getBoundingClientRect();
            if (!isNearEdge(rect, event, 'right'))
                return;
            startResize('left', event);
        });

        centerColumn.addEventListener('pointerdown', (event) => {
            if (typeof event.button === 'number' && event.button !== 0)
                return;
            const rect = centerColumn.getBoundingClientRect();
            const leftIsVisible = isVisible(leftColumn);
            const rightIsVisible = isVisible(rightColumn);
            if (leftIsVisible && isNearEdge(rect, event, 'left')) {
                startResize('left', event);
                return;
            }
            if (rightIsVisible && isNearEdge(rect, event, 'right')) {
                startResize('right', event);
            }
        });

        rightColumn?.addEventListener('pointerdown', (event) => {
            if (!isVisible(rightColumn))
                return;
            if (typeof event.button === 'number' && event.button !== 0)
                return;

            const rect = rightColumn.getBoundingClientRect();
            if (isNearEdge(rect, event, 'left')) {
                startResize('right', event);
                return;
            }

            if (!canResizeSubPanels())
                return;
            if (event.target?.closest('button, input, textarea, a'))
                return;

            const chatRect = chatPanel?.getBoundingClientRect();
            if (!chatRect)
                return;

            const boundary = chatRect.bottom;
            if (Math.abs(event.clientY - boundary) <= SUB_PANEL_EDGE_DRAG_THRESHOLD) {
                startSubResize(event);
            }
        });
    }

    _handleResizeMove(event) {
        const state = this._resizeState;
        if (!state)
            return;

        const rootStyle = document.documentElement.style;
        const layoutWidth = state.layoutWidth || this.dom.gameLayout?.getBoundingClientRect()?.width || window.innerWidth;
        const gapCount = Math.max(0, (state.columnCount || 3) - 1);
        const availableWidth = Math.max(0, layoutWidth - (state.columnGap || 0) * gapCount);
        const viewportLimit = availableWidth > 0 ? availableWidth * SIDE_PANEL_MAX_RATIO : Infinity;

        if (state.type === 'left') {
            const delta = event.clientX - state.startX;
            const maxByCenter = state.startLeftWidth + Math.max(0, state.startCenterWidth - CENTER_PANEL_MIN);
            const proposed = state.startLeftWidth + delta;
            const clamped = Math.max(
                LEFT_PANEL_MIN,
                Math.min(maxByCenter, Math.min(viewportLimit, proposed))
            );
            rootStyle.setProperty('--left-panel-width', `${clamped}px`);
        } else if (state.type === 'right') {
            const delta = state.startX - event.clientX;
            const maxByCenter = state.startRightWidth + Math.max(0, state.startCenterWidth - CENTER_PANEL_MIN);
            const proposed = state.startRightWidth + delta;
            const clamped = Math.max(
                RIGHT_PANEL_MIN,
                Math.min(maxByCenter, Math.min(viewportLimit, proposed))
            );
            rootStyle.setProperty('--right-panel-width', `${clamped}px`);
        } else if (state.type === 'right-sub') {
            const chat = this.dom.supportChatContainer;
            const info = this.dom.infoPanelContent;
            if (!chat || !info)
                return;
            const total = state.totalSubHeight || (chat.getBoundingClientRect().height + info.getBoundingClientRect().height);
            if (!total)
                return;
            const minChat = state.minChat ?? RIGHT_SUB_PANEL_MIN;
            const minInfo = state.minInfo ?? RIGHT_SUB_PANEL_MIN;
            const available = Math.max(minChat + minInfo, total);
            const tentative = state.startChatHeight + (event.clientY - state.startY);
            const chatHeight = Math.max(minChat, Math.min(available - minInfo, tentative));
            if (!Number.isFinite(chatHeight) || chatHeight <= 0)
                return;
            this._rightPanelRatio = chatHeight / available;
            this._rightPanelRatio = Math.min(0.85, Math.max(0.15, this._rightPanelRatio));
            this._applyRightPanelLayout();
        }
    }


    _bindGlobalEventListeners () {
        const d = this.dom;
        
        // Eventi desktop
        d.pieceGallery?.addEventListener('click',   e => this._onGalleryClick(e, d.pieceGallery));
        d.pieceGallery?.addEventListener('mouseover', e => this._onGalleryHover(e, d.pieceGallery));
        d.pieceGallery?.addEventListener('mouseout',  e => this._onGalleryOut(e, d.pieceGallery));
        d.chessboard?.addEventListener('click',   e => this._onBoardClick(e));
        d.chessboard?.addEventListener('mouseover', e => this._onBoardHover(e));
        d.chessboard?.addEventListener('mouseout',  e => this._onBoardOut(e));
        d.abilityButtons?.addEventListener('click', e => this._onAbilityClick(e));
        d.undoBtn?.addEventListener('click', () => this.game.requestUndo());
        d.drawBtn?.addEventListener('click', () => this.game.requestDraw());
        // Patta: online si propone all'avversario, in locale si conferma;
        // contro AI o LLM non c'è.
        const noDraw = this.mode === 'AI' || this.mode === 'LLM';
        [d.drawBtn, document.getElementById('mobile-draw-btn')].forEach(btn => {
            if (btn) btn.style.display = noDraw ? 'none' : '';
        });
        [d.resignBtn, d.mobileResignBtn].forEach(btn => btn?.addEventListener('click', () => this.game.resign()));
        [d.claimWinBtn, d.mobileClaimWinBtn].forEach(btn => btn?.addEventListener('click', () => this._claimAbandonVictory(btn)));
        d.victoryRematchBtn?.addEventListener('click', () => this._scheduleRematch());
        d.victoryMenuBtn?.addEventListener('click', () => {
            if (typeof window.showHomeConfirmDialog === 'function')
                window.showHomeConfirmDialog();
            else
                this._returnToMenu();
        });
        
        // Eventi mobile
        d.mobilePiecesGrid?.addEventListener('click', e => this._onGalleryClick(e, d.mobilePiecesGrid));
        d.mobileChessboard?.addEventListener('click', e => this._onMobileBoardClick(e));
        
        // Controlli mobile
        const mobileBackBtn = document.getElementById('mobile-back-to-menu-btn');
        if (mobileBackBtn) {
            mobileBackBtn.onclick = () => {
                if (typeof window.showHomeConfirmDialog === 'function')
                    window.showHomeConfirmDialog();
                else
                    this._returnToMenu();
            };
        }
        document.getElementById('mobile-undo-btn')?.addEventListener('click', () => this.game.requestUndo());
        document.getElementById('mobile-draw-btn')?.addEventListener('click', () => this.game.requestDraw());
        this._bindMobileGameMenu();
        
        // Listener per i prompt online
        d.undoAcceptBtn?.addEventListener('click',   () => this.game.undo());
        d.undoRejectBtn?.addEventListener('click',   () => this.game.rejectUndo());
        d.drawAcceptBtn?.addEventListener('click',   () => this.game.acceptDraw());
        d.drawRejectBtn?.addEventListener('click',   () => this.game.rejectDraw());
        // Eventi prompt mobile
        d.mobileUndoAcceptBtn?.addEventListener('click', () => this.game.undo());
        d.mobileUndoRejectBtn?.addEventListener('click', () => this.game.rejectUndo());
        d.mobileDrawAcceptBtn?.addEventListener('click', () => this.game.acceptDraw());
        d.mobileDrawRejectBtn?.addEventListener('click', () => this.game.rejectDraw());

        if (d.supportChatForm) {
            d.supportChatForm.addEventListener('submit', (event) => {
                event.preventDefault();
                void this._submitChatMessage(d.supportChatInput);
            });
        }

        if (d.mobileSupportChatForm) {
            d.mobileSupportChatForm.addEventListener('submit', (event) => {
                event.preventDefault();
                void this._submitChatMessage(d.mobileSupportChatInput, true);
            });
        }

        d.supportChatToggle?.addEventListener('click', () => this._toggleChatCollapse(false));
        // Sul telefono si apre e si chiude toccando tutta l'intestazione (il
        // "+" ci sta dentro). onclick e non addEventListener: un interruttore
        // legato due volte si riaprirebbe e richiuderebbe da solo.
        const mobileChatHandle = d.mobileSupportChatHeader || d.mobileSupportChatToggle;
        if (mobileChatHandle) mobileChatHandle.onclick = () => this._toggleChatCollapse(true);
        d.infoPanelToggle?.addEventListener('click', () => this._toggleInfoPanel());
    }

    /**
     * Il menu "⋯" della barra sul telefono (Patta, Abbandona): si apre col
     * pulsante, si chiude scegliendo una voce, toccando fuori o con Esc.
     */
    _bindMobileGameMenu() {
        const { mobileMoreBtn: btn, mobileGameMenu: menu } = this.dom;
        if (!btn || !menu) return;
        const setOpen = (open) => {
            menu.hidden = !open;
            btn.setAttribute('aria-expanded', String(open));
        };
        // onclick: legato una volta sola anche se la pagina crea un'altra UI
        btn.onclick = (event) => {
            event.stopPropagation();
            setOpen(menu.hidden);
        };
        // la voce fa il suo lavoro (listener propri), poi il menu si chiude
        menu.onclick = (event) => {
            if (event.target.closest('button')) setOpen(false);
        };
        if (menu.dataset.outsideBound) return;
        menu.dataset.outsideBound = '1';
        document.addEventListener('pointerdown', (event) => {
            if (!menu.hidden && !menu.contains(event.target) && !btn.contains(event.target)) setOpen(false);
        });
        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && !menu.hidden) setOpen(false);
        });
    }

    /**
     * Abbandona / Patta si spengono a partita finita; "Vittoria per abbandono"
     * compare online quando l'avversario, di turno, non si fa vivo da un po'
     * (stima locale: decide il server).
     */
    _updateGameEndControls() {
        const g = this.game, d = this.dom;
        if (!g) return;
        const over = [BLACK_WIN, WHITE_WIN, DRAW].includes(g.phase) || Boolean(g.onlineFinished);
        const online = this.mode === 'online';
        const pendingRequest = online && Boolean(g.request?.type);
        [d.resignBtn, d.mobileResignBtn].forEach(btn => { if (btn) btn.disabled = over; });
        [d.drawBtn, document.getElementById('mobile-draw-btn')].forEach(btn => { if (btn) btn.disabled = over || pendingRequest; });
        const canClaim = online && !over && this.localPlayerColor && g.currentPlayer !== this.localPlayerColor
            && typeof window.canClaimAbandon === 'function'
            && window.canClaimAbandon({ lastMoveAtMs: g.onlineLastMoveAtMs, opponentSeenMs: this._opponentSeenMs });
        [d.claimWinBtn, d.mobileClaimWinBtn].forEach(btn => { if (btn && !btn.dataset.busy) btn.style.display = canClaim ? '' : 'none'; });
        // Sul telefono Vittoria prende il posto di "indietro" e dei punti
        // (l'avversario non c'è: non può accettare l'annullamento).
        if (d.mobileClaimWinBtn && !d.mobileClaimWinBtn.dataset.busy)
            d.mobileTopBar?.classList.toggle('has-claim', canClaim);
    }

    async _claimAbandonVictory(btn) {
        if (!btn || btn.dataset.busy) return;
        btn.dataset.busy = '1';
        btn.disabled = true;
        const label = btn.textContent;
        const ok = await this.game.claimAbandonVictory();
        if (!ok) btn.textContent = 'L\'avversario è ancora collegato';
        setTimeout(() => {
            btn.textContent = label;
            btn.disabled = false;
            delete btn.dataset.busy;
            this._updateGameEndControls();
        }, ok ? 0 : 3000);
    }

    async _submitChatMessage(inputElement, isMobile = false) {
        if (!inputElement)
            return;

        const rawValue = inputElement.value ?? '';
        const trimmed = rawValue.trim();
        if (!trimmed)
            return;

        const normalizedText = trimmed.slice(0, CHAT_MESSAGE_MAX_LENGTH).trim();
        if (!normalizedText)
            return;

        const { playerColor, authorName } = this._getChatAuthorInfo();
        this.game.addChatMessage({
            text: normalizedText,
            playerColor,
            authorName
        });

        inputElement.value = '';
        if (isMobile)
            inputElement.blur();
        else
            inputElement.focus();

        if (!this._shouldUseAssistantChat())
            return;

        try {
            const assistantReply = await this._callChatAssistant(normalizedText);
            if (assistantReply) {
                this.game.addChatMessage({
                    text: assistantReply,
                    playerColor: null,
                    authorName: this._getAssistantDisplayName()
                });
            }
        } catch (error) {
            console.error('[UI] Errore risposta chat LLM:', error);
            // Politica sui modelli: se nessun fornitore ammesso serve il
            // modello, lo si dice per quello che è.
            const policyBlocked = error?.code === 'functions/failed-precondition';
            this.game.addChatMessage({
                text: policyBlocked
                    ? `Errore: ${error.message}`
                    : 'Errore: assistente non disponibile in questo momento.',
                playerColor: null,
                authorName: 'Sistema'
            });
        }
    }

    _shouldUseAssistantChat() {
        const mode = this.game?.mode;
        return mode === 'LLM' || mode === 'local';
    }

    _updateChatHeader() {
        const label = this._getChatHeaderLabel();
        if (this.dom.supportChatTitle)
            this.dom.supportChatTitle.textContent = label;
        if (this.dom.mobileSupportChatTitle)
            this.dom.mobileSupportChatTitle.textContent = label;
        // Online la chat è fra i due giocatori, non con l'assistente.
        if (this.game?.mode === 'online') {
            for (const input of [this.dom.supportChatInput, this.dom.mobileSupportChatInput])
                if (input) input.placeholder = "Scrivi all'avversario...";
        }
    }

    _applyRightPanelLayout() {
        const chat = this.dom.supportChatContainer;
        const info = this.dom.infoPanelContent;
        if (!chat || !info)
            return;
        if (window.innerWidth <= 768)
            return;

        const resetFlex = (element) => {
            element.style.flex = '';
            element.style.flexBasis = '';
            element.style.flexGrow = '';
        };

        resetFlex(chat);
        resetFlex(info);

        const chatCollapsed = chat.classList.contains('collapsed');
        const infoCollapsed = info.classList.contains('collapsed');

        if (chatCollapsed && infoCollapsed)
            return;

        if (chatCollapsed) {
            chat.style.flex = '0 0 auto';
            info.style.flex = '1 1 0%';
            return;
        }

        if (infoCollapsed) {
            chat.style.flex = '1 1 0%';
            info.style.flex = '0 0 auto';
            return;
        }

        const ratio = Math.min(0.85, Math.max(0.15, this._rightPanelRatio ?? 0.5));
        chat.style.flex = `${ratio} 1 0%`;
        info.style.flex = `${1 - ratio} 1 0%`;
    }

    _getChatHeaderLabel() {
        const mode = this.game?.mode;
        if (!mode)
            return 'Chat';

        if (mode === 'LLM')
            return this._getAssistantDisplayName();

        if (mode === 'online') {
            const localLabel = this._getPlayerLabel(this.localPlayerColor, true);
            const remoteColor = this.localPlayerColor === WHITE
                ? BLACK
                : this.localPlayerColor === BLACK
                    ? WHITE
                    : null;
            const remoteLabel = this._getPlayerLabel(remoteColor, false);
            if (localLabel && remoteLabel)
                return `${localLabel} - ${remoteLabel}`;
            return 'Chat Giocatori';
        }

        if (mode === 'local')
            return CHAT_LOCAL_HEADER;

        return 'Chat';
    }

    _getAssistantDisplayName() {
        if (this.game?.mode === 'local')
            return CHAT_LOCAL_HEADER;
        // In Filo fuori da una sfida a un modello risponde il modello scelto in Filo per l'aiuto.
        if (this.game?.mode !== 'LLM') return 'Filo';
        const modelId = this.game?.model || CHAT_ASSISTANT_MODEL;
        if (typeof modelId === 'string') {
            const trimmed = modelId.trim();
            if (trimmed) {
                const known = LLM_MODELS.find((m) => m.id === trimmed);
                return known ? known.name : trimmed;
            }
        }
        return CHAT_LOCAL_HEADER;
    }

    _getPlayerLabel(color, isLocal) {
        if (color === WHITE)
            return isLocal ? 'Tu (Bianco)' : 'Avversario (Bianco)';
        if (color === BLACK)
            return isLocal ? 'Tu (Nero)' : 'Avversario (Nero)';
        return isLocal ? 'Tu' : 'Avversario';
    }

    _describeAssistantRole(mode) {
        switch (mode) {
        case 'LLM':
            return 'Modalità: sfida LLM. Il modello gioca come Nero e risponde alle domande come giocatore in partita.';
        case 'local':
            return 'Modalità: partita locale tra due giocatori umani. Il modello funge da assistente esterno che fornisce spiegazioni e consigli senza muovere pezzi.';
        case 'online':
            return 'Modalità: partita online tra due giocatori umani. Il modello funge da assistente esterno per entrambi.';
        default:
            return `Modalità: ${mode || 'sconosciuta'}. Il modello fornisce supporto informativo.`;
        }
    }

    async _callChatAssistant(userMessage) {
        if (typeof window.signInAnonymouslyIfNeeded === 'function') {
            try {
                await window.signInAnonymouslyIfNeeded();
            } catch (authError) {
                console.warn('[UI] Accesso anonimo per LLM non riuscito:', authError);
            }
        }

        if (!window.firebaseFunctions || typeof window.firebaseFunctions.httpsCallable !== 'function')
            throw new Error('Servizio LLM non disponibile.');

        const callLLMFunction = window.firebaseFunctions.httpsCallable('callLLM');
        // Vuoto: il modello lo decide Filo (quello della funzione «Scacchissimi», o della chat).
        const modelId = (this.game?.mode === 'LLM' && this.game?.model) ? this.game.model : '';
        const response = await callLLMFunction({
            model: modelId,
            systemPrompt: CHAT_SYSTEM_PROMPT,
            userPrompt: this._buildChatUserPrompt(userMessage),
            generationConfig: {
                temperature: 0.2,
                maxOutputTokens: CHAT_ASSISTANT_MAX_TOKENS
            }
        });

        const rawReply = typeof response?.data === 'string' ? response.data : '';
        const sanitized = this._sanitizeAssistantReply(rawReply);
        if (!sanitized)
            throw new Error('Risposta vuota dal modello.');
        return sanitized;
    }

    _buildChatUserPrompt(userMessage) {
        const state = typeof this.game?.getGameState === 'function'
            ? this.game.getGameState(true)
            : null;

        const stateSummary = state
            ? JSON.stringify({
                phase: state.phase,
                currentPlayer: state.currentPlayer,
                points: state.points,
                pieces: state.pieces,
                request: state.request,
                lastTurnCapture: state.lastTurnCapture,
                termicidialiMovedThisTurn: state.termicidialiMovedThisTurn
            }, null, 2)
            : '{}';

        const g = this.game;
        const familiesInfo = g?.familiesFor
            ? `Fazioni: Bianco=${familiesLabel(g.familiesFor(WHITE)) || 'da scegliere'} Nero=${familiesLabel(g.familiesFor(BLACK)) || 'da scegliere'}${g.families?.[WHITE] ? '' : ' (Bianco non ha ancora scelto)'}${g.families?.[BLACK] ? '' : ' (Nero non ha ancora scelto)'}`
            : null;
        const turnInfo = [
            `Fase: ${state?.phase ?? 'sconosciuta'}`,
            `Turno: ${state ? (state.currentPlayer === WHITE ? 'bianco' : 'nero') : 'n/d'}`,
            `Punti: Bianco=${typeof state?.points?.[WHITE] === 'number' ? state.points[WHITE] : 'n/d'} Nero=${typeof state?.points?.[BLACK] === 'number' ? state.points[BLACK] : 'n/d'}`,
            familiesInfo,
        ].filter(Boolean).join(' | ');

        const modeInfo = this._describeAssistantRole(this.game?.mode);

        const rulesText = this.chatRulesText || 'Regole non disponibili.';
        const piecesReference = this.chatPiecesReference || '';
        const boardSummary = this._buildAvailableMovesSummary();
        const history = this._buildChatHistoryForAssistant();

        return [
            '<rules>',
            rulesText,
            '</rules>',
            '<pieces_reference>',
            piecesReference,
            '</pieces_reference>',
            '<mode>',
            modeInfo,
            '</mode>',
            '<state_json>',
            stateSummary,
            '</state_json>',
            '<turn_info>',
            turnInfo,
            '</turn_info>',
            boardSummary,
            history,
            '<question>',
            userMessage,
            '</question>'
        ].filter(Boolean).join('\n');
    }

    _buildAvailableMovesSummary() {
        if (!this.game)
            return '<board_summary>Nessun dato disponibile.</board_summary>';

        const boardString = typeof this.game.buildBoardString === 'function'
            ? this.game.buildBoardString()
            : '';

        let extraInfo = '';
        if (typeof this.game.buildMovesList === 'function') {
            if (this.game.phase === PLAY || this.game.phase === CICACIARA_MOVE || this.game.phase === TERMICIDIALI_MOVE) {
                const moveFilter = this.game.phase === CICACIARA_MOVE
                    ? 'cicaciara'
                    : (this.game.phase === TERMICIDIALI_MOVE ? 'termicidiali' : null);
                const moves = this.game.buildMovesList(moveFilter);
                extraInfo = moves ? `Mosse disponibili: ${moves}` : 'Nessuna mossa disponibile.';
            } else if (this.game.phase === SETUP && typeof this.game.buildAvailablePiecesList === 'function') {
                const available = this.game.buildAvailablePiecesList();
                extraInfo = available ? `Pezzi piazzabili: ${available}` : 'Nessun pezzo piazzabile.';
            }
        }

        return [
            '<board_summary>',
            boardString || 'Tabellone non disponibile.',
            extraInfo,
            '</board_summary>'
        ].filter(Boolean).join('\n');
    }

    _buildChatHistoryForAssistant(limit = 8) {
        const messages = Array.isArray(this.game?.chatMessages)
            ? this.game.chatMessages.slice(-limit)
            : [];

        if (!messages.length)
            return '<chat_history>Nessuna conversazione precedente.</chat_history>';

        const historyLines = messages.map(message => {
            const author = message?.author || 'Giocatore';
            const text = message?.text || '';
            return `${author}: ${text}`;
        });

        return `<chat_history>\n${historyLines.join('\n')}\n</chat_history>`;
    }

    _sanitizeAssistantReply(rawReply) {
        if (!rawReply)
            return '';
        let cleaned = rawReply;
        cleaned = cleaned.replace(/<think>[\s\S]*?<\/think>/gi, '');
        cleaned = cleaned.replace(/<plan>[\s\S]*?<\/plan>/gi, '');
        cleaned = cleaned.replace(/<analysis>[\s\S]*?<\/analysis>/gi, '');
        return cleaned.trim();
    }

    _shouldShowAuthor(message) {
        if (!message || !this.game)
            return false;
        if (this.game.mode === 'LLM')
            return false;
        if (this.game.mode === 'local' || this.game.mode === 'online')
            return message.author !== 'Sistema';
        return false;
    }

    _extractRulesText() {
        const rulesElement = document.getElementById('hidden-rules');
        if (!rulesElement)
            return '';
        return (rulesElement.textContent || '').trim();
    }

    _buildPiecesReference() {
        if (typeof P_INFO !== 'object' || !P_INFO)
            return '';

        const lines = Object.values(P_INFO).map(info => {
            if (!info)
                return '';
            const name = info.name || info.type || 'Pezzo';
            const type = info.type || '';
            const cost = typeof info.cost === 'number' ? info.cost : '?';
            const description = info.description || '';
            return `${name} (${type}) - costo ${cost}. ${description}`;
        }).filter(Boolean);

        return lines.join('\n');
    }

    _getChatAuthorInfo() {
        if (this.localPlayerColor === WHITE)
            return { playerColor: WHITE, authorName: 'Giocatore Bianco' };
        if (this.localPlayerColor === BLACK)
            return { playerColor: BLACK, authorName: 'Giocatore Nero' };
        return { playerColor: null, authorName: 'Giocatore' };
    }

    _toggleChatCollapse(isMobile) {
        const container = isMobile ? this.dom.mobileSupportChatContainer : this.dom.supportChatContainer;
        const toggle = isMobile ? this.dom.mobileSupportChatToggle : this.dom.supportChatToggle;
        if (!container || !toggle)
            return;
        const isCollapsed = container.classList.toggle('collapsed');
        toggle.setAttribute('aria-expanded', String(!isCollapsed));
        toggle.textContent = isCollapsed ? '+' : '-';
        if (!isMobile) {
            toggle.title = isCollapsed ? 'Espandi la chat' : 'Comprimi la chat';
            this._applyRightPanelLayout();
            return;
        }
        toggle.title = isCollapsed ? 'Apri la chat' : 'Chiudi la chat';
        // Aperta: i messaggi sono letti, si parte dall'ultimo.
        if (!isCollapsed) {
            this._setMobileChatUnread(0);
            const body = this.dom.mobileSupportChatBody;
            if (body) body.scrollTop = body.scrollHeight;
        }
    }

    /** Il numero dei messaggi arrivati mentre la chat del telefono è chiusa. */
    _setMobileChatUnread(count) {
        this._mobileChatUnread = count;
        const badge = this.dom.mobileSupportChatBadge;
        if (!badge) return;
        badge.hidden = count <= 0;
        badge.textContent = count > 9 ? '9+' : String(count);
        badge.setAttribute('aria-label', count === 1 ? '1 messaggio nuovo' : `${count} messaggi nuovi`);
    }

    _toggleInfoPanel() {
        const container = this.dom.infoPanelContent;
        const toggle = this.dom.infoPanelToggle;
        if (!container || !toggle)
            return;
        const isCollapsed = container.classList.toggle('collapsed');
        toggle.setAttribute('aria-expanded', String(!isCollapsed));
        toggle.textContent = isCollapsed ? '+' : '-';
        toggle.title = isCollapsed ? 'Espandi le informazioni' : 'Comprimi le informazioni';
        this._applyRightPanelLayout();
    }

    _updateChat(messages = []) {
        const safeMessages = Array.isArray(messages) ? messages : [];
        const lastMessage = safeMessages.length ? safeMessages[safeMessages.length - 1] : null;
        const hasNewMessage = lastMessage && lastMessage.id !== this.lastChatMessageId;

        this._renderChatList(this.dom.supportChatMessages, this.dom.supportChatBody, safeMessages, hasNewMessage);
        this._renderChatList(this.dom.mobileSupportChatMessages, this.dom.mobileSupportChatBody, safeMessages, hasNewMessage);
        this._updateChatHeader();

        // Chat del telefono chiusa: si contano i messaggi nuovi degli altri.
        const mobileChat = this.dom.mobileSupportChatContainer;
        if (hasNewMessage && mobileChat?.classList.contains('collapsed')) {
            const previous = safeMessages.findIndex(m => m && m.id === this.lastChatMessageId);
            const fresh = safeMessages.slice(previous + 1).filter(m => m && !this._isOwnChatMessage(m));
            if (fresh.length) this._setMobileChatUnread((this._mobileChatUnread || 0) + fresh.length);
        }

        if (hasNewMessage)
            this.lastChatMessageId = lastMessage.id;
        else if (!safeMessages.length)
            this.lastChatMessageId = null;
    }

    _renderChatList(listElement, scrollContainer, messages, shouldAutoScroll) {
        if (!listElement)
            return;

        listElement.innerHTML = '';

        if (!messages.length) {
            const placeholder = document.createElement('li');
            placeholder.className = 'support-chat__placeholder';
            placeholder.textContent = 'Nessun messaggio. Scrivi la tua domanda!';
            listElement.appendChild(placeholder);
            if (scrollContainer)
                scrollContainer.scrollTop = 0;
            listElement.dataset.lastMessageId = '';
            return;
        }

        messages.forEach((message) => {
            if (!message || typeof message.text !== 'string')
                return;

            const item = document.createElement('li');
            const classes = ['support-chat__message'];
            if (this._isOwnChatMessage(message))
                classes.push('support-chat__message--self');
            if (message.playerColor === WHITE)
                classes.push('support-chat__message--white');
            if (message.playerColor === BLACK)
                classes.push('support-chat__message--black');
            item.className = classes.join(' ');

            if (this._shouldShowAuthor(message)) {
                const meta = document.createElement('div');
                meta.className = 'support-chat__meta';

                const authorSpan = document.createElement('span');
                authorSpan.className = 'support-chat__author';
                authorSpan.textContent = message.author || 'Giocatore';
                meta.appendChild(authorSpan);

                item.appendChild(meta);
            }

            const textBlock = document.createElement('div');
            textBlock.className = 'support-chat__text';
            textBlock.textContent = message.text;
            item.appendChild(textBlock);

            listElement.appendChild(item);
        });

        const newLastId = messages[messages.length - 1].id || '';
        listElement.dataset.lastMessageId = newLastId;

        if (shouldAutoScroll && scrollContainer)
            scrollContainer.scrollTop = scrollContainer.scrollHeight;
    }

    _isOwnChatMessage(message) {
        if (!message)
            return false;
        if (this.localPlayerColor === WHITE || this.localPlayerColor === BLACK)
            return message.playerColor === this.localPlayerColor;
        return false;
    }

    _formatChatTime(timestamp) {
        if (!timestamp)
            return '';
        const date = new Date(timestamp);
        if (Number.isNaN(date.getTime()))
            return '';
        return date.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    }


    _onGalleryClick (e, galleryElement) {
        if (this.game.phase !== SETUP) return;
        const option = e.target.closest('.piece-option');
        if (!option || option.disabled) return;
        if (!this._isTurnAllowed(option)) return;
        const type  = option.dataset.type;
        const swarmLockType = this.game.swarmPlacementCount > 0
            ? (this.game.swarmPieceType || this.game.selectedPieceType)
            : null;
        if (swarmLockType && type !== swarmLockType) {
            // prima si finisce lo sciame: si scuote il pezzo scelto e si
            // richiama l'attenzione su quello da piazzare
            this._shake(option);
            const swarmBtn = galleryElement?.querySelector(`.piece-option[data-type="${swarmLockType}"]`);
            if (swarmBtn) {
                swarmBtn.classList.remove('swarm-nudge');
                void swarmBtn.offsetWidth; // riparte l'animazione
                swarmBtn.classList.add('swarm-nudge');
            }
            return;
        }
        const data  = this.game.pieceTypes[type];
        const pts   = this.game.points[this.game.currentPlayer];
        // le copie dello sciame sono già pagate
        if (!data || (!swarmLockType && (data.cost > pts || option.classList.contains('not-available')))) { this._shake(option); return; }
        this.game.selectedPieceType = type;
        play('select');
        this._renderInfoPanel(data, null);
        this.syncDOMWithGameState(); 
    }
    // Sciame in corso: il suo pezzo resta scelto, con le copie che mancano;
    // gli altri aspettano (restano cliccabili solo per dire di no).
    _markSwarm(btn, type) {
        const g = this.game;
        const swarmType = g.phase === SETUP && g.swarmPlacementCount > 0 ? g.swarmPieceType : null;
        if (!swarmType || btn.classList.contains('piece-option--locked')) return;
        if (type === swarmType) {
            btn.disabled = false;
            btn.classList.remove('not-available');
            btn.classList.add('piece-selected', 'piece-option--swarm');
            btn.dataset.swarmLeft = g.swarmPlacementCount;
            btn.title += ` — ancora ${g.swarmPlacementCount} da piazzare`;
        } else if (!btn.disabled) {
            btn.classList.add('piece-option--waiting');
            btn.title += ' — prima finisci lo sciame';
        }
    }
    _onGalleryHover (e, galleryElement) {
        if (this.game.phase !== SETUP) return;
        const option = e.target.closest('.piece-option');
        if (!option) return;
        const data = this.game.pieceTypes[option.dataset.type];
        if (data) this._renderInfoPanel(data, null);
    }
    _onGalleryOut (e, galleryElement) { 
        if (this.game.phase !== SETUP) return;
        if (!e.relatedTarget || !galleryElement.contains(e.relatedTarget)) {
            if (!this.game.selectedPieceType) this._clearInfoPanel();
        }
    }
    _onBoardClick (e) {
        const square = e.target.closest('.square');
        if (!square) return;
        if (!this._isTurnAllowed(this.dom.chessboard)) return;
        const pos = { x : parseInt(square.dataset.x, 10), y : parseInt(square.dataset.y, 10) };
        this._playBoardClick(pos);
    }

    // Il click sulla scacchiera (desktop e telefono). Se la mossa porta un
    // pedone in fondo, prima si chiede in cosa promuove: la scelta aspetta la
    // mossa e il gioco la prende da showPromotionModal.
    _playBoardClick(pos) {
        if (this._promotionOpen) return;
        const types = this._promotionTypesFor(pos);
        if (types) {
            const piece = this.game.selectedPiece;
            this._askPromotion(piece, types, (type) => {
                // nel frattempo la partita può essere cambiata (online)
                if (this.game.selectedPiece?.id !== piece.id || !this._promotionTypesFor(pos)) return;
                this._promotionChoice = { id: piece.id, type };
                this._playBoardMove(pos);
                this._promotionChoice = null;
            });
            return;
        }
        this._playBoardMove(pos);
    }

    _playBoardMove(pos) {
        const before = this._clickState();
        this.game.handleBoardClick(pos);
        this._clickSound(before, pos);
        this.syncDOMWithGameState();
    }

    // Tipi fra cui scegliere se il click su pos muove un pedone sull'ultima riga.
    _promotionTypesFor(pos) {
        const g = this.game;
        const piece = g.selectedPiece;
        if (!piece || g.phase !== PLAY || g.aiThinking || piece.player !== g.currentPlayer) return null;
        if (!g.validMoves?.some(m => m.x === pos.x && m.y === pos.y)) return null;
        if (pos.y !== (piece.player === WHITE ? 0 : BOARD_HEIGHT - 1)) return null;
        const types = g.getPromotionTypes?.(piece) || [];
        return types.length > 1 ? types : null;
    }

    /**
     * Chiamata dal gioco quando un pezzo promuove (main.js, onPromotionChoice).
     * Il gioco non aspetta: la scelta di chi gioca è già stata fatta nel
     * dialogo prima della mossa. Il computer (AI, LLM) e le promozioni non
     * nate da un click prendono il primo tipo, cioè la Regina.
     */
    showPromotionModal(piece, types, callback) {
        const choice = this._promotionChoice;
        this._promotionChoice = null;
        if (choice && String(choice.id) === String(piece?.id) && types.includes(choice.type))
            callback(choice.type);
        else
            callback(types[0]);
    }

    // Il dialogo della promozione: i pezzi disegnati, uno per tipo.
    _askPromotion(piece, types, onChoose) {
        const modal = document.getElementById('promotion-modal');
        const list = document.getElementById('promotion-choices');
        if (!modal || !list) { onChoose(types[0]); return; }
        this._empty(list);
        const close = () => {
            modal.style.display = 'none';
            modal.setAttribute('aria-hidden', 'true');
            document.removeEventListener('keydown', onKey);
            modal.onclick = null;
            this._promotionOpen = false;
        };
        const onKey = (event) => { if (event.key === 'Escape') close(); };
        types.forEach(type => {
            const name = this._getPieceDisplayName(type);
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'promotion-choice';
            btn.dataset.type = type;
            btn.title = name;
            btn.appendChild(createToken(type, piece.player, { alt: name }));
            const label = document.createElement('span');
            label.className = 'promotion-choice__name';
            label.textContent = name;
            btn.appendChild(label);
            btn.addEventListener('click', () => { close(); play('select'); onChoose(type); });
            list.appendChild(btn);
        });
        const cancel = document.getElementById('promotion-cancel');
        if (cancel) cancel.onclick = close;
        modal.onclick = (event) => { if (event.target === modal) close(); };
        document.addEventListener('keydown', onKey);
        this._promotionOpen = true;
        modal.style.display = 'flex';
        modal.setAttribute('aria-hidden', 'false');
        list.querySelector('button')?.focus();
    }

    // Suoni del click: selezione, oppure errore se il click non ha fatto nulla.
    // Mosse, catture e piazzamenti li suona board-fx, che li vede accadere.
    _clickState() {
        const g = this.game;
        return {
            selected: g.selectedPiece ? String(g.selectedPiece.id) : null,
            selectedPos: g.selectedPiece?.position ? { ...g.selectedPiece.position } : null,
            placing: g.phase === SETUP && Boolean(g.selectedPieceType),
            pieces: g.pieces.map(p => `${p.id}:${p.type}:${p.position?.x},${p.position?.y}`).join('|'),
        };
    }
    _clickSound(before, pos) {
        const g = this.game;
        const after = this._clickState();
        if (after.pieces !== before.pieces) return;
        if (after.selected && after.selected !== before.selected) { play('select'); return; }
        const onSelected = before.selectedPos && before.selectedPos.x === pos.x && before.selectedPos.y === pos.y;
        if ((before.selected && !after.selected && !onSelected) || (before.placing && g.phase === SETUP))
            play('error');
    }
    _onBoardHover (e) {
        const pieceEl = e.target.closest('.piece');
        if (!pieceEl) return;
        const sq = pieceEl.closest('.square'); 
        if (!sq) return;
        const hoverPos = { x: +sq.dataset.x, y: +sq.dataset.y };
        const pieceOnHover = this.game.getPieceAt(hoverPos);
        this.hover = pieceOnHover; // Salva l'intero oggetto pezzo o null

        // Aggiorna il pannello info solo se non c'è già un pezzo selezionato (per dare priorità alla selezione)
        // e se il pezzo in hover è valido
        if (!this.game.selectedPiece && !this.game.selectedPieceType && this.hover && this.game.pieceTypes[this.hover.type]) {
            this._renderInfoPanel(this.game.pieceTypes[this.hover.type], this.hover);
        }
    }

    _onBoardOut (e) {
        const toElement = e.relatedTarget;
        // Controlla se il mouse è uscito dalla scacchiera o da un pezzo sulla scacchiera
        if (!this.dom.chessboard.contains(toElement)) {
            this.hover = null;
            // Pulisci il pannello info solo se non c'è un pezzo selezionato attivamente
            if (!this.game.selectedPiece && !this.game.selectedPieceType) {
                this._clearInfoPanel();
            }
        }
    }
    _onAbilityClick (e) {
        if (this.game.phase !== PLAY) return;
        if (!this._isTurnAllowed(e.target)) return;
        const btn = e.target.closest('button[data-ability]');
        if (!btn) return;
        this.game.activateAbility?.(btn.dataset.ability);
        this.syncDOMWithGameState();
    }

    _renderPhase (phase, selectedPieceContext) { // Modificato per accettare player e selectedPieceContext
        let phaseDisplayString = '';
        switch (phase) {
            case SETUP: phaseDisplayString = 'Posizionamento'; break;
            case PLAY: phaseDisplayString = 'Gioco'; break;
            case TERMICIDIALI_MOVE: phaseDisplayString = 'Mov. Termicidiali'; break;
            case CICACIARA_MOVE: phaseDisplayString = 'Cicaciara Extra'; break;
            case DRAW: phaseDisplayString = 'Patta'; break;
            case WHITE_WIN: phaseDisplayString = 'Vince il Bianco'; break;
            case BLACK_WIN: phaseDisplayString = 'Vince il Nero'; break;
            default:
                if (selectedPieceContext && selectedPieceContext.type && this.game.pieceTypes[selectedPieceContext.type]) {
                    let formattedPhaseAction = phase.toLowerCase().replace(/_/g, ' ');
                    const pieceNameInPhase = selectedPieceContext.type.toLowerCase();
                    if (formattedPhaseAction.startsWith(pieceNameInPhase)) {
                        formattedPhaseAction = formattedPhaseAction.substring(pieceNameInPhase.length).trim();
                    }
                    formattedPhaseAction = formattedPhaseAction.charAt(0).toUpperCase() + formattedPhaseAction.slice(1);
                    phaseDisplayString = `${this.game.pieceTypes[selectedPieceContext.type].name} ${formattedPhaseAction}`;
                } else {
                    phaseDisplayString = phase.replace(/_/g, ' ').toLowerCase();
                    phaseDisplayString = phaseDisplayString.charAt(0).toUpperCase() + phaseDisplayString.slice(1);
                }
        }
        return phaseDisplayString;
    }
    _renderTurn (player) {
        const playerString = player === WHITE ? 'Bianco' : 'Nero';
        // if(this.dom.turnText) this.dom.turnText.textContent = playerString; // Non più usato per desktop
        document.body.dataset.turn = player;
        return playerString;
    }
    _renderDesktopTurnPhaseInfo(phase, player, selectedPieceContext, checkedPlayer) {
        const playerString = this._renderTurn(player);
        const phaseString = this._renderPhase(phase, selectedPieceContext);

        const desktopTurnPhaseElement = this.dom.desktopTurnPhaseText;
        const gameOver = { [DRAW]: 'patta', [WHITE_WIN]: 'vince il Bianco', [BLACK_WIN]: 'vince il Nero' }[phase];
        if (desktopTurnPhaseElement && gameOver) {
            // A partita finita il giocatore di turno non conta (dopo una
            // vittoria è chi ha perso): niente prefisso, niente scacco.
            desktopTurnPhaseElement.textContent = `Partita finita: ${gameOver}`;
            desktopTurnPhaseElement.classList.remove('in-check');
        } else if (desktopTurnPhaseElement) {
            let extra = '';
            if (checkedPlayer) {
                const target = checkedPlayer === WHITE ? 'Bianco' : 'Nero';
                extra = ` — Scacco a ${target}`;
            }
            desktopTurnPhaseElement.textContent = `${playerString}: ${phaseString}${extra}`;
            desktopTurnPhaseElement.classList.toggle('in-check', checkedPlayer === player);
        }
    }
    /**
     * Le fazioni di entrambi, sotto la riga del turno: restano visibili per
     * tutta la partita (i punti, accanto ai quali compaiono nel piazzamento,
     * spariscono quando si comincia a giocare).
     */
    _renderFamiliesLine(g) {
        const anchor = document.getElementById('desktop-turn-phase-text')?.parentElement;
        if (!anchor || !g) return;
        let el = document.getElementById('families-line');
        if (!el) {
            el = document.createElement('div');
            el.id = 'families-line';
            el.className = 'families-line';
            anchor.after(el);
        }
        const part = (color, name) => g.families?.[color] ? `${name}: ${familiesLabel(g.families[color])}` : '';
        const text = g.phase === SETUP ? '' : [part(WHITE, 'Bianco'), part(BLACK, 'Nero')].filter(Boolean).join(' · ');
        el.textContent = text;
        el.style.display = text ? '' : 'none';
    }
    _renderScores (whitePts, blackPts) {
        if (this.dom.whitePoints) this.dom.whitePoints.textContent = whitePts;
        if (this.dom.blackPoints) this.dom.blackPoints.textContent = blackPts;
        // le fazioni scelte, accanto ai punti di ciascuno
        const g = this.game;
        [[WHITE, 'player-white-score'], [BLACK, 'player-black-score']].forEach(([color, id]) => {
            const box = document.getElementById(id);
            if (!box || !g) return;
            let tag = box.querySelector('.score-families');
            if (!tag) {
                tag = document.createElement('span');
                tag.className = 'score-families';
                box.appendChild(tag);
            }
            tag.textContent = g.families?.[color] ? familiesLabel(g.families[color]) : '';
        });
    }
_renderMobileTopBarInfo (phase, player, selectedPieceContext, whitePts, blackPts){
    const container = this.dom.mobileGameAndScoreInfo;
    if (!container) return;

    /* -------- testo fase -------- */
    let phaseText = '';
    switch (phase){
        case SETUP:               phaseText = 'Piazzamento';          break;
        case PLAY:                phaseText = 'Gioco';                break;
        case TERMICIDIALI_MOVE:   phaseText = 'Mov. Termicidiali';    break;
        case CICACIARA_MOVE:      phaseText = 'Cicaciara Extra';      break;
        case DRAW:                phaseText = 'Patta';                break;
        case WHITE_WIN:           phaseText = 'Vince il Bianco';      break;
        case BLACK_WIN:           phaseText = 'Vince il Nero';        break;
        default: {
            if (selectedPieceContext?.type && this.game.pieceTypes[selectedPieceContext.type]){
                let tmp = phase.toLowerCase().replace(/_/g,' ');
                const piece = selectedPieceContext.type.toLowerCase();
                if (tmp.startsWith(piece)) tmp = tmp.slice(piece.length).trim();
                phaseText = `${this.game.pieceTypes[selectedPieceContext.type].name} ${tmp.charAt(0).toUpperCase()+tmp.slice(1)}`;
            } else {
                const raw = phase.replace(/_/g,' ').toLowerCase();
                phaseText = raw.charAt(0).toUpperCase()+raw.slice(1);
            }
        }
    }

    /* -------- crea / aggiorna box fase -------- */
    let box = this.dom.phaseBox;
    if (!box){
        box = document.createElement('div');
        box.id = 'phase-box';
        box.className = 'phase-box';
        container.prepend(box);              // subito dopo i bottoni
        this.dom.phaseBox = box;
    }
    box.textContent = phaseText;
    box.classList.toggle('white', player === WHITE);
    box.classList.toggle('black', player === BLACK);

    /* -------- punteggi -------- */
    // elimina tutto tranne il box-fase
    while (container.childNodes.length > 1){
        container.removeChild(container.lastChild);
    }

    const addScore = (color, label, pts) => {
        const dot = document.createElement('span');
        dot.className = `score-token ${color}`;
        dot.setAttribute('aria-label', label);
        container.appendChild(dot);
        container.appendChild(document.createTextNode(String(pts)+'\u00A0'));
    };
    addScore(WHITE, 'Punti Bianco', whitePts);
    addScore(BLACK, 'Punti Nero', blackPts);
}
    _renderPieceGallery (targetGalleryElement, isMobile = false) { 
        if (!targetGalleryElement) return;
        const g = this.game, box = targetGalleryElement;
        const availMap = new Map(g.AvailablePieces(g.currentPlayer).map(o => [o.type, o.available]));
        const isOpponentTurn = this.localPlayerColor && g.currentPlayer !== this.localPlayerColor;
        const lockGalleryForOpponentTurn = (this.mode === 'LLM' || this.mode === 'AI') && !!isOpponentTurn;
        this._empty(box);
        
        box.style.display = 'grid';
        if (isMobile) {
            box.style.gridTemplateColumns = 'repeat(5, 1fr)'; // 5 per riga su mobile
            box.style.gap = '2px'; // Gap ridotto per mobile
        } else {
            box.style.gridTemplateColumns = 'repeat(3, minmax(0, 1fr))'; // Desktop fisso a 3 colonne
            box.style.gridAutoFlow = 'row';
            box.style.gridAutoRows = 'auto';
            box.style.justifyItems = 'stretch';
            box.style.gap = '8px';
        }

        Object.entries(g.pieceTypes)
            .sort(([, a], [, b]) => a.cost - b.cost)
            .forEach(([type, data]) => {
                if (!availMap.has(type)) return; // Nascondi pezzi non presenti (es. robot in modalità AI)
                const btn  = document.createElement('button');
                btn.className    = 'piece-option';
                btn.dataset.type = type;
                const available = availMap.get(type);      
                if (!available) btn.classList.add('not-available');
                if (type === g.selectedPieceType) btn.classList.add('piece-selected');
                if (lockGalleryForOpponentTurn) btn.classList.add('piece-option--locked');
                btn.disabled = !available || lockGalleryForOpponentTurn;
                
                let displayPlayerColorGallery = WHITE; // Default per la galleria
                if (this.mode === 'local') {
                    displayPlayerColorGallery = this.game.currentPlayer || WHITE;
                } else { // online
                    // In online, se localPlayerColor è definito, usa quello, altrimenti default a WHITE
                    // Questo mantiene i pezzi della galleria del colore del giocatore locale
                    displayPlayerColorGallery = this.localPlayerColor || WHITE;
                    if (lockGalleryForOpponentTurn)
                        displayPlayerColorGallery = this.localPlayerColor === WHITE ? BLACK : WHITE;
                }
                btn.appendChild(createToken(type, displayPlayerColorGallery, { alt: data.name }));
                const cost = document.createElement('span');
                cost.className = 'piece-option__cost';
                cost.textContent = data.cost;
                btn.appendChild(cost);
                btn.title = `${data.name} — costo ${data.cost}`;
                this._markSwarm(btn, type);
                // il click lo gestisce _onGalleryClick sulla galleria (turno, sciame, costo)
                box.appendChild(btn);
            });
    }                                                          
    _renderHistory (hist) {
        const box = this.dom.movesList;
        if(!box) return;
        this._empty(box);
        if (!Array.isArray(hist)) return;

        let displayIndex = 1;
        for (let i = 1; i < hist.length; i++) {
            const formatted = this._fmtMove(hist, i);
            if (!formatted) continue;
            const ln = document.createElement('div');
            ln.className='move-entry';
            ln.textContent = `${displayIndex}. ${formatted}`;
            box.appendChild(ln);
            displayIndex++;
        }
        if (displayIndex === 1) {
            const placeholder = document.createElement('div');
            placeholder.className = 'move-entry move-entry--placeholder';
            placeholder.textContent = 'Nessuna azione registrata';
            box.appendChild(placeholder);
        }
        box.scrollTop = box.scrollHeight;
    }

    // Pezzi catturati: sotto chi li ha presi, disegnati come sulla scacchiera.
    _renderCaptured(g) {
        const { whiteCaptured, blackCaptured } = this.dom;
        if (!whiteCaptured || !blackCaptured) return;
        const lost = this._capturedPieces(g);
        const key = lost.map(p => p.id).join(',');
        if (key === this._capturedKey) return;
        this._capturedKey = key;
        const fill = (box, player) => {
            this._empty(box);
            lost.filter(p => p.player === player)
                .sort((a, b) => (g.pieceTypes[b.type]?.cost || 0) - (g.pieceTypes[a.type]?.cost || 0))
                .forEach(p => {
                    const name = this._getPieceDisplayName(p.type);
                    const item = document.createElement('span');
                    item.className = 'captured-token';
                    item.title = name;
                    item.appendChild(createToken(p.type, p.player, { seed: p.id, alt: name }));
                    box.appendChild(item);
                });
        };
        fill(whiteCaptured, BLACK); // il Bianco ha catturato pezzi neri
        fill(blackCaptured, WHITE);
    }

    // Chi è uscito dalla scacchiera per cattura, dalla storia dei turni più il
    // turno in corso. Non contano le evoluzioni e le promozioni (il pezzo
    // cambia, a volte con un id nuovo), né gli Sgusci temporanei che scadono.
    // La storia già vista si conta una volta sola.
    _capturedPieces(g) {
        const history = Array.isArray(g.turnHistoryStates) ? g.turnHistoryStates : [];
        const memo = this._capturedMemo;
        let lost, from;
        if (memo && memo.history === history && memo.length <= history.length && history[memo.length - 1] === memo.last) {
            lost = memo.lost.slice();
            from = memo.length;
        } else {
            lost = [];
            from = 1;
        }
        for (let i = Math.max(1, from); i < history.length; i++)
            lost.push(...this._lostBetween(history[i - 1]?.pieces, history[i]?.pieces));
        this._capturedMemo = { history, length: history.length, last: history[history.length - 1], lost: lost.slice() };
        if (history.length)
            lost.push(...this._lostBetween(history[history.length - 1]?.pieces, g.pieces));
        return lost;
    }

    _lostBetween(before, after) {
        if (!Array.isArray(before) || !Array.isArray(after)) return [];
        const afterIds = new Set(after.map(p => String(p.id)));
        const beforeIds = new Set(before.map(p => String(p.id)));
        const born = after.filter(p => !beforeIds.has(String(p.id)));
        const lost = [];
        for (const p of before) {
            if (afterIds.has(String(p.id))) continue;
            if (p.type === 'SGUSCIO' && p.timer > 0) continue; // scudo temporaneo
            // evoluzione: al suo posto, o dove è arrivato, lo stesso giocatore ha un pezzo nuovo
            const same = (a, b) => a.position?.x === b.position?.x && a.position?.y === b.position?.y;
            const k = born.findIndex(x => x.player === p.player
                && (same(x, p) || (EVOLVES_TO[p.type] || []).includes(x.type)));
            if (k >= 0) { born.splice(k, 1); continue; }
            lost.push({ id: String(p.id), type: p.type, player: p.player });
        }
        return lost;
    }
_renderInfoPanel(data, pieceInstance = null) { // Aggiunto pieceInstance per coerenza, anche se non sempre usato qui
    const d = this.dom;

    if (!data) { // Controllo cruciale per prevenire l'errore
        this._clearInfoPanel(true);
        console.warn("[UI] _renderInfoPanel chiamato con data undefined.");
        return;
    }

    d.infoTitle.textContent = data.name; // Mostra solo il nome
    d.infoTitle.className = 'piece-title-styled'; // Assicura che la classe per lo stile sia applicata
    d.infoCost.textContent  = `Costo: ${data.cost}`; // Mostra "Costo: " seguito dal valore

    // Mostra "Sciame: X" per tutti i pezzi, usando swarmCount o maxCount se swarmCount non è definito o è 1
    const swarmValue = data.swarmCount || data.maxCount || 1;
    d.infoSwarm.textContent = `Sciame: ${swarmValue}`;

    this.lastInfoData = { data, pieceInstance };

    // Usa la funzione condivisa per renderizzare la mini scacchiera
    this._renderMiniChessboard(d.miniBoard, data);

    // Prima frase = movimento, le altre = abilità. Il punto finale si toglie
    // prima di dividere, così non diventa doppio.
    const sentences = (data.description || '').trim().replace(/\.$/, '').split(/\.\s+/);
    const [moveTxt, ...abilityTxt] = sentences;
    d.moveDesc.textContent    = moveTxt ? moveTxt + '.' : '';
    d.abilityList.textContent = abilityTxt.length > 0 ? abilityTxt.join('. ') + '.' : '';
}
    _clearInfoPanel (forceReset = false) {
        const d = this.dom;
        if(!d.infoTitle || !d.infoCost || !d.infoSwarm || !d.miniBoard || !d.moveDesc || !d.abilityList) return;
        if (!forceReset && this.lastInfoData?.data) {
            const { data, pieceInstance } = this.lastInfoData;
            this._renderInfoPanel(data, pieceInstance ?? null);
            return;
        }
        this.lastInfoData = null;
        d.infoTitle.textContent = 'Informazioni Pezzo';
        d.infoTitle.className = '';
        d.infoCost.textContent  = '';
        d.infoSwarm.textContent = ''; // Pulisci info sciame
        this._empty(d.miniBoard);
        d.moveDesc.textContent  = '';
        d.abilityList.textContent = '';
    }
    _showGameOver(g) {
        if (this.victoryModalVisible) {
            this._reportGameOutcome(g);
            return;
        }

        let title;
        if (g.phase === DRAW) title = 'Patta!';
        else if (g.phase === BLACK_WIN) title = 'Vince Nero';
        else if (g.phase === WHITE_WIN) title = 'Vince Bianco';
        else title = 'Partita terminata';

        const rematchUnavailable = this.mode === 'online';
        // Una partita online finita non si riprende: ricaricando la pagina si
        // torna alla home, non alla schermata di fine (main.js, rientro).
        if (this.mode === 'online') {
            storageRemove('sessionStorage', SESSION_KEYS.GAME_CODE);
            storageRemove('sessionStorage', SESSION_KEYS.PLAYER_COLOR);
        }
        const message =
            g.phase === DRAW
                ? 'La partita termina in parità.'
                : `Il ${g.phase === WHITE_WIN ? 'Bianco' : 'Nero'} conquista la vittoria.`;
        const helper = rematchUnavailable
            ? 'La rivincita non è disponibile nelle partite online. Torna al menu per avviare una nuova sfida.'
            : 'Scegli se iniziare subito una rivincita oppure tornare al menu principale.';

        const {
            victoryModal,
            victoryTitle,
            victoryMessage,
            victoryHelperText,
            victoryRematchBtn
        } = this.dom;

        this.victoryModalVisible = true;
        if (g.phase === DRAW) play('turn');
        else {
            const winner = g.phase === WHITE_WIN ? WHITE : BLACK;
            play(!this.localPlayerColor || this.localPlayerColor === winner ? 'victory' : 'defeat');
        }

        if (!victoryModal || !victoryTitle || !victoryMessage) {
            alert(title);
            this._reportGameOutcome(g);
            return;
        }

        victoryTitle.textContent = title;
        victoryMessage.textContent = message;
        if (victoryHelperText) victoryHelperText.textContent = helper;

        if (victoryRematchBtn) {
            if (rematchUnavailable) {
                victoryRematchBtn.disabled = true;
                victoryRematchBtn.textContent = 'Rivincita non disponibile online';
            } else {
                victoryRematchBtn.disabled = false;
                victoryRematchBtn.textContent = 'Rivincita';
            }
        }

        victoryModal.style.display = 'block';
        this._reportGameOutcome(g);
    }

    _scheduleRematch() {
        if (this.mode === 'online') {
            if (this.dom.victoryHelperText)
                this.dom.victoryHelperText.textContent = 'Per una nuova sfida online torna al menu principale.';
            return;
        }

        if (this.dom.victoryRematchBtn)
            this.dom.victoryRematchBtn.disabled = true;

        const mode = this.mode || 'local';
        const playerColor = this.localPlayerColor ?? '';
        const model = this.game?.model ?? '';
        // Il motore dell'arena contro cui si giocava: la rivincita è contro di lui
        const engineId = typeof this.game?.engine?.id === 'string' ? this.game.engine.id : '';

        // (la memoria del browser può mancare: safeStorage non lancia mai)
        const store = window.safeStorage;
        const setOrRemove = (key, value) => {
            if (value) store.set('sessionStorage', key, value);
            else store.remove('sessionStorage', key);
        };
        store.set('sessionStorage', 'artropodiScacchistici_rematch_mode', mode);
        setOrRemove('artropodiScacchistici_rematch_playerColor', playerColor);
        setOrRemove('artropodiScacchistici_rematch_model', model);
        setOrRemove(REMATCH_ENGINE_KEY, engineId);

        store.remove('sessionStorage', 'artropodiScacchistici_gameCode');
        store.remove('sessionStorage', 'artropodiScacchistici_playerColor');

        const clearPromise = window.LocalGamePersistence && typeof window.LocalGamePersistence.clearSavedLocalGameState === 'function'
            ? window.LocalGamePersistence.clearSavedLocalGameState()
            : (store.remove('localStorage', LOCAL_SAVE_KEY), Promise.resolve());
        if (clearPromise && typeof clearPromise.catch === 'function') {
            clearPromise.catch(error => console.error('[UI] Errore durante la rimozione del salvataggio per la rivincita:', error));
        }

        if (typeof this.stopFirebaseListener === 'function')
            this.stopFirebaseListener();

        location.reload();
    }

    _returnToMenu() {
        if (this._aiStatsPollId) clearInterval(this._aiStatsPollId);
        sessionStorage.removeItem('artropodiScacchistici_rematch_mode');
        sessionStorage.removeItem('artropodiScacchistici_rematch_playerColor');
        sessionStorage.removeItem('artropodiScacchistici_rematch_model');
        sessionStorage.removeItem('artropodiScacchistici_gameCode');
        sessionStorage.removeItem('artropodiScacchistici_playerColor');

        const clearPromise = window.LocalGamePersistence && typeof window.LocalGamePersistence.clearSavedLocalGameState === 'function'
            ? window.LocalGamePersistence.clearSavedLocalGameState()
            : (localStorage.removeItem(LOCAL_SAVE_KEY), Promise.resolve());
        if (clearPromise && typeof clearPromise.catch === 'function') {
            clearPromise.catch(error => console.error('[UI] Errore durante la rimozione del salvataggio tornando al menu:', error));
        }

        if (typeof this.stopFirebaseListener === 'function')
            this.stopFirebaseListener();

        location.reload();
    }

    _reportGameOutcome(g) {
        if (this.gameResultNotified) return;

        if (this.mode !== 'online') {
            this.gameResultNotified = true;
            return;
        }

        if (!this.game || !this.game.gameCode) {
            this.gameResultNotified = true;
            return;
        }

        // L'ELO delle partite classificate lo calcola il server (Cloud
        // Function applyRankedElo) quando la partita risulta finita; il nuovo
        // valore arriva dall'ascolto della partita.
        this.gameResultNotified = true;
    }

    _show (el){ if(el) el.style.display=''; }
    _hide (el){ if(el) el.style.display='none';}
    _empty(el){ if(el) el.innerHTML=''; }
    _refreshChatRequestsVisibility() {
        const container = this.dom.supportChatRequests;
        if (!container)
            return;
        if (this.mode !== 'online') {
            container.style.display = 'none';
            return;
        }
        const hasVisibleChild = Array.from(container.children || []).some(child => child && child.style.display !== 'none');
        container.style.display = hasVisibleChild ? '' : 'none';
    }
    _posToNotation(position) {
        if (!position || typeof position.x !== 'number' || typeof position.y !== 'number')
            return '';
        const fileCharCode = 65 + position.x;
        if (fileCharCode < 65 || fileCharCode > 90)
            return '';
        const file = String.fromCharCode(fileCharCode).toLowerCase();
        const rank = BOARD_HEIGHT - position.y;
        return Number.isInteger(rank) ? `${file}${rank}` : '';
    }

    _getPieceDisplayName(type) {
        if (!type)
            return '';
        const fromGame = this.game?.pieceTypes?.[type]?.name;
        if (fromGame)
            return fromGame;
        if (typeof P_INFO !== 'undefined' && P_INFO?.[type]?.name)
            return P_INFO[type].name;
        return type;
    }

    _fmtMove(history, index) {
        if (!Array.isArray(history) || index <= 0 || index >= history.length)
            return '';

        const previous = history[index - 1];
        const current = history[index];
        if (!previous || !current || !Array.isArray(previous.pieces) || !Array.isArray(current.pieces))
            return '';

        const prevById = new Map();
        previous.pieces.forEach(piece => {
            if (piece?.id != null)
                prevById.set(piece.id, piece);
        });

        const currById = new Map();
        current.pieces.forEach(piece => {
            if (piece?.id != null)
                currById.set(piece.id, piece);
        });

        const moved = current.pieces.filter(piece => {
            const prevPiece = prevById.get(piece.id);
            if (!prevPiece)
                return false;
            return prevPiece.position?.x !== piece.position?.x || prevPiece.position?.y !== piece.position?.y;
        });
        // Gli Sgusci temporanei (gli scudi) compaiono e scadono a ogni turno:
        // non sono piazzamenti né catture, salvo quello preso da chi ci arriva sopra.
        const isShield = piece => piece.type === 'SGUSCIO' && piece.timer > 0;
        const landedOn = piece => moved.some(m => m.position?.x === piece.position?.x && m.position?.y === piece.position?.y);
        const created = current.pieces.filter(piece => piece && !prevById.has(piece.id) && !isShield(piece));
        const removed = previous.pieces.filter(piece => piece && !currById.has(piece.id) && (!isShield(piece) || landedOn(piece)));
        // Promozioni ed evoluzioni che creano un pezzo nuovo (con un altro id):
        // è la mossa del pezzo di prima, non una cattura più un piazzamento.
        const promotions = [];
        [...removed].forEach(piece => {
            const next = created.find(c => c.player === piece.player && (EVOLVES_TO[piece.type] || []).includes(c.type));
            if (!next)
                return;
            promotions.push({ from: piece, to: next });
            removed.splice(removed.indexOf(piece), 1);
            created.splice(created.indexOf(next), 1);
        });
        const transformed = current.pieces.filter(piece => {
            const prevPiece = prevById.get(piece.id);
            return prevPiece && prevPiece.type !== piece.type;
        });

        if (moved.length === 0 && created.length > 0 && removed.length === 0) {
            const groupedPlacements = new Map();
            created.forEach(piece => {
                const square = this._posToNotation(piece.position);
                if (!square)
                    return;
                if (!groupedPlacements.has(piece.type))
                    groupedPlacements.set(piece.type, []);
                groupedPlacements.get(piece.type).push(square);
            });

            const placementParts = [];
            for (const [type, squares] of groupedPlacements.entries()) {
                if (!squares.length)
                    continue;
                const pieceName = this._getPieceDisplayName(type);
                const orderedSquares = [...squares].sort((a, b) => a.localeCompare(b, 'it', { numeric: true, sensitivity: 'base' }));
                placementParts.push(`${pieceName} ${orderedSquares.join('-')}`);
            }
            return placementParts.join(', ');
        }

        if (moved.length > 0 || promotions.length > 0) {
            const moveSegments = [];
            moved.forEach(piece => {
                const prevPiece = prevById.get(piece.id);
                if (!prevPiece)
                    return;
                const from = this._posToNotation(prevPiece.position);
                const to = this._posToNotation(piece.position);
                if (!from || !to || from === to)
                    return;
                moveSegments.push(`${from} ${to}`);
            });
            promotions.forEach(({ from, to }) => {
                const a = this._posToNotation(from.position);
                const b = this._posToNotation(to.position);
                const name = this._getPieceDisplayName(to.type);
                moveSegments.push(a && b && a !== b ? `${a} ${b} -> ${name}` : `${b || a} -> ${name}`);
            });

            let result = moveSegments.join(', ');

            const promotionSegments = transformed
                .filter(piece => {
                    const prevPiece = prevById.get(piece.id);
                    return prevPiece
                        && prevPiece.position?.x === piece.position?.x
                        && prevPiece.position?.y === piece.position?.y;
                })
                .map(piece => `-> ${this._getPieceDisplayName(piece.type)}`);

            if (promotionSegments.length) {
                result = result
                    ? `${result} ${promotionSegments.join(', ')}`
                    : promotionSegments.join(', ');
            }

            if (removed.length && result) {
                const captured = removed
                    .map(piece => {
                        const square = this._posToNotation(piece.position);
                        const name = this._getPieceDisplayName(piece.type);
                        return square ? `${name} ${square}` : name;
                    })
                    .filter(Boolean);
                if (captured.length)
                    result += ` (x ${captured.join(', ')})`;
            }

            return result;
        }

        if (created.length > 0) {
            const groupedPlacements = new Map();
            created.forEach(piece => {
                const square = this._posToNotation(piece.position);
                if (!square)
                    return;
                if (!groupedPlacements.has(piece.type))
                    groupedPlacements.set(piece.type, []);
                groupedPlacements.get(piece.type).push(square);
            });

            const placementParts = [];
            for (const [type, squares] of groupedPlacements.entries()) {
                if (!squares.length)
                    continue;
                const pieceName = this._getPieceDisplayName(type);
                const orderedSquares = [...squares].sort((a, b) => a.localeCompare(b, 'it', { numeric: true, sensitivity: 'base' }));
                placementParts.push(`${pieceName} ${orderedSquares.join('-')}`);
            }
            if (placementParts.length)
                return placementParts.join(', ');
        }

        if (transformed.length > 0) {
            const transformationParts = transformed.map(piece => {
                const square = this._posToNotation(piece.position);
                const name = this._getPieceDisplayName(piece.type);
                return square ? `${square} -> ${name}` : `-> ${name}`;
            });
            if (transformationParts.length)
                return transformationParts.join(', ');
        }

        if (removed.length > 0) {
            const removedParts = removed
                .map(piece => {
                    const square = this._posToNotation(piece.position);
                    const name = this._getPieceDisplayName(piece.type);
                    return square ? `${name} ${square}` : name;
                })
                .filter(Boolean);
            if (removedParts.length)
                return `Rimozione ${removedParts.join(', ')}`;
        }

        return '';
    }
    _isTurnAllowed (elToShake=null){
        const restrictedModes = ['online', 'LLM', 'AI'];
        if (!restrictedModes.includes(this.mode)) return true;
        if (this.localPlayerColor && this.game.currentPlayer !== this.localPlayerColor) {
            this._shake(elToShake ?? this.dom.chessboard);
            return false;
        }
        return true;
    }
    _shake (el){
        if(!el) return;
        play('error');
        el.classList.add('not-your-turn-shake');
        setTimeout(()=>el.classList.remove('not-your-turn-shake'),500);
    }

    _startFirebaseListener() {
        if (typeof window.listenToFirestoreGame !== 'function') {
            console.error("[UI] Funzione listenToFirestoreGame non trovata.");
            return;
        }
        this.firebaseListenerUnsubscribe = window.listenToFirestoreGame(this.code, this._handleFirebaseUpdate.bind(this));
        // Chat fra i giocatori (sottocollezione della partita).
        if (typeof window.listenToOnlineChat === 'function') {
            this._chatUnsubscribe = window.listenToOnlineChat(this.code, (messages) => {
                this.game.chatMessages = messages;
                this._updateChat(messages);
            });
        }
        // Presenza: la propria, e quella dell'avversario per la vittoria per abbandono.
        if (typeof window.startOnlinePresence === 'function') {
            this._presenceStop = window.startOnlinePresence(this.code, (seenMs) => {
                this._opponentSeenMs = seenMs;
                this._updateGameEndControls();
            });
        }
        this._endControlsTimer = setInterval(() => this._updateGameEndControls(), 5000);
        console.log(`[UI] Listener Firebase avviato per la partita: ${this.code}`);
    }
    _onMobileBoardClick(e) {
    const square = e.target.closest('.square');
    if (!square) return;
    if (!this._isTurnAllowed(this.dom.mobileChessboard)) return;
    const pos = { x: parseInt(square.dataset.x, 10), y: parseInt(square.dataset.y, 10) };
    this._playBoardClick(pos);
}

    // --- Gestione Prompt Online ---
        showUndoPrompt(requesterName) {
        const isMobile = window.innerWidth <= 768;
        
        if (isMobile) {
            if (this.dom.mobileUndoPrompt && this.dom.mobileUndoRequester) {
                this.dom.mobileUndoRequester.textContent = requesterName;
                this._show(this.dom.mobileUndoPrompt);
                this._adjustMobileContentMargin(true);
            }
            this._hide(this.dom.mobileRequestSentIndicator);
            this._hide(this.dom.mobileDrawPrompt);
        } else {
            if (this.dom.undoPrompt && this.dom.undoRequester) {
                this.dom.undoRequester.textContent = requesterName;
                this._show(this.dom.undoPrompt);
            }
            this._hide(this.dom.requestSentIndicator);
            this._hide(this.dom.drawPrompt);
            this._hide(this.dom.undoTurnPrompt);
        }
        this._refreshChatRequestsVisibility();
    }


    hideUndoPrompt() { 
        const isMobile = window.innerWidth <= 768;
        
        if (isMobile) {
            this._hide(this.dom.mobileUndoPrompt);
            this._adjustMobileContentMargin(false);
        } else {
            this._hide(this.dom.undoPrompt);
        }
        this._refreshChatRequestsVisibility();
    }
    showDrawPrompt(requesterName) {
        const isMobile = window.innerWidth <= 768;
        
        if (isMobile) {
            if (this.dom.mobileDrawPrompt && this.dom.mobileDrawRequester) {
                this.dom.mobileDrawRequester.textContent = requesterName;
                this._show(this.dom.mobileDrawPrompt);
                this._adjustMobileContentMargin(true);
            }
            this._hide(this.dom.mobileRequestSentIndicator);
            this._hide(this.dom.mobileUndoPrompt);
        } else {
            if (this.dom.drawPrompt && this.dom.drawRequester) {
                this.dom.drawRequester.textContent = requesterName;
                this._show(this.dom.drawPrompt);
            }
            this._hide(this.dom.requestSentIndicator);
            this._hide(this.dom.undoPrompt);
            this._hide(this.dom.undoTurnPrompt);
        }
        this._refreshChatRequestsVisibility();
    }

    hideDrawPrompt() { 
        const isMobile = window.innerWidth <= 768;
        
        if (isMobile) {
            this._hide(this.dom.mobileDrawPrompt);
            this._adjustMobileContentMargin(false);
        } else {
            this._hide(this.dom.drawPrompt);
        }
        this._refreshChatRequestsVisibility();
    }

    showUndoTurnPrompt(requesterName) {
        if (this.dom.undoTurnPrompt && this.dom.undoTurnRequester) {
            this.dom.undoTurnRequester.textContent = requesterName;
            this._show(this.dom.undoTurnPrompt);
        }
        this._hide(this.dom.undoTurnRequestSentIndicator);
        this._hide(this.dom.undoPrompt);
        this._hide(this.dom.drawPrompt);
        this._refreshChatRequestsVisibility();
    }
    hideUndoTurnPrompt() {
        this._hide(this.dom.undoTurnPrompt);
        this._refreshChatRequestsVisibility();
    }
    
    showRequestSentIndicator() {
        const isMobile = window.innerWidth <= 768;
        
        if (isMobile) {
            this._show(this.dom.mobileRequestSentIndicator);
            this._adjustMobileContentMargin(true);
            this._hide(this.dom.mobileUndoPrompt);
            this._hide(this.dom.mobileDrawPrompt);
        } else {
            this._show(this.dom.requestSentIndicator);
            this._hide(this.dom.undoPrompt);
            this._hide(this.dom.drawPrompt);
            this._hide(this.dom.undoTurnPrompt);
        }
        this._refreshChatRequestsVisibility();
    }

    hideRequestSentIndicator() { 
        const isMobile = window.innerWidth <= 768;
        
        if (isMobile) {
            this._hide(this.dom.mobileRequestSentIndicator);
            this._adjustMobileContentMargin(false);
        } else {
            this._hide(this.dom.requestSentIndicator);
        }
        this._refreshChatRequestsVisibility();
    }

    showUndoTurnRequestSentIndicator() {
        this._show(this.dom.undoTurnRequestSentIndicator);
        this._hide(this.dom.undoPrompt);
        this._hide(this.dom.drawPrompt);
        this._hide(this.dom.undoTurnPrompt);
        this._refreshChatRequestsVisibility();
    }
    hideUndoTurnRequestSentIndicator() {
        this._hide(this.dom.undoTurnRequestSentIndicator);
        this._refreshChatRequestsVisibility();
    }

    _handleFirebaseUpdate(gameData, metadata = null) {
        // Eco di una nostra scrittura: lo stato locale è già quello (o più
        // nuovo, se nel frattempo abbiamo fatto un'altra mossa).
        if (metadata?.hasPendingWrites) return;
        if (!gameData || !gameData.gameState) {
            console.warn(`[UI] Ricevuti dati nulli o gameState mancante da Firebase per ${this.code}.`);
            if (this.firebaseListenerUnsubscribe) {
                this.firebaseListenerUnsubscribe(); 
                this.firebaseListenerUnsubscribe = null;
            }
            return;
        }

        const opponentUid = this.localPlayerColor === BLACK ? gameData.player1Id : gameData.player2Id;
        this._presenceStop?.watchOpponent?.(opponentUid);

        // Lo stato arriva già ripulito da firebase.js; il gioco lo carica solo
        // se è diverso dal nostro (la selezione locale non viene toccata),
        // e applica proposta in corso e risultato.
        if (this.game.applyOnlineSnapshot(gameData)) {
            console.log(`[UI] Ricevuto aggiornamento da Firebase per ${this.code}. Applicazione stato.`);
            this.syncDOMWithGameState();
        }
    }

    stopFirebaseListener() {
        this._chatUnsubscribe?.();
        this._chatUnsubscribe = null;
        this._presenceStop?.();
        this._presenceStop = null;
        clearInterval(this._endControlsTimer);
        if (this.firebaseListenerUnsubscribe) {
            console.log(`[UI] Stoppando il listener Firebase per la partita: ${this.code}`);
            this.firebaseListenerUnsubscribe();
            this.firebaseListenerUnsubscribe = null;
        }
    }
    _adjustMobileContentMargin(hasPrompts) {
        if (this.dom.mobileContent) {
            if (hasPrompts) {
                this.dom.mobileContent.classList.add('with-prompts');
            } else {
                this.dom.mobileContent.classList.remove('with-prompts');
            }
        }
    }
}

window.UIManager = UIManager;

export { UIManager };











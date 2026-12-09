// boot.js per primo: protegge la pagina se Firebase non parte e nasconde la
// home se c'è una partita da riprendere (vedi il file).
import { releaseBodyGuard, SESSION_KEYS } from './boot.js';
import { LOCAL_SAVE_KEY, P_INFO, WHITE, BLACK, WHITE_WIN, BLACK_WIN, DRAW } from './constants.js';
import { Game } from './game.js';
import { UIManager } from './ui.js';
import { initializeMainMenu } from './menu-main.js';
import { initializeLLMMenu } from './menu-llm.js';
import { initializeArenaMenus } from './menu-arena.js';
import './firebase.js';
import './auth-ui.js';
import { storageGet, storageRemove } from './persistence.js';
import { loadEngineById, REMATCH_ENGINE_KEY } from './engine-registry.js';
import './tutorial.js';
import './settings.js';
import './paper-bg.js';
import './sheet-pages.js';

// firebase.js è stato eseguito: la pagina non ha più bisogno di protezione.
releaseBodyGuard();

// Global references
window.gameInstance = null;
window.uiInstance = null;

function clearSavedLocalGameStateSafe() {
    if (window.LocalGamePersistence && typeof window.LocalGamePersistence.clearSavedLocalGameState === 'function') {
        return window.LocalGamePersistence.clearSavedLocalGameState();
    }
    storageRemove('localStorage', LOCAL_SAVE_KEY);
    return Promise.resolve();
}
window.clearSavedLocalGameStateSafe = clearSavedLocalGameStateSafe;

function clearSessionGameKeys() {
    for (const key of Object.values(SESSION_KEYS)) storageRemove('sessionStorage', key);
}

const isMobileViewport = () => window.innerWidth <= 768;

// Il foglio della partita (quello giusto per lo schermo) al posto della home.
function showGameLayout() {
    const mainMenu = document.getElementById('main-menu');
    const gameContainer = document.querySelector('.container');
    const mobileLayout = document.querySelector('.mobile-layout');
    if (mainMenu) mainMenu.style.display = 'none';
    const mobile = isMobileViewport();
    if (mobileLayout) mobileLayout.style.display = mobile ? 'flex' : 'none';
    if (gameContainer) gameContainer.style.display = mobile ? 'none' : 'block';
}

// Una partita non è partita: si torna alla home, pulita.
function showHomeAfterFailedStart() {
    document.body.classList.remove('mobile-active');
    const gameContainer = document.querySelector('.container');
    const mobileLayout = document.querySelector('.mobile-layout');
    if (gameContainer) gameContainer.style.display = 'none';
    if (mobileLayout) mobileLayout.style.display = 'none';
    const mainMenu = document.getElementById('main-menu');
    if (mainMenu) mainMenu.style.display = 'flex';
    window.gameInstance = null;
    window.uiInstance = null;
}

let homeConfirmModal = null;
let homeConfirmConfirmBtn = null;
let homeConfirmCancelBtn = null;
let returningToMenu = false;

function isGameOver() {
    const phase = window.gameInstance?.phase;
    return phase === WHITE_WIN || phase === BLACK_WIN || phase === DRAW;
}

function performReturnToMenu() {
    if (returningToMenu) return;
    returningToMenu = true;
    // la pagina si ricarica: prima si toglie la voce messa nella cronologia
    // per la partita, così dalla home il tasto Indietro esce dal sito
    leaveHistoryGuard(() => {
        if (window.uiInstance && typeof window.uiInstance._returnToMenu === 'function') {
            try {
                window.uiInstance._returnToMenu();
                return;
            } catch (error) {
                // (senza memoria del browser _returnToMenu non riesce a pulire)
                console.warn('[Main] Ritorno al menu della partita non riuscito, lo faccio da qui:', error);
            }
        }

        clearSessionGameKeys();

        const clearPromise = clearSavedLocalGameStateSafe();
        if (clearPromise && typeof clearPromise.catch === 'function') {
            clearPromise.catch(error => console.error('[Main] Errore durante la rimozione del salvataggio locale:', error));
        }

        location.reload();
    });
}
window.performReturnToMenu = performReturnToMenu;

function isHomeConfirmOpen() {
    return !!homeConfirmModal && homeConfirmModal.style.display !== 'none';
}

function hideHomeConfirmDialog() {
    if (!homeConfirmModal)
        return;
    homeConfirmModal.style.display = 'none';
    homeConfirmModal.setAttribute('aria-hidden', 'true');
}

function showHomeConfirmDialog() {
    // a partita finita non c'è niente da perdere (il "Torna al menu" della vittoria)
    if (!homeConfirmModal || isGameOver()) {
        performReturnToMenu();
        return;
    }
    homeConfirmModal.style.display = 'flex';
    homeConfirmModal.setAttribute('aria-hidden', 'false');
    homeConfirmCancelBtn?.focus();
}

function initializeHomeConfirmDialog() {
    if (homeConfirmModal)
        return; // una volta sola: i pulsanti non devono avere due ascoltatori
    homeConfirmModal = document.getElementById('home-confirm-modal');
    if (!homeConfirmModal)
        return;

    homeConfirmConfirmBtn = document.getElementById('home-confirm-confirm');
    homeConfirmCancelBtn = document.getElementById('home-confirm-cancel');

    homeConfirmConfirmBtn?.addEventListener('click', () => {
        hideHomeConfirmDialog();
        performReturnToMenu();
    });

    homeConfirmCancelBtn?.addEventListener('click', hideHomeConfirmDialog);

    homeConfirmModal.addEventListener('click', (event) => {
        if (event.target === homeConfirmModal)
            hideHomeConfirmDialog();
    });

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && isHomeConfirmOpen())
            hideHomeConfirmDialog();
    });

    window.showHomeConfirmDialog = showHomeConfirmDialog;
    hideHomeConfirmDialog();
}

// ── Il tasto Indietro del browser (e il gesto indietro su Android) ──────
//
// La home, i sottomenu e la partita sono tutti nella stessa pagina: senza
// voci nella cronologia, Indietro da un sottomenu uscirebbe dal sito. Quando
// si lascia la home si aggiunge una voce sola (la "guardia"):
//   - Indietro da un sottomenu torna alla home (come il suo "Indietro");
//   - Indietro durante la partita chiede se tornare al menu (la guardia
//     torna al suo posto al primo tocco, così un secondo Indietro esce);
//   - tornando alla home con i pulsanti della pagina la guardia si toglie.

const SUBMENU_BACK = [
    ['settings-page', 'settings-back-btn'],
    ['friend-menu', 'friend-back-btn'],
    ['ranked-menu', 'ranked-cancel-btn'],
    ['llm-menu', 'llm-back-btn'],
    ['arena-menu', 'arena-back-btn'],
    ['results-menu', 'results-back-btn'],
];
const GUARD_STATE = { scacchissimi: 'guard' };
const nav = { guard: false, ignorePops: 0, waiting: false, leaving: false, onLeft: null };

const onScreen = el => !!el && el.getClientRects().length > 0;

function currentPage() {
    if (onScreen(document.querySelector('.container')) || onScreen(document.querySelector('.mobile-layout')))
        return 'game';
    if (SUBMENU_BACK.some(([id]) => onScreen(document.getElementById(id))))
        return 'sub';
    if (onScreen(document.getElementById('main-menu')))
        return 'home';
    return 'none';
}

function pushHistoryGuard() {
    // Chrome salta le voci aggiunte senza che l'utente abbia toccato la
    // pagina: la guardia si mette al primo tocco.
    if (navigator.userActivation && !navigator.userActivation.isActive) {
        if (nav.waiting) return;
        nav.waiting = true;
        const onInput = () => {
            nav.waiting = false;
            document.removeEventListener('pointerdown', onInput, true);
            document.removeEventListener('keydown', onInput, true);
            syncHistory();
        };
        document.addEventListener('pointerdown', onInput, true);
        document.addEventListener('keydown', onInput, true);
        return;
    }
    history.pushState(GUARD_STATE, '');
    nav.guard = true;
}

function dropHistoryGuard() {
    nav.guard = false;
    nav.ignorePops += 1;
    history.back();
}

function syncHistory() {
    if (nav.leaving) return;
    const page = currentPage();
    if ((page === 'sub' || page === 'game') && !nav.guard) pushHistoryGuard();
    else if (page === 'home' && nav.guard) dropHistoryGuard();
}

// Toglie la guardia (se c'è) e poi fa `then`: si usa prima di ricaricare.
function leaveHistoryGuard(then) {
    let done = false;
    const finish = () => {
        if (done) return;
        done = true;
        then();
    };
    nav.leaving = true;
    if (!nav.guard) {
        finish();
        return;
    }
    nav.onLeft = finish;
    dropHistoryGuard();
    setTimeout(finish, 600); // se il browser non risponde, si va lo stesso
}

function initializeHistoryNavigation() {
    // Ricaricando sopra la guardia (rivincita, ripresa) la voce resta: non è
    // più una guardia di questa pagina.
    if (history.state && history.state.scacchissimi)
        history.replaceState(null, '');

    window.addEventListener('popstate', (event) => {
        nav.guard = !!(event.state && event.state.scacchissimi);
        if (nav.ignorePops > 0) {
            nav.ignorePops -= 1;
            if (nav.onLeft) {
                const f = nav.onLeft;
                nav.onLeft = null;
                f();
            }
            return;
        }
        if (nav.leaving) return;
        const page = currentPage();
        if (nav.guard) {
            // avanti fino alla guardia, ma si è sulla home: non serve
            if (page === 'home') dropHistoryGuard();
            return;
        }
        if (page === 'sub') {
            const entry = SUBMENU_BACK.find(([id]) => onScreen(document.getElementById(id)));
            const backBtn = entry && document.getElementById(entry[1]);
            if (backBtn && !backBtn.disabled) backBtn.click();
            // se il pulsante non c'è o è bloccato si resta dove si è
            syncHistory();
        } else if (page === 'game') {
            if (!isHomeConfirmOpen()) showHomeConfirmDialog();
            syncHistory();
        }
    });

    const watched = [
        document.getElementById('main-menu'),
        document.querySelector('#main-menu .menu-buttons'),
        document.querySelector('.container'),
        document.querySelector('.mobile-layout'),
        ...SUBMENU_BACK.map(([id]) => document.getElementById(id)),
    ].filter(Boolean);
    const observer = new MutationObserver(syncHistory);
    watched.forEach(el => observer.observe(el, { attributes: true, attributeFilter: ['style', 'class'] }));
    // del body conta solo il passaggio al layout del telefono (non il tema:
    // guardare la pagina a ogni cambio di classe costerebbe un ricalcolo)
    let mobile = document.body.classList.contains('mobile-active');
    new MutationObserver(() => {
        const now = document.body.classList.contains('mobile-active');
        if (now === mobile) return;
        mobile = now;
        syncHistory();
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
}

// quando succede un certo evento ('DOMContentLoaded') su questo documento HTML, esegui questa funzione:
document.addEventListener('DOMContentLoaded', async () => {
    //crea il menu
    const mainMenu = document.getElementById('main-menu');
    const gameContainer = document.querySelector('.container');
    const mobileLayout = document.querySelector('.mobile-layout');

    initializeHistoryNavigation();
    initializeHomeConfirmDialog();
    // la × e il clic fuori chiudono le finestre anche sulla home (il tutorial)
    setupModalListeners();

    // Il menu si vede subito, ma i pulsanti si collegano solo dopo l'accesso
    // anonimo (alla prima visita ci vogliono alcuni secondi): un click fatto
    // prima non va perso, parte appena il menu è pronto. Tornare al menu
    // ricarica la pagina, quindi questo vale solo all'avvio. (Le impostazioni
    // e l'accesso con Google funzionano già: i loro click passano.)
    let menuReady = false;
    let earlyClick = null;
    mainMenu?.addEventListener('click', (event) => {
        if (menuReady) return;
        const button = event.target.closest('.menu-card button, .menu-footer button');
        if (!button) return;
        event.stopImmediatePropagation();
        earlyClick = button;
    }, true);

    if (typeof window.signInAnonymouslyIfNeeded === 'function') {
        try {
            await window.signInAnonymouslyIfNeeded();
        } catch (error) {
            console.warn('[Main] Impossibile completare l\'autenticazione iniziale prima dell\'avvio:', error);
        }
    }

    const rematchMode = storageGet('sessionStorage', SESSION_KEYS.REMATCH_MODE);
    if (rematchMode) {
        const rematchPlayerColor = storageGet('sessionStorage', SESSION_KEYS.REMATCH_COLOR);
        const rematchModel = storageGet('sessionStorage', SESSION_KEYS.REMATCH_MODEL);
        const rematchEngineId = storageGet('sessionStorage', REMATCH_ENGINE_KEY);

        storageRemove('sessionStorage', SESSION_KEYS.REMATCH_MODE);
        storageRemove('sessionStorage', SESSION_KEYS.REMATCH_COLOR);
        storageRemove('sessionStorage', SESSION_KEYS.REMATCH_MODEL);
        storageRemove('sessionStorage', REMATCH_ENGINE_KEY);
        storageRemove('sessionStorage', SESSION_KEYS.GAME_CODE);
        storageRemove('sessionStorage', SESSION_KEYS.PLAYER_COLOR);
        try {
            await clearSavedLocalGameStateSafe();
        } catch (error) {
            console.error('[Main] Errore durante la pulizia del salvataggio per la rivincita automatica:', error);
        }

        showGameLayout();

        try {
            // la rivincita contro un motore dell'arena è di nuovo contro di lui
            const rematchEngine = rematchEngineId ? await loadEngineById(rematchEngineId) : null;
            await startGame(rematchMode, null, rematchPlayerColor || null, null, rematchModel || null, rematchEngine);
            if (lastStartError) throw lastStartError;
            return;
        } catch (error) {
            console.error("[Rematch] Error during rematch startup:", error);
            handleError(error, 'Avvio rivincita');
            showHomeAfterFailedStart();
        }
    }

    //   Check for Online Rejoin
    const rejoinGameCode = storageGet('sessionStorage', SESSION_KEYS.GAME_CODE);
    const rejoinPlayerColor = storageGet('sessionStorage', SESSION_KEYS.PLAYER_COLOR);

    if (rejoinGameCode && rejoinPlayerColor) {
        showGameLayout(); // Hide menu immediately

        try {
            if (typeof window.signInAnonymouslyIfNeeded !== 'function')
                throw new Error("Il gioco online non è disponibile.");
            await window.signInAnonymouslyIfNeeded();

            if (typeof window.getFirestoreGameState !== 'function')
                throw new Error("getFirestoreGameState function not found.");
            const gameData = await window.getFirestoreGameState(rejoinGameCode);

            // Una partita già finita non si riapre: si torna alla home.
            const finished = gameData && (gameData.status === 'finished' || gameData.result
                || [WHITE_WIN, BLACK_WIN, DRAW].includes(gameData.gameState?.phase));
            if (finished) {
                console.log(`[Rejoin] Game ${rejoinGameCode} is already over: back to the menu.`);
            } else if (gameData && gameData.gameState) {
                await startGame('online', rejoinGameCode, rejoinPlayerColor, gameData.gameState);
                if (lastStartError) throw lastStartError;
                return;
            } else {
                console.warn(`[Rejoin] Game ${rejoinGameCode} not found or state missing in Firestore. Clearing session data.`);
            }
        } catch (error) {
            console.error("[Rejoin] Error during rejoin process:", error);
            handleError(error, "Rejoin partita online");
        }
        storageRemove('sessionStorage', SESSION_KEYS.GAME_CODE);
        storageRemove('sessionStorage', SESSION_KEYS.PLAYER_COLOR);
        // If rejoin fails, reset UI and continue to menu initialization
        showHomeAfterFailedStart();
    }

    //   Check for Local Game Save
    let persistedLocalGame = null;
    if (window.LocalGamePersistence && typeof window.LocalGamePersistence.loadSavedLocalGameState === 'function') {
        try {
            persistedLocalGame = await window.LocalGamePersistence.loadSavedLocalGameState();
        } catch (error) {
            console.error("Error reading the saved local game:", error);
        }
    } else {
        const legacySave = storageGet('localStorage', LOCAL_SAVE_KEY);
        if (legacySave) {
            try {
                persistedLocalGame = { state: JSON.parse(legacySave), source: 'local' };
            } catch (error) {
                console.error("Error parsing legacy saved local game state:", error);
                storageRemove('localStorage', LOCAL_SAVE_KEY);
            }
        }
    }

    if (persistedLocalGame && persistedLocalGame.state && typeof persistedLocalGame.state === 'object') {
        showGameLayout();

        try {
            // Si riprende contro lo stesso avversario (AI, modello, motore
            // dell'arena), non come partita a due in locale.
            const saved = persistedLocalGame.state;
            const opponent = await savedGameOpponent(saved);
            await startGame(opponent.mode, null, opponent.localPlayerColor, saved, opponent.model, opponent.engine);
            // startGame gestisce da sé i suoi errori: qui si guarda com'è andata
            if (lastStartError) throw lastStartError;
            // il salvataggio si scrive prima che l'avversario muova: se toccava a lui, riparte
            window.gameInstance?.resumeOpponentTurn();
            return;
        } catch (error) {
            // Un salvataggio che non si carica non deve bloccare per sempre:
            // si butta e si torna alla home.
            console.error("Error loading persisted local game state:", error);
            handleError(new Error('il salvataggio era rovinato ed è stato cancellato.'), 'Ripresa della partita');
            try {
                await clearSavedLocalGameStateSafe();
            } catch (cleanupError) {
                console.error("[Main] Errore durante la rimozione del salvataggio dopo un caricamento fallito:", cleanupError);
            }
            showHomeAfterFailedStart();
        }
    }
    // (se boot.js aveva nascosto la home per una ripresa, initializeMainMenu la rimette)

    //   No Rejoin/Save Found: Initialize Menu & Auth
    if (mobileLayout) mobileLayout.style.display = 'none';
    if (gameContainer) gameContainer.style.display = 'none';
    initializeMainMenu(); // Initialize menu first
    initializeLLMMenu(); // Initialize LLM menu
    initializeArenaMenus(); // Sfida le AI + Benchmark
    // I blocchi dei pulsanti online (classificata solo con il profilo) si
    // mettono subito, prima di lasciar passare i click...
    const authReady = initializeAuthAndOnlineButtons(); // Then handle auth and enable buttons
    menuReady = true;
    await authReady;
    // ...e il click fatto durante l'attesa parte solo ora, se il suo pulsante
    // è ancora permesso e la home è ancora quella di prima.
    const button = earlyClick;
    earlyClick = null;
    if (button && !button.disabled && onScreen(button) && currentPage() === 'home') button.click();
    initializeBackToMenuButton(); // Initialize the back to menu button listener
});

//Handles anonymous authentication and enables online buttons.
// Per la partita tra amici basta l'accesso anonimo (il codice fa da invito);
// la classificata vuole il profilo, perché l'ELO si salva lì.
// I blocchi iniziali si mettono subito (in modo sincrono), prima del primo await.
function initializeAuthAndOnlineButtons() {
    const friendGameBtn = document.getElementById('friend-game-btn');
    const confirmJoinBtn = document.getElementById('confirm-join-btn');
    const rankedGameBtn = document.getElementById('ranked-game-btn');

    const setLockedState = (button, locked, reason) => {
        if (!button) return;
        button.disabled = locked;
        if (locked) {
            button.dataset.authLocked = 'true';
            button.title = reason;
        } else {
            delete button.dataset.authLocked;
            button.removeAttribute('title');
        }
    };

    const NO_CONNECTION = "Connessione al server in corso...";
    const NO_PROFILE = "Accedi con il tuo profilo per le partite classificate";
    const OFFLINE = "Il gioco online non è disponibile in questo momento";

    // Firebase non è partito: si gioca in locale e contro il computer.
    if (window.firebaseUnavailable || typeof window.signInAnonymouslyIfNeeded !== 'function') {
        setLockedState(friendGameBtn, true, OFFLINE);
        setLockedState(confirmJoinBtn, true, OFFLINE);
        setLockedState(rankedGameBtn, true, OFFLINE);
        const status = document.getElementById('auth-status-message');
        if (status) status.textContent = 'Il gioco online ora non è disponibile: puoi giocare in locale o contro il computer.';
        const loginBtn = document.getElementById('google-sign-in-btn');
        if (loginBtn) loginBtn.style.display = 'none';
        return Promise.resolve();
    }

    setLockedState(friendGameBtn, true, NO_CONNECTION);
    setLockedState(confirmJoinBtn, true, NO_CONNECTION);
    setLockedState(rankedGameBtn, true, NO_PROFILE);

    const updateFromProfile = (detail = {}) => {
        const signedIn = Boolean(detail.uid);
        const hasProfile = Boolean(detail.profile && detail.profile.username) && !detail.isAnonymous;
        setLockedState(friendGameBtn, !signedIn, NO_CONNECTION);
        setLockedState(confirmJoinBtn, !signedIn, NO_CONNECTION);
        setLockedState(rankedGameBtn, !hasProfile, NO_PROFILE);
    };

    document.addEventListener('userProfileChange', (event) => {
        updateFromProfile(event.detail || {});
    });

    return (async () => {
        try {
            await window.signInAnonymouslyIfNeeded();
        } catch (error) {
            console.error("Failed to complete initial authentication:", error);
            if (typeof handleError === 'function') {
                handleError(error, "Autenticazione iniziale");
            }
            return;
        }

        updateFromProfile({
            uid: window.currentUserUid || null,
            profile: window.currentUserProfile || null,
            isAnonymous: window.firebaseAuth?.currentUser?.isAnonymous ?? true
        });
    })();
}

/**
 * Con chi si stava giocando la partita salvata. Contro l'AI, un modello o un
 * motore dell'arena l'umano ha il Bianco e il computer il Nero; altrimenti è
 * una partita a due in locale. Se il motore non si carica più (tolto dalla
 * build) lo si dice e il Nero lo gioca l'AI del gioco.
 */
async function savedGameOpponent(state) {
    const mode = state.mode === 'AI' || state.mode === 'LLM' ? state.mode : 'local';
    if (mode === 'local')
        return { mode, localPlayerColor: null, model: null, engine: null };
    let engine = null;
    if (mode === 'AI' && state.engineId) {
        try {
            engine = await loadEngineById(state.engineId);
        } catch (error) {
            console.error('[Main] Motore della partita salvata non disponibile:', error);
            handleError(new Error(`il motore ${state.engineId} non è più disponibile: il Nero lo gioca l'AI del gioco.`), 'Ripresa della partita');
        }
    }
    return { mode, localPlayerColor: WHITE, model: mode === 'LLM' ? (state.model || null) : null, engine };
}

// L'errore dell'ultimo startGame (null se è andato bene): startGame lo
// gestisce da sé, ma chi riprende una partita deve sapere se è fallita.
let lastStartError = null;

async function startGame(mode, gameCode = null, localPlayerColor = null, initialStateOverride = null, model= null, engine = null) {
    lastStartError = null;
    try {
        /* 1. Istanza logica (con callbacks per disaccoppiare dalla UI) */
        window.gameInstance = new Game(P_INFO, mode, gameCode, model, {
            localPlayerColor,
            engine, // motore avversario; se null si usa l'AI interna (ai.js)
            onStateChange: () => {
                if (window.uiInstance && typeof window.uiInstance.syncDOMWithGameState === 'function')
                    window.uiInstance.syncDOMWithGameState();
            },
            // La scelta di chi gioca arriva dal dialogo aperto prima della
            // mossa (ui.js); il computer promuove da sé, senza dialogo.
            onPromotionChoice: (piece, types, callback) => {
                if (window.uiInstance?.showPromotionModal)
                    window.uiInstance.showPromotionModal(piece, types, callback);
                else
                    callback(types[0]);
            },
        });

        /* 2. Carica stato se serve */
        let stateToLoad = initialStateOverride;
        if (!stateToLoad && mode === 'online' && gameCode) {
            const data = await window.getFirestoreGameState(gameCode);
            if (data?.gameState) stateToLoad = data.gameState;
            else throw new Error(`Impossibile recuperare lo stato per ${gameCode}`);
        }
        if (stateToLoad) window.gameInstance.loadGameState(stateToLoad);

        /* 3. Determina layout (mobile vs desktop) */
        const isMobile = isMobileViewport();

        /* 4. Istanza UI */
        window.uiInstance = new UIManager(window.gameInstance, {
            mode,
            gameCode,
            localPlayerColor
        });
        // Online lo stato appena caricato è già quello sul server: riscriverlo
        // potrebbe cancellare una mossa che l'avversario ha fatto nel frattempo.
        if (mode === 'online') window.uiInstance.syncDOMWithGameState();
        else window.gameInstance.aggiorna();

        /* 5. UI extra */
        loadRules();
        setupModalListeners();

        /* 6. Mostra area di gioco appropriata */
        document.getElementById('main-menu').style.display = 'none';

        if (isMobile) {
            // Mostra layout mobile, nascondi desktop
            document.querySelector('.mobile-layout').style.display = 'flex';
            document.querySelector('.container').style.display = 'none';
        } else {
            // Mostra layout desktop, nascondi mobile
            document.querySelector('.container').style.display = 'block';
            document.querySelector('.mobile-layout').style.display = 'none';
        }

        // Assicura che il listener per il pulsante "Torna al Menu" sia inizializzato
        initializeHomeConfirmDialog();
        initializeBackToMenuButton();

    } catch (err) {
        lastStartError = err || new Error('Avvio partita non riuscito');
        console.error(`Fatal error starting game (${mode}):`, err);
        handleError(err, `Avvio partita ${mode}`);
    }
    return !lastStartError;
}
window.startGame = startGame;
window.showHomeAfterFailedStart = showHomeAfterFailedStart;

//Load the game rules into the rules modal
function loadRules() {
    const rulesContent = document.getElementById('rules-content');
    const hiddenRules = document.getElementById('hidden-rules');
    if (!rulesContent) return;

    if (hiddenRules) {
        // Format the text with proper HTML
        const formattedText = hiddenRules.innerHTML
            .replace(/\n\n/g, '<br><br>')  // Double line breaks
            .replace(/\n/g, '<br>')        // Single line breaks
            .replace(/^(.*?):$/gm, '<strong>$1:</strong>') // Section titles
            .replace(/^([A-Z][a-z]+ [A-Z][a-z]+) \((\d+) punt[io]\)/gm, '<h3>$1 ($2 punti)</h3>') // Piece titles
            .replace(/^([A-Z][a-z]+) \((\d+) punt[io]\)/gm, '<h3>$1 ($2 punti)</h3>'); // Piece titles

        rulesContent.innerHTML = formattedText;
    } else {
        console.error('Error loading rules: Hidden rules element not found.');
        rulesContent.innerHTML = 'Errore nel caricamento delle regole. Riprova più tardi.';
    }
}

//Set up event listeners for the modals (una volta sola)
let modalListenersReady = false;
function setupModalListeners() {
    if (modalListenersReady) return;
    modalListenersReady = true;
    // Close modals when clicking on the close button (delegated listener)
    document.body.addEventListener('click', (event) => {
        if (event.target.classList.contains('close-modal')) {
            const modal = event.target.closest('.modal');
            if (modal) {
                modal.style.display = 'none';
            }
        }
    });

    // Close modals when clicking outside the content
    window.addEventListener('click', (event) => {
        document.querySelectorAll('.modal').forEach(modal => {
            if (event.target === modal) {
                modal.style.display = 'none';
            }
        });
    });
}

//Handle errors and provide user feedback
function handleError(error, context) {
    console.error(`Error in ${context}:`, error);

// Create an error message element if it doesn't exist
    let errorMessage = document.getElementById('error-message');
    if (!errorMessage) {
        errorMessage = document.createElement('div');
        errorMessage.id = 'error-message';
        errorMessage.style.position = 'fixed';
        errorMessage.style.bottom = '20px';
        errorMessage.style.right = '20px';
        errorMessage.style.backgroundColor = '#bf4b28';
        errorMessage.style.color = 'white';
        errorMessage.style.padding = '10px 20px';
        errorMessage.style.borderRadius = '5px';
        errorMessage.style.boxShadow = '0 2px 10px rgba(0, 0, 0, 0.2)';
        errorMessage.style.zIndex = '1000';
        document.body.appendChild(errorMessage);
    }

    // Set the error message, checking if error exists
    const errorMsgText = error ? error.message : 'Errore sconosciuto (oggetto errore nullo)';
    errorMessage.textContent = `Errore: ${context} - ${errorMsgText}`;
    errorMessage.style.display = '';

    // Hide the message after 5 seconds
    clearTimeout(handleError.timer);
    handleError.timer = setTimeout(() => {
        errorMessage.style.display = 'none';
    }, 5000);
}
window.handleError = handleError;

// Global error handling
window.addEventListener('error', (event) => {
    handleError(event.error, 'Errore non gestito');
});

// Unhandled promise rejection handling
window.addEventListener('unhandledrejection', (event) => {
    handleError(event.reason, 'Promise non gestita');
});

//Initializes the listener for the "Back to Menu" button.
function initializeBackToMenuButton() {
    const backBtn = document.getElementById('back-to-menu-btn');
    if (backBtn)
        backBtn.onclick = showHomeConfirmDialog;
}

// Funzione per gestire il ridimensionamento della finestra
function handleResize() {
    const isMobile = isMobileViewport();
    const gameContainer = document.querySelector('.container');
    const mobileLayout = document.querySelector('.mobile-layout');
    const mainMenu = document.getElementById('main-menu');
    if (!gameContainer || !mobileLayout || !mainMenu) return;

    // Se il gioco è in corso (il menu principale è nascosto)
    // (non durante le Impostazioni aperte dalla partita: al ritorno ci pensa settings.js)
    if (mainMenu.style.display === 'none' && window.gameInstance && !onScreen(document.getElementById('settings-page'))) {
        if (isMobile) {
            // Passa alla visualizzazione mobile se non è già attiva
            if (mobileLayout.style.display !== 'flex') {
                mobileLayout.style.display = 'flex';
                gameContainer.style.display = 'none';
                if (window.uiInstance && typeof window.uiInstance.syncDOMWithGameState === 'function')
                    window.uiInstance.syncDOMWithGameState();
            }
        } else {
            // Passa alla visualizzazione desktop se non è già attiva
            if (gameContainer.style.display !== 'block') {
                gameContainer.style.display = 'block';
                mobileLayout.style.display = 'none';
                if (window.uiInstance && typeof window.uiInstance.syncDOMWithGameState === 'function')
                    window.uiInstance.syncDOMWithGameState();
            }
        }
    }
    // Se siamo nel menu principale, non fare nulla, il layout è gestito all'avvio del gioco.
}

// Aggiungi un listener per l'evento di ridimensionamento
window.addEventListener('resize', handleResize);

// Esegui la funzione una volta al caricamento per impostare il layout corretto
document.addEventListener('DOMContentLoaded', handleResize);

export { startGame, handleError, performReturnToMenu };

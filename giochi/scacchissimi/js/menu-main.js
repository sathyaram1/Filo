import { P_INFO, INITIAL_POINTS, WHITE, BLACK, LOCAL_SAVE_KEY } from './constants.js';
import { Game } from './game.js';

// Archiviazione del browser che può essere bloccata: si passa da
// window.safeStorage (persistence.js) quando c'è, altrimenti try/catch.
const storage = {
    get(area, key) {
        if (window.safeStorage) return window.safeStorage.get(area, key);
        try { return window[area].getItem(key); } catch { return null; }
    },
    set(area, key, value) {
        if (window.safeStorage) return window.safeStorage.set(area, key, value);
        try { window[area].setItem(key, value); } catch { /* archiviazione bloccata */ }
    },
    remove(area, key) {
        if (window.safeStorage) return window.safeStorage.remove(area, key);
        try { window[area].removeItem(key); } catch { /* archiviazione bloccata */ }
    },
};

function initializeMainMenu() {
    const mainMenu = document.getElementById('main-menu');
    const gameContainer = document.querySelector('.container'); // Game area
    const localGameBtn = document.getElementById('local-game-btn');
    const friendGameBtn = document.getElementById('friend-game-btn');
    const friendMenu = document.getElementById('friend-menu');
    const menuButtons = mainMenu ? mainMenu.querySelector('.menu-buttons') : null;
    const gameCodeDisplay = document.getElementById('game-code-display');
    const gameCodeElement = document.getElementById('game-code');
    const friendCodeHint = gameCodeDisplay ? gameCodeDisplay.querySelector('.friend-menu__hint') : null;
    const joinGameInputArea = document.getElementById('join-game-input-area');
    const joinGameCodeInput = document.getElementById('join-game-code-input');
    const confirmJoinBtn = document.getElementById('confirm-join-btn');
    const joinErrorMessage = document.getElementById('join-error-message');
    const friendBackBtn = document.getElementById('friend-back-btn');
    const llmChallengeBtn = document.getElementById('llm-challenge-btn');
    const rankedGameBtn = document.getElementById('ranked-game-btn');
    const rankedMenu = document.getElementById('ranked-menu');
    const rankedStatusText = document.getElementById('ranked-status-text');
    const rankedHint = document.getElementById('ranked-opponent-hint');
    const rankedCancelBtn = document.getElementById('ranked-cancel-btn');
    const authPanel = document.getElementById('auth-panel');

    // Nelle sale d'attesa (amici, classificata) l'accesso non si cambia:
    // entrare o uscire cambia utente, e il posto nella partita andrebbe perso.
    const setAuthPanelLocked = (locked) => {
        if (!authPanel) return;
        authPanel.style.visibility = locked ? 'hidden' : '';
        authPanel.inert = locked;
    };

    if (!mainMenu || !gameContainer) {
        console.error("Main menu or game container not found!");
        return;
    }

    mainMenu.style.display = 'flex';
    gameContainer.style.display = 'none';
    if (menuButtons) menuButtons.style.display = 'flex';
    if (friendMenu) friendMenu.style.display = 'none';
    if (rankedMenu) rankedMenu.style.display = 'none';
    if (joinGameInputArea) joinGameInputArea.style.display = 'flex';
    if (joinErrorMessage) joinErrorMessage.style.display = 'none';
    if (gameCodeElement) gameCodeElement.textContent = '';
    if (friendCodeHint) friendCodeHint.textContent = 'Condividi questo codice con il tuo amico.';
    if (rankedHint) rankedHint.style.display = 'none';

    const friendState = {
        unsubscribe: null,
        gameCode: null,
        cancelled: false,
        gameStarted: false,
        initialState: null
    };

    const rankedState = {
        unsubscribe: null,
        gameCode: null,
        playerColor: null,
        initialState: null,
        searching: false,
        heartbeat: null,
        // Mentre si riprova a cercare (e ci si sposta nella partita di un
        // altro) la propria partita in attesa sparisce: non è un annullamento.
        rematching: false
    };

    // Chiudendo la pagina durante la ricerca si esce dalla coda (tentativo:
    // se non va a buon fine, la voce scade comunque senza più battito).
    window.addEventListener('pagehide', () => {
        if (rankedState.searching && rankedState.gameCode && typeof window.cancelRankedMatchQueue === 'function') {
            window.cancelRankedMatchQueue(rankedState.gameCode);
        }
    });

    const ensureRankedButtonState = () => {
        if (rankedGameBtn) {
            rankedGameBtn.disabled = rankedGameBtn.dataset?.authLocked === 'true';
        }
    };
    ensureRankedButtonState();

    const stopRankedListener = () => {
        if (rankedState.unsubscribe) {
            rankedState.unsubscribe();
            rankedState.unsubscribe = null;
        }
        if (rankedState.heartbeat) {
            clearInterval(rankedState.heartbeat);
            rankedState.heartbeat = null;
        }
    };

    const finishRankedSearch = (resetUI = true) => {
        stopRankedListener();
        rankedState.searching = false;
        rankedState.rematching = false;
        rankedState.gameCode = null;
        rankedState.playerColor = null;
        rankedState.initialState = null;
        if (resetUI) {
            if (rankedMenu) rankedMenu.style.display = 'none';
            if (menuButtons) menuButtons.style.display = 'flex';
            setAuthPanelLocked(false);
        }
        ensureRankedButtonState();
    };

    const cancelRankedSearch = async () => {
        if (rankedState.searching && typeof window.cancelRankedMatchQueue === 'function' && rankedState.gameCode) {
            try {
                await window.cancelRankedMatchQueue(rankedState.gameCode);
            } catch (error) {
                console.warn('[Ranked Lobby] Errore durante la cancellazione della coda classificata:', error);
            }
        }
        finishRankedSearch();
    };

    const setRankedStatus = (text, hint = '', showHint = false) => {
        if (rankedStatusText) {
            rankedStatusText.textContent = text;
        }
        if (rankedHint) {
            rankedHint.textContent = hint || '';
            rankedHint.style.display = showHint && hint ? 'block' : 'none';
        }
    };

    const startRankedMatch = async (gameCode, localColor, initialState) => {
        if (!mainMenu) return;

        if (rankedMenu) rankedMenu.style.display = 'none';
        mainMenu.style.display = 'none';
        const isMobile = window.innerWidth <= 768;
        const container = document.querySelector('.container');
        const mobileLayout = document.querySelector('.mobile-layout');

        if (isMobile) {
            if (mobileLayout) mobileLayout.style.display = 'flex';
            if (container) container.style.display = 'none';
        } else {
            if (container) container.style.display = 'block';
            if (mobileLayout) mobileLayout.style.display = 'none';
        }

        const backToMenuBtn = document.getElementById('back-to-menu-btn');
        if (backToMenuBtn) backToMenuBtn.style.display = 'inline-block';

        storage.set('sessionStorage', 'artropodiScacchistici_gameCode', gameCode);
        storage.set('sessionStorage', 'artropodiScacchistici_playerColor', localColor);
        storage.set('sessionStorage', 'artropodiScacchistici_ranked', 'true');

        try {
            await window.startGame('online', gameCode, localColor, initialState || null);
        } catch (error) {
            console.error('[Ranked Lobby] Errore durante l\'avvio della partita classificata:', error);
            if (typeof window.handleError === 'function') {
                window.handleError(error, 'Avvio partita classificata');
            }
            await cancelRankedSearch();
        }
    };

    const watchRankedGame = (gameCode, localColor) => {
        if (typeof window.listenToFirestoreGame !== 'function') {
            console.warn('[Ranked Lobby] Funzione listenToFirestoreGame non disponibile.');
            setRankedStatus('Impossibile monitorare la partita online.', 'Riprova tra pochi istanti.', true);
            cancelRankedSearch();
            return;
        }
        stopRankedListener();
        // Battito, e a ogni battito una nuova ricerca: se un altro giocatore è
        // entrato in coda insieme a noi, il più nuovo dei due raggiunge l'altro.
        const beat = async () => {
            if (!rankedState.searching || rankedState.gameCode !== gameCode || rankedState.rematching) return;
            if (typeof window.touchRankedQueue === 'function') await window.touchRankedQueue();
            if (typeof window.retryRankedMatch !== 'function' || !rankedState.searching || rankedState.gameCode !== gameCode) return;
            rankedState.rematching = true;
            let outcome = null;
            try {
                outcome = await window.retryRankedMatch(gameCode);
            } catch (error) {
                console.warn('[Ranked Lobby] Nuova ricerca non riuscita:', error);
            }
            if (outcome?.status === 'matched' && rankedState.gameCode === gameCode) {
                finishRankedSearch(false);
                await startRankedMatch(outcome.gameCode, BLACK, outcome.initialState || null);
                return;
            }
            rankedState.rematching = false;
        };
        rankedState.heartbeat = setInterval(beat, window.RANKED_HEARTBEAT_MS || 10000);
        rankedState.unsubscribe = window.listenToFirestoreGame(gameCode, async (gameData) => {
            if (!gameData) {
                if (rankedState.rematching) return;
                await cancelRankedSearch();
                return;
            }
            if (gameData.status === 'active' && gameData.player1Id && gameData.player2Id) {
                const stateSnapshot = localColor === WHITE
                    ? (rankedState.initialState || gameData.gameState)
                    : gameData.gameState;
                finishRankedSearch(false);
                await startRankedMatch(gameCode, localColor, stateSnapshot);
            }
        });
    };

    if (rankedGameBtn) {
        rankedGameBtn.addEventListener('click', async () => {
            if (rankedGameBtn.disabled) {
                return;
            }

            rankedGameBtn.disabled = true;
            if (menuButtons) menuButtons.style.display = 'none';
            if (rankedMenu) rankedMenu.style.display = 'flex';
            setAuthPanelLocked(true);
            setRankedStatus('Ricerca di un avversario...', 'Attendi che un altro giocatore si unisca alla partita.', true);

            if (typeof window.queueForRankedMatch !== 'function') {
                const error = new Error('Matchmaking classificato non disponibile.');
                console.error('[Ranked Lobby] queueForRankedMatch non disponibile.');
                if (typeof window.handleError === 'function') {
                    window.handleError(error, 'Matchmaking classificato non disponibile');
                }
                finishRankedSearch();
                return;
            }

            try {
                const tempGame = new Game(P_INFO, 'online');
                tempGame.matchType = 'ranked';
                tempGame.ranked = true;
                const initialState = tempGame.getGameState();

                rankedState.initialState = initialState;
                rankedState.searching = true;

                const queueResult = await window.queueForRankedMatch(initialState);
                if (!queueResult || !queueResult.gameCode) {
                    throw new Error('Risposta non valida dal matchmaking classificato.');
                }

                const localColor = queueResult.playerColor === 'white' ? WHITE : BLACK;
                rankedState.playerColor = localColor;
                rankedState.gameCode = queueResult.gameCode;
                if (queueResult.initialState) {
                    rankedState.initialState = queueResult.initialState;
                }

                if (queueResult.status === 'matched') {
                    const matchSnapshot = rankedState.initialState || null;
                    finishRankedSearch(false);
                    await startRankedMatch(queueResult.gameCode, localColor, matchSnapshot);
                } else if (queueResult.status === 'waiting') {
                    setRankedStatus('In attesa di un avversario...', 'Puoi annullare la ricerca in qualsiasi momento.', true);
                    watchRankedGame(queueResult.gameCode, localColor);
                } else {
                    throw new Error('Esito inatteso dal matchmaking classificato.');
                }
            } catch (error) {
                console.error('[Ranked Lobby] Errore durante la ricerca di una partita classificata:', error);
                if (typeof window.handleError === 'function') {
                    window.handleError(error, 'Ricerca partita classificata');
                }
                await cancelRankedSearch();
                if (rankedStatusText) rankedStatusText.textContent = 'Impossibile avviare la partita classificata.';
                if (rankedHint) {
                    rankedHint.textContent = error?.message || '';
                    rankedHint.style.display = rankedHint.textContent ? 'block' : 'none';
                }
            }
        });
    }

    const resetJoinControls = () => {
        if (joinGameCodeInput) {
            joinGameCodeInput.value = '';
            joinGameCodeInput.disabled = false;
        }
        if (confirmJoinBtn && confirmJoinBtn.dataset.authLocked !== 'true') {
            confirmJoinBtn.disabled = false;
        }
        if (joinErrorMessage) {
            joinErrorMessage.style.display = 'none';
            joinErrorMessage.textContent = '';
        }
    };

    const stopListening = () => {
        if (friendState.unsubscribe) {
            friendState.unsubscribe();
            friendState.unsubscribe = null;
        }
    };

    const cancelHostedGameDoc = async () => {
        stopListening();
        if (friendState.gameCode && typeof window.cancelFirestoreGame === 'function' && window.currentUserUid) {
            try {
                await window.cancelFirestoreGame(friendState.gameCode, window.currentUserUid);
            } catch (error) {
                console.warn(`[Friend Lobby] Impossibile annullare la partita ${friendState.gameCode}:`, error);
            }
        }
        friendState.gameCode = null;
        friendState.initialState = null;
        friendState.cancelled = true;
        friendState.gameStarted = false;
    };

    const showFriendMenu = () => {
        if (!friendMenu) {
            return;
        }
        if (menuButtons) {
            menuButtons.style.display = 'none';
        }
        friendMenu.style.display = 'flex';
        setAuthPanelLocked(true);
        if (gameCodeElement) {
            gameCodeElement.textContent = '------';
        }
        if (friendCodeHint) {
            friendCodeHint.textContent = 'Generazione codice in corso...';
        }
        resetJoinControls();
    };

    const resetFriendMenu = async () => {
        await cancelHostedGameDoc();
        if (friendMenu) {
            friendMenu.style.display = 'none';
        }
        if (menuButtons) {
            menuButtons.style.display = 'flex';
        }
        setAuthPanelLocked(false);
        if (gameCodeElement) {
            gameCodeElement.textContent = '';
        }
        if (friendCodeHint) {
            friendCodeHint.textContent = 'Condividi questo codice con il tuo amico.';
        }
        resetJoinControls();
    };

    const startHostedGameListener = (gameCode) => {
        friendState.unsubscribe = window.listenToFirestoreGame(gameCode, async (gameData) => {
            if (friendState.cancelled || friendState.gameStarted) {
                return;
            }

            if (gameData && gameData.status === 'active' && gameData.player2Id) {
                friendState.gameStarted = true;
                stopListening();

                document.getElementById('back-to-menu-btn').style.display = 'inline-block';

                storage.set('sessionStorage', 'artropodiScacchistici_gameCode', gameCode);
                storage.set('sessionStorage', 'artropodiScacchistici_playerColor', WHITE);

                await window.startGame('online', gameCode, WHITE, friendState.initialState);
            } else if (!gameData) {
                if (friendState.cancelled) {
                    return;
                }
                friendState.cancelled = true;
                friendState.gameCode = null;
                friendState.initialState = null;
                if (gameCodeElement) {
                    gameCodeElement.textContent = '';
                }
                if (friendCodeHint) {
                    friendCodeHint.textContent = 'La partita e stata annullata. Riprova.';
                }
            }
        });
    };

    const createHostedGame = async () => {
        if (typeof window.generateGameCode !== 'function' || typeof window.createFirestoreGame !== 'function' || typeof window.listenToFirestoreGame !== 'function') {
            throw new Error("Funzioni Firestore non disponibili.");
        }
        if (!window.currentUserUid) {
            throw new Error("Utente non autenticato.");
        }
        if (typeof Game === 'undefined' || typeof P_INFO === 'undefined' || typeof INITIAL_POINTS === 'undefined') {
            throw new Error("Game class o costanti non disponibili.");
        }

        friendState.cancelled = false;
        friendState.gameStarted = false;

        const newGameCode = window.generateGameCode();
        const player1Uid = window.currentUserUid;

          const tempGame = new Game(P_INFO, 'online', newGameCode);
          tempGame.matchType = 'friend';
          tempGame.ranked = false;
          const initialGameState = tempGame.getGameState();
        initialGameState.gameCode = newGameCode;
        initialGameState.mode = 'online';

        // Restituisce lo stato così come è stato salvato (ripulito).
        const savedState = await window.createFirestoreGame(newGameCode, player1Uid, initialGameState);

        friendState.gameCode = newGameCode;
        friendState.initialState = savedState || initialGameState;

        if (gameCodeElement) {
            gameCodeElement.textContent = newGameCode;
        }
        if (friendCodeHint) {
            friendCodeHint.textContent = 'Condividi questo codice con il tuo amico.';
        }

        startHostedGameListener(newGameCode);
    };

    if (localGameBtn) {
        localGameBtn.addEventListener('click', async () => {
            const isMobile = window.innerWidth <= 768;

            mainMenu.style.display = 'none';

            if (isMobile) {
                document.querySelector('.mobile-layout').style.display = 'flex';
                document.querySelector('.container').style.display = 'none';
            } else {
                document.querySelector('.container').style.display = 'block';
                document.querySelector('.mobile-layout').style.display = 'none';
            }

            document.getElementById('back-to-menu-btn').style.display = 'inline-block';

            let localStateOverride = null;
            if (window.LocalGamePersistence && typeof window.LocalGamePersistence.loadSavedLocalGameState === 'function') {
                try {
                    const persisted = await window.LocalGamePersistence.loadSavedLocalGameState();
                    if (persisted && persisted.state && typeof persisted.state === 'object') {
                        localStateOverride = persisted.state;
                    }
                } catch (error) {
                    console.error("Error loading persisted local game state for local start:", error);
                    try {
                        await clearSavedLocalGameStateSafe();
                    } catch (cleanupError) {
                        console.error("Error clearing persisted local game state after failure:", cleanupError);
                    }
                }
            } else {
                const savedLocalGame = storage.get('localStorage', LOCAL_SAVE_KEY);
                if (savedLocalGame) {
                    try {
                        localStateOverride = JSON.parse(savedLocalGame);
                    } catch (error) {
                        console.error("Error parsing saved local game state for local start:", error);
                        storage.remove('localStorage', LOCAL_SAVE_KEY);
                    }
                }
            }
            await window.startGame('local', null, null, localStateOverride);
        });
    }

    if (friendGameBtn && friendMenu) {
        friendGameBtn.addEventListener('click', async () => {
            friendGameBtn.disabled = true;
            showFriendMenu();

            try {
                await cancelHostedGameDoc();
                await createHostedGame();
            } catch (error) {
                console.error("[Friend Lobby] Error creating online game:", error);
                if (typeof window.handleError === 'function') {
                    window.handleError(error, "Creazione partita online");
                }
                if (friendCodeHint) {
                    friendCodeHint.textContent = `Impossibile generare un codice. ${error.message || 'Riprova piu tardi.'}`;
                }
                if (gameCodeElement) {
                    gameCodeElement.textContent = '';
                }
            } finally {
                friendGameBtn.disabled = friendGameBtn.dataset.authLocked === 'true';
            }
        });
    }

    if (rankedCancelBtn) {
        rankedCancelBtn.addEventListener('click', async () => {
            rankedCancelBtn.disabled = true;
            await cancelRankedSearch();
            rankedCancelBtn.disabled = false;
        });
    }

    if (friendBackBtn) {
        friendBackBtn.addEventListener('click', async () => {
            friendBackBtn.disabled = true;
            await resetFriendMenu();
            friendBackBtn.disabled = false;
        });
    }

    if (confirmJoinBtn && joinGameCodeInput) {
        confirmJoinBtn.addEventListener('click', async () => {
            const enteredCode = joinGameCodeInput.value.trim().toUpperCase();

            if (!enteredCode) {
                if (joinErrorMessage) {
                    joinErrorMessage.textContent = "Inserisci un codice partita.";
                    joinErrorMessage.style.display = 'block';
                }
                return;
            }

            if (joinErrorMessage) {
                joinErrorMessage.style.display = 'none';
            }

            confirmJoinBtn.disabled = true;
            joinGameCodeInput.disabled = true;

            await cancelHostedGameDoc();

            try {
                if (typeof window.joinFirestoreGame !== 'function' || !window.currentUserUid) {
                    throw new Error("Funzione Firestore joinFirestoreGame o UID utente non disponibile.");
                }

                const player2Uid = window.currentUserUid;
                const gameData = await window.joinFirestoreGame(enteredCode, player2Uid);

                if (gameData) {
                    const isMobile = window.innerWidth <= 768;

                    mainMenu.style.display = 'none';

                    if (isMobile) {
                        document.querySelector('.mobile-layout').style.display = 'flex';
                        document.querySelector('.container').style.display = 'none';
                    } else {
                        document.querySelector('.container').style.display = 'block';
                        document.querySelector('.mobile-layout').style.display = 'none';
                    }

                    document.getElementById('back-to-menu-btn').style.display = 'inline-block';
                    storage.set('sessionStorage', 'artropodiScacchistici_gameCode', enteredCode);
                    storage.set('sessionStorage', 'artropodiScacchistici_playerColor', BLACK);
                    await window.startGame('online', enteredCode, BLACK, gameData.gameState);
                } else {
                    if (joinErrorMessage) {
                        joinErrorMessage.textContent = "Codice non valido, partita non trovata o gia iniziata.";
                        joinErrorMessage.style.display = 'block';
                    }
                }
            } catch (error) {
                console.error(`Error joining game ${enteredCode}:`, error);
                if (typeof window.handleError === 'function') {
                    window.handleError(error, `Unione partita online (${enteredCode})`);
                }
                if (joinErrorMessage) {
                    joinErrorMessage.textContent = "Errore durante l'unione alla partita. Riprova.";
                    joinErrorMessage.style.display = 'block';
                }
            } finally {
                if (mainMenu.style.display !== 'none') {
                    if (confirmJoinBtn.dataset.authLocked !== 'true') {
                        confirmJoinBtn.disabled = false;
                    }
                    joinGameCodeInput.disabled = false;
                }
            }
        });
    }

    if (joinGameCodeInput && confirmJoinBtn) {
        joinGameCodeInput.addEventListener('keypress', (event) => {
            if (event.key === 'Enter' && !confirmJoinBtn.disabled) {
                confirmJoinBtn.click();
            }
        });
    }

    if (llmChallengeBtn) {
        llmChallengeBtn.addEventListener('click', async () => {
            await cancelHostedGameDoc();
            if (friendMenu) {
                friendMenu.style.display = 'none';
            }
            if (menuButtons) {
                menuButtons.style.display = 'flex';
            }
            setAuthPanelLocked(false);
            mainMenu.style.display = 'none';
            document.getElementById('llm-menu').style.display = 'flex';
        });
    }
}

export { initializeMainMenu };

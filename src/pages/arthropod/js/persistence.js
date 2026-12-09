import { LOCAL_SAVE_KEY } from './constants.js';

// ── Memoria del browser, senza farsi male ───────────────────────────────
//
// Con "non consentire ai siti di salvare dati" (o in certe finestre private)
// anche solo leggere window.localStorage lancia un'eccezione. Il gioco deve
// funzionare lo stesso: si legge null, si scrive a vuoto.
// area: 'localStorage' o 'sessionStorage'.

function storageArea(area) {
    try {
        return window[area] || null;
    } catch (error) {
        return null;
    }
}

export function storageAvailable(area = 'localStorage') {
    return storageArea(area) !== null;
}

export function storageGet(area, key) {
    try {
        return storageArea(area)?.getItem(key) ?? null;
    } catch (error) {
        return null;
    }
}

export function storageSet(area, key, value) {
    try {
        const store = storageArea(area);
        if (!store) return false;
        store.setItem(key, value);
        return true;
    } catch (error) {
        return false;
    }
}

export function storageRemove(area, key) {
    try {
        storageArea(area)?.removeItem(key);
    } catch (error) {
        // niente da togliere
    }
}

window.safeStorage = { get: storageGet, set: storageSet, remove: storageRemove, available: storageAvailable };

// ── Il salvataggio della partita locale ──────────────────────────────────

    const SAVE_SOURCES = {
        LOCAL: 'local',
        REMOTE: 'remote',
        NONE: 'none'
    };

    function canUseProfileSave() {
        return typeof window.hasProfileAuthentication === 'function'
            && window.hasProfileAuthentication();
    }

    function readLocalSave() {
        const raw = storageGet('localStorage', LOCAL_SAVE_KEY);
        if (!raw) return null;
        try {
            return JSON.parse(raw);
        } catch (error) {
            console.error('[Persistence] Salvataggio locale corrotto, verrà eliminato.', error);
            storageRemove('localStorage', LOCAL_SAVE_KEY);
            return null;
        }
    }

    async function loadSavedLocalGameState() {
        if (canUseProfileSave() && typeof window.loadLocalGameForProfile === 'function') {
            try {
                const remoteState = await window.loadLocalGameForProfile();
                if (remoteState) {
                    storageRemove('localStorage', LOCAL_SAVE_KEY);
                    return { state: remoteState, source: SAVE_SOURCES.REMOTE };
                }
            } catch (error) {
                console.error('[Persistence] Errore nel recupero del salvataggio dal profilo.', error);
            }
        }

        const localState = readLocalSave();
        if (localState) {
            return { state: localState, source: SAVE_SOURCES.LOCAL };
        }

        return null;
    }

    let warnedNoStorage = false;

    async function saveLocalGameState(gameState) {
        if (!gameState || typeof gameState !== 'object') {
            throw new Error('Impossibile salvare: stato di gioco non valido.');
        }

        let remoteError = null;

        if (canUseProfileSave() && typeof window.saveLocalGameForProfile === 'function') {
            try {
                await window.saveLocalGameForProfile(gameState);
                storageRemove('localStorage', LOCAL_SAVE_KEY);
                return SAVE_SOURCES.REMOTE;
            } catch (error) {
                console.error('[Persistence] Errore durante il salvataggio sul profilo.', error);
                remoteError = error;
            }
        }

        // Il browser non lascia salvare niente: si gioca lo stesso, senza
        // salvataggio (dirlo a ogni mossa non servirebbe a nulla).
        const store = storageArea('localStorage');
        if (!store) {
            if (!warnedNoStorage) {
                console.warn('[Persistence] Il browser non consente di salvare dati: la partita non verrà salvata.');
                warnedNoStorage = true;
            }
            if (remoteError) throw remoteError;
            return SAVE_SOURCES.NONE;
        }

        try {
            store.setItem(LOCAL_SAVE_KEY, JSON.stringify(gameState));
            return SAVE_SOURCES.LOCAL;
        } catch (error) {
            if (remoteError) {
                error.remoteError = remoteError;
            }
            console.error('[Persistence] Errore durante il salvataggio locale.', error);
            throw error;
        }
    }

    async function clearSavedLocalGameState() {
        storageRemove('localStorage', LOCAL_SAVE_KEY);

        if (canUseProfileSave() && typeof window.clearLocalGameForProfile === 'function') {
            try {
                await window.clearLocalGameForProfile();
            } catch (error) {
                console.error('[Persistence] Errore durante la rimozione del salvataggio dal profilo.', error);
            }
        }
    }

    window.LocalGamePersistence = {
        SAVE_SOURCES,
        canUseProfileSave,
        loadSavedLocalGameState,
        saveLocalGameState,
        clearSavedLocalGameState,
        readLocalSave
    };

export const LocalGamePersistence = window.LocalGamePersistence;

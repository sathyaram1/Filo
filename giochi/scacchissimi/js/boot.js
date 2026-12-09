/* =========================================================================
 *  boot.js  –  Le cose da fare prima di tutto il resto
 *
 *  È il primo modulo che main.js importa: gira prima di firebase.js e prima
 *  che la home cominci a scriversi (js/home-sheet.js).
 *
 *  1. Se Firebase non parte (il CDN non risponde, un blocco dei contenuti),
 *     firebase.js sostituisce tutta la pagina con un messaggio di errore, e
 *     con la pagina se ne andrebbe anche il gioco in locale. Qui la pagina
 *     viene protetta: quella sostituzione, una volta sola, viene ignorata e
 *     si segna che l'online non c'è (window.firebaseUnavailable). main.js
 *     toglie la protezione appena firebase.js ha finito.
 *
 *  2. Se al caricamento c'è una partita da riprendere (una rivincita, una
 *     partita online, un salvataggio locale), la home non va nemmeno
 *     disegnata: si nasconde subito, main.js la rimette se la ripresa non
 *     va a buon fine.
 * ======================================================================= */

import { LOCAL_SAVE_KEY } from './constants.js';
import { storageGet } from './persistence.js';

// ── 1. La pagina non si butta via se Firebase non c'è ──────────────────

const innerHTMLOf = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
let guarded = false;

if (document.body && innerHTMLOf?.get && innerHTMLOf?.set) {
    const body = document.body;
    Object.defineProperty(body, 'innerHTML', {
        configurable: true,
        get() { return innerHTMLOf.get.call(this); },
        set() {
            // l'unico che scrive tutto il body è il ramo di errore di firebase.js
            delete body.innerHTML;
            guarded = false;
            window.firebaseUnavailable = true;
            console.warn('[Boot] Firebase non è partito: il gioco online non è disponibile, quello in locale sì.');
        },
    });
    guarded = true;
}

/** Toglie la protezione (main.js, dopo che firebase.js è stato eseguito). */
export function releaseBodyGuard() {
    if (!guarded) return;
    guarded = false;
    if (Object.prototype.hasOwnProperty.call(document.body, 'innerHTML')) delete document.body.innerHTML;
}

// ── 2. C'è una partita da riprendere? ───────────────────────────────────

export const SESSION_KEYS = {
    REMATCH_MODE: 'artropodiScacchistici_rematch_mode',
    REMATCH_COLOR: 'artropodiScacchistici_rematch_playerColor',
    REMATCH_MODEL: 'artropodiScacchistici_rematch_model',
    GAME_CODE: 'artropodiScacchistici_gameCode',
    PLAYER_COLOR: 'artropodiScacchistici_playerColor',
    RANKED: 'artropodiScacchistici_ranked',
};

function detectPendingResume() {
    if (storageGet('sessionStorage', SESSION_KEYS.REMATCH_MODE)) return 'rematch';
    if (storageGet('sessionStorage', SESSION_KEYS.GAME_CODE) && storageGet('sessionStorage', SESSION_KEYS.PLAYER_COLOR)) return 'rejoin';
    if (storageGet('localStorage', LOCAL_SAVE_KEY)) return 'local';
    return null;
}

/** 'rematch' | 'rejoin' | 'local' | null (un salvataggio sul profilo si scopre solo dopo l'accesso) */
export const pendingResume = detectPendingResume();

if (pendingResume) {
    const mainMenu = document.getElementById('main-menu');
    if (mainMenu) mainMenu.style.display = 'none';
}

/* =========================================================================
 *  sheet-pages.js  –  Le altre pagine, scritte sullo stesso foglio
 *
 *  Sfida le AI, Sfida l'AI direttamente, Benchmark e Impostazioni: come la
 *  home, niente schede né colori, solo penna nera e matita (js/hand.js) e i
 *  segni a penna (js/menu-ink.js). Quando una pagina si apre viene scritta
 *  davanti agli occhi (js/write-in.js).
 *
 *  Molte scritte le crea il codice dopo (l'elenco dei modelli, la
 *  classifica): qui si dice, per ogni pagina, che cosa va scritto a penna e
 *  che cosa a matita; quello che compare dopo viene scritto quando arriva.
 * ======================================================================= */

import { handwrite } from './hand.js';
import { inkMenus } from './menu-ink.js';
import { writeIn } from './write-in.js';
import { fxEnabled } from './board-fx.js';

// [selettore, penna o matita, { ink: segno a penna, pencil: segno a matita, press, tilt }]
const TITLE = ['h2', 'pen', { press: 1.6, ink: 'under', pencil: true }];
const PAGES = {
    'llm-menu': [
        TITLE,
        ['.llm-menu__subtitle, .llm-menu__policy', 'pencil'],
        ['.llm-menu__option', null, { ink: 'entry', tilt: 1.2 }],
        ['.llm-menu__name', 'pen'],
        ['.llm-menu__provider, .llm-menu__note, .llm-menu__stima', 'pencil'],
        ['.llm-menu__more > summary', 'pen'],
        ['#llm-back-btn', 'pen', { ink: 'link' }],
    ],
    'arena-menu': [
        TITLE,
        ['.llm-menu__subtitle, #arena-menu__status', 'pencil'],
        ['.arena-menu__option', null, { ink: 'entry', tilt: 1.2 }],
        ['.arena-menu__name, .arena-menu__elo', 'pen'],
        ['.arena-menu__version, .arena-menu__difficulty', 'pencil'],
        ['#arena-back-btn', 'pen', { ink: 'link' }],
    ],
    'results-menu': [
        TITLE,
        ['.results-menu__heading', 'pen', { ink: 'under', pencil: true }],
        ['.llm-menu__subtitle, #results-menu__meta, .results-menu__axis-name, .results-menu__empty', 'pencil'],
        ['.results-table th', 'pencil'],
        ['.results-table td, .results-table td > strong', 'pen'],
        ['#results-back-btn', 'pen', { ink: 'link' }],
    ],
    'settings-page': [],
    // la partita: solo titoli, comandi e etichette; quello che cambia a ogni
    // mossa (cronologia, descrizioni, chat) resta nel carattere a mano normale
    '.container': [
        ['.left-column h3, .right-column h3, .support-chat__header h4', 'pen', { ink: 'under', pencil: true }],
        ['#desktop-turn-phase-text', 'pen'],
        ['#open-settings-btn, .support-chat__action-button, .support-chat__prompt-buttons button', 'pen', { ink: 'link' }],
        ['.right-column .info-section h4, .captured-label', 'pencil'],
    ],
    // la stessa partita sul telefono
    '.mobile-layout': [
        ['.mobile-content h3, .support-chat__header h4', 'pen', { ink: 'under', pencil: true }],
        ['#mobile-phase-text .phase-box, #mobile-phase-text .check-label', 'pen'],
        ['#mobile-draw-btn, #mobile-resign-btn, .mobile-prompt-buttons button', 'pen', { ink: 'link' }],
        ['#mobile-claim-win-btn', 'pen'],
    ],
};

// Le finestre sopra la partita o il menu: un foglietto a parte, scritto uguale.
const DIALOG = [
    ['h2', 'pen', { press: 1.4, ink: 'under', pencil: true }],
    ['#victory-modal-message, #home-confirm-message, #promotion-message', 'pen'],
    ['.victory-modal__helper, .form-hint, #username-modal .modal-content > p, label[for="username-input"], .promotion-choice__name', 'pencil'],
    ['.modal-actions button, .game-dialog__actions button', 'pen', { ink: 'link' }],
];
for (const id of ['#home-confirm-modal', '#promotion-modal', '#victory-modal', '#username-modal', '#tutorial-modal', '#rules-modal']) PAGES[id] = DIALOG;

const rand = (a, b) => a + Math.random() * (b - a);

// Si scrive solo dove c'è soltanto testo: un elemento con dentro altri
// elementi (una cella con il numero in grassetto) lascia fare ai figli.
const leaf = el => [...el.children].every(c => c.matches('svg.ink-frame, .hand-sr, .hand-line'));

// Segna quello che va scritto e non lo è ancora; restituisce le novità.
function assign(page, rules) {
    const fresh = [];
    for (const [sel, hand, o = {}] of rules) {
        for (const el of page.querySelectorAll(sel)) {
            if (el._sheetDone) continue;
            el._sheetDone = true;
            if (hand && leaf(el)) {
                el.dataset.hand = hand;
                if (o.press) el.dataset.handPress = o.press;
            }
            if (o.ink) el.dataset.ink = o.ink;
            if (o.pencil) el.setAttribute('data-ink-pencil', '');
            if (o.tilt) el.style.setProperty('--tilt', `${rand(-o.tilt, o.tilt).toFixed(2)}deg`);
            fresh.push(el);
        }
    }
    return fresh;
}

const visible = el => el.style.display !== 'none' && getComputedStyle(el).display !== 'none';

function watch(sel, rules) {
    const page = document.querySelector(/^[.#]/.test(sel) ? sel : `#${sel}`);
    if (!page) return;
    page.classList.add('sheet-page');
    let shown = false, timer = null;

    const refresh = (all = false) => {
        const fresh = assign(page, rules);
        if (!fresh.length && !all) return;
        handwrite(page);
        inkMenus(page);
        if (!visible(page) || !fxEnabled()) return;
        // la pagina appena aperta si scrive tutta; quello che arriva dopo, da solo
        writeIn(all ? [page] : fresh.filter(el => !fresh.some(o => o !== el && o.contains(el))), {
            budget: all ? (page.matches('.container') ? 700 : 1500) : 800, title: 'h2',
        });
    };

    new MutationObserver(() => {
        const now = visible(page);
        if (now && !shown) refresh(true);
        shown = now;
    }).observe(page, { attributes: true, attributeFilter: ['style'] });

    // voci create dal codice (elenco dei modelli, classifica)
    new MutationObserver(list => {
        const ours = n => n.nodeType !== 1 || n.matches('svg.ink-frame, svg.hand-word, .hand-line, .hand-sr');
        if (list.every(m => [...m.addedNodes].every(ours))) return;
        clearTimeout(timer);
        timer = setTimeout(() => refresh(false), 30);
    }).observe(page, { childList: true, subtree: true });

    assign(page, rules);
    shown = visible(page);
}

function start() {
    for (const [id, rules] of Object.entries(PAGES)) watch(id, rules);
    handwrite();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();

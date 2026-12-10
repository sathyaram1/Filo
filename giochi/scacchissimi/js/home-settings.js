/* =========================================================================
 *  home-settings.js  –  Le impostazioni scritte a mano
 *
 *  Piccole a destra nella home, più grandi nella pagina Impostazioni (che
 *  si apre dalla partita): la scelta del foglio si cerchia, le caselle si
 *  spuntano, il volume è un pallino su una riga.
 *
 *  Non tengono uno stato loro: comandano i controlli veri della pagina
 *  Impostazioni (nascosti) e ne leggono lo stato. Così js/settings.js resta
 *  l'unico che salva e applica.
 * ======================================================================= */

import { drawIn } from './ink.js';

const $ = id => document.getElementById(id);

// Cambia un controllo vero come farebbe la mano sulla pagina Impostazioni.
function set(input, apply, type = 'change') {
    if (!input) return;
    apply(input);
    input.dispatchEvent(new Event(type, { bubbles: true }));
}

// una scelta appena fatta si cerchia, una casella si spunta, davanti agli occhi
function trace(el, cls, duration) {
    const g = el.querySelector(`:scope > svg.ink-frame .${cls}`);
    if (g) drawIn(g, { duration });
}

function start() {
    const boxes = [...document.querySelectorAll('.home-settings')];
    if (!boxes.length) return;
    const themeRadios = [...document.querySelectorAll('input[name="settings-theme"]')];
    const volume = $('settings-volume');

    function sync() {
        const dark = document.body.classList.contains('dark-theme');
        for (const box of boxes) {
            box.querySelectorAll('[data-theme]').forEach(b => b.setAttribute('aria-checked', String((b.dataset.theme === 'lavagna') === dark)));
            box.querySelectorAll('[data-toggle]').forEach(b => {
                const input = $(b.dataset.toggle);
                const group = input?.closest('.settings-group');
                b.hidden = !input || (group && group.style.display === 'none');
                b.setAttribute('aria-checked', String(!!input?.checked));
            });
            const range = box.querySelector('.home-range');
            if (volume && range) {
                range.querySelector('input').value = volume.value;
                range.style.setProperty('--v', volume.value);
            }
        }
    }

    for (const box of boxes) {
        box.addEventListener('click', e => {
            const b = e.target.closest('button');
            if (!b || !box.contains(b)) return;
            if (b.dataset.theme) {
                const radio = themeRadios.find(r => r.value === b.dataset.theme);
                if (radio && !radio.checked) set(radio, r => { r.checked = true; });
                trace(b, 'loop', 380);
            } else if (b.dataset.toggle) {
                // (per lo schermo intero conta che sia dentro il clic: il browser lo chiede)
                set($(b.dataset.toggle), i => { i.checked = !i.checked; });
                sync();
                if (b.getAttribute('aria-checked') === 'true') trace(b, 'tick', 260);
            } else if (b.classList.contains('home-settings__tutorial')) {
                $('settings-start-tutorial')?.click();
            }
            sync();
        });
        const range = box.querySelector('.home-range input');
        range?.addEventListener('input', () => {
            set(volume, v => { v.value = range.value; }, 'input');
            sync();
        });
    }

    // cambiato altrove (schermo intero chiuso col tasto Esc, l'altro riquadro)
    document.addEventListener('change', e => { if (!e.target.closest('.home-settings')) sync(); });
    document.addEventListener('fullscreenchange', () => setTimeout(sync, 50));
    // il tema cambiato da un'altra parte (le altre classi del body non contano)
    let dark = document.body.classList.contains('dark-theme');
    new MutationObserver(() => {
        const now = document.body.classList.contains('dark-theme');
        if (now === dark) return;
        dark = now;
        sync();
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    sync();
    // le impostazioni si caricano dopo (settings.js): allora si rilegge tutto
    setTimeout(sync, 0);
    window.addEventListener('load', sync, { once: true });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();

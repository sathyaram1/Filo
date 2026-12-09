import { WHITE, LLM_MODELS } from './constants.js';

// Un pulsante per modello: nome, produttore e una nota breve.
function buildModelButton(model, className) {
    const button = document.createElement('button');
    button.className = className;
    button.dataset.model = model.id;

    const name = document.createElement('span');
    name.className = 'llm-menu__name';
    name.textContent = model.name;
    const maker = document.createElement('span');
    maker.className = 'llm-menu__provider';
    maker.textContent = model.maker;
    const note = document.createElement('span');
    note.className = 'llm-menu__note';
    note.textContent = model.note;

    button.append(name, maker, note);
    return button;
}

// In Filo: costo e tempo di una mossa (js/filo.js). Una riga nuova a ogni cambio, non il testo cambiato: il foglio
// (js/sheet-pages.js) scrive a mano solo gli elementi nuovi.
function scriviStima(button, testo, spiegazione) {
    const vecchia = button.querySelector('.llm-menu__stima');
    if (vecchia && vecchia.dataset.testo === testo) return;
    const riga = document.createElement('span');
    riga.className = 'llm-menu__stima';
    riga.dataset.testo = testo;
    riga.textContent = testo;
    riga.title = spiegazione;
    if (vecchia) vecchia.replaceWith(riga); else button.append(riga);
}

// Il costo dal listino di Filo, il tempo dalle tue partite; un numero che non si conosce resta un trattino.
// Un modello che il listino non elenca più non compare; uno che i crediti non pagano resta, spento, col motivo.
async function aggiornaStime(llmMenu) {
    const F = window.filoScacchissimi;
    if (!F) return;
    const stime = await F.stime();
    for (const button of llmMenu.querySelectorAll('[data-model]')) {
        const voce = stime[button.dataset.model];
        if (!voce) continue;
        const s = voce.stima;
        button.hidden = Boolean(s && !s.ok && s.motivo === 'modello');
        button.dataset.nonPaga = s && !s.ok && s.motivo === 'crediti' ? s.testo : '';
        const costo = s && s.ok ? s.breve : '–';
        const tempo = voce.secondi != null ? `${voce.secondi} s` : '– s';
        const quanto = voce.secondi != null
            ? `Risponde in circa ${voce.secondi} secondi a mossa, nelle tue partite.`
            : 'Il tempo di risposta lo misura la prima partita.';
        scriviStima(button, button.dataset.nonPaga ? s.breve : `${costo} e ${tempo} a mossa`,
            s ? `${s.testo}${s.ok ? ` ${quanto}` : ''}` : quanto);
    }
    aggiornaSpento(llmMenu);
}

// Senza rete o senza crediti i modelli si spengono col motivo; l'AI locale resta.
function aggiornaSpento(llmMenu) {
    const F = window.filoScacchissimi;
    const motivo = F ? F.motivoSpento() : '';
    const riga = document.getElementById('llm-menu__spento');
    if (riga) {
        riga.replaceChildren(document.createTextNode(motivo));
        const rimedio = motivo ? F.rimedio() : null;
        if (rimedio) {
            const link = document.createElement('a');
            link.href = rimedio.href;
            link.textContent = rimedio.testo;
            riga.append(' ', link);
        }
        riga.hidden = !motivo;
    }
    for (const button of llmMenu.querySelectorAll('[data-model]')) {
        if (button.dataset.model === 'AI') continue;
        const perche = motivo || button.dataset.nonPaga || '';
        button.disabled = Boolean(perche);
        if (perche) button.title = perche; else button.removeAttribute('title');
    }
}

// In Filo l'elenco arriva da js/filo.js e può cambiare (un modello aggiunto in Filo, una chiave messa): si ridisegna
// solo quando cambia, e l'AI locale resta dov'è.
let disegnati = null;
function renderModelButtons() {
    const firma = LLM_MODELS.map((m) => `${m.id}|${m.featured}`).join(',');
    if (firma === disegnati) return false;
    disegnati = firma;
    const featured = document.getElementById('llm-menu__featured');
    const others = document.getElementById('llm-menu__others');
    featured?.querySelectorAll('[data-model]:not([data-model="AI"])').forEach((b) => b.remove());
    others?.replaceChildren();
    for (const model of LLM_MODELS) {
        const button = model.featured
            ? buildModelButton(model, 'llm-menu__option')
            : buildModelButton(model, 'llm-menu__option llm-menu__option--compact');
        button.addEventListener('click', () => {
            if (button.disabled) return;
            startLLMGame(model.id);
        });
        (model.featured ? featured : others)?.append(button);
    }
    const more = others?.closest('.llm-menu__more');
    if (more) more.hidden = !others.children.length;
    return true;
}

function initializeLLMMenu() {
    const llmMenu = document.getElementById('llm-menu');
    const mainMenu = document.getElementById('main-menu');
    const llmBackBtn = document.getElementById('llm-back-btn');

    if (llmBackBtn) {
        llmBackBtn.addEventListener('click', () => {
            if (llmMenu) llmMenu.style.display = 'none';
            if (mainMenu) mainMenu.style.display = 'flex';
        });
    }

    if (!llmMenu) return;

    renderModelButtons();

    const modelButtons = llmMenu.querySelectorAll('[data-model]');
    // I modelli passano dal cancello di Filo (js/filo.js): stime e spegnimento si rileggono a ogni apertura del menu.
    aggiornaStime(llmMenu);
    window.filoScacchissimi?.quandoCambia(() => aggiornaSpento(llmMenu));
    new MutationObserver(() => {
        if (llmMenu.style.display !== 'none') aggiornaStime(llmMenu);
    }).observe(llmMenu, { attributes: true, attributeFilter: ['style'] });

    modelButtons.forEach((button) => {
        const modelName = button.dataset.model;
        if (!modelName) return;

        button.addEventListener('click', () => {
            if (button.disabled) return;
            startLLMGame(modelName);
        });
    });
}

async function startLLMGame(modelName) {
    const isMobile = window.innerWidth <= 768;
    const llmMenu = document.getElementById('llm-menu');
    if (llmMenu) llmMenu.style.display = 'none';

    if (isMobile) {
        document.querySelector('.mobile-layout').style.display = 'flex';
        document.querySelector('.container').style.display = 'none';
    } else {
        document.querySelector('.container').style.display = 'block';
        document.querySelector('.mobile-layout').style.display = 'none';
    }

    document.getElementById('back-to-menu-btn').style.display = 'inline-block';

    const started = modelName === 'AI'
        ? await window.startGame('AI', null, WHITE, null)
        : await window.startGame('LLM', null, WHITE, null, modelName);

    // la partita non è partita (l'errore l'ha già mostrato startGame): si
    // torna alla scelta del modello invece di restare su un foglio vuoto
    if (started === false) {
        window.showHomeAfterFailedStart?.();
        document.getElementById('main-menu').style.display = 'none';
        if (llmMenu) llmMenu.style.display = 'flex';
    }
}

export { initializeLLMMenu, startLLMGame };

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

function renderModelButtons() {
    const featured = document.getElementById('llm-menu__featured');
    const others = document.getElementById('llm-menu__others');
    for (const model of LLM_MODELS) {
        if (model.featured)
            featured?.append(buildModelButton(model, 'llm-menu__option'));
        else
            others?.append(buildModelButton(model, 'llm-menu__option llm-menu__option--compact'));
    }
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
    // I modelli linguistici passano dal server (Firebase): se non c'è, resta
    // solo l'AI del gioco.
    const serverAvailable = Boolean(window.firebaseFunctions) && !window.firebaseUnavailable;

    modelButtons.forEach((button) => {
        const modelName = button.dataset.model;
        if (!modelName) return;

        if (modelName !== 'AI' && !serverAvailable) {
            button.disabled = true;
            button.title = "Il server non è raggiungibile: per ora si gioca solo con l'AI del gioco";
        }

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

// Scacchissimi in Filo: al posto di Firebase. Le chiamate del gioco ai modelli vanno al cancello di Filo
// (MSG.SCACCHISSIMI_CHIEDI); accesso e partite online non ci sono. Senza rete, senza crediti o dopo un errore che non
// passa da solo la sfida ai modelli si spegne col motivo, e il resto del gioco resta com'è. La partita salvata la
// riassume per la carta della home (MSG.SCACCHISSIMI_PARTITA).

import { LLM_SYSTEM_PROMPT, LLM_MODELS, LOCAL_SAVE_KEY, WHITE_WIN, BLACK_WIN, DRAW } from './constants.js';

const { MSG } = window.SN_MSG;
const ACTION = window.SN_CONST.ACTIONS.SCACCHISSIMI;
const TEMPI = 'scacchissimi.tempiPerModello';

const FRASI = {
    rete: 'Senza rete i modelli non rispondono: puoi giocare con l\'AI locale.',
    chiave: 'Per sfidare un modello servono i crediti di Filo: li trovi nella pagina Crediti.',
    modelli: 'Nessuno dei modelli di Filo può giocare adesso: li scegli nella pagina Modelli.',
};

let motivoServer = '';
let motivoErrore = '';
// Un modello tolto da Filo dopo che la partita l'aveva scelto: spento lui solo, non la sfida a tutti.
const modelliSpenti = new Map();
const ascolta = new Set();

/** Perché adesso non si può sfidare un modello (`modello`, se detto), in una frase; '' se si può. */
function motivoSpento(modello) {
    if (navigator.onLine === false) return FRASI.rete;
    return motivoErrore || (motivoServer ? FRASI[motivoServer] || '' : '') || (modello && modelliSpenti.get(modello)) || '';
}

function avvisa() {
    for (const f of ascolta) {
        try { f(motivoSpento()); } catch (_) { /* un menu chiuso non ferma gli altri */ }
    }
}

async function rileggiStato() {
    try {
        const r = await chrome.runtime.sendMessage({ type: MSG.SCACCHISSIMI_STATO });
        if (r && r.ok) {
            motivoServer = r.motivo || '';
            // Lo stesso array che il gioco importa: menu e chat leggono i nomi da lì.
            LLM_MODELS.splice(0, LLM_MODELS.length, ...window.SN_SCACCHISSIMI.elencoDelMenu(r.modelli, r.partenza));
        }
    } catch (_) { /* resta quello di prima */ }
    avvisa();
}

function leggiTempi() {
    try { return JSON.parse(localStorage.getItem(TEMPI) || '{}') || {}; } catch (_) { return {}; }
}

// Il tempo medio di una mossa per modello, misurato sulle partite di chi gioca: la stima accanto al modello.
function segnaTempo(modello, ms) {
    if (!modello || !(ms > 0)) return;
    const t = leggiTempi();
    const p = t[modello] && t[modello].n > 0 ? t[modello] : { n: 0, ms: 0 };
    const n = Math.min(p.n + 1, 20);
    t[modello] = { n, ms: Math.round(p.ms + (ms - p.ms) / n) };
    try { localStorage.setItem(TEMPI, JSON.stringify(t)); } catch (_) { /* senza spazio si stima senza */ }
}

/** Secondi medi per mossa di `modello`, o null se non l'hai ancora sfidato. */
function secondiPerMossa(modello) {
    const p = leggiTempi()[modello];
    return p && p.n > 0 ? Math.max(1, Math.round(p.ms / 1000)) : null;
}

async function chiedi(dati) {
    const mossa = dati && dati.systemPrompt === LLM_SYSTEM_PROMPT;
    const motivo = motivoSpento(dati && dati.model);
    if (motivo) throw Object.assign(new Error(motivo), { spento: true });
    const r = await chrome.runtime.sendMessage({
        type: MSG.SCACCHISSIMI_CHIEDI,
        tipo: mossa ? 'mossa' : 'aiuto',
        modello: dati && dati.model ? String(dati.model) : '',
        sistema: String((dati && dati.systemPrompt) || ''),
        utente: String((dati && dati.userPrompt) || ''),
    });
    if (r && r.ok) {
        if (mossa) segnaTempo(dati.model, r.ms);
        return r.testo;
    }
    const errore = (r && r.errore) || 'Il modello non ha risposto.';
    const tolto = r && r.codice === 'MODELLO_SCONOSCIUTO' && dati.model;
    if (tolto) modelliSpenti.set(String(dati.model), errore);
    else if (r && r.spento) motivoErrore = errore;
    if (tolto || (r && r.spento)) avvisa();
    throw Object.assign(new Error(errore), { code: r && r.codice, spento: Boolean(tolto || (r && r.spento)) });
}

// La forma delle Cloud Functions che il gioco già usa: httpsCallable('callLLM')(dati) → { data }.
window.firebaseFunctions = {
    httpsCallable(nome) {
        return async (dati) => {
            if (nome !== 'callLLM') throw new Error(`funzione ${nome} non disponibile in Filo`);
            return { data: await chiedi(dati) };
        };
    },
};

/** Le stime accanto ai modelli: costo per mossa dal listino di Filo e secondi per mossa misurati, per id. */
async function stime() {
    const S = window.SN_STIMA_COSTO;
    let contesto = null;
    try {
        const r = await chrome.runtime.sendMessage({ type: MSG.STIMA_COSTO_MODELLI });
        contesto = r && r.ok ? r.contesto : null;
    } catch (_) { /* senza contesto, niente stima */ }
    const out = {};
    for (const m of LLM_MODELS) {
        const s = contesto && S ? S.stima(ACTION, { provider: m.fornitore, model: m.modello }, contesto) : null;
        out[m.id] = { stima: s, secondi: secondiPerMossa(m.id) };
    }
    return out;
}

window.filoScacchissimi = {
    motivoSpento,
    /** La pagina di Filo dove si rimedia ({ href, testo }), o null: la rete e gli errori del modello non ne hanno. */
    rimedio() {
        if (navigator.onLine === false || motivoErrore) return null;
        if (motivoServer === 'chiave') return { href: 'filo://credits/credits.html', testo: 'Apri i Crediti' };
        if (motivoServer === 'modelli') return { href: 'filo://options/options.html', testo: 'Apri i Modelli' };
        return null;
    },
    stime,
    /** `f(motivo)` a ogni cambio; restituisce la funzione che smette di ascoltare. */
    quandoCambia(f) { ascolta.add(f); return () => ascolta.delete(f); },
    /** Il primo elenco dei modelli è arrivato (o non arriverà). */
    pronto: null,
};
window.filoScacchissimi.pronto = rileggiStato();

window.addEventListener('online', () => { motivoErrore = ''; rileggiStato(); });
window.addEventListener('offline', avvisa);
// Crediti o chiave cambiati altrove (la pagina Crediti, un'altra scheda): si rilegge.
chrome.runtime.onMessage?.addListener?.((msg) => {
    if (msg && (msg.type === MSG.CREDITS_CHANGED || msg.type === MSG.SETTINGS_UPDATED)) {
        motivoErrore = '';
        modelliSpenti.clear();
        rileggiStato();
    }
});

// ── La partita da riprendere, per la carta della home ─────────────────────
// Il gioco salva da molti punti: il ponte guarda la sua chiave nel localStorage invece di toccarli tutti.
let ultimaMandata = null;
let attesa = null;

async function nomiPer(stato) {
    const nomi = Object.fromEntries(LLM_MODELS.map((m) => [m.id, m.name]));
    if (stato && stato.engineId) {
        try {
            const { loadRegistry } = await import('./engine-registry.js');
            const e = ((await loadRegistry()).engines || []).find((x) => x.id === stato.engineId);
            if (e) nomi[e.id] = e.modelLabel || e.name || '';
        } catch (_) { /* senza registro, «un'AI dell'arena» */ }
    }
    return nomi;
}

/** `appenaAperto`: il gioco non sa quando si è giocato, e il main tiene l'ora che aveva. */
async function mandaPartita({ appenaAperto = false } = {}) {
    let stato = null;
    try { stato = JSON.parse(localStorage.getItem(LOCAL_SAVE_KEY) || 'null'); } catch (_) { stato = null; }
    const r = window.SN_SCACCHISSIMI.riassunto(stato, { nomi: await nomiPer(stato), finite: [WHITE_WIN, BLACK_WIN, DRAW] });
    const firma = JSON.stringify(r);
    if (firma === ultimaMandata) return;
    ultimaMandata = firma;
    try {
        await chrome.runtime.sendMessage({
            type: MSG.SCACCHISSIMI_PARTITA,
            partita: r && { ...r, aggiornata: appenaAperto ? null : Date.now() },
        });
    } catch (_) { ultimaMandata = null; }
}

function segnaCambio() {
    clearTimeout(attesa);
    attesa = setTimeout(() => { attesa = null; mandaPartita(); }, 400);
}

for (const nome of ['setItem', 'removeItem', 'clear']) {
    const originale = Storage.prototype[nome];
    Storage.prototype[nome] = function (...args) {
        const esito = originale.apply(this, args);
        try {
            if (this === window.localStorage && (nome === 'clear' || args[0] === LOCAL_SAVE_KEY)) segnaCambio();
        } catch (_) { /* archiviazione bloccata: niente da riassumere */ }
        return esito;
    };
}
// Una mossa appena prima di chiudere la scheda arriva lo stesso.
window.addEventListener('pagehide', () => { if (attesa) { clearTimeout(attesa); attesa = null; mandaPartita(); } });
window.filoScacchissimi.pronto.then(() => mandaPartita({ appenaAperto: true }));

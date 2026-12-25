// Tassi di cambio EUR → altre valute da frankfurter.dev (BCE, senza API key), cache 24h.
// Usati dai prompt explain per le conversioni col marker [[calc: ...]] (vedi popup.js).

(function (global) {
  'use strict';

  const STORAGE_KEY = 'sn_fx_rates';
  const TTL_MS = 24 * 60 * 60 * 1000;
  const TIMEOUT_MS = 4000;
  // Dopo un tentativo fallito la rete non si riprova per un po': la chat aspetta
  // i cambi prima di ogni turno, e con il servizio giù pagava 4 s a messaggio (#724.1).
  const PAUSA_DOPO_GUASTO_MS = 10 * 60 * 1000;
  // Nessun elenco di valute nella richiesta: la fonte manda TUTTE quelle che la
  // BCE pubblica. Con dieci sigle scelte a mano «3000 rupie» finiva a memoria
  // del modello, e una valuta nuova sarebbe rimasta fuori per sempre (#724).
  const URL = 'https://api.frankfurter.dev/v1/latest?base=EUR';
  // Le SIGLE arrivano dalla rete e finiscono nel prompt come frase di Filo:
  // o sono tre lettere maiuscole o non si scrivono. Stessa regola della data.
  const SIGLA_RE = /^[A-Z]{3}$/;
  // Tetto di guardia su una risposta malformata: la BCE ne pubblica una
  // trentina, cento è fuori da qualunque caso vero.
  const MAX_SIGLE = 100;

  // Ultima spiaggia se la fetch fallisce e non c'è cache: valori solo indicativi. Mai tondi: chi mette la nota
  // sulla stima riconosce un cambio dal tasso dentro il conto, e «150 € diviso 4» non deve sembrare ISK o ILS.
  const FALLBACK = {
    base: 'EUR',
    date: '2026-01-01',
    rates: {
      USD: 1.0815, GBP: 0.8492, CHF: 0.9415, JPY: 164.7, CNY: 7.8315, CAD: 1.4715, AUD: 1.6485,
      SEK: 11.23, NOK: 11.48, DKK: 7.4605, INR: 92.4, BRL: 5.9135, MXN: 19.47, TRY: 41.3,
      PLN: 4.2815, HUF: 394.6, CZK: 25.17, RON: 4.9715, BGN: 1.9558, ISK: 149.7, KRW: 1479.5,
      ZAR: 19.83, THB: 36.94, IDR: 17215.5, ILS: 4.0215, MYR: 4.9115, NZD: 1.8035, PHP: 62.35,
      SGD: 1.4515, HKD: 8.4215,
    },
    stale: true,
  };

  let inflight = null;
  let guastoAl = 0;

  async function readCache() {
    try {
      const r = await chrome.storage.local.get(STORAGE_KEY);
      return r[STORAGE_KEY] || null;
    } catch (_) {
      return null;
    }
  }

  async function writeCache(data) {
    try {
      await chrome.storage.local.set({ [STORAGE_KEY]: data });
    } catch (_) {}
  }

  async function fetchFresh() {
    const ctrl = new AbortController();
    const to = setTimeout(() => { try { ctrl.abort(); } catch (_) {} }, TIMEOUT_MS);
    try {
      const res = await fetch(URL, { signal: ctrl.signal });
      if (!res.ok) throw new Error(`fx ${res.status}`);
      const json = await res.json();
      if (!json || !json.rates) throw new Error('fx malformed');
      return {
        base: json.base || 'EUR',
        date: json.date || new Date().toISOString().slice(0, 10),
        rates: json.rates,
        fetchedAt: Date.now(),
        req: URL,
      };
    } finally {
      clearTimeout(to);
    }
  }

  // Ritorna sempre qualcosa (cache fresca, cache stale, o fallback).
  // Aggiorna in background se la cache è scaduta ma utilizzabile.
  // Quello che è in memoria vale solo se l'ha prodotto la richiesta di ADESSO:
  // dopo l'aggiornamento che ha allargato l'elenco, i cambi salvati il giorno
  // prima avevano ancora dieci valute e «3000 rupie» restava senza cambio per
  // un giorno intero. La richiesta si porta dietro sé stessa, così qualunque
  // cambiamento futuro scade da solo senza che nessuno se lo ricordi (#724).
  function dellaRichiestaDiAdesso(c) {
    return !!c && c.req === URL;
  }

  async function get() {
    const cached = await readCache();
    const now = Date.now();
    if (dellaRichiestaDiAdesso(cached) && cached.fetchedAt && (now - cached.fetchedAt) < TTL_MS) {
      return cached;
    }
    // Se la rete non risponde si ripiega su quello che c'è, ma un elenco preso
    // con la richiesta di prima non copre le valute di adesso: meglio le stime,
    // che almeno le contengono tutte e si dichiarano stime.
    // Anche i cambi veri di un altro giorno, qui, non sono quelli di oggi (#1260).
    const ripiego = () => (dellaRichiestaDiAdesso(cached) ? { ...cached, stale: true } : FALLBACK);
    if (guastoAl && (now - guastoAl) < PAUSA_DOPO_GUASTO_MS) return ripiego();
    if (inflight) {
      try { return await inflight; } catch (_) { return ripiego(); }
    }
    inflight = (async () => {
      try {
        const fresh = await fetchFresh();
        guastoAl = 0;
        await writeCache(fresh);
        return fresh;
      } catch (e) {
        guastoAl = Date.now();
        return ripiego();
      } finally {
        inflight = null;
      }
    })();
    return inflight;
  }

  // Per il turno della chat (#3271): i cambi servono a pochi messaggi, e una fonte lenta li faceva aspettare tutti. Oltre
  // l'attesa vale il ripiego, che si dichiara stima; la lettura continua e serve al messaggio dopo. Un messaggio che nomina
  // una valuta invece li aspetta: lì servono, e una stima al posto del cambio di oggi sarebbe una risposta peggiore.
  const ATTESA_CHAT_MS = 100;
  const VALUTA_RE = new RegExp(`[€$£¥₹₽₩₺₪฿]|(?<![\\p{L}])(?:euro|dollar\\p{L}*|sterlin[ae]|pounds?|yen|yuan|renminbi|rupi[ae]|rupees?|`
    + `franch?[io]|coron[ae]|pesos?|lir[ae]|won|zloty|fiorin[oi]|rand|baht|rial|ringgit|rupia[hs]?|shekel|valut[ae]|tass[oi] di cambio|`
    + `eur|${Object.keys(FALLBACK.rates).join('|')})(?![\\p{L}])`, 'iu');
  async function perMessaggio(testo, ms = ATTESA_CHAT_MS) {
    if (VALUTA_RE.test(String(testo || ''))) return global.SN_FX.get();
    let timer = null;
    const tardi = new Promise((ok) => { timer = setTimeout(() => ok(null), ms); });
    const pronti = await Promise.race([global.SN_FX.get(), tardi]).finally(() => clearTimeout(timer));
    if (pronti) return pronti;
    const cached = await readCache();
    return dellaRichiestaDiAdesso(cached) ? { ...cached, stale: true } : FALLBACK;
  }

  // Formatta i tassi come riga compatta per il prompt.
  // Esempio: "1 EUR = 1.08 USD, 0.85 GBP, ..."
  // #593 (quarto giro di verifica) — LA DATA LA SCRIVE IL SERVIZIO, NON FILO.
  // Questa riga entra nei prompt di «Spiega» e «Approfondisci» come frase di
  // Filo, fuori da qualunque recinzione: i numeri li filtra il codice (sono
  // numeri o non passano), la data invece finiva nel prompt come arrivava dal
  // servizio dei cambi. Una data è una data: o ha la forma anno-mese-giorno o
  // non si scrive. Non serve una busta per un campo che può avere una forma
  // sola, serve pretendere quella forma.
  const DATA_RE = /^\d{4}-\d{2}-\d{2}$/;

  function formatForPrompt(data) {
    if (!data || !data.rates) return '';
    const parts = Object.keys(data.rates)
      .filter((s) => SIGLA_RE.test(s) && Number.isFinite(data.rates[s]) && data.rates[s] > 0)
      .sort()
      .slice(0, MAX_SIGLE)
      .map((s) => `${trimNum(data.rates[s])} ${s}`);
    if (!parts.length) return '';
    const date = DATA_RE.test(String(data.date || '')) ? String(data.date) : '';
    const elenco = `1 EUR = ${parts.join(', ')}.`;
    if (!data.stale) return `Cambi attuali${date ? ` al ${date}` : ''}: ${elenco}`;
    // Cambi di riserva (#1260): non sono «attuali», e chi converte con questi lo deve dire.
    return `${INIZIO_STIMATI}${date ? `, fermi al ${date}` : ''} (la fonte dei cambi non risponde): ${elenco} `
      + `Una conversione fatta con questi è una stima: scrivilo accanto al risultato («circa, ${global.SN_CALC.FRASE_CAMBIO}»).`;
  }

  // L'inizio della riga dei cambi di riserva: chi risolve i marker la cerca nelle istruzioni che il modello ha letto
  // davvero e ne prende i tassi, così la nota sulla stima va ai conti che li usano, anche in una domanda dopo.
  const INIZIO_STIMATI = 'Cambi NON aggiornati, solo indicativi';
  const RIGA_STIMATI_RE = new RegExp(`${INIZIO_STIMATI}[^\\n]*?1 EUR = ([^\\n]*?)\\.(?: |$)`, 'g');
  // Con la sigla: la nota va alla conversione da una di queste valute, non a quella col cambio trovato sul web (#1801.3).
  const TASSO_RE = /(\d+(?:\.\d+)?) ([A-Z]{3})\b/g;
  function tassiStimatiIn(cosa) {
    const tassi = new Map();
    for (const t of global.SN_CALC.testiDi(cosa || [])) {
      for (const riga of t.matchAll(RIGA_STIMATI_RE)) {
        for (const [, n, sigla] of riga[1].matchAll(TASSO_RE)) tassi.set(sigla, Number(n));
      }
    }
    return [...tassi].map(([sigla, tasso]) => ({ sigla, tasso }));
  }

  // Mai un numero da uno a 999 con tre decimali: «1.085» o «1.080» copiati nel conto la calcolatrice non li legge
  // come decimali (calcMarkers.js, leggiNumero). Gli zeri in fondo si tolgono, salvo quello che lo evita.
  function trimNum(n) {
    if (!Number.isFinite(n)) return String(n);
    const cifre = n >= 100 ? 1 : (n >= 10 ? 2 : 4);
    const s = String(parseFloat(n.toFixed(cifre)));
    return /^[1-9]\d*\.\d{3}$/.test(s) ? `${s}0` : s;
  }

  global.SN_FX = { get, perMessaggio, formatForPrompt, tassiStimatiIn };
})(typeof globalThis !== 'undefined' ? globalThis : self);

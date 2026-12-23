// Il limite settimanale visto dal main (#3148): legge GET /api/v1/key con la chiave PERSONALE (mai con quella
// dell'utente), tiene lo stato di SN_LIMITE_SETTIMANALE, lo spinge alle pagine e avvisa all'ingresso in modalità leggera.
// Non blocca nessuna chiamata: il limite vero lo tiene OpenRouter. Regole: tests/unit/limiteSettimanale.test.mjs.

const { EventEmitter } = require('node:events');
const walletStore = require('../auth/wallet-store');

const KEY_ENDPOINT = 'https://openrouter.ai/api/v1/key';
// Una lettura vale mezzo minuto, e dopo le chiamate col modello se ne fa al più una ogni mezzo minuto.
const VALE_MS = 30 * 1000;
const TEMPO_LETTURA_MS = 15 * 1000;
// Il freno comune lo dice il server: si rilegge ogni sei ore, oltre che all'avvio e a ogni apertura della pagina.
const SERVER_OGNI_MS = 6 * 60 * 60 * 1000;
const LEGGERA_DETTA_KEY = 'limiteLeggeraDetta';
const LIMITE_VISTO_KEY = 'limiteVisto';

// `deps`: { MSG, broadcastToFiloPages, coda, mandaAvviso(messaggio), chiavePropria: async () => bool,
//   inAttesa: () => bool, rileggiServer: async () => void, chiaveRifiutata: async (chiave), chiaveAccettata: async () }.
function crea(deps) {
  const L = globalThis.SN_LIMITE_SETTIMANALE;
  const eventi = new EventEmitter();
  let scarto = 0;
  const ora = () => Date.now() + scarto;

  let chiave = null;      // la risposta di GET /api/v1/key
  let lettaIl = null;
  let errore = '';
  let rifiutata = '';     // la chiave personale che OpenRouter ha rifiutato (401) all'ultima lettura
  let server = null;
  let limiteVisto = null;
  let propria = false;
  let inVolo = null;
  let ultimaPartita = 0;
  let rilettura = null;
  let timerAzzeramento = null;
  let precedente = null;
  let caricato = null;

  function carica() {
    if (!caricato) {
      caricato = (async () => {
        try { limiteVisto = L.istante(await globalThis.SN_STORAGE.getRaw(LIMITE_VISTO_KEY, null)); } catch (_) {}
        try { propria = Boolean(await deps.chiavePropria()); } catch (_) {}
      })();
    }
    return caricato;
  }

  function stato() {
    const personale = Boolean(walletStore.personalKey());
    return L.calcola({
      chiave: personale ? chiave : null, lettaIl, server, ora: ora(), limiteVisto, chiavePropria: propria,
      inAttesa: !personale && Boolean(deps.inAttesa && deps.inAttesa()),
    });
  }

  // Lo stato per le pagine: quello del modulo puro più quando è stato letto e se l'ultima lettura è caduta.
  function perLePagine() {
    const key = walletStore.personalKey();
    return { ...stato(), lettoIl: lettaIl, errore, personale: Boolean(key), rifiutata: Boolean(key) && rifiutata === key };
  }

  // Accesa adesso: si ricalcola sull'ora, così all'azzeramento si spegne anche senza una lettura nuova.
  function leggeraAdesso() {
    try { return stato().leggera.accesa === true; } catch (_) { return false; }
  }

  const impronta = (s) => JSON.stringify([s.stato, s.testoPercentuale, s.leggera.accesa, s.leggera.perche, s.leggera.fino, s.azzeraIl]);

  function aggiorna() {
    const s = stato();
    programmaAzzeramento(s.azzeraIl);
    const prima = precedente;
    precedente = s;
    if (prima && impronta(prima) === impronta(s)) return s;
    try { deps.broadcastToFiloPages({ type: deps.MSG.LIMITE_SETTIMANALE_CAMBIATO, stato: perLePagine() }); } catch (_) {}
    const eraAccesa = Boolean(prima && prima.leggera.accesa);
    if (s.leggera.accesa && (!eraAccesa || (prima && prima.leggera.fino !== s.leggera.fino))) {
      eventi.emit('leggera', { accesa: true, perche: s.leggera.perche, fino: s.leggera.fino });
      annunciaLeggera(s).catch(() => {});
    } else if (!s.leggera.accesa && eraAccesa) {
      eventi.emit('leggera', { accesa: false, perche: null, fino: null });
      dimenticaLeggera().catch(() => {});
    }
    eventi.emit('cambiato', s);
    return s;
  }

  // Una volta per ingresso, anche fra un avvio e l'altro: lo stesso periodo (stesso «fino») non si ridice.
  async function annunciaLeggera(s) {
    let detta = null;
    try { detta = await globalThis.SN_STORAGE.getRaw(LEGGERA_DETTA_KEY, null); } catch (_) {}
    if (detta && detta.fino === s.leggera.fino) return;
    const ricorda = () => { Promise.resolve(globalThis.SN_STORAGE.setRaw(LEGGERA_DETTA_KEY, { fino: s.leggera.fino, at: ora() })).catch(() => {}); };
    const messaggio = { type: deps.MSG.SHOW_TOAST, text: L.fraseLeggera({ fino: s.leggera.fino, ora: ora() }), duration: 10000, tipo: 'limite_leggera' };
    if (deps.coda) deps.coda.avvisa('leggera', () => ({ messaggio, alMostrare: ricorda }));
    else { deps.mandaAvviso(messaggio); ricorda(); }
  }
  async function dimenticaLeggera() {
    if (deps.coda) deps.coda.ritira('leggera');
    try { await globalThis.SN_STORAGE.setRaw(LEGGERA_DETTA_KEY, null); } catch (_) {}
  }

  function programmaAzzeramento(azzeraIl) {
    if (timerAzzeramento && timerAzzeramento.per === azzeraIl) return;
    if (timerAzzeramento) clearTimeout(timerAzzeramento.t);
    const t = setTimeout(() => {
      timerAzzeramento = null;
      aggiorna();
      leggi({ forza: true }).catch(() => {});
    }, Math.max(1000, azzeraIl - ora() + 5000));
    t.unref?.();
    timerAzzeramento = { t, per: azzeraIl };
  }

  // GET /api/v1/key con la chiave personale. `fetch` si prende a ogni lettura: le prove lo ridirigono.
  async function leggi({ forza = false } = {}) {
    await carica();
    const key = walletStore.personalKey();
    if (!key) return aggiorna();
    if (!forza && lettaIl != null && ora() - lettaIl < VALE_MS) return stato();
    if (inVolo) return inVolo;
    ultimaPartita = ora();
    inVolo = (async () => {
      try {
        const res = await globalThis.fetch(KEY_ENDPOINT, {
          headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(TEMPO_LETTURA_MS),
        });
        rifiutata = res.status === 401 ? key : '';
        if (!res.ok) throw new Error(`OpenRouter ${res.status}`);
        const j = await res.json();
        if (walletStore.personalKey() !== key) return;
        chiave = j && typeof j === 'object' ? j : null;
        lettaIl = ora();
        errore = '';
        // Una chiave spenta sul pannello risponde ancora qui, ma lo dice.
        if (deps.chiaveAccettata && !(j && j.data && j.data.disabled === true)) await deps.chiaveAccettata();
      } catch (e) {
        errore = String((e && e.message) || e).slice(0, 200);
        console.info('[limite] lettura della settimana non riuscita:', errore);
      }
    })();
    try { await inVolo; } finally { inVolo = null; }
    // Chi torna dopo una pausa ritrova il posto già all'avvio, non alla prima domanda (#3460). Con una chiave propria no:
    // prenderebbe un posto che non usa, e se servirà lo chiederà il ripiego.
    if (rifiutata === key && !propria && deps.chiaveRifiutata) { try { await deps.chiaveRifiutata(key); } catch (_) {} }
    return aggiorna();
  }

  // Una chiamata servita dalla chiave personale: la percentuale si rilegge, al più una volta ogni mezzo minuto.
  function dopoChiamata(keySource) {
    if (keySource !== 'personal' || rilettura) return;
    const tra = Math.max(0, VALE_MS - (ora() - ultimaPartita));
    rilettura = setTimeout(() => { rilettura = null; leggi({ forza: true }).catch(() => {}); }, tra);
    rilettura.unref?.();
  }

  // Un 402 della chiave personale: il limite è raggiunto fino all'azzeramento, poi non conta più (niente blocco qui).
  function dopo402() {
    limiteVisto = ora();
    Promise.resolve(globalThis.SN_STORAGE.setRaw(LIMITE_VISTO_KEY, limiteVisto)).catch(() => {});
    aggiorna();
    dopoChiamata('personal');
  }

  function dalServer(s) {
    if (!s || typeof s !== 'object') return;
    server = s;
    aggiorna();
  }

  async function chiavePropriaCambiata() {
    try { propria = Boolean(await deps.chiavePropria()); } catch (_) {}
    aggiorna();
    if (!propria && rifiutata) await leggi({ forza: true });
  }

  function avvia() {
    carica().then(() => leggi()).catch(() => {});
    const t = setInterval(() => {
      if (walletStore.personalKey()) Promise.resolve(deps.rileggiServer && deps.rileggiServer()).catch(() => {});
    }, SERVER_OGNI_MS);
    t.unref?.();
  }

  // La chiave propria si sa da subito e senza attese: chi scrive la frase di un 402 la legge mentre l'errore sale.
  carica().catch(() => {});
  try {
    chrome.storage.onChanged.addListener((changes) => { if (changes && changes.settings) chiavePropriaCambiata(); });
  } catch (_) {}

  return {
    eventi, ora, stato, perLePagine, leggeraAdesso, leggi, aggiorna, dopoChiamata, dopo402, dalServer, avvia,
    chiavePropriaCambiata, chiavePropria: () => propria,
    // Solo nelle prove: l'orologio spostato (l'azzeramento di lunedì senza aspettarlo).
    spostaOrologioPerTest(ms) {
      if (process.env.NODE_ENV !== 'test') return;
      scarto = Number(ms) || 0;
      aggiorna();
    },
  };
}

module.exports = { crea, KEY_ENDPOINT };

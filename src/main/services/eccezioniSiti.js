// Le eccezioni per sito (#1813): pubblicità che passa, finestre consentite, riquadri nascosti. Il main le legge da qui e le
// scrive da qui (tasto destro della pagina e della scheda, avviso del popup); la chat passa dalle preferenze, Sicurezza le toglie.
// Regole: tests/unit/eccezioniSiti.test.mjs; prove: tests/liste-siti-eccezioni.spec.mjs.

const Sito = require('../../shared/stessoSito.js');
const Riquadri = require('../../shared/riquadriNascosti.js');

let pubblicita = [];
let popup = [];
let riquadri = [];

const elenco = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : []);
const web = (url) => /^https?:\/\//i.test(String(url || ''));

// Torna cosa è cambiato, per chi deve avvisare le pagine aperte.
function configureFromSettings(settings) {
  const sec = (settings && settings.security) || {};
  const prima = { pubblicita: pubblicita.join('\n'), riquadri: riquadri.join('\n') };
  pubblicita = elenco(sec.adblock && sec.adblock.eccezioni);
  popup = elenco(sec.popupConsentiti);
  riquadri = elenco(sec.riquadriNascosti);
  return { pubblicita: prima.pubblicita !== pubblicita.join('\n'), riquadri: prima.riquadri !== riquadri.join('\n') };
}

function pubblicitaConsentita(url) { return web(url) && !!Sito.voceSalvata(url, pubblicita); }
function popupConsentito(url) { return web(url) && !!Sito.voceSalvata(url, popup); }
function cssRiquadri(url, cancello = '') { return web(url) ? Riquadri.css(Riquadri.selettoriPer(riquadri, url), cancello) : ''; }
function testiRiquadri(url) { return web(url) ? Riquadri.testiPer(riquadri, url) : []; }

// Il sito di una pagina come entra in un elenco: quello registrabile, mai l'host intero.
function sitoDi(url) { return web(url) ? Sito.sitoDi(url) || '' : ''; }

// `cambia(security)` riceve le impostazioni di adesso e torna il pezzo da scrivere, o null se non c'è niente da fare.
async function scrivi(cambia) {
  const Storage = globalThis.SN_STORAGE;
  const s = await Storage.getSettings();
  const pezzo = cambia((s && s.security) || {});
  if (!pezzo) return false;
  await require('./impostazioniEffettive').applySettingsUpdate({ security: pezzo });
  return true;
}

// `copre(url, voci)`: le voci che valgono per `url`, con la regola di chi usa l'elenco. Pubblicità e finestre valgono per
// il sito intero; la lista dei bloccati per il nome e i suoi sottodomini (#1813.1: m.sito.it in lista non ferma www).
const perSito = (url, voci) => voci.filter((x) => Sito.voceSalvata(url, [x]));
const ELENCHI = {
  pubblicita: { leggi: (sec) => elenco(sec.adblock && sec.adblock.eccezioni), pezzo: (v) => ({ adblock: { eccezioni: v } }), copre: perSito },
  popup: { leggi: (sec) => elenco(sec.popupConsentiti), pezzo: (v) => ({ popupConsentiti: v }), copre: perSito },
  bloccati: {
    leggi: (sec) => elenco(sec.siteBlock && sec.siteBlock.blacklist),
    pezzo: (v) => ({ siteBlock: { blacklist: v } }),
    copre: (url, voci) => require('./siteBlock').vociCheBloccano(url, voci),
  },
};

// La voce che si scriverebbe per `url` vale per `url`? Un indirizzo numerico o un nome senza punto la lista dei bloccati
// non lo sa fermare (#1813.2): niente voce che promette un blocco, e niente doppioni a ogni clic.
function puoEntrare(chi, url) {
  const dove = ELENCHI[chi];
  const sito = sitoDi(url);
  return !!(dove && sito && dove.copre(url, [sito]).length);
}

// La pagina `url` è già nell'elenco `chi`? La stessa domanda che si fa chi scrive.
async function inElenco(chi, url) {
  const dove = ELENCHI[chi];
  if (!dove || !web(url)) return false;
  const s = await globalThis.SN_STORAGE.getSettings();
  return dove.copre(url, dove.leggi((s && s.security) || {})).length > 0;
}

// Aggiunge o toglie il sito della pagina `url` dall'elenco `chi` ('pubblicita' | 'popup' | 'bloccati'). Torna il sito
// ('' se la pagina non ne ha uno), se l'elenco è cambiato e, `fuori`, se la voce non varrebbe per la pagina.
async function sitoInElenco(chi, url, dentro) {
  const sito = sitoDi(url);
  if (!sito) return { sito: '', cambiata: false };
  const dove = ELENCHI[chi];
  if (!dove) return { sito: '', cambiata: false };
  if (dentro && !puoEntrare(chi, url)) return { sito, cambiata: false, fuori: true };
  const cambiata = await scrivi((sec) => {
    const ora = dove.leggi(sec);
    // Una voce più larga già in elenco (sito.it per www.sito.it) vale per la stessa pagina: si toglie anche lei.
    const c = dove.copre(url, ora);
    if (dentro && c.length) return null;
    if (!dentro && !c.length) return null;
    return dove.pezzo(dentro ? ora.concat(sito) : ora.filter((x) => !c.includes(x)));
  });
  return { sito, cambiata };
}

// «Riaccendi» sull'avviso di un sito messo in lista col blocco dei siti spento.
async function bloccoDeiSiti(acceso) {
  return scrivi((sec) => (!(sec.siteBlock && sec.siteBlock.enabled === false) === !!acceso ? null : { siteBlock: { enabled: !!acceso } }));
}

async function togliRiquadro(voce) {
  return scrivi((sec) => {
    const ora = elenco(sec.riquadriNascosti);
    return ora.includes(voce) ? { riquadriNascosti: ora.filter((x) => x !== voce) } : null;
  });
}

async function nascondiRiquadro(url, selettore, nota) {
  const voce = Riquadri.voce(url, selettore, nota);
  if (!voce) return false;
  const nuova = Riquadri.leggi(voce);
  await scrivi((sec) => {
    const ora = elenco(sec.riquadriNascosti);
    const gia = ora.some((x) => { const r = Riquadri.leggi(x); return r && r.sito === nuova.sito && r.selettore === nuova.selettore; });
    return gia ? null : { riquadriNascosti: ora.concat(voce) };
  });
  return true;
}

module.exports = {
  configureFromSettings, pubblicitaConsentita, popupConsentito, cssRiquadri, testiRiquadri, sitoDi, inElenco, sitoInElenco, nascondiRiquadro,
  togliRiquadro, bloccoDeiSiti, puoEntrare,
};

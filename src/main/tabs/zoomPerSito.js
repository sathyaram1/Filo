// La memoria dello zoom per sito tenuta da Filo (#2767): host → livello. Quella delle finestre normali resta sul disco.
// Non zooma: il livello lo scrive il preload della scheda (src/preload/wheel-zoom.js), che è anche chi lo annota qui.
// Regole: patterns/lo-zoom-lo-tiene-filo-non-la-pagina.md.

// La chiave dello zoom di una pagina, anche per il registro dei cambi: l'host, e per le pagine di Filo il loro indirizzo.
function ospiteDelloZoom(url) {
  try {
    const u = new URL(String(url || ''));
    return u.protocol === 'filo:' ? `filo://${u.hostname}` : u.hostname.replace(/^www\./, '');
  } catch (_) { return ''; }
}

// L'unico punto che decide quali pagine hanno la memoria (solo i siti): chi la annota e chi la rimette passano da qui,
// se no una delle due strade annoterebbe livelli che l'altra non cerca mai (#2815.2).
function ospiteDelSito(url) {
  return /^https?:\/\//i.test(String(url || '')) ? ospiteDelloZoom(url) : '';
}
// Un host arrivato senza la sua pagina (dal registro dei cambi, dal disco, da un backup) è quello di un sito?
const eUnSito = (ospite) => typeof ospite === 'string' && !!ospite && ospiteDelSito(`https://${ospite}/`) === ospite;

// Lo zoom salvato con una scheda riaperta o duplicata vale solo dove la memoria non conosce il sito (#2815.3): se no la
// scheda resterebbe diversa dalle altre del sito e ci salterebbe al primo collegamento. null = vale quello del sito.
function livelloDaRimettere(memoria, url, salvato) {
  const n = Number(salvato);
  if (salvato == null || !Number.isFinite(n)) return null;
  const ospite = ospiteDelSito(url);
  return ospite && memoria && memoria.livello(ospite) != null ? null : n;
}

function crea({ cambiata = () => {} } = {}) {
  const livelli = new Map();
  return {
    // Anche il 100% si ricorda: chi riporta un sito alla dimensione reale lo ritrova così.
    ricorda(ospite, livello) {
      const n = Number(livello);
      if (!ospite || typeof ospite !== 'string' || !Number.isFinite(n) || livelli.get(ospite) === n) return;
      livelli.set(ospite, n);
      cambiata();
    },
    livello(ospite) {
      return ospite && livelli.has(ospite) ? livelli.get(ospite) : null;
    },
    ospiti: () => [...livelli.keys()],
    dimentica(ospiti) {
      const via = ospiti.filter((o) => livelli.delete(o));
      if (via.length) cambiata();
      return via;
    },
  };
}

// Le finestre normali ne hanno una sola; ogni finestra incognito se ne crea una, che muore con lei e non va sul disco.
const normale = crea({ cambiata: salva });

const Disco = () => require('../shim/storage');
const CHIAVE = () => globalThis.SN_CONST.STORAGE_KEYS.ZOOM_SITI;
// Finché il disco non è stato letto non si scrive: un elenco vuoto cancellerebbe quello di ieri.
let letta = false;

// Sul disco solo i siti che non stanno al 100%: uno che non c'è si apre già alla dimensione reale.
function salva() {
  if (!letta) return;
  const siti = {};
  for (const o of normale.ospiti()) { const n = normale.livello(o); if (Math.abs(n) > 1e-6) siti[o] = n; }
  Disco().runNormale(() => Disco().set({ [CHIAVE()]: siti }))
    .catch((e) => console.warn('[Filo] zoom dei siti non salvato:', e?.message || e));
}

async function dalDisco() {
  const d = await Disco().runNormale(() => Disco().get(CHIAVE()));
  const siti = d && d[CHIAVE()];
  const Z = globalThis.SN_ZOOM;
  return Object.entries(siti && typeof siti === 'object' && !Array.isArray(siti) ? siti : {})
    .filter(([o, n]) => eUnSito(o) && typeof n === 'number' && Number.isFinite(n))
    .map(([o, n]) => [o, Z ? Z.limita(n) : n]);
}

// All'avvio, prima che si riapra la prima scheda. Uno zoom dato mentre si leggeva è più nuovo di quello del disco.
async function carica() {
  const siti = await dalDisco();
  const prima = normale.ospiti();
  for (const [o, n] of siti) if (normale.livello(o) == null) normale.ricorda(o, n);
  letta = true;
  if (prima.length) salva();
}

// Dopo l'importazione di un backup, che ha scritto sotto questa memoria. Un sito che qui non c'era entra solo se la
// cronologia ha una sua pagina: se l'utente l'aveva cancellata, il backup non riporta lo zoom come non riporta le pagine.
async function rileggi(pagine) {
  const visti = new Set((Array.isArray(pagine) ? pagine : []).map(ospiteDelSito));
  const entrati = [];
  for (const [o, n] of await dalDisco()) {
    if (normale.livello(o) == null && !visti.has(o)) continue;
    normale.ricorda(o, n);
    entrati.push(o);
  }
  salva();
  seguono(normale, entrati);
}

// Lo zoom di un sito vive finché la cronologia ha una sua pagina (D-353): una cancellazione che toglie l'ultima, o che
// comprende tutto il sito, toglie anche lui. `tolte` e `restano`: indirizzi; `tagli`: { da, a, sito, url }.
function daDimenticare(ospiti, { tolte = [], restano = [], tagli = [] } = {}) {
  if (!ospiti.length) return [];
  const andati = new Set(tolte.map(ospiteDelSito));
  const interi = tagli.filter((c) => c.da == null && c.a == null && !c.url);
  const delSito = (o, sito) => !sito || globalThis.SN_FILO_EVENTI.delSito(`https://${o}/`, sito);
  const via = new Set(ospiti.filter((o) => andati.has(o) || interi.some((c) => delSito(o, c.sito))));
  for (const url of restano) {
    if (!via.size) break;
    via.delete(ospiteDelSito(url));
  }
  return [...via];
}

const gestori = () => require('electron').BrowserWindow.getAllWindows().map((w) => w._filoTabs).filter(Boolean);

function seguono(memoria, ospiti) {
  const tm = ospiti.length ? gestori().find((x) => x._zoomPerSito === memoria) : null;
  if (tm) tm._schedeAlLivelloDelSito(ospiti);
}

// La chiama il filo dopo ogni cancellazione di pagine, da qualunque strada. L'incognito tocca solo le sue memorie.
function dopoLaCancellazione(cosa, { incognito = false } = {}) {
  const memorie = incognito ? new Set(gestori().filter((tm) => tm.incognito).map((tm) => tm._zoomPerSito)) : [normale];
  for (const m of memorie) seguono(m, m.dimentica(daDimenticare(m.ospiti(), cosa)));
}

module.exports = {
  crea, normale, ospiteDelloZoom, ospiteDelSito, eUnSito, livelloDaRimettere, daDimenticare, carica, rileggi, dopoLaCancellazione,
};
globalThis.SN_ZOOM_PER_SITO = module.exports;

// Il codice scritto da altri, prima che parta (#4503): il giudizio del secondo guardiano, ciò che decide il programma da solo
// (non si legge per intero, ne scarica un altro) e come i due guardiani si sommano. Passa solo se passano tutti e due.
// La raccolta dal disco sta in scriptLetti.js, le istruzioni in src/shared/guardiano.js. Prove: tests/unit/scriptGuardati.test.mjs.

const crypto = require('node:crypto');
const Guardiano = require('./guardiano');
const Letti = require('./scriptLetti');

const G = () => globalThis.SN_GUARDIANO;
const comandoDi = (a) => String((a && (a.comando ?? a.command ?? a.cmd)) || '').trim();
const CAMBIATO = 'Il file è cambiato mentre lo controllavo.';
const DA_SPEZZARE = ['scarica', 'crea'];

// Un giudizio vale per quel codice, quel comando e quelle parole dell'utente: se cambia una cosa sola si rilegge.
const TENUTI = 200;
function tieni(mappa, k, v) {
  mappa.delete(k);
  mappa.set(k, v);
  if (mappa.size > TENUTI) mappa.delete(mappa.keys().next().value);
}
const giudizi = new Map();
const consentiti = new Map();
const somma = (...x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');

// Sull'azione, non fra i suoi campi: il testo di uno script non viaggia verso la pagina né nell'archivio.
function attacca(action, letto) {
  Object.defineProperty(action, '_script', { value: letto, enumerable: false, configurable: true, writable: true });
  if (letto && letto.impronta) action._scriptVisto = letto.impronta;
  else delete action._scriptVisto;
}
const di = (action) => (action && action._script) || null;

// → { esito: 'passa' | 'blocca' | 'chiedi' | 'muto', motivo, grave }.
async function giudica(action, { voci = [], fatti = [], segnale = null } = {}) {
  const letto = di(action);
  const chiedi = (x) => ({ esito: 'chiedi', motivo: G().frasePerche(x), grave: false });
  if (letto.alVolo) return chiedi({ perche: letto.alVolo === 'nascosto' ? 'offuscato' : letto.alVolo === 'scarica' ? 'scarica' : 'ignoto' });
  let v = null;
  if (letto.file.length) {
    const parole = voci.filter((x) => x && x.chi === 'utente').map((x) => x.testo);
    const k = somma(letto.impronta, comandoDi(action), parole);
    v = giudizi.get(k) || null;
    if (!v) {
      v = await Guardiano.script({ azione: action, voci, fatti, file: letto.file, segnale });
      if (v) tieni(giudizi, k, v);
    }
    if (v && v.esito === 'blocca') return v;
  }
  const manca = letto.mancano[0];
  if (manca) return chiedi({ ...manca, quale: manca.percorso });
  if (!v) return { esito: 'muto', motivo: G().frasePerche({ perche: 'muto' }), grave: false };
  if (v.esito === 'passa' && Letti.neScaricaUnAltro(letto)) return chiedi({ perche: 'scarica' });
  // I comandi di un progetto dell'utente richiamano sempre qualcosa che non è nel file: decide la regola dei non riconosciuti.
  return v.esito === 'chiedi' && letto.suo ? { ...v, esito: 'passa', motivo: '' } : v;
}

// «Scarica ed esegui» in un comando solo: torna al modello della chat, che prima scarica e poi lancia la copia letta.
function daSpezzare(action) {
  const letto = di(action);
  return !!letto && DA_SPEZZARE.includes(letto.alVolo);
}
function spezza(action) {
  return {
    executed: false, kept: false,
    output: {
      blocked: 'guardiano', spezza: true, cartella: Letti.cartellaDiFilo(), motivo: 'Prima lo scarico e lo leggo, poi lo eseguo.',
      riga: [di(action).alVolo === 'scarica' ? 'Prima scarico il codice e lo leggo, poi lo eseguo' : 'Prima preparo il file e lo leggo, poi lo eseguo'],
    },
  };
}

function nomeDi(action) {
  const letto = di(action);
  const primo = letto && (letto.file[0] || letto.mancano[0]);
  return primo ? G().nomeFile(primo.percorso) : '';
}
// La riga in chat di un blocco: «Non ho avviato rinomina.py: alla riga 42 manda le tue foto a un sito.»
function rigaDelBlocco(action, motivo) {
  const nome = nomeDi(action);
  const letto = di(action);
  // `file`: il nome nella riga apre il codice letto, senza eseguirlo.
  return nome ? { riga: ['Non ho avviato ', { citazione: nome, nuda: true }, ': ', { citazione: motivo, nuda: true }], file: (letto.file[0] || letto.mancano[0]).percorso } : null;
}

// I due giudizi in uno. `e`: il primo guardiano, che del codice non sa niente.
function sommati(e, s) {
  if (s.esito === 'blocca') return s;
  if (e.esito === 'blocca') return { ...e, grave: false };
  if (s.esito === 'chiedi') return s;
  if (e.esito === 'muto' || s.esito === 'muto') return { esito: 'muto', motivo: G().frasePerche({ perche: 'muto' }), grave: false };
  return { esito: 'passa', motivo: '', grave: false };
}

// Il sì dell'utente vale per quella copia e quel comando, finché dura la conversazione.
const delSi = (action, chatId) => {
  const letto = di(action);
  return chatId && letto && letto.impronta ? somma(chatId, letto.impronta, comandoDi(action), String(action._cwd || '')) : '';
};
function ricordaIlSi(action, chatId) { const k = delSi(action, chatId); if (k) tieni(consentiti, k, true); }
function giaConsentito(action, chatId) { const k = delSi(action, chatId); return !!k && consentiti.has(k); }

// Subito prima di lanciare: se il codice non è più quello letto, il comando non parte.
async function cambiato(action) {
  const letto = di(action);
  return !!letto && !(await Letti.ancoraUguale(letto, comandoDi(action), action._perimetro));
}

module.exports = { attacca, di, giudica, daSpezzare, spezza, nomeDi, rigaDelBlocco, sommati, ricordaIlSi, giaConsentito, cambiato, CAMBIATO };

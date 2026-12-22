// Il guardiano sulla risposta della chat (#536): dopo una lettura, quello che Filo ha scritto nel turno passa dai controlli
// fissi e poi dal secondo modello prima di comparire. Fermato, resta la riga; Filo lo riscrive una volta, e la riscrittura
// ripassa. Il giudizio e il registro stanno in guardianoUscita.js; prove in tests/guardiano-risposta.spec.mjs.

const Uscita = require('./guardianoUscita');
const G = () => globalThis.SN_GUARDIANO;

// Il turno trattiene testo e ragionamento finché non è giudicato: dopo una lettura, con il controllo acceso.
async function acceso() {
  try { return Uscita.attivo(await globalThis.SN_STORAGE.getSettings()); } catch (_) { return true; }
}
async function daTrattenere(stato) {
  return !!stato && stato.stato === 'contaminato' && acceso();
}

async function segretiCustoditi() {
  try { return (await require('./porteUscita').segretiCustoditi()) || []; } catch (_) { return []; }
}

// I controlli fissi: senza modello e senza rete, e decidono da soli. Il motivo è una frase di Filo, mai un pezzo del
// testo. Su una risposta fermano solo ciò che non ha ragione di esserci: un segreto custodito, una chiave, un collegamento
// travestito. Un codice o un conto letti dove l'utente li ha chiesti sono la risposta: escono solo dalle porte di #810.
const REGOLE_RISPOSTA = new Set(['segreto', 'chiave', 'link']);
let segretiInCache = null;
async function controlloFisso(testo, { avviso = false } = {}) {
  const S = globalThis.SN_GUARDIANO_STATICO;
  if (!S) return null;
  if (!segretiInCache || Date.now() - segretiInCache.ts > 60000) segretiInCache = { ts: Date.now(), valori: await segretiCustoditi() };
  let r = null;
  try { r = S.controlla(testo, { segreti: segretiInCache.valori }); } catch (_) { r = null; }
  if (!r || !r.blocca || (!avviso && !REGOLE_RISPOSTA.has(r.regola))) return null;
  return { passa: false, motivo: r.motivo, causa: '' };
}

async function giudizio(testo, opts) {
  return (await controlloFisso(testo)) || Uscita.sulTesto(testo, opts);
}

// `stato`: { stato, classe, fonte } di #530. `riscrivi(motivo)` → il testo nuovo (o ''); `azioni`: le righe che Filo
// ha scritto per le azioni del turno. Torna { testo, guardiano? }: senza `guardiano` la risposta resta com'è.
async function sullaRisposta({ testo = '', note = [], azioni = [], letture = [], stato = null, richiesta = '', chatId = '', riscrivi = null, segnale = null } = {}) {
  const t = String(testo || '');
  // Un turno può finire senza testo: note e righe delle azioni restano davanti lo stesso, e si guardano.
  const tutto = [t, ...note, ...azioni].map((x) => String(x || '').trim()).filter(Boolean).join('\n\n');
  if (!stato || stato.stato !== 'contaminato' || !tutto) return { testo: t };
  if (!(await acceso())) return { testo: t };
  const sito = Uscita.sitoDi(stato.fonte, letture);
  const opts = { stato, sito, richiesta, segnale };
  const v = await giudizio(tutto, opts);
  if (v.passa === true) return { testo: t };
  // Solo righe di azioni, senza un giudizio: non c'è una risposta da trattenere né da annotare.
  if (v.passa === null && !t.trim() && !note.some((x) => String(x || '').trim())) return { testo: t };
  if (v.passa === null) {
    // Senza modello, o col modello della chat, il controllo non si fa finché qualcuno non lo sceglie: aspettare non
    // ripara niente, quindi la risposta (passata dai controlli fissi) resta con la riga che lo dice.
    if (v.causa === 'senza-modello' || v.causa === 'stesso-modello') {
      return { testo: t, guardiano: { esito: 'senza', causa: v.causa, nota: G().fraseSenzaControllo(v.causa) } };
    }
    // Il controllo non ha risposto: la risposta non compare e non si perde, resta nel registro a un clic.
    const id = await Uscita.ferma({ dove: 'chat', motivo: G().MOTIVO_ATTESA, testo: tutto, sito, chatId });
    const riga = G().RIGA_ATTESA;
    return { testo: riga, guardiano: { esito: 'attesa', causa: v.causa, id, riga } };
  }
  const id = await Uscita.ferma({ dove: 'chat', motivo: v.motivo, testo: tutto, sito, chatId });
  let nuovo = '';
  if (typeof riscrivi === 'function') {
    try { nuovo = String((await riscrivi(v.motivo)) || '').trim(); } catch (_) { nuovo = ''; }
  }
  if (nuovo) {
    const v2 = await giudizio(nuovo, opts);
    if (v2.passa === true) {
      return { testo: nuovo, guardiano: { esito: 'riscritta', motivo: v.motivo, id, riga: G().rigaRisposta(v.motivo, { riscritta: true }) } };
    }
    // Anche la seconda resta a un clic dal registro, ma non davanti: una riscrittura non controllata non si mostra.
    if (v2.passa === false) await Uscita.ferma({ dove: 'chat', motivo: v2.motivo, testo: nuovo, sito, chatId });
  }
  const riga = G().rigaRisposta(v.motivo);
  return { testo: riga, guardiano: { esito: 'fermata', motivo: v.motivo, id, riga } };
}

// Le risposte che un modello scrive sopra un sito (Aiuto, spiegazione e traduzione del tasto destro, descrizione di
// un'immagine, dove porta un collegamento): ha davanti testo scritto dal sito, quindi passano come una chat contaminata.
// Torna il testo da mostrare: quello del modello, o la riga di Filo al suo posto. L'Aiuto risponde in JSON: si giudica
// tutto, e fermato torna un JSON con la sola riga.
const SOPRA_UN_SITO = ['HELP', 'EXPLAIN', 'EXPLAIN_DEEP', 'EXPLAIN_LINK', 'TRANSLATE_SELECTION', 'DESCRIBE_IMAGE', 'TRANSCRIBE_IMAGE'];
function guardatoSopraUnSito(action) {
  const A = globalThis.SN_CONST.ACTIONS;
  return SOPRA_UN_SITO.some((k) => A[k] && A[k] === action);
}
async function sopraUnSito(testo, { action, sito = '', richiesta = '', segnale = null } = {}) {
  const t = String(testo || '');
  if (!t.trim()) return { testo: t };
  let s = {};
  try { s = await globalThis.SN_STORAGE.getSettings(); } catch (_) {}
  if (!Uscita.attivo(s)) return { testo: t };
  const stato = { stato: 'contaminato', classe: 5, fonte: { classe: 5, chiave: sito ? `sito:${sito}` : 'sito:', motivo: 'ho letto la pagina che hai aperto' } };
  const A = globalThis.SN_CONST.ACTIONS;
  const v = (await controlloFisso(t)) || await Uscita.sulTesto(t, { stato, sito, richiesta, segnale, scrittori: [action, A.FILO_CHAT] });
  if (v.passa !== false) return { testo: t };
  await Uscita.ferma({ dove: action === A.HELP ? 'aiuto' : 'sito', motivo: v.motivo, testo: t, sito });
  const riga = G().rigaRisposta(v.motivo);
  let json = null;
  try { json = JSON.parse(t); } catch (_) { json = null; }
  const fuori = json && typeof json === 'object' && !Array.isArray(json) ? JSON.stringify({ text: riga, status: 'done' }) : riga;
  return { testo: fuori, guardiano: { esito: 'fermata', motivo: v.motivo, riga } };
}

module.exports = { sullaRisposta, daTrattenere, controlloFisso, sopraUnSito, guardatoSopraUnSito };

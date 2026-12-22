// Il guardiano sulla risposta della chat (#536): dopo una lettura, quello che Filo ha scritto nel turno passa dai controlli
// fissi e poi dal secondo modello prima di comparire. Fermato, resta la riga; Filo lo riscrive una volta, e la riscrittura
// ripassa. Il giudizio e il registro stanno in guardianoUscita.js; prove in tests/guardiano-risposta.spec.mjs.

const Uscita = require('./guardianoUscita');
const { daPaginaNonDiFilo } = require('./handlers/origine');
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
const letturaDelSito = (sito) => ({ stato: 'contaminato', classe: 5, fonte: { classe: 5, chiave: `sito:${sito}`, motivo: 'ho letto la pagina che hai aperto' } });
// `stato`: quello di #530 quando non è un sito (l'Aiuto dell'Editor); `ragionamento`: quello trattenuto, si giudica insieme.
async function sopraUnSito(testo, { action, sito = '', richiesta = '', segnale = null, stato = null, ragionamento = '' } = {}) {
  const t = String(testo || '');
  const st = stato || letturaDelSito(sito);
  if (!t.trim() || st.stato !== 'contaminato' || !(await acceso())) return { testo: t };
  const A = globalThis.SN_CONST.ACTIONS;
  const tutto = [t, String(ragionamento || '').trim()].filter(Boolean).join('\n\n');
  const v = (await controlloFisso(tutto)) || await Uscita.sulTesto(tutto, { stato: st, sito, richiesta, segnale, scrittori: [action, A.FILO_CHAT] });
  if (v.passa === true) return { testo: t };
  if (v.passa === null && ['senza-modello', 'stesso-modello'].includes(v.causa)) {
    // Solo la conversazione dell'Aiuto ha dove scrivere la nota: nel menu del tasto destro sarebbe una riga a ogni parola.
    return { testo: t, guardiano: { esito: 'senza', causa: v.causa, ...(action === A.HELP ? { nota: G().fraseSenzaControllo(v.causa) } : {}) } };
  }
  const attesa = v.passa === null;
  const motivo = attesa ? G().MOTIVO_ATTESA : v.motivo;
  // Un turno fermato dall'utente non aspetta nessun giudizio: niente da registrare.
  if (!(attesa && segnale && segnale.aborted)) await Uscita.ferma({ dove: action === A.HELP ? 'aiuto' : 'sito', motivo, testo: tutto, sito });
  const riga = attesa ? G().RIGA_ATTESA_SICUREZZA : G().rigaRisposta(motivo);
  let json = null;
  try { json = JSON.parse(t); } catch (_) { json = null; }
  const fuori = json && typeof json === 'object' && !Array.isArray(json) ? JSON.stringify({ text: riga, status: 'done' }) : riga;
  return { testo: fuori, guardiano: { esito: attesa ? 'attesa' : 'fermata', motivo, riga } };
}

function sitoDelMittente(sender) {
  if (!daPaginaNonDiFilo(sender)) return '';
  try { return new URL(String((sender.tab && sender.tab.url) || sender.url || '')).hostname; } catch (_) { return ''; }
}
// Lo stato di #530 di una risposta di `AI_REQUEST`, o null se non si guarda. Sopra un sito il sito è già una lettura;
// nell'Editor l'Aiuto è la chat del documento, che pesa come il file dell'editor letto dalla chat della home.
async function statoDi(action, sender, payload) {
  if (!guardatoSopraUnSito(action)) return null;
  if (daPaginaNonDiFilo(sender)) return letturaDelSito(sitoDelMittente(sender));
  if (action !== globalThis.SN_CONST.ACTIONS.HELP) return null;
  const p = payload && typeof payload === 'object' ? payload : {};
  const conSchede = [p, ...(Array.isArray(p.history) ? p.history : [])].some((m) => m && Array.isArray(m.schede) && m.schede.length);
  const fontiLette = [
    ...(p.documento ? [{ classe: 2, campo: 'file', chiave: 'editor:', motivo: 'ho letto un file dell\'editor' }] : []),
    ...(conSchede ? [{ classe: 5, campo: 'web', chiave: 'sito:', motivo: 'ho letto una scheda che hai messo nel messaggio' }] : []),
  ];
  const st = await require('./autonomiaFonti').statoLettoDelCompito(sender, { fontiLette, assistente: true });
  return st && st.stato === 'contaminato' ? st : null;
}

// Le stesse risposte quando arrivano a pezzi (`ai-stream:start`): i pezzi aspettano e escono insieme, dopo il giudizio.
// null: niente da trattenere. `chiudi` va chiamata anche dopo un errore, o la parte arrivata si perde.
async function trattieniPezzi({ action, sender, payload, segnale = null, manda }) {
  const stato = await statoDi(action, sender, payload);
  if (!stato || !(await acceso())) return null;
  let testo = '';
  const domande = payload && Array.isArray(payload.messages) ? payload.messages.filter((m) => m && m.role === 'user' && typeof m.content === 'string') : [];
  const richiesta = domande.length > 1 ? domande[domande.length - 1].content.slice(0, 600) : '';
  return {
    pezzo: (d) => { testo += String(d || ''); },
    daCapo: () => { testo = ''; },
    async chiudi() {
      if (!testo || (segnale && segnale.aborted)) return;
      const g = await sopraUnSito(testo, { action, sito: sitoDelMittente(sender), richiesta, segnale, stato });
      testo = '';
      if (!(segnale && segnale.aborted)) manda(g.testo);
    },
  };
}

// Il messaggio con cui Filo parla per primo nella home nasce da titoli, avvisi e conversazioni: lo stesso giudizio. Nessuno
// lo aspetta, quindi senza risposta non compare. Torna { passa, messaggio? } (`messaggio`: la riga al posto suo).
async function sulMessaggioDellaHome({ messaggio = '', suggerimenti = [] } = {}) {
  const tutto = [messaggio, ...suggerimenti.map((s) => `${(s && s.text) || ''} ${(s && s.action && s.action.url) || ''}`)].map((x) => String(x || '').trim()).filter(Boolean).join('\n\n');
  if (!tutto || !(await acceso())) return { passa: true };
  const stato = { stato: 'contaminato', classe: 5, fonte: { classe: 5, chiave: 'home:letture', motivo: 'ho letto titoli, avvisi e conversazioni' } };
  const v = (await controlloFisso(tutto)) || await Uscita.sulTesto(tutto, { stato, scrittori: [globalThis.SN_CONST.ACTIONS.FILO_DASHBOARD] });
  if (v.passa === true || (v.passa === null && v.causa !== 'muto')) return { passa: true };
  await Uscita.ferma({ dove: 'home', motivo: v.passa === null ? G().MOTIVO_ATTESA : v.motivo, testo: tutto });
  return { passa: false, pagina: Uscita.PAGINA_FERMATI, messaggio: v.passa === null ? '' : `Ho fermato un messaggio che stavo per scriverti: ${v.motivo}. Lo trovi in Sicurezza, sotto «Fermati dal secondo controllo».` };
}

module.exports = {
  sullaRisposta, daTrattenere, controlloFisso, sopraUnSito, guardatoSopraUnSito, statoDi, sitoDelMittente, trattieniPezzi, sulMessaggioDellaHome,
};

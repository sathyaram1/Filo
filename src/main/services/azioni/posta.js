// La posta dalla scheda di Gmail, i mittenti e i siti fidati (#534). La pagina la guida ../postaGmail.js, gli elenchi li
// tiene ../fiduciaStore.js; costi e conferme stanno nel registro (src/shared/actionLevelsPosta.js).

'use strict';

const Schede = require('../schedeAperte');
const Posta = require('../postaGmail');
const Fiducia = require('../fiduciaStore');
const { broadcastToFiloPages } = require('../broadcast');
const { winOf } = require('../handlersComuni');

const { MSG } = globalThis.SN_MSG;
const F = () => globalThis.SN_FIDUCIA;

// Quello che torna viaggia con la chat (archivio, turni dopo): il tetto è quello che il modello legge.
const MAX_TESTO_MAIL = 20000;
const MAX_MAIL = 60;

const LAVORI = {
  POSTA_ELENCO: (win) => Posta.elenco(win),
  POSTA_CERCA: (win, a) => Posta.cerca(win, { query: a.query ?? a.q ?? a.testo }),
  POSTA_LEGGI: (win, a) => Posta.leggiMessaggio(win, { numero: a.numero ?? a.n, cerca: a.parole ?? a.cerca ?? '' }),
  POSTA_BOZZA: (win, a) => Posta.bozza(win, {
    a: a.a ?? a.destinatario ?? a.to, oggetto: a.oggetto ?? a.subject, testo: a.testo ?? a.text ?? a.corpo,
    rispondi: a.rispondi ?? a.risposta, tutti: a.tutti === true,
  }),
};

// Il perché di un no nella riga della chat; la frase lunga la riceve il modello (../postaPerModello.js).
const MOTIVI = {
  spento: Schede.SPENTA, 'nessuna-scheda': 'nessuna scheda di Gmail aperta',
  accesso: 'Gmail chiede di entrare', 'non-pronta': 'la pagina non era pronta', uscita: 'la pagina è cambiata',
  chiusa: 'la scheda è stata chiusa', pagina: 'la pagina non ha risposto', 'non-trovato': 'non trovato',
  'elenco-perso': 'elenco da rileggere', quale: 'messaggio non indicato', 'non-aperta': 'il messaggio non si è aperto',
  vuota: 'ricerca vuota', 'nessuna-ricerca': 'casella di ricerca non trovata', 'testo-vuoto': 'testo vuoto',
  'manca-destinatario': 'manca il destinatario', 'nessun-destinatario': 'campo destinatario non trovato',
  'rispondi-mancante': 'pulsante Rispondi non trovato', 'scrivi-mancante': 'pulsante Scrivi non trovato',
  'bozza-non-aperta': 'la bozza non si è aperta', 'bozza-non-scritta': 'testo non scritto',
};

async function azionePosta(action, { sender }) {
  const type = String(action.type || '').toUpperCase();
  let out = null;
  try { out = await LAVORI[type](winOf(sender), action); } catch (e) {
    out = { ok: false, errore: 'pagina', dettaglio: String((e && e.message) || e).slice(0, 200) };
  }
  out = out && typeof out === 'object' ? out : { errore: 'pagina', ok: false };
  if (out.ok !== true && MOTIVI[out.errore]) out.dettaglio = MOTIVI[out.errore];
  if (Array.isArray(out.messaggi)) {
    out.messaggiTotali = out.messaggi.length;
    out.messaggi = out.messaggi.slice(-MAX_MAIL).map((m) => (m && typeof m.testo === 'string' && m.testo.length > MAX_TESTO_MAIL
      ? { ...m, testo: m.testo.slice(0, MAX_TESTO_MAIL), troncato: true } : m));
  }
  // La classe della lettura è quella del mittente peggiore: un fidato non copre uno sconosciuto nella stessa pagina.
  const peggiore = F().peggiore([...(out.messaggi || []), ...(out.righe || [])].map((x) => x && x.fonte));
  if (peggiore) out.fonte = peggiore;
  if (Array.isArray(out.fidatiNuovi) && out.fidatiNuovi.length) broadcastToFiloPages({ type: MSG.FIDUCIA_CAMBIATA });
  // La bozza pronta è un risultato su cui l'utente agisce (la va a rileggere): in chat è un bottone.
  return { executed: out.ok === true, kept: type === 'POSTA_BOZZA' && out.ok === true, output: out };
}

// La memoria del giro in sottofondo (#535): non apre la scheda, e risponde anche a giro spento.
const MAX_FONTI = 60;
async function azioneMemoria(action) {
  const Archivio = require('../postaArchivio');
  const query = String(action.query ?? '').trim();
  const [voci, nonLette] = await Promise.all([Archivio.voci(), Archivio.nonLette()]);
  const g = require('../postaGiro').stato();
  const output = {
    ok: true, memoria: true, query, totale: voci.length, nonLette: nonLette.length,
    inCorso: g.cercando || !!(g.coda && !g.coda.finito), testo: globalThis.SN_POSTA_MEMORIA.sezioneChat(voci, { domanda: query }),
  };
  // Solo se tutte le mail in vista sono di fidati la lettura è di un fidato.
  const inVista = [...globalThis.SN_POSTA_MEMORIA.cerca(voci, query), ...voci.slice(0, MAX_FONTI)];
  if (voci.length) output.fonte = voci.length > MAX_FONTI ? SCONOSCIUTA : F().peggiore(inVista.map((v) => v.fonte || SCONOSCIUTA));
  return { executed: true, kept: false, output };
}
const SCONOSCIUTA = Object.freeze({ classe: 5, campo: 'posta', chiave: 'posta:?', motivo: 'ho letto la memoria della posta' });

async function azioneVecchie() {
  const r = await require('../postaGiro').vecchie();
  return { executed: r.ok, kept: r.ok, output: r.ok ? { ok: true, finite: !!r.finite } : { ok: false, errore: 'giro', dettaglio: r.error } };
}

async function azioneElencaFidati(action) {
  const v = await Fiducia.vista();
  return { executed: true, kept: false, output: { ok: true, mittenti: v.mittenti, siti: v.siti } };
}

async function azioneSegna(action) {
  const r = await Fiducia.aggiungi({ [action._tipo]: action._voce, via: 'chat' });
  if (r.errore) return { executed: false, kept: false, output: { error: r.errore } };
  return { executed: true, kept: false, output: { ok: true, voce: r.voce, tipo: action._tipo, gia: !r.aggiunto } };
}

async function azioneTogli(action) {
  const r = await Fiducia.togli({ [action._tipo]: action._voce });
  return { executed: r.tolto, kept: false, output: { ok: r.tolto, voce: r.voce, tipo: action._tipo, ...(r.tolto ? {} : { error: 'non era fra i fidati' }) } };
}

// Spenta nelle Preferenze, si ferma prima della domanda: non si chiede un OK per una cosa che poi non parte.
async function seSpenta() {
  return (await Schede.abilitata()) ? null : { executed: false, kept: false, output: { ok: false, errore: 'spento', dettaglio: Schede.SPENTA } };
}

// Cosa si segna come fidato lo legge il main; di un sito di molti autori la domanda dice perché lo sconsiglia.
async function preparaFidato(action, { sender, confirmed, type }) {
  const mittente = action.mittente ?? action.indirizzo ?? action.email;
  const sito = action.sito ?? action.dominio;
  delete action._sconsiglio;
  action._tipo = '';
  action._voce = '';
  if (mittente != null && String(mittente).trim()) { action._tipo = 'mittente'; action._voce = F().indirizzo(mittente); }
  else if (sito != null && String(sito).trim()) { action._tipo = 'sito'; action._voce = F().sito(sito); }
  if (!action._voce) {
    const error = action._tipo === 'mittente'
      ? 'non è un indirizzo email: un mittente si riconosce dal suo indirizzo, mai dal nome'
      : (action._tipo === 'sito' ? 'non è un sito valido' : 'manca il mittente (un indirizzo email) o il sito');
    return { executed: false, kept: false, output: { error } };
  }
  if (type === 'SEGNA_FIDATO' && action._tipo === 'sito' && !confirmed) {
    let segnali = null;
    try { segnali = await Schede.segnaliSito(winOf(sender), action._voce); } catch (_) {}
    action._sconsiglio = F().sconsiglio(action._voce, segnali);
  }
  return null;
}

const PREPARA = {
  POSTA_ELENCO: seSpenta,
  POSTA_CERCA: seSpenta,
  POSTA_LEGGI: seSpenta,
  POSTA_BOZZA: seSpenta,
  SEGNA_FIDATO: preparaFidato,
  TOGLI_FIDATO: preparaFidato,
};

module.exports = {
  POSTA_MEMORIA: azioneMemoria,
  POSTA_VECCHIE: azioneVecchie,
  POSTA_ELENCO: azionePosta,
  POSTA_CERCA: azionePosta,
  POSTA_LEGGI: azionePosta,
  POSTA_BOZZA: azionePosta,
  ELENCA_FIDATI: azioneElencaFidati,
  SEGNA_FIDATO: azioneSegna,
  TOGLI_FIDATO: azioneTogli,
  prepara: PREPARA,
};

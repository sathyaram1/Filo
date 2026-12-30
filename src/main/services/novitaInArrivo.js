// Cosa porta la versione di Filo uscita e non ancora installata (#3487): l'allegato della release, letto in sottofondo quando
// il controllo degli aggiornamenti la trova e tenuto in memoria. Le regole stanno in src/shared/novitaInArrivo.js.
// Senza rete, o senza l'allegato, la chat si comporta come se la versione nuova non ci fosse.

const TETTO_MS = 30000;
const TETTO_BYTE = 16 * 1024 * 1024;
// Quanto una risposta aspetta un allegato ancora in viaggio.
const ATTESA_CHAT_MS = 500;

const N = () => globalThis.SN_NOVITA_IN_ARRIVO;
let dati = null;
let inViaggio = null;

const indirizzo = (versione) => `${globalThis.SN_CONST.CODICE_DI_FILO}/releases/download/v${versione}/${N().NOME_ALLEGATO}`;

async function leggiDa(url, versione) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TETTO_MS);
  try {
    const res = await require('../ancoraRilascio').richiestaRete(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    const testo = await res.text();
    return testo.length > TETTO_BYTE ? null : N().leggi(JSON.parse(testo), versione);
  } finally {
    clearTimeout(timer);
  }
}

/** Legge l'allegato di una versione appena trovata. Una sola lettura per versione; una fallita si rifà al controllo dopo. */
function scarica(versione, { url = null } = {}) {
  if (!versione || (dati && dati.versione === versione) || (inViaggio && inViaggio.versione === versione)) return;
  const giro = { versione };
  // Dentro la promessa anche l'indirizzo: chi chiama è il controllo degli aggiornamenti, e un errore qui lo fermerebbe.
  giro.promessa = Promise.resolve().then(() => leggiDa(url || indirizzo(versione), versione))
    .then((d) => { if (d && inViaggio === giro) dati = d; })
    .catch((e) => console.warn('[novità in arrivo] allegato non letto:', e?.message || e))
    .finally(() => { if (inViaggio === giro) inViaggio = null; });
  inViaggio = giro;
}

async function mie() {
  // In incognito `elenco` dà null: le segnalazioni dell'utente lì non si leggono.
  try { return (await globalThis.SN_SEGNALAZIONI_MIE?.elenco?.()) || []; } catch (_) { return []; }
}

/** Cosa c'è in arrivo adesso, o null. `attesa`: i millisecondi concessi a un allegato ancora in viaggio. */
async function arrivo({ attesa = 0 } = {}) {
  if (inViaggio && attesa > 0) {
    let timer;
    await Promise.race([inViaggio.promessa, new Promise((r) => { timer = setTimeout(r, attesa); })]);
    clearTimeout(timer);
  }
  if (!dati) return null;
  const inUso = require('../updater').versioneInUso();
  const Caps = globalThis.SN_CAPABILITIES;
  return N().inArrivo({ dati, inUso, capacita: Caps ? Caps.CAPABILITIES : [], mie: await mie() });
}

/** La sezione del CONTESTO: la versione che gira e cosa porta quella nuova. Non aspetta la rete. */
async function perIlContesto() {
  const inUso = require('../updater').versioneInUso() || '';
  const a = await arrivo().catch(() => null);
  return { inUso, uscita: a ? a.versione : '', righe: a ? N().righePerChat(a) : '', frase: N().FRASE };
}

// Chi chiede una segnalazione con le sue parole la ottiene: magari vuole dire che la cosa nuova non gli basta.
const CHIEDE_SEGNALAZIONE_RE = /feedback|segnal/i;

/**
 * La cosa in arrivo che risponde a queste parole, o null: la guardia prima di preparare una segnalazione.
 * `testi`: la richiesta dell'utente, e quello che il modello stava per segnalare.
 */
async function risponde(testi, { richiesta = '' } = {}) {
  if (CHIEDE_SEGNALAZIONE_RE.test(String(richiesta || ''))) return null;
  const a = await arrivo({ attesa: ATTESA_CHAT_MS }).catch(() => null);
  if (!a) return null;
  for (const t of testi) {
    const c = N().cerca(t, a);
    if (c) return c;
  }
  return null;
}

/**
 * La risposta di un turno: { testo, versione } se nomina l'aggiornamento (l'ha detto il modello, o lo dice Filo adesso),
 * altrimenti null. `mancanza`: la risposta ammette di non saper fare la cosa. `fermata`: ciò che ha già fermato una
 * segnalazione del modello in questo turno (azioni/impostazioni.js).
 */
async function perLaRisposta({ testo, richiesta, mancanza = false, fermata = null } = {}) {
  const detta = N().detta(testo);
  if (!detta && !mancanza && !fermata) return null;
  if (detta) {
    const a = await arrivo({ attesa: ATTESA_CHAT_MS }).catch(() => null);
    return a ? { testo, versione: a.versione } : null;
  }
  const trovata = fermata || await risponde([richiesta], { richiesta });
  if (!trovata) return null;
  const a = await arrivo().catch(() => null);
  return a ? { testo: [String(testo || '').trim(), N().frase(trovata)].filter(Boolean).join('\n\n'), versione: a.versione } : null;
}

/** Solo nelle prove: un avvio pulito. */
function dimentica() { dati = null; inViaggio = null; }

module.exports = { scarica, arrivo, perIlContesto, risponde, perLaRisposta, indirizzo, dimentica, ATTESA_CHAT_MS };

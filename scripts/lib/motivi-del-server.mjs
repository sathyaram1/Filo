// Come gli strumenti leggono i motivi che il server dà nelle sue risposte: una regola sola per la consegna e la fusione.
// Non chiama il server. Le regole: tests/unit/motiviDelServer.test.mjs.

/** Il server ha finito le richieste che GitHub gli concede (#3536): passa da sé, all'ora che la risposta porta. */
const LIMITE = 'github_limite';

/**
 * GitHub che non risponde al server (irraggiungibile, in 5xx, o a richieste finite): passa da sé, niente registrato. È
 * la regola con cui il server ne fa un 503 (routineStatusFor in functions/index.js di filo-security). PURA.
 */
export function githubNonRisponde(reason) {
  const r = String(reason || '');
  return r === 'github_unreachable' || r === LIMITE || /^github_5/.test(r);
}

export function limiteDiGithub(reason) { return String(reason || '') === LIMITE; }

// Fin qui la ripartenza è vicina e la aspetta lo strumento. Oltre, un worker fermo costa più di un biglietto nuovo; e
// chi guida il giro dà per fermo chi tace venti minuti.
export const ATTESA_LIMITE_MS = 15 * 60 * 1000;
const ATTESA_MIN_MS = 5000;
const SENZA_ORA_MS = 60 * 1000;

/** Quanto aspettare prima di richiedere dopo una risposta col limite; -1 se non è il limite o non sta in `restaMs`. PURA. */
export function pausaDelLimite(body, restaMs, nowMs = Date.now()) {
  if (!limiteDiGithub(body && body.reason)) return -1;
  const alle = Date.parse(String(body.riparteAlle || ''));
  const pausa = Math.max(ATTESA_MIN_MS, Number.isFinite(alle) ? alle - nowMs : SENZA_ORA_MS);
  return pausa <= restaMs ? pausa : -1;
}

const oraDi = (alle) => (Number.isFinite(Date.parse(String(alle || ''))) ? ` Ripartono alle ${new Date(alle).toISOString().slice(11, 16)} UTC.` : '');

// Il no per richieste troppo ravvicinate arriva anche a conto pieno: chi legge «finite» cercherebbe la causa sbagliata.
const inPausa = (r) => !!r && r.limiteTipo === 'secondario';

/** La causa del limite in una frase, senza punto. `r`: { limiteTipo } come arriva dal server. PURA. */
export function causaDelLimite(r) {
  return inPausa(r) ? 'GitHub ha chiesto al server una pausa per troppe richieste ravvicinate' : 'GitHub ha finito le richieste concesse al server';
}

/** I campi dell'attesa che una risposta del server porta, da copiare nell'esito: la sua ora e il suo tipo. PURA. */
export function campiDellAttesa(body) {
  const di = (k) => (body && body[k] ? { [k]: String(body[k]) } : {});
  return { ...di('riparteAlle'), ...di('limiteTipo') };
}

/** La riga prima di aspettare la ripartenza. PURA. */
export function rigaDelLimite(body, ms) {
  return `${causaDelLimite(body)}.${oraDi(body && body.riparteAlle)} Niente è registrato: riprovo da solo fra ${Math.ceil(ms / 1000)} s, non interrompere (se la chiamata passa in sottofondo, aspettala con «aspetta»).`;
}

/**
 * Cosa fare quando il controllo di sicurezza trova la verifica azzerata dopo il pass (#716): da un'altra macchina il
 * solo codice non si distingue da un verdetto mai registrato. '' per ogni altro motivo. PURA.
 */
export function testoVerificaAzzerata(r) {
  if (String((r && r.reason) || '') !== 'verifica_azzerata') return '';
  return 'La verifica è stata azzerata perché il contenuto è cambiato dopo il pass, e il lavoro è già tornato in verifica: rilascia il biglietto senza --guasto, non è un guasto.';
}

/** L'istruzione di chi si è fermato sul limite; '' se il motivo è un altro. `r`: { reason, riparteAlle, limiteTipo }. PURA. */
export function testoDelLimite(r) {
  if (!limiteDiGithub(r && r.reason)) return '';
  return [
    `${inPausa(r) ? 'GITHUB HA CHIESTO UNA PAUSA AL SERVER, troppe richieste ravvicinate' : 'GITHUB HA FINITO LE RICHIESTE DEL SERVER'}: il tuo lavoro non c'entra, e niente è stato registrato.${oraDi(r.riparteAlle)}`,
    'Rilascia il biglietto senza --guasto: il ramo resta com\'è, e il lavoro torna in coda da solo dopo quell\'ora.',
  ].join('\n');
}

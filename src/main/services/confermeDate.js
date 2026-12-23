// Le conferme già date, per nome (`_confirm.id`): lo stesso bottone può stare in più home, e l'azione parte una volta
// sola (#1685.2). Non esegue niente. Vive in memoria: dopo un riavvio le home rileggono l'esito dall'archivio.
// Pattern: patterns/la-home-e-la-coda-del-filo.md.

const { randomUUID } = require('crypto');

// Oltre, le più vecchie si dimenticano: una home aperta non tiene migliaia di bottoni ancora da premere.
const MAX = 5000;
const date = new Map(); // id → 'data' | 'rilettura'

const nuovoId = () => randomUUID();
const valido = (id) => globalThis.SN_ESITO.idConferma(id);

// Vero se questa risposta può far partire l'azione. Senza nome (chat salvate prima) non c'è niente da confrontare.
// `dopoRilettura`: il secondo sì alla stessa segnalazione, che la rilettura L0 aveva fermato (#1403.1).
function prendi(id, { dopoRilettura = false } = {}) {
  const k = valido(id);
  if (!k) return true;
  const stato = date.get(k);
  if (stato && !(dopoRilettura && stato === 'rilettura')) return false;
  date.delete(k);
  date.set(k, 'data');
  if (date.size > MAX) date.delete(date.keys().next().value);
  return true;
}
const attendeRilettura = (id) => { if (date.has(id)) date.set(id, 'rilettura'); };
// L'azione non è partita e il bottone si può ripremere.
const lascia = (id) => { date.delete(id); };

// Alle altre home che mostrano la stessa conferma, dalla parte (normale o in incognito) di chi ha risposto. Porta
// l'azione e le sue parole: solo pagine di Filo.
function annuncia(sender, dati) {
  const { broadcastToFiloPages, ambitoDellaFinestra } = require('./broadcast');
  const { MSG } = globalThis.SN_MSG;
  const qui = ambitoDellaFinestra(sender && sender.win);
  broadcastToFiloPages((ambito) => (ambito === qui ? { type: MSG.FILO_CONFERMA_RISPOSTA, ...dati } : null));
}

module.exports = { nuovoId, prendi, attendeRilettura, lascia, annuncia };

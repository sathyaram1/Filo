// Le conferme già date, per nome (`_confirm.id`): lo stesso bottone può stare in più home, e l'azione parte una volta
// sola (#1685.2). Non esegue niente. Vive in memoria: dopo un riavvio le home rileggono l'esito dall'archivio.
// Pattern: patterns/la-home-e-la-coda-del-filo.md.

const { randomUUID } = require('crypto');

// Oltre, le più vecchie si dimenticano: una home aperta non tiene migliaia di bottoni ancora da premere.
const MAX = 5000;
const date = new Set();

const nuovoId = () => randomUUID();

// Alle altre home che mostrano la stessa conferma, dalla parte (normale o in incognito) di chi ha risposto. Porta
// l'azione e le sue parole: solo pagine di Filo.
function annuncia(sender, dati) {
  const { broadcastToFiloPages, ambitoDellaFinestra } = require('./broadcast');
  const { MSG } = globalThis.SN_MSG;
  const qui = ambitoDellaFinestra(sender && sender.win);
  broadcastToFiloPages((ambito) => (ambito === qui ? { type: MSG.FILO_CONFERMA_RISPOSTA, ...dati } : null));
}

// Fa partire `esegui` se nessuna home l'ha già fatto per questa conferma, o risponde `giaRisposta`. `partita(r)`: falso
// se l'azione non è cominciata, e allora il bottone torna da premere dappertutto. Senza nome (le chat salvate prima)
// non c'è niente da confrontare.
async function unaVolta(sender, { id, pagina }, esegui, partita = () => true) {
  const alla = globalThis.SN_ESITO.idConferma(id);
  if (!alla) return esegui();
  if (date.has(alla)) return { ok: true, giaRisposta: true };
  date.add(alla);
  if (date.size > MAX) date.delete(date.values().next().value);
  annuncia(sender, { alla, pagina, inCorso: true });
  let r = null;
  try {
    r = await esegui();
    return r;
  } finally {
    if (!r || !partita(r)) {
      date.delete(alla);
      annuncia(sender, { alla, pagina, inCorso: false });
    }
  }
}

module.exports = { nuovoId, unaVolta, annuncia };

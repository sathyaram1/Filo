// Le conferme già date, per nome (`_confirm.id`): lo stesso bottone può stare in più home, e l'azione parte una volta
// sola (#1685.2). Non esegue niente. Vive in memoria: dopo un riavvio le home rileggono l'esito dall'archivio.
// Pattern: patterns/la-home-e-la-coda-del-filo.md.

const { randomUUID } = require('crypto');

// Oltre, le più vecchie si dimenticano: una home aperta non tiene migliaia di bottoni ancora da premere.
const MAX = 5000;
const date = new Set();
// Quelle che girano adesso: nome → { wc, ambito, pagina, reqId, ctrl, vivo, lasciata, esito }. `lasciata`: la pagina che ha
// detto sì non c'è più (#4313), e la prende la prima home che ne mostra il bottone.
const inCorso = new Map();
const seguite = new WeakSet();

const nuovoId = () => randomUUID();

// Alle altre home che mostrano la stessa conferma, dalla parte (normale o in incognito) di chi ha risposto. Porta
// l'azione e le sue parole: solo pagine di Filo. Di una finestra chiusa la parte non si legge più: la dice `sender.ambito`.
function annuncia(sender, dati) {
  const { broadcastToFiloPages } = require('./broadcast');
  const { MSG } = globalThis.SN_MSG;
  const qui = ambitoDi(sender);
  broadcastToFiloPages((ambito) => (ambito === qui ? { type: MSG.FILO_CONFERMA_RISPOSTA, ...dati } : null));
}
function ambitoDi(sender) {
  if (sender && typeof sender.ambito === 'string') return sender.ambito;
  return require('./broadcast').ambitoDellaFinestra(sender && sender.win);
}

function segui(wc) {
  if (!wc || typeof wc.on !== 'function' || seguite.has(wc)) return;
  seguite.add(wc);
  const via = () => {
    for (const [alla, v] of inCorso) {
      if (v.wc !== wc || v.lasciata) continue;
      v.lasciata = true;
      annuncia({ ambito: v.ambito }, { alla, lasciata: true });
    }
  };
  wc.on('did-navigate', via);
  wc.once('destroyed', via);
}

function racconta(v) {
  try { if (v.vivo && v.reqId && !v.lasciata && !v.wc.isDestroyed()) v.wc.send('filo:action', { reqId: v.reqId, kind: 'progress', vivo: v.vivo }); } catch (_) {}
}
// Come si ferma e a chi dice a che punto è un comando confermato (#4313): gira fuori dal turno.
function direttaDi(v) {
  if (!v.reqId || !v.wc) return {};
  return {
    segnale: v.ctrl.signal,
    avanzamento: (_fatti, _totali, _dettaglio, _testo, vivo) => {
      if (!vivo) return;
      // La coda arriva solo quando cambia: chi riprende a metà vuole l'ultima.
      v.vivo = { ...(v.vivo && v.vivo.coda ? { coda: v.vivo.coda } : {}), ...vivo };
      racconta(v);
    },
  };
}

// Fa partire `esegui(diretta)` se nessuna home l'ha già fatto per questa conferma, o risponde `giaRisposta`. `partita(r)`:
// falso se l'azione non è cominciata, e allora il bottone torna da premere dappertutto. `senzaPagina(r, ambito)`: finita
// senza nessuna pagina a raccoglierne l'esito. Senza nome (le chat salvate prima) non c'è niente da confrontare.
async function unaVolta(sender, { id, pagina, reqId = '' }, esegui, partita = () => true, senzaPagina = async () => {}) {
  const alla = globalThis.SN_ESITO.idConferma(id);
  const v = { wc: (sender && sender.wc) || null, ambito: '', pagina, reqId, ctrl: new AbortController(), vivo: null, lasciata: false, esito: null };
  if (!alla) {
    if (!reqId) return esegui({});
    inCorso.set(reqId, v);
    try { return await esegui(direttaDi(v)); } finally { inCorso.delete(reqId); }
  }
  if (date.has(alla)) return { ok: true, giaRisposta: true };
  date.add(alla);
  if (date.size > MAX) date.delete(date.values().next().value);
  v.ambito = ambitoDi(sender);
  inCorso.set(alla, v);
  segui(v.wc);
  annuncia(v, { alla, pagina, inCorso: true });
  let r = null;
  try {
    v.esito = esegui(direttaDi(v));
    r = await v.esito;
    return r;
  } finally {
    inCorso.delete(alla);
    if (!r || !partita(r)) {
      date.delete(alla);
      annuncia(v, { alla, pagina: v.pagina, inCorso: false });
    } else if (v.lasciata) {
      await Promise.resolve(senzaPagina(r, v.ambito)).catch((e) => console.warn('[Filo] esito senza pagina:', e?.message || e));
    }
  }
}

// Ferma il comando di una conferma, dalla sola pagina che l'ha. null se `reqId` non è di una conferma.
function ferma(reqId, wc) {
  const v = reqId ? [...inCorso.values()].find((x) => x.reqId === reqId) : null;
  if (!v) return null;
  if (v.wc !== wc) return false;
  v.ctrl.abort();
  return true;
}

// Le conferme che girano adesso, per una home che ne disegna i bottoni dopo che sono partite.
const elenco = (sender) => {
  const qui = ambitoDi(sender);
  return [...inCorso].filter(([alla, v]) => v.ambito === qui && globalThis.SN_ESITO.idConferma(alla)).map(([alla, v]) => ({ alla, lasciata: v.lasciata }));
};

// La home che mostra il bottone prende il posto di quella che non c'è più: da qui il progresso e l'esito sono suoi.
function riprendi(sender, { alla, pagina, reqId = '' }) {
  const v = inCorso.get(String(alla || ''));
  if (!v || !v.lasciata || !v.esito || v.ambito !== ambitoDi(sender)) return null;
  Object.assign(v, { wc: sender.wc, pagina, reqId, lasciata: false });
  segui(v.wc);
  racconta(v);
  return v.esito;
}

module.exports = { nuovoId, unaVolta, annuncia, ferma, elenco, riprendi };

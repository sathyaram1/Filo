// I turni di chat visti dalla scheda (#1700.1): la diretta già mandata e la risposta in arrivo, per la pagina che, ricaricata
// a metà, riprende il turno dov'è. Solo in memoria. Il lavoro del turno sta in turnoChat.js; qui nessun modello.
// Regola: patterns/il-filo-dell-attesa.md.

// reqId → { wcId, chatId, richiesta, eventi, senzaPagina, archiviata, fermato, finito, esito }
const vivi = new Map();
const schedeSeguite = new WeakSet();

const idScheda = (wc) => { try { return wc && !(wc.isDestroyed && wc.isDestroyed()) ? wc.id ?? null : null; } catch (_) { return null; } };

// La pagina che aspettava la risposta se n'è andata: da qui la diretta si conserva e basta, finché un'altra non la chiede.
function segui(wc, wcId) {
  if (schedeSeguite.has(wc)) return;
  schedeSeguite.add(wc);
  const sue = (fai) => { for (const [k, v] of [...vivi]) if (v.wcId === wcId) fai(v, k); };
  try {
    wc.on('did-navigate', () => sue((v) => { v.senzaPagina = true; }));
    wc.once('destroyed', () => sue((_v, k) => vivi.delete(k)));
  } catch (_) {}
}

// I pezzi di testo di fila si uniscono: ripresa, una risposta lunga arriva in un colpo e non in migliaia.
function ricorda(voce, canale, dati) {
  const ultimo = voce.eventi[voce.eventi.length - 1];
  if (ultimo && ultimo.canale === canale) {
    if (canale === 'filo:reasoning' && dati.text) { ultimo.dati = { text: `${ultimo.dati.text}${dati.text}` }; return; }
    if (canale === 'filo:answer' && typeof dati.delta === 'string' && typeof ultimo.dati.delta === 'string') {
      ultimo.dati = { ...ultimo.dati, ...dati, delta: ultimo.dati.delta + dati.delta };
      return;
    }
  }
  voce.eventi.push({ canale, dati });
}

function spedisci(reqId, wc, canale, dati) {
  try {
    if (!wc || (wc.isDestroyed && wc.isDestroyed())) return false;
    wc.send(canale, { reqId, ...dati });
    return true;
  } catch (_) { return false; }
}

// Un evento della diretta. Vero se la pagina lo riceve, adesso o quando riprende il turno.
function manda(reqId, wc, canale, dati) {
  const voce = vivi.get(String(reqId || ''));
  if (voce) {
    ricorda(voce, canale, dati);
    if (voce.senzaPagina) return true;
  }
  return spedisci(reqId, wc, canale, dati);
}

function segnaArchiviata(reqId) {
  const voce = vivi.get(String(reqId || ''));
  if (voce) voce.archiviata = true;
}
// Fermato dalla sua pagina, che l'ha già a schermo: chi riprende il turno lo trova fermato, non al lavoro.
function segnaFermato(reqId) {
  const voce = vivi.get(String(reqId || ''));
  if (!voce || voce.fermato) return;
  voce.fermato = true;
  ricorda(voce, 'filo:action', { kind: 'fermato' });
}

// Il turno dall'arrivo del messaggio alla risposta. `esegui` non lancia mai: un guasto è una risposta { ok: false }.
async function conduci(richiesta, wc, esegui) {
  const reqId = richiesta && richiesta.reasoningReqId ? String(richiesta.reasoningReqId) : '';
  const wcId = idScheda(wc);
  if (!reqId || wcId == null) return esegui();
  // Un messaggio nuovo: quello che la pagina di prima non ha ritirato non serve più.
  for (const [k, v] of [...vivi]) if (v.wcId === wcId && v.finito) vivi.delete(k);
  const { userMessage, image, images, internal, dopoOk, daModello, daFuori, dallaPagina, rispostaA, schede } = richiesta;
  const voce = {
    wcId, chatId: richiesta.chatId ? String(richiesta.chatId) : '',
    richiesta: { userMessage, images: Array.isArray(images) && images.length ? images : (image ? [image] : []), internal: !!internal, dopoOk, daModello: !!daModello, daFuori: daFuori === true, dallaPagina: dallaPagina === true, rispostaA, schede },
    eventi: [], senzaPagina: false, archiviata: false, fermato: false, finito: false, esito: null,
  };
  vivi.set(reqId, voce);
  segui(wc, wcId);
  voce.esito = esegui().then((r) => {
    // La risposta di un invoke può arrivare prima degli ultimi eventi, che viaggiano su un'altra coda: il segno di fine
    // li segue, e la scheda chiude la diretta solo quando lo vede (#1321).
    const diretta = manda(reqId, wc, 'filo:action', { kind: 'fine' });
    voce.finito = true;
    if (!voce.senzaPagina) vivi.delete(reqId);
    return diretta ? { ...r, diretta: true } : r;
  });
  return voce.esito;
}

// Il turno che la pagina di prima di questa scheda ha lasciato in quella conversazione. Con più d'uno (uno fermato che
// finisce la sua azione, e quello dopo) è l'ultimo. Già nell'archivio lo disegna il filo; un guasto invece si dice.
async function trova(wc, chatId) {
  const wcId = idScheda(wc);
  const suoi = [...vivi].filter(([, v]) => wcId != null && v.wcId === wcId && v.senzaPagina && v.chatId === String(chatId || ''));
  if (!suoi.length) return { turno: null, arrivata: false };
  const [reqId, voce] = suoi[suoi.length - 1];
  for (const [k, v] of suoi) if (v !== voce && v.finito) vivi.delete(k);
  if (voce.archiviata) {
    const r = await voce.esito;
    if (r && r.ok) { vivi.delete(reqId); return { turno: null, arrivata: true }; }
  }
  return { turno: { reqId, richiesta: voce.richiesta }, arrivata: false };
}

// La pagina nuova prende il posto di quella di prima: la diretta dall'inizio, poi il resto mentre accade.
async function riprendi(reqId, wc) {
  const chiave = String(reqId || '');
  const voce = vivi.get(chiave);
  if (!voce || voce.wcId !== idScheda(wc)) return null;
  voce.senzaPagina = false;
  // Fallito dopo aver lasciato qualcosa nella conversazione: quello il filo l'ha già disegnato, manca l'errore.
  const gia = voce.finito && voce.archiviata;
  for (const e of voce.eventi) if (!gia || e.dati.kind === 'fine') spedisci(chiave, wc, e.canale, e.dati);
  const r = await voce.esito;
  if (!voce.senzaPagina && vivi.get(chiave) === voce) vivi.delete(chiave);
  return gia ? { ...r, actions: [] } : r;
}

module.exports = { conduci, manda, segnaArchiviata, segnaFermato, trova, riprendi };

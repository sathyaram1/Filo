// I seguiti in attesa, interi (#1296.1): sembrano già mandati, quindi non si perdono con la pagina. Ricaricata, la scheda li
// riprende; chiusa, finiti i suoi turni, restano nella conversazione come messaggi dell'utente. Solo in memoria.
// La forma di un messaggio sta in src/shared/composizioneChat.js. Regola: patterns/il-filo-dell-attesa.md.

const { broadcastToTabs } = require('./broadcast');
const { archiviaDomanda, citazioneDelMessaggio } = require('./archivioChat');
const { fontiDellaChat, segnaFonte, fonteDelMessaggio } = require('./autonomiaFonti');
const { MSG } = globalThis.SN_MSG;
const Composizione = globalThis.SN_COMPOSIZIONE_CHAT;

const serbati = new Map();            // id → { wcId, pagina, chatId, domanda, rispostaA, composizione }
const turniDellaScheda = new Map();   // wcId → turni in volo
const schedeSparite = new Set();      // wcId delle schede chiuse che aspettano la fine dei loro turni
const schedeSeguite = new WeakSet();
const idScheda = (wc) => { try { return wc && !wc.isDestroyed() ? wc.id : null; } catch (_) { return null; } };

// `domanda` e `rispostaA`: il testo come partirebbe e la citazione come la legge il main, per la scheda che si chiude.
function serba(id, dati, wc) {
  const wcId = idScheda(wc);
  const c = dati && dati.composizione;
  if (!id || wcId == null || !c || typeof c !== 'object') return false;
  serbati.set(id, {
    wcId, pagina: String(dati.pagina || ''), chatId: dati.chatId ? String(dati.chatId) : null,
    domanda: String(dati.domanda || ''), rispostaA: dati.rispostaA && typeof dati.rispostaA === 'object' ? dati.rispostaA : null,
    composizione: Composizione.daSerbare(c),
  });
  if (!schedeSeguite.has(wc)) {
    schedeSeguite.add(wc);
    try { wc.once('destroyed', () => schedaSparita(wcId)); } catch (_) {}
  }
  return true;
}
function ritira(id, wc) {
  const s = id ? serbati.get(id) : null;
  if (s && s.wcId === idScheda(wc)) serbati.delete(id);
}
const letto = (id) => { serbati.delete(id); };
// Quelli lasciati da un'altra pagina della stessa scheda. `togliDaiTurni(id, wcId)`: anche dai turni che li aspettano, o
// arriverebbero due volte.
function orfani(wc, pagina, togliDaiTurni) {
  const wcId = idScheda(wc);
  if (wcId == null) return [];
  const presi = [];
  for (const [id, s] of serbati) {
    if (s.wcId !== wcId || s.pagina === pagina) continue;
    serbati.delete(id);
    togliDaiTurni(id, wcId);
    presi.push(s.composizione);
  }
  return presi;
}
const avvisa = (e) => console.warn('[Filo] seguiti della scheda chiusa:', e?.message || e);
function schedaSparita(wcId) {
  if (turniDellaScheda.get(wcId)) schedeSparite.add(wcId);
  else lasciaNellaConversazione(wcId).catch(avvisa);
}
async function lasciaNellaConversazione(wcId) {
  let scritti = 0;
  for (const [id, s] of [...serbati]) {
    if (s.wcId !== wcId) continue;
    serbati.delete(id);
    if (!s.chatId || !s.domanda) continue;
    const c = s.composizione;
    const citazione = await citazioneDelMessaggio(s.rispostaA, s.chatId);
    const { archiviata } = await archiviaDomanda(s.chatId, {
      testo: s.domanda, immagini: c.immagini, daModello: c.daModello, dallaPagina: c.dallaPagina, ref: citazione.ref, schede: c.schede,
    });
    if (!archiviata) continue;
    scritti += 1;
    await segnaFonte(s.chatId, await fontiDellaChat(s.chatId), fonteDelMessaggio(c));
  }
  if (scritti) { try { broadcastToTabs({ type: MSG.FILO_CHATS_UPDATED }); } catch (_) {} }
}
function turnoDellaScheda(wcId, delta) {
  if (wcId == null) return;
  const n = (turniDellaScheda.get(wcId) || 0) + delta;
  if (n > 0) { turniDellaScheda.set(wcId, n); return; }
  turniDellaScheda.delete(wcId);
  if (schedeSparite.delete(wcId)) lasciaNellaConversazione(wcId).catch(avvisa);
}

module.exports = { idScheda, serba, ritira, letto, orfani, turnoDellaScheda };

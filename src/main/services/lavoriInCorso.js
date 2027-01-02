// I lavori lunghi in corso (#870): un turno di Filo, un comando del terminale. La home li mostra a sinistra.
// Solo in memoria: un lavoro non sopravvive al processo che lo fa. Ogni lavoro ha l'ambito della sua finestra
// (quello degli scaricamenti): una finestra incognito e quella normale non vedono l'una i lavori dell'altra.

const lavori = new Map();
let seq = 0;
const TETTO_TESTO = 300;

// Senza ambito vale quello della finestra normale: chi non dice da dove guarda non vede l'incognito.
// Una risposta ferma ad aspettare il suo comando è un lavoro solo: resta il comando, che dice cosa gira e si ferma.
function elenco(ambito = '') {
  const suoi = [...lavori.values()].filter((l) => l.ambito === String(ambito || ''));
  const conComando = new Set(suoi.filter((l) => l.ferma && l.chat).map((l) => l.chat));
  return suoi.filter((l) => !(l.tipo === 'risposta' && conComando.has(l.chat)))
    .map(({ id, tipo, chat, testo, iniziato, ferma: f }) => ({ id, tipo, chat, testo, iniziato, ...(f ? { siFerma: true } : {}) }));
}

// In qualunque finestra: chi sta per chiudere Filo li interromperebbe tutti (#4296).
const qualcuno = () => lavori.values().next().value || null;

function annuncia() {
  const MSG = globalThis.SN_MSG && globalThis.SN_MSG.MSG;
  const manda = globalThis.SN_BROADCAST_FILO;
  if (MSG && typeof manda === 'function') {
    try { manda((ambito) => ({ type: MSG.LAVORI_CAMBIATI, lavori: elenco(ambito) })); } catch (_) {}
  }
}

// Restituisce la funzione che lo chiude (si può chiamare più volte). Con `wc` il lavoro si chiude anche se la scheda
// che lo fa muore prima di dirlo. `ferma`: come si ferma dalla home.
function inizia({ tipo, chat = null, testo = '', wc = null, ambito = '', ferma: comeSiFerma = null } = {}) {
  const id = `${tipo}-${Date.now().toString(36)}-${++seq}`;
  const t = String(testo || '').replace(/\s+/g, ' ').trim();
  lavori.set(id, {
    id, tipo, chat: typeof chat === 'string' && chat ? chat : null, ambito: String(ambito || ''),
    testo: t.length > TETTO_TESTO ? `${t.slice(0, TETTO_TESTO - 1)}…` : t, iniziato: Date.now(), ferma: comeSiFerma,
  });
  annuncia();
  let chiuso = false;
  const fine = () => {
    if (chiuso) return;
    chiuso = true;
    if (lavori.delete(id)) annuncia();
  };
  try { if (wc && typeof wc.once === 'function') wc.once('destroyed', fine); } catch (_) {}
  return fine;
}

// Solo i lavori che quella finestra vede.
function ferma(id, ambito = '') {
  const l = lavori.get(String(id || ''));
  if (!l || !l.ferma || l.ambito !== String(ambito || '')) return false;
  l.ferma();
  return true;
}

// Una finestra in incognito chiusa: da nessun'altra parte i suoi lavori si vedrebbero o si fermerebbero.
function fermaAmbito(ambito) {
  for (const l of [...lavori.values()]) if (l.ferma && l.ambito === ambito) l.ferma();
}

module.exports = { inizia, elenco, qualcuno, ferma, fermaAmbito };

// Le azioni di Filo su timer, sveglie ed eventi del calendario.
// Nata da handlers.js: esporta la tabella tipo -> funzione che eseguiAzioneFilo consulta dopo il preambolo.

const FiloMem = globalThis.SN_FILO_MEMORY;
const { broadcastLiveUpdate } = require('../broadcast');
const { timerRefOf, describeTimerEntry, cleanLabel, bersagliMostrati } = require('../porteUscita');

async function azioneTimer(action, { chatId }) {
  const seconds = Number(action.seconds || action.secondi || 0);
  const label = cleanLabel(action.label || action.etichetta) || 'Timer';
  // La conversazione che l'ha chiesto: la carta del timer nella home la riapre (#870).
  const entry = await FiloMem.addTimer({ label, seconds, chat: chatId });
  if (entry) broadcastLiveUpdate();
  return { executed: !!entry, kept: !!entry };
}

async function azioneSveglia(action, { chatId }) {
  // La sveglia entra nei timer con scadenza assoluta e riusa il flusso della suoneria.
  const entry = await FiloMem.addAlarm({
    label: cleanLabel(action.label ?? action.etichetta),
    time: action.time ?? action.orario ?? action.at ?? '',
    repeat: action.ripeti ?? action.repeat ?? action.giorni ?? action.days,
    chat: chatId,
  });
  if (entry) broadcastLiveUpdate();
  return { executed: !!entry, kept: !!entry };
}

async function azioneCancellaSveglia(action) {
  // Riferimento non capito: non si cancella niente, `removed` vuoto e il modello chiede
  // quale.
  const ids = Array.isArray(action._targetIds) ? action._targetIds : null;
  const r = await FiloMem.removeTimersByRef(ids ? { ids } : timerRefOf(action));
  const removed = r.removed || [];
  if (removed.length) broadcastLiveUpdate();
  // `kept`: se una sveglia si mette dalla chat, si deve vedere anche quando la si toglie.
  return {
    executed: removed.length > 0,
    kept: removed.length > 0,
    output: { removed: removed.map(describeTimerEntry) },
  };
}

const ripartenza = (action) => action.posponi != null || action.riparti === true;

// «Posponi» e «rifallo partire» detti senza un nome valgono per chi suona, come il tasto destro sul suo avviso (#2097).
function bersagliDi(list, action) {
  const ref = timerRefOf(action);
  if (ripartenza(action) && !ref.id && !ref.label && !ref.all) {
    return list.filter((t) => t.ringing && (!ref.kind || (t.kind === 'alarm' ? 'alarm' : 'timer') === ref.kind));
  }
  return FiloMem.resolveTimerRefs(list, ref);
}

// #2097 — Posponi e Ripeti, le stesse voci del tasto destro sulla suoneria (FILO_SNOOZE_TIMER, FILO_REPEAT_TIMER); il
// tetto dei minuti lo tiene ripartiTimer.
async function ripartiDaParole(action, ids) {
  const min = Math.round(Number(action.posponi) || 0);
  const ripeti = action.riparti === true;
  if (!ripeti && !(min > 0)) return [];
  const bersagli = ids || bersagliDi(await FiloMem.listTimers(), action).map((t) => t.id);
  const updated = [];
  for (const id of bersagli) {
    const r = await FiloMem.ripartiTimer(id, ripeti ? { ripeti: true } : { ms: min * 60_000 });
    if (r.timer) updated.push(r.timer);
  }
  return updated;
}

async function azioneModificaSveglia(action) {
  const ids = Array.isArray(action._targetIds) ? action._targetIds : null;
  if (action.posponi != null || action.riparti === true) {
    const updated = await ripartiDaParole(action, ids);
    if (updated.length) broadcastLiveUpdate();
    return { executed: updated.length > 0, kept: updated.length > 0, output: { updated: updated.map(describeTimerEntry) } };
  }
  const r = await FiloMem.updateTimersByRef(ids ? { ids } : timerRefOf(action), {
    time: action.orario ?? action.time ?? action.at ?? action.nuovoOrario,
    repeat: action.ripeti ?? action.repeat ?? action.giorni ?? action.days,
    seconds: action.secondi ?? action.seconds,
  });
  const updated = r.updated || [];
  if (updated.length) broadcastLiveUpdate();
  return {
    executed: updated.length > 0,
    kept: updated.length > 0,
    output: { updated: updated.map(describeTimerEntry) },
  };
}

async function azioneEventoCalendario(action) {
  // Filo PROPONE: nel calendario l'evento entra col bottone. `proposta`
  // lo dice alla chat, che senza lo racconterebbe come non riuscito; data
  // e ora si controllano qui, non nel calendario dell'utente.
  const C = globalThis.SN_CALENDAR;
  const v = C ? C.verifica(action) : { errore: 'calendario non disponibile' };
  if (!v.evento) return { executed: false, kept: false, output: { event: 'invalid', error: v.errore } };
  return { executed: false, kept: true, output: { proposta: true, evento: v.evento } };
}

// Preparazione (tabellaAzioni.js). Il livello dipende da QUANTE sveglie o timer il riferimento dell'utente prende
// davvero, cosa che solo il main sa: `_targets` (le voci in chiaro, per il popup) e `_targetIds` (su cui agire dopo la
// conferma: all'OK valgono quelli mostrati, vedi bersagliMostrati). Mai calcolati dall'LLM.
async function preparaSveglieToccate(action, { sender, confirmed }) {
  try {
    const list = await FiloMem.listTimers();
    const visti = confirmed ? bersagliMostrati(sender, action) : null;
    const targets = visti && Array.isArray(visti.targetIds)
      ? list.filter((t) => visti.targetIds.includes(t.id))
      : FiloMem.resolveTimerRefs(list, timerRefOf(action));
    action._targets = targets.map(describeTimerEntry);
    action._targetIds = targets.map((t) => t.id);
  } catch (_) {}
}

const PREPARA = {
  CANCELLA_SVEGLIA: preparaSveglieToccate,
  MODIFICA_SVEGLIA: preparaSveglieToccate,
};

module.exports = {
  TIMER: azioneTimer,
  SVEGLIA: azioneSveglia,
  CANCELLA_SVEGLIA: azioneCancellaSveglia,
  MODIFICA_SVEGLIA: azioneModificaSveglia,
  EVENTO_CALENDARIO: azioneEventoCalendario,
  prepara: PREPARA,
};

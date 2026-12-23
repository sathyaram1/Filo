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

const ripartenza = (action) => globalThis.SN_ESITO.ripartenza(action);

// «Posponi» e «rifallo partire» detti senza un nome valgono per chi suona, come il tasto destro sul suo avviso (#2097).
function bersagliDi(list, action) {
  const ref = timerRefOf(action);
  if (ripartenza(action) && !ref.id && !ref.label && !ref.all) {
    return list.filter((t) => t.ringing && (!ref.kind || (t.kind === 'alarm' ? 'alarm' : 'timer') === ref.kind));
  }
  return FiloMem.resolveTimerRefs(list, ref);
}

// Perché una scadenza non è stata toccata: lo legge l'utente nella riga del diario e il modello nell'esito.
const PERCHE_NO = {
  assente: 'non c\'è più',
  orario: 'una sveglia suona a un orario e non ha una durata da ripetere: si può posporre o spostare',
  durata: 'non se ne conosce la durata',
  minuti: 'per posporre servono minuti maggiori di zero',
  settimana: 'si pospone al massimo di una settimana: più in là serve una sveglia nuova',
  valori: 'manca un orario o una durata valida',
  muto: 'adesso non suona niente',
};

const alle = (t) => {
  const d = new Date(t.endsAt);
  const ora = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return d.toDateString() === new Date().toDateString() ? `alle ${ora}` : `il ${d.getDate()}/${d.getMonth() + 1} alle ${ora}`;
};

function comEAndata({ timer, resta }) {
  const quando = timer.paused ? `è in pausa, restano ${globalThis.SN_TIME.fmtDurationLabel(timer.remainingMs / 1000)}` : `suona ${alle(timer)}`;
  return `${describeTimerEntry(timer)}: ${quando}${resta ? `; quella che si ripete resta, la prossima volta ${alle(resta)}` : ''}`;
}

// `rifiutate`: { nome, perche } delle scadenze trovate e lasciate com'erano. `error` c'è solo se non è cambiato niente.
function esitoModifica({ updated = [], esiti, rifiutate = [], perche = '' }) {
  const fatte = updated.length > 0;
  if (fatte) broadcastLiveUpdate();
  const error = fatte ? '' : perche || (rifiutate[0] && rifiutate[0].perche) || '';
  return {
    executed: fatte,
    kept: fatte,
    output: {
      updated: updated.map(describeTimerEntry),
      ...(esiti && esiti.length ? { esiti } : {}),
      ...(rifiutate.length ? { rifiutate } : {}),
      ...(error ? { error } : {}),
    },
  };
}

// #2097 — Posponi e Ripeti, le stesse voci del tasto destro sulla suoneria (FILO_SNOOZE_TIMER, FILO_REPEAT_TIMER).
async function ripartiDaParole(action, ids, come) {
  const list = await FiloMem.listTimers();
  const bersagli = ids || bersagliDi(list, action).map((t) => t.id);
  const ref = timerRefOf(action);
  if (!bersagli.length) return esitoModifica({ perche: ref.id || ref.label || ref.all ? '' : PERCHE_NO.muto });
  const updated = [];
  const esiti = [];
  const rifiutate = [];
  for (const id of bersagli) {
    const r = await FiloMem.ripartiTimer(id, come.ripeti ? { ripeti: true } : { ms: come.minuti * 60_000 });
    if (r.timer) {
      updated.push(r.timer);
      esiti.push(comEAndata(r));
    } else {
      const t = list.find((x) => x.id === id);
      rifiutate.push({ nome: t ? describeTimerEntry(t) : '', perche: PERCHE_NO[r.motivo] || PERCHE_NO.valori });
    }
  }
  return esitoModifica({ updated, esiti, rifiutate });
}

async function azioneModificaSveglia(action) {
  const ids = Array.isArray(action._targetIds) ? action._targetIds : null;
  const come = ripartenza(action);
  if (come) return ripartiDaParole(action, ids, come);
  const valori = {
    time: action.orario ?? action.time ?? action.at ?? action.nuovoOrario,
    repeat: action.ripeti ?? action.repeat ?? action.giorni ?? action.days,
    seconds: action.secondi ?? action.seconds,
  };
  // Un «posponi» a zero da solo non sposta niente: rimetterebbe una sveglia che si ripete alla sua ora dicendola spostata.
  if (action.posponi != null && !Object.values(valori).some((v) => (Array.isArray(v) ? v.length : v))) {
    return esitoModifica({ perche: PERCHE_NO.minuti });
  }
  const r = await FiloMem.updateTimersByRef(ids ? { ids } : timerRefOf(action), valori);
  const updated = r.updated || [];
  const fatte = new Set(updated.map((t) => t.id));
  const rifiutate = (r.trovati || []).filter((t) => !fatte.has(t.id)).map((t) => ({ nome: describeTimerEntry(t), perche: PERCHE_NO.valori }));
  return esitoModifica({ updated, rifiutate });
}

// `nomi` imbusta ciò che viene dalle etichette: non è parola di Filo.
function esitoPerModello(action, output, nomi) {
  const come = ripartenza(action);
  const fatte = !come ? 'Spostate' : come.ripeti ? 'Ripartite da capo con la loro durata' : `Posposte di ${come.minuti} minuti`;
  const righe = [];
  if (output.updated.length) righe.push(`${fatte}:\n${nomi(output.esiti || output.updated)}`);
  const perMotivo = new Map();
  for (const x of output.rifiutate || []) perMotivo.set(x.perche, [...(perMotivo.get(x.perche) || []), x.nome].filter(Boolean));
  for (const [perche, quali] of perMotivo) righe.push(`NON toccate (${perche})${quali.length ? `:\n${nomi(quali)}` : '.'}`);
  if (!righe.length && output.error) righe.push(`Niente è cambiato: ${output.error}.`);
  if (!righe.length) return 'Nessuna sveglia o timer corrispondeva: niente è cambiato. Non ripetere uguale: chiedi all\'utente quale intende.';
  if (!output.updated.length) righe.push('Non ripetere uguale: di\' all\'utente il motivo in una riga.');
  return righe.join('\n');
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
      : bersagliDi(list, action);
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
  esitoPerModello,
};

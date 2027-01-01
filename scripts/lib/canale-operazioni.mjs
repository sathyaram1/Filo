// Il canale per le operazioni del biglietto: segnala, rapporto, sporca, confronto e la spesa di un compito.
// Uno dei pezzi che scripts/routine-channel.mjs riesporta (#2495).

import { ROOT, call, fraseDelNo } from './canale-chiamate.mjs';

export async function compare(t, mine, opts) {
  const { status, body } = await call('routineCompare', { ticket: t, mine }, opts);
  return { ok: status === 200 && !!(body && body.ok), same: !!(body && body.same) };
}

/**
 * Autodichiarazione (SPEC-DOMANDE.md §1.2, #1148): chi lavora ha letto qualcosa che il server non vede (una pagina, un
 * file fuori dal repo) e si dichiara sporco. Da qui in poi ciò che scrive nasce non fidato; nessuna strada fa il contrario.
 */
export async function sporca(t, motivo, opts) {
  const { status, body } = await call('routineSporca', { ticket: t, motivo: String(motivo || '') }, opts);
  if (status === 200 && body && body.ok) return { outcome: 'ok', fiducia: body.fiducia };
  if (status === 404) return { outcome: 'fault', reason: 'routineSporca non è ancora pubblicata sul server' };
  return { outcome: status >= 500 || status === 0 ? 'fault' : 'refused', reason: String((body && body.reason) || `http_${status}`), ...fraseDelNo(body) };
}

/**
 * Un'operazione del biglietto (#1153, SPEC-DOMANDE.md §5): `segnala` e `rapporto`, e quelle del suo ambito. Il server
 * decide cosa si può fare: qui si porta la richiesta e si riporta la risposta com'è.
 * @returns {{ outcome:'ok'|'refused'|'fault', body?, reason?, detail? }}
 */
export async function operazione(t, op, dati, opts) {
  const { status, body } = await call('routineOperazione', { ticket: t, op: String(op || ''), dati: dati && typeof dati === 'object' ? dati : {} }, opts);
  if (status === 200 && body && body.ok) return { outcome: 'ok', body };
  if (status === 404 && !(body && body.reason)) return { outcome: 'fault', reason: 'routineOperazione non è ancora pubblicata sul server' };
  return {
    outcome: status >= 500 || status === 0 ? 'fault' : 'refused',
    reason: String((body && body.reason) || `http_${status}`),
    detail: String((body && body.detail) || ''),
  };
}

/**
 * La riga di `segnala` riuscita. Un rosso su main già aperto il server lo fa nota (#2226, risposta `nota: true` col
 * numero del feedback che lo copre): la riga lo dice, perché chi l'ha scritta non riprovi né cerchi altrove. Con
 * `fusioneAMeta` la nota è sulla pratica fusa a metà, i cui due main non si accordano ancora (#2584). `note`: i
 * feedback che hanno ricevuto la nota, se il testo nominava più prove seguite da più d'uno, o anche prove nuove (#3299).
 */
export function testoSegnalaRiuscita(body = {}) {
  const note = Array.isArray(body.note) ? body.note.join(', ') : '';
  const dove = (body.nota && note) || body.num || body.id;
  if (body.nota && body.fusioneAMeta) return `OK: aggiunta come nota a ${dove}, fuso a metà (l'app su main di Filo, il server non ancora): il rosso del server può venire da lì. Non riprovare: se resta dopo la fusione intera lo dice la pubblicazione del server.`;
  if (body.nota) return `OK: aggiunta come nota a ${dove}, che ${note ? 'seguono' : 'segue'} già lo stesso rosso su main: non riprovare.`;
  const resto = note ? ` per le sole prove nuove; quelle già seguite sono una nota su ${note}` : '';
  return `OK: segnalazione ${dove} aperta (${body.fiducia === 'fidato' ? 'fidata' : 'non fidata'})${resto}.`;
}

/** La riga di `rapporto` riuscito: un parziale (#2303.1) lascia il compito aperto, e chi lavora deve saperlo. PURA. */
export function testoRapportoRiuscito(body = {}) {
  if (body.parziale) {
    return `OK: rapporto parziale salvato${body.perIlRicorrente ? ': se la corsa si ferma, chi riparte riceve questo' : ''}. Il compito resta aperto: alla fine consegna il rapporto finale, senza --parziale.`;
  }
  return `OK: rapporto consegnato${body.chiuso ? `, ${body.compito} chiuso` : ''}.`;
}

/**
 * La spesa della corsa del compito del biglietto, misurata come la misura la veglia (#2303.1), su stderr o su stdout.
 * Best-effort: una misura che non riesce non tocca l'esito del comando. → true se c'era un tetto da dire.
 */
export async function stampaSpesa(biglietto, { suOut = false } = {}) {
  try {
    const { spesaDelCompito, testoSpesa } = await import('./veglia-worker.mjs');
    const riga = testoSpesa(await spesaDelCompito({ root: ROOT, ticket: biglietto }));
    if (riga) (suOut ? console.log : console.error)(riga);
    return !!riga;
  } catch (_) {
    return false;
  }
}

/** I dati di un'operazione dalla riga (`'{"id":"…"}'`) o da stdin; '' → {}. PURA. → { dati } | { errore } */
export function datiOperazione(grezzo) {
  const t = String(grezzo || '').trim();
  if (!t) return { dati: {} };
  let dati;
  try { dati = JSON.parse(t); } catch (e) { return { errore: `i dati sono un oggetto JSON, per esempio '{"id":"abc"}': ${e.message}` }; }
  if (!dati || typeof dati !== 'object' || Array.isArray(dati)) return { errore: 'i dati sono un oggetto JSON, per esempio \'{"id":"abc"}\'' };
  return { dati };
}

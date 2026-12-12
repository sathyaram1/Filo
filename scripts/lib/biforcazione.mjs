// Riconosce da quale conversazione riparte una sessione col nome nuovo (biforcazione, #3140): Claude Code non nomina
// la madre, ma l'avvio porta i token del contesto e da quanto è arrivata l'ultima risposta, e la trascrizione della
// madre ha quella risposta. Mai un'eccezione; nel dubbio nessuna madre. Regole: tests/unit/biglietto.test.mjs.

import { closeSync, openSync, readSync, statSync } from 'node:fs';

// L'ora dell'avvio e quella della risposta nella trascrizione si scostano di poco: largo sui ritardi del gancio.
export const TOLLERANZA_MADRE_MS = 2 * 60 * 1000;
// Si legge la coda della trascrizione: la risposta da cui si biforca è fra le ultime.
export const CODA_TRASCRIZIONE = 8 * 1024 * 1024;

function coda(path) {
  let fd = null;
  try {
    const n = statSync(path).size;
    const quanti = Math.min(n, CODA_TRASCRIZIONE);
    const buf = Buffer.alloc(quanti);
    fd = openSync(path, 'r');
    readSync(fd, buf, 0, quanti, n - quanti);
    const righe = buf.toString('utf8').split('\n');
    return quanti < n ? righe.slice(1) : righe;
  } catch (_) {
    return [];
  } finally {
    if (fd !== null) { try { closeSync(fd); } catch (_) { /* niente */ } }
  }
}

/** I token del contesto di una risposta, come li conta l'avvio (`context_tokens`). PURA. */
export function tokenDelContesto(usage) {
  const u = usage || {};
  return ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens', 'output_tokens']
    .reduce((s, k) => s + (Number(u[k]) || 0), 0);
}

/** La trascrizione `path` ha una risposta con `token` di contesto arrivata verso `quandoMs`? */
export function haLaRisposta(path, token, quandoMs) {
  for (const riga of coda(path)) {
    if (!riga.includes('"assistant"') || !riga.includes('"usage"')) continue;
    let e;
    try { e = JSON.parse(riga); } catch (_) { continue; }
    if (!e || e.type !== 'assistant' || !e.message || !e.message.usage) continue;
    if (tokenDelContesto(e.message.usage) !== token) continue;
    const t = Date.parse(e.timestamp);
    if (Number.isFinite(t) && Math.abs(t - quandoMs) <= TOLLERANZA_MADRE_MS) return true;
  }
  return false;
}

/**
 * Fra i biglietti `candidati` ({ ticket, fp, path, trascrizione }), quello della conversazione da cui nasce la sessione
 * dell'ingresso `input`. → { b } se ne combacia uno solo (copie dello stesso biglietto comprese), altrimenti { motivo }.
 */
export function madreDellaConversazione({ candidati = [], input = {}, nowMs = Date.now() } = {}) {
  const token = Number(input && input.context_tokens);
  const secondi = Number(input && input.seconds_since_last_response);
  if (!(token > 0) || !(secondi >= 0)) return { motivo: 'l’avvio non dice da quale conversazione riparte (niente context_tokens e seconds_since_last_response)' };
  const quando = nowMs - secondi * 1000;
  const trovati = new Map();
  let guardati = 0;
  for (const b of candidati) {
    if (!b || !b.trascrizione) continue;
    let mtime = 0;
    try { mtime = statSync(b.trascrizione).mtimeMs; } catch (_) { continue; }
    if (mtime < quando - TOLLERANZA_MADRE_MS) continue;
    guardati += 1;
    if (!trovati.has(b.fp) && haLaRisposta(b.trascrizione, token, quando)) trovati.set(b.fp, b);
  }
  if (trovati.size === 1) return { b: [...trovati.values()][0] };
  const ora = new Date(quando).toISOString();
  if (trovati.size > 1) return { motivo: `${trovati.size} biglietti diversi hanno una risposta con ${token} token verso le ${ora}: madre ambigua` };
  return { motivo: `nessuna delle ${guardati} trascrizioni attive dei biglietti ha una risposta con ${token} token verso le ${ora}` };
}

// Dopo una compattazione il worker ritrova dal suo biglietto cartella, ramo, ruolo e fascicolo interi (#2792).
// Sola lettura: niente server, niente scritture. Regole: tests/unit/fascicolo.test.mjs.

import { spawnSync } from './lanci-nascosti.cjs';
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { baseCloni } from './clone-worker.mjs';
import { fileFascicolo, fileRuolo } from './consegna-file.mjs';
import { leggiMarcatoreBiglietto } from './routine-ticket.mjs';
import { repoDelLavoro } from './tools-pin.mjs';

/** Le cartelle dove può stare il promemoria del biglietto: il progetto degli strumenti, poi ogni clone dei worker. */
export function cartelleCandidate({ cloni = baseCloni(), progetto = repoDelLavoro() } = {}) {
  let figli = [];
  try { figli = readdirSync(cloni, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => join(cloni, d.name)); } catch (_) { /* nessun clone */ }
  return [...new Set([progetto, ...figli].filter(Boolean).map((c) => resolve(c)))];
}

function ramoDi(cartella) {
  const r = spawnSync('git', ['-C', cartella, 'rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  return r.status === 0 ? String(r.stdout || '').trim() : '';
}

export function trovaFascicolo(ticket, { cartelle = cartelleCandidate(), base, ramo = ramoDi } = {}) {
  const t = String(ticket || '').trim();
  if (!t) return { ok: false, why: 'manca il biglietto: --ticket <biglietto>, quello del tuo prompt' };
  const clone = cartelle.find((c) => String(leggiMarcatoreBiglietto(c)?.ticket || '').trim() === t);
  if (!clone) return { ok: false, why: `nessuna cartella di lavoro porta questo biglietto (guardate: ${cartelle.join(', ') || 'nessuna'})` };
  const ruolo = fileRuolo(clone, base);
  const fascicolo = fileFascicolo(clone, base);
  return { ok: true, clone, ramo: ramo(clone), ruolo: existsSync(ruolo) ? ruolo : '', fascicolo: existsSync(fascicolo) ? fascicolo : '' };
}

/** Le righe per chi ha perso il ruolo nel riassunto. PURA. */
export function testoFascicolo(r) {
  if (!r || !r.ok) return `Fascicolo non trovato: ${r?.why || 'motivo ignoto'}. Senza ruolo non si prosegue a memoria: rilascia il biglietto con --ripresa e dove eri arrivato (routine-channel.mjs, accanto a dispatch.mjs), e chi riprende parte dal tuo ramo e dal tuo piano.`;
  const manca = (f, cosa) => f || `(${cosa} non c'è: la consegna l'ha stampato senza file)`;
  return [
    `Cartella del lavoro: ${r.clone}`,
    `Ramo: ${r.ramo || '(non letto)'}`,
    `Ruolo, intero: ${manca(r.ruolo, 'il file del ruolo')}`,
    `Fascicolo (il payload), intero: ${manca(r.fascicolo, 'il file del fascicolo')}`,
    'Rileggili tutti e due per intero, con Read e senza intervalli di righe, prima del passo dopo. Le decisioni già prese stanno nel piano consegnato e nei commit del ramo.',
  ].join('\n');
}

// routine-ticket.mjs — il biglietto del giro in corso, ritrovabile da solo.
//
// PERCHÉ ESISTE
//   Il biglietto arriva all'orchestratore, che lo passa al lavoratore. Ma le
//   consegne (verdetti, cambi di stato, note, nuovi feedback) le fanno script
//   diversi, invocati in momenti diversi: pretendere che il lavoratore si
//   ricordi di passare il biglietto a ognuno di loro è la stessa scommessa che
//   sulla provenienza dei feedback si è già persa — su decine di ritrovamenti
//   uno solo risultava firmato giusto, finché a firmare doveva pensarci chi
//   lavorava.
//
//   Quindi lo scrive `dispatch.mjs`, che il biglietto ce l'ha per costruzione, e
//   chi consegna lo rilegge da qui senza doverci pensare.
//
// IL FILE
//   `.claude/routine-ticket.json`, accanto agli altri marcatori di sessione e
//   con la stessa natura: EFFIMERO, locale alla macchina, gitignorato. Non
//   finisce mai in un commit, e non è un segreto che valga: apre UN feedback,
//   per la durata di UN semaforo, e muore col semaforo. È l'opposto della
//   chiave privata, che apriva tutto e viveva nell'ambiente di chiunque.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { identitaContenitore } from './memoria-contenitore.mjs';
import { pinnedRepoRoot } from './tools-pin.mjs';

// Oltre questa età il marcatore non è più credibile: il semaforo lato server
// dura al massimo otto ore, quindi un biglietto più vecchio è certamente morto
// e riprovarci significa solo prendersi un rifiuto.
export const MAX_AGE_MS = 9 * 60 * 60 * 1000;

export function ticketFile(root) {
  return resolve(root, '.claude', 'routine-ticket.json');
}

/**
 * La forma lunga di un biglietto del server (32 byte in base64url, 43 caratteri). Nessuna opzione è
 * lunga così: con questa forma un trattino davanti (1 su 64) o due (1 su 4096) non fanno un'opzione. PURA.
 */
export function haFormaDiBigliettoVero(v) {
  return /^[A-Za-z0-9_-]{32,}$/.test(String(v || ''));
}

/**
 * Questo valore ha la FORMA di un biglietto? PURA. Ogni flag cade fuori: `-h` per la lunghezza, i `--…`
 * se non hanno la forma lunga. Serve a dispatch e al canale, che la regola la chiedono qui.
 */
export function looksLikeTicket(v) {
  const s = String(v || '');
  return /^[A-Za-z0-9_-]{16,}$/.test(s) && (!s.startsWith('--') || haFormaDiBigliettoVero(s));
}

const NOMI_A_MANO = ['--ticket', '--biglietto'];

/**
 * Il biglietto passato a mano, con UNA regola per il canale e per le registrazioni (#587): `--ticket` o
 * `--biglietto`, col codice dopo o col segno uguale, in ogni posizione; ripetuto vale solo se identico.
 * Codice mancante, vuoto o senza la forma di un biglietto si ferma qui, prima del server. PURA.
 * @returns {{ args: string[], ticket: string } | { errore: string }}
 */
export function leggiBigliettoAMano(list) {
  const lista = Array.isArray(list) ? list.map((a) => String(a)) : [];
  const args = [];
  const visti = [];
  for (let i = 0; i < lista.length; i++) {
    const a = lista[i];
    const nome = NOMI_A_MANO.find((n) => a === n || a.startsWith(`${n}=`));
    if (!nome) { args.push(a); continue; }
    let v = '';
    if (a === nome) {
      const dopo = lista[i + 1];
      if (dopo !== undefined && !(dopo.startsWith('--') && !haFormaDiBigliettoVero(dopo))) { v = dopo; i += 1; }
    } else {
      v = a.slice(nome.length + 1);
    }
    v = v.trim();
    if (!v) return { errore: `${nome} vuole il codice del biglietto subito dopo di sé (è nelle istruzioni con cui sei partito).` };
    if (!looksLikeTicket(v)) return { errore: `${nome} «${v.slice(0, 24)}» non ha la forma di un biglietto: il codice è quello nelle istruzioni con cui sei partito.` };
    visti.push(v);
  }
  const diversi = [...new Set(visti)];
  if (diversi.length > 1) {
    return { errore: `Due biglietti diversi passati a mano (${diversi[0].slice(0, 12)}… e ${diversi[1].slice(0, 12)}…): passane uno solo.` };
  }
  return { args, ticket: diversi[0] || '' };
}

/** Il marcatore è ancora credibile? PURA. */
export function isFresh(marker, nowMs = Date.now(), maxAgeMs = MAX_AGE_MS) {
  if (!marker || typeof marker.ticket !== 'string' || !marker.ticket) return false;
  const t = Date.parse(String(marker.since || ''));
  if (!Number.isFinite(t)) return false;
  return nowMs - t <= maxAgeMs && nowMs - t >= -60 * 1000;
}

export function writeTicket(root, ticket) {
  const t = String(ticket || '').trim();
  if (!t) return null;
  try {
    mkdirSync(resolve(root, '.claude'), { recursive: true });
    // Il timbro del gancio di salvataggio è del biglietto di prima: col nuovo varrebbe come suo lavoro vivo (#1480).
    if (String((readMarkerFrom(root) || {}).ticket || '') !== t) rmSync(resolve(root, '.claude', 'routine-beat-hook.stamp'), { force: true });
    // Il contenitore in cui è nato: la veglia ne riconosce la ripartenza sotto il worker (#4028).
    const macchina = identitaContenitore();
    const marker = { ticket: t, since: new Date().toISOString(), ...(macchina ? { macchina } : {}) };
    writeFileSync(ticketFile(root), JSON.stringify(marker, null, 2) + '\n', 'utf8');
    return marker;
  } catch (_) {
    // Best-effort: non poter ricordare il biglietto è una perdita di comodità,
    // non un motivo per non consegnare il lavoro.
    return null;
  }
}

/**
 * Il tetto di costo della corsa di un compito (#2303) nel marcatore del suo biglietto: lo legge la veglia di chi guida il
 * giro. Solo sul marcatore di QUEL biglietto; un tetto non positivo lo toglie. Best-effort: false se non scritto.
 */
export function annotaTetto(root, ticket, tettoUsd) {
  const m = readMarkerFrom(root);
  if (!m || String(m.ticket || '') !== String(ticket || '')) return false;
  const usd = Number(tettoUsd);
  const out = { ...m };
  if (Number.isFinite(usd) && usd > 0) out.tettoUsd = usd; else delete out.tettoUsd;
  try {
    writeFileSync(ticketFile(root), JSON.stringify(out, null, 2) + '\n', 'utf8');
    return true;
  } catch (_) {
    return false;
  }
}

export function clearTicket(root) {
  try {
    const f = ticketFile(root);
    if (existsSync(f)) rmSync(f, { force: true });
  } catch (_) { /* best-effort */ }
}

function readMarkerFrom(dir) {
  try {
    const f = ticketFile(dir);
    if (!existsSync(f)) return null;
    const o = JSON.parse(readFileSync(f, 'utf8'));
    return o && typeof o === 'object' ? o : null;
  } catch (_) {
    return null;
  }
}

/** Il marcatore di QUESTA cartella com'è, fresco o no. null se non c'è. */
export function leggiMarcatoreBiglietto(root) {
  return readMarkerFrom(root);
}

/** Il biglietto del marcatore è finito (rilasciato, o morto per il battito)? PURA. */
export function bigliettoFinito(marker) {
  return !!(marker && marker.morto && typeof marker.morto === 'object' && Number.isFinite(Date.parse(String(marker.morto.ora || ''))));
}

/**
 * Segna nel marcatore che QUEL biglietto è finito (`perche`: rilasciato, dead_ticket, bad_ticket): da lì il gancio di
 * salvataggio non spedisce più e il suo timbro non vale come lavoro vivo (#1480). Il marcatore di un altro biglietto
 * non si tocca. Best-effort.
 */
export function segnaBigliettoFinito(root, ticket, perche, { now = Date.now() } = {}) {
  const t = String(ticket || '').trim();
  const m = readMarkerFrom(root);
  if (!t || !m || String(m.ticket || '') !== t) return false;
  if (bigliettoFinito(m)) return true;
  try {
    writeFileSync(ticketFile(root), JSON.stringify({ ...m, morto: { ora: new Date(now).toISOString(), perche: String(perche || '') } }, null, 2) + '\n', 'utf8');
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * Il biglietto del giro in corso, o '' se non c'è.
 *
 * Stessa precedenza del marcatore di ruolo: variabile esplicita > marcatore di
 * QUESTA directory (o del clone a cui è fissata, se è la copia degli
 * strumenti) > marcatore del checkout principale. L'ultimo passaggio
 * serve ai ruoli che lavorano dentro una cartella di lavoro separata, dove
 * `.claude/` è un'altra cartella ma il marcatore l'ha scritto dispatch nel
 * checkout principale.
 */
export function readTicket(root, { now = Date.now(), env = process.env } = {}) {
  const fromEnv = String((env && env.FILO_ROUTINE_TICKET) || '').trim();
  if (fromEnv) return fromEnv;
  const marker = readFreshMarker(root, now);
  return marker ? marker.ticket : '';
}

/** Il marcatore fresco: questa directory, il clone di una copia fissata, il checkout principale. null se non c'è. */
function readFreshMarker(root, now = Date.now()) {
  const here = readMarkerFrom(root);
  if (isFresh(here, now)) return here;

  // Uno strumento lanciato dalla copia fissata passa la radice della copia: il marcatore sta nel clone del lavoro (#2841).
  const clone = pinnedRepoRoot(root);
  if (clone && clone !== resolve(root)) return readFreshMarker(clone, now);

  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'],
      { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }).trim();
    if (common) {
      const main = readMarkerFrom(resolve(common, '..'));
      if (isFresh(main, now)) return main;
    }
  } catch (_) { /* niente git o repo nudo: pazienza */ }

  return null;
}

/**
 * Da quando vale il biglietto di questo giro (il `since` del marcatore
 * fresco, ISO), o '' senza marcatore. Serve al rapporto di fine sessione per
 * contare solo quello che è successo da allora.
 */
export function readTicketSince(root, { now = Date.now(), ticket = '' } = {}) {
  const marker = readFreshMarker(root, now);
  // Il marcatore di un altro biglietto (un worker morto prima di dispatch) farebbe ricontare il giro di prima.
  if (marker && ticket && marker.ticket !== String(ticket).trim()) return '';
  return marker && typeof marker.since === 'string' ? marker.since : '';
}

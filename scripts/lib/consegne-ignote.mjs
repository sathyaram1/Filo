// consegne-ignote.mjs — le consegne rimaste con l'esito ignoto, per impronta, ricordate fra un lancio e l'altro (#2810.2):
// il rilancio che lo strumento chiede, se riceve un no, non lo dice «non registrata». Fuori dal repo, mai un taglio che
// fermi una consegna: un file che non si legge vale come vuoto. Regole: tests/unit/consegnaIgnota.test.mjs.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { cartellaConsegna } from './consegna-file.mjs';

export const FILE_CONSEGNE_IGNOTE = 'consegne-ignote.json';
// Un rilancio arriva nei minuti dopo; un giorno copre anche un lavoro ripreso dopo una notte di canale giù.
const VALE_MS = 24 * 60 * 60 * 1000;
const TENUTE = 50;

export function fileConsegneIgnote(root) {
  return join(cartellaConsegna(root), FILE_CONSEGNE_IGNOTE);
}

function leggi(file) {
  try { return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) || {} : {}; } catch (_) { return {}; }
}

function scrivi(file, voci) {
  try {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    writeFileSync(file, JSON.stringify(voci), { encoding: 'utf8', mode: 0o600 });
  } catch (_) { /* la memoria è una rete: senza, il rilancio si giudica come la prima volta */ }
}

/** La voce di una consegna rimasta ignota a un lancio di prima, o null. */
export function consegnaIgnotaPrima(file, impronta, nowMs = Date.now()) {
  if (!file || !impronta) return null;
  const v = leggi(file)[impronta];
  return v && Number.isFinite(Number(v.atMs)) && nowMs - Number(v.atMs) < VALE_MS ? v : null;
}

export function ricordaConsegnaIgnota(file, impronta, intent, nowMs = Date.now()) {
  if (!file || !impronta) return;
  const voci = Object.entries(leggi(file)).filter(([k, v]) => k !== impronta && v && nowMs - Number(v.atMs) < VALE_MS);
  voci.push([impronta, { atMs: nowMs, intent: String(intent || '') }]);
  scrivi(file, Object.fromEntries(voci.slice(-TENUTE)));
}

export function dimenticaConsegnaIgnota(file, impronta) {
  if (!file || !impronta) return;
  const voci = leggi(file);
  if (!(impronta in voci)) return;
  delete voci[impronta];
  scrivi(file, voci);
}

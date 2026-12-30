// dispatch-disegno.mjs — il passo di disegno di un primo lavoro (#3488): dispatch prepara il fascicolo per l'agente che scrive la
// pagina prima del codice, e il blocco che dice a chi lavora come lanciarlo. Chi la consegna: routine-channel.mjs
// (`deliver pagina`). Regole e prove: tests/unit/disegno.test.mjs.

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { TOOLS_ROOT, absolutizeRecipe } from './tools-pin.mjs';
import { espandiInclusioni } from './role-text.mjs';
import { cartellaConsegna } from './consegna-file.mjs';
import { richiestaDalPayload } from './lettura-diff.mjs';
import { sezioneRichiesta } from '../lettura-diff.mjs';

export const RUOLO_DISEGNO = 'disegno.md';
export const FILE_FASCICOLO_DISEGNO = 'disegno-fascicolo.md';
export const FILE_PAGINA = 'disegno-pagina.md';

/** A chi si prepara il passo: il primo lavoro che non ha già una pagina. Se serve lo decide lui (resolver.md). PURA. */
export const passoDaPreparare = (ruolo, payload) => ruolo === 'new-work' && !(payload && typeof payload.pagina === 'string' && payload.pagina.trim());

/** Il prompt del sotto-agente: dove leggere e dove scrivere. Niente idee di chi lavora, o le seguirebbe. PURA. */
export function promptDelDisegno({ fascicolo, pagina, root }) {
  return `Leggi per intero il file \`${fascicolo}\` e fai quello che descrive: è il tuo ruolo, con la richiesta in fondo. Il manifesto è \`${join(root, 'src', 'shared', 'capabilities.js')}\`. Scrivi la pagina con Write in \`${pagina}\`, poi rispondi FATTO.`;
}

/** Il blocco che la consegna di un primo lavoro accoda al ruolo. PURA. */
export function testoDisegnoPronto(root, { dir = cartellaConsegna(root) } = {}) {
  const pagina = join(dir, FILE_PAGINA);
  return [
    '## Il passo di disegno, già pronto',
    '',
    'Il fascicolo di chi scrive la pagina (le sue istruzioni e la richiesta) è già su disco, e tu non lo apri. Il prompt del sotto-agente è questo, intero:',
    '',
    `> ${promptDelDisegno({ fascicolo: join(dir, FILE_FASCICOLO_DISEGNO), pagina, root: resolve(root) })}`,
    '',
    `La pagina arriva in \`${pagina}\`: è il file che passi a \`--pagina\`.`,
  ].join('\n');
}

/** Scrive il fascicolo: il ruolo intero, poi la richiesta com'è arrivata a chi lavora. → il percorso */
export function preparaDisegno(root, payload, { dir = cartellaConsegna(root), tools = TOOLS_ROOT } = {}) {
  const ruoli = resolve(tools, 'routines', 'roles');
  const ruolo = absolutizeRecipe(espandiInclusioni(readFileSync(resolve(ruoli, RUOLO_DISEGNO), 'utf8'), ruoli), tools, root);
  const richiesta = richiestaDalPayload(payload, ['codiceBusta', 'unite']);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  // Una pagina rimasta da un'altra consegna passerebbe per quella di questo lavoro.
  rmSync(join(dir, FILE_PAGINA), { force: true });
  const file = join(dir, FILE_FASCICOLO_DISEGNO);
  writeFileSync(file, `${ruolo.replace(/\s+$/, '')}\n\n${sezioneRichiesta(richiesta)}\n`, { encoding: 'utf8', mode: 0o600 });
  return file;
}

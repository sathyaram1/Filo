// Pubblica il testo della privacy sul database in Europa (#2825), tenuto pronto in transparency/bozze: lo mette nei due
// documenti e rigenera pagina e sito. Si lancia il giorno della migrazione, su un ramo: docs/trasloco-database.md.
// Prove: tests/unit/privacyEuropa.test.mjs.

import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const BOZZA = 'transparency/bozze/database-in-europa.json';
const GIORNI_COPIA = 7;
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
export const USO = 'Uso: npm run privacy:europa <giorno della migrazione, aaaa-mm-gg>';

const aParole = (iso) => { const [a, m, g] = iso.split('-').map(Number); return `${g === 1 ? '1º' : g} ${MESI[m - 1]} ${a}`; };
const dopoGiorni = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Un giorno che esiste davvero, scritto aaaa-mm-gg. PURA. */
export function giornoValido(s) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(String(s)) ? new Date(`${s}T00:00:00Z`) : null;
  return !!d && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** I documenti coi cambi applicati. Un cambio che non trova la sua frase, una volta sola, ferma tutto. PURA. */
export function applica(testi, cambi, giorno) {
  const nuovi = { ...testi };
  for (const c of cambi) {
    const pezzi = String(nuovi[c.file] || '').split(c.prima);
    if (pezzi.length !== 2) throw new Error(`${c.file}: ${pezzi.length < 2 ? 'non trovo' : 'trovo più volte'} «${c.prima.slice(0, 80)}…»: la bozza va riallineata al documento (o è già pubblicata)`);
    nuovi[c.file] = pezzi.join(c.dopo.replace('{GIORNO}', aParole(giorno)).replace('{FINE_COPIA}', aParole(dopoGiorni(giorno, GIORNI_COPIA))));
  }
  for (const f of Object.keys(nuovi)) nuovi[f] = nuovi[f].replace(/^updated: .*$/m, `updated: ${giorno}`);
  return nuovi;
}

export function leggiTutto(radice = ROOT) {
  const { cambi } = JSON.parse(readFileSync(join(radice, BOZZA), 'utf8'));
  const testi = {};
  for (const { file } of cambi) testi[file] = readFileSync(join(radice, 'transparency', file), 'utf8').replace(/\r\n/g, '\n');
  return { cambi, testi };
}

function main(argv) {
  const [giorno] = argv;
  if (argv.length !== 1 || !giornoValido(giorno)) { console.error(USO); return 2; }
  const { cambi, testi } = leggiTutto();
  const nuovi = applica(testi, cambi, giorno);
  for (const [f, t] of Object.entries(nuovi)) writeFileSync(join(ROOT, 'transparency', f), t);
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts', 'build-transparency.mjs')], { stdio: 'inherit', windowsHide: true });
  if (r.status !== 0) return 1;
  console.log(`Testo messo in ${Object.keys(nuovi).join(' e ')}, pagine rigenerate. Si pubblica fondendo questo ramo.`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.error(`privacy-europa: ${e.message}`); process.exitCode = 1; }
}

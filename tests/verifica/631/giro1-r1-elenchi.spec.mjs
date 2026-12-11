// #631 giro 1, rilievo 1: due lavori che aggiungono ciascuno un modello o un prompt nello stesso punto si univano da
// soli quando le tabelle stavano in constants.js; spostate in modelli.js e prompts.js devono unirsi ancora.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const require = createRequire(import.meta.url);
require(join(ROOT, 'src', 'shared', 'elenchiFusione.js'));
const E = globalThis.SN_ELENCHI_FUSIONE;
const leggi = (f) => readFileSync(join(ROOT, f), 'utf8');

function dueAggiunte(file, apertura, rigaMain, rigaRamo) {
  const base = leggi(file);
  const i = base.indexOf(apertura);
  expect(i, `${apertura} in ${file}`).toBeGreaterThanOrEqual(0);
  const fine = base.indexOf('\n', i) + 1;
  const con = (riga) => base.slice(0, fine) + riga + '\n' + base.slice(fine);
  return E.uniscaElenco({ file, base, main: con(rigaMain), ramo: con(rigaRamo) });
}

for (const [file, apertura, a, b] of [
  ['src/shared/modelli.js', 'const DEFAULT_MODELS = {', "    nuovaAzioneA: 'modello/a',", "    nuovaAzioneB: 'modello/b',"],
  ['src/shared/prompts.js', 'const PROMPTS = {', "    nuovoA: () => 'a',", "    nuovoB: () => 'b',"],
]) {
  test(`r1 ${file}: due righe aggiunte nello stesso punto da due lavori si uniscono come in constants.js`, () => {
    const r = dueAggiunte(file, apertura, a, b);
    expect(r.ok, r.motivo).toBe(true);
    expect(r.src).toContain(a.trim());
    expect(r.src).toContain(b.trim());
    expect(leggi('.gitattributes')).toMatch(new RegExp(`^${file.replace(/[.]/g, '\\.')} merge=elenchi$`, 'm'));
  });
}

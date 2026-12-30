// Quali file sono «la suite» e quanti casi scrivono, chiesto al raccoglitore di Playwright e al repo.
// Non lancia Playwright: lo usano le sentinelle di tests/unit, che devono restare veloci.
// Sentinelle: tests/unit/proveDeiGiri.test.mjs, tests/unit/suiteNumeri.test.mjs.

import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scorri } from './proveDeiGiri.mjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

// Anche i file non ancora committati: chi scrive una prova nel posto sbagliato
// deve trovarla rossa subito, non al primo salvataggio automatico.
export function nelRepo(sotto = '') {
  const out = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', ...(sotto ? [sotto] : [])], {
    cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26,
  });
  return [...new Set(out.split('\0').filter(Boolean).map((f) => f.replace(/\\/g, '/')))];
}

// Le regole del raccoglitore si riusano tali e quali: un elenco di estensioni
// riscritto qui lascia fuori il file battezzato in un modo non previsto. Il
// raccoglitore si legge all'import: si guarda il caso normale, senza la memoria dei giri.
let cfgCache;
export async function configRaccoglitore() {
  if (!cfgCache) {
    delete process.env.FILO_TEST_VERIFICA;
    const href = new URL(`file://${resolve(ROOT, 'playwright.config.js').replace(/\\/g, '/')}`).href;
    cfgCache = (await import(href)).default;
  }
  return cfgCache;
}

export const regexDi = (v) => (Array.isArray(v) ? v : [v]).filter((r) => r instanceof RegExp);
export const combacia = (r, s) => { r.lastIndex = 0; return r.test(s); };

export async function appartieneAllaSuite() {
  const cfg = await configRaccoglitore();
  const radice = ROOT.replace(/\\/g, '/');
  const dir = `${resolve(ROOT, cfg.testDir || '.').replace(/\\/g, '/')}/`;
  const match = regexDi(cfg.testMatch);
  const ignora = regexDi(cfg.testIgnore);
  if (!match.length) {
    throw new Error('il raccoglitore non dice più con quali nomi riconosce una prova: senza quello'
      + ' le sentinelle guarderebbero il vuoto e passerebbero sempre');
  }
  return (relativo) => {
    const assoluto = `${radice}/${relativo}`;
    return assoluto.startsWith(dir) && match.some((r) => combacia(r, assoluto))
      && !ignora.some((r) => combacia(r, assoluto));
  };
}

export async function specDellaSuite() {
  const dentro = await appartieneAllaSuite();
  const fuori = nelRepo('tests').filter(dentro);
  if (!fuori.length) throw new Error('nessuna prova raccolta: la sentinella si sta guardando allo specchio');
  return fuori;
}

/**
 * I casi che un sorgente scrive con un titolo (`test('…'`, `test.only`, `test.skip('…'`, `it(…)`).
 * È un minimo: un `test(` dentro un ciclo ne registra più d'uno, e qui conta uno. PURA.
 */
export function casiScritti(src) {
  return (scorri(src).codice.match(/(^|[^.\w$])(test|it)(\.(only|skip|fixme|fail|slow))?\s*\(\s*['"`]/g) || []).length;
}

// tabs.js è diviso per compito (#3039): chi ne legge il sorgente per percorso lo legge intero da qui.
// Le parti sono i file che tabs.js carica da src/main/tabs/ e che si dichiarano «nati da tabs.js» in testa.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MAIN = join(ROOT, 'src', 'main');
const ENTRATA = join(MAIN, 'tabs.js');
const MARCA = /nat[ie] da tabs\.js/i;

// I percorsi assoluti, nell'ordine in cui tabs.js li carica: lui per primo.
export function fileDelleSchede() {
  const testo = readFileSync(ENTRATA, 'utf8');
  const visti = new Set([ENTRATA]);
  for (const m of testo.matchAll(/require\('(\.\/tabs\/[^']+)'\)/g)) {
    const p = join(MAIN, `${m[1]}.js`);
    if (visti.has(p) || !existsSync(p)) continue;
    if (MARCA.test(readFileSync(p, 'utf8').split('\n').slice(0, 3).join('\n'))) visti.add(p);
  }
  return [...visti];
}

// Gli stessi, relativi alla radice del repo e con le barre normali.
export function percorsiDelleSchede() {
  return fileDelleSchede().map((p) => relative(ROOT, p).replace(/\\/g, '/'));
}

export function sorgenteSchede() {
  return fileDelleSchede().map((f) => readFileSync(f, 'utf8')).join('\n');
}

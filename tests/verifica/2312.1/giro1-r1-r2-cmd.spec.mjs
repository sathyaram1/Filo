// #2312.1 giro 1 — con cmd nelle Preferenze: la cartella resta fuori dalla ricerca anche per gli script (r1), o rientra
// per un nome scritto dal modello (r2). cmd qui non c'è: si guarda il testo che parte e quanto vale la variabile per ogni pezzo.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { riscrivi } = require('../../../src/main/services/programmiCmd.js');

const S32 = 'C:\\Windows\\System32';
const PATH_FINTO = {
  whoami: `${S32}\\whoami.exe`, findstr: `${S32}\\findstr.exe`, cmd: `${S32}\\cmd.exe`, forfiles: `${S32}\\forfiles.exe`,
  npm: 'C:\\nodejs\\npm.cmd',
};
const trova = (n) => PATH_FINTO[n.toLowerCase()] || null;

// true se il pezzo che contiene `nome` parte con la variabile definita. Dentro un tubo cmd riscrive il blocco per la
// cmd figlia con uno spazio prima di `&`: un `set V=` senza virgolette lì vale uno spazio, cioè definita.
function fuoriDallaRicerca(comando, nome) {
  const { testo, protetto } = riscrivi(comando, { trova });
  if (protetto) return true;
  const dove = testo.indexOf(nome);
  expect(dove, `${nome} non è nel testo che parte: ${testo}`).toBeGreaterThanOrEqual(0);
  const tubo = /(^|[^|])\|([^|]|$)/.test(testo);
  let valore = '';
  for (const m of testo.slice(0, dove).matchAll(/set (")?NoDefaultCurrentDirectoryInExePath=([^"&]*)"?&/g)) {
    valore = m[2] + (tubo && !m[1] ? ' ' : '');
  }
  return valore !== '';
}

for (const [comando, nome] of [
  ['.\\build.bat | findstr errore', '.\\build.bat'],
  ['.\\build.bat 2>&1 | findstr /i error', '.\\build.bat'],
  ['.\\build.bat "%USERPROFILE%\\uscita" && whoami', '.\\build.bat'],
  ['D: && cd progetto && npm run build', 'npm'],
  [':: compila\nnpm run build', 'npm'],
]) {
  test(`r1 lo script trova i suoi compagni: ${JSON.stringify(comando)}`, () => {
    expect(fuoriDallaRicerca(comando, nome)).toBe(false);
  });
}

for (const comando of ['forfiles /c "cmd /c whoami"', 'cmd,/c whoami']) {
  test(`r2 il nome scritto dal modello non si cerca nella cartella: ${comando}`, () => {
    const { testo, protetto } = riscrivi(comando, { trova });
    expect(protetto || !/(^|[\s"])whoami/.test(testo), testo).toBe(true);
  });
}

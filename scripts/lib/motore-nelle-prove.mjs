// Precaricato dal lanciatore degli unit solo quando Electron non è pronto (#1420): una prova che lancia il binario esce
// col messaggio e il comando per rimetterlo, invece di un ENOENT; le altre non lo vedono. Lo scaricamento lo ferma già
// ELECTRON_OVERRIDE_DIST_PATH, che il lanciatore mette. Sentinella: tests/unit/motoreMancante.test.mjs.
import cp from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { resolve, sep } from 'node:path';
import { promisify } from 'node:util';

const messaggio = process.env.FILO_MOTORE_NON_PRONTO;
const dist = String(process.env.ELECTRON_OVERRIDE_DIST_PATH || '').trim();

if (messaggio && dist) {
  const norma = (s) => (process.platform === 'win32' ? s.toLowerCase() : s);
  const base = norma(resolve(dist));
  const eIlMotore = (cmd) => typeof cmd === 'string' && norma(resolve(cmd)).startsWith(base + sep);
  for (const nome of ['spawn', 'spawnSync', 'execFile', 'execFileSync']) {
    const vero = cp[nome];
    const finto = function motoreNonPronto(cmd, ...resto) {
      if (eIlMotore(cmd)) throw new Error(messaggio);
      return vero.call(this, cmd, ...resto);
    };
    // promisify(execFile) dà { stdout, stderr } solo per la sua forma propria: senza, ogni prova che lo usa leggeva
    // undefined anche lontano dal motore (rossi del cancello senza Electron).
    const promessa = vero[promisify.custom];
    if (promessa) {
      finto[promisify.custom] = function motoreNonProntoPromessa(cmd, ...resto) {
        return eIlMotore(cmd) ? Promise.reject(new Error(messaggio)) : promessa.call(this, cmd, ...resto);
      };
    }
    cp[nome] = finto;
  }
  // Chi ha importato i nomi da node:child_process li vede cambiati solo così.
  syncBuiltinESMExports();
}

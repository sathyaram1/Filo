// Il lettore del sistema (src/main/services/statoSistema.js) in un Node a parte, con Electron, piattaforma e tempo finti.
// Il tempo del figlio passa a passi di 10 ms: giri, letture e validità dell'avviso si contano in tick, e una macchina
// carica non sposta niente (#1063). `corpo` stampa come ultima riga il JSON da confrontare.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { TETTO_ATTESA_MS } from './attese.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export function simula(corpo) {
  const MODULO = JSON.stringify(join(ROOT, 'src', 'main', 'services', 'statoSistema.js'));
  const codice = `
const { EventEmitter } = require('node:events');
const Module = require('node:module');
const { mock } = require('node:test');
mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.now() });
const pm = new EventEmitter();
const vero = Module._load;
const BrowserWindow = { getAllWindows: () => globalThis.__finestre || [] };
Module._load = function (r, ...a) { return r === 'electron' ? { powerMonitor: pm, app: { on() {} }, net: { isOnline: () => true }, BrowserWindow } : vero.call(this, r, ...a); };
const svuota = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
const attesa = async (ms) => {
  for (let fatto = 0; fatto < ms; fatto += 10) { await svuota(); mock.timers.tick(Math.min(10, ms - fatto)); }
  await svuota();
};
const storia = [];
const MODULO = ${MODULO};
const nota = (S) => storia.push(S.stato() && S.stato().batteria ? S.stato().batteria.collegata : null);
${corpo}`;
  return JSON.parse(execFileSync(process.execPath, ['-e', codice], { encoding: 'utf8', timeout: TETTO_ATTESA_MS }).trim().split('\n').pop());
}

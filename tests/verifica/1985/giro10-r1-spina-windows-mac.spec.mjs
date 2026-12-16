// Verifica #1985 giro 10: su Windows e su Mac, staccata la spina, il precarico dei link a schermo deve sapere che il
// portatile va a batteria. Il lettore dello stato del sistema gira in un Node a parte, con Electron e piattaforma finti.
import { test, expect } from '@playwright/test';
import { simula } from '../../helpers/statoSistemaFinto.mjs';

for (const piattaforma of ['win32', 'darwin']) {
  test(`r1 ${piattaforma}: senza la spina la pagina sa che è a batteria, e con la spina che non lo è`, () => {
    const storia = simula(`
Object.defineProperty(process, 'platform', { value: ${JSON.stringify(piattaforma)} });
let sulla = false;
pm.isOnBattery = () => sulla;
const S = require(MODULO);
const leggi = () => { try { return S.sullaBatteria(); } catch (e) { return 'errore: ' + e.message; } };
(async () => {
  const out = [leggi()];
  sulla = true; pm.emit('on-battery'); await attesa(50); out.push(leggi());
  sulla = false; pm.emit('on-ac'); await attesa(50); out.push(leggi());
  console.log(JSON.stringify(out)); process.exit(0);
})();`);
    expect(storia).toEqual([false, true, false]);
  });
}

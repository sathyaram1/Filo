// Solo per il confronto prima/dopo di #3710: si toglie prima della consegna.
import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { home } from './helpers/chatFinta.mjs';

test('confronto #3710: app Bluetooth a radio spenta', async ({ app }) => {
  await app.evaluate(async () => {
    const pc = { batteria: { livello: 70, inCarica: false, collegata: false }, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: { acceso: false, dispositivi: [] }, volume: { livello: 25, muto: false }, wifi: { acceso: true } };
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async btElenco() { return { ok: true, acceso: false, dispositivi: [{ indirizzo: '00:11:22:33:44:01', nome: 'MX Master 3', collegato: false, classe: 0x002580 }] }; },
      async btCerca() { return { ok: true, acceso: false, dispositivi: [] }; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => pc);
  });
  const page = await home(app);
  const voce = page.locator('#altro .dash-sis-voce[data-voce="bluetooth"]');
  await expect(voce).toHaveAttribute('title', /spento/i, { timeout: 8_000 });
  await voce.click();
  await expect(page.locator('#bluetoothApp .dash-bt-titolo')).toHaveText(/spento/, { timeout: 8_000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: join('tests', '.shots', '3710-confronto-spento.png') });
});

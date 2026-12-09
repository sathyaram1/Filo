// Prova di passaggio per il confronto prima/dopo del riquadro Bluetooth (#2395): si cancella dopo la consegna.
import { test, expect } from './fixtures/electron.mjs';
import { home } from './helpers/chatFinta.mjs';

test('riquadro Bluetooth con tre dispositivi, per la foto', async ({ app }) => {
  await app.evaluate(async () => {
    const pc = { batteria: { livello: 70, inCarica: false, collegata: false }, rete: { online: true, tipo: 'wifi', nome: 'Casa' },
      bluetooth: { acceso: true, dispositivi: ['i17'] }, volume: { livello: 25, muto: false }, wifi: { acceso: true } };
    const disp = [
      { indirizzo: '00:11:22:33:44:01', nome: 'TREVI XF 480 KB', collegato: false, classe: 0x240418 },
      { indirizzo: '00:11:22:33:44:02', nome: 'LG CM1560(0E)', collegato: false, classe: 0x240428 },
      { indirizzo: '00:11:22:33:44:03', nome: 'i17', collegato: true },
    ];
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async radio(p) { return { ok: true, acceso: p.acceso }; },
      async btElenco() { return { ok: true, acceso: true, dispositivi: disp.map((d) => ({ ...d })) }; },
      async btCollega(p) { return { ok: true, collegato: p.collega }; },
      async wifiElenco() { return { ok: true, acceso: true, reti: [], attuale: null }; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => pc);
  });
  const page = await home(app);
  const voce = page.locator('#altro .dash-sis-voce[data-voce="bluetooth"]');
  await expect(voce).toBeVisible({ timeout: 8_000 });
  await voce.click();
  await expect(page.locator('.dash-sis-box .dash-sis-elenco .sn-select-option')).toHaveCount(3, { timeout: 8_000 });
  await page.locator('.dash-sis-box').screenshot({ path: 'tests/.shots/2395-confronto.png' });
});

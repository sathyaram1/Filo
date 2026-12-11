// #2400 giro 3 — r3: in cima all'app Wi-Fi la rete collegata si chiama col nome vero mentre la sua riga dice «Casa».
import { test, expect } from '../../fixtures/electron.mjs';
import { home, ripristina } from '../../helpers/chatFinta.mjs';

const PARTENZA = {
  batteria: { livello: 70, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'TIM-1234' },
  bluetooth: { acceso: true, dispositivi: [] },
  volume: { livello: 25, muto: false },
  wifi: { acceso: true },
};

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null);
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null);
    globalThis.SN_RETI_WIFI._perProve.ripristina();
  }).catch(() => {});
  await ripristina(app).catch(() => {});
});

test('r3 la rete collegata ha lo stesso nome in cima all\'app e nella sua riga', async ({ app }) => {
  await app.evaluate(async (_, stato) => {
    await globalThis.SN_RETI_WIFI.segnaLetta();
    globalThis.__pc = stato;
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async radio(p) { return { ok: true, acceso: p.acceso }; },
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; },
      async wifiElenco() {
        return { ok: true, acceso: true, attuale: 'TIM-1234', reti: [{ nome: 'TIM-1234', attiva: true }], scansione: [{ ssid: 'TIM-1234', segnale: 90, sicurezza: 'personale' }] };
      },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
    globalThis.SN_RETI_WIFI._perProve.usaModelloFinto(async () => JSON.stringify({ nome: 'Casa', icona: 'casa' }));
  }, PARTENZA);
  const page = await home(app);
  const voce = page.locator('#altro .dash-sis-voce[data-voce="rete"]');
  await expect(voce).toBeVisible({ timeout: 8_000 });
  await voce.click();
  const app2 = page.locator('#wifiApp');
  await expect(app2.locator('.dash-wifi-rete[data-rete="TIM-1234"] .dash-sis-disp-nome')).toHaveText('Casa', { timeout: 8_000 });
  await expect(app2).toContainText('Collegato al Wi-Fi «Casa»');
});

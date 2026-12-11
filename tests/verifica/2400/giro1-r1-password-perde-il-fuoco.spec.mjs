// Verifica #2400 giro 1, rilievo 1: la password di una rete nuova si scrive con calma, e resta nel suo campo anche
// quando l'elenco si rilegge da sé; non finisce nella chat.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, ripristina } from '../../helpers/chatFinta.mjs';

const PARTENZA = {
  batteria: { livello: 70, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'TIM-1234' },
  bluetooth: { acceso: true, dispositivi: [] },
  volume: { livello: 25, muto: false },
  wifi: { acceso: true },
};

async function computerFinto(app) {
  await app.evaluate(async (_, a) => {
    globalThis.__pc = JSON.parse(JSON.stringify(a.stato));
    globalThis.__pcChiamate = [];
    const reti = [{ nome: 'TIM-1234', attiva: true }];
    const traccia = (nome, p) => globalThis.__pcChiamate.push([nome, p || {}]);
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async radio(p) { globalThis.__pc.wifi = { acceso: p.acceso }; return { ok: true, acceso: p.acceso }; },
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; },
      async wifiElenco() {
        traccia('wifiElenco');
        return { ok: true, acceso: true, attuale: 'TIM-1234', reti: reti.map((r) => ({ ...r })),
          scansione: [{ ssid: 'TIM-1234', segnale: 90, sicurezza: 'personale' }, { ssid: 'Bar Sole', segnale: 70, sicurezza: 'personale' }] };
      },
      async wifiCollega() { return { ok: true, confermato: true }; },
      async wifiNuova(p) { traccia('wifiNuova', p); return { ok: true, confermato: true }; },
      async wifiDimentica() { return { ok: true }; },
      async portale() { return null; },
      apriPortale() { return true; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
    // Nessun nome dal modello: a ridisegnare l'elenco basta la sua rilettura.
    globalThis.SN_RETI_WIFI._perProve.usaModelloFinto(async () => '{}');
  }, { stato: PARTENZA });
}

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null);
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null);
    globalThis.SN_RETI_WIFI._perProve.ripristina();
  }).catch(() => {});
  await ripristina(app).catch(() => {});
});

test('r1 la password scritta in sei secondi resta nel suo campo, Invio la usa e la chat resta vuota', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  const voce = page.locator('#altro .dash-sis-voce[data-voce="rete"]');
  await expect(voce).toBeVisible({ timeout: 8_000 });
  await voce.click();
  const appWifi = page.locator('#wifiApp');
  await appWifi.locator('.dash-wifi-rete[data-rete="Bar Sole"]').click();
  const campo = appWifi.locator('.dash-wifi-password input');
  await expect(campo).toBeFocused({ timeout: 8_000 });
  // Una persona che legge la password dal cartellino del router: un tasto ogni mezzo secondo.
  for (const c of 'giusta123456') {
    await page.keyboard.type(c);
    await page.waitForTimeout(500);
  }
  await expect(page.locator('#input')).toHaveValue('');
  await expect(campo).toHaveValue('giusta123456');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await app.evaluate(() => globalThis.__pcChiamate)).filter((c) => c[0] === 'wifiNuova').map((c) => c[1].password), { timeout: 8_000 })
    .toEqual(['giusta123456']);
});

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmState, confirmText } from '../../helpers/confirm.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const strumento = (id, name, args) => ({ toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });
test.afterEach(async ({ app }) => { await ripristina(app).catch(() => {}); });

test('terminale nella stessa chat dopo una ricerca', async ({ app }) => {
  await livelloAutonomia(app, 'default');
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true, shell: 'bash' } });
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({ async wifiElenco() { return { ok: true, acceso: true, attuale: 'Casa', reti: [{ nome: 'Casa', attiva: true, banda: '5' }], scansione: [{ ssid: 'Casa', segnale: 35, sicurezza: 'personale', bande: ['5'] }] }; } });
    globalThis.SN_RETI_WIFI._perProve.usaModelloFinto(null);
    globalThis.SN_WEB_SEARCH.search = async () => ({ provider: 'finto', results: [{ title: 'Lag', url: 'https://esempio.test/', content: 'la banda conta' }] });
  });
  const page = await home(app);
  await modelloFinto(app, [strumento('c1', 'CERCA_WEB', { query: 'lag wifi' }), { text: 'Cercato' },
    strumento('w1', 'WIFI', { elenca: true }), { text: 'WIFI' }, { text: 'WIFI2' }]);
  await chiedi(page, 'cerca perche il Wi-Fi va a scatti');
  await expect(page.locator('.dash-bubble', { hasText: 'Cercato' }).first()).toBeVisible({ timeout: 15_000 });
  await chiedi(page, 'controlla la rete Wi-Fi del computer');
  await page.waitForTimeout(4000);
  console.log('WIFI popup:', await confirmText(page));
  if (await confirmState(page)) { await clickConfirm(page, 'ok'); await page.waitForTimeout(3000); }
  await modelloFinto(app, [strumento('t1', 'ESEGUI_COMANDO', { comando: 'ping -c 1 127.0.0.1' }), { text: 'PING' }, { text: 'PING2' }]);
  await chiedi(page, 'misura il lag con un ping dal terminale');
  await page.waitForTimeout(5000);
  console.log('PING popup:', await confirmText(page), JSON.stringify(await confirmState(page)));
  await page.screenshot({ path: 'tests/.shots/3234-ping.png' });
  const c = await chiamateAlModello(app);
  console.log(c.length, JSON.stringify(c[c.length - 1].slice(-2)).slice(-900));
});

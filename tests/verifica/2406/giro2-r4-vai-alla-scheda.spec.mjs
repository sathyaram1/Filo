// #2406 giro 2 — dalla riga di una scheda di Filo che suona si arriva a quella scheda.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });

test('r4 il tasto destro sulla riga di una scheda che suona porta a quella scheda', async ({ app, openTab, testServer }) => {
  await app.evaluate(async () => {
    const pc = { batteria: { livello: 70 }, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 40, muto: false }, wifi: { acceso: true } };
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; },
      async wifiElenco() { return { ok: true, acceso: true, attuale: null, reti: [], scansione: [] }; },
      async audioElenco() { return { ok: true, porta: true, sessioni: [], ingressi: [], uscite: [{ id: 'casse', nome: 'Casse', attuale: true }] }; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => pc);
  });
  const page = await home(app);
  await testServer.openReady(openTab, `<!doctype html><title>Lofi radio</title><script>
    var c = new AudioContext(), o = c.createOscillator(); o.connect(c.destination); o.start(); c.resume();</script>`);
  const davanti = () => app.evaluate(({ BrowserWindow }) => {
    const f = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    return f.tabs.find((t) => t.id === f.activeId)?.title;
  });
  await app.evaluate(({ BrowserWindow }) => {
    const f = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    f.activate(f.tabs.find((y) => y.view.webContents.getURL().startsWith('filo://newtab')).id);
  });
  await page.locator('#altro .dash-sis-voce[data-voce="volume"]').click();
  const r = page.locator('#volumeApp .dash-vol-prog', { hasText: 'Lofi radio' });
  await expect(r).toBeVisible({ timeout: 12_000 });
  await r.click({ button: 'right', position: { x: 12, y: 8 } });
  await expect(menuDi(page).voce(/Metti muto/).first(), 'il menu della riga è aperto').toBeVisible();
  await expect(menuDi(page).voce(/scheda/i).first(), 'nel menu manca la voce che porta alla scheda').toBeVisible({ timeout: 3000 });
  await menuDi(page).voce(/scheda/i).first().click();
  await expect.poll(davanti).toBe('Lofi radio');
});

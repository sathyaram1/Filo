// Verifica #2092 giro 1: sonde su blocco delle schede e menu della linguetta.
import { test, expect } from '../../fixtures/electron.mjs';
import { tastoDestro, aspettaMenu, scegli, apriEAspetta, fotoDelMenu } from '../../helpers/menuLinguetta.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';

const schede = (shell) => shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).tabs
  .map((t) => ({ id: t.id, title: t.title, url: t.url, bloccata: t.bloccata })));

async function bloccaDalMenu(app, shell, id) {
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Duplica'));
  await scegli(app, 'Blocca');
  await expect.poll(async () => (await schede(shell)).find((t) => t.id === id)?.bloccata, { timeout: 8_000 }).toBe(true);
}

test('lucchetto su una scheda non attiva, tema chiaro e scuro', async ({ app, shell, testServer }) => {
  const a = await apriEAspetta(app, testServer.html('<title>Articolo lungo da leggere</title><p>uno'));
  await apriEAspetta(app, testServer.html('<title>Seconda pagina</title><p>due'));
  await bloccaDalMenu(app, shell, a);
  for (const tema of ['light', 'dark']) {
    await app.evaluate(({ nativeTheme }, t) => { nativeTheme.themeSource = t; }, tema);
    await new Promise((r) => setTimeout(r, 600));
    await shell.locator('#tabs').screenshot({ path: `tests/.shots/verifica-2092-lucchetto-${tema}.png` });
    await shell.locator(`.tab[data-id="${a}"]`).hover();
    await new Promise((r) => setTimeout(r, 900));
    await shell.screenshot({ path: `tests/.shots/verifica-2092-lucchetto-hover-${tema}.png`, clip: { x: 0, y: 0, width: 900, height: 120 } });
    await tastoDestro(shell, `.tab[data-id="${a}"]`);
    await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Sblocca'));
    await fotoDelMenu(app, `tests/.shots/verifica-2092-menu-bloccata-${tema}.png`);
    await shell.keyboard.press('Escape').catch(() => {});
  }
  await app.evaluate(({ nativeTheme }) => { nativeTheme.themeSource = 'system'; });
});

test('chat: il modello sa quali schede sono bloccate («sblocca quella bloccata»)', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await openTab(testServer.html('<title>Alfa</title><p>alfa'));
  await openTab(testServer.html('<title>Beta</title><p>beta'));
  const beta = (await schede(shell)).find((t) => t.title === 'Beta').id;
  await app.evaluate(({ BrowserWindow }, id) => {
    BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.bloccaScheda(id, true);
  }, beta);
  const h = (await schede(shell)).find((t) => String(t.url).startsWith('filo://newtab'));
  await shell.evaluate((id) => window.filoShell.tabs.activate(id), h.id);
  await modelloFinto(app, [{ text: 'ok' }]);
  await chiedi(page, 'sblocca la scheda che avevo bloccato');
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 10_000 }).toBeGreaterThan(0);
  const tutto = JSON.stringify((await chiamateAlModello(app))[0]);
  const riga = (tutto.match(/\d+\. [^\\]*Beta[^\\]*/) || [''])[0];
  expect(riga, 'la riga di Beta in TAB APERTE').not.toBe('');
  expect(riga, 'la riga di Beta non dice che è bloccata').toMatch(/bloccat/i);
  await ripristina(app);
});

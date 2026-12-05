// Verifica #1813 giro 1: «Nascondi questo riquadro» su una lista che cambia e dentro un riquadro, «Blocca questo sito»
// col blocco dei siti spento.
import { test, expect, apri, schede } from '../../helpers/reteFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const impostazioni = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).security);

async function paginaSu(app, url) {
  let p = null;
  await expect.poll(() => Boolean(p = app.windows().find((w) => w.url() === url)), { timeout: 8000, message: `nessuna pagina su ${url}` }).toBe(true);
  return p;
}

const pronta = (tab) => tab.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });

test('r1 un annuncio del sito in una lista di notizie: alla visita dopo, spostato di un posto, resta nascosto e le notizie no', async ({ app, shell, rete }) => {
  const card = (t, extra = '') => `<div class="card" style="width:360px;height:80px;margin:8px;${extra}">${t}</div>`;
  const ad = card('Offerta del giorno, sponsorizzato', 'background:#fc0');
  const url = rete.pagina('sito.test', '/feed', (n) => `<h1>NOTIZIE</h1><section class="feed">${n === 1
    ? card('Notizia uno') + ad + card('Notizia due')
    : card('Notizia tre') + card('Notizia uno') + ad + card('Notizia due')}</section>`);
  await apri(app, shell, url);
  const tab = await paginaSu(app, url);
  await pronta(tab);
  await tab.locator('.card', { hasText: 'Offerta del giorno' }).click({ button: 'right' });
  await menuDi(tab).scegli('Nascondi questo riquadro');
  await expect(tab.locator('.card', { hasText: 'Offerta del giorno' })).toBeHidden({ timeout: 5000 });
  // Alla visita dopo in cima è arrivata una notizia nuova: l'annuncio è sceso di un posto.
  await tab.reload();
  await expect(tab.locator('.card', { hasText: 'Notizia tre' })).toBeVisible();
  await tab.waitForTimeout(500);
  const visibili = await tab.evaluate(() => [...document.querySelectorAll('.card')].filter((c) => c.offsetParent !== null).map((c) => c.textContent));
  expect(visibili).toEqual(['Notizia tre', 'Notizia uno', 'Notizia due']);
});

test('r2 un annuncio in un riquadro dello stesso sito: il tasto destro sopra offre «Nascondi questo riquadro» e lo toglie', async ({ app, shell, rete }) => {
  rete.pagina('sito.test', '/banner', '<body style="margin:0;background:#fc0"><h2 id="ad">Offerta del giorno</h2></body>');
  const url = rete.pagina('sito.test', '/g', '<h1>TITOLO</h1><iframe id="f" src="/banner" width="400" height="150"></iframe><p>resto</p>');
  await apri(app, shell, url);
  const tab = await paginaSu(app, url);
  await pronta(tab);
  await tab.waitForTimeout(800);
  await tab.frameLocator('#f').locator('#ad').click({ button: 'right' });
  const riquadro = tab.frames().find((f) => f.url().endsWith('/banner'));
  const menu = menuDi(riquadro);
  await expect(menu.principale.first()).toBeVisible({ timeout: 5000 });
  await menu.scegli('Nascondi questo riquadro');
  await expect(tab.locator('#f')).toBeHidden({ timeout: 5000 });
});

test('r3 «Blocca questo sito» dal menu della scheda col blocco dei siti spento: il sito si chiude davvero', async ({ app, shell, rete }) => {
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { siteBlock: { enabled: false, blacklist: [] } } } }));
  const url = rete.pagina('sito.test', '/k', '<h1>SITO</h1>');
  await apri(app, shell, url);
  const id = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.activeId);
  // Lo stesso messaggio che manda la voce del menu della scheda.
  await shell.evaluate((i) => window.filoShell.message({ type: 'eccezione_sito', chi: 'bloccati', dentro: true, tabId: i }), id);
  await expect.poll(async () => (await impostazioni(app)).siteBlock.blacklist, { timeout: 5000 }).toEqual(['sito.test']);
  await expect.poll(async () => (await schede(app)).some((u) => /code=blocked/.test(u)), { timeout: 6000 }).toBe(true);
});

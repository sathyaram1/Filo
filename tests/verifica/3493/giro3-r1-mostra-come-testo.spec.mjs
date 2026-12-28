// «Mostra come testo» su un CSV mostra il testo anche se quel file era già in tabella nel lettore dell'Editor.
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const CSV = 'campione;peso\nA;12,5\nB;9,1\n';
const apriCon = (app, file) => app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
const foglio = (app) => aspettaFinestra(app, (w) => /^filo:\/\/foglio\//.test(w.url()), 'il foglio non si è aperto');
const editor = (app) => aspettaFinestra(app, (w) => /codice\.html\?f=/.test(w.url()), 'il lettore non si è aperto');
const pronta = (page) => page.waitForFunction(() => window.__filoCodice && window.__filoCodice.vista());
const dallEditor = (app, file) => app.evaluate(async (_e, p) => {
  const rq = process.mainModule.require;
  const win = rq('electron').BrowserWindow.getAllWindows().find((w) => w._filoTabs);
  await rq(rq('node:path').join(process.cwd(), 'src/main/services/fileCodice.js')).apriInSchede([p], win);
}, file);
const comeTesto = async (page) => {
  await expect(page.locator('.fg-corpo')).toContainText('12,5');
  await page.locator('.fg-corpo .fg-c').first().click({ button: 'right' });
  await menuDi(page).scegli('Mostra come testo');
};
const siVedeTesto = (app) => expect.poll(async () => {
  for (const w of app.windows()) if (w.url().includes('codice.html') && await w.evaluate(() => window.__filoCodice.mostrata() === '').catch(() => false)) return true;
  return false;
}, { timeout: 8000 }).toBe(true);
const fileCsv = () => { const f = join(cartellaInCasa('filo-3493-'), 'm.csv'); writeFileSync(f, CSV); return f; };

test('r1 il file è già aperto in tabella dall\'Editor: «Mostra come testo» mostra il testo', async ({ app }) => {
  const f = fileCsv();
  await home(app);
  await dallEditor(app, f);
  await pronta(await editor(app));
  await apriCon(app, f);
  await comeTesto(await foglio(app));
  await siVedeTesto(app);
});

test('r1 tabella scelta una volta nel lettore: «Mostra come testo» di nuovo mostra il testo', async ({ app }) => {
  const f = fileCsv();
  await home(app);
  await apriCon(app, f);
  const fg = await foglio(app);
  await comeTesto(fg);
  const ed = await editor(app);
  await pronta(ed);
  await ed.locator('#colonna [data-elemento="forma"]').click();
  await expect.poll(() => ed.evaluate(() => window.__filoCodice.mostrata())).toBe('tabella');
  await ed.waitForTimeout(600);
  await app.evaluate(({ BrowserWindow }) => {
    const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    t.closeTab(t.tabs.find((x) => /codice\.html/.test(x.url)).id);
  });
  await expect.poll(() => app.windows().some((w) => w.url().includes('codice.html'))).toBe(false);
  await comeTesto(fg);
  await pronta(await editor(app));
  await siVedeTesto(app);
});

test('r1 lettore dei fogli spento, file già in tabella dall\'Editor: «Apri con» mostra il testo', async ({ app }) => {
  const f = fileCsv();
  await home(app);
  await dallEditor(app, f);
  await pronta(await editor(app));
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ fogli: { inFilo: false } }));
  await apriCon(app, f);
  await siVedeTesto(app);
});

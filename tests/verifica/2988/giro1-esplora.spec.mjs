// Esplorazione della verifica di #2988: «/sito» nella home senza connessione.
import { test, expect } from '../../fixtures/electron.mjs';

async function newtab(app) {
  const scadenza = Date.now() + 10_000;
  while (Date.now() < scadenza) {
    const w = app.windows().find((x) => x.url().startsWith('filo://newtab'));
    if (w) { await w.waitForLoadState('domcontentloaded'); return w; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('la home non si è aperta');
}

async function finto(app, lettura) {
  await app.evaluate(async (_, l) => {
    globalThis.__sistemaFinto = l;
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__sistemaFinto);
  }, lettura);
}

const CON_RETE = { batteria: null, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: null };
const SENZA = { batteria: null, rete: { online: false }, bluetooth: null };

test('esplora: stato della piattaforma nel contenitore', async ({ app }) => {
  const info = await app.evaluate(async ({ net }) => {
    const dns = require('node:dns').promises;
    let g = null;
    try { await dns.lookup('google.com'); g = 'ok'; } catch (e) { g = e.code; }
    return { online: net.isOnline(), offline: globalThis.SN_SISTEMA_MAIN.offline(), google: g };
  }).catch((e) => ({ err: String(e) }));
  console.log('PIATTAFORMA', JSON.stringify(info));
});

test('esplora: rete agganciata ma DNS che non risponde a niente', async ({ app }) => {
  await finto(app, CON_RETE);
  const page = await newtab(app);
  await page.locator('#input').fill('/google.com');
  await page.locator('#input').press('Enter');
  await page.waitForTimeout(3000);
  const testi = await page.locator('.dash-bubble').allTextContents();
  console.log('CON_RETE', JSON.stringify(testi.slice(-2)));
  await page.screenshot({ path: 'tests/.shots/2988-con-rete.png' });
});

test('esplora: senza rete, poi Annulla, poi due invii', async ({ app }) => {
  await finto(app, SENZA);
  const page = await newtab(app);
  const t0 = Date.now();
  await page.locator('#input').fill('/google.com');
  await page.locator('#input').press('Enter');
  await expect(page.locator('.dash-bubble').last()).toContainText('connessione', { timeout: 8000 });
  console.log('TEMPO_RISPOSTA_MS', Date.now() - t0);
  await page.screenshot({ path: 'tests/.shots/2988-senza-rete-scuro.png' });
  console.log('INPUT_DOPO', JSON.stringify(await page.locator('#input').inputValue()), await page.locator('#input').getAttribute('class'));
  await page.locator('#input').fill('/google.com');
  await page.locator('#input').press('Enter');
  await page.waitForTimeout(1500);
  console.log('DUE_INVII', JSON.stringify(await page.locator('.dash-bubble').allTextContents()));
  await page.locator('.dash-bubble').last().getByRole('button', { name: 'Annulla' }).click();
  await page.waitForTimeout(500);
  console.log('DOPO_ANNULLA', JSON.stringify(await page.locator('.dash-bubble').allTextContents()), JSON.stringify(await page.locator('#input').inputValue()));
  await page.locator('#input').fill('/sitochenonesiste-qwz.com');
  await page.locator('#input').press('Enter');
  await page.waitForTimeout(1500);
  console.log('INESISTENTE', JSON.stringify((await page.locator('.dash-bubble').allTextContents()).slice(-1)));
  await page.emulateMedia({ colorScheme: 'light' });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'tests/.shots/2988-senza-rete-chiaro.png' });
  // la rete torna: il resolver del contenitore non risolve niente, quindi deve arrivare un «Non trovo» o l'apertura
  await finto(app, CON_RETE);
  await page.waitForTimeout(5000);
  console.log('RITORNO', JSON.stringify((await page.locator('.dash-bubble').allTextContents()).slice(-2)));
});

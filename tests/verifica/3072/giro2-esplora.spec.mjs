// Esplorazione del giro 2 (si cancella).
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda, GESTIONE } from '../../helpers/gestione.mjs';
import { accendi, spegni, azzera, metti, daOwner, rileggi, impostazioni, stato } from './finto.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
test.beforeAll(async () => { mkdirSync(SHOTS, { recursive: true }); await accendi(); });
test.beforeEach(() => azzera());
test.afterAll(spegni);

const riga = (page, voce) => page.locator(`.mg-pz-riga[data-voce="${voce}"]`);
async function gestione(openTab) {
  const page = await openTab(GESTIONE);
  await apriScheda(page, 'partenze');
  await expect(riga(page, 'theme')).toBeVisible({ timeout: 15_000 });
  return page;
}
const toast = async (g) => g.locator('.mg-toast').allTextContents().catch(() => []);

test('stress dei controlli', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await daOwner(app);
  const g = await gestione(openTab);
  const log = (...a) => console.log('>>', ...a);
  const n = riga(g, 'tabPreview.ritardoMs').locator('input');
  for (const v of ['999999', '', '-5', '12.5', '1e3', '300']) {
    await n.fill(v); await n.press('Enter');
    await g.waitForTimeout(500);
    log('ritardoMs', v, '→', await n.inputValue(), JSON.stringify(stato.partenze['tabPreview.ritardoMs'] || null), JSON.stringify(await toast(g)));
  }
  const vuoto = riga(g, 'notifications.breviSec').locator('input');
  for (const v of ['2,5', '2.5', '']) {
    await vuoto.click(); await vuoto.press('Control+A'); await vuoto.press('Delete'); await g.keyboard.type(v); await vuoto.press('Enter');
    await g.waitForTimeout(500);
    log('breviSec', v, '→', await vuoto.inputValue(), JSON.stringify(stato.partenze['notifications.breviSec'] || null), JSON.stringify(await toast(g)));
  }
  const t = riga(g, 'blocklist').locator('textarea');
  for (const v of ['https://Uno.it/x, due.it\n<img src=x onerror=alert(1)>', 'https://Uno.it/x\ndue.it', 'unosenzapunto', '']) {
    await t.fill(v); await t.blur();
    await g.waitForTimeout(500);
    log('blocklist', JSON.stringify(v), '→', JSON.stringify(await t.inputValue()), JSON.stringify(stato.partenze.blocklist || null), JSON.stringify(await toast(g)));
  }
  // clic in fretta
  const sw = riga(g, 'tabPreview.enabled').locator('.mg-switch');
  for (let i = 0; i < 5; i += 1) await sw.click({ delay: 0 });
  await g.waitForTimeout(2500);
  log('5 clic', await riga(g, 'tabPreview.enabled').locator('input').isChecked(), JSON.stringify(stato.partenze['tabPreview.enabled'] || null), stato.registro.length, (await impostazioni(app)).tabPreview.enabled);
  // server giù
  stato.guasto = 503;
  await riga(g, 'showHomeMessage').locator('.mg-switch').click();
  await g.waitForTimeout(700);
  log('503', await riga(g, 'showHomeMessage').locator('input').isChecked(), JSON.stringify(await toast(g)));
  stato.guasto = 0;
  await g.screenshot({ path: join(SHOTS, 'g2-gestione.png') });
  await g.locator('#pzRegistro summary').click();
  await g.waitForTimeout(700);
  await g.screenshot({ path: join(SHOTS, 'g2-registro.png') });
  log('registro', JSON.stringify(await g.locator('.mg-pz-cambio').allTextContents()));
  await g.locator('#pzCerca').fill('sicurezza popup');
  await g.waitForTimeout(200);
  log('cerca', JSON.stringify(await g.locator('.mg-pz-riga:not([hidden]) .mg-pz-nome').allTextContents()));
  await g.locator('#pzCerca').fill('volume');
  log('cerca volume', JSON.stringify(await g.locator('.mg-pz-riga:not([hidden]) .mg-pz-nome').allTextContents()));
  await g.locator('#pzCerca').fill('');
  await g.evaluate(() => document.querySelectorAll('.mg-pz-gruppo')[7].scrollIntoView());
  await g.screenshot({ path: join(SHOTS, 'g2-gestione-basso.png') });
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }));
  await g.evaluate(() => chrome.runtime.sendMessage({ type: SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await g.waitForTimeout(400);
  await g.evaluate(() => document.querySelectorAll('.mg-pz-gruppo')[9].scrollIntoView());
  await g.screenshot({ path: join(SHOTS, 'g2-gestione-scuro.png') });
  const strette = await g.evaluate(() => [...document.querySelectorAll('.mg-pz-chiusa')].filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent));
  log('tagliate', JSON.stringify(strette));
  log('nomi', JSON.stringify(await g.locator('.mg-pz-riga').evaluateAll((l) => l.map((r) => `${r.dataset.voce}|${r.querySelector('.mg-pz-nome').textContent}|${(r.querySelector('.mg-pz-chiusa') || {}).textContent || ''}`))));
});

test('ogni voce aperta: la partenza dell\'owner arriva, la pagina la mostra, e il tasto destro ci torna', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  const nuove = await app.evaluate(() => {
    const E = globalThis.SN_ELENCO_IMPOSTAZIONI;
    return Object.fromEntries(E.APERTE.map((p) => {
      const v = E.voce(p); const c = E.partenzaDelCodice(p);
      const x = v.tipo === 'si_no' ? !c : v.tipo === 'scelta' ? v.valori.find((y) => y !== c) : v.tipo === 'siti' ? ['uno.it'] : v.tipo === 'numero' ? (c === v.max ? v.min : v.max) : c;
      return [p, x];
    }));
  });
  metti(nuove);
  await rileggi(app);
  const s = await impostazioni(app);
  const leggi = (o, p) => p.split('.').reduce((x, k) => (x == null ? undefined : x[k]), o);
  const male = Object.entries(nuove).filter(([p, v]) => JSON.stringify(leggi(s, p)) !== JSON.stringify(v)).map(([p, v]) => [p, v, leggi(s, p)]);
  console.log('>> non arrivate', JSON.stringify(male));
  for (const pag of ['preferences/preferences.html', 'options/altro.html', 'options/options.html']) {
    const page = await openTab(`filo://${pag}`);
    await page.waitForTimeout(1500);
    const r = await page.evaluate(({ nuove: n }) => {
      const V = window.SN_VOCI_IMPOSTAZIONI; const M = window.SN_MENU_IMPOSTAZIONI;
      if (!V || !M) return 'senza menu';
      const campi = V.campi(M.paginaDi());
      return Object.entries(campi).filter(([, p]) => p in n).map(([id, p]) => {
        const el = document.getElementById(id);
        return el ? `${p}: ${JSON.stringify(n[p])} | ${el.type === 'checkbox' || el.type === 'radio' ? `${el.checked}${el.type === 'radio' ? `(${el.value})` : ''}` : el.value}` : `${p}: manca #${id}`;
      });
    }, { nuove });
    console.log('>>', pag, JSON.stringify(r, null, 1));
  }
  await rileggi(app);
  const g = await impostazioni(app);
  console.log('>> toccate dopo aver aperto le pagine', JSON.stringify(await app.evaluate(async () => (await globalThis.chrome.storage.local.get('settings')).settings._toccate)), g.theme);
});

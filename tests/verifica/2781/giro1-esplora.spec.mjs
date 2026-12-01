import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SHOTS = 'tests/.shots';
mkdirSync(SHOTS, { recursive: true });

const mappa = (page) => page.evaluate(() => [...document.querySelectorAll('#altro .dash-altro-cella')].map((c) => {
  const a = [...c.querySelectorAll('.dash-altro-app')].filter((x) => !x.hidden).map((x) => x.dataset.id || x.id).join('&');
  return `${c.closest('#altroFuori') ? 'F' : ''}${c.dataset.cella ?? '+'}:${a || '-'}`;
}).filter((x) => !x.endsWith(':-')).join(' '));
const fuori = (page) => page.evaluate(() => (document.querySelector('#altroFuori')?.innerText || '').replace(/\s+/g, ' '));
const PIENO = {
  batteria: { livello: 42, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'Casa di Anna' },
  bluetooth: { acceso: true, dispositivi: ['Cuffie'] },
};

test('esplora 3', async ({ app }) => {
  const log = [];
  await homeIntera(app);
  await app.evaluate(async (_, l) => { globalThis.__sistemaFinto = l; await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__sistemaFinto); }, PIENO);
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); w.setSize(1600, 950); });
  const page = await home(app);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#altro [data-voce="bluetooth"]')).toBeVisible({ timeout: 10_000 });
  const cella = (n) => page.locator(`#altro .dash-altro-griglia .dash-altro-cella[data-cella="${n}"]`);
  log.push('inizio ' + await mappa(page));
  await page.screenshot({ path: `${SHOTS}/v2781-pieno.png` });
  // il bluetooth sparisce: la sua cella?
  await app.evaluate((_, l) => { globalThis.__sistemaFinto = l; }, { ...PIENO, bluetooth: null });
  await expect(page.locator('#altro [data-voce="bluetooth"]')).toBeHidden({ timeout: 15_000 });
  log.push('senza bluetooth ' + await mappa(page));
  const btCella = '9';
  log.push('dom bt: ' + await page.evaluate(() => { const b = document.querySelector('[data-voce="bluetooth"]'); return b ? `${b.hidden} parent=${b.parentElement?.className}/${b.parentElement?.dataset.cella}` : 'assente'; }));
  log.push('cella 9 classi ' + await cella(9).getAttribute('class'));
  log.push('cella del bluetooth nascosto ' + btCella + ' vuota=' + (btCella != null && await cella(btCella).evaluate((c) => c.classList.contains('vuota'))));
  // ci metto un'app
  if (btCella != null) {
    await page.locator('#altro [data-id="bacheca"]').dragTo(cella(btCella));
    await page.waitForTimeout(400);
    log.push('bacheca nella cella del bluetooth ' + await mappa(page));
  }
  await app.evaluate((_, l) => { globalThis.__sistemaFinto = l; }, PIENO);
  await expect(page.locator('#altro [data-voce="bluetooth"]')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(400);
  log.push('bluetooth torna ' + await mappa(page));
  await page.screenshot({ path: `${SHOTS}/v2781-bt-torna.png` });
  // nascondi l'ora dal tasto destro
  await page.locator('#altro [data-id="ora"]').click({ button: 'right' });
  await page.getByText("Nascondi l'ora").click();
  await page.waitForTimeout(500);
  log.push('ora nascosta ' + await mappa(page));
  await page.locator('#altroPiu').click();
  await page.waitForTimeout(500);
  log.push('nel + : ' + await fuori(page));
  await page.screenshot({ path: `${SHOTS}/v2781-piu-ora.png` });
  // la rimetto trascinandola dal + nella griglia
  const oraFuori = page.locator('#altroFuori [data-id="ora"]');
  if (await oraFuori.count()) {
    await oraFuori.first().dragTo(cella(19)).catch((e) => log.push('drag dal + errore ' + e.message.split('\n')[0]));
    await page.waitForTimeout(500);
    log.push('ora rimessa ' + await mappa(page));
  } else log.push('ora non nel +');
  // ricarica
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(1500);
  log.push('dopo ricarica ' + await mappa(page));
  // chiedo a Filo a parole? solo verifico la capacità registrata
  log.push('capacità: ' + await app.evaluate(() => JSON.stringify((globalThis.SN_CAPABILITIES?.elenco || globalThis.SN_CAPABILITIES || []).filter?.((c) => /griglia|app della home|colonna/i.test(JSON.stringify(c))) || '').slice(0, 1500)));
  writeFileSync(`${SHOTS}/v2781-log3.txt`, log.join('\n'));
});

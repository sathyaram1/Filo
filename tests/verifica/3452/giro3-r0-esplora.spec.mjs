// Esplorazione del giro 3 (esce prima della registrazione).
import { test, expect } from '../../fixtures/electron.mjs';
import { davanti, menuDi } from '../../helpers/menuContestuale.mjs';
import { prepara, copione, avviaBonus, PAGINA, INPS, SHOTS } from './aiuto.mjs';

const UNICO = { titolo: 'Assegno unico', cosa: 'Un assegno.', ente: 'INPS', fonte: INPS, requisiti: ['Avere figli minorenni'] };

test('e1 selezione nella casella e fra i requisiti', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await prepara(app);
  await app.evaluate(() => {
    globalThis.__altre = [];
    const f = globalThis.SN_PROVIDERS.completeWithFallback;
    globalThis.SN_PROVIDERS.completeWithFallback = async (x) => { globalThis.__altre.push(JSON.stringify({ m: x.messages, zdr: x.attempts.map((a) => a.providerRouting?.zdr) })); return f(x); };
  });
  const page = await openTab(`${PAGINA}#bonus`);
  await avviaBonus(app, page, { comune: 'Torino' }, [UNICO, { ...UNICO, titolo: 'Mensa', fonte: 'https://www.comune.torino.it/mensa', ente: 'Comune di Torino', requisiti: ['Essere residente a Torino'] }]);
  await davanti(app, page);
  const stampa = async (n) => { for (const d of (await app.evaluate(() => globalThis.__altre)).slice(n)) { const i = d.search(/cassiere|residente a Torino|Comune di Torino/); console.log(i >= 0 ? `DATO ${d.slice(Math.max(0, i - 150), i + 90)}` : 'senza', d.slice(-22)); } };
  const quante = () => app.evaluate(() => globalThis.__altre.length);
  let n = await quante();
  const li = page.locator('.ric-risultato li', { hasText: 'residente' });
  await li.dblclick();
  await li.click({ button: 'right' });
  await page.waitForTimeout(3000);
  console.log('REQUISITO', await menuDi(page).scritte().catch(String), await page.evaluate(() => String(getSelection())));
  await stampa(n);
  await page.keyboard.press('Escape');
  await page.locator('.ric-dove').last().dblclick();
  await page.locator('.ric-dove').last().click({ button: 'right' });
  await page.waitForTimeout(3000);
  console.log('ENTE'); await stampa(n);
  await page.screenshot({ path: `${SHOTS}/e1-ente.png` });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Cambia i dati' }).click();
  await page.locator('#bonusDetto').fill('faccio il cassiere e ho un figlio con sordita');
  n = await quante();
  await page.locator('#bonusDetto').selectText();
  await page.locator('#bonusDetto').click({ button: 'right', position: { x: 60, y: 14 } });
  await page.waitForTimeout(3000);
  console.log('CASELLA', await menuDi(page).scritte().catch(String));
  await page.screenshot({ path: `${SHOTS}/e1-casella-sel.png` });
  await stampa(n);
});

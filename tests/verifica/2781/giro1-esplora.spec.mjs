import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const SHOTS = 'tests/.shots';
mkdirSync(SHOTS, { recursive: true });

const mappa = (page) => page.evaluate(() => [...document.querySelectorAll('#altro .dash-altro-cella')].map((c) => {
  const a = [...c.querySelectorAll('.dash-altro-app')].filter((x) => !x.hidden).map((x) => x.dataset.id || x.id).join('&');
  return `${c.closest('#altroFuori') ? 'F' : ''}${c.dataset.cella ?? '+'}:${a || '-'}`;
}).filter((x) => !x.endsWith(':-')).join(' '));

test('esplora 4', async ({ app }) => {
  const log = [];
  await homeIntera(app);
  await app.evaluate(async (_, l) => { globalThis.__sistemaFinto = l; await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__sistemaFinto); },
    { batteria: null, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: null });
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); w.setSize(1600, 950); });
  const page = await home(app);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(2500);
  log.push('desktop senza bt: ' + await mappa(page));
  await modelloFinto(app, [
    { toolCalls: [{ id: 'c1', name: 'CARTA_HOME', arguments: '{"operazione":"sposta","carta":"ora","posto":15}' }] },
    { text: 'Fatto.' },
  ]);
  await chiedi(page, "metti l'orologio al posto 15");
  await page.waitForTimeout(3000);
  log.push('dopo chat posto 15: ' + await mappa(page));
  await modelloFinto(app, [
    { toolCalls: [{ id: 'c2', name: 'CARTA_HOME', arguments: '{"operazione":"sposta","carta":"ora","verso":"cima"}' }] },
    { text: 'Fatto.' },
  ]);
  await chiedi(page, "metti l'orologio in cima");
  await page.waitForTimeout(3000);
  log.push('dopo chat cima: ' + await mappa(page));
  await modelloFinto(app, [
    { toolCalls: [{ id: 'c3', name: 'CARTA_HOME', arguments: '{"operazione":"sposta","carta":"bacheca","verso":"fondo"}' }] },
    { text: 'Fatto.' },
  ]);
  await chiedi(page, 'metti la bacheca in fondo');
  await page.waitForTimeout(3000);
  log.push('dopo chat bacheca fondo: ' + await mappa(page));
  await page.screenshot({ path: `${SHOTS}/v2781-chat-sposta.png` });
  writeFileSync(`${SHOTS}/v2781-log4.txt`, log.join('\n'));
});

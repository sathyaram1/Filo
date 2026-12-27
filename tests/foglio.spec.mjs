// #3495 — un foglio di calcolo o un CSV si apre in Filo come tabella, da «Apri con», da un link e dalla fila delle schede:
// si ordina, si filtra, si somma, si annulla, e riaperto è dov'era. Il file non cambia mai.
// I conti e i tipi delle celle: tests/unit/foglioLettore.test.mjs.

import { test, expect, aspettaFinestra } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from './helpers/percorsi.mjs';
import { home } from './helpers/chatFinta.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { BANCA, ods, xlsx } from './helpers/fogliFinti.mjs';

const scatta = (page, nome) => page.screenshot({ path: `tests/.shots/${nome}.png` }).catch(() => {});
const lettore = (app) => aspettaFinestra(app, (w) => /^filo:\/\/foglio\//.test(w.url()), 'il foglio non si è aperto nel lettore');
const apriCon = (app, file) => app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
const colonna = (page, n) => page.locator(`.fg-corpo .fg-riga .fg-c:nth-child(${n})`);

const PREVENTIVO = xlsx([
  { nome: 'Lavori', nascoste: [3], righe: [
    ['Voce', 'Prezzo'], ['Scavo', { n: 1200, s: 1 }], ['Massetto', { n: 850.5, s: 1 }], ['Sconto riservato', { n: -100, s: 1 }], ['Intonaco', { n: 640, s: 1 }],
  ] },
  { nome: 'Impianti', righe: [['Voce', 'Prezzo'], ['Caldaia a condensazione', { n: 2100, s: 1 }]] },
]);

test('il CSV della banca: ordina, filtra, annulla, somma, e riaperto è dov\'era', async ({ app }) => {
  const file = join(cartellaInCasa('filo-foglio-'), 'movimenti.csv');
  writeFileSync(file, BANCA);
  await home(app);
  await apriCon(app, file);
  let page = await lettore(app);
  const stato = page.locator('#stato');
  await expect(stato).toContainText('4 righe');
  await expect(page.locator('.fg-corpo')).toContainText('Bolletta luce perché tardi');
  await expect(page.locator('.fg-corpo')).toContainText('00123');

  const importo = page.locator('.fg-t', { hasText: 'Importo' });
  await importo.click();
  await expect(page.locator('.fg-corpo .fg-c', { hasText: /\d,\d\d/ })).toHaveText(['-112,05', '-61,30', '-45,20', '1.650,00']);

  // La spesa al supermercato: solo quel valore, e quanto fa.
  const m = menuDi(page);
  await page.locator('.fg-corpo .fg-c', { hasText: 'CONAD' }).first().click({ button: 'right' });
  await m.scegli('Mostra solo');
  await expect(stato).toContainText('2 di 4 righe');
  await importo.click({ modifiers: ['ControlOrMeta'] });
  await expect(stato).toContainText('-157,25');
  await scatta(page, 'foglio-banca');

  await page.keyboard.press('ControlOrMeta+z');
  await expect(stato).toContainText('4 righe');
  await expect(stato).not.toContainText('2 di 4');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(stato).toContainText('2 di 4 righe');

  // Chiuso e riaperto: il filtro è ancora lì.
  await app.evaluate(({ BrowserWindow }) => {
    const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    t.closeTab(t.activeId);
  });
  await expect.poll(() => app.windows().some((w) => w.url().startsWith('filo://foglio/'))).toBe(false);
  await apriCon(app, file);
  page = await lettore(app);
  await expect(page.locator('#stato')).toContainText('2 di 4 righe');
  expect(readFileSync(file).equals(BANCA), 'il file non è cambiato').toBe(true);
});

test('un foglio Excel lasciato sulla fila delle schede: fogli, righe nascoste, ricerca in tutto il file', async ({ app, shell }) => {
  const file = join(cartellaInCasa('filo-foglio-'), 'Preventivo.xlsx');
  writeFileSync(file, PREVENTIVO);
  await home(app);
  const s = await shell.context().newCDPSession(shell);
  const data = { items: [], files: [file], dragOperationsMask: 1 };
  const box = await shell.locator('.tab').first().boundingBox();
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x: box.x + 20, y: box.y + 10, data });
  const page = await lettore(app);
  await expect(page.locator('#stato')).toContainText('3 righe');
  await expect(page.locator('#stato')).toContainText('1 riga nascosta');
  await expect(page.locator('.fg-corpo')).not.toContainText('Sconto riservato');
  await page.locator('#stato').getByRole('button', { name: 'Mostra', exact: true }).click();
  await expect(page.locator('.fg-corpo')).toContainText('Sconto riservato');

  // «caldia»: la ricerca guarda in tutti i fogli e regge un errore di battitura.
  await page.keyboard.press('ControlOrMeta+f');
  await page.keyboard.type('caldia');
  await page.getByText('Caldaia a condensazione').first().click();
  await expect(page.locator('.fg-corpo')).toContainText('2.100,00 €');
  await scatta(page, 'foglio-cerca');
});

test('un link a un foglio sul web si apre nel lettore; un file rovinato lo dice', async ({ app, openTab, testServer }) => {
  const server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': 'attachment; filename="listino.xlsx"' });
    res.end(PREVENTIVO);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const sito = await testServer.openReady(openTab, `<!doctype html><body style="padding:40px"><a id="f" href="http://127.0.0.1:${server.address().port}/listino.xlsx">Listino</a></body>`);
    await sito.locator('#f').click();
    const page = await lettore(app);
    await expect(page.locator('.fg-corpo')).toContainText('Massetto');

    const rotto = join(cartellaInCasa('filo-foglio-'), 'rotto.xlsx');
    writeFileSync(rotto, PREVENTIVO.subarray(0, 700));
    await apriCon(app, rotto);
    await expect.poll(async () => {
      for (const w of app.windows()) if (w.url().startsWith('filo://foglio/') && /rovinato/.test(await w.locator('#avviso').innerText().catch(() => ''))) return true;
      return false;
    }).toBe(true);
  } finally { server.close(); }
});

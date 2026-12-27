// #3495 — un foglio di calcolo o un CSV si apre in Filo come tabella, da «Apri con», da un link e dalla fila delle schede:
// si ordina, si filtra, si somma, si annulla, e riaperto è dov'era. Il file non cambia mai.
// I conti e i tipi delle celle: tests/unit/foglioLettore.test.mjs.

import { test, expect, aspettaFinestra } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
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

test('date, telefoni e codici fiscali si leggono interi; il doppio clic sul bordo allarga al testo più lungo', async ({ app }) => {
  const nota = 'Ha chiesto di essere richiamata dopo le feste, quando torna dalla montagna con i bambini';
  const righe = Array.from({ length: 30 }, (_, i) => `2026-01-${String((i % 28) + 1).padStart(2, '0')};Rossi ${i};0331000${100 + i};RSSMRA80A01H${501 + i}U;${i === 4 ? nota : ''}`);
  const file = join(cartellaInCasa('filo-foglio-'), 'iscritti.csv');
  writeFileSync(file, `Data;Cognome;Telefono;Codice fiscale;Note\n${righe.join('\n')}\n`);
  await home(app);
  await apriCon(app, file);
  const page = await lettore(app);
  await expect(page.locator('.fg-corpo')).toContainText('RSSMRA80A01H505U');
  const tagliate = () => page.evaluate(() => [...document.querySelectorAll('.fg-corpo .fg-c')].filter((n) => n.scrollWidth > n.clientWidth).map((n) => n.innerText));
  await expect.poll(tagliate).toEqual([nota]);
  await scatta(page, 'foglio-colonne');
  await page.locator('.fg-t', { hasText: 'Note' }).locator('.fg-larga').dblclick();
  await expect.poll(tagliate).toEqual([]);
});

test('un foglio con le macro lasciato nella casella della chat si apre al clic nel lettore', async ({ app }) => {
  const file = join(cartellaInCasa('filo-foglio-'), 'Turni.xlsm');
  writeFileSync(file, PREVENTIVO);
  const page = await home(app);
  const s = await page.context().newCDPSession(page);
  const data = { items: [], files: [file], dragOperationsMask: 1 };
  const box = await page.locator('#dashInput').boundingBox();
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x: box.x + 20, y: box.y + 10, data });
  await page.locator('.dash-file-chip', { hasText: 'Turni.xlsm' }).click();
  await expect((await lettore(app)).locator('.fg-corpo')).toContainText('Massetto');
});

test('in incognito un foglio non lascia tracce sul disco, e un colore scritto nel file non chiama nessun sito', async ({ app, shell }) => {
  const file = join(cartellaInCasa('filo-foglio-'), 'referti-privati.ods');
  writeFileSync(file, ods({ nome: 'Referti', colore: '#ffeeaa url(https://spia.invalid/aperto.png)', righe: [['Nome', 'Esito'], ['Anna', 'negativo']] }));
  await home(app);
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => !!BrowserWindow.getAllWindows().find((w) => w._filoIncognito)?._filoTabs?.tabs.length)).toBe(true);
  const chiamate = [];
  app.context().on('request', (r) => { if (r.url().includes('spia.invalid')) chiamate.push(r.url()); });
  await app.evaluate(({ BrowserWindow }, p) => {
    const Fogli = process.mainModule.require(`${process.cwd()}/src/main/services/fogli.js`);
    return Fogli.apriInSchede([p], BrowserWindow.getAllWindows().find((w) => w._filoIncognito));
  }, file);
  const page = await lettore(app);
  await expect(page.locator('.fg-corpo')).toContainText('Anna');
  // Un filtro è ciò che di solito si ricorda di un foglio.
  await page.locator('.fg-t', { hasText: 'Nome' }).click();
  // La richiesta parte col disegno della cella, il salvataggio poco dopo: qui si dà loro il tempo di uscire.
  await page.waitForTimeout(1500);
  expect(chiamate).toEqual([]);
  const dati = await app.evaluate(({ app: a }) => a.getPath('userData'));
  const parla = readdirSync(dati, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
    .map((f) => join(f.parentPath, f.name)).filter((p) => { try { return readFileSync(p).includes('referti-privati'); } catch (_) { return false; } });
  expect(parla).toEqual([]);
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

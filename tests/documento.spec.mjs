// Un Word o un LibreOffice aperto in Filo: si compila, si corregge, esce la copia modificata e l'originale non cambia.

import http from 'node:http';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { test, expect, aspettaFinestra } from './fixtures/electron.mjs';
import { docx, odt } from './helpers/documentiFinti.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';

// Il lettore con cui Filo legge i documenti in chat: un altro codice da quello che scrive la copia.
const { readDocument } = createRequire(import.meta.url)('../src/main/services/documentRead.js');

const RIGHE = ['Domanda di iscrizione', 'Il sottoscritto ____________________ nato a ______________', 'Consegna entro trenta giorni'];
const aperti = (app) => app.windows().filter((w) => w.url().startsWith('filo://documento/') && !w.isClosed());

async function pronto(app) {
  const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://documento/') && !w.isClosed(), 'il documento non si è aperto');
  await expect(page.locator('.dc-p').first()).toBeVisible();
  return page;
}
async function apri(app, percorso) {
  await app.evaluate(({ app: a }, f) => { a.emit('second-instance', {}, ['electron', '.', f], process.cwd()); }, percorso);
  return pronto(app);
}
async function chiudi(app) {
  await app.evaluate(({ BrowserWindow }) => {
    const { _filoTabs: s } = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    s.closeTab(s.tabs.find((t) => t.url.startsWith('filo://documento/')).id);
  });
  await expect.poll(() => aperti(app).length).toBe(0);
}

async function compilaCorreggiRiapri(app, nome, fai) {
  const percorso = join(cartellaTemporanea('filo-documento-'), nome);
  const originale = fai(RIGHE);
  writeFileSync(percorso, originale);
  let page = await apri(app, percorso);
  const riga = (i) => page.locator('.dc-p').nth(i);

  await page.locator('.dc-campo').first().click();
  await page.keyboard.type('Anna Bianchi');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Pisa');
  await expect(riga(1)).toContainText(/Anna Bianchi_* nato a Pisa/);

  await riga(2).click();
  await page.keyboard.press('End');
  await page.keyboard.type(' <b>lavorativi</b>');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(riga(2)).toHaveText('Consegna entro trenta giorni');
  await expect(riga(1)).toContainText('Anna Bianchi');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(riga(2)).toHaveText('Consegna entro trenta giorni <b>lavorativi</b>');

  await page.locator('button[aria-label="Manda"]').click();
  await page.getByRole('button', { name: 'Salva una copia' }).click();
  const dove = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  await expect.poll(() => readdirSync(dove).length).toBe(1);
  const copia = await readDocument(join(dove, readdirSync(dove)[0]));
  expect(copia.ok).toBe(true);
  expect(copia.text).toMatch(/Il sottoscritto Anna Bianchi_* nato a Pisa/);
  expect(copia.text).toContain('Consegna entro trenta giorni <b>lavorativi</b>');
  expect(readFileSync(percorso).equals(originale)).toBe(true);

  // L'ultima lettera e la scheda chiusa subito dopo: la pagina non ha ancora salvato, e chi chiude la deve aspettare.
  await riga(0).click();
  await page.keyboard.press('End');
  await page.keyboard.type(' 2027');
  await chiudi(app);
  page = await apri(app, percorso);
  await expect(riga(0)).toHaveText('Domanda di iscrizione 2027');
  await expect(riga(1)).toContainText(/Anna Bianchi_* nato a Pisa/);
}

test('Word: compilo e correggo, la copia porta le modifiche, il file no, e riaprendo le ritrovo', ({ app }) => compilaCorreggiRiapri(app, 'modulo.docx', docx));
test('LibreOffice: compilo e correggo, la copia porta le modifiche, il file no, e riaprendo le ritrovo', ({ app }) => compilaCorreggiRiapri(app, 'modulo.odt', odt));

test('dal web: il Word scaricato si apre, le sue immagini lontane non partono, e la copia torna alla pagina', async ({ app, openTab, testServer }) => {
  const visite = [];
  const spia = http.createServer((q, r) => { visite.push(q.url); r.writeHead(404); r.end(); });
  await new Promise((r) => spia.listen(0, '127.0.0.1', r));
  try {
    const file = testServer.asset(docx(['Contratto', 'Consegna entro trenta giorni'], { immagineDalWeb: `http://127.0.0.1:${spia.address().port}/pixel.png` }),
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    const sito = await testServer.openReady(openTab, `<a id="a" download="Contratto.docx" href="${file}">Contratto.docx</a>`);
    await sito.locator('#a').click();
    const page = await pronto(app);
    await expect(page.locator('.dc-manca')).toBeVisible();

    await page.locator('.dc-p').nth(1).click();
    await page.keyboard.press('End');
    await page.keyboard.type(' lavorativi');
    await page.locator('.dc-proposta', { hasText: 'Rimanda a' }).click();
    await page.locator('.dc-manda').getByRole('button', { name: /^Rimanda a/ }).click();
    const strato = await aspettaFinestra(app, (w) => w.url().startsWith('filo://riquadri/riquadri'), 'la copia non è arrivata');
    await expect(strato.locator('.sn-sidebar-file')).toContainText('Contratto');
    expect(visite).toEqual([]);
  } finally { spia.close(); }
});

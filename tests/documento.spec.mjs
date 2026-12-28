// Un Word o un LibreOffice aperto in Filo: si compila, si corregge, esce la copia modificata e l'originale non cambia.

import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { test, expect, aspettaFinestra } from './fixtures/electron.mjs';
import { docx, odt } from './helpers/documentiFinti.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { modelloFinto } from './helpers/chatFinta.mjs';
import { spiaAvvisiDellaBarra } from './helpers/avvisiDellaBarra.mjs';

// Il lettore con cui Filo legge i documenti in chat: un altro codice da quello che scrive la copia.
const { readDocument } = createRequire(import.meta.url)('../src/main/services/documentRead.js');

const RIGHE = ['Domanda di iscrizione', 'Il sottoscritto ____________________ nato a ______________', 'Consegna entro trenta giorni'];
const T = (t) => `<w:r><w:t xml:space="preserve">${t}</w:t></w:r>`;
const nuovoFile = (nome, dati) => { const p = join(cartellaTemporanea('filo-documento-'), nome); writeFileSync(p, dati); return p; };
const aperti = (app) => app.windows().filter((w) => w.url().startsWith('filo://documento/') && !w.isClosed());
const lancia = (app, percorso) => app.evaluate(({ app: a }, f) => { a.emit('second-instance', {}, ['electron', '.', f], process.cwd()); }, percorso);

async function pronto(app, escluso = null) {
  const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://documento/') && !w.isClosed() && w !== escluso, 'il documento non si è aperto');
  await expect(page.locator('.dc-corpo .dc-p').first()).toBeVisible();
  return page;
}
async function apri(app, percorso, escluso = null) {
  await lancia(app, percorso);
  return pronto(app, escluso);
}
async function chiudi(app) {
  await app.evaluate(({ BrowserWindow }) => {
    const { _filoTabs: s } = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    s.closeTab(s.tabs.find((t) => t.url.startsWith('filo://documento/')).id);
  });
  await expect.poll(() => aperti(app).length).toBe(0);
}
async function salvaCopia(app, page) {
  await page.locator('button[aria-label="Manda"]').click();
  await page.getByRole('button', { name: 'Salva una copia' }).click();
  const dove = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  await expect.poll(() => readdirSync(dove).length).toBe(1);
  return join(dove, readdirSync(dove)[0]);
}
async function lasciaSullaFila(shell, percorso) {
  const b = await shell.locator('#tabs').boundingBox();
  const s = await shell.context().newCDPSession(shell);
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x: b.x + b.width - 30, y: b.y + b.height / 2, data: { items: [], files: [percorso], dragOperationsMask: 1 } });
}
async function firma(page) {
  await page.locator('button[aria-label="Firma"]').click();
  const b = await page.locator('.dc-riq canvas').boundingBox();
  await page.mouse.move(b.x + 60, b.y + 60);
  await page.mouse.down();
  await page.mouse.move(b.x + 200, b.y + 110, { steps: 5 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Usa la firma' }).click();
  await expect(page.locator('img.dc-firma')).toBeVisible();
}

// I campi che il file dichiara: l'elenco a scelta di Word, quello dei moduli vecchi, il segnaposto e l'elenco di LibreOffice.
const CAMPI_WORD = [
  `<w:p>${T('Regione: ')}<w:sdt><w:sdtPr><w:showingPlcHdr/><w:dropDownList><w:listItem w:displayText="Lazio" w:value="LAZ"/><w:listItem w:displayText="Toscana" w:value="TOS"/></w:dropDownList></w:sdtPr><w:sdtContent>${T('Scegliere un elemento.')}</w:sdtContent></w:sdt></w:p>`,
  `<w:p>${T('Provincia: ')}<w:r><w:fldChar w:fldCharType="begin"><w:ffData><w:ddList><w:listEntry w:val="Lucca"/><w:listEntry w:val="Pisa"/></w:ddList></w:ffData></w:fldChar></w:r><w:r><w:instrText xml:space="preserve"> FORMDROPDOWN </w:instrText></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>`];
const CAMPI_ODT = [
  '<text:p>Regione: <text:drop-down text:name="Regione"><text:label text:value="Lazio"/><text:label text:value="Toscana"/>Lazio</text:drop-down></text:p>',
  '<text:p>Provincia: <text:placeholder text:placeholder-type="text">&lt;la provincia&gt;</text:placeholder></text:p>'];

async function compilaCorreggiRiapri(app, nome, fai, campi) {
  const righe = [...RIGHE, ...campi, 'Email: ........................................'];
  const originale = fai(righe);
  let percorso = nuovoFile(nome, originale);
  let page = await apri(app, percorso);
  const riga = (i) => page.locator('.dc-p').nth(i);

  await page.locator('.dc-campo').first().click();
  await page.keyboard.type('Anna Bianchi');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Pisa');
  await expect(riga(1)).toContainText(/Anna Bianchi_* nato a Pisa/);

  await riga(3).locator('.dc-campo').click();
  await page.getByRole('option', { name: 'Toscana' }).click();
  await expect(riga(3)).toHaveText('Regione: Toscana');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Pisa');
  await expect(riga(4)).toHaveText('Provincia: Pisa');
  await page.keyboard.press('Tab');
  await page.keyboard.type('anna.verdi@posta.it');

  await riga(2).click();
  await page.keyboard.press('End');
  await page.keyboard.type(' <b>lavorativi</b>');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(riga(2)).toHaveText('Consegna entro trenta giorni');
  await expect(riga(1)).toContainText('Anna Bianchi');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(riga(2)).toHaveText('Consegna entro trenta giorni <b>lavorativi</b>');

  const copia = await readDocument(await salvaCopia(app, page));
  expect(copia.ok).toBe(true);
  expect(copia.text).toMatch(/Il sottoscritto Anna Bianchi_* nato a Pisa/);
  expect(copia.text).toContain('Consegna entro trenta giorni <b>lavorativi</b>');
  expect(copia.text).toContain('Regione: Toscana');
  expect(copia.text).toContain('Email: anna.verdi@posta.it.');
  expect(readFileSync(percorso).equals(originale)).toBe(true);

  // L'ultima lettera e la scheda chiusa subito dopo: la pagina non ha ancora salvato, e chi chiude la deve aspettare.
  await riga(0).click();
  await page.keyboard.press('End');
  await page.keyboard.type(' 2027');
  await chiudi(app);
  // Chiuso, il file cambia cartella e nome: ciò che ci era stato scritto lo segue.
  const spostato = join(cartellaTemporanea('filo-documento-'), `spostato-${nome}`);
  renameSync(percorso, spostato);
  percorso = spostato;
  page = await apri(app, percorso);
  await expect(riga(0)).toHaveText('Domanda di iscrizione 2027');
  await expect(riga(1)).toContainText(/Anna Bianchi_* nato a Pisa/);
  await expect(riga(4)).toHaveText('Provincia: Pisa');

  // Intanto qualcuno lo salva da Word con una riga in più: ciò che era stato scritto qui torna al suo posto.
  await chiudi(app);
  writeFileSync(percorso, fai(['Versione di marzo', ...righe]));
  page = await apri(app, percorso);
  await expect(riga(0)).toHaveText('Versione di marzo');
  await expect(riga(1)).toHaveText('Domanda di iscrizione 2027');
  await expect(riga(2)).toContainText(/Anna Bianchi_* nato a Pisa/);
  await expect(riga(4)).toHaveText('Regione: Toscana');
}

test('Word: compilo e correggo, la copia porta le modifiche, il file no, e riaprendo le ritrovo', ({ app }) => compilaCorreggiRiapri(app, 'modulo.docx', docx, CAMPI_WORD));
test('LibreOffice: compilo e correggo, la copia porta le modifiche, il file no, e riaprendo le ritrovo', ({ app }) => compilaCorreggiRiapri(app, 'modulo.odt', odt, CAMPI_ODT));

test('contratto con testata, commento e tabella: seleziono tutto, leggo il commento, passo di cella in cella', async ({ app }) => {
  const cella = (t) => `<w:tc><w:p>${T(t)}</w:p></w:tc>`;
  const page = await apri(app, nuovoFile('contratto.docx', docx(['Contratto',
    `<w:p><w:commentRangeStart w:id="0"/>${T('Consegna entro trenta giorni')}<w:commentRangeEnd w:id="0"/><w:r><w:commentReference w:id="0"/></w:r></w:p>`,
    `<w:tbl><w:tblGrid><w:gridCol w:w="4000"/><w:gridCol w:w="4000"/></w:tblGrid><w:tr>${cella('Canone')}${cella('750')}</w:tr></w:tbl>`,
    `<w:p>${T('Il committente ')}<w:r><w:rPr><w:b/></w:rPr><w:t>Mario</w:t></w:r>${T(' accetta. Fine')}</w:p>`,
  ],{ testata: 'Studio Bianchi', commento: 'Meglio sessanta' })));

  await page.getByText('Consegna entro trenta giorni').hover();
  await expect(page.getByText('Meglio sessanta')).toBeVisible();

  await page.locator('.dc-testata').getByText('Studio Bianchi').click();
  await page.keyboard.type('X');
  await expect(page.getByText(/testata .* si leggono soltanto/)).toBeVisible();

  await page.locator('td').first().click();
  await page.keyboard.press('Tab');
  await page.keyboard.press('End');
  await page.keyboard.type(',50');
  await expect(page.locator('td')).toHaveText(['Canone', '750,50']);

  // Una parola in grassetto scritta sopra da capo resta in grassetto.
  await page.getByText('Mario', { exact: true }).dblclick();
  await page.keyboard.type('Carlo');
  await expect(page.locator('.dc-corpo .dc-p').last()).toHaveText('Il committente Carlo accetta. Fine');
  await expect(page.getByText('Carlo', { exact: true })).toHaveCSS('font-weight', '700');

  await page.keyboard.press('ControlOrMeta+a');
  expect(await page.evaluate(() => String(getSelection()))).toMatch(/^Contratto[\s\S]*Fine\s*$/);
  await page.keyboard.press('Delete');
  await expect(page.locator('.dc-corpo')).toHaveText(/^\s*$/);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('td')).toHaveText(['Canone', '750,50']);
});

test('corretta una riga di un contratto ricevuto, il correttore manda a un modello quella e non il resto', async ({ app }) => {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      featureFlags: { spellcheck: true, spellcheckContext: true }, correttore: { modelloErrori: true },
    });
    globalThis.__mandato = [];
    const finto = async ({ messages }) => { globalThis.__mandato.push(JSON.stringify(messages)); return { text: 'NIENTE', model: 'finto', provider: 'openrouter', costEur: 0, usage: {} }; };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  });
  const page = await apri(app, nuovoFile('contratto.docx', docx(['Il compenso riservatissimo resta fra le parti.', 'La consegna avviene entro trenta giorni', 'Penale segretissima di mille euro.'])));
  await page.locator('.dc-p').nth(1).click();
  await page.keyboard.press('End');
  await page.keyboard.type(' lavorativi, salvo accordi diversi presi per tempo. ');
  const mandato = () => app.evaluate(() => globalThis.__mandato.join('\n'));
  await expect.poll(mandato, { timeout: 20_000 }).toContain('salvo accordi diversi');
  // Il controllo ragionato arriva dopo quello rapido, quando chi scrive si ferma.
  await expect.poll(() => app.evaluate(() => globalThis.__mandato.length), { timeout: 20_000 }).toBeGreaterThan(1);
  expect(await mandato()).not.toMatch(/riservatissimo|segretissima/);
});

test('la firma disegnata si trova nella copia da mandare',async ({ app }) => {
  const page = await apri(app, nuovoFile('modulo.docx', docx(['Domanda', 'Firma ______________________'])));
  await firma(page);
  const copia = await apri(app, await salvaCopia(app, page), page);
  await expect.poll(() => copia.locator('.dc-pagina img').evaluateAll((l) => l.map((i) => i.complete && i.naturalWidth > 20))).toEqual([true]);
});

test('i segreti di un modulo non si ricordano, e di una finestra in incognito non resta niente sul disco', async ({ app, shell }) => {
  const modulo = nuovoFile('modulo.docx', docx(['Nome e cognome: ____________________', 'Codice di accesso: ____________________', 'Chiave wifi: ____________________', 'Firma ____________________']));
  const cartella = await app.evaluate(({ app: a }) => `${process.env.FILO_USER_DATA || a.getPath('userData')}/documenti`);
  const sulDisco = () => { try { return readdirSync(cartella).map((n) => `${n} ${readFileSync(join(cartella, n), 'latin1')}`).join('\n'); } catch (_) { return ''; } };
  const scrivi = async (page, valori) => {
    await page.locator('.dc-campo').first().click();
    for (const v of valori) { await page.keyboard.type(v); await page.keyboard.press('Tab'); }
  };
  await scrivi(await apri(app, modulo), ['Anna Bianchi', 'APRITI-1', 'APRITI-2']);
  const ricordi = () => (/ricordi\.json (.*)/.exec(sulDisco()) || [])[1] || '';
  await expect.poll(ricordi, { timeout: 15_000 }).toContain('Anna Bianchi');
  expect(ricordi()).not.toContain('APRITI');
  await chiudi(app);

  await shell.evaluate(() => window.filoShell.openIncognito());
  const segreta = await aspettaFinestra(app, (w) => w.url().includes('incognito=1'), 'la finestra in incognito non si è aperta');
  await expect(segreta.locator('.tab')).toHaveCount(1, { timeout: 15_000 });
  await lasciaSullaFila(segreta, modulo);
  const page = await pronto(app);
  // Anche ciò che si era scritto fuori non si vede: in incognito il documento è quello del file.
  await expect(page.locator('.dc-p').first()).not.toContainText('Anna');
  await scrivi(page, ['Zeno Incognito']);
  await firma(page);
  const ricordati = () => page.evaluate(async () => (await chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.DOCUMENTO_RICORDI })).voci.map((v) => v.valore));
  await expect.poll(ricordati, { timeout: 15_000 }).toContain('Zeno Incognito');
  expect(sulDisco()).not.toMatch(/Zeno|firme\.json/);
});

test('un Word si apre lasciandolo sulla fila delle schede, un .doc dice cos’è, e con «Aprili in Filo» spento un collegamento va al suo programma', async ({ app, shell }) => {
  const avvisi = await spiaAvvisiDellaBarra(app);
  const word = nuovoFile('contratto.docx', docx(['Contratto']));
  await lasciaSullaFila(shell, word);
  await pronto(app);
  await chiudi(app);

  await lancia(app, nuovoFile('modulo.doc', Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(4096)])));
  await expect.poll(async () => (await avvisi.tutti()).find((a) => /modulo\.doc.*formato vecchio di Word/.test(a.text))?.tasti.length).toBeGreaterThan(0);

  const indice = join(word, '..', 'indice.html');
  writeFileSync(indice, '<!doctype html><title>Indice</title><a id="a" href="contratto.docx">Il contratto</a>');
  await app.evaluate(async ({ shell: s }) => {
    globalThis.__fuori = [];
    s.openPath = async (p) => { globalThis.__fuori.push(p); return ''; };
    await globalThis.SN_STORAGE.updateSettings({ documenti: { apriQui: false } });
  });
  await lancia(app, indice);
  const pagina = await aspettaFinestra(app, (w) => w.url() === pathToFileURL(indice).href, 'la pagina non si è aperta');
  // Mouse vero: il clic di Playwright aspetta la navigazione, che qui Filo ferma.
  const a = await pagina.locator('#a').boundingBox();
  await pagina.mouse.click(a.x + a.width / 2, a.y + a.height / 2);
  await expect.poll(() => app.evaluate(() => globalThis.__fuori)).toEqual([word]);
  expect(aperti(app)).toHaveLength(0);
});

test('documento lungo: mentre le pagine arrivano si scrive e si annulla, e dalla casella si aggiunge un paragrafo', async ({ app }) => {
  await modelloFinto(app, [{ text: JSON.stringify({ text: 'Aggiunto.', highlight: null, choices: null, collapse: false, status: 'done',
    formatta: [{ op: 'sostituisci', cerca: 'Paragrafo numero 1 di', con: 'Pagamento alla consegna\nParagrafo numero 1 di' }] }) }]);
  await lancia(app, nuovoFile('lungo.docx', docx(Array.from({ length: 4000 }, (_, i) => `Paragrafo numero ${i} di un contratto con un po’ di testo per riempire la riga`))));
  const page = await pronto(app);
  const riga = (i) => page.locator('.dc-p').nth(i);
  await riga(0).click();
  await page.keyboard.press('Home');
  await page.keyboard.type('Scritto');
  await expect(riga(0)).toHaveText(/^ScrittoParagrafo/);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(riga(0)).toHaveText(/^Paragrafo/, { timeout: 25_000 });

  await page.locator('[placeholder^="Chiedi al"]').first().click();
  await page.keyboard.type('aggiungi una riga prima del paragrafo 1: pagamento alla consegna');
  await page.keyboard.press('Enter');
  await expect(riga(1)).toHaveText('Pagamento alla consegna', { timeout: 25_000 });
  await expect(riga(2)).toHaveText(/^Paragrafo numero 1 di/);
});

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

// #473 — aprendo uno scaricamento il cui file è stato spostato, Filo lo cerca (stesso nome e dimensione, Download,
// Scrivania, Documenti più un livello): trovato, lo apre, dice dove, e la voce punta al posto nuovo.
import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { mkdirSync, renameSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from './helpers/percorsi.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const FILE = Buffer.from('%PDF-1.4\n% bolletta di prova\n' + 'b'.repeat(3000));

// `host`: un nome da internet (sito-pubblico.test va al loopback) per le prove che cancellano le pagine di un sito.
async function scarica(nome, { shell, openTab, testServer }, { host = '127.0.0.1' } = {}) {
  const srv = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': FILE.length, 'Content-Disposition': `attachment; filename="${nome}"` });
    res.end(FILE);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://${host}:${srv.address().port}/${nome}`;
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:40px"><a id="dl" href="${url}">Scarica</a></body></html>`,
    host === '127.0.0.1' ? undefined : { pubblico: true });
  await page.locator('#dl').click();
  let rec = null;
  await expect.poll(async () => {
    const r = await shell.evaluate(() => window.filoShell.downloads.list());
    rec = ((r && r.items) || []).find((it) => it.filename === nome) || null;
    return rec && rec.state;
  }, { timeout: 20000 }).toBe('completed');
  return { rec, close: async () => { try { srv.closeAllConnections?.(); } catch (_) {} await new Promise((r) => srv.close(r)); } };
}

// Documenti finto: il main lo chiede al sistema (app.getPath), e qui il sistema risponde con una cartella del test.
async function documentiFinti(app) {
  const doc = join(cartellaTemporanea('documenti-finti-'), 'Documenti');
  mkdirSync(join(doc, 'Bollette'), { recursive: true });
  await app.evaluate(({ app: a }, d) => a.setPath('documents', d), doc);
  return doc;
}

test('un file spostato in Documenti/Bollette si ritrova al clic sulla voce: si apre, l’avviso dice dove, la voce non è più barrata', async ({ app, shell, openTab, testServer, avvisi }) => {
  test.setTimeout(60_000);
  const doc = await documentiFinti(app);
  const { rec, close } = await scarica('bolletta-luce.pdf', { shell, openTab, testServer });
  try {
    const nuovo = join(doc, 'Bollette', 'bolletta-luce.pdf');
    renameSync(rec.savePath, nuovo);
    // L'elenco se ne accorge da sé (la sua memoria del disco dura un attimo): la voce si vede già barrata.
    await expect.poll(async () => ((await shell.evaluate(() => window.filoShell.downloads.list())).items || [])
      .find((x) => x.id === rec.id)?.missing, { timeout: 10000 }).toBe(true);
    const dl = await openTab('filo://downloads/downloads.html');
    const riga = dl.locator('.dl-item', { has: dl.locator('.dl-name', { hasText: 'bolletta-luce.pdf' }) });
    await expect(riga).toHaveAttribute('data-missing', '1', { timeout: 10000 });
    await riga.click();
    const vista = await avvisi();
    await expect(vista.locator('.shell-notif-msg', { hasText: 'Trovato in Documenti/Bollette' })).toBeVisible({ timeout: 15000 });
    await expect(riga).not.toHaveAttribute('data-missing', '1', { timeout: 10000 });
    await expect(riga.locator('.dl-path')).toHaveText(nuovo);
    await expect(riga.locator('.dl-btn', { hasText: 'Apri file' })).toBeVisible();
    await riga.screenshot({ path: join(SHOTS, 'download-473-ritrovato.png') });
    // Il posto nuovo è salvato: la pagina riaperta lo mostra, e la voce si apre senza cercare di nuovo.
    await dl.reload();
    await expect(dl.locator('.dl-item', { has: dl.locator('.dl-name', { hasText: 'bolletta-luce.pdf' }) }).locator('.dl-path')).toHaveText(nuovo);
    const res = await shell.evaluate((id) => window.filoShell.downloads.openFile(id), rec.id);
    expect(res && res.ok).toBe(true);
    expect(existsSync(nuovo)).toBe(true);
  } finally { await close(); }
});

test('«Apri cartella» su un file spostato lo ritrova e mostra quello, non la cartella vuota', async ({ app, shell, openTab, testServer, avvisi }) => {
  test.setTimeout(60_000);
  const doc = await documentiFinti(app);
  const { rec, close } = await scarica('referto.pdf', { shell, openTab, testServer });
  try {
    const nuovo = join(doc, 'referto.pdf');
    renameSync(rec.savePath, nuovo);
    const res = await shell.evaluate((id) => window.filoShell.downloads.openFolder(id), rec.id);
    expect(res).toMatchObject({ ok: true });
    expect(res.missing).toBeFalsy();
    const vista = await avvisi();
    await expect(vista.locator('.shell-notif-msg', { hasText: 'Trovato in Documenti' })).toBeVisible({ timeout: 15000 });
    const dopo = ((await shell.evaluate(() => window.filoShell.downloads.list())).items || []).find((x) => x.id === rec.id);
    expect(dopo.savePath).toBe(nuovo);
    expect(dopo.missing).toBe(false);
  } finally { await close(); }
});

test('stesso nome ma un altro file (dimensione diversa): non lo prende, e la voce resta «non c’è più»', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const doc = await documentiFinti(app);
  const { rec, close } = await scarica('contratto.pdf', { shell, openTab, testServer });
  try {
    renameSync(rec.savePath, join(doc, 'altro.bin'));
    writeFileSync(join(doc, 'Bollette', 'contratto.pdf'), 'un altro contratto');
    const res = await shell.evaluate((id) => window.filoShell.downloads.openFile(id), rec.id);
    expect(res).toMatchObject({ ok: false, missing: true });
    expect(res.error).toMatch(/non c[’']è più/);
  } finally { await close(); }
});

// #1886.1 — l'avviso «Trovato in …» nomina il file: se ne va con le pagine del sito da cui viene, come gli altri.
test('file ritrovato: cancellate le pagine del sito da cui viene, nel filo non resta «Trovato in …» col suo nome', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const doc = await documentiFinti(app);
  const nome = `referto-clinica-${String(Date.now()).slice(-5)}.pdf`;
  const { rec, close } = await scarica(nome, { shell, openTab, testServer }, { host: 'sito-pubblico.test' });
  const avvisiCol = async (parola) => (await app.evaluate(async () => {
    await globalThis.SN_IL_FILO.quandoFermo();
    return globalThis.SN_IL_FILO.accaduti({ tipi: ['notifica'] });
  })).filter((e) => String(e.testo || '').includes(parola)).map((e) => e.testo);
  try {
    renameSync(rec.savePath, join(doc, 'Bollette', nome));
    await shell.evaluate((id) => window.filoShell.downloads.openFile(id), rec.id);
    await expect.poll(() => avvisiCol('Trovato in'), { timeout: 15000 }).toEqual([`Trovato in Documenti/Bollette: ${nome}`]);
    await app.evaluate(() => globalThis.SN_IL_FILO.cancellaPagine({ da: null, a: null, sito: 'sito-pubblico.test' }));
    await expect.poll(() => avvisiCol(nome.replace(/\.pdf$/, '')), { timeout: 10000 }).toEqual([]);
  } finally { await close(); }
});

// #1886.1 — una ricerca che passa il tetto di tempo non dice «non c'è più»: dice che non l'ha trovato nelle cartelle
// solite, a chi apre la voce e a chi ne chiede la cartella. Il tetto si porta a zero sostituendo la ricerca nel main.
test('ricerca oltre il tetto: aprendo la voce o la sua cartella la pagina dice che non l’ha trovato nelle cartelle solite', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  await documentiFinti(app);
  const { rec, close } = await scarica('estratto-conto.pdf', { shell, openTab, testServer });
  try {
    await app.evaluate((_e, file) => {
      const R = process.mainModule.require(file);
      const vera = R.cerca;
      R.cerca = (nome, peso, radici, o = {}) => vera(nome, peso, radici, { ...o, tettoMs: 0 });
    }, join(process.cwd(), 'src', 'main', 'services', 'ritrovaFile.js'));
    renameSync(rec.savePath, join(cartellaTemporanea('lontano-'), 'estratto-conto.pdf'));
    const dl = await openTab('filo://downloads/downloads.html');
    const riga = dl.locator('.dl-item', { has: dl.locator('.dl-name', { hasText: 'estratto-conto.pdf' }) });
    await riga.click();
    await expect(dl.locator('#dl-flash')).toHaveText('Il file non è più dov’era, e non l’ho trovato nelle cartelle solite', { timeout: 15000 });
    await expect(riga).toHaveAttribute('data-missing', '1', { timeout: 10000 });
    const cartella = await shell.evaluate((id) => window.filoShell.downloads.openFolder(id), rec.id);
    expect(cartella.avviso || cartella.error).toMatch(/^Il file non è più dov’era, e non l’ho trovato nelle cartelle solite/);
  } finally { await close(); }
});

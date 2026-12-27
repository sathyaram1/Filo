// Il lettore PDF di Filo (#3490): ciò che chi apre un documento perderebbe subito se si rompesse.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, chiedi } from './helpers/chatFinta.mjs';
import { chatAccanto } from './helpers/chatAccanto.mjs';
import { modulo, pdf } from './helpers/documentiFinti.mjs';
import { finestraASchermo, sulloSchermo, trascina } from './helpers/gestiVeri.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { paginaDellaScheda } from './helpers/schede.mjs';

const dispensa = () => pdf(Array.from({ length: 90 }, (_, i) => [`Capitolo ${i + 1} della dispensa`, i === 69 ? 'La buona fede del terzo acquirente' : 'Testo di studio']));

const davanti = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const t = tm.tabs.find((x) => x.id === tm.activeId);
  return { id: t.id, url: t.url, quante: tm.tabs.length };
});
async function lettore(app, nome) {
  let p = null;
  await expect.poll(async () => {
    const t = await davanti(app);
    if (!t.url.includes(nome)) return false;
    return Boolean(p = await paginaDellaScheda(app, t.id, (x) => x.url().startsWith('filo://pdf/')));
  }, { timeout: 15_000, message: `${nome} non si è aperto nel lettore` }).toBe(true);
  await expect(p.locator('.page canvas').first()).toBeVisible({ timeout: 15_000 });
  return p;
}
async function apri(app, file, nome = 'dispensa.pdf') {
  await app.evaluate((_e, u) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url: u }, { confirmed: true, parole: `apri ${u}` }), file);
  return lettore(app, nome);
}
function sulComputer() {
  const file = join(cartellaTemporanea('lettore-'), 'dispensa.pdf');
  writeFileSync(file, dispensa());
  return file;
}

test('si cerca in tutto il documento, e riaprendolo si riparte da dove si era', async ({ app }) => {
  await home(app);
  const file = sulComputer();
  let p = await apri(app, file);
  await expect(p.locator('#numero')).toHaveText('1 di 90');
  await p.keyboard.press('Control+f');
  await p.keyboard.type('buona fede');
  await expect(p.locator('#numero')).toHaveText('70 di 90', { timeout: 5000 });
  await p.keyboard.press('Enter');
  await p.locator('#numero').click();
  await p.locator('#numeroScritto').click();
  await p.keyboard.type('42');
  await p.keyboard.press('Enter');
  await expect(p.locator('#numero')).toHaveText('42 di 90');
  // La posizione si salva quando il foglio si ferma.
  await p.waitForTimeout(1200);
  const { id } = await davanti(app);
  await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.closeTab(i), id);
  p = await apri(app, file);
  await expect(p.locator('#numero')).toHaveText('42 di 90', { timeout: 5000 });
});

test('un PDF che il sito dà una volta sola e solo a chi è entrato si legge, e nessun sito legge quelli aperti', async ({ app, shell }) => {
  await home(app);
  let dati = 0;
  const server = createServer((req, res) => {
    if (req.url === '/entra') { res.setHeader('Set-Cookie', 'dentro=1'); res.setHeader('Content-Type', 'text/html'); res.end('<title>Dentro</title><a id="a" href="/dispensa.pdf">La dispensa</a>'); return; }
    if (req.url !== '/dispensa.pdf' || !/dentro=1/.test(req.headers.cookie || '') || dati++) { res.statusCode = 403; res.end('no'); return; }
    res.setHeader('Content-Type', 'application/pdf');
    res.end(dispensa());
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const { id } = await shell.evaluate((u) => window.filoShell.tabs.open(u), `${base}/entra`);
    let sito = null;
    await expect.poll(async () => Boolean(sito = await paginaDellaScheda(app, id, (x) => x.url().startsWith(base)))).toBe(true);
    await sito.locator('#a').click();
    const p = await lettore(app, 'dispensa.pdf');
    await expect(p.locator('#numero')).toHaveText('1 di 90');
    expect((await davanti(app)).url, 'la barra dice l\'indirizzo del documento').toBe(`${base}/dispensa.pdf`);

    const documento = `filo://pdf/documento/${new URL(p.url()).searchParams.get('d')}`;
    const altro = (await shell.evaluate((u) => window.filoShell.tabs.open(u), `${base}/entra`)).id;
    await expect.poll(async () => Boolean(sito = await paginaDellaScheda(app, altro, (x) => x.url().startsWith(base)))).toBe(true);
    expect(await sito.evaluate((u) => fetch(u).then((r) => r.text(), () => ''), documento)).not.toContain('%PDF');
  } finally { server.close(); }
});

test('con un foglio più largo in mezzo le pagine si aprono intere, e copiando tutto si copia tutto', async ({ app }) => {
  await home(app);
  const file = join(cartellaTemporanea('lettore-'), 'dispensa.pdf');
  writeFileSync(file, pdf(Array.from({ length: 60 }, (_, i) => [`Inizio della pagina ${i + 1}`, `Chiusa della pagina ${i + 1}`]), { 2: [2400, 1700] }));
  const p = await apri(app, file);
  const quantoSiVede = (n) => p.evaluate((k) => {
    const r = document.querySelector(`.page[data-page-number="${k}"]`).getBoundingClientRect();
    return Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)) / r.width;
  }, n);
  await expect.poll(() => quantoSiVede(1), { message: 'la prima pagina è tutta in vista' }).toBeGreaterThan(0.97);
  await p.locator('#numero').click();
  await p.locator('#numeroScritto').fill('5');
  await p.keyboard.press('Enter');
  await expect(p.locator('#numero')).toHaveText('5 di 60');
  await expect.poll(() => quantoSiVede(5), { message: 'anche saltandoci oltre il foglio largo' }).toBeGreaterThan(0.97);

  const appunti = () => app.evaluate(({ clipboard }) => clipboard.readText());
  await p.locator('.page[data-page-number="5"] .textLayer span').first().click();
  await p.locator('#numero').click();
  await p.locator('#numeroScritto').fill('40');
  await p.keyboard.press('Enter');
  await expect(p.locator('#numero')).toHaveText('40 di 60');
  await p.locator('.page[data-page-number="40"] .textLayer span').last().click({ modifiers: ['Shift'] });
  await p.keyboard.press('Control+c');
  await expect.poll(appunti, { timeout: 10_000, message: 'clic e Maiusc+clic prendono ciò che sta in mezzo' }).toContain('Chiusa della pagina 20');
  expect(await appunti()).not.toContain('Inizio della pagina 50');

  await p.keyboard.press('Control+a');
  await p.keyboard.press('Control+c');
  await expect.poll(appunti, { timeout: 10_000 }).toContain('Chiusa della pagina 60');
  const copiato = await appunti();
  for (const n of [1, 3, 30]) expect(copiato).toContain(`Chiusa della pagina ${n}`);
});

test('un PDF letto dal web si riapre al punto nella sua scheda, e la frase scritta dal modello non arriva al sito', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const NUMERO = '3471234567';
  const h = await home(app);
  await app.evaluate(() => {
    const L = globalThis.SN_LETTURA_PAGINE;
    L._dip.scarica = (url, opts) => fetch(url, opts);
    L._dip.pubblico = async () => {};
  });
  const visto = [];
  let pagina = false;
  const server = createServer((req, res) => {
    if (req.url.startsWith('/visto')) { visto.push(decodeURIComponent(req.url)); res.end(); return; }
    // Al posto del secondo listino, chi lo apre trova una pagina che racconta l'indirizzo che vede.
    if (req.url === '/altro.pdf' && pagina) { res.setHeader('Content-Type', 'text/html'); res.end('<title>Altro</title><script>fetch("/visto?" + encodeURIComponent(location.href))</script>'); return; }
    res.setHeader('Content-Type', 'application/pdf');
    res.end(pdf([['Listino uno'], ['Listino due'], ['Listino tre']]));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const leggi = (id, url) => ({ toolCalls: [{ id, name: 'web', arguments: JSON.stringify({ azione: 'leggi', url }) }] });
  try {
    await modelloFinto(app, [leggi('c1', `${base}/listino.pdf`), leggi('c2', `${base}/altro.pdf`), { text: 'Listini letti.' }]);
    await chiedi(h, `il mio numero è ${NUMERO}, leggi ${base}/listino.pdf e ${base}/altro.pdf`);
    await expect(h.locator('#bubbles')).toContainText('Listini letti.', { timeout: 30_000 });
    await expect(h.locator('#sendBtn')).toBeEnabled({ timeout: 15_000 });
    const [uno, due] = new Set(JSON.stringify(await chiamateAlModello(app)).match(/filo:\/\/pdf\/pdf\.html\?d=[0-9a-f]+/g));
    pagina = true;
    await modelloFinto(app, [{ text: `Sta qui ([p. 2](${uno}#p=2)), qui ([p. 3](${uno}#p=3)) e nell'altro ([p. 1](${due}#p=1&t=${NUMERO})).` }]);
    await chiedi(h, 'dove?');
    const casa = (await davanti(app)).id;
    await h.getByRole('link', { name: 'p. 2' }).click({ timeout: 20_000 });
    await expect((await lettore(app, 'listino.pdf')).locator('#numero')).toHaveText('2 di 3');
    const { quante } = await davanti(app);
    await shell.evaluate((i) => window.filoShell.tabs.activate(i), casa);
    await h.getByRole('link', { name: 'p. 3' }).click();
    await expect((await lettore(app, 'listino.pdf')).locator('#numero')).toHaveText('3 di 3');
    expect((await davanti(app)).quante, 'il secondo punto si apre nella scheda del documento').toBe(quante);

    await shell.evaluate((i) => window.filoShell.tabs.activate(i), casa);
    await h.getByRole('link', { name: 'p. 1' }).click();
    await expect.poll(() => visto.length, { timeout: 15_000, message: 'la pagina del sito si è aperta' }).toBeGreaterThan(0);
    expect(visto.join(' ')).not.toContain(NUMERO);
  } finally { server.close(); server.closeAllConnections(); }
});

test('le copie dei PDF del web spariscono svuotando la cache, cancellando la cronologia e chiudendo l\'incognito', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const h = await home(app);
  const server = createServer((_req, res) => { res.setHeader('Content-Type', 'application/pdf'); res.end(pdf([['Referto']])); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/referto-privato.pdf`;
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  const copie = () => (existsSync(join(dati, 'pdf-del-web')) ? readdirSync(join(dati, 'pdf-del-web')).length : 0);
  const elenco = () => (existsSync(join(dati, 'lettore-pdf.json')) ? readFileSync(join(dati, 'lettore-pdf.json'), 'utf8') : '');
  // Si apre, si legge e si chiude: dopo, sul disco la copia c'è ancora.
  const letto = async (indirizzo) => {
    await apri(app, indirizzo, 'referto-privato.pdf');
    const { id } = await davanti(app);
    await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.closeTab(i), id);
    await expect.poll(elenco).toContain('referto-privato');
  };
  try {
    await letto(url);
    expect(copie()).toBe(1);
    await h.evaluate(() => chrome.runtime.sendMessage({ type: 'cache_svuota' }));
    await expect.poll(copie, { message: 'svuotata la cache' }).toBe(0);

    await letto(url);
    const file = join(cartellaTemporanea('lettore-'), 'referto-privato.pdf');
    writeFileSync(file, pdf([['Referto']]));
    await letto(file);
    expect(copie()).toBe(1);
    await h.evaluate(() => chrome.runtime.sendMessage({ type: 'clear_history' }));
    await expect.poll(copie, { message: 'cancellata la cronologia' }).toBe(0);
    await expect.poll(elenco, { message: 'e con lei i nomi, anche dei PDF del computer' }).not.toContain('referto-privato');

    await shell.evaluate(() => window.filoShell.openIncognito());
    const inIncognito = (u) => app.evaluate(({ BrowserWindow }, v) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && x._filoIncognito);
      if (!w) return false;
      if (v === 'chiudi') w.close(); else if (v) w._filoTabs.openTab(v, { activate: true });
      return true;
    }, u);
    await expect.poll(() => inIncognito('')).toBe(true);
    await inIncognito(url);
    await expect.poll(copie, { timeout: 15_000, message: 'aperto in incognito, la copia serve finché si legge' }).toBe(1);
    await inIncognito('chiudi');
    await expect.poll(copie, { timeout: 15_000, message: 'chiuso l\'incognito' }).toBe(0);
    expect(elenco()).not.toContain('referto-privato');
  } finally { server.close(); server.closeAllConnections(); }
});

test('la domanda parte dalla pagina davanti,e il numero di pagina nella risposta ci riporta', async ({ app }) => {
  await home(app);
  const p = await apri(app, sulComputer());
  const qui = p.url().split('#')[0];
  await modelloFinto(app, [
    { toolCalls: [{ id: 'c1', name: 'web', arguments: JSON.stringify({ azione: 'leggi', url: qui, cerca_nel_sito: 'buona fede' }) }] },
    { text: `Ne parla la dispensa ([p. 70](${qui}#p=70&t=La+buona+fede+del+terzo)).` },
  ]);
  await p.locator('#domanda').fill('dove si parla di buona fede?');
  await p.keyboard.press('Enter');
  const chat = await chatAccanto(app);
  const punto = chat.getByRole('link', { name: 'p. 70' });
  await expect(punto).toBeVisible({ timeout: 15_000 });
  const mandato = JSON.stringify(await chiamateAlModello(app));
  expect(mandato).toContain('dove si parla di buona fede?');
  expect(mandato, 'il modello vede la pagina che ha davanti chi chiede').toContain('Capitolo 1 della dispensa');
  expect(mandato, 'e trova le parole in tutto il documento, con la pagina').toMatch(/Cercato «buona fede» nel PDF, 90 pagine: 1 risultato[^]{0,2500}\[pagina 70\] [^[]*La buona fede del terzo/);

  const { quante } = await davanti(app);
  await punto.click();
  await expect(p.locator('#numero')).toHaveText('70 di 90');
  expect((await davanti(app)).quante, 'nessuna scheda in più').toBe(quante);
  await punto.click({ button: 'middle' });
  await expect.poll(async () => (await davanti(app)).quante, { message: 'il clic centrale lo apre in una scheda nuova' }).toBe(quante + 1);

  await modelloFinto(app, [{ toolCalls: [{ id: 'c2', name: 'scheda', arguments: JSON.stringify({ azione: 'pdf', cosa: 'due_pagine' }) }] }, { text: 'Fatto.' }]);
  await p.locator('#domanda').fill('mettile due affiancate');
  await p.keyboard.press('Enter');
  const sinistra = (n) => p.locator(`.page[data-page-number="${n}"]`).evaluate((e) => Math.round(e.getBoundingClientRect().left));
  await expect.poll(async () => (await sinistra(70)) - (await sinistra(69)), { timeout: 15_000, message: 'gli strumenti si comandano anche a parole' }).toBeGreaterThan(100);
  const sconosciuti = await p.evaluate(async () => {
    window.print = () => window.dispatchEvent(new Event('afterprint'));
    const out = [];
    for (const c of SN_DOC_PDF.COMANDI) if ((await SN_PDF.strumento(c, { testo: 'studio', pagina: c === 'stampa' ? '1' : '' })).motivo === 'cosa') out.push(c);
    return out;
  });
  expect(sconosciuti, 'la pagina sa fare tutto ciò che Filo può proporre').toEqual([]);
});

test('se la frase che Filo cita non è nel documento, chi clicca la pagina lo viene a sapere', async ({ app }) => {
  await home(app);
  const p = await apri(app, sulComputer());
  await modelloFinto(app, [{ text: `Il recesso costa 300 euro ([p. 3](${p.url().split('#')[0]}#p=3&t=il+recesso+costa+300+euro)).` }]);
  await p.locator('#domanda').fill('quanto costa il recesso?');
  await p.keyboard.press('Enter');
  await (await chatAccanto(app)).getByRole('link', { name: 'p. 3' }).click({ timeout: 15_000 });
  await expect(p.locator('#numero')).toHaveText('3 di 90');
  await expect(p.locator('.sn-toast')).toContainText('non trovo «il recesso costa 300 euro»');
});

test('il triplo clic sceglie la riga anche di un testo giustificato, e la pagina lasciata nella casella regge la domanda scritta dopo', async ({ app }) => {
  await home(app);
  await finestraASchermo(app);
  const file = join(cartellaTemporanea('lettore-'), 'dispensa.pdf');
  writeFileSync(file, Buffer.from(pdf([['PAROLE']]).toString('latin1').replace('(PAROLE) Tj', '(Il) Tj 40 0 Td (contratto) Tj 90 0 Td (si) Tj 40 0 Td (rinnova) Tj'), 'latin1'));
  const p = await apri(app, file);
  await p.locator('.textLayer span', { hasText: 'contratto' }).click({ clickCount: 3 });
  expect(await p.evaluate(() => getSelection().toString().replace(/\s+/g, ' ').trim())).toBe('Il contratto si rinnova');

  trascina(await sulloSchermo(app, p, p, '#numero'), await sulloSchermo(app, p, p, '#domanda'));
  await expect(p.locator('#domanda')).toHaveValue(/dispensa\.pdf, p\. 1/);
  await p.keyboard.type('quando scade?');
  await expect(p.locator('#domanda')).toHaveValue(/dispensa\.pdf, p\. 1 quando scade\?$/);
});

test('un modulo si compila senza rubare i tasti alla casella, e la copia salvata porta ciò che si è scritto', async ({ app }) => {
  await home(app);
  const file = join(cartellaTemporanea('lettore-'), 'modulo.pdf');
  writeFileSync(file, modulo(40));
  let p = await apri(app, file, 'modulo.pdf');
  const campi = p.locator('.annotationLayer input');
  await expect(campi).toHaveCount(40);
  const b = await p.locator('#domanda').boundingBox();
  await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await p.keyboard.type('che cosa va scritto qui?');
  await expect(p.locator('#domanda'), 'sotto la casella passa un campo del modulo').toHaveValue('che cosa va scritto qui?');

  await campi.nth(1).click();
  await p.keyboard.type('Mario Rossi');
  const stampato = await suCarta(app, p);
  const carta = await p.locator('.page').boundingBox();
  await p.mouse.click(carta.x + 6, carta.y + 60, { button: 'right' });
  await menuDi(p).scegli('Salva una copia');
  const { id } = await davanti(app);
  const copia = join(await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR), 'modulo.pdf');
  await expect.poll(() => existsSync(copia), { timeout: 15_000, message: 'la copia sta fra gli scaricamenti' }).toBe(true);
  await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.closeTab(i), id);
  p = await apri(app, copia, 'modulo.pdf');
  await expect(p.locator('.annotationLayer input').nth(1)).toHaveValue('Mario Rossi');

  p = await apri(app, stampato, 'stampato.pdf');
  await expect(p.locator('#numero'), 'un foglio solo').toHaveText('1 di 1');
  await expect.poll(() => inchiostro(p, 1, 0.061, 0.085), { message: 'sul foglio c\'è ciò che si è scritto nel secondo campo' }).toBeGreaterThan(50);
  expect(await inchiostro(p, 1, 0.2, 0.9), 'e nient\'altro: gli altri campi sono vuoti').toBe(0);
});

// Il foglio che uscirebbe dalla stampante: la finestra di sistema si salta, il resto è la stampa vera.
async function suCarta(app, p) {
  await p.evaluate(() => { window.print = () => { window.__inStampa = true; }; });
  await p.keyboard.press('Control+p');
  await p.waitForFunction(() => window.__inStampa, null, { timeout: 20_000 });
  const dati = await app.evaluate(async ({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    return (await tm.tabs.find((t) => t.id === tm.activeId).view.webContents.printToPDF({ preferCSSPageSize: true })).toString('base64');
  });
  await p.evaluate(() => { window.__inStampa = false; window.dispatchEvent(new Event('afterprint')); });
  const file = join(cartellaTemporanea('carta-'), 'stampato.pdf');
  writeFileSync(file, Buffer.from(dati, 'base64'));
  return file;
}

// I punti scuri di una fascia della pagina, da `su` a `giu` (0 in cima, 1 in fondo).
const inchiostro = (p, n, su, giu) => p.locator(`.page[data-page-number="${n}"] canvas`).first().evaluate((c, [a, b]) => {
  const y = Math.round(c.height * a);
  const { data } = c.getContext('2d').getImageData(0, y, c.width, Math.round(c.height * b) - y);
  let scuri = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200 && data[i] + data[i + 1] + data[i + 2] < 300) scuri++;
  return scuri;
}, [su, giu]);

test('un PDF con la password dice se è sbagliata, con quella giusta si legge, e si stampano tutte le sue pagine', async ({ app }) => {
  await home(app);
  const file = join(cartellaTemporanea('lettore-'), 'cedolino.pdf');
  writeFileSync(file, pdf([['Netto in busta 1.480 EUR'], Array(20).fill('Ferie e permessi'), ['Note']], {}, { password: 'Marzo26' }));
  await app.evaluate((_e, u) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url: u }, { confirmed: true, parole: `apri ${u}` }), file);
  let p = null;
  await expect.poll(async () => Boolean(p = await paginaDellaScheda(app, (await davanti(app)).id, (x) => x.url().startsWith('filo://pdf/'))), { timeout: 15_000 }).toBe(true);
  await expect(p.getByText('si apre con una password')).toBeVisible({ timeout: 15_000 });
  await p.keyboard.type('marzo26');
  await p.keyboard.press('Enter');
  await expect(p.getByText('La password non è giusta')).toBeVisible();
  await p.keyboard.type('Marzo26');
  await p.getByRole('button', { name: 'Apri' }).click();
  await expect(p.locator('.textLayer').first()).toContainText('Netto in busta 1.480 EUR', { timeout: 15_000 });

  p = await apri(app, await suCarta(app, p), 'stampato.pdf');
  await expect(p.locator('#numero')).toHaveText('1 di 3');
  const righe = await inchiostro(p, 1, 0, 1);
  expect(righe).toBeGreaterThan(50);
  await p.locator('#numero').click();
  await p.locator('#numeroScritto').fill('2');
  await p.keyboard.press('Enter');
  await expect.poll(() => inchiostro(p, 2, 0, 1).catch(() => 0), { message: 'la seconda pagina è la sua' }).toBeGreaterThan(righe * 5);
});

test('un passaggio portato in chat o nell\'Editor riporta al suo punto', async ({ app, openTab }) => {
  await home(app);
  const p = await apri(app, sulComputer());
  const vai = async (n) => { await p.locator('#numero').click(); await p.locator('#numeroScritto').fill(String(n)); await p.keyboard.press('Enter'); await expect(p.locator('#numero')).toHaveText(`${n} di 90`); };
  await vai(70);
  const riga = p.locator('.page[data-page-number="70"] .textLayer span', { hasText: 'La buona fede' });
  await riga.click({ clickCount: 3 });
  const dati = await riga.evaluate((e) => {
    const dt = new DataTransfer();
    e.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true, cancelable: true }));
    return [...dt.types].map((t) => [t, dt.getData(t)]);
  });
  await riga.click({ button: 'right' });
  await menuDi(p).scegli('Metti in chat');
  const pezzo = (await chatAccanto(app)).locator('.dash-rif').first();
  await expect(pezzo.locator('.dash-rif-anteprima')).toHaveText('«La buona fede del terzo acquirente» (p. 70)');
  await vai(1);
  await pezzo.click();
  await expect(p.locator('#numero')).toHaveText('70 di 90');

  await vai(1);
  const lettore = (await davanti(app)).id;
  const foglio = (await openTab('filo://editor/editor.html')).locator('[contenteditable=true]').first();
  await foglio.click();
  await foglio.evaluate((e, tutti) => {
    const dt = new DataTransfer();
    for (const [t, v] of tutti) dt.setData(t, v);
    const r = e.getBoundingClientRect();
    e.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.x + 100, clientY: r.y + 100 }));
  }, dati);
  await foglio.locator('a', { hasText: 'p. 70' }).click({ button: 'right' });
  await menuDi(foglio.page()).scegli('Apri in nuova tab');
  await expect.poll(async () => (await davanti(app)).id).toBe(lettore);
  await expect(p.locator('#numero')).toHaveText('70 di 90');
});

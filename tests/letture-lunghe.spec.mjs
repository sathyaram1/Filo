// #1596.1, #1475.1 e #2885 — documenti dal disco e file dell'Editor letti dalla chat di Filo: insieme alle pagine si
// accorciano per stare nella finestra del modello, con l'avviso, invece di finire in errore; arrivano interi fino al tetto
// della chat dell'Editor, e oltre lo dice Filo sotto la risposta. Il modello è finto (helpers/modelloConFinestra).

import { test, expect } from './fixtures/electron.mjs';
import { modelloConFinestra } from './helpers/modelloConFinestra.mjs';
import { cartellaInCasa } from './helpers/percorsi.mjs';
import { pdf } from './helpers/documentiFinti.mjs';
import { writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const NEWTAB = 'filo://newtab/';
const MARCHI = ['ALFA', 'BETA', 'GAMMA', 'INIZIO', 'FINE'];
const modello = (app, opzioni) => modelloConFinestra(app, { ...opzioni, marchi: MARCHI });

// Un documento di testo da circa 16.000 caratteri: il marchio in cima.
function documento(nome) {
  const riga = `Voce del registro ${nome} con importi, scadenze e note da controllare prima di rispondere. `;
  return `MARCHIO_${nome}: il dato che serve sta qui.\n${Array.from({ length: 170 }, (_, i) => `${i}. ${riga}`).join('\n')}`;
}

let CASA;
test.beforeAll(() => { CASA = cartellaInCasa('filo-letture-lunghe-'); });
test.afterAll(() => { if (CASA) rmSync(CASA, { recursive: true, force: true }); });

function documentiSulDisco(nomi) {
  return nomi.map((nome) => {
    const p = join(CASA, `registro-${nome.toLowerCase()}.txt`);
    writeFileSync(p, documento(nome));
    return p;
  });
}

// Un file dell'Editor con `testo` in un paragrafo solo, com'è nella collezione che l'Editor rispecchia per il main.
async function fileDellEditor(app, id, testo) {
  await app.evaluate(async (_e, { id, testo }) => {
    await globalThis.chrome.storage.local.set({
      'filo.editor.collection': {
        version: 2, activeId: id,
        files: [{ id, meta: { title: 'Tesi', modified: new Date().toISOString() }, content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: testo }] }] } }],
      },
    });
  }, { id, testo });
}

async function chiedi(page, testo) {
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
}

const ultimaRichiesta = async (app) => (await app.evaluate(() => globalThis.__accettate)).at(-1);

for (const caso of [
  { nome: 'senza la finestra nota, dopo il rifiuto del fornitore', listino: false },
  { nome: 'con la finestra nota dal listino, prima di mandare', listino: true },
]) {
  test(`tre documenti lunghi nello stesso turno (${caso.nome}): la risposta arriva e ognuno porta l'avviso di cosa manca`, async ({ app, openTab }) => {
    test.setTimeout(120_000);
    const page = await openTab(NEWTAB);
    const percorsi = documentiSulDisco(['ALFA', 'BETA', 'GAMMA']);
    // Posto per un documento intero e un pezzo del secondo.
    await modello(app, {
      posto: 24000, listino: caso.listino,
      piani: [{ strumenti: percorsi.map((percorso) => ({ nome: 'LEGGI_DOCUMENTO', args: { percorso } })) }, { finale: 'RISPOSTA PRONTA' }],
    });
    await chiedi(page, 'confronta i tre registri');

    const bolla = page.locator('.dash-bubble-filo', { hasText: 'RISPOSTA PRONTA' });
    await expect(bolla).toBeVisible({ timeout: 40_000 });
    await expect(bolla).toContainText('visti: ALFA');
    await expect(bolla).toContainText('Il modello non riusciva a leggere tutto insieme');
    await expect(bolla).toContainText(/document[oi]/);
    await expect(bolla).toContainText('chiedimi di rileggerli');
    await expect(bolla).not.toContainText('pagin');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'più testo di quanto il modello riesca' })).toHaveCount(0);

    // Al modello: il primo intero, ognuno degli altri con l'avviso di cosa manca e di come rileggerlo.
    const ultima = await ultimaRichiesta(app);
    expect(ultima).toContain('MARCHIO_ALFA');
    expect(ultima).not.toContain('MARCHIO_GAMMA');
    expect(ultima).toContain('Documento "registro-gamma.txt" letto ma lasciato fuori');
    expect(ultima).toMatch(/registro-beta\.txt"[\s\S]*?(Letto fino al carattere \d+ su \d+: il resto non stava|letto ma lasciato fuori)/);
    expect(ultima).toMatch(/lo rileggi da solo con file\(leggi\) e il percorso/);
  });
}

test('un file dell\'Editor letto per intero e un documento nello stesso turno si accorciano insieme, e la risposta arriva', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await openTab(NEWTAB);
  const [percorso] = documentiSulDisco(['BETA']);
  await fileDellEditor(app, 'tesi-1', `MARCHIO_ALFA ${'Capitolo della tesi sul bilancio del comune. '.repeat(900)}`);
  await modello(app, {
    posto: 30000,
    piani: [{ strumenti: [{ nome: 'LEGGI_DOCUMENTO', args: { percorso } }, { nome: 'LEGGI_FILE', args: { fileId: 'tesi-1' } }] }, { finale: 'RISPOSTA DUE' }],
  });
  await chiedi(page, 'confronta il registro con la mia tesi');
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'RISPOSTA DUE' });
  await expect(bolla).toBeVisible({ timeout: 40_000 });
  // Nello stesso giro resta intero il primo chiesto, il documento; del file dell'Editor resta l'inizio, detto.
  await expect(bolla).toContainText('visti: ALFA, BETA');
  await expect(bolla).toContainText('Il modello non riusciva a leggere tutto insieme, così di un documento ho tenuto solo l\'inizio');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'più testo di quanto il modello riesca' })).toHaveCount(0);
  const ultima = await ultimaRichiesta(app);
  expect(ultima).toMatch(/\[Caratteri da 0 a \d+ su \d+ del file tesi-1\][\s\S]*?Letto fino al carattere \d+ su \d+: il resto non stava/);
  expect(ultima).toMatch(/il seguito lo leggi da solo con file\(leggi_editor\) col fileId tesi-1 e da: \d+/);
});

test('se anche accorciando tutto non ci sta, l\'errore parla dei documenti letti, non di pagine', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await openTab(NEWTAB);
  const percorsi = documentiSulDisco(['ALFA', 'BETA', 'GAMMA']);
  // Oltre la prima richiesta non ci stanno nemmeno i rimandi dei documenti tolti.
  await modello(app, { posto: 200, piani: [{ strumenti: percorsi.map((percorso) => ({ nome: 'LEGGI_DOCUMENTO', args: { percorso } })) }, { finale: 'MAI' }] });
  await chiedi(page, 'confronta i tre registri');
  const errore = page.locator('.dash-bubble-filo', { hasText: 'più testo di quanto il modello riesca' });
  await expect(errore).toBeVisible({ timeout: 40_000 });
  await expect(errore).toContainText('chiedimi meno documenti alla volta');
  await expect(errore).not.toContainText('pagine');
  await expect(errore).toContainText('chat nuova');
});

test('un file dell\'Editor di 40.000 caratteri arriva intero al modello, non a pagine né ai primi 8.000', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const page = await openTab(NEWTAB);
  const testo = `MARCHIO_INIZIO ${'Capitolo della tesi sul bilancio del comune. '.repeat(900)} MARCHIO_FINE`;
  expect(testo.length).toBeGreaterThan(40000);
  await fileDellEditor(app, 'tesi-1', testo);
  await modello(app, { posto: 200000, piani: [{ strumenti: [{ nome: 'LEGGI_FILE', args: { fileId: 'tesi-1' } }] }, { finale: 'LETTA' }] });
  await chiedi(page, 'come finisce la mia tesi?');
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'LETTA' });
  await expect(bolla).toBeVisible({ timeout: 40_000 });
  await expect(bolla).toContainText('visti: INIZIO, FINE');
  await expect(bolla).not.toContainText('Il documento è lungo');
  const ultima = await ultimaRichiesta(app);
  expect(ultima).toContain('[Contenuto completo del file tesi-1]');
  expect(ultima).not.toMatch(/Esito lungo circa [\d.]+ token: pagina 1/);
});

test('un file dell\'Editor oltre il tetto: lo dice Filo sotto la risposta, e chiesto il seguito lo legge da lì', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await openTab(NEWTAB);
  const testo = `MARCHIO_INIZIO ${'x'.repeat(360000)} MARCHIO_FINE`;
  await fileDellEditor(app, 'tesi-1', testo);
  await modello(app, {
    posto: 900000,
    piani: [
      { strumenti: [{ nome: 'LEGGI_FILE', args: { fileId: 'tesi-1' } }] }, { finale: 'PRIMA PARTE' },
      // #1702.1 — il punto da cui riprendere lo trova in quello che ha davanti, come un modello vero: non glielo si scrive.
      { strumenti: [{ nome: 'LEGGI_FILE', args: { fileId: 'tesi-1' }, daDa: 'col fileId tesi-1 e da: (\\d+)' }] }, { finale: 'RISPOSTA_SUL_SEGUITO' },
    ],
  });
  await chiedi(page, 'come finisce la mia tesi?');
  const prima = page.locator('.dash-bubble-filo', { hasText: 'PRIMA PARTE' });
  await expect(prima).toBeVisible({ timeout: 40_000 });
  await expect(prima).toContainText('visti: INIZIO)');
  // L'avviso è di Filo, nella bolla, con quanto ha letto e come chiedere il resto: non dipende dal modello.
  await expect(prima).toContainText(`Il documento è lungo: ho letto i primi 350.000 caratteri su ${testo.length.toLocaleString('it-IT')}.`);
  await expect(prima).toContainText('Se ti serve il resto, chiedimi di leggere il seguito.');
  expect(await ultimaRichiesta(app)).toContain('il seguito con file(leggi_editor) col fileId tesi-1 e da: 350000');

  await chiedi(page, 'leggimi il seguito');
  const seguito = page.locator('.dash-bubble-filo', { hasText: 'RISPOSTA_SUL_SEGUITO' });
  await expect(seguito).toBeVisible({ timeout: 40_000 });
  await expect(seguito).toContainText(/visti: [^)]*FINE/);
  await expect(seguito).not.toContainText('Il documento è lungo');
  // Nei turni dopo la prima lettura torna col tetto di un esito, a pagine: i 350.000 caratteri non si ripagano a ogni turno.
  const dopo = await ultimaRichiesta(app);
  expect(dopo).toMatch(/Esito lungo circa [\d.]+ token: pagina 1 di \d+/);
  expect(dopo.length).toBeLessThan(200000);
});

// #1702.1 — un turno interrotto resta nella scheda e non nella memoria della conversazione: da lì il file tornava intero.
test('un file dell\'Editor letto in un turno interrotto torna a pagine, e al nuovo messaggio la risposta arriva', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await openTab(NEWTAB);
  const testo = `MARCHIO_INIZIO ${'x'.repeat(360000)} MARCHIO_FINE`;
  await fileDellEditor(app, 'tesi-1', testo);
  await modello(app, {
    posto: 900000,
    piani: [{ strumenti: [{ nome: 'LEGGI_FILE', args: { fileId: 'tesi-1' } }] }, { guasto: true }, { finale: 'RIPRESO' }],
  });
  await chiedi(page, 'come finisce la mia tesi?');
  await expect.poll(() => app.evaluate(() => globalThis.__accettate.length), { timeout: 40_000 }).toBe(2);
  await expect(page.locator('#sendBtn')).toBeEnabled({ timeout: 40_000 });

  await chiedi(page, 'riprova');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'RIPRESO' })).toBeVisible({ timeout: 40_000 });
  const dopo = await ultimaRichiesta(app);
  expect(dopo).toMatch(/Esito lungo circa [\d.]+ token: pagina 1 di \d+/);
  expect(dopo).toContain('il seguito con file(leggi_editor) col fileId tesi-1 e da: 350000');
  expect(dopo.length).toBeLessThan(200000);
});

// #2885 — un documento dal disco si fermava ai primi 16.000 caratteri, senza dirlo all'utente e senza seguito.
test('un documento dal disco di 60.000 caratteri arriva intero al modello, col dato in fondo', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const page = await openTab(NEWTAB);
  const percorso = join(CASA, 'estratto-conto.txt');
  writeFileSync(percorso, `MARCHIO_INIZIO ${'Movimento del conto con data, importo e causale. '.repeat(1300)} MARCHIO_FINE`);
  await modello(app, { posto: 200000, piani: [{ strumenti: [{ nome: 'LEGGI_DOCUMENTO', args: { percorso } }] }, { finale: 'LETTO' }] });
  await chiedi(page, 'qual è il saldo finale del mio estratto conto?');
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'LETTO' });
  await expect(bolla).toBeVisible({ timeout: 40_000 });
  await expect(bolla).toContainText('visti: INIZIO, FINE');
  await expect(bolla).not.toContainText('Il documento è lungo');
  const ultima = await ultimaRichiesta(app);
  expect(ultima).not.toContain('documento troncato');
  expect(ultima).not.toMatch(/Esito lungo circa [\d.]+ token: pagina 1/);
});

test('un documento dal disco oltre il tetto: lo dice Filo sotto la risposta, e chiesto il seguito lo legge da lì', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await openTab(NEWTAB);
  const percorso = join(CASA, 'libro.txt');
  const testo = `MARCHIO_INIZIO ${'x'.repeat(360000)} MARCHIO_FINE`;
  writeFileSync(percorso, testo);
  await modello(app, {
    posto: 900000,
    piani: [
      { strumenti: [{ nome: 'LEGGI_DOCUMENTO', args: { percorso } }] }, { finale: 'PRIMA PARTE' },
      { strumenti: [{ nome: 'LEGGI_DOCUMENTO', args: { percorso }, daDa: 'libro\\.txt" e da: (\\d+)' }] }, { finale: 'RISPOSTA_SUL_SEGUITO' },
    ],
  });
  await chiedi(page, 'come finisce il libro?');
  const prima = page.locator('.dash-bubble-filo', { hasText: 'PRIMA PARTE' });
  await expect(prima).toBeVisible({ timeout: 40_000 });
  await expect(prima).toContainText('visti: INIZIO)');
  // L'avviso è di Filo, nella bolla: non dipende dal modello.
  await expect(prima).toContainText(`Il documento è lungo: ho letto i primi 350.000 caratteri su ${testo.length.toLocaleString('it-IT')}.`);
  await expect(prima).toContainText('Se ti serve il resto, chiedimi di leggere il seguito.');
  await prima.screenshot({ path: 'tests/.shots/documento-oltre-il-tetto.png' });
  const richiesta = await ultimaRichiesta(app);
  expect(richiesta).toContain(`caratteri da 0 a 350000 su ${testo.length}`);
  expect(richiesta).toMatch(/il seguito con file\(leggi\) e il percorso "[^"]*libro\.txt" e da: 350000/);

  await chiedi(page, 'leggimi il seguito');
  const seguito = page.locator('.dash-bubble-filo', { hasText: 'RISPOSTA_SUL_SEGUITO' });
  await expect(seguito).toBeVisible({ timeout: 40_000 });
  await expect(seguito).toContainText(/visti: [^)]*FINE/);
  await expect(seguito).not.toContainText('Il documento è lungo');
  const dopo = await ultimaRichiesta(app);
  expect(dopo).toContain(`caratteri da 350000 a ${testo.length} su ${testo.length}`);
  // Nei turni dopo la prima lettura torna col tetto di un esito, a pagine: i 350.000 caratteri non si ripagano a ogni turno.
  expect(dopo).toMatch(/Esito lungo circa [\d.]+ token: pagina 1 di \d+/);
  expect(dopo.length).toBeLessThan(200000);
});

// #2885.1 — il PDF è l'esempio della segnalazione: un libro in PDF si legge a pezzi come il testo, e oltre la fine il
// modello sa che non c'è altro invece di ricevere un pezzo vuoto.
test('un PDF dal disco oltre il tetto: si legge il seguito, e oltre la fine il modello sa che è finito', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const page = await openTab(NEWTAB);
  const percorso = join(CASA, 'bilancio.pdf');
  const righe = (p) => Array.from({ length: 50 }, (_, i) => `Riga ${p}.${i} del bilancio del comune con importi, scadenze e note di revisione.`);
  const pagine = Array.from({ length: 95 }, (_, p) => righe(p));
  pagine[0][0] = 'MARCHIO_INIZIO';
  pagine[94][49] = 'MARCHIO_FINE';
  writeFileSync(percorso, pdf(pagine));
  await modello(app, {
    posto: 900000,
    piani: [
      { strumenti: [{ nome: 'LEGGI_DOCUMENTO', args: { percorso } }] }, { finale: 'PRIMA PARTE' },
      { strumenti: [{ nome: 'LEGGI_DOCUMENTO', args: { percorso, da: 350000 } }] }, { finale: 'RISPOSTA_SUL_SEGUITO' },
      { strumenti: [{ nome: 'LEGGI_DOCUMENTO', args: { percorso, da: 5000000 } }] }, { finale: 'OLTRE_LA_FINE' },
    ],
  });
  await chiedi(page, 'come finisce il bilancio?');
  const prima = page.locator('.dash-bubble-filo', { hasText: 'PRIMA PARTE' });
  await expect(prima).toBeVisible({ timeout: 40_000 });
  await expect(prima).toContainText('visti: INIZIO)');
  await expect(prima).toContainText(/Il documento è lungo: ho letto i primi 350\.000 caratteri su [\d.]+\./);
  const richiesta = await ultimaRichiesta(app);
  const totale = Number((richiesta.match(/95 pagine, caratteri da 0 a 350000 su (\d+)/) || [])[1]);
  expect(totale, 'il PDF passa il tetto, e il modello sa quanto è lungo').toBeGreaterThan(350000);
  expect(richiesta).toMatch(/il seguito con file\(leggi\) e il percorso "[^"]*bilancio\.pdf" e da: 350000/);

  await chiedi(page, 'leggimi il seguito');
  const seguito = page.locator('.dash-bubble-filo', { hasText: 'RISPOSTA_SUL_SEGUITO' });
  await expect(seguito).toBeVisible({ timeout: 40_000 });
  await expect(seguito).toContainText(/visti: [^)]*FINE/);
  await expect(seguito).not.toContainText('Il documento è lungo');
  expect(await ultimaRichiesta(app)).toContain(`caratteri da 350000 a ${totale} su ${totale}`);

  await chiedi(page, 'e dopo?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'OLTRE_LA_FINE' })).toBeVisible({ timeout: 40_000 });
  expect(await ultimaRichiesta(app)).toContain(`[Documento "bilancio.pdf": è lungo ${totale} caratteri, e dal carattere ${totale} `
    + 'non c\'è altro da leggere: il documento finisce prima.]');
});

// #2885.2 — il seguito di un file dell'Editor già letto fino in fondo: il modello sa che è finito, non riceve un pezzo vuoto.
test('il seguito di un file dell\'Editor già letto fino in fondo: il modello sa che il file è finito', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await openTab(NEWTAB);
  const testo = `MARCHIO_ALFA ${Array.from({ length: 40 }, (_, i) => `Paragrafo ${i} della tesi sul bilancio del comune.`).join(' ')}`;
  await fileDellEditor(app, 'tesi-2', testo);
  await modello(app, {
    posto: 900000,
    piani: [
      { strumenti: [{ nome: 'LEGGI_FILE', args: { fileId: 'tesi-2' } }] }, { finale: 'TESI LETTA' },
      { strumenti: [{ nome: 'LEGGI_FILE', args: { fileId: 'tesi-2', da: testo.length } }] }, { finale: 'SEGUITO_FINITO' },
    ],
  });
  await chiedi(page, 'leggi la mia tesi');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'TESI LETTA' })).toBeVisible({ timeout: 40_000 });
  expect(await ultimaRichiesta(app)).toContain('[Contenuto completo del file tesi-2]');

  await chiedi(page, 'leggimi il seguito');
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'SEGUITO_FINITO' });
  await expect(bolla).toBeVisible({ timeout: 40_000 });
  await expect(bolla).not.toContainText('Il documento è lungo');
  const ultima = await ultimaRichiesta(app);
  expect(ultima).toContain(`[File dell'Editor tesi-2: è lungo ${testo.length} caratteri, e dal carattere ${testo.length} `
    + 'non c\'è altro da leggere: il file finisce prima.]');
  expect(ultima).not.toContain(`Caratteri da ${testo.length} a ${testo.length}`);
});

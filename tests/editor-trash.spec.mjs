// Eliminazione di un documento nell'editor: deve restare RECUPERABILE anche se
// arrivano altri avvisi o se si chiude e riapre la pagina.
//
// Prima c'era un solo avviso riusato: il secondo avviso distruggeva il primo
// insieme al suo "Annulla", e il documento appena eliminato diventava
// irrecuperabile (nessun cestino, storico versioni buttato via). Questi test
// asseriscono il SUCCESSO del recupero — il documento torna col SUO testo — non
// l'assenza di un messaggio d'errore.

import { expect, test } from './fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const shotsDir = join(__dirname, '.shots');

// Sostituisce il contenuto del foglio e notifica l'editor (come la digitazione).
async function setDocText(page, text) {
  await page.evaluate((t) => {
    const doc = document.getElementById('doc');
    doc.innerHTML = `<p>${t}</p>`;
    doc.dispatchEvent(new Event('input', { bubbles: true }));
  }, text);
}

async function newDocWithText(page, text) {
  await page.click('#docSwitch');
  await page.click('#docNew');
  await setDocText(page, text);
  await expect(page.locator('#doc')).toHaveText(text);
}

// Documenti e cestino vivono in due posti, la pagina e l'archivio di Filo: azzerarne uno solo li farebbe tornare.
async function daCapo(page) {
  await page.evaluate(async () => {
    localStorage.removeItem('filo.editor.trash');
    localStorage.removeItem('filo.editor.collection');
    await chrome.storage.local.remove(['filo.editor.collection', 'filo.editor.cestino']);
  });
  await page.reload();
  await page.waitForSelector('#doc');
}

// Testo di tutti i documenti della collezione (dal menu, senza aprirli uno a uno).
async function docTexts(page) {
  return page.evaluate(() => {
    const col = JSON.parse(localStorage.getItem('filo.editor.collection'));
    const plain = (f) => JSON.stringify(f && f.content || '');
    return (col.files || []).map(plain);
  });
}

test('due eliminazioni di fila: l\'"Annulla" del PRIMO documento è ancora lì e lo riporta indietro', async ({ openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await daCapo(page);

  // Tre documenti con testi diversi.
  await page.click('#doc');
  await setDocText(page, 'contenuto ALFA');
  await newDocWithText(page, 'contenuto BETA');
  await newDocWithText(page, 'contenuto GAMMA');

  // Elimina il primo e, SENZA aspettare, anche il secondo.
  await page.click('#docSwitch');
  await expect(page.locator('.ed-doc-item')).toHaveCount(3);
  await page.locator('.ed-doc-item').nth(0).locator('.ed-doc-del').click();
  await page.locator('.ed-doc-item').nth(0).locator('.ed-doc-del').click();
  await expect(page.locator('.ed-doc-item')).toHaveCount(1);

  // Entrambi gli avvisi sono in piedi, ciascuno col suo "Annulla".
  const toasts = page.locator('.ed-toast.show');
  await expect(toasts).toHaveCount(2);
  await expect(page.locator('.ed-toast.show .ed-toast-action')).toHaveCount(2);
  // Due avvisi entrano comodamente nella finestra: la pila non deve mettersi
  // in modalità "scorri" (barra di scorrimento addosso agli avvisi).
  await expect.poll(() => page.evaluate(() => {
    const h = document.getElementById('edToasts');
    return h ? h.classList.contains('scrolling') : true;
  })).toBe(false);
  mkdirSync(shotsDir, { recursive: true });
  await page.screenshot({ path: join(shotsDir, 'editor-trash-two-toasts.png') });

  // Premo l'"Annulla" del PRIMO avviso (il documento ALFA, eliminato per primo).
  await toasts.first().locator('.ed-toast-action').click();

  // ALFA è tornato: due documenti, e il ripristinato ha il SUO testo.
  await page.click('#docSwitch');
  await expect(page.locator('.ed-doc-item')).toHaveCount(2);
  const texts = await docTexts(page);
  expect(texts.join('|')).toContain('contenuto ALFA');
  expect(texts.join('|')).toContain('contenuto GAMMA');
});

test('un documento eliminato resta nel cestino e si recupera anche dopo aver riaperto la pagina', async ({ openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await daCapo(page);

  await page.click('#doc');
  await setDocText(page, 'testo da recuperare');
  await newDocWithText(page, 'documento che resta');

  // Elimina il primo documento.
  await page.click('#docSwitch');
  await expect(page.locator('.ed-doc-item')).toHaveCount(2);
  await page.locator('.ed-doc-item').nth(0).locator('.ed-doc-del').click();
  await expect(page.locator('.ed-doc-item')).toHaveCount(1);

  // Chiudi e riapri la pagina: l'avviso con "Annulla" non c'è più, ma il
  // documento non è perso.
  await page.reload();
  await page.waitForSelector('#doc');
  await expect(page.locator('.ed-toast')).toHaveCount(0);

  await page.click('#docSwitch');
  await expect(page.locator('#docTrash')).toContainText('Cestino (1)');
  await page.click('#docTrash');

  const item = page.locator('.ed-tr-item');
  await expect(item).toHaveCount(1);
  await expect(item).toContainText('testo da recuperare');
  await page.screenshot({ path: join(shotsDir, 'editor-trash-panel.png') });

  await page.locator('.ed-tr-restore').click();

  // Il documento è tornato nell'elenco col suo testo, e il cestino si è svuotato.
  await page.click('#docSwitch');
  await expect(page.locator('.ed-doc-item')).toHaveCount(2);
  const texts = await docTexts(page);
  expect(texts.join('|')).toContain('testo da recuperare');
  await expect(page.locator('#docTrash')).toHaveCount(0);
});

// #4313: dodici documenti o 1,5 MB, e una foto cacciava per sempre gli altri.
test('quindici documenti eliminati, alcuni con foto, sono tutti nel cestino dopo la riapertura, e le foto tornano', async ({ openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await daCapo(page);
  // Due già nel cestino di prima, sulla pagina: passano nel posto nuovo. Gli altri tredici si eliminano qui.
  const pesoFoto = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 800; c.height = 600;
    const g = c.getContext('2d');
    const px = g.createImageData(c.width, c.height);
    for (let i = 0; i < px.data.length; i++) px.data[i] = i % 4 === 3 ? 255 : (i / 2000 + Math.random() * 120) % 256;
    g.putImageData(px, 0, 0);
    const foto = c.toDataURL('image/jpeg', 0.95);
    const file = (n, conFoto) => ({
      id: `file-prova-${n}`, meta: { title: 'Documento senza titolo', created: new Date().toISOString(), modified: new Date().toISOString(), version: 1 },
      content: { type: 'doc', content: [
        { type: 'paragraph', content: [{ type: 'text', text: `documento numero ${n}.` }] },
        ...(conFoto ? [{ type: 'paragraph', content: [{ type: 'image', attrs: { src: foto } }] }] : []),
      ] },
      comments: [], modules: [],
    });
    const dopo = Date.now() - 86400000;
    localStorage.setItem('filo.editor.trash', JSON.stringify([1, 2].map((n) => ({ id: `trash-vecchio-${n}`, file: file(n, n === 1), index: 0, wasActive: false, createdBlankId: null, deletedAt: dopo - n }))));
    const files = Array.from({ length: 14 }, (_, i) => file(i + 3, [3, 8, 15].includes(i + 3)));
    localStorage.setItem('filo.editor.collection', JSON.stringify({ version: 1, activeId: 'file-prova-16', files }));
    return foto.length;
  });
  expect(pesoFoto).toBeGreaterThan(300_000);
  await page.reload();
  await page.waitForSelector('#doc');
  await page.click('#docSwitch');
  await expect(page.locator('.ed-doc-item')).toHaveCount(14);
  for (let n = 3; n <= 15; n++) {
    await page.locator(`.ed-doc-item[data-id="file-prova-${n}"] .ed-doc-del`).click();
    await expect(page.locator(`.ed-doc-item[data-id="file-prova-${n}"]`)).toHaveCount(0);
  }
  await expect.poll(() => page.evaluate(() => localStorage.getItem('filo.editor.trash'))).toBe(null);

  await page.reload();
  await page.waitForSelector('#doc');
  await page.click('#docSwitch');
  await expect(page.locator('#docTrash')).toContainText('Cestino (15)');
  await page.click('#docTrash');
  await expect(page.locator('.ed-tr-item')).toHaveCount(15);
  for (let n = 1; n <= 15; n++) await expect(page.locator('.ed-tr-item', { hasText: `documento numero ${n}.` })).toHaveCount(1);
  await expect(page.locator('.ed-tr-foto')).toHaveCount(4);
  mkdirSync(shotsDir, { recursive: true });
  await page.screenshot({ path: join(shotsDir, 'editor-trash-foto.png') });

  // Un clic mostra il documento con la sua foto; da lì torna fra i documenti, foto compresa.
  await page.locator('.ed-tr-item', { hasText: 'documento numero 3.' }).locator('.ed-vh-prev').click();
  const foto = page.locator('.ed-tr-doc img');
  await expect(foto).toHaveCount(1);
  expect(await foto.evaluate((i) => i.decode().then(() => i.naturalWidth))).toBe(800);
  await page.screenshot({ path: join(shotsDir, 'editor-trash-anteprima.png') });
  await page.click('#trRestore');
  await expect.poll(async () => (await docTexts(page)).find((t) => t.includes('documento numero 3.') && t.includes('data:image/jpeg'))?.length || 0).toBeGreaterThan(300_000);
  await page.click('#docSwitch');
  await expect(page.locator('#docTrash')).toContainText('Cestino (14)');
});

test('se l\'archivio non si lascia scrivere il documento resta dov\'era, e lo si dice', async ({ app, openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await daCapo(page);
  await page.click('#doc');
  await setDocText(page, 'lettera coi danni');
  await newDocWithText(page, 'documento che resta');
  await app.evaluate(() => {
    const D = globalThis.__filoStorage;
    globalThis.__vero = D.statoDisco;
    D.statoDisco = () => ({ ...globalThis.__vero(), ultimoErrore: { code: 'ENOSPC' } });
  });
  try {
    await page.click('#docSwitch');
    await page.locator('.ed-doc-item', { hasText: 'lettera' }).or(page.locator('.ed-doc-item').nth(0)).first().locator('.ed-doc-del').click();
    await expect(page.locator('.ed-toast', { hasText: 'Non ho eliminato' })).toBeVisible();
    expect((await docTexts(page)).join('|')).toContain('lettera coi danni');
    await expect(page.locator('#docTrash')).toHaveCount(0);
  } finally {
    await app.evaluate(() => { globalThis.__filoStorage.statoDisco = globalThis.__vero; });
  }
});

// #4313: il secondo clic toglieva dal cestino un documento che nell'elenco non era entrato.
test('a spazio pieno «Ripristina» lo dice e il documento resta nel cestino, anche premendo due volte; fatto posto, torna', async ({ openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await daCapo(page);
  await page.click('#doc');
  const lungo = `Lettera coi danni del tetto ${'parola '.repeat(3000)}fine`;
  await setDocText(page, lungo);
  await newDocWithText(page, 'documento che resta');
  await page.click('#docSwitch');
  await page.locator('.ed-doc-item').nth(0).locator('.ed-doc-del').click();
  await expect(page.locator('.ed-doc-item')).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('filo.editor.trash'))).toBe(null);
  await page.evaluate(() => {
    for (let passo = 400_000, n = 0; passo > 1000;) {
      try { localStorage.setItem(`prova.pieno.${n}`, 'x'.repeat(passo)); n += 1; } catch (_) { passo = Math.floor(passo / 2); }
    }
  });

  await page.click('#docTrash');
  for (let volta = 0; volta < 2; volta++) {
    await page.locator('.ed-tr-restore').click();
    await expect(page.locator('.ed-toast', { hasText: 'Non c\'è spazio per ripristinare' }).first()).toBeVisible();
    await expect(page.locator('.ed-tr-item')).toHaveCount(1);
  }
  await page.reload();
  await page.waitForSelector('#doc');
  await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('prova.pieno.')).forEach((k) => localStorage.removeItem(k)));
  await page.click('#docSwitch');
  await expect(page.locator('#docTrash')).toContainText('Cestino (1)');
  await page.click('#docTrash');
  await page.locator('.ed-tr-restore').click();
  await expect.poll(async () => (await docTexts(page)).join('|')).toContain('Lettera coi danni del tetto');
  await page.click('#docSwitch');
  await expect(page.locator('.ed-doc-item')).toHaveCount(2);
  await expect(page.locator('#docTrash')).toHaveCount(0);
});

test('dal cestino si può anche buttare via per sempre, ma solo confermando', async ({ openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await daCapo(page);

  await page.click('#doc');
  await setDocText(page, 'contenuto usa e getta');
  await newDocWithText(page, 'documento che resta');

  await page.click('#docSwitch');
  await page.locator('.ed-doc-item').nth(0).locator('.ed-doc-del').click();
  await page.click('#docTrash');
  await expect(page.locator('.ed-tr-item')).toHaveCount(1);

  // Primo click: chiede conferma (niente eliminazione silenziosa).
  const purge = page.locator('.ed-tr-purge');
  await purge.click();
  await expect(purge).toHaveText('Confermi?');
  await expect(page.locator('.ed-tr-item')).toHaveCount(1);

  // Secondo click: via davvero.
  await purge.click();
  await expect(page.locator('.ed-tr-item')).toHaveCount(0);
  await expect(page.locator('.ed-vh-empty')).toContainText('Nessun documento eliminato');
});

// #256.6: «Confermi?» è più corto di «Elimina definitivamente»; senza la scatola ferma il tasto si stringeva verso destra
// e «Ripristina» scivolava sotto il punto del primo clic, così il secondo ripristinava invece di eliminare.
async function cestinoConUnDocumento(page, testo) {
  await page.waitForSelector('#doc');
  await daCapo(page);
  await page.click('#doc');
  await setDocText(page, testo);
  await newDocWithText(page, 'documento che resta');
  await page.click('#docSwitch');
  await page.locator('.ed-doc-item').nth(0).locator('.ed-doc-del').click();
  await page.click('#docTrash');
  await expect(page.locator('.ed-tr-item')).toHaveCount(1);
}

test('«Elimina definitivamente» cliccato nel terzo sinistro: la scatola resta ferma e il secondo clic elimina', async ({ openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await cestinoConUnDocumento(page, 'appunti da buttare');
  const purge = page.locator('.ed-tr-purge');
  const prima = await purge.boundingBox();
  const x = prima.x + prima.width / 6;
  const y = prima.y + prima.height / 2;
  await page.mouse.click(x, y);
  await expect(purge).toHaveText('Confermi?');
  const dopo = await purge.boundingBox();
  expect(dopo.x).toBeCloseTo(prima.x, 0);
  expect(dopo.y).toBeCloseTo(prima.y, 0);
  expect(dopo.width).toBeCloseTo(prima.width, 0);
  expect(dopo.height).toBeCloseTo(prima.height, 0);
  mkdirSync(shotsDir, { recursive: true });
  await page.screenshot({ path: join(shotsDir, 'editor-trash-conferma.png') });
  await page.mouse.click(x, y);
  // Eliminato: né nel cestino né fra i documenti aperti.
  await expect(page.locator('.ed-vh-empty')).toContainText('Nessun documento eliminato');
  await page.click('#ovClose');
  expect((await docTexts(page)).join('|')).not.toContain('appunti da buttare');
  await page.click('#docSwitch');
  await expect(page.locator('.ed-doc-item')).toHaveCount(1);
});

test('«Svuota cestino» armato tiene la sua scatola e il secondo clic svuota', async ({ openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await cestinoConUnDocumento(page, 'altro da buttare');
  const svuota = page.locator('#trEmpty');
  const prima = await svuota.boundingBox();
  const x = prima.x + prima.width / 6;
  const y = prima.y + prima.height / 2;
  await page.mouse.click(x, y);
  await expect(svuota).toHaveText('Confermi?');
  await expect(svuota).toHaveAttribute('title', 'Elimini 1 documento per sempre');
  const dopo = await svuota.boundingBox();
  expect(dopo.x).toBeCloseTo(prima.x, 0);
  expect(dopo.width).toBeCloseTo(prima.width, 0);
  expect(dopo.height).toBeCloseTo(prima.height, 0);
  await page.mouse.click(x, y);
  await expect(page.locator('.ed-vh-empty')).toContainText('Nessun documento eliminato');
});

// ── La conferma sul posto regge il doppio clic (#415) ─────────────────────
// "Confermi?" compare SOTTO il cursore, quindi il secondo colpo di una coppia
// ci cadeva sopra e mandava via il documento per sempre in un gesto solo: la
// conferma esisteva ma non proteggeva nulla. Il test asserisce il SUCCESSO
// della protezione — il documento è ancora nel cestino, col suo testo, e la
// conferma resta lì pronta per un clic voluto. Senza la guardia il cestino si
// svuota → rosso.
test('doppio clic su "Elimina definitivamente": il documento NON viene buttato via', async ({ openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await daCapo(page);

  await page.click('#doc');
  await setDocText(page, 'roba preziosa');
  await newDocWithText(page, 'documento che resta');

  await page.click('#docSwitch');
  await page.locator('.ed-doc-item').nth(0).locator('.ed-doc-del').click();
  await page.click('#docTrash');
  await expect(page.locator('.ed-tr-item')).toHaveCount(1);

  await page.locator('.ed-tr-purge').dblclick();

  // Il documento è ancora lì, col suo testo, e la conferma è pronta.
  await expect(page.locator('.ed-tr-item')).toHaveCount(1);
  await expect(page.locator('.ed-tr-item')).toContainText('roba preziosa');
  await expect(page.locator('.ed-tr-purge')).toHaveText('Confermi?');

  // E un clic voluto lo elimina davvero: la guardia non ha bloccato la strada.
  await page.locator('.ed-tr-purge').click();
  await expect(page.locator('.ed-tr-item')).toHaveCount(0);
});

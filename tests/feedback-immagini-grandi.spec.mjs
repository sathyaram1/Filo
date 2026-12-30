// #1664 — una foto oltre i 4 MB, o in un formato che il browser apre ma non era fra i tipi ammessi, si allega
// rimpicciolita invece di essere rifiutata: nel riquadro «Invia feedback» e nelle caselle di Gestione. Un formato
// che non si apre (HEIC) si rifiuta dicendo cosa fare.

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { gifAnimataGrande } from './helpers/gifGrande.mjs';
import { spiaAvvisiDellaBarra } from './helpers/avvisiDellaBarra.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { nelMondoDiFilo, paginaDelloStrato } from './helpers/riquadri.mjs';

const TETTO = 4 * 1024 * 1024;

async function newtabPage(app) {
  const deadline = Date.now() + 10_000;
  let win = null;
  while (Date.now() < deadline) {
    win = app.windows().find((w) => w.url().startsWith('filo://newtab'));
    if (win) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  expect(win, 'newtab non trovata').toBeTruthy();
  await win.waitForLoadState('domcontentloaded');
  await win.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1', null, { timeout: 8_000 });
  return win;
}

// Una «foto» di rumore: il JPEG non la comprime, e a qualità piena passa i 4 MB come lo scatto di un telefono.
async function preparaFoto(page) {
  await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 3000; c.height = 2000;
    const g = c.getContext('2d');
    const im = g.createImageData(c.width, c.height);
    for (let i = 0; i < im.data.length; i++) im.data[i] = (Math.random() * 256) | 0;
    g.putImageData(im, 0, 0);
    const jpeg = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 1));
    const webp = await new Promise((ok) => {
      const p = document.createElement('canvas');
      p.width = 64; p.height = 48;
      p.getContext('2d').fillRect(0, 0, 32, 24);
      p.toBlob(ok, 'image/webp', 0.9);
    });
    window.__foto = jpeg;
    window.__piccola = webp;
  });
  return page.evaluate(() => window.__foto.size);
}

async function rilascia(page, quale, nome, tipo) {
  await page.evaluate(({ quale, nome, tipo }) => {
    const modal = document.querySelector('.sn-fb-modal');
    const dt = new DataTransfer();
    const corpo = quale === 'rotta' ? new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 104, 101, 105, 99, 1, 2, 3]) : window[quale];
    dt.items.add(new File([corpo], nome, { type: tipo }));
    modal.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, { quale, nome, tipo });
}

// Quello che parte è quello che la miniatura mostra: se ne leggono peso e tipo.
const miniaturaN = (page, i) => page.evaluate(async (i) => {
  const src = document.querySelectorAll('.sn-fb-thumb img')[i].getAttribute('src');
  const b = await (await fetch(src)).blob();
  return { size: b.size, type: b.type };
}, i);

test('riquadro: una foto oltre i 4 MB entra rimpicciolita, un AVIF entra ridisegnato, un HEIC si rifiuta col perché', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await page.evaluate(() => window.SN_FEEDBACK_UI.open());
  await expect(page.locator('.sn-fb-modal')).toBeVisible();

  const peso = await preparaFoto(page);
  expect(peso, 'la foto di prova deve passare il tetto').toBeGreaterThan(TETTO);

  await rilascia(page, '__foto', 'IMG_2041.JPG', 'image/jpeg');
  const miniature = page.locator('.sn-fb-thumb img');
  await expect(miniature).toHaveCount(1, { timeout: 20_000 });
  await expect(page.locator('.sn-fb-status')).not.toContainText(/Non allegat/);
  const prima = await miniaturaN(page, 0);
  expect(prima.size).toBeGreaterThan(0);
  expect(prima.size).toBeLessThanOrEqual(TETTO);
  expect(prima.type).toMatch(/^image\/(jpeg|png)$/);

  // Il contenuto decide, non l'etichetta: un formato fuori elenco che il browser apre si ridisegna e parte.
  await rilascia(page, '__piccola', 'scansione.avif', 'image/avif');
  await expect(miniature).toHaveCount(2, { timeout: 10_000 });
  expect((await miniaturaN(page, 1)).type).toBe('image/png');
  // E «Allega» lo propone nel selettore, come il trascinamento lo accetta.
  await expect(page.locator('.sn-fb-file')).toHaveAttribute('accept', /image\/avif.*\.avif/);

  await rilascia(page, 'rotta', 'IMG_2042.HEIC', 'image/heic');
  await expect(page.locator('.sn-fb-status')).toContainText('IMG_2042.HEIC', { timeout: 10_000 });
  await expect(page.locator('.sn-fb-status')).toContainText(/non sa aprire.*JPEG o PNG/);
  await expect(miniature).toHaveCount(2);

  // L'SVG resta fuori anche adesso: è un documento attivo.
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], 'logo.svg', { type: 'image/svg+xml' }));
    document.querySelector('.sn-fb-modal').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  });
  await expect(page.locator('.sn-fb-status')).toContainText(/non supportato/i);
  await expect(miniature).toHaveCount(2);

  await page.screenshot({ path: 'tests/.shots/feedback-immagini-grandi-riquadro.png' });
});

test('riquadro: una foto grande incollata entra anche lei', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await page.evaluate(() => window.SN_FEEDBACK_UI.open());
  await expect(page.locator('.sn-fb-modal')).toBeVisible();
  await preparaFoto(page);
  // L'incolla da tastiera vuole isTrusted: si passa dalla strada del tasto destro «Incolla immagine», segnata come nostra.
  await page.evaluate(() => {
    const ev = new CustomEvent('filo:paste-image', { bubbles: true, cancelable: true, detail: { blob: window.__foto } });
    document.querySelector('.sn-fb-modal').dispatchEvent(window.SN_FILO_UI.nostro(ev));
  });
  const miniature = page.locator('.sn-fb-thumb img');
  await expect(miniature).toHaveCount(1, { timeout: 20_000 });
  const m = await miniaturaN(page, 0);
  expect(m.size).toBeGreaterThan(0);
  expect(m.size).toBeLessThanOrEqual(TETTO);
});

// #1664.2 — «Invia» premuto subito dopo aver lasciato le foto: prima partiva il solo testo, senza dirlo.
test('riquadro: «Invia» premuto mentre le foto si preparano le aspetta, e partono tutte', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await app.evaluate(() => {
    globalThis.__depositati = [];
    globalThis.SN_FEEDBACK.submit = async (p) => { globalThis.__depositati.push(JSON.parse(JSON.stringify(p))); return { id: 'fb-1' }; };
  });
  const page = await newtabPage(app);
  await page.evaluate(() => window.SN_FEEDBACK_UI.open());
  await page.locator('.sn-fb-text').fill('Il foglio si è stampato male.');
  await preparaFoto(page);
  // Una foto tolta mentre si prepara non parte; le altre sì.
  const subito = await page.evaluate(() => {
    const dt = new DataTransfer();
    for (const n of ['a.jpg', 'b.jpg', 'c.jpg']) dt.items.add(new File([window.__foto], n, { type: 'image/jpeg' }));
    document.querySelector('.sn-fb-modal').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    const posti = Array.from(document.querySelectorAll('.sn-fb-thumb--attesa'));
    const nomi = posti.map((p) => p.title);
    posti[1].click();
    return nomi;
  });
  expect(subito).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
  await page.locator('.sn-fb-send').click();
  await expect(page.locator('.sn-fb-status')).toContainText(/Preparo le foto: \d di 2/);
  await page.screenshot({ path: 'tests/.shots/feedback-preparo-le-foto.png' });

  await expect(page.locator('.sn-toast', { hasText: 'con 2 immagini' })).toHaveCount(1, { timeout: 30_000 });
  const [p] = await app.evaluate(() => globalThis.__depositati);
  expect(p.text).toContain('Il foglio si è stampato male.');
  expect(p.images.map((i) => i.name)).toEqual(['a.jpg', 'c.jpg']);
  for (const im of p.images) expect(im.dataUrl).toMatch(/^data:image\/(jpeg|png);base64,/);
});

// #1664.2 — la pagina che cambia porta via lo strato e le foto a metà: prima non partiva niente, e nessuno lo diceva.
test('riquadro su un sito: cambiando pagina mentre le foto si preparano parte ciò che è pronto, e la finestra dice cosa manca', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await app.evaluate(() => {
    globalThis.__depositati = [];
    globalThis.SN_FEEDBACK.submit = async (p) => { globalThis.__depositati.push(String(p.text)); return { id: 'fb-1' }; };
  });
  const avvisi = await spiaAvvisiDellaBarra(app);
  const page = await testServer.openReady(openTab, '<!doctype html><title>Sito</title><p>Un sito.</p>');
  await nelMondoDiFilo(app, page, () => { globalThis.SN_FEEDBACK_UI.open(); });
  const strato = await paginaDelloStrato(app, page);
  await strato.locator('.sn-fb-text').fill('Il sito si vede male.');
  const foto = Buffer.from(await strato.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 3000; c.height = 2000;
    const g = c.getContext('2d');
    const im = g.createImageData(c.width, c.height);
    for (let i = 0; i < im.data.length; i++) im.data[i] = (Math.random() * 256) | 0;
    g.putImageData(im, 0, 0);
    return c.toDataURL('image/jpeg', 1).split(',')[1];
  }), 'base64');
  const dir = cartellaTemporanea('filo-foto-');
  const file = ['a.jpg', 'b.jpg', 'c.jpg'].map((n) => join(dir, n));
  for (const f of file) writeFileSync(f, foto);
  await strato.locator('.sn-fb-file').setInputFiles(file);
  await strato.locator('.sn-fb-send').click();
  await expect(strato.locator('.sn-fb-status')).toContainText('Preparo le foto');
  await page.evaluate(() => { location.href = `${location.pathname}?due`; }).catch(() => {});

  await expect.poll(() => app.evaluate(() => globalThis.__depositati), { timeout: 20_000 }).toEqual(['Il sito si vede male.']);
  expect((await avvisi.testi()).join(' ')).toMatch(/il tuo feedback parte senza (un allegato|\d allegati|gli allegati)/);
  // Partita: riaprendo il riquadro il testo non è più lì, pronto per una seconda copia.
  await page.waitForFunction(() => location.search === '?due' && document.documentElement.dataset.filoReady === '1', null, { timeout: 10_000 });
  await nelMondoDiFilo(app, page, () => { globalThis.SN_FEEDBACK_UI.open(); });
  const nuovo = await paginaDelloStrato(app, page);
  await nuovo.waitForTimeout(500);
  await expect(nuovo.locator('.sn-fb-text')).toHaveValue('');
});

test('riquadro: una GIF animata oltre i 4 MB entra ferma, e non parte finché chi manda non l\'ha letto', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await app.evaluate(() => {
    globalThis.__depositati = [];
    globalThis.SN_FEEDBACK.submit = async (p) => { globalThis.__depositati.push(p.images.map((i) => i.name)); return { id: 'fb-1' }; };
  });
  const page = await newtabPage(app);
  await page.evaluate(() => window.SN_FEEDBACK_UI.open());
  await page.locator('.sn-fb-text').fill('Il menu trema.');
  await preparaFoto(page);
  const gif = gifAnimataGrande();
  expect(gif.length).toBeGreaterThan(TETTO);
  await page.evaluate((b64) => {
    const bin = atob(b64);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    window.__gif = new Blob([u], { type: 'image/gif' });
  }, gif.toString('base64'));
  // «Invia» arriva prima che l'avviso della GIF si possa leggere.
  await rilascia(page, '__gif', 'difetto.gif', 'image/gif');
  await page.locator('.sn-fb-send').click();
  const stato = page.locator('.sn-fb-status');
  await expect(stato).toContainText(/Non è ancora partito[^]*«difetto\.gif» parte ferma/, { timeout: 20_000 });
  await page.screenshot({ path: 'tests/.shots/feedback-gif-ferma.png' });
  // Un altro allegato non toglie l'avviso: la GIF è ancora lì.
  await rilascia(page, '__piccola', 'schermata.webp', 'image/webp');
  await expect(page.locator('.sn-fb-thumb img')).toHaveCount(2, { timeout: 20_000 });
  await expect(stato).toContainText('«difetto.gif» parte ferma');
  expect(await app.evaluate(() => globalThis.__depositati)).toEqual([]);

  // Il tempo di leggere: un clic attaccato all'avviso non vale come sì.
  await page.waitForTimeout(1200);
  await page.locator('.sn-fb-send').click();
  await expect(page.locator('.sn-toast', { hasText: 'con 2 immagini' })).toHaveCount(1, { timeout: 30_000 });
  expect(await app.evaluate(() => globalThis.__depositati)).toEqual([['difetto.gif', 'schermata.webp']]);
});

test('Gestione: una foto oltre i 4 MB allegata a una risposta sale rimpicciolita', async ({ openTab }) => {
  test.setTimeout(90_000);
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => !!window.SN_MG_ALLEGATI && !!window.SN_IMMAGINI_CHAT, null, { timeout: 10_000 });
  await preparaFoto(page);
  const esito = await page.evaluate(async () => {
    const salite = [];
    window.SN_FEEDBACK.uploadAttachment = async (blob, name) => {
      salite.push({ size: blob.size, type: blob.type, name });
      return { kind: 'img', url: `https://firebasestorage.example/${encodeURIComponent(name)}`, name, type: blob.type };
    };
    const messaggi = [];
    const A = window.SN_MG_ALLEGATI.crea({ alMessaggio: (_k, t) => { if (t) messaggi.push(t); } });
    await A.aggiungi('d1', [new File([window.__foto], 'IMG_2041.JPG', { type: 'image/jpeg' })]);
    return { salite, messaggi, allegati: A.di('d1').length };
  });
  expect(esito.messaggi).toEqual([]);
  expect(esito.allegati).toBe(1);
  expect(esito.salite).toHaveLength(1);
  expect(esito.salite[0].size).toBeLessThanOrEqual(TETTO);
  expect(esito.salite[0].type).toMatch(/^image\/(jpeg|png)$/);
  expect(esito.salite[0].name).toBe('IMG_2041.JPG');
});

test('Gestione: un AVIF allegato a una risposta sale ridisegnato, un HEIC resta fuori col perché', async ({ openTab }) => {
  test.setTimeout(60_000);
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => !!window.SN_MG_ALLEGATI && !!window.SN_IMMAGINI_CHAT, null, { timeout: 10_000 });
  await preparaFoto(page);
  const esito = await page.evaluate(async () => {
    const salite = [];
    window.SN_FEEDBACK.uploadAttachment = async (blob, name) => {
      salite.push({ type: blob.type, name });
      return { kind: 'img', url: `https://firebasestorage.example/${encodeURIComponent(name)}`, name, type: blob.type };
    };
    const messaggi = [];
    const A = window.SN_MG_ALLEGATI.crea({ alMessaggio: (_k, t) => { if (t) messaggi.push(t); } });
    await A.aggiungi('d1', [new File([window.__piccola], 'scansione.avif', { type: 'image/avif' })]);
    const rotta = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 104, 101, 105, 99, 1, 2, 3]);
    await A.aggiungi('d1', [new File([rotta], 'IMG_2042.HEIC', { type: 'image/heic' })]);
    return { salite, messaggi, allegati: A.di('d1').length };
  });
  expect(esito.salite).toEqual([{ type: 'image/png', name: 'scansione.avif' }]);
  expect(esito.allegati).toBe(1);
  expect(esito.messaggi.join(' ')).toMatch(/IMG_2042\.HEIC.*non sa aprire.*JPEG o PNG/);
});

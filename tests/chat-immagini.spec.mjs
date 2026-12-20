// Immagini nelle risposte della chat (#2272): «antilope immagine» porta le foto nella risposta, alternate al testo, con
// un carosello che scorre; «disegnami…» crea un'immagine segnata come fatta con l'AI; senza un modello che disegna lo
// si dice. Riaperta la conversazione le immagini restano. Logica pura: tests/unit/immaginiRisposta.test.mjs e
// tests/unit/immaginiDelleRisposte.test.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { NEWTAB, preparaImmagini, stubModello, chiedi, fotoInRisposta } from './helpers/chatImmagini.mjs';

test('«antilope immagine»: le foto stanno nella risposta, fra un pezzo di testo e l\'altro, e il carosello scorre', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await preparaImmagini(app, 7);
  await stubModello(app, {
    chiamata: { azione: 'immagini', query: 'antilope' },
    finale: 'Ecco alcune antilopi.\n\n[[immagini: $ID0, $ID1, $ID2, $ID3, $ID4, $ID5]]\n\nL\'impala è la più diffusa in Africa:\n\n[[immagine: $ID6]]\n\nVive in branchi.',
  });
  const page = await openTab(NEWTAB);
  await chiedi(page, 'antilope immagine');

  const bolla = page.locator('.dash-bubble-filo', { hasText: 'Ecco alcune antilopi.' });
  await expect(bolla).toBeVisible({ timeout: 30_000 });
  await expect(bolla).not.toContainText('[[immagin');
  const gallerie = bolla.locator('.filo-galleria');
  await expect(gallerie).toHaveCount(2);
  await expect(gallerie.nth(0).locator('img')).toHaveCount(6);
  await expect(gallerie.nth(1)).toHaveClass(/filo-galleria-una/);

  // Le immagini sono disegnate davvero, da copie locali: la pagina non contatta nessun sito.
  const imgs = bolla.locator('.filo-galleria-img');
  await expect.poll(() => imgs.evaluateAll((els) => els.filter((e) => e.complete && e.naturalWidth > 0).length), { timeout: 15_000 }).toBe(7);
  for (const src of await imgs.evaluateAll((els) => els.map((e) => e.getAttribute('src')))) expect(src).toMatch(/^filo:\/\/icone\//);

  // L'ordine: testo, carosello, testo, immagine, testo.
  const ordine = await bolla.evaluate((b) => {
    const pos = (n) => { const w = document.createTreeWalker(b, NodeFilter.SHOW_ALL); let i = 0; while (w.nextNode()) { i++; if (w.currentNode === n) return i; } return -1; };
    const testo = (s) => [...b.querySelectorAll('p')].find((p) => p.textContent.includes(s));
    const g = b.querySelectorAll('.filo-galleria');
    return [pos(testo('Ecco alcune')), pos(g[0]), pos(testo('impala')), pos(g[1]), pos(testo('branchi'))];
  });
  expect([...ordine].sort((a, b) => a - b)).toEqual(ordine);

  // Didascalia col sito da cui viene.
  await expect(gallerie.nth(0).locator('figcaption').first()).toHaveText('commons.wikimedia.org');

  // Il carosello scorre di lato con la rotella, e la freccia «dopo» compare passandoci sopra.
  const scorre = gallerie.nth(0).locator('.filo-galleria-scorre');
  expect(await scorre.evaluate((s) => s.scrollWidth > s.clientWidth)).toBe(true);
  await scorre.hover();
  await expect(gallerie.nth(0).locator('.filo-galleria-dopo')).toBeVisible();
  await page.mouse.wheel(0, 300);
  await expect.poll(() => scorre.evaluate((s) => s.scrollLeft), { timeout: 5_000 }).toBeGreaterThan(0);
  await gallerie.nth(0).locator('.filo-galleria-dopo').click();
  const dopoFreccia = await scorre.evaluate((s) => s.scrollLeft);
  await expect.poll(() => scorre.evaluate((s) => s.scrollLeft), { timeout: 5_000 }).toBeGreaterThan(dopoFreccia - 1);

  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: t } }), tema);
    await expect(page.locator('html')).toHaveAttribute('data-sn-theme', tema, { timeout: 10_000 });
    await scorre.evaluate((s) => { s.scrollLeft = 0; });
    await gallerie.nth(0).hover();
    await page.screenshot({ path: `tests/.shots/2272-immagini-${tema === 'dark' ? 'scuro' : 'chiaro'}.png` }).catch(() => {});
  }

  // Un clic ingrandisce.
  await imgs.first().click();
  await expect(page.locator('#lightbox.open img')).toHaveAttribute('src', /^filo:\/\/icone\//);
  await page.keyboard.press('Escape');
  await expect(page.locator('#lightbox.open')).toHaveCount(0);

  // Tasto destro: la pagina da cui viene, oltre alle voci dell'immagine.
  await imgs.first().click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.voce('Apri la pagina dell’immagine')).toBeVisible({ timeout: 10_000 });
  await expect(menu.locator('[data-tip="Copia immagine"], [title="Copia immagine"], :text-is("Copia immagine")').first()).toBeAttached();
  await expect(menu.locator('[data-tip="Salva immagine"], [title="Salva immagine"], :text-is("Salva immagine come…"), :text-is("Salva immagine")').first()).toBeAttached();
  await page.keyboard.press('Escape');

  // Riaperta (la scheda si ricarica e rilegge il filo), le immagini sono ancora al loro posto.
  await page.reload();
  const riaperta = page.locator('.dash-bubble-filo', { hasText: 'Ecco alcune antilopi.' });
  await expect(riaperta).toBeVisible({ timeout: 20_000 });
  await expect(riaperta.locator('.filo-galleria-img')).toHaveCount(7);
  await expect.poll(() => riaperta.locator('.filo-galleria-img').evaluateAll((els) => els.filter((e) => e.complete && e.naturalWidth > 0).length), { timeout: 15_000 }).toBe(7);
});

test('«disegnami un gatto astronauta»: l\'immagine creata compare segnata come fatta con l\'AI, anche senza marcatore', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await stubModello(app, { chiamata: { azione: 'disegna', descrizione: 'a cat astronaut floating in space, watercolor' }, finale: 'Ecco il tuo gatto astronauta.' });
  const page = await openTab(NEWTAB);
  await chiedi(page, 'disegnami un gatto astronauta');
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'Ecco il tuo gatto astronauta.' });
  await expect(bolla).toBeVisible({ timeout: 30_000 });
  const img = bolla.locator('.filo-galleria-img[data-generata="1"]');
  await expect(img).toHaveCount(1);
  await expect(bolla.locator('figcaption')).toHaveText('Creata con l’AI');
  await expect.poll(() => img.evaluate((e) => e.complete && e.naturalWidth > 0), { timeout: 10_000 }).toBe(true);
  const disegni = await app.evaluate(() => globalThis.__disegni);
  expect(disegni).toHaveLength(1);
  expect(disegni[0].testo).toContain('cat astronaut');
  await page.screenshot({ path: 'tests/.shots/2272-immagine-creata.png' }).catch(() => {});
});

test('senza un modello che disegna Filo non chiama nessuno e il modello sa dove si sceglie', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await stubModello(app, { chiamata: { azione: 'disegna', descrizione: 'un drago' }, finale: 'Non posso disegnarlo: manca il modello.', conPittore: false });
  const page = await openTab(NEWTAB);
  await chiedi(page, 'disegnami un drago');
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'Non posso disegnarlo' });
  await expect(bolla).toBeVisible({ timeout: 30_000 });
  await expect(bolla.locator('.filo-galleria')).toHaveCount(0);
  expect(await app.evaluate(() => globalThis.__disegni.length)).toBe(0);
  const visto = await app.evaluate(() => globalThis.__vistoDalModello);
  expect(visto).toContain('Immagine NON creata');
  expect(visto).toContain('alla voce «Immagini create in chat»');
});


test('una foto sola e larga (16:9) sta tutta dentro la risposta, senza parti fuori dal bordo', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const { page } = await fotoInRisposta(app, openTab, { quante: 1, w: 800, h: 450, finale: 'Ecco la savana.\n\n[[immagine: $ID0]]\n\nBella.' });
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'Ecco la savana.' });
  const m = await bolla.evaluate((b) => {
    const s = b.querySelector('.filo-galleria-scorre');
    const i = b.querySelector('.filo-galleria-img').getBoundingClientRect();
    return { foto: i.right, bolla: b.getBoundingClientRect().right, fuori: s.scrollWidth - s.clientWidth, larga: i.width, alta: i.height };
  });
  expect(m.fuori, JSON.stringify(m)).toBeLessThanOrEqual(1);
  expect(m.foto, JSON.stringify(m)).toBeLessThanOrEqual(m.bolla);
  expect(Math.abs(m.larga / m.alta - 16 / 9), 'non deformata').toBeLessThan(0.05);
});

test('una foto sola alta e stretta (1:4) ha la cornice della foto, senza bande ai lati (#2272.2)', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const { page } = await fotoInRisposta(app, openTab, { quante: 1, w: 300, h: 1200, finale: 'Ecco il faro.\n\n[[immagine: $ID0]]\n\nAlto.' });
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'Ecco il faro.' });
  const m = await bolla.evaluate((b) => {
    const i = b.querySelector('.filo-galleria-img').getBoundingClientRect();
    return { larga: i.width, alta: i.height, didascalia: b.querySelector('figcaption').getBoundingClientRect().width };
  });
  expect(m.didascalia, 'la didascalia è più larga della foto: è il caso che allargava la cornice').toBeGreaterThan(m.larga);
  expect(Math.abs(m.larga / m.alta - 0.25), JSON.stringify(m)).toBeLessThan(0.02);
  await bolla.screenshot({ path: 'tests/.shots/3358-foto-alta-stretta.png' }).catch(() => {});
});

test('tasto destro su una foto trovata: salva il file, copia e cerca l\'indirizzo del web, mai quello della copia', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const fs = await import('node:fs');
  const { page, imgs } = await fotoInRisposta(app, openTab);
  const menu = menuDi(page);
  const originale = await app.evaluate(() => globalThis.__scaricate[0]);
  expect(originale).toMatch(/^https:\/\/upload\.wikimedia\.org\//);

  await app.evaluate(({ clipboard }) => clipboard.clear());
  await imgs.first().click({ button: 'right' });
  // A icone (#2555): un'icona, o una variante nel menu dell'icona dello stesso verbo.
  // L'indirizzo si prende con Condividi (#3069.5): senza il riquadro del sistema va negli appunti.
  await menu.scegli('Condividi l\'indirizzo dell\'immagine');
  await expect.poll(() => app.evaluate(async ({ clipboard }) => clipboard.readText()), { timeout: 8000 }).toBe(originale);

  // Si registra la scheda che Filo apre, senza andare in rete: con la rete Google porta Lens altrove e l'indirizzo
  // della scheda non dice più cosa si è chiesto (#2615).
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    globalThis.__aperte = [];
    const vera = tm.openTab.bind(tm);
    tm.openTab = (url, opts) => {
      if (/^https:\/\/lens\.google\.com\//.test(String(url))) { globalThis.__aperte.push(String(url)); return 'scheda-lens'; }
      return vera(url, opts);
    };
  });
  await imgs.first().click({ button: 'right' });
  await menu.scegli('Cerca immagine');
  await expect.poll(() => app.evaluate(() => globalThis.__aperte), { timeout: 10_000, message: 'Google Lens non si è aperto' })
    .toEqual([`https://lens.google.com/uploadbyurl?url=${encodeURIComponent(originale)}`]);

  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR || '');
  expect(dir).not.toBe('');
  await imgs.first().click({ button: 'right' });
  await menu.scegli('Salva immagine come');
  const salvate = () => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.png$/i.test(f)) : []);
  await expect.poll(() => salvate().length, { timeout: 15_000 }).toBeGreaterThan(0);
  expect(fs.statSync(`${dir}/${salvate()[0]}`).size).toBeGreaterThan(100);
});

test('tasto destro su un\'immagine creata: niente indirizzo da copiare o cercare, perché non ne ha uno', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await stubModello(app, { chiamata: { azione: 'disegna', descrizione: 'un drago' }, finale: 'Ecco il drago.' });
  const page = await openTab(NEWTAB);
  await chiedi(page, 'disegnami un drago');
  const img = page.locator('.dash-bubble-filo .filo-galleria-img[data-generata="1"]');
  await expect(img).toHaveCount(1, { timeout: 30_000 });
  await img.click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.voce('Copia immagine')).toBeVisible({ timeout: 10_000 });
  await expect(menu.voce('Condividi l\'indirizzo dell\'immagine')).toHaveCount(0);
  await expect(menu.voce('Cerca immagine')).toHaveCount(0);
  await page.keyboard.press('Escape');
});

test('ingrandita una foto del carosello, le frecce della tastiera passano alle altre', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const { page, imgs } = await fotoInRisposta(app, openTab, { quante: 3, finale: 'Ecco.\n\n[[immagini: $ID0, $ID1, $ID2]]' });
  const srcs = await imgs.evaluateAll((els) => els.map((e) => e.getAttribute('src')));
  await imgs.first().click();
  const grande = page.locator('#lightbox.open img');
  await expect(grande).toHaveAttribute('src', srcs[0]);
  await page.keyboard.press('ArrowRight');
  await expect(grande).toHaveAttribute('src', srcs[1]);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(grande).toHaveAttribute('src', srcs[0]);
  await page.keyboard.press('ArrowLeft');
  await expect(grande).toHaveAttribute('src', srcs[2]);
  await page.keyboard.press('Escape');
  await expect(page.locator('#lightbox.open')).toHaveCount(0);
});

test('fermata a metà, la risposta tiene a schermo le foto della parte già scritta', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await preparaImmagini(app, 2);
  await stubModello(app, { chiamata: { azione: 'immagini', query: 'antilope' }, finale: 'x' });
  await app.evaluate(() => {
    const prima = globalThis.SN_PROVIDERS.streamCompleteWithFallback;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async (o) => {
      if (globalThis.__chiamate === 0) return prima(o);
      globalThis.__chiamate++;
      const visto = o.messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
      const ids = [...new Set(visto.match(/\b[ig]\d+\b(?=:|,|\))/g) || [])];
      const text = `Ecco le antilopi che ho trovato.\n\n[[immagini: ${ids[0]}, ${ids[1]}]]\n\n` + 'Un testo lungo che arriva piano. '.repeat(80);
      for (let i = 0; i < text.length; i += 4) {
        if (o.signal && o.signal.aborted) { const e = new Error('aborted'); e.name = 'AbortError'; throw e; }
        if (o.onDelta) o.onDelta(text.slice(i, i + 4));
        await new Promise((r) => setTimeout(r, 25));
      }
      return { model: o.attempts[0].model, provider: o.attempts[0].provider, usage: {}, reasoningDetails: [], text, toolCalls: [], finishReason: 'stop' };
    };
  });
  const page = await openTab(NEWTAB);
  await chiedi(page, 'antilope immagine');
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'Ecco le antilopi' });
  await expect(bolla).toContainText('Un testo lungo', { timeout: 30_000 });
  await page.locator('#stopBtn, [aria-label="Ferma"], [data-tip="Ferma"]').first().click();
  await expect(page.getByText('Fermato a metà della risposta')).toBeVisible({ timeout: 10_000 });
  await expect(bolla.locator('.filo-galleria-img')).toHaveCount(2, { timeout: 10_000 });
  await expect(bolla).not.toContainText('[[immagin');
  // Riaperta, la risposta fermata ha ancora le sue foto: le ha salvate il main, non le ridisegna la pagina (#2272.2).
  await expect.poll(() => app.evaluate(async () => {
    const chats = await globalThis.SN_FILO_CHATS.list({ nascoste: true });
    return chats.flatMap((c) => c.messages || []).filter((m) => m.role === 'filo' && /Ecco le antilopi/.test(m.text || '')).flatMap((m) => m.immagini || []).flatMap((g) => g.voci).length;
  }), { timeout: 10_000 }).toBe(2);
  await page.reload();
  const riaperta = page.locator('.dash-bubble-filo', { hasText: 'Ecco le antilopi' });
  await expect(riaperta).toBeVisible({ timeout: 20_000 });
  await expect(riaperta.locator('.filo-galleria-img')).toHaveCount(2);
  await expect.poll(() => riaperta.locator('.filo-galleria-img').evaluateAll((els) => els.filter((e) => e.complete && e.naturalWidth > 0).length), { timeout: 15_000 }).toBe(2);
});

test('«rimettimi la seconda foto da sola»: al messaggio dopo la foto già mostrata torna nella risposta (#2272.1)', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const { page } = await fotoInRisposta(app, openTab, { quante: 3, finale: 'Ecco tre antilopi.\n\n[[immagini: $ID0, $ID1, $ID2]]' });
  const prima = page.locator('.dash-bubble-filo', { hasText: 'Ecco tre antilopi.' });
  await expect(prima.locator('.filo-galleria-img')).toHaveCount(3);
  const seconda = await prima.locator('.filo-galleria-img').nth(1).getAttribute('src');
  // Il turno dopo il modello non cerca: cita la seconda foto col codice che ha ancora davanti nella conversazione.
  await app.evaluate(() => {
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      const visto = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
      const ids = [...new Set(visto.match(/\b[ig]\d+\b(?=:|,|\))/g) || [])];
      const text = `Eccola di nuovo.\n\n[[immagine: ${ids[1]}]]`;
      globalThis.__citata = ids[1];
      if (onDelta) onDelta(text);
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [], text, toolCalls: [], finishReason: 'stop' };
    };
  });
  await chiedi(page, 'rimettimi la seconda foto da sola');
  const dopo = page.locator('.dash-bubble-filo', { hasText: 'Eccola di nuovo.' });
  await expect(dopo).toBeVisible({ timeout: 30_000 });
  expect(await app.evaluate(() => globalThis.__citata)).toMatch(/^i\d+$/);
  await expect(dopo.locator('.filo-galleria-img')).toHaveCount(1);
  await expect(dopo.locator('.filo-galleria-img')).toHaveAttribute('src', seconda);
  await expect.poll(() => dopo.locator('.filo-galleria-img').evaluate((e) => e.complete && e.naturalWidth > 0), { timeout: 10_000 }).toBe(true);
  // Riaperta la scheda, la foto rimessa resta: si è salvata col messaggio.
  await page.reload();
  const riaperta = page.locator('.dash-bubble-filo', { hasText: 'Eccola di nuovo.' });
  await expect(riaperta.locator('.filo-galleria-img')).toHaveAttribute('src', seconda, { timeout: 20_000 });
});

// Trascinamento vero dalla pagina (via DevTools): il dragstart parte dalla foto, e Chromium consegna i dati che si lasciano.
async function trascina(page, da, a) {
  const s = await page.context().newCDPSession(page);
  await s.send('Input.setInterceptDrags', { enabled: true });
  const r = await da.boundingBox();
  const t = await a.boundingBox();
  const [px, py, x, y] = [r.x + r.width / 2, r.y + r.height / 2, t.x + t.width / 2, t.y + t.height / 2];
  const preso = new Promise((ok) => s.once('Input.dragIntercepted', (e) => ok(e.data)));
  await s.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: px, y: py, button: 'left', buttons: 1, clickCount: 1 });
  await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px + 30, y: py + 30, button: 'left', buttons: 1 });
  const data = await preso;
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x, y, data });
  await s.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  await s.send('Input.setInterceptDrags', { enabled: false }).catch(() => {});
  await s.detach().catch(() => {});
  return data;
}

test('una foto della risposta trascinata nel campo della chat diventa un allegato con l\'anteprima, non un indirizzo (#2272.1)', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const { page, imgs } = await fotoInRisposta(app, openTab);
  const data = await trascina(page, imgs.nth(1), page.locator('#input'));
  expect(data.items.map((i) => i.data).join('\n')).toContain('filo://icone/');
  await expect(page.locator('#imgPreviews .dash-img-preview img')).toHaveCount(1, { timeout: 10_000 });
  await expect(page.locator('#imgPreviews .dash-img-preview img')).toHaveAttribute('src', /^data:image\//);
  await expect(page.locator('#input')).toHaveValue('');
  // Lasciata sulla conversazione invece che nel campo, fa lo stesso.
  await trascina(page, imgs.nth(0), page.locator('.dash-bubbles'));
  await expect(page.locator('#imgPreviews .dash-img-preview img')).toHaveCount(2, { timeout: 10_000 });
  await expect(page.locator('#input')).toHaveValue('');
  await page.screenshot({ path: 'tests/.shots/3358-foto-trascinata-nel-campo.png' }).catch(() => {});
});

test('le copie delle foto restano finché una chat le nomina, e se ne vanno con la chat cancellata', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const fs = await import('node:fs');
  const path = await import('node:path');
  await fotoInRisposta(app, openTab);
  const file = await app.evaluate(async () => {
    const C = globalThis.__filoCopieIcone;
    const chats = await globalThis.SN_FILO_CHATS.list({ nascoste: true });
    const chat = chats.find((c) => (c.messages || []).some((m) => Array.isArray(m.immagini) && m.immagini.length));
    const srcs = globalThis.SN_IMMAGINI_RISPOSTA.copieDi(chat.messages);
    return { chat: chat.id, cartella: C.cartella(), nomi: srcs.map((s) => C.nomeDa(s)) };
  });
  expect(file.nomi.length).toBe(2);
  const percorsi = file.nomi.map((n) => path.join(file.cartella, n));
  for (const p of percorsi) expect(fs.existsSync(p), p).toBe(true);
  // La pulizia dell'avvio, passata la grazia delle copie appena scritte: quelle di una chat viva restano.
  await new Promise((r) => setTimeout(r, 1500));
  await app.evaluate(() => globalThis.__filoCopieIcone.pulisci());
  for (const p of percorsi) expect(fs.existsSync(p), `dopo la pulizia: ${p}`).toBe(true);
  // Cancellata la conversazione, le sue copie se ne vanno.
  await app.evaluate((_e, id) => globalThis.SN_FILO_CHATS.remove(id), file.chat);
  await expect.poll(() => percorsi.filter((p) => fs.existsSync(p)).length, { timeout: 10_000 }).toBe(0);
});

test('«cancella tutte le conversazioni» porta via anche le copie delle foto', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const fs = await import('node:fs');
  const path = await import('node:path');
  await fotoInRisposta(app, openTab);
  const percorsi = await app.evaluate(async () => {
    const C = globalThis.__filoCopieIcone;
    const chats = await globalThis.SN_FILO_CHATS.list({ nascoste: true });
    return chats.flatMap((c) => globalThis.SN_IMMAGINI_RISPOSTA.copieDi(c.messages)).map((s) => C.cartella() + '\u0000' + C.nomeDa(s));
  });
  const veri = percorsi.map((x) => path.join(...x.split('\u0000')));
  expect(veri.length).toBe(2);
  for (const p of veri) expect(fs.existsSync(p), p).toBe(true);
  await new Promise((r) => setTimeout(r, 1200));
  await app.evaluate(() => globalThis.SN_FILO_CHATS.clear());
  await expect.poll(() => veri.filter((p) => fs.existsSync(p)).length, { timeout: 10_000 }).toBe(0);
});

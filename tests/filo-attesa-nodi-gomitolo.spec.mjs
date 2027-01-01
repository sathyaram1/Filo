// #1873 (#1374, #1394) — i nodi del filo dell'attesa dicono il tipo dell'azione, il fiocco si tira come «annulla», e il
// gomitolo di fine risposta porta la conversazione intera in un'altra chat e nell'Editor. Modello finto, nessuna rete.
// Regole: patterns/il-filo-dell-attesa.md; unit: tests/unit/filoAttesaNodiGomitolo.test.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { newtabPage, configureModel, copione } from './helpers/copione.mjs';
import { guardianoPassa } from './helpers/chatFinta.mjs';

const EDITOR = 'filo://editor/editor.html';
const PASSI = [
  { strumenti: [{ id: 'l1', name: 'LEGGI_IMPOSTAZIONI', arguments: '{}' }] },
  { strumenti: [{ id: 'n1', name: 'NAVIGA', arguments: JSON.stringify({ url: 'https://orari.example/treni', background: true }) }] },
  { strumenti: [{ id: 'p1', name: 'IMPOSTA_PREFERENZA', arguments: '{"chiave":"tema","valore":"scuro"}' }] },
  { testo: 'Fatto: tema scuro e la pagina degli orari aperta dietro.' },
];
const tema = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).theme);

async function lavoroFatto(app, page) {
  await configureModel(app);
  await copione(app, PASSI);
  await guardianoPassa(app);
  await page.locator('#input').fill('metti il tema scuro e aprimi gli orari dei treni');
  await page.locator('#sendBtn').click();
  const blocco = page.locator('.dash-activity').last();
  await expect(blocco).toHaveAttribute('data-phase', 'done', { timeout: 30_000 });
  return blocco;
}

test('tre azioni di tipo diverso fanno tre segni diversi, e tirare il fiocco annulla come «annulla» (e lo rifà)', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  const blocco = await lavoroFatto(app, page);
  const prese = blocco.locator('.dash-activity-nodo-presa');
  await expect.poll(async () => (await prese.evaluateAll((l) => l.map((p) => p.dataset.tipo || ''))).sort(), { timeout: 10_000 })
    .toEqual(['fili', 'fiocco', 'ricciolo']);
  // Ogni segno è disegnato, e tre forme diverse: non lo stesso puntino.
  const forme = await blocco.locator('.dash-activity-segno').evaluateAll((l) => l.map((g) => g.innerHTML).filter(Boolean));
  expect(new Set(forme).size).toBe(3);
  expect(await tema(app)).toBe('dark');

  // Srotolato, il fiocco si prende; l'hover dice il tipo in due parole.
  await blocco.locator('.dash-activity-head').click();
  await expect(blocco).toHaveAttribute('data-filo', 'srotolato');
  const fiocco = blocco.locator('.dash-activity-nodo-presa[data-tipo="fiocco"]');
  await fiocco.hover();
  await expect(page.locator('.dash-filo-hint')).toContainText('Si può annullare');
  await page.screenshot({ path: 'tests/.shots/filo-attesa-nodi-tipi.png' });

  // Tirarlo (in giù, oltre metà riga) annulla: lo stesso stato del tasto «annulla» della pastiglia dei cambi.
  const b = await fiocco.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + 6, { steps: 3 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + 14, { steps: 3 });
  await page.mouse.up();
  await expect.poll(() => tema(app), { timeout: 10_000 }).not.toBe('dark');
  const riga = blocco.locator('.dash-activity-row[data-cambi]');
  await expect(riga).toHaveClass(/dash-cambi-annullato/, { timeout: 8_000 });
  await expect(page.locator('.dash-bubble-user .dash-cambi-segno').last()).toHaveClass(/dash-cambi-tutti-annullati/);
  // Il fiocco cambia aspetto: sciolto, una piega grigia.
  await expect(fiocco).toHaveAttribute('data-sciolto', '1');
  await expect.poll(() => fiocco.evaluate((p) => p.previousElementSibling.innerHTML), { timeout: 5_000 }).toContain('dash-segno-sciolto');
  await page.mouse.move(5, 5);
  await fiocco.hover();
  await expect(page.locator('.dash-filo-hint')).toContainText('Annullata');
  await page.screenshot({ path: 'tests/.shots/filo-attesa-fiocco-sciolto.png' });

  // Un clic sul fiocco sciolto lo rifà, come «rifai».
  await fiocco.click();
  await expect.poll(() => tema(app), { timeout: 10_000 }).toBe('dark');
  await expect(riga).not.toHaveClass(/dash-cambi-annullato/, { timeout: 8_000 });
  await expect(fiocco).not.toHaveAttribute('data-sciolto', '1');
  // I tre segni ingranditi, per guardarli: a misura vera sono grandi come una lettera.
  await page.mouse.move(5, 5);
  await blocco.evaluate((el) => { el.style.zoom = '3'; });
  await page.waitForTimeout(700);
  await blocco.screenshot({ path: 'tests/.shots/filo-attesa-segni-ingranditi.png' });
  await blocco.evaluate((el) => { el.style.zoom = ''; });
  await page.waitForTimeout(700);
  // Un clic semplice annulla di nuovo, e il tasto destro sul fiocco offre la voce della pastiglia.
  await fiocco.click();
  await expect.poll(() => tema(app), { timeout: 10_000 }).not.toBe('dark');
  const voci = await page.evaluate(() => {
    const p = document.querySelector('.dash-activity-nodo-presa[data-tipo="fiocco"]');
    return (window.SN_VOCI_PAGINA || []).flatMap((f) => f(p) || []).map((v) => v.label);
  });
  expect(voci.some((l) => /^Rifai/.test(l))).toBe(true);
});

test('il gomitolo trascinato porta la conversazione intera in un\'altra chat, e nell\'Editor il resoconto', async ({ app, shell, openTab }) => {
  test.setTimeout(150_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  await lavoroFatto(app, page);

  // Il gomitolo preso: il riferimento al main (un gettone si legge una volta: ogni presa ne fa uno), il resoconto come
  // testo semplice.
  const prendi = () => page.evaluate(async () => {
    const dt = new DataTransfer();
    const h = document.querySelector('.dash-activity[data-phase="done"] > .dash-activity-head');
    h.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    h.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    await new Promise((r) => setTimeout(r, 300));
    const out = { tipi: [...dt.types], gettone: dt.getData('application/x-filo-riferimento'), testo: dt.getData('text/plain'), draggable: h.draggable };
    h.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
    return out;
  });
  const preso = await prendi();
  expect(preso.draggable).toBe(true);
  expect(preso.tipi).toContain('application/x-filo-riferimento');
  expect(preso.testo).toMatch(/^Cosa ha fatto Filo in «metti il tema scuro e aprimi gli orari dei treni»:/);
  expect(preso.testo).toMatch(/\n- .*[Ii]mpostazioni/);
  expect(preso.testo).toMatch(/\n- .*[Tt]ema/);
  // Quello che nel diario sta su un bottone (la pagina aperta) entra nel testo: chi riparte sa quale.
  expect(preso.testo).toContain('https://orari.example/treni');

  // Lasciato nella chat di un'altra scheda: l'anteprima col titolo e i conti, poi il modello riceve tutto.
  const altra = await openTab('filo://newtab/');
  await expect(altra.locator('#input')).toBeVisible();
  // Una conversazione nuova: quella di prima il modello la riceve solo dal gomitolo.
  await altra.locator('#input').fill('/clear');
  await altra.locator('#input').press('Enter');
  await expect(altra.locator('#input')).toHaveValue('');
  await copione(app, [{ testo: 'Riparto da lì.' }]);
  await altra.evaluate(({ gettone, testo }) => {
    const dt = new DataTransfer();
    dt.setData('application/x-filo-riferimento', gettone);
    dt.setData('text/plain', testo);
    document.getElementById('inputForm').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, preso);
  const chip = altra.locator('#inputForm').getByText(/· \d+ messaggi · 3 azioni/);
  await expect(chip).toBeVisible({ timeout: 10_000 });
  await expect(chip).toContainText('metti il tema scuro e aprimi');
  // I conti si leggono davvero: il titolo non trabocca dal gettone.
  expect(await chip.evaluate((b) => b.scrollHeight <= b.clientHeight + 1 && b.scrollWidth <= b.clientWidth + 1)).toBe(true);
  await altra.screenshot({ path: 'tests/.shots/filo-attesa-gomitolo-anteprima.png' });
  await altra.locator('#input').fill('riparti da qui');
  await altra.locator('#sendBtn').click();
  await expect(altra.locator('.dash-bubble-filo', { hasText: 'Riparto da lì.' })).toBeVisible({ timeout: 20_000 });
  const mandato = await app.evaluate(() => JSON.stringify(globalThis.__messaggi[globalThis.__messaggi.length - 1]));
  expect(mandato).toContain('non rifarle');
  expect(mandato).toContain('Utente: metti il tema scuro e aprimi gli orari dei treni');
  expect(mandato).toContain('Fatto: tema scuro e la pagina degli orari aperta dietro.');
  expect(mandato).toMatch(/ {2}- [^\n"]*[Tt]ema[^\n"]*\(fatta\)/);
  expect(mandato).toContain('  - Aperta una pagina · https://orari.example/treni (fatta)');

  // Nell'Editor il rilascio scrive il resoconto, una riga per azione.
  const ed = await openTab(EDITOR);
  await expect(ed.locator('#doc')).toBeVisible();
  await ed.evaluate(({ gettone, testo }) => {
    const doc = document.getElementById('doc');
    const r = doc.getBoundingClientRect();
    const dt = new DataTransfer();
    dt.setData('application/x-filo-riferimento', gettone);
    dt.setData('text/plain', testo);
    doc.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 20, clientY: r.top + 20 }));
  }, preso);
  await expect(ed.locator('#doc')).toContainText('Cosa ha fatto Filo in «metti il tema scuro', { timeout: 5_000 });
  await expect(ed.locator('#doc')).toContainText(/[Tt]ema/);
  await ed.screenshot({ path: 'tests/.shots/filo-attesa-gomitolo-editor.png' });

  // La Chat pura è un'altra chat: lo stesso gomitolo ci entra col suo gettone. Ripreso dopo che la sua conversazione è
  // stata chiusa, porta ancora lei, non quella aperta adesso.
  const cp = await openTab('filo://chatpura/chatpura.html');
  await expect(cp.locator('#domanda')).toBeVisible();
  await cp.evaluate(({ gettone, testo }) => {
    const dt = new DataTransfer();
    dt.setData('application/x-filo-riferimento', gettone);
    dt.setData('text/plain', testo);
    document.querySelector('.cp-scrivi').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, await prendi());
  await expect(cp.locator('#riferimenti')).toContainText(/· \d+ messaggi · 3 azioni/, { timeout: 5_000 });
  await expect(cp.locator('#riferimenti')).toContainText('Utente: metti il tema scuro e aprimi gli orari dei treni');
  await expect(cp.locator('#riferimenti')).not.toContainText('riparti da qui');
});

// Preso il gomitolo, lasciato `dove` nella stessa pagina (un selettore) o da nessuna parte: torna il gettone e il testo.
const prendiELascia = (page, dove) => page.evaluate(async (dove) => {
  const dt = new DataTransfer();
  const h = document.querySelector('.dash-activity[data-phase="done"] > .dash-activity-head');
  h.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  h.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
  await new Promise((r) => setTimeout(r, 300));
  const out = { gettone: dt.getData('application/x-filo-riferimento'), testo: dt.getData('text/plain') };
  for (const sel of dove ? [dove] : []) {
    const t = document.querySelector(sel);
    t.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    t.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  }
  h.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
  return out;
}, dove);
const GETTONE = /· \d+ messaggi · 3 azioni/;

test('il gomitolo sulla sua chat non entra; sulla conversazione di un\'altra chat sì, come sulla casella', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  await lavoroFatto(app, page);
  for (const dove of ['.dash-bubbles', '#inputForm']) await prendiELascia(page, dove);
  await page.waitForTimeout(800);
  await expect(page.locator('#inputForm').getByText(GETTONE)).toHaveCount(0);
  expect(await page.locator('#input').inputValue()).toBe('');

  const preso = await prendiELascia(page, null);
  const altra = await openTab('filo://newtab/');
  await expect(altra.locator('#input')).toBeVisible();
  await altra.evaluate(({ gettone, testo }) => {
    const dt = new DataTransfer();
    dt.setData('application/x-filo-riferimento', gettone);
    dt.setData('text/plain', testo);
    const t = document.querySelector('.dash-bubbles');
    t.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    t.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, preso);
  await expect(altra.locator('#inputForm').getByText(GETTONE)).toBeVisible({ timeout: 10_000 });
  expect(await altra.locator('#input').inputValue()).toBe('');
});

test('il gomitolo tenuto sopra un\'altra scheda la apre: arriva all\'Editor con una finestra sola', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const ed = await openTab(EDITOR);
  await expect(ed.locator('#doc')).toBeVisible();
  await shell.locator('.tab').first().click();
  await expect(shell.locator('.tab').first()).toHaveClass(/active/);
  const scheda = shell.locator('.tab').nth(1);
  const b = await scheda.boundingBox();
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2;
  // Eventi di trascinamento veri sulla fila delle schede (quelli costruiti da una pagina la fila li ignora).
  const cdp = await app.context().newCDPSession(shell);
  const drag = (type, data, dx = 0) => cdp.send('Input.dispatchDragEvent', { type, x: x + dx, y, data });
  // Un collegamento no: sulla scheda lo porta lì al rilascio, e passandoci sopra non la apre.
  const link = { items: [{ mimeType: 'text/uri-list', data: 'https://example.com/' }], dragOperationsMask: 7 };
  await drag('dragEnter', link);
  for (let i = 0; i < 6; i++) { await drag('dragOver', link, i % 2); await shell.waitForTimeout(150); }
  await expect(scheda).toHaveClass(/link-sopra/);
  await expect(scheda).not.toHaveClass(/active/);
  await drag('dragCancel', link).catch(() => {});
  const gomitolo = { items: [{ mimeType: 'application/x-filo-riferimento', data: 'gettone' }, { mimeType: 'text/plain', data: 'Cosa ha fatto Filo' }], dragOperationsMask: 1 };
  await drag('dragEnter', gomitolo);
  for (let i = 0; i < 12; i++) { await drag('dragOver', gomitolo, i % 2); await shell.waitForTimeout(150); }
  await expect(scheda).toHaveClass(/active/, { timeout: 3_000 });
  await drag('dragCancel', gomitolo).catch(() => {});
});

test('annullato dalla pastiglia dei cambi il fiocco si scioglie; un cambio che non si annulla torna puntino', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  const blocco = await lavoroFatto(app, page);
  const fiocco = blocco.locator('.dash-activity-nodo-presa[data-tipo="fiocco"]');
  await expect(fiocco).toHaveCount(1, { timeout: 10_000 });
  const bolla = page.locator('.dash-bubble-user').last();
  await bolla.locator('.dash-cambi-segno').click();
  await bolla.locator('.dash-cambi-annulla').first().click();
  await expect.poll(() => tema(app), { timeout: 10_000 }).not.toBe('dark');
  await expect(fiocco).toHaveAttribute('data-sciolto', '1', { timeout: 8_000 });
  const rifai = bolla.locator('.dash-cambi-annulla', { hasText: 'rifai' }).first();
  if (!(await rifai.isVisible())) await bolla.locator('.dash-cambi-segno').click();
  await rifai.click();
  await expect.poll(() => tema(app), { timeout: 10_000 }).toBe('dark');
  await expect(fiocco).not.toHaveAttribute('data-sciolto', '1', { timeout: 8_000 });
  // Un cambio che non si annulla (il valore di prima è un segreto): il main lo dice al giro dopo della pastiglia,
  // che parte da qualunque altro cambio.
  await app.evaluate(async () => {
    const R = globalThis.SN_REGISTRO_CAMBI;
    const leggi = R.leggi;
    R.leggi = async (ids) => (await leggi(ids)).map((v) => ({ ...v, annullabile: false, annullatoDa: null }));
    await globalThis.SN_STORAGE.updateSettings({ autonomia: { livello: 'conservativo' } });
  });
  await expect(blocco.locator('.dash-activity-row[data-cambi]').first()).toHaveAttribute('data-cambi-stato', 'fisso', { timeout: 8_000 });
  await expect(blocco.locator('.dash-activity-nodo-presa[data-tipo="fiocco"]')).toHaveCount(0, { timeout: 5_000 });
});

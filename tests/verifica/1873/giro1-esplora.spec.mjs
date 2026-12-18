// Verifica #1873 giro 1: nodi per tipo e gomitolo trascinato, strade e stress che lo spec del lavoro non prova.
import { test, expect } from '../../fixtures/electron.mjs';
import { newtabPage, configureModel, copione } from '../../helpers/copione.mjs';

const PASSI = [
  { strumenti: [{ id: 'l1', name: 'LEGGI_IMPOSTAZIONI', arguments: '{}' }] },
  { strumenti: [{ id: 'n1', name: 'NAVIGA', arguments: JSON.stringify({ url: 'https://orari.example/treni', background: true }) }] },
  { strumenti: [{ id: 'p1', name: 'IMPOSTA_PREFERENZA', arguments: '{"chiave":"tema","valore":"scuro"}' }] },
  { testo: 'Fatto.' },
];
const tema = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).theme);
const tipi = async (blocco) => (await blocco.locator('.dash-activity-nodo-presa').evaluateAll((l) => l.map((p) => p.dataset.tipo || ''))).sort();

async function lavoro(app, page, domanda) {
  await configureModel(app);
  await copione(app, PASSI);
  await page.locator('#input').fill(domanda);
  await page.locator('#sendBtn').click();
  const blocco = page.locator('.dash-activity').last();
  await expect(blocco).toHaveAttribute('data-phase', 'done', { timeout: 30_000 });
  return blocco;
}

test('annullato dalla pastiglia il fiocco si scioglie; a pagina ricaricata i segni restano e il fiocco annulla ancora', async ({ app, shell }) => {
  test.setTimeout(150_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  const blocco = await lavoro(app, page, 'metti il tema scuro');
  await expect.poll(() => tipi(blocco), { timeout: 10_000 }).toEqual(['fili', 'fiocco', 'ricciolo']);
  expect(await tema(app)).toBe('dark');
  await blocco.locator('.dash-activity-head').click();
  await expect(blocco).toHaveAttribute('data-filo', 'srotolato');
  await page.waitForTimeout(1200);
  const parole = [];
  for (const t of ['ricciolo', 'fiocco', 'fili']) {
    await blocco.locator(`.dash-activity-nodo-presa[data-tipo="${t}"]`).hover();
    parole.push(await page.locator('.dash-filo-hint').innerText());
    await page.mouse.move(5, 5);
  }
  console.log('HINT', JSON.stringify(parole));
  await blocco.evaluate((el) => { el.style.zoom = '3'; });
  await page.waitForTimeout(700);
  await blocco.screenshot({ path: 'tests/.shots/verifica-1873-segni-scuro.png' });
  await blocco.evaluate((el) => { el.style.zoom = ''; });

  // Annulla dalla pastiglia dei cambi.
  const bolla = page.locator('.dash-bubble-user').last();
  await bolla.locator('.dash-cambi-segno').click();
  await bolla.locator('.dash-cambi-annulla').first().click();
  await expect.poll(() => tema(app), { timeout: 10_000 }).not.toBe('dark');
  const fiocco = blocco.locator('.dash-activity-nodo-presa[data-tipo="fiocco"]');
  await expect(fiocco).toHaveAttribute('data-sciolto', '1', { timeout: 8_000 });
  await page.mouse.move(5, 5);
  await page.waitForTimeout(800);
  await blocco.evaluate((el) => { el.style.zoom = '3'; });
  await page.waitForTimeout(700);
  await blocco.screenshot({ path: 'tests/.shots/verifica-1873-segni-chiaro.png' });
  await blocco.evaluate((el) => { el.style.zoom = ''; });

  // Ricaricata la pagina la conversazione si ridisegna: i segni dicono ancora il tipo.
  await page.reload();
  await expect(page.locator('#input')).toBeVisible();
  const riaperto = page.locator('.dash-activity').last();
  await expect(riaperto).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => tipi(riaperto), { timeout: 10_000 }).toEqual(['fili', 'fiocco', 'ricciolo']);
  const f2 = riaperto.locator('.dash-activity-nodo-presa[data-tipo="fiocco"]');
  await expect(f2).toHaveAttribute('data-sciolto', '1', { timeout: 8_000 });
  await riaperto.locator('.dash-activity-head').click();
  await f2.click();
  await expect.poll(() => tema(app), { timeout: 10_000 }).toBe('dark');
});

test('gomitolo: sul campo della sua chat non entra; in un\'altra chat un testo con markup resta testo e il gettone si toglie', async ({ app, shell, openTab }) => {
  test.setTimeout(150_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  const MARK = 'tema <img src=x onerror="window.__xss=1"> <b>grassetto</b>';
  await lavoro(app, page, MARK);

  const prendi = (dove) => page.evaluate(async (dove) => {
    const dt = new DataTransfer();
    const h = document.querySelector('.dash-activity[data-phase="done"] > .dash-activity-head');
    h.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    h.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    await new Promise((r) => setTimeout(r, 300));
    const out = { gettone: dt.getData('application/x-filo-riferimento'), testo: dt.getData('text/plain') };
    if (dove) {
      const t = document.querySelector(dove);
      t.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
      t.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    }
    h.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
    return out;
  }, dove);
  await prendi('#inputForm');
  await page.waitForTimeout(800);
  await expect(page.locator('#inputForm .dash-rif, #inputForm [class*="riferiment"]')).toHaveCount(0);
  expect(await page.locator('#input').inputValue()).toBe('');

  const preso = await prendi(null);
  const altra = await openTab('filo://newtab/');
  await expect(altra.locator('#input')).toBeVisible();
  await altra.evaluate(({ gettone, testo }) => {
    const dt = new DataTransfer();
    dt.setData('application/x-filo-riferimento', gettone);
    dt.setData('text/plain', testo);
    document.getElementById('inputForm').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, preso);
  const chip = altra.locator('#inputForm').getByText(/· \d+ messaggi · 3 azioni/);
  await expect(chip).toBeVisible({ timeout: 10_000 });
  await expect(chip).toContainText('<img');
  expect(await altra.evaluate(() => !!window.__xss || !!document.querySelector('img[src="x"]'))).toBe(false);
  await chip.hover();
  await altra.waitForTimeout(600);
  await altra.screenshot({ path: 'tests/.shots/verifica-1873-gettone-hover.png' });
  const via = altra.locator('#inputForm').locator('button').filter({ has: altra.locator('svg') });
  const n = await altra.locator('#inputForm').getByText(/· \d+ messaggi · 3 azioni/).count();
  expect(n).toBe(1);
  await chip.locator('xpath=ancestor::*[.//button][1]').locator('button').first().click();
  await expect(altra.locator('#inputForm').getByText(/· \d+ messaggi · 3 azioni/)).toHaveCount(0);
  void via;
});

// Verifica #1873 giro 2: esplorazione (tasto destro e hover dei nodi, trascinamento vero del gomitolo, tipi misti).
import { test, expect } from '../../fixtures/electron.mjs';
import { newtabPage, configureModel, copione } from '../../helpers/copione.mjs';

const PASSI = [
  { strumenti: [{ id: 'l1', name: 'LEGGI_IMPOSTAZIONI', arguments: '{}' }] },
  { strumenti: [{ id: 'n1', name: 'NAVIGA', arguments: JSON.stringify({ url: 'https://orari.example/treni', background: true }) }] },
  { strumenti: [{ id: 'p1', name: 'IMPOSTA_PREFERENZA', arguments: '{"chiave":"tema","valore":"scuro"}' }] },
  { testo: 'Fatto.' },
];

async function lavoro(app, page, passi = PASSI, frase = 'metti il tema scuro e aprimi gli orari') {
  await configureModel(app);
  await copione(app, passi);
  await page.locator('#input').fill(frase);
  await page.locator('#sendBtn').click();
  const blocco = page.locator('.dash-activity').last();
  await expect(blocco).toHaveAttribute('data-phase', 'done', { timeout: 30_000 });
  return blocco;
}

test('esplora: tasto destro e hover dei nodi, gomitolo', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  const blocco = await lavoro(app, page);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'tests/.shots/v1873-g2-avvolto-scuro.png' });
  await blocco.locator('.dash-activity-head').click();
  await page.waitForTimeout(1200);
  const out = {};
  for (const t of ['ricciolo', 'fiocco', 'fili']) {
    const p = blocco.locator(`.dash-activity-nodo-presa[data-tipo="${t}"]`);
    await p.hover();
    await page.waitForTimeout(300);
    out[t] = {
      hint: await page.locator('.dash-filo-hint').textContent(),
      voci: await p.evaluate((el) => (window.SN_VOCI_PAGINA || []).flatMap((f) => f(el) || []).map((v) => v.label || v.type)),
    };
    await page.mouse.move(5, 5);
  }
  out.testa = await blocco.locator('.dash-activity-head').evaluate((el) => (window.SN_VOCI_PAGINA || []).flatMap((f) => f(el) || []).map((v) => v.label || v.type));
  out.testaTitle = await blocco.locator('.dash-activity-head').evaluate((el) => el.title || el.getAttribute('aria-label') || '');
  out.cursor = await blocco.locator('.dash-activity-head').evaluate((el) => getComputedStyle(el).cursor);
  console.log('ESPLORA', JSON.stringify(out, null, 1));
  await page.screenshot({ path: 'tests/.shots/v1873-g2-srotolato-scuro.png' });
  // Chiaro, ingrandito.
  await app.evaluate(async () => { await globalThis.SN_STORAGE.updateSettings({ theme: 'light' }); });
  await page.waitForTimeout(1200);
  await blocco.evaluate((el) => { el.style.zoom = '3'; });
  await page.waitForTimeout(800);
  await blocco.screenshot({ path: 'tests/.shots/v1873-g2-segni-chiaro-x3.png' });
  await blocco.evaluate((el) => { el.style.zoom = ''; });
  await page.waitForTimeout(500);
  await blocco.locator('.dash-activity-head').click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'tests/.shots/v1873-g2-avvolto-chiaro.png' });

  // Trascinamento vero col mouse dalla testa: parte?
  const h = blocco.locator('.dash-activity-head');
  const b = await h.boundingBox();
  await page.mouse.move(b.x + 20, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 40, b.y + b.height / 2 + 10, { steps: 5 });
  await page.mouse.move(b.x + 80, b.y + b.height / 2 + 60, { steps: 5 });
  const preso = await h.evaluate((el) => el.classList.contains('dash-gomitolo-preso'));
  await page.screenshot({ path: 'tests/.shots/v1873-g2-preso.png' });
  const inp = await page.locator('#input').boundingBox();
  await page.mouse.move(inp.x + 20, inp.y + 5, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(800);
  console.log('ESPLORA preso', preso, 'campo', JSON.stringify(await page.locator('#input').inputValue()), 'carte', await page.locator('#inputForm .dash-rif').count());
});

test('esplora: tipi misti e cambio non riuscito', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  const passi = [
    { strumenti: [
      { id: 'l1', name: 'LEGGI_IMPOSTAZIONI', arguments: '{}' },
      { id: 'p1', name: 'IMPOSTA_PREFERENZA', arguments: '{"chiave":"tema","valore":"scuro"}' },
    ] },
    { strumenti: [{ id: 'p2', name: 'IMPOSTA_PREFERENZA', arguments: '{"chiave":"nonesiste","valore":"x"}' }] },
    { strumenti: [
      { id: 'p3', name: 'IMPOSTA_PREFERENZA', arguments: '{"chiave":"tema","valore":"chiaro"}' },
      { id: 'n1', name: 'NAVIGA', arguments: JSON.stringify({ url: 'https://orari.example/', background: true }) },
    ] },
    { strumenti: [{ id: 't1', name: 'TIMER', arguments: '{"minuti":5,"etichetta":"pasta"}' }] },
    { testo: 'Fatto.' },
  ];
  const blocco = await lavoro(app, page, passi, 'prova tipi misti');
  await page.waitForTimeout(1500);
  await blocco.locator('.dash-activity-head').click();
  await page.waitForTimeout(1200);
  const nodi = await blocco.locator('.dash-activity-nodo-presa').evaluateAll((l) => l.map((p) => p.dataset.tipo || '-'));
  const righe = await blocco.locator('.dash-activity-row').allTextContents();
  console.log('ESPLORA misti', JSON.stringify({ nodi, righe }));
  await page.screenshot({ path: 'tests/.shots/v1873-g2-misti.png' });
});

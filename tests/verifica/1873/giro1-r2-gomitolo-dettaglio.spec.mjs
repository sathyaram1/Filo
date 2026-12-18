// Verifica #1873 giro 1, rilievo 2: il gomitolo porta ogni azione col suo dettaglio (quale pagina), al modello della
// chat che lo riceve e nel resoconto dell'Editor. Modello finto, nessuna rete.
import { test, expect } from '../../fixtures/electron.mjs';
import { newtabPage, configureModel, copione } from '../../helpers/copione.mjs';

const PASSI = [
  { strumenti: [{ id: 'l1', name: 'LEGGI_IMPOSTAZIONI', arguments: '{}' }] },
  { strumenti: [{ id: 'n1', name: 'NAVIGA', arguments: JSON.stringify({ url: 'https://orari.example/treni', background: true }) }] },
  { strumenti: [{ id: 'p1', name: 'IMPOSTA_PREFERENZA', arguments: '{"chiave":"tema","valore":"scuro"}' }] },
  { testo: 'Fatto.' },
];

async function lavoro(app, page) {
  await configureModel(app);
  await copione(app, PASSI);
  await page.locator('#input').fill('metti il tema scuro e aprimi gli orari');
  await page.locator('#sendBtn').click();
  const blocco = page.locator('.dash-activity').last();
  await expect(blocco).toHaveAttribute('data-phase', 'done', { timeout: 30_000 });
  return blocco;
}

test('r2 il gomitolo portato in un\'altra chat dice al modello quale pagina è stata aperta', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  await lavoro(app, page);
  const preso = await page.evaluate(async () => {
    const dt = new DataTransfer();
    const h = document.querySelector('.dash-activity[data-phase="done"] > .dash-activity-head');
    h.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    h.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    await new Promise((r) => setTimeout(r, 300));
    const out = { gettone: dt.getData('application/x-filo-riferimento'), testo: dt.getData('text/plain') };
    h.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
    return out;
  });
  // Nell'Editor il resoconto dice quale pagina.
  expect(preso.testo).toContain('orari.example');
  const altra = await openTab('filo://newtab/');
  await expect(altra.locator('#input')).toBeVisible();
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
  await expect(altra.locator('#inputForm').getByText(/· \d+ messaggi · 3 azioni/)).toBeVisible({ timeout: 10_000 });
  await altra.locator('#input').fill('riparti da qui');
  await altra.locator('#sendBtn').click();
  await expect(altra.locator('.dash-bubble-filo', { hasText: 'Riparto da lì.' })).toBeVisible({ timeout: 20_000 });
  const mandato = await app.evaluate(() => JSON.stringify(globalThis.__messaggi[globalThis.__messaggi.length - 1]));
  expect(mandato).toMatch(/Aperta una pagina[^\n"]*orari\.example/);
});

test('r3 il tasto destro sul ricciolo di una lettura non offre di annullare il cambio di un altro nodo', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  const blocco = await lavoro(app, page);
  await expect.poll(async () => (await blocco.locator('.dash-activity-nodo-presa').evaluateAll((l) => l.map((p) => p.dataset.tipo || ''))).sort(), { timeout: 10_000 })
    .toEqual(['fili', 'fiocco', 'ricciolo']);
  const voci = await page.evaluate(() => ['ricciolo', 'fili'].map((t) => {
    const p = document.querySelector(`.dash-activity-nodo-presa[data-tipo="${t}"]`);
    return (window.SN_VOCI_PAGINA || []).flatMap((f) => f(p) || []).map((v) => v.label || '');
  }));
  for (const l of voci) expect(l.filter((x) => /^Annulla/.test(x))).toEqual([]);
});

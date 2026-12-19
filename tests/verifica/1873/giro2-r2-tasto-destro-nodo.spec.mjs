// Verifica #1873 giro 2, rilievo 2: il tasto destro su un nodo di lettura o verso l'esterno non offre di annullare il
// cambio di un altro nodo. Modello finto, nessuna rete.
import { test, expect } from '../../fixtures/electron.mjs';
import { newtabPage, configureModel, copione } from '../../helpers/copione.mjs';

const PASSI = [
  { strumenti: [{ id: 'l1', name: 'LEGGI_IMPOSTAZIONI', arguments: '{}' }] },
  { strumenti: [{ id: 'n1', name: 'NAVIGA', arguments: JSON.stringify({ url: 'https://orari.example/treni', background: true }) }] },
  { strumenti: [{ id: 'p1', name: 'IMPOSTA_PREFERENZA', arguments: '{"chiave":"tema","valore":"scuro"}' }] },
  { testo: 'Fatto.' },
];

test('r2 sul ricciolo e sui fili il tasto destro non offre l\'annullo del cambio del fiocco', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  await configureModel(app);
  await copione(app, PASSI);
  await page.locator('#input').fill('metti il tema scuro e aprimi gli orari');
  await page.locator('#sendBtn').click();
  const blocco = page.locator('.dash-activity').last();
  await expect(blocco).toHaveAttribute('data-phase', 'done', { timeout: 30_000 });
  await expect.poll(async () => (await blocco.locator('.dash-activity-nodo-presa').evaluateAll((l) => l.map((p) => p.dataset.tipo || ''))).sort(), { timeout: 10_000 })
    .toEqual(['fili', 'fiocco', 'ricciolo']);
  const voci = (t) => blocco.locator(`.dash-activity-nodo-presa[data-tipo="${t}"]`)
    .evaluate((el) => (window.SN_VOCI_PAGINA || []).flatMap((f) => f(el) || []).map((v) => v.label || ''));
  // Il fiocco sì: è il suo cambio.
  expect((await voci('fiocco')).some((l) => /^Annulla/.test(l))).toBe(true);
  expect((await voci('ricciolo')).filter((l) => /^Annulla/.test(l))).toEqual([]);
  expect((await voci('fili')).filter((l) => /^Annulla/.test(l))).toEqual([]);
});

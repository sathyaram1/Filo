import { test, expect } from '@playwright/test';
import { conGestione } from './_gestione.mjs';

const codice = `function calcola(feedback, aiuti) { return { numero: { valore: 12.4, unita: 'giorni in media' },
  grafico: { tipo: 'linea', voci: aiuti.ultimiGiorni(14).map((g, i) => ({ nome: aiuti.data(g), valore: i % 5 })) } }; }`;

test('r4 — con numero e grafico insieme il nome dell’app si legge, e il numero resta nella cella', async () => {
  test.setTimeout(120_000);
  await conGestione([{ nome: 'Tempo per risolvere', capito: 'Giorni medi.', codice }], async ({ chiedi, cella }) => {
    const id = await chiedi('tempo medio per risolvere', 'Tempo per risolvere');
    await expect(cella(id).locator('.ga-testa-numero')).toBeVisible();
    const m = await cella(id).evaluate((c) => {
      const r = (s) => c.querySelector(s).getBoundingClientRect();
      return { nome: r('.ga-nome').width, fuori: r('.ga-testa-numero').right - c.getBoundingClientRect().right };
    });
    expect(m.nome, 'larghezza del nome').toBeGreaterThan(30);
    expect(m.fuori, 'il numero non esce dalla cella').toBeLessThanOrEqual(0);
  });
});

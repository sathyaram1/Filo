import { test, expect } from '@playwright/test';
import { conGestione } from './_gestione.mjs';

const codice = `function calcola(feedback, aiuti) { const v = [5, -8, 3, -2, 0, -12, 4];
  return { grafico: { tipo: 'barre', voci: aiuti.ultimiGiorni(7).map((g, i) => ({ nome: aiuti.data(g), valore: v[i] })) } }; }`;

test('r2 — in un grafico un giorno sotto zero si distingue da un giorno a zero', async () => {
  test.setTimeout(120_000);
  await conGestione([{ nome: 'Saldo', capito: 'Arrivati meno risolti, per giorno.', codice }], async ({ page, chiedi }) => {
    await chiedi('arrivati meno risolti per giorno', 'Saldo');
    const barre = page.locator('#panel-app .ga-barra');
    await expect(barre).toHaveCount(7);
    const alte = await barre.evaluateAll((es) => es.map((e) => e.querySelector('.ga-pieno').getBoundingClientRect().height));
    expect(alte[5], '-12 è più lungo di 0').toBeGreaterThan(alte[4] + 5);
    expect(alte[5], '-12 è più lungo di -2').toBeGreaterThan(alte[3] + 5);
  });
});

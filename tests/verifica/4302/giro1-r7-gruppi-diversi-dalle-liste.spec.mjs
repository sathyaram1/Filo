import { test, expect } from '@playwright/test';
import { conGestione } from './_gestione.mjs';

test('r7 — un’app scritta che conta la fila e i ricevuti dà i numeri delle app Fila e Ricevuti', async () => {
  test.setTimeout(120_000);
  const conta = (gruppo) => `function calcola(feedback) { return { numero: { valore: feedback.filter((f) => f.gruppo === '${gruppo}').length } }; }`;
  await conGestione([
    { nome: 'Quanti in fila', capito: 'I feedback in fila.', codice: conta('fila') },
    { nome: 'Quanti ricevuti', capito: 'I feedback ricevuti.', codice: conta('ricevuti') },
  ], async ({ chiedi, cella }) => {
    const numero = (id) => cella(id).locator('.ga-numero').first().innerText();
    const fila = await chiedi('quanti feedback ho in fila', 'Quanti in fila');
    const ricevuti = await chiedi('quanti ricevuti', 'Quanti ricevuti');
    await expect(cella(ricevuti).locator('.ga-numero')).toBeVisible();
    expect({ fila: await numero(fila), ricevuti: await numero(ricevuti) }).toEqual({ fila: await numero('queue'), ricevuti: await numero('inbox') });
  });
});

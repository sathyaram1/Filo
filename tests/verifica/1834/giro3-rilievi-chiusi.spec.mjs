// Verifica #1834 giro 3: i tre rilievi del giro 2 rifatti coi loro esempi, dalla chat che legge la pagina.

import { test, expect } from '../../fixtures/electron.mjs';
import { letturaDellaPagina } from './lettura.mjs';

const prova = async (attrezzi, { restano = [], coperti = [] }) => {
  const righe = [...restano, ...coperti.map(([r]) => r)];
  const letta = await letturaDellaPagina(attrezzi.app, attrezzi.openTab, attrezzi.testServer, righe.map((r) => `<p>${r}</p>`).join(''));
  for (const r of restano) expect.soft(letta, r).toContain(r);
  for (const [r, codice] of coperti) expect.soft(letta, r).not.toContain(codice);
};

test('il codice dell\'azione che autorizza non arriva, quello di una cosa sì', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const azioni = ['la registrazione', 'la firma', 'l\'iscrizione', 'l\'acquisto', 'l\'abilitazione', 'la cancellazione', 'la modifica', 'l\'identificazione',
    'la connessione', 'il trasferimento', 'il giroconto'];
  await prova({ app, openTab, testServer }, {
    restano: ['Il codice per il corso è 4829', 'Il codice per l\'esame è 48291'],
    coperti: [
      ...azioni.map((a, i) => [`Ecco il codice per ${a}: ${730100 + i}, scade tra 10 minuti`, String(730100 + i)]),
      ['Registration code: 482913. Expires in 10 minutes.', '482913'], ['Codice Firma: 640561', '640561'],
      ['Codice Pagamento: 551902 valido 5 minuti', '551902'], ['Payment Code: 912374', '912374'],
    ],
  });
});

test('le etichette di più parole arrivano col numero, i servizi col nome comune no', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const servizi = ['Libero', 'Citi', 'Tre', 'Sisal', 'Idealista', 'Plenitude', 'Verti', 'Match', 'Box'];
  const inglesi = ['Credit Agricole', 'Just Eat', 'Trade Republic', 'Free Now'];
  await prova({ app, openTab, testServer }, {
    restano: ['Codice abbonamento annuale: 48291375', 'Codice identificativo gara 482913', 'Il codice del corso di inglese è 4829', 'Codice aula virtuale: 1203'],
    coperti: [
      ...servizi.map((s, i) => [`Il tuo codice ${s} è ${730100 + i}`, String(730100 + i)]),
      ...inglesi.map((s, i) => [`${s} code: ${640200 + i}`, String(640200 + i)]),
    ],
  });
});

// Verifica #1834 giro 4: la richiesta rifatta dalla chat che legge la pagina, e i rilievi 1 e 3 del giro 3 chiusi.

import { test, expect } from '../../fixtures/electron.mjs';
import { letturaDellaPagina } from './lettura.mjs';

const pagina = (righe) => righe.map((r) => `<p>${r}</p>`).join('');

test('i codici della segnalazione arrivano col numero, i segreti e la password no', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const restano = ['Codice abbonamento 48291375', 'Il tuo codice utente è 551902', 'Codice evento 739204', 'Il codice del corso è 4829', 'Codice gara 482914',
    'Codice identificativo 482915', 'Il codice del modello è 4830', 'Il codice dell\'esame è 48291', 'Codice aula 1203', 'Codice Abbonamento 48291376', 'Event code: 739205',
    'Il codice del tuo abbonamento è 48291377', 'Il codice per il corso è 4831', 'La casalinga del piano di sopra', 'La prosa di Rosalba'];
  const coperti = [['Codice di verifica 730561', '730561'], ['OTP 9047', '9047'], ['PIN 7736', '7736'], ['Telegram code: 58213', '58213'], ['Password del wifi: casa', 'wifi: casa'], ['Password: rosa', 'Password: rosa']];
  const letta = await letturaDellaPagina(app, openTab, testServer, pagina([...restano, ...coperti.map(([r]) => r)]));
  for (const r of restano) expect.soft(letta, r).toContain(r);
  for (const [r, s] of coperti) expect.soft(letta, r).not.toContain(s);
});

test('il codice di convalida e quello di un servizio in minuscolo con un\'altra parola restano coperti', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const righe = ['Il tuo Codice di Convalida è', 'Il codice per la convalida è', 'Ecco il codice di convalida del numero:', 'Codice convalida utente:', 'Codice validazione numero:',
    'Codice Abilitazione Servizio:', 'Codice Sottoscrizione Contratto:', 'Il codice per l\'invito è', 'Il codice steam guard è', 'Codice intesa sanpaolo:', 'Il codice signal desktop è'];
  const letta = await letturaDellaPagina(app, openTab, testServer, pagina(righe.map((r, i) => `${r} ${730100 + i}`)));
  righe.forEach((r, i) => expect.soft(letta, r).not.toContain(String(730100 + i)));
});

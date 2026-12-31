// #535 giro 2 — il compito che decide se avvisare non sa se l'utente ha già letto la mail o ha già risposto: ciò che
// riceve è identico nei due casi, quindi avvisa anche per le cose già sbrigate.
import { test, expect } from '../../fixtures/electron.mjs';
import { modello, gmailDietro } from '../../helpers/postaInChat.mjs';
import { ACCOUNT } from '../../helpers/fintoGmail.mjs';

const letta = [{ name: 'posta_letta', arguments: JSON.stringify({ riassunto: 'Letta.', fatti: [] }) }];
const mail = (id, nuovo) => ({
  id, nuovo, da: 'Marco', indirizzo: 'marco@uni.it', oggetto: 'Giovedì', data: 'sab 3 ott 2026, 10:12', breve: '3 ott',
  testo: 'Mi confermi per giovedì alle 15?',
});

async function cosaRiceve(app, shell, openTab, testServer, posta, risposta) {
  await modello(app, [{ text: 'ok' }]);
  await app.evaluate((_e, { chiamata, risposta }) => {
    const G = globalThis.SN_POSTA_GIRO_MAIN;
    const copia = G._dip.copia;
    globalThis.__ricevuti = [];
    G.imposta({
      adesso: () => Date.parse('2026-10-04T12:00:00'),
      attendi: async () => {},
      copia: {
        ...copia,
        leggi: async (casella, riga, query) => {
          const conv = await copia.leggi(casella, riga, query);
          const mia = risposta && riga.nuovo ? { ...conv.messaggi[0], id: 'mia', mittente: 'io', indirizzo: risposta, data: 'sab 3 ott 2026, 11:00', testo: 'Confermo, a giovedì!' } : null;
          return { ...conv, account: risposta || conv.account, messaggi: [...conv.messaggi, ...(mia ? [mia] : [])] };
        },
      },
      chiama: async ({ messages }) => { globalThis.__ricevuti.push(JSON.stringify(messages.slice(0, 2))); return { text: '', toolCalls: chiamata }; },
    });
  }, { chiamata: letta, risposta });
  await gmailDietro(app, shell, openTab, testServer, { posta });
  await app.evaluate(async () => { await globalThis.SN_POSTA_GIRO_MAIN.controlla(); await globalThis.SN_POSTA_GIRO_MAIN.finito(); });
  return app.evaluate(() => globalThis.__ricevuti);
}

test('r1 chi decide se avvisare sa che la mail l\'utente l\'ha già letta', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const visti = await cosaRiceve(app, shell, openTab, testServer, [mail('n1', true), mail('n2', false)], '');
  expect(visti).toHaveLength(2);
  expect(visti[0]).not.toBe(visti[1]);
});

test('r1 chi decide se avvisare sa che l\'utente ha già risposto', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const visti = await cosaRiceve(app, shell, openTab, testServer, [mail('n1', true)], ACCOUNT);
  expect(visti).toHaveLength(1);
  expect(visti[0]).toMatch(/Confermo, a giovedì|rispost/i);
});

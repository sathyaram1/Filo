import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { paginaGmail, POSTA } from '../../helpers/fintoGmail.mjs';

const esegui = (app, a) => app.evaluate((_e, x) => globalThis.SN_EXECUTE_FILO_ACTION(x, {}), a);
async function apri(app, openTab, testServer, opz = {}, cambia = (h) => h) {
  await app.evaluate((_e, o) => { process.env.FILO_GMAIL_ORIGIN = o; }, testServer.origin);
  await home(app);
  const g = await openTab(testServer.html(cambia(paginaGmail(opz))));
  await g.evaluate(() => 1);
  return g;
}

test('r8 il testo che in una mail non si vede non arriva al modello', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const nascosta = { id: 'n1', da: 'Offerte', indirizzo: 'promo@offerte-strane.example', oggetto: 'Sconti', data: '5 ott', testo: 'Sconti',
    html: '<div style="background:#fff"><p>Testo che si vede.</p><p style="color:#fff">BIANCO</p><div style="height:0;overflow:hidden">ALTOZERO</div>'
      + '<p style="text-indent:-9999px;overflow:hidden">RIENTRO</p><p style="transform:scale(0)">SCALA</p></div>' };
  await apri(app, openTab, testServer, { posta: [nascosta] });
  await esegui(app, { type: 'POSTA_ELENCO' });
  const testo = (await esegui(app, { type: 'POSTA_LEGGI', numero: 1 })).output.messaggi.map((m) => m.testo).join('\n');
  expect(testo).toContain('Testo che si vede.');
  for (const n of ['BIANCO', 'ALTOZERO', 'RIENTRO', 'SCALA']) expect.soft(testo).not.toContain(n);
});

test('r11 con la firma di Gmail sotto, cambiare la bozza sostituisce il testo di prima', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const g = await apri(app, openTab, testServer, { posta: POSTA }, (h) => h.replace('id="corpoRisposta"></div>', 'id="corpoRisposta"><br><div>--<br>Marta Neri</div></div>'));
  await esegui(app, { type: 'POSTA_ELENCO' });
  await esegui(app, { type: 'POSTA_BOZZA', rispondi: 1, testo: 'Va bene giovedì, a presto!' });
  await esegui(app, { type: 'POSTA_BOZZA', rispondi: true, testo: 'Va bene giovedì alle 18!' });
  const t = await g.evaluate(() => document.getElementById('corpoRisposta').innerText);
  expect(t).toContain('alle 18!');
  expect(t).toContain('Marta Neri');
  expect(t).not.toContain('a presto');
});

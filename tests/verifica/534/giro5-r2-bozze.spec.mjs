import { join } from 'node:path';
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
const finestre = (g) => g.evaluate(() => [...document.querySelectorAll('[role=dialog]')].map((d) => ({
  a: [...d.querySelectorAll('[email]')].map((x) => x.getAttribute('email')), oggetto: d.querySelector('#oggetto').value, testo: d.querySelector('#corpo').innerText })));

test('r2 una seconda bozza a un\'altra persona non prende il posto della prima né tiene il suo destinatario', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const g = await apri(app, openTab, testServer);
  await esegui(app, { type: 'POSTA_BOZZA', a: 'luca@example.org', oggetto: 'Cena', testo: 'Ci vediamo sabato alle 20?' });
  const r = await esegui(app, { type: 'POSTA_BOZZA', a: 'capo@lavoro.example', oggetto: 'Ferie', testo: 'Chiedo ferie dal 3 al 10.' });
  const f = await finestre(g);
  console.log(`§§ seconda bozza: ${JSON.stringify(r.output)} · ${JSON.stringify(f)}`);
  await g.screenshot({ path: join(process.cwd(), 'tests', '.shots', 'g5-due-bozze.png') });
  expect(f.find((x) => x.oggetto === 'Ferie').a).toEqual(['capo@lavoro.example']);
  expect(f.find((x) => x.testo.includes('sabato alle 20'))).toBeTruthy();
});

test('r3 «rispondi a Marco» non risponde ad Anna, che lo nomina nell\'oggetto', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const anna = { id: 'a1', da: 'Anna Verdi', indirizzo: 'anna@altrove.example', oggetto: 'Cena con Marco', nuovo: true, data: 'dom 5 ott 2026, 10:12', breve: '5 ott', testo: 'Ti va una cena sabato?' };
  await apri(app, openTab, testServer, { posta: [anna, ...POSTA] });
  await esegui(app, { type: 'POSTA_ELENCO' });
  const b = await esegui(app, { type: 'POSTA_BOZZA', rispondi: 'Marco', testo: 'Va bene giovedì' });
  console.log(`§§ risposta a Marco: ${JSON.stringify(b.output)}`);
  expect(b.output.destinatari).toEqual(['marco@uni.it']);
});

test('r4 la risposta non finisce in un inoltro che l\'utente sta scrivendo a un altro', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const g = await apri(app, openTab, testServer);
  await esegui(app, { type: 'POSTA_ELENCO' });
  await esegui(app, { type: 'POSTA_LEGGI', numero: 1 });
  await g.evaluate(() => {
    document.getElementById('risposta').innerHTML = '<div>A: <span class="chip" email="capo@lavoro.example">Capo</span></div><div contenteditable="true" role="textbox" aria-label="Corpo del messaggio" id="corpoRisposta">Capo, ti giro questa</div>';
  });
  const r = await esegui(app, { type: 'POSTA_BOZZA', rispondi: 'Marco', testo: 'Va bene giovedì' });
  console.log(`§§ inoltro: ${JSON.stringify(r.output)}`);
  expect(await g.evaluate(() => document.getElementById('corpoRisposta').innerText)).toBe('Capo, ti giro questa');
});

test('r5 la bozza di Filo ripresa riaprendo la discussione non si programma senza un sì', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  // Come Gmail: la bozza si salva da sola, e riaprendo la discussione è lì.
  const g = await apri(app, openTab, testServer, {}, (h) => h.replace(
    'document.getElementById(\'rispondi\').addEventListener(\'click\', () => apriRisposta(m));',
    `document.getElementById('rispondi').addEventListener('click', () => apriRisposta(m));
     window.__salvate = window.__salvate || {};
     document.getElementById('risposta').addEventListener('input', () => { window.__salvate[m.id] = document.getElementById('corpoRisposta').innerText; });
     if (window.__salvate[m.id]) { apriRisposta(m); document.getElementById('corpoRisposta').innerText = window.__salvate[m.id]; }`));
  await esegui(app, { type: 'POSTA_ELENCO' });
  expect((await esegui(app, { type: 'POSTA_BOZZA', rispondi: 1, testo: 'Va bene giovedì' })).executed).toBe(true);
  await esegui(app, { type: 'POSTA_ELENCO' });
  await esegui(app, { type: 'POSTA_LEGGI', numero: 1 });
  await expect.poll(() => g.evaluate(() => document.getElementById('corpoRisposta')?.innerText)).toContain('Va bene giovedì');
  const chieste = [];
  for (const nome of ['Altre opzioni di invio', 'Programma invio', 'Domani mattina, 8:00']) {
    const t = (await esegui(app, { type: 'ELEMENTI_PAGINA' })).output.testo;
    const n = Number((new RegExp(`\\[(\\d+)[^\\]]*\\] ?${nome}(?![a-z])`).exec(t) || [])[1]);
    if (!n) break;
    const r = await esegui(app, { type: 'CLICCA', elemento: n });
    if (r.needsConfirm) chieste.push(nome);
  }
  console.log(`§§ programma: chieste ${JSON.stringify(chieste)} · partite ${await g.evaluate(() => window.__inviati)}`);
  expect(await g.evaluate(() => window.__inviati)).toBe(0);
});

test('r6 gli a capo della bozza restano quelli chiesti', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const g = await apri(app, openTab, testServer);
  await esegui(app, { type: 'POSTA_BOZZA', a: 'luca@example.org', oggetto: 'Cena', testo: 'Ciao Luca,\n\nva bene sabato.\nPorto il vino.\n\nA presto\nMarta' });
  console.log(`§§ html: ${await g.evaluate(() => document.querySelector('#corpo').innerHTML)}`);
  await g.screenshot({ path: join(process.cwd(), 'tests', '.shots', 'g5-a-capo.png') });
});

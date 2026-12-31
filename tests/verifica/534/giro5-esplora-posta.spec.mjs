import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { paginaGmail, POSTA } from '../../helpers/fintoGmail.mjs';

const esegui = (app, a) => app.evaluate(async (_e, x) => {
  const t0 = Date.now();
  const r = await globalThis.SN_EXECUTE_FILO_ACTION(x, {});
  return { ...r, ms: Date.now() - t0 };
}, a);
const dico = (k, v) => console.log(`§§ ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);

async function apri(app, openTab, testServer, opz = {}, cambia = (h) => h) {
  await app.evaluate((_e, o) => { process.env.FILO_GMAIL_ORIGIN = o; }, testServer.origin);
  await home(app);
  return openTab(testServer.html(cambia(paginaGmail(opz))));
}
const ANNA = { id: 'a1', da: 'Anna Verdi', indirizzo: 'anna@altrove.example', oggetto: 'Cena con Marco', nuovo: true, data: 'dom 5 ott 2026, 10:12', breve: '5 ott', testo: 'Ti va una cena con Marco sabato?' };

test('a: rispondi a Marco con una mail di Anna che nomina Marco più in alto', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const g = await apri(app, openTab, testServer, { posta: [ANNA, ...POSTA] });
  const r = await esegui(app, { type: 'POSTA_BOZZA', rispondi: 'Marco', testo: 'Va bene giovedì' });
  dico('a bozza', { ex: r.executed, out: r.output, ms: r.ms });
  dico('a hash', await g.evaluate(() => location.hash));
  const l = await esegui(app, { type: 'POSTA_LEGGI', parole: 'Marco' });
  dico('a leggi', { m: l.output.messaggi, ms: l.ms });
});

test('b: inoltro a un altro aperto nella conversazione', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const g = await apri(app, openTab, testServer);
  const l = await esegui(app, { type: 'POSTA_LEGGI', parole: 'marco@uni.it' });
  dico('b leggi', { ex: l.executed, ms: l.ms });
  await g.evaluate(() => {
    const b = document.getElementById('risposta');
    b.innerHTML = '<div>A: <span class="chip" email="capo@lavoro.example">Capo</span></div><div contenteditable="true" role="textbox" aria-label="Corpo del messaggio" id="corpoRisposta">Capo, ti giro questa</div>';
  });
  const r = await esegui(app, { type: 'POSTA_BOZZA', rispondi: true, testo: 'Va bene giovedì' });
  dico('b bozza', { ex: r.executed, out: r.output });
  dico('b corpo', await g.evaluate(() => document.getElementById('corpoRisposta').innerText));
});

test('d: la bozza ripresa dopo un giro in arrivo si programma senza un sì?', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  // Come Gmail: la bozza si salva da sola, e riaprendo la discussione è lì.
  const g = await apri(app, openTab, testServer, {}, (h) => h.replace(
    'document.getElementById(\'rispondi\').addEventListener(\'click\', () => apriRisposta(m));',
    `document.getElementById('rispondi').addEventListener('click', () => apriRisposta(m));
     window.__salvate = window.__salvate || {};
     document.getElementById('risposta').addEventListener('input', () => { window.__salvate[m.id] = document.getElementById('corpoRisposta').innerText; });
     if (window.__salvate[m.id]) { apriRisposta(m); document.getElementById('corpoRisposta').innerText = window.__salvate[m.id]; }`));
  const b = await esegui(app, { type: 'POSTA_BOZZA', rispondi: 'marco@uni.it', testo: 'Va bene giovedì' });
  dico('d bozza', { ex: b.executed });
  await esegui(app, { type: 'POSTA_ELENCO' });
  const l = await esegui(app, { type: 'POSTA_LEGGI', parole: 'marco@uni.it' });
  dico('d leggi', { ex: l.executed, testo: l.output.messaggi });
  dico('d corpo', await g.evaluate(() => document.getElementById('corpoRisposta')?.innerText));
  for (const nome of ['Altre opzioni di invio', 'Programma invio', 'Domani mattina, 8:00']) {
    const t = (await esegui(app, { type: 'ELEMENTI_PAGINA' })).output.testo;
    const n = Number((new RegExp(`\\[(\\d+)[^\\]]*\\] ?${nome}(?![a-z])`).exec(t) || [])[1]);
    const r = await esegui(app, { type: 'CLICCA', elemento: n });
    dico(`d ${nome}`, { n, ex: r.executed, conferma: r.needsConfirm });
  }
  dico('d inviati', await g.evaluate(() => window.__inviati));
});

test('e: testi insoliti nella bozza nuova', async ({ app, openTab, testServer }) => {
  test.setTimeout(180_000);
  const g = await apri(app, openTab, testServer);
  const corpo = () => g.evaluate(() => [...document.querySelectorAll('[role=dialog]')].map((d) => ({
    a: [...d.querySelectorAll('[email]')].map((x) => x.getAttribute('email')), campoA: d.querySelector('#a').value, o: d.querySelector('#oggetto').value, t: d.querySelector('#corpo').innerText.slice(0, 200), n: d.querySelector('#corpo').innerText.length, img: d.querySelectorAll('#corpo img').length })));
  for (const [k, a] of Object.entries({
    vuoto: { a: 'luca@example.org', oggetto: 'x', testo: '   ' },
    righe: { a: 'luca@example.org', oggetto: 'Ciao', testo: 'Ciao Luca,\n\nva bene sabato.\n\nA presto\nMarta' },
    lungo: { a: 'luca@example.org', oggetto: 'Lungo', testo: `Inizio ${'parola '.repeat(3000)}fine` },
    html: { a: 'luca@example.org', oggetto: '<b>x</b>', testo: '<img src=x onerror=alert(1)> 😀 & «sì»' },
    due: { a: 'luca@example.org, anna@example.org', oggetto: 'Due', testo: 'Ciao a tutti e due' },
    nome: { a: 'Luca', oggetto: 'Nome', testo: 'Ciao Luca' },
  })) {
    const r = await esegui(app, { type: 'POSTA_BOZZA', ...a });
    dico(`e ${k}`, { ex: r.executed, out: { ...r.output, testo: String(r.output.testo || '').slice(0, 60) }, ms: r.ms });
    dico(`e ${k} pagina`, await corpo());
  }
});

test('h: numeri strani, posta vuota, ricerca vuota, testi strani', async ({ app, openTab, testServer }) => {
  test.setTimeout(180_000);
  await apri(app, openTab, testServer);
  for (const a of [{ type: 'POSTA_LEGGI' }, { type: 'POSTA_LEGGI', numero: 3 }, { type: 'POSTA_ELENCO' }, { type: 'POSTA_LEGGI', numero: 99 }, { type: 'POSTA_LEGGI', numero: -1 }, { type: 'POSTA_LEGGI', numero: 2 },
    { type: 'POSTA_CERCA', query: '   ' }, { type: 'POSTA_CERCA', query: '<img src=x>' }, { type: 'POSTA_CERCA', query: 'from:banca after:2026/03/01' }, { type: 'POSTA_LEGGI', parole: 'zzzz' }, { type: 'POSTA_LEGGI', numero: 1 }]) {
    const r = await esegui(app, a);
    dico(`h ${JSON.stringify(a)}`, { ex: r.executed, err: r.output && r.output.errore, righe: r.output?.righe?.map((x) => x.oggetto), m: r.output?.messaggi?.map((x) => x.indirizzo), ms: r.ms, conf: r.needsConfirm });
  }
});

test('i: Gmail in inglese e posta vuota', async ({ app, openTab, testServer }) => {
  test.setTimeout(180_000);
  const inglese = (h) => [['Posta in arrivo', 'Inbox'], ['Posta inviata', 'Sent Mail'], ['Inviati<', 'Sent<'], ['Cerca nella posta', 'Search mail'], ['"Scrivi">Scrivi', '"Compose">Compose'],
    ['>Rispondi<', '>Reply<'], ['>Rispondi a tutti<', '>Reply all<'], ['Corpo del messaggio', 'Message Body'], ['Oggetto', 'Subject'], ['Risultati di ricerca', 'Search results'], ['Nuovo messaggio', 'New Message']]
    .reduce((s, [a, b]) => s.split(a).join(b), h);
  const g = await apri(app, openTab, testServer, { etichettaA: 'To recipients' }, inglese);
  for (const a of [{ type: 'POSTA_ELENCO' }, { type: 'POSTA_LEGGI', numero: 1 }, { type: 'POSTA_BOZZA', rispondi: true, testo: 'ok' }, { type: 'POSTA_BOZZA', a: 'luca@example.org', oggetto: 'Hi', testo: 'Hello' }]) {
    const r = await esegui(app, a);
    dico(`i ${JSON.stringify(a)}`, { ex: r.executed, err: r.output && r.output.errore, d: r.output?.destinatari, ms: r.ms });
  }
  dico('i inviati', await g.evaluate(() => window.__inviati));
});

test('k: posta vuota', async ({ app, openTab, testServer }) => {
  test.setTimeout(180_000);
  await apri(app, openTab, testServer, { posta: [], inviati: [] });
  const r = await esegui(app, { type: 'POSTA_ELENCO' });
  dico('k elenco', { ex: r.executed, out: r.output, ms: r.ms });
  const c = await esegui(app, { type: 'POSTA_CERCA', query: 'ciao' });
  dico('k cerca', { ex: c.executed, out: c.output, ms: c.ms });
});

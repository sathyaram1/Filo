// #1596 — tre pagine lette nello stesso turno che insieme non stanno nella finestra del modello: Filo ne tiene quante
// ci stanno, dice in chat quali ha lasciato fuori e risponde; chiedendolo le rilegge; se non basta, l'errore dice cosa fare.
// Il modello è finto e rifiuta come OpenRouter oltre una soglia di caratteri; il server di prova sta su 127.0.0.1.

import { test, expect } from './fixtures/electron.mjs';
import { modelloConFinestra } from './helpers/modelloConFinestra.mjs';
import { idDellaRichiesta } from './helpers/chatFinta.mjs';

const NEWTAB = 'filo://newtab/';
const URL_RE = 'http://127\\.0\\.0\\.1:\\d+/\\d+';
const MARCHI = ['ALFA', 'BETA', 'GAMMA'];
// Il posto, in caratteri, oltre istruzioni, strumenti e tetto della risposta: una pagina intera e un pezzo dell'altra.
// La finestra si misura sulla prima richiesta della chat: con 72.000 token fissi bastavano cinque strumenti nuovi (#2276).
const POSTO = 64000;

// Una pagina da circa 60.000 token: il marchio sta in cima, dentro il primo pezzo che Filo legge.
function paginaEnorme(nome) {
  const riga = `Paragrafo della pagina ${nome} con dati, prezzi e orari da leggere con calma prima di rispondere. `;
  const corpo = Array.from({ length: 2200 }, (_, i) => `<p>${i}. ${riga}</p>`).join('\n');
  return `<!doctype html><html lang="it"><head><title>Guida ${nome}</title></head><body><main><article>
<h1>Guida ${nome}</h1><p>MARCHIO_${nome}: il dato che serve sta qui.</p>
${corpo}
</article></main></body></html>`;
}

const modello = (app, opzioni) => modelloConFinestra(app, { ...opzioni, marchi: MARCHI });

async function preparaPagine(app, testServer) {
  const urls = MARCHI.map((x) => testServer.html(paginaEnorme(x)));
  await app.evaluate((_e, results) => {
    globalThis.SN_WEB_SEARCH.search = async () => ({ ok: true, provider: 'stub', results });
    globalThis.SN_LETTURA_PAGINE._cache.clear();
    // Lo scaricatore vero rifiuta 127.0.0.1.
    globalThis.SN_LETTURA_PAGINE._dip.scarica = async (url, opts) => fetch(url, opts);
  }, urls.map((url, i) => ({ title: `Guida ${MARCHI[i]}`, url, snippet: 'Una guida lunghissima.' })));
  return urls;
}

const RICERCA_E_TRE_PAGINE = [
  { strumenti: [{ nome: 'CERCA_WEB', args: { query: 'guide' } }] },
  { strumenti: [0, 1, 2].map((indice) => ({ nome: 'LEGGI_PAGINA', urlDa: URL_RE, indice })) },
  { finale: 'RISPOSTA PRONTA' },
];

async function chiedi(page, testo) {
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
}

for (const caso of [
  { nome: 'senza la finestra nota, il rifiuto del fornitore', listino: false, rifiuti: (n) => expect(n).toBeGreaterThan(0) },
  { nome: 'senza le misure nel rifiuto, a metà per volta', listino: false, misure: false, rifiuti: (n) => expect(n).toBeGreaterThan(0) },
  { nome: 'con la finestra nota dal listino, prima di mandare', listino: true, rifiuti: (n) => expect(n).toBe(0) },
  // Il testo ci starebbe, col tetto della risposta no: Anthropic lo dice con «ingresso + tetto > finestra».
  { nome: 'Anthropic, ingresso più tetto oltre la finestra', listino: false, anthropic: true, rifiuti: (n) => expect(n).toBeGreaterThan(0) },
  { nome: 'Anthropic, finestra nota ma testo contato più pesante', listino: true, anthropic: true, pesante: true, rifiuti: (n) => expect(n).toBeGreaterThan(0) },
]) {
  test(`tre pagine enormi nello stesso turno (${caso.nome}): la risposta arriva con la prima pagina e in chat c'è l'avviso delle altre`, ({ app, openTab, testServer }) => trePagineEnormi({ app, openTab, testServer }, caso));
}

// #1596.3 — il rifiuto scritto da un fornitore in un'altra forma: Together, che prima passava per il tetto della risposta,
// e Gemini, che conta il solo ingresso.
test('tre pagine enormi nello stesso turno, rifiutate da Together con «inputs tokens + max_new_tokens»: la risposta arriva con l\'avviso, non col messaggio sul tetto', ({ app, openTab, testServer }) => (
  trePagineEnormi({ app, openTab, testServer }, { listino: false, forma: 'together', rifiuti: (n) => expect(n).toBeGreaterThan(0) })));
test('tre pagine enormi nello stesso turno, rifiutate da Gemini con «input token count exceeds»: la risposta arriva con l\'avviso, non con l\'errore generico', ({ app, openTab, testServer }) => (
  trePagineEnormi({ app, openTab, testServer }, { listino: false, forma: 'gemini', rifiuti: (n) => expect(n).toBeGreaterThan(0) })));

async function trePagineEnormi({ app, openTab, testServer }, caso) {
  { // eslint-disable-line no-lone-blocks -- il corpo era quello del test nel ciclo: resta com'era
    test.setTimeout(120_000);
    const page = await openTab(NEWTAB);
    const urls = await preparaPagine(app, testServer);
    await modello(app, {
      posto: POSTO, listino: caso.listino, misure: caso.misure !== false, anthropic: !!caso.anthropic, forma: caso.forma || '', pesante: !!caso.pesante, piani: RICERCA_E_TRE_PAGINE,
    });

    await chiedi(page, 'confronta le tre guide che trovi');

    const bolla = page.locator('.dash-bubble-filo', { hasText: 'RISPOSTA PRONTA' });
    await expect(bolla).toBeVisible({ timeout: 40_000 });
    await expect(bolla).toContainText('ho lasciato fuori');
    // Né l'errore generico né quello sul tetto della risposta.
    await expect(page.locator('.dash-bubble-filo', { hasText: /altro modello|regge risposte lunghe|tetto di/ })).toHaveCount(0);
    // La prima pagina chiesta il modello l'ha davanti intera; la terza no.
    await expect(bolla).toContainText('visti: ALFA');
    await expect(bolla).not.toContainText('GAMMA');
    // L'avviso è nella bolla, coi siti, e dice che si possono rileggere.
    await expect(bolla).toContainText('Il modello non riusciva a leggere tutto insieme');
    await expect(bolla).toContainText(/chiedimi di rileggerl[ae]/);
    await expect(bolla).toContainText('127.0.0.1');
    expect(await app.evaluate(() => globalThis.__listinoPrimaDellaChat), 'il listino letto prima della prima richiesta non sa la finestra').toBe(false);
    caso.rifiuti(await app.evaluate(() => globalThis.__rifiutate));

    // Al modello le pagine tolte arrivano come rimando: titolo e indirizzo, nessun testo inventabile.
    const ultima = (await app.evaluate(() => globalThis.__accettate)).pop();
    expect(ultima).toContain('lasciata fuori');
    expect(ultima).toContain('Titolo: Guida GAMMA');
    expect(ultima).toContain(`Indirizzo: ${urls[2]}`);
    expect(ultima).not.toContain('MARCHIO_GAMMA');
  }
}

test('le pagine lasciate fuori si rileggono chiedendolo, e la pagina riletta arriva al modello', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  const page = await openTab(NEWTAB);
  await preparaPagine(app, testServer);
  await modello(app, {
    posto: POSTO,
    piani: [
      ...RICERCA_E_TRE_PAGINE,
      // Turno dopo: l'indirizzo lo prende dal rimando che ha davanti, come farebbe il modello.
      { strumenti: [{ nome: 'LEGGI_PAGINA', gruppoDa: `lasciata fuori[\\s\\S]*?Titolo: Guida GAMMA[\\s\\S]*?Indirizzo: (${URL_RE})` }] },
      { finale: 'RILETTA' },
    ],
  });
  await chiedi(page, 'confronta le tre guide che trovi');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'RISPOSTA PRONTA' })).toBeVisible({ timeout: 40_000 });

  await chiedi(page, 'rileggi la guida GAMMA che hai lasciato fuori');
  const riletta = page.locator('.dash-bubble-filo', { hasText: 'RILETTA' });
  await expect(riletta).toBeVisible({ timeout: 40_000 });
  await expect(riletta).toContainText(/visti: [^)]*GAMMA/);
  // Riletta, la pagina è davanti al modello per intero: niente avviso su di lei.
  await expect(riletta).not.toContainText('non riusciva a leggere');
});

// #2796.4 — un modello che ripete lo stesso id a ogni giro: le pagine dei giri prima, accorciate per far posto, tornano
// al modello col suo id, in quel turno e al messaggio dopo; un esito senza la sua chiamata, molti fornitori lo rifiutano.
test('pagine lette una per giro con lo stesso id: quelle accorciate rispondono all\'id del modello, anche al messaggio dopo', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  const page = await openTab(NEWTAB);
  await preparaPagine(app, testServer);
  const conId = (strumenti) => ({ strumenti: strumenti.map((s) => ({ ...s, id: 'p1' })) });
  await modello(app, {
    posto: POSTO,
    listino: true,
    piani: [
      conId([{ nome: 'CERCA_WEB', args: { query: 'guide' } }]),
      ...[0, 1, 2].map((indice) => conId([{ nome: 'LEGGI_PAGINA', urlDa: URL_RE, indice }])),
      { finale: 'RISPOSTA PRONTA' },
      { finale: 'SECONDA RISPOSTA' },
    ],
  });
  await chiedi(page, 'confronta le tre guide che trovi');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'RISPOSTA PRONTA' })).toBeVisible({ timeout: 40_000 });
  await chiedi(page, 'quale delle tre è la più chiara?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'SECONDA RISPOSTA' })).toBeVisible({ timeout: 40_000 });

  const richieste = await app.evaluate(() => globalThis.__accettateMessaggi);
  expect(richieste.length, 'quattro giri, la risposta e il messaggio dopo').toBe(6);
  for (const [k, quando] of [[4, 'a fine turno'], [5, 'al messaggio dopo']]) {
    const { chiesti, risposti, senzaChiamata } = idDellaRichiesta(richieste[k]);
    expect(chiesti, quando).toEqual(['p1', 'p1', 'p1', 'p1']);
    expect(risposti, `${quando}: ogni esito risponde all'id scritto dal modello`).toEqual(['p1', 'p1', 'p1', 'p1']);
    expect(senzaChiamata, quando).toEqual([]);
    // La seconda pagina, letta al terzo giro, è stata riscritta per far posto alla terza.
    const esiti = richieste[k].filter((m) => m.role === 'tool').map((m) => String(m.content || ''));
    expect(esiti[2], quando).toContain('Titolo: Guida BETA');
    expect(esiti[2], quando).toMatch(/non stava nella memoria del modello|lasciata fuori/);
  }
});

test('se il fornitore rifiuta anche dopo aver accorciato tutto, l\'errore dice cosa fare e non manda a cambiare modello', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await openTab(NEWTAB);
  await preparaPagine(app, testServer);
  // Nessuna richiesta ci sta, nemmeno la prima: nessuna pagina letta, e la frase non chiede di leggerne meno (#1596.1).
  await modello(app, { finestra: 20000, piani: RICERCA_E_TRE_PAGINE });
  await chiedi(page, 'confronta le tre guide che trovi');
  const errore = page.locator('.dash-bubble-filo', { hasText: 'più testo di quanto il modello riesca' });
  await expect(errore).toBeVisible({ timeout: 40_000 });
  await expect(errore).toContainText('accorcia il messaggio');
  await expect(errore).not.toContainText('meno pagine');
  await expect(errore).toContainText('chat nuova');
  await expect(errore).not.toContainText(/altro modello|Modelli predefiniti/);
  // «Riprova» manderebbe la stessa richiesta contro lo stesso limite: la chat nuova che la frase consiglia è un tasto,
  // e il messaggio torna nel campo da accorciare o mandare.
  await errore.locator('button', { hasText: 'Chat nuova' }).click();
  await expect(page.locator('#input')).toHaveValue('confronta le tre guide che trovi');
  await expect(page.locator('#input')).toBeFocused();
  await modello(app, { finestra: 200000, piani: [{ finale: 'RISPOSTA_NELLA_NUOVA' }] });
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-filo', { hasText: 'RISPOSTA_NELLA_NUOVA' })).toBeVisible({ timeout: 40_000 });
});

test('una pagina sola più grande del posto rimasto: il modello ne ha davanti l\'inizio, e lo stesso quando la si rilegge', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await openTab(NEWTAB);
  const [url] = await preparaPagine(app, testServer);
  const leggi = { strumenti: [{ nome: 'LEGGI_PAGINA', args: { url } }] };
  // Posto per due terzi della pagina: il taglio dopo il rifiuto ne lascia la parte che ci sta, non solo il rimando.
  await modello(app, { posto: 20000, piani: [leggi, { finale: 'LETTURA_UNO' }, leggi, { finale: 'LETTURA_DUE' }] });
  await chiedi(page, `leggimi ${url}`);
  const prima = page.locator('.dash-bubble-filo', { hasText: 'LETTURA_UNO' });
  await expect(prima).toBeVisible({ timeout: 40_000 });
  await expect(prima).toContainText('visti: ALFA');
  await expect(prima).toContainText('ho tenuto solo l\'inizio');
  await chiedi(page, 'rileggila');
  const seconda = page.locator('.dash-bubble-filo', { hasText: 'LETTURA_DUE' });
  await expect(seconda).toBeVisible({ timeout: 40_000 });
  await expect(seconda).toContainText('visti: ALFA');
});

// #1596.5 — una pagina sola letta in tre pezzi, con posto per un pezzo e mezzo: la frase parla di una pagina letta in
// parte, non di «2 pagine» lasciate fuori.
test('una pagina lunga letta a pezzi: l\'avviso conta una pagina tenuta in parte, non i pezzi', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await openTab(NEWTAB);
  const [url] = await preparaPagine(app, testServer);
  // Il seguito che il modello ha davanti per ultimo, come farebbe lui.
  const seguito = { strumenti: [{ nome: 'LEGGI_PAGINA', args: { url }, daDa: 'con lo stesso url e da: (\\d+)(?![\\s\\S]*con lo stesso url e da: \\d+)' }] };
  await modello(app, { posto: 45000, piani: [{ strumenti: [{ nome: 'LEGGI_PAGINA', args: { url } }] }, seguito, seguito, { finale: 'LETTA_A_PEZZI' }] });
  await chiedi(page, `leggimi tutta ${url}`);
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'LETTA_A_PEZZI' });
  await expect(bolla).toBeVisible({ timeout: 60_000 });
  expect(await app.evaluate(() => globalThis.__rifiutate), 'i pezzi insieme non stavano nella finestra').toBeGreaterThan(0);
  const da = (await app.evaluate(() => globalThis.__accettateMessaggi)).flat().filter((m) => m.role === 'assistant')
    .flatMap((m) => (m.tool_calls || []).map((c) => JSON.parse(c.function.arguments).da || 0));
  expect(new Set(da).size, 'tre pezzi diversi della stessa pagina').toBe(3);
  await expect(bolla).toContainText('di una pagina (127.0.0.1) ho tenuto solo una parte');
  await expect(bolla).toContainText('Se ti serve, chiedimi di rileggerla.');
  await expect(bolla).not.toContainText('2 pagine');
  await expect(bolla).not.toContainText('un\'altra');
});

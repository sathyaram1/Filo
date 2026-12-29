// #3254 — cosa parte verso il modello quando giudica una scheda, cosa Filo ricorda e quando lo dimentica.
// Il giudizio e la scheda nascosta: tests/schede-pubblicitarie.spec.mjs.

import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { expect, chiudiApp, argomentiScala, aspettaFinestraDelleSchede } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { test, inVista, RETE, NEGOZIO, su, modello, domande, stato, aperte } from './helpers/schedeGiudicate.mjs';

test.use({ hostInPiu: [RETE, NEGOZIO] });

// Un motore di ricerca: ripete quello che si è cercato nel titolo e dentro il campo, come fanno quasi tutti.
async function motore(meta, metodo) {
  const s = createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      const q = new URL(req.url, 'http://x').searchParams.get('q') || new URLSearchParams(corpo).get('q');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(q ? `<title>${q} - Cerca</title><button id="b" style="width:200px;height:60px" onclick="window.open('${meta}')">Vedi offerta</button>`
        : `<title>Cerca</title><form method="${metodo}"><input id="q" name="q"><button>Vai</button></form>`);
    });
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  return { url: `http://sito-pubblico.test:${s.address().port}/`, chiudi: () => { s.closeAllConnections?.(); return new Promise((ok) => s.close(ok)); } };
}
const laDomanda = async (app) => {
  await expect.poll(async () => (await domande(app)).length, { timeout: 8000 }).toBe(1);
  const [d] = await domande(app);
  expect(d).toContain(NEGOZIO);
  expect(d).not.toMatch(/\bmal\b|testa/i);
  return d;
};

for (const [nome, metodo] of [['e l\'indirizzo la dice', 'get'], ['e l\'indirizzo non la dice', 'post']]) {
  test(`la ricerca ripetuta nel titolo dei risultati non arriva al modello: ${nome}`, async ({ app, openTab, testServer }) => {
    await modello(app, 'voluta');
    const sito = await motore(su(testServer.html('<title>META</title>'), NEGOZIO), metodo);
    try {
      const page = await openTab(sito.url);
      await page.fill('#q', 'mal di testa');
      await page.press('#q', 'Enter');
      await page.waitForSelector('#b');
      await inVista(app, page.url());
      await page.click('#b');
      expect(await laDomanda(app)).toContain('Titolo della pagina: … - Cerca');
    } finally { await sito.chiudi(); }
  });
}

const RIPETE = {
  'nel suggerimento cliccato': "s.textContent='Cerca «'+q.value+'»'",
  'nel suggerimento, a campo già svuotato': "if(q.value){s.textContent='Cerca «'+q.value+'»';clearTimeout(window.t);window.t=setTimeout(function(){q.value=''},300)}",
  'nel suggerimento che completa la parola': "s.textContent='Cerca «'+q.value+'ta e collo»'",
};
for (const [nome, js] of Object.entries(RIPETE)) {
  test(`quello che si scrive e la pagina ripete non arriva al modello: ${nome}`, async ({ app, openTab, testServer }) => {
    await modello(app, 'voluta');
    const meta = su(testServer.html('<title>META</title>'), NEGOZIO);
    const page = await openTab(testServer.html(`<title>Cerca</title><input id="q"><div id="s" style="cursor:pointer;height:40px;width:300px"></div><script>
      var q=document.getElementById('q'),s=document.getElementById('s');q.oninput=function(){${js}};s.onclick=function(){window.open('${meta}')}</script>`, { pubblico: true }));
    await page.click('#q');
    await page.keyboard.type(nome.includes('completa') ? 'mal di tes' : 'mal di testa', { delay: 20 });
    if (nome.includes('svuotato')) await expect(page.locator('#q')).toHaveValue('', { timeout: 5000 });
    await page.click('#s');
    expect(await laDomanda(app)).toContain('un clic su un pulsante: «Cerca «…');
  });
}

const DUE_SITI = (mete) => `<title>Pagina</title><button id="b" style="width:200px;height:60px">apri</button><script>var mete=${JSON.stringify(mete)};
  document.getElementById('b').onclick=function(){window.open(mete.shift())}</script>`;
const ricordate = (app) => app.evaluate(async () => {
  const r = await globalThis.SN_STORAGE.getRaw('sn_schede_giudizi', null);
  return Object.keys((r && r.coppie) || {}).map((k) => k.split('\t')[1]).sort();
});
async function giudicaDueSiti({ app, openTab, testServer }) {
  await modello(app, 'voluta');
  const mete = [NEGOZIO, RETE].map((h) => su(testServer.html('<title>META</title>'), h));
  const page = await openTab(testServer.html(DUE_SITI(mete), { pubblico: true }));
  for (const meta of mete) {
    await app.evaluate(({ BrowserWindow }, u) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      tm.activate(tm.tabs.find((t) => t.view.webContents.getURL() === u).id);
    }, page.url());
    await page.waitForTimeout(1000);
    await page.click('#b');
    await expect.poll(() => aperte(app, meta), { timeout: 8000 }).toBe(1);
  }
  await expect.poll(() => ricordate(app), { timeout: 8000, message: 'le coppie stanno sul disco' }).toEqual([NEGOZIO, RETE]);
}

test('«Cancella cronologia» cancella anche le coppie di siti giudicate', async ({ app, openTab, testServer }) => {
  await giudicaDueSiti({ app, openTab, testServer });
  const cronologia = await openTab('filo://history/history.html');
  await expect(cronologia.locator('#clear')).toBeVisible();
  // La conferma la dà la prova: qui conta il cammino dal tasto alle coppie.
  await cronologia.evaluate(() => { window.SN_CONFIRM_UI.confirm = async () => true; });
  await cronologia.click('#clear');
  await expect.poll(() => ricordate(app), { timeout: 10_000 }).toEqual([]);
});

test('cancellando le pagine visitate di un sito si cancellano le sue coppie e non le altre', async ({ app, openTab, testServer }) => {
  await giudicaDueSiti({ app, openTab, testServer });
  await app.evaluate((_e, sito) => globalThis.SN_IL_FILO.cancellaPagine({ da: null, a: null, sito }), NEGOZIO);
  await expect.poll(() => ricordate(app), { timeout: 10_000 }).toEqual([RETE]);
});

test('spento, il riconoscimento resta spento quando Filo si riapre', async ({ app, testServer }) => {
  test.setTimeout(120_000);
  await app.evaluate(async () => {
    await globalThis.__filoHandlers.applySettingsUpdate({ schedePagine: { giudizio: false } });
    globalThis.__filoStorage.flushSync();
  });
  const env = { ...await app.evaluate(() => ({ ...process.env })), NODE_ENV: 'test' };
  await chiudiApp(app);

  const dopo = await electron.launch({
    args: [...argomentiScala, `--host-resolver-rules=MAP sito-pubblico.test 127.0.0.1, MAP ${NEGOZIO} 127.0.0.1`, '.'],
    cwd: resolve(import.meta.dirname, '..'),
    env,
  });
  try {
    await aspettaFinestraDelleSchede(dopo);
    await modello(dopo, 'pubblicita');
    const meta = su(testServer.html('<title>META</title>'), NEGOZIO);
    const url = testServer.html(`<title>Pagina</title><button id="b" style="width:200px;height:60px" onclick="window.open('${meta}')">apri</button>`, { pubblico: true });
    await dopo.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u); }, url);
    await expect.poll(() => dopo.windows().some((w) => w.url() === url), { timeout: 15_000 }).toBe(true);
    await inVista(dopo, url);
    await dopo.windows().find((w) => w.url() === url).click('#b');
    await expect.poll(() => stato(dopo), { timeout: 8000 }).toMatchObject({ davanti: meta, maiNascoste: 0 });
    expect(await domande(dopo)).toEqual([]);
  } finally { await chiudiApp(dopo); }
});

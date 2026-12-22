// Esplorazione delle scene. Si divide in prove col numero prima del verdetto.
import { test, expect } from '../../fixtures/electron.mjs';

const quanti = (app) => app.evaluate(async () => {
  const rq = process.mainModule.require;
  const T = rq(rq('node:path').join(process.cwd(), 'src/main/services/testoDeiCampi.js'));
  return (await T.stato()).campi;
});

// Una chat o un commento: Invio (o «Invia») manda. `bozza`: ms dopo cui il sito rimette la sua (-1 mai); `lento`: ms
// prima che il sito svuoti; `dopo`: 'svuota' | 'rimonta' | 'chiude' (il riquadro sparisce, si riapre col pulsante).
const pagina = ({ bozza = -1, lento = 0, dopo = 'svuota', modo = 'sostituisce', chiusa = false } = {}) => `<!doctype html><html><head><title>Chat</title></head>
<body style="margin:0;padding:24px;font-family:sans-serif"><h2>Il post del giorno sulle torte di mele</h2>
<button id="apri">Commenta</button><div id="qui"></div><button id="invia">Invia</button><ul id="mandati"></ul><p id="vuoto" style="height:200px">Testo della pagina</p>
<script>
  const qui = document.getElementById('qui');
  const ed = () => document.getElementById('box');
  function salva() { if (${bozza} >= 0) localStorage.setItem('bozza', ed().innerText.trim()); }
  function monta() {
    const b = document.createElement('div');
    b.id = 'box'; b.contentEditable = 'true'; b.setAttribute('role', 'textbox'); b.setAttribute('aria-label', 'Scrivi un commento');
    b.style = 'width:420px;min-height:60px;border:1px solid #999';
    b.addEventListener('input', salva);
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); invia(); } });
    qui.replaceChildren(b);
  }
  function invia() {
    const t = ed().innerText.trim();
    if (!t) return;
    localStorage.removeItem('bozza');
    setTimeout(() => {
      const li = document.createElement('li'); li.textContent = t; document.getElementById('mandati').append(li);
      if (${JSON.stringify(dopo)} === 'svuota') ed().textContent = '';
      else if (${JSON.stringify(dopo)} === 'rimonta') monta();
      else qui.replaceChildren();
    }, ${lento});
  }
  document.getElementById('invia').onclick = invia;
  document.getElementById('apri').onclick = () => { if (!ed()) monta(); ed().focus(); };
  if (!${chiusa}) monta();
  const b0 = localStorage.getItem('bozza');
  if (b0 && ${bozza} >= 0) setTimeout(() => { ed().textContent = ${JSON.stringify(modo)} === 'aggiunge' && ed().innerText.trim() ? ed().innerText.trim() + '\\n' + b0 : b0; }, ${bozza});
</script></body></html>`;

const testo = (page) => page.evaluate(() => { const b = document.getElementById('box'); return b ? b.innerText.replace(/\n+/g, '\n').trim() : null; });
async function ricarica(page) {
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
}
async function scrive(page, app, t) {
  await page.locator('#box').click();
  await page.keyboard.type(t);
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
}

test.describe.configure({ mode: 'parallel' });

for (const ms of [0, 900]) {
  test(`S1 bozza del sito a ${ms} ms, inviata con Invio senza ritocchi: non torna`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, pagina({ bozza: ms }));
    await scrive(page, app, 'ci vediamo alle otto');
    await ricarica(page);
    await expect.poll(() => testo(page), { timeout: 8000 }).toBe('ci vediamo alle otto');
    await page.waitForTimeout(3000);
    await page.locator('#box').click();
    await page.keyboard.press('Enter');
    await expect(page.locator('#mandati li')).toHaveText('ci vediamo alle otto');
    await page.waitForTimeout(700);
    await page.locator('#box').click();
    await page.waitForTimeout(5000);
    const subito = await testo(page);
    const disco = await quanti(app);
    await ricarica(page);
    await page.waitForTimeout(4500);
    expect({ subito, disco, ricaricata: await testo(page) }).toEqual({ subito: '', disco: 0, ricaricata: '' });
  });
}

test('S2 rimesso da Filo, inviato, il sito conferma dopo 2,5 s: non torna', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina({ lento: 2500 }));
  await scrive(page, app, 'bella ricetta');
  await ricarica(page);
  await expect.poll(() => testo(page), { timeout: 8000 }).toBe('bella ricetta');
  await page.waitForTimeout(1000);
  await page.locator('#invia').click();
  await expect(page.locator('#mandati li')).toHaveText('bella ricetta');
  await page.waitForTimeout(5000);
  expect({ t: await testo(page), disco: await quanti(app) }).toEqual({ t: '', disco: 0 });
});

test('S3a scritto, inviato, editor rimontato, ricarica: non torna', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina({ dopo: 'rimonta' }));
  await scrive(page, app, 'bella ricetta');
  await page.keyboard.press('Enter');
  await expect(page.locator('#mandati li')).toHaveText('bella ricetta');
  await page.waitForTimeout(2500);
  const disco = await quanti(app);
  await ricarica(page);
  await page.waitForTimeout(4500);
  expect({ t: await testo(page), disco }).toEqual({ t: '', disco: 0 });
});

test('S3b rimesso, inviato, editor rimontato: non torna', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina({ dopo: 'rimonta' }));
  await scrive(page, app, 'bella ricetta');
  await ricarica(page);
  await expect.poll(() => testo(page), { timeout: 8000 }).toBe('bella ricetta');
  await page.waitForTimeout(1000);
  await page.locator('#invia').click();
  await expect(page.locator('#mandati li')).toHaveText('bella ricetta');
  await page.waitForTimeout(5000);
  expect({ t: await testo(page), disco: await quanti(app) }).toEqual({ t: '', disco: 0 });
});

test('S4 riquadro che si chiude all\'invio: riaperto dopo la ricarica è vuoto', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina({ dopo: 'chiude', chiusa: true, lento: 300 }));
  await page.locator('#apri').click();
  await scrive(page, app, 'bella ricetta');
  await page.locator('#invia').click();
  await expect(page.locator('#mandati li')).toHaveText('bella ricetta');
  await page.waitForTimeout(2500);
  const disco = await quanti(app);
  await ricarica(page);
  await page.locator('#apri').click();
  await page.waitForTimeout(4500);
  expect({ t: await testo(page), disco }).toEqual({ t: '', disco: 0 });
});

test('S4b stesso riquadro, chiuso senza inviare: torna', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina({ dopo: 'chiude', chiusa: true }));
  await page.locator('#apri').click();
  await scrive(page, app, 'bella ricetta');
  await ricarica(page);
  await page.locator('#apri').click();
  await expect.poll(() => testo(page), { timeout: 8000 }).toBe('bella ricetta');
});

test('S5 bozza del sito tardi, più lunga, che contiene il testo di Filo: resta intera', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina({ bozza: 5000 }));
  await scrive(page, app, 'Ciao Marta');
  await page.evaluate(() => localStorage.setItem('bozza', 'Ciao Marta, ci vediamo alle otto da te'));
  await ricarica(page);
  await expect.poll(() => testo(page), { timeout: 4800 }).toBe('Ciao Marta');
  await page.waitForTimeout(6000);
  expect(await testo(page)).toBe('Ciao Marta, ci vediamo alle otto da te');
});

test('S6 bozza tardi accanto, un clic altrove un attimo prima: Filo toglie la sua', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina({ bozza: 5500, modo: 'aggiunge' }));
  await scrive(page, app, 'testo di Filo');
  await page.evaluate(() => localStorage.setItem('bozza', 'bozza del sito'));
  await ricarica(page);
  const t0 = await page.evaluate(() => performance.now());
  await expect.poll(() => testo(page), { timeout: 5000 }).toBe('testo di Filo');
  await page.waitForTimeout(Math.max(0, 4900 - t0 - await page.evaluate((x) => performance.now() - x, t0)));
  await page.locator('#vuoto').click();
  await page.waitForTimeout(5000);
  expect(await testo(page)).toBe('bozza del sito');
});

test('S7 tre commenti aperti sotto tre post: il testo si tiene', async ({ app, openTab, testServer }) => {
  const post = (t) => `<article><p>${t}</p><div><div class="c" contenteditable="true" aria-label="Scrivi un commento" style="width:400px;min-height:40px;border:1px solid #999"></div></div></article>`;
  const page = await testServer.openReady(openTab, `<!doctype html><body style="padding:24px">${post('La ricetta della torta di mele della nonna Caterina')}${post('Domani il treno per Bologna parte alle sette dal binario tre')}${post('Il concerto in piazza è rimandato a sabato per la pioggia')}</body>`);
  await page.locator('.c >> nth=1').click();
  await page.keyboard.type('prendo quello dopo');
  await page.waitForTimeout(3000);
  expect(await quanti(app)).toBe(1);
});

test('S8 stessa pagina, conversazione aperta di serie diversa dopo la ricarica: il testo non va all\'altra', async ({ app, openTab, testServer }) => {
  const html = `<!doctype html><html><body style="padding:24px"><h2 id="chi"></h2><div id="msg"></div>
  <div id="box" contenteditable="true" role="textbox" aria-label="Scrivi un messaggio" style="width:420px;min-height:60px;border:1px solid #999"></div>
  <script>const c = localStorage.getItem('ultima') || 'Anna'; document.getElementById('chi').textContent = c;
  document.getElementById('msg').innerHTML = c === 'Anna' ? '<p>Allora stasera vieni a cena da noi oppure rimandiamo a domani</p>' : '<p>Buongiorno, il preventivo per la caldaia è pronto, lo mando al vostro ufficio</p>';</script></body></html>`;
  const page = await testServer.openReady(openTab, html);
  await scrive(page, app, 'Anna, ti amo');
  await page.evaluate(() => localStorage.setItem('ultima', 'Ufficio'));
  await ricarica(page);
  await page.waitForTimeout(5000);
  expect(await testo(page)).toBe('');
});

test('S9 un sito che fa un allegato di un incolla lungo: il testo non arriva due volte', async ({ app, openTab, testServer }) => {
  const html = `<!doctype html><html><body style="padding:24px"><div id="all"></div>
  <div id="box" contenteditable="true" role="textbox" aria-label="Scrivi un messaggio" style="width:420px;min-height:60px;border:1px solid #999"></div>
  <script>document.getElementById('box').addEventListener('paste', (e) => { const t = e.clipboardData.getData('text/plain'); if (t.length < 2000) return; e.preventDefault(); const d = document.createElement('div'); d.className = 'allegato'; d.textContent = 'Testo incollato, ' + t.length; document.getElementById('all').append(d); });</script></body></html>`;
  const page = await testServer.openReady(openTab, html);
  await page.locator('#box').click();
  await page.keyboard.insertText('una frase lunga del messaggio '.repeat(100));
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await ricarica(page);
  await page.waitForTimeout(5000);
  expect({ allegati: await page.locator('.allegato').count(), scritto: (await testo(page)).length > 0 }).toEqual({ allegati: 0, scritto: true });
});

test('S10 pagina aperta su un\'ancora: il commento si tiene', async ({ app, openTab, testServer }) => {
  const url = testServer.html(pagina());
  const page = await openTab(`${url}#commenti`);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await page.locator('#box').click();
  await page.keyboard.type('bella ricetta');
  await page.waitForTimeout(3000);
  expect(await quanti(app)).toBe(1);
});

test('S11 chi scrive in un\'altra casella non perde tasti né fuoco', async ({ app, openTab, testServer }) => {
  const html = `<!doctype html><html><body style="padding:24px"><input id="nome" aria-label="Nome" style="width:300px"><div id="box" contenteditable="true" role="textbox" aria-label="Scrivi un messaggio" style="width:420px;min-height:60px;border:1px solid #999"></div></body></html>`;
  const page = await testServer.openReady(openTab, html);
  await scrive(page, app, 'messaggio tenuto');
  await ricarica(page);
  await page.locator('#nome').click();
  await page.keyboard.type('Maria Antonietta di Borbone e Lorena', { delay: 120 });
  expect(await page.locator('#nome').inputValue()).toBe('Maria Antonietta di Borbone e Lorena');
  expect(await page.evaluate(() => document.activeElement.id)).toBe('nome');
  await page.locator('#nome').evaluate((el) => el.blur());
  await expect.poll(() => testo(page), { timeout: 6000 }).toBe('messaggio tenuto');
});

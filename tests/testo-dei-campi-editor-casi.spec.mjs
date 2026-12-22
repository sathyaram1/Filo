// #2378.2 — i casi del ritorno negli editor dei siti: cosa si conserva e cosa no, la bozza del sito che arriva tardi, chi
// sta scrivendo altrove, i riquadri incorporati, i testi lunghi, le conversazioni che non stanno nell'indirizzo.
import { test, expect } from './fixtures/electron.mjs';
import { EDITOR, finoA, pagina, quanti, ricarica, scrive, testo } from './helpers/editorDelSito.mjs';
import { nelMondoDelMenu } from './helpers/menuContestuale.mjs';
import { segniDi } from './helpers/segniDelCorrettore.mjs';

const html = (dentro) => `<!doctype html><html><body style="padding:24px">${dentro}</body></html>`;

test.describe.configure({ mode: 'parallel' });

test('il testo incollato senza battere altro si conserva, anche se l\'editor gestisce da sé l\'incolla', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, html(`${EDITOR()}<script>document.getElementById('box').addEventListener('paste', (e) => {
    e.preventDefault(); const p = document.createElement('p'); p.textContent = e.clipboardData.getData('text/plain'); e.currentTarget.replaceChildren(p); });</script>`));
  await app.evaluate(({ clipboard }) => clipboard.writeText('un paragrafo preparato altrove'));
  await page.locator('#box').click();
  await page.keyboard.press('Control+v');
  await expect.poll(() => testo(page)).toBe('un paragrafo preparato altrove');
  await expect.poll(() => quanti(app), { timeout: 6000 }).toBe(1);
});

test('una bozza del sito che continua il testo di Filo resta intera', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina({ bozza: 5000 }));
  await scrive(page, app, 'Ciao Marta');
  await page.evaluate(() => localStorage.setItem('bozza', 'Ciao Marta, ci vediamo alle otto da te'));
  await ricarica(page);
  await expect.poll(() => testo(page), { timeout: 4800 }).toBe('Ciao Marta');
  await page.waitForTimeout(6000);
  expect(await testo(page)).toBe('Ciao Marta, ci vediamo alle otto da te');
});

test('un clic sul testo della pagina non è scrivere: la bozza del sito che arriva subito dopo fa ritirare Filo', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina({ bozza: 5500, modo: 'aggiunge' }));
  await scrive(page, app, 'testo di Filo');
  await page.evaluate(() => localStorage.setItem('bozza', 'bozza del sito'));
  await ricarica(page);
  await expect.poll(() => testo(page), { timeout: 5000 }).toBe('testo di Filo');
  await finoA(page, 4900);
  await page.locator('#vuoto').click();
  await expect.poll(() => testo(page), { timeout: 4000 }).toContain('bozza del sito');
  await page.waitForTimeout(3500);
  expect(await testo(page)).toBe('bozza del sito');
});

// La conversazione non sta nell'indirizzo: alla ricarica il sito apre l'ultima attiva.
test('su un sito che non dice con chi si parla il testo torna solo nella sua conversazione, anche con messaggi nuovi', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, html(`<h2 id="chi"></h2><div id="msg"></div>${EDITOR('id="box" aria-label="Scrivi un messaggio"')}
    <script>const c = localStorage.getItem('ultima') || 'Anna'; document.getElementById('chi').textContent = c;
    document.getElementById('msg').innerHTML = c === 'Ufficio' ? '<p>Buongiorno, il preventivo per la caldaia è pronto, lo mando al vostro ufficio</p>'
      : '<p>Allora stasera vieni a cena da noi oppure rimandiamo a domani</p>' + (localStorage.getItem('altri') || '');</script>`));
  await scrive(page, app, 'arrivo alle otto, un bacio');
  await page.evaluate(() => localStorage.setItem('ultima', 'Ufficio'));
  await ricarica(page);
  await expect(page.locator('#chi')).toHaveText('Ufficio');
  await page.waitForTimeout(4500);
  expect(await testo(page)).toBe('');
  await page.evaluate(() => {
    localStorage.setItem('ultima', 'Anna');
    localStorage.setItem('altri', '<p>Se passi dal forno prendi anche il pane integrale</p><p>E la zia ti cercava, chiamala quando puoi per favore</p>');
  });
  await ricarica(page);
  await expect.poll(() => testo(page), { timeout: 9000 }).toBe('arrivo alle otto, un bacio');
});

test('un commento fra altri aperti, o in una pagina aperta sul punto dei commenti, si conserva', async ({ app, openTab, testServer }) => {
  const post = (t) => `<article><p>${t}</p><div>${EDITOR('class="c" aria-label="Scrivi un commento"')}</div></article>`;
  const page = await testServer.openReady(openTab, html(post('La ricetta della torta di mele della nonna Caterina')
    + post('Domani il treno per Bologna parte alle sette dal binario tre') + post('Il concerto in piazza è rimandato a sabato per la pioggia')));
  await scrive(page, app, 'prendo quello dopo', '.c >> nth=1');
  await ricarica(page);
  await expect.poll(() => page.locator('.c').nth(1).innerText(), { timeout: 9000 }).toBe('prendo quello dopo');

  const ancora = await openTab(`${testServer.html(pagina())}#commenti`);
  await ancora.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await ancora.locator('#box').click();
  await ancora.keyboard.type('bella ricetta');
  await expect.poll(() => quanti(app), { timeout: 5000 }).toBe(2);
});

for (const [quando, monta] of [['già nella pagina', ''], ['costruito da uno script dopo il caricamento', 'setTimeout(monta, 1500)']]) {
  test(`in un riquadro incorporato il commento ricompare senza cliccarci dentro (editor ${quando})`, async ({ app, openTab, testServer }) => {
    const dentro = testServer.html(html(`<div id="qui"></div><script>const monta = () => { document.getElementById('qui').innerHTML = ${JSON.stringify(EDITOR())}; }; ${monta || 'monta()'};</script>`));
    const page = await testServer.openReady(openTab, html(`<p>Articolo</p><iframe id="f" src="${dentro.replace('127.0.0.1', 'localhost')}" style="width:600px;height:200px"></iframe>`));
    const box = page.frameLocator('#f').locator('#box');
    await box.click();
    await page.keyboard.type('commento nel riquadro');
    await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
    await ricarica(page);
    await expect.poll(() => box.innerText(), { timeout: 12000 }).toBe('commento nel riquadro');
    // Il riquadro non si è preso il fuoco della pagina.
    expect(await page.evaluate(() => document.activeElement.tagName)).toBe('BODY');
  });
}

// Come Slate: tiene il testo da sé, ferma ogni incolla, e senza il fuoco non scrive niente.
test('in un riquadro, un editor che senza il fuoco non prende l\'incolla resta vuoto e si riempie al clic, col sito che ha il testo', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html(html(`${EDITOR()}<script>const b = document.getElementById('box'); window.modello = '';
    b.addEventListener('beforeinput', (e) => { e.preventDefault(); if (e.data) { modello += e.data; b.textContent = modello; } });
    b.addEventListener('paste', (e) => { e.preventDefault(); if (document.activeElement !== b) return; modello += e.clipboardData.getData('text/plain'); b.textContent = modello; });</script>`));
  const page = await testServer.openReady(openTab, html(`<p>Articolo</p><iframe id="f" src="${dentro.replace('127.0.0.1', 'localhost')}" style="width:600px;height:200px"></iframe>`));
  const box = page.frameLocator('#f').locator('#box');
  const modello = () => box.evaluate(() => window.modello);
  await box.click();
  await page.keyboard.type('commento nel riquadro');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await ricarica(page);
  await page.waitForTimeout(5000);
  expect([await box.innerText(), await modello()]).toEqual(['', '']);
  await box.click();
  await expect.poll(modello, { timeout: 8000 }).toBe('commento nel riquadro');
  expect(await box.innerText()).toBe('commento nel riquadro');
});

test('un messaggio lungo torna intero, senza diventare un allegato', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, html(`<div id="all"></div>${EDITOR()}<script>document.getElementById('box').addEventListener('paste', (e) => {
    const t = e.clipboardData.getData('text/plain'); e.preventDefault();
    if (t.length < 2000) { document.execCommand('insertText', false, t); return; }
    const d = document.createElement('div'); d.className = 'allegato'; document.getElementById('all').append(d); });</script>`));
  const lungo = 'Una frase lunga del messaggio 😀 con <b>segni</b>. '.repeat(120).trim();
  await page.locator('#box').click();
  await page.keyboard.insertText(lungo);
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await ricarica(page);
  await expect.poll(async () => (await testo(page)).length, { timeout: 9000 }).toBeGreaterThan(2000);
  await page.waitForTimeout(500);
  expect((await testo(page)).replace(/\u00a0/g, ' ')).toBe(lungo);
  expect(await page.locator('.allegato').count()).toBe(0);
});

test('un editor che prende l\'incolla e scrive un attimo dopo non si ritrova il testo doppio', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, html(`${EDITOR()}<script>document.getElementById('box').addEventListener('paste', (e) => {
    e.preventDefault(); const t = e.clipboardData.getData('text/plain'); const b = e.currentTarget; setTimeout(() => { b.textContent += t; }, 250); });</script>`));
  await scrive(page, app, 'una volta sola');
  await ricarica(page);
  await expect.poll(() => testo(page), { timeout: 8000 }).toBe('una volta sola');
  await page.waitForTimeout(2000);
  expect(await testo(page)).toBe('una volta sola');
});

// Batte lettera per lettera nell'altro campo finché la pagina non ha `ms` di vita; torna quello che ha battuto.
async function scriveAltrove(page, ms) {
  let battuto = '';
  await page.locator('#altro').click();
  while (await page.evaluate(() => performance.now()) < ms) {
    const c = 'abcdefghij'[battuto.length % 10];
    await page.keyboard.type(c);
    battuto += c;
    await page.waitForTimeout(200);
  }
  return battuto;
}

test('mentre l\'utente scrive in un altro campo Filo aspetta, per rimettere il testo e per toglierlo', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina({ bozza: 11000, modo: 'aggiunge' }));
  await scrive(page, app, 'testo di Filo');
  await page.evaluate(() => localStorage.setItem('bozza', 'bozza del sito'));
  await ricarica(page);
  const primo = await scriveAltrove(page, 5500);
  expect(await testo(page)).toBe('');
  await expect(page.locator('#altro')).toHaveValue(primo);
  await page.locator('#vuoto').click();
  await expect.poll(() => testo(page), { timeout: 4000 }).toBe('testo di Filo');
  // La bozza del sito arriva mentre scrive di nuovo altrove.
  const secondo = await scriveAltrove(page, 13500);
  expect(await testo(page)).toMatch(/^testo di Filo\s+bozza del sito$/);
  await expect(page.locator('#altro')).toHaveValue(primo + secondo);
  await page.locator('#vuoto').click();
  await expect.poll(() => testo(page), { timeout: 5000 }).toBe('bozza del sito');
  await expect(page.locator('#altro')).toHaveValue(primo + secondo);
});

test('se il sito svuota l\'editor Filo riprova poche volte, e il testo resta sul disco', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, html(`${EDITOR()}<script>let volte = 0; if (localStorage.getItem('svuota')) new MutationObserver(() => {
    const b = document.getElementById('box'); if (!b.textContent) return; volte++; document.title = 'scritto ' + volte; setTimeout(() => { b.textContent = ''; }, 300); })
    .observe(document.getElementById('box'), { childList: true, subtree: true, characterData: true });</script>`));
  await scrive(page, app, 'il mio commento');
  await page.evaluate(() => localStorage.setItem('svuota', '1'));
  await ricarica(page);
  // Alla prima volta torna di nuovo; poi smette, invece di lottare col sito.
  await expect(page).toHaveTitle('scritto 2', { timeout: 12000 });
  await page.waitForTimeout(12000);
  const volte = Number((await page.title()).split(' ')[1]);
  await page.waitForTimeout(4000);
  expect(Number((await page.title()).split(' ')[1])).toBe(volte);
  expect(volte).toBeLessThanOrEqual(4);
  expect(await quanti(app)).toBe(1);
});

test('ricerca, modulo d\'accesso, numero di carta, codice segreto e riquadro di codice in un editor non si conservano', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, html(`
    <div role="search">${EDITOR('id="cerca" role="searchbox" aria-label="Cerca nel sito"')}</div>
    <form onsubmit="return false">${EDITOR('id="utente" aria-label="Nome utente"')}<input type="password" aria-label="Password"></form>
    ${EDITOR('id="carta" aria-label="Numero"')}${EDITOR('id="pin" aria-label="PIN"')}${EDITOR('id="sicurezza" data-placeholder="Codice di sicurezza"')}
    <pre>${EDITOR('id="codice" aria-label="Prova il codice"')}</pre>
    <p>Il codice di verifica te lo mando io stasera, va bene?</p>${EDITOR('id="risposta" aria-label="Rispondi"')}`));
  for (const [id, t] of [['cerca', 'torte di mele'], ['utente', 'mario rossi'], ['carta', '4111 1111 1111 1111'], ['pin', '48213'],
    ['sicurezza', '991'], ['codice', 'const x = 1;'], ['risposta', 'va benissimo']]) {
    await page.locator(`#${id}`).click();
    await page.keyboard.type(t);
    await page.waitForTimeout(600);
  }
  const tenuti = await app.evaluate(async () => {
    const rq = process.mainModule.require;
    return (await rq(rq('node:path').join(process.cwd(), 'src/main/services/testoDeiCampi.js')).elenco()).testi.map((t) => t.valore);
  });
  expect(tenuti).toEqual(['va benissimo']);
});

test('un testo tolto dalle Preferenze mentre l\'editor aspetta non ricompare', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina());
  await scrive(page, app, 'ci ho ripensato');
  await ricarica(page);
  await page.waitForTimeout(700);
  await app.evaluate(async () => {
    const rq = process.mainModule.require;
    const T = rq(rq('node:path').join(process.cwd(), 'src/main/services/testoDeiCampi.js'));
    const [t] = (await T.elenco()).testi;
    await T.togli(t.pagina, t.firma);
  });
  expect(await testo(page)).toBe('');
  await page.waitForTimeout(4000);
  expect(await testo(page)).toBe('');
});

test('il testo rimesso è dell\'utente anche per il correttore: le parole sbagliate hanno il segno', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({
    featureFlags: { spellcheck: true, spellcheckContext: false }, correttore: { modelloErrori: false, automatica: false },
  }));
  const page = await testServer.openReady(openTab, html(EDITOR('id="box" lang="it" aria-label="Scrivi un commento"', 'font:22px monospace')), { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
  await expect.poll(() => nelMondoDelMenu(app, page, 'globalThis.SN_DIZIONARIO.sbagliata("quseta")'), { timeout: 20_000 }).toBe(true);
  await scrive(page, app, 'guarda quseta foto');
  await ricarica(page);
  await page.locator('#box').click();
  await expect.poll(() => testo(page), { timeout: 8000 }).toBe('guarda quseta foto');
  await expect(segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: 'quseta' })).toHaveCount(1, { timeout: 6000 });
});

test('mentre Filo rimette il testo di una casella, quello evidenziato nella pagina resta evidenziato', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, html(`<p id="p">Una frase da copiare con calma</p><div id="qui"></div>
    <script>setTimeout(() => { document.getElementById('qui').innerHTML = '<textarea id="box" name="commento"></textarea>'; }, 2500);</script>`));
  await scrive(page, app, 'un commento');
  await ricarica(page);
  await page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.getElementById('p')); getSelection().removeAllRanges(); getSelection().addRange(r); });
  await expect(page.locator('#box')).toHaveValue('un commento', { timeout: 8000 });
  expect(await page.evaluate(() => String(getSelection()))).toBe('Una frase da copiare con calma');
});

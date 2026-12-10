// #2117 — il feedback porta da sé versione di Filo, di Electron e del sistema e gli ultimi errori del main e della pagina
// da cui parte, senza chiedere niente; il riquadro lo dice in una riga ripiegata che, aperta, mostra il testo che parte.
// Nella Gestione la bolla della segnalazione li porta ripiegati sotto il testo. Finta è solo la rete (la submit nel main).

import { test, expect } from './fixtures/electron.mjs';
import { nelMondoDiFilo, paginaDelloStrato } from './helpers/riquadri.mjs';
import { mkdirSync } from 'node:fs';

async function reteFinta(app) {
  await app.evaluate(() => {
    globalThis.__rete = { payload: [] };
    globalThis.SN_FEEDBACK.submit = async (p) => {
      globalThis.__rete.payload.push(p);
      return { id: `fb-${globalThis.__rete.payload.length}`, seq: 1, failed: [] };
    };
  });
}

// Esegue `codice` nel mondo isolato dello strato, dove vivono i content script del riquadro (come nelRiquadro in
// helpers/riquadri.mjs per i riquadri incorporati).
async function nelMondoDelloStrato(strato, codice) {
  const s = await strato.context().newCDPSession(strato);
  const contesti = [];
  s.on('Runtime.executionContextCreated', ({ context }) => contesti.push(context));
  await s.send('Runtime.enable');
  for (const c of contesti.filter((x) => x.auxData && x.auxData.type === 'isolated')) {
    const { result } = await s.send('Runtime.evaluate', {
      expression: `typeof SN_FEEDBACK_UI === 'object' ? { valore: (${codice}) } : null`, contextId: c.id, returnByValue: true,
    });
    if (result && result.value) return result.value.valore;
  }
  throw new Error('nessun mondo di Filo nello strato');
}

const PAGINA = (errore) => `<!doctype html><html><head><meta charset="utf-8"><title>Pagina rotta</title></head><body>
  <h1>Una pagina con un errore</h1><script>console.error(${JSON.stringify(errore)});</script></body></html>`;

test('dal riquadro sopra un sito partono versione ed errori del main e di quella pagina, e la riga li mostra', async ({ app, openTab, testServer }) => {
  mkdirSync('tests/.shots', { recursive: true });
  await reteFinta(app);
  const versione = await app.evaluate(({ app: a }) => a.getVersion());
  const altra = await testServer.openReady(openTab, PAGINA('errore di un’altra scheda'));
  await expect.poll(() => altra.title()).toBe('Pagina rotta');
  const page = await testServer.openReady(openTab, PAGINA('errore della pagina da cui scrivo'));
  await app.evaluate(() => console.error('[Filo] errore del processo principale di prova'));

  const t0 = Date.now();
  await nelMondoDiFilo(app, page, () => globalThis.SN_FEEDBACK_UI.open());
  const strato = await paginaDelloStrato(app, page);
  await expect(strato.locator('.sn-fb-modal')).toBeVisible();
  const riga = strato.locator('.sn-fb-diagnosi');
  // Il riquadro appena aperto, lo stesso scatto su main e sul ramo (spec-su-main): gli oggetti in più si contano qui.
  // Su main la riga non c'è: l'attesa scade zitta e lo scatto si fa lo stesso.
  await riga.locator('summary').filter({ hasText: /\d+ errori recenti/ }).waitFor({ timeout: 6_000 }).catch(() => {});
  const conto = Date.now() - t0;
  await strato.locator('.sn-fb-text').fill('Il pulsante non risponde');
  await strato.screenshot({ path: 'tests/.shots/2117-riquadro.png' });
  await expect(riga).toBeVisible();
  await expect(riga.locator('summary')).toHaveText(/^Partono anche la versione di Filo e \d+ errori recenti$/);
  console.log(`[2117] conto degli errori nella riga a ${conto} ms dall'apertura del riquadro`);
  await expect(riga.locator('pre')).toBeHidden();
  await strato.screenshot({ path: 'tests/.shots/2117-riga-chiusa.png' });

  await riga.locator('summary').click();
  const testo = riga.locator('pre');
  await expect(testo).toBeVisible();
  await expect(testo).toContainText(`Filo ${versione} · Electron `);
  await expect(testo).toContainText('[Filo] errore del processo principale di prova');
  await expect(testo).toContainText('errore della pagina da cui scrivo');
  await expect(testo).not.toContainText('errore di un’altra scheda');
  await strato.screenshot({ path: 'tests/.shots/2117-riga-aperta.png' });
  await strato.evaluate(() => { document.querySelector('.sn-fb-overlay').dataset.snTheme = 'dark'; });
  await strato.screenshot({ path: 'tests/.shots/2117-riga-aperta-scuro.png' });

  // Un errore nato col riquadro aperto si vede riaprendo la riga, e parte.
  await app.evaluate(() => console.error('[Filo] errore nato dopo l’apertura'));
  await riga.locator('summary').click();
  await riga.locator('summary').click();
  await expect(testo).toContainText('errore nato dopo l’apertura');

  await strato.locator('.sn-fb-text').fill('Il pulsante non risponde');
  await strato.locator('.sn-fb-send').click();
  await expect.poll(() => app.evaluate(() => globalThis.__rete.payload.length), { timeout: 15_000 }).toBe(1);
  const partito = await app.evaluate(() => globalThis.__rete.payload[0]);
  expect(partito.text).toBe('Il pulsante non risponde');
  expect(partito.diagnosi).toContain(`Filo ${versione} · Electron `);
  expect(partito.diagnosi).toContain('[Filo] errore del processo principale di prova');
  expect(partito.diagnosi).toContain('errore nato dopo l’apertura');
  expect(partito.diagnosi).toContain('errore della pagina da cui scrivo');
  expect(partito.diagnosi).not.toContain('errore di un’altra scheda');
});

test('la diagnosi la scrive il main: quella che arriva col messaggio della pagina non parte', async ({ app, openTab, testServer }) => {
  await reteFinta(app);
  const page = await testServer.openReady(openTab, PAGINA('errore vero della pagina'));
  await nelMondoDiFilo(app, page, () => globalThis.SN_FEEDBACK_UI.open());
  const strato = await paginaDelloStrato(app, page);
  await expect(strato.locator('.sn-fb-modal')).toBeVisible();
  // Il messaggio d'invio del riquadro esce con una diagnosi scritta da chi manda; l'invio resta un clic vero.
  await nelMondoDelloStrato(strato, `(() => {
    const prima = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (m, ...resto) => {
      if (m && m.type === SN_MSG.MSG.SUBMIT_FEEDBACK) { m.payload.diagnosi = 'Filo 99.0.0 inventata dal sito'; globalThis.__iniettata = true; }
      return prima(m, ...resto);
    };
  })()`);
  await strato.locator('.sn-fb-text').fill('scritto da un sito');
  await strato.locator('.sn-fb-send').click();
  expect(await nelMondoDelloStrato(strato, 'globalThis.__iniettata === true'), 'il messaggio è partito con la diagnosi finta').toBe(true);
  await expect.poll(() => app.evaluate(() => globalThis.__rete.payload.length), { timeout: 15_000 }).toBe(1);
  const partito = await app.evaluate(() => globalThis.__rete.payload[0]);
  expect(partito.diagnosi).not.toContain('inventata dal sito');
  expect(partito.diagnosi).toContain('errore vero della pagina');
});

test('nella Gestione la bolla della segnalazione porta versione ed errori ripiegati sotto il testo', async ({ openTab }) => {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => !!window.__mgTest);
  const fb = {
    _id: 'diagnosi-2117', seq: 2117, subSeq: 0, text: 'Il menu non si apre', name: 'Menu', clientId: 'tester',
    createdAt: '2026-12-09T10:00:00Z', status: 'todo',
    diagnosi: 'Filo 0.3.7 · Electron 33.0.0 · Windows 10.0.26100 x64\nErrori recenti del processo principale (1, dal più vecchio):\n2026-12-09T09:59:00Z <b>TypeError</b>: x is undefined',
  };
  await page.evaluate((f) => {
    window.__mgTest.setData([f]);
    window.__mgTest.setTab('queue');
    window.__mgTest.openDetail(f._id);
  }, fb);
  const bolla = page.locator('.mg-bubble--user').first();
  await expect(bolla).toContainText('Il menu non si apre');
  const riga = bolla.locator('.mg-diagnosi');
  await expect(riga.locator('summary')).toHaveText('Versione ed errori recenti');
  await expect(riga.locator('pre')).toBeHidden();
  await riga.locator('summary').click();
  await expect(riga.locator('pre')).toContainText('<b>TypeError</b>: x is undefined');
  await expect(riga.locator('pre b')).toHaveCount(0);
  mkdirSync('tests/.shots', { recursive: true });
  await page.screenshot({ path: 'tests/.shots/2117-gestione.png' });
});

// #2756 — su un sistema italiano chi scrive in inglese riceve un correttore inglese: segnate solo le parole sbagliate,
// proposte inglesi nel tasto destro, e il modello sa che il testo è inglese (correggeva «seeng» in «vedendo»). Un testo
// italiano accanto resta controllato in italiano. Nessuna chiamata esce dalla macchina.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { riquadroDelSegno, segniDi } from './helpers/segniDelCorrettore.mjs';
import { batti } from './helpers/tastiera.mjs';

test.use({ argomentiInPiu: ['--lang=it-IT'], envInPiu: { LANG: 'it_IT.UTF-8', LANGUAGE: 'it_IT' } });

const PAGINA = `<!doctype html><meta charset="utf-8">
<body style="margin:0;padding:20px;font:16px sans-serif">
  <textarea id="en" style="display:block;width:900px;height:90px;font:20px monospace"></textarea>
  <textarea id="it" style="display:block;width:900px;height:90px;font:20px monospace;margin-top:12px"></textarea>
</body>`;
const INGLESE = 'seeng the current rate of improvemnts i honestly think the best comparison is agriculture. ';

// `modello`: il controllo rapido finto, che segna «seeng» e «selfei» e tiene i messaggi che riceve; `traduce`: corregge
// «seeng» in «vedendo» anche sapendo la lingua; `ragionato`: acceso, con i messaggi in `__ragionate`; `serie`: le lingue
// di serie del sistema.
async function apri(app, testServer, openTab, { modello = false, traduce = false, ragionato = false, html = PAGINA, serie = ['it-IT'] } = {}) {
  await app.evaluate(async (_e, { modello, traduce, ragionato }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: true, spellcheckContext: ragionato },
      correttore: { modelloErrori: modello, automatica: false, pausaRagionatoMs: 1000 },
    });
    globalThis.__rapide = [];
    globalThis.__ragionate = [];
    // Senza la lingua nel messaggio il modello finto fa quello che faceva il vero: traduce il refuso.
    const finto = async ({ messages }) => {
      const sistema = String(messages[0].content);
      const t = String(messages[messages.length - 1].content);
      const fine = (text) => ({ text, model: 'finto', provider: 'openrouter', costEur: 0, usage: {} });
      if (sistema.includes('proponi SUGGERIMENTI')) { globalThis.__ragionate.push(t); return fine('[][][][nessuno]'); }
      globalThis.__rapide.push(t);
      const corretta = t.includes('Il testo è scritto in inglese') && !traduce ? 'seeing' : 'vedendo';
      if (t.includes('seeng')) return fine(`[seeng][${corretta}][refuso][errore]`);
      return fine(t.includes('selfei') ? '[selfei][selfie][refuso][errore]' : 'NIENTE');
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, { modello, traduce, ragionato });
  await expect.poll(() => app.evaluate(() => globalThis.__filoDizionarioDiFilo.stato().fase), { timeout: 20_000 }).toBe('pronto');
  // Il sistema è davvero quello voluto: su uno italiano di serie il dizionario aveva solo l'italiano.
  expect(await app.evaluate(({ app: a }) => globalThis.__filoDizionarioDiFilo.scegli(a.getLocale()))).toEqual(serie);
  const page = await testServer.openReady(openTab, html, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  return page;
}

async function primaProposta(page, segno) {
  const b = await riquadroDelSegno(segno);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.pannelli.first()).toBeVisible({ timeout: 5000 });
  await expect(menu.primaCorrezione).toBeVisible();
  return menu.primaCorrezione;
}

test('su un sistema italiano un testo inglese ha segni e proposte inglesi, e uno italiano accanto resta italiano', async ({ app, openTab, testServer }) => {
  const page = await apri(app, testServer, openTab);
  await page.locator('#en').click();
  await batti(page, INGLESE);
  const errori = segniDi(page, '.sn-spell-overlay .sn-errore');
  await expect(errori.filter({ hasText: 'improvemnts' })).toHaveCount(1, { timeout: 5000 });
  await expect(errori.filter({ hasText: 'seeng' })).toHaveCount(1);
  // Le parole inglesi giuste non sono più parole italiane sconosciute.
  await expect(errori).toHaveCount(2);
  await page.screenshot({ path: 'tests/.shots/correttore-lingua-inglese.png', clip: { x: 0, y: 0, width: 960, height: 240 } });

  const prima = await primaProposta(page, errori.filter({ hasText: 'improvemnts' }));
  await expect(prima).toHaveText(/improvements/);
  await prima.locator('.sn-menu-correction-main').click();
  await expect(page.locator('#en')).toHaveValue(INGLESE.replace('improvemnts', 'improvements'));

  await page.locator('#it').click();
  await batti(page, 'sono andatto al mare con mia sorella e non abbiamo trovato posto ');
  await expect(errori.filter({ hasText: 'andatto' })).toHaveCount(1, { timeout: 5000 });
  for (const giusta of ['sono', 'mare', 'sorella', 'abbiamo', 'trovato', 'posto']) await expect(errori.filter({ hasText: giusta })).toHaveCount(0);
  await expect(await primaProposta(page, errori.filter({ hasText: 'andatto' }))).toHaveText(/andato/);
  expect(await app.evaluate(() => globalThis.__filoDizionarioDiFilo.stato()))
    .toMatchObject({ predefinite: ['it-IT'], lingue: expect.arrayContaining(['it-IT', 'en-US']) });
});

test('il controllo rapido riceve solo la parola sbagliata del testo inglese, con la lingua, e la correzione è inglese', async ({ app, openTab, testServer }) => {
  const page = await apri(app, testServer, openTab, { modello: true });
  await page.locator('#en').click();
  const inizio = Date.now();
  await batti(page, 'I think the rate of improvement is seeng a slowdown, honestly. ');
  const segno = segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: 'seeng' });
  await expect(segno).not.toHaveClass(/sn-dubbio/, { timeout: 8000 });
  console.log(`[misura] segno confermato ${Date.now() - inizio} ms dopo l'inizio della scrittura`);
  const rapide = await app.evaluate(() => globalThis.__rapide);
  const domanda = rapide.find((t) => t.includes('seeng'));
  expect(domanda).toContain('Il testo è scritto in inglese');
  const candidati = rapide.map((t) => t.slice(t.indexOf('<candidati>'), t.indexOf('</candidati>'))).join('\n');
  expect(candidati).toContain('[seeng]');
  for (const giusta of ['[rate]', '[improvement]', '[slowdown]', '[honestly]']) expect(candidati).not.toContain(giusta);
  await expect(await primaProposta(page, segno)).toHaveText(/seeing/);
});

// Il caso della segnalazione: «seeng» battuto per primo, da solo, quando la lingua non si sa ancora.
test('un refuso giudicato prima che la lingua si capisca non riceve una traduzione come correzione', async ({ app, openTab, testServer }) => {
  const page = await apri(app, testServer, openTab, { modello: true });
  await page.locator('#en').click();
  await batti(page, 'seeng ');
  const segno = segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: 'seeng' });
  await expect(segno).not.toHaveClass(/sn-dubbio/, { timeout: 8000 });
  const prima = (await app.evaluate(() => globalThis.__rapide)).find((t) => t.includes('seeng'));
  expect(prima).toContain('La lingua del testo non si capisce ancora: un refuso si corregge nella lingua della parola, mai tradotto');
  await batti(page, INGLESE.slice('seeng '.length).replace('improvemnts', 'improvements'));
  const proposta = await primaProposta(page, segno);
  await expect(proposta).not.toHaveText(/vedendo/);
  await expect(proposta).not.toBeEmpty();
  await page.screenshot({ path: 'tests/.shots/correttore-lingua-menu.png' });
});

const segnate = (page) => segniDi(page, '.sn-spell-overlay .sn-errore').evaluateAll((els) => els.map((e) => e.textContent.trim()));

// Le risposte brevi dei commenti non hanno due parole grammaticali: la lingua la dice il dizionario.
test('una risposta inglese corta è controllata in inglese: segnato solo il refuso, con proposte inglesi', async ({ app, openTab, testServer }) => {
  const page = await apri(app, testServer, openTab);
  for (const testo of ['great video! loved the ending ', 'exactly my thoughts ']) {
    await page.locator('#en').fill('');
    await page.locator('#en').click();
    await batti(page, testo);
    await page.waitForTimeout(1500);
    expect(await segnate(page), testo).toEqual([]);
  }
  await page.locator('#en').fill('');
  await page.locator('#en').click();
  await batti(page, 'agreed. seeng you tomorrow ');
  const segno = segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: 'seeng' });
  await expect(segno).toHaveCount(1, { timeout: 5000 });
  await page.waitForTimeout(1000);
  expect(await segnate(page)).toEqual(['seeng']);
  await expect(await primaProposta(page, segno)).not.toHaveText(/ginseng/i);
});

test('un refuso da solo, su una pagina che si dichiara inglese, riceve proposte inglesi', async ({ app, openTab, testServer }) => {
  const page = await apri(app, testServer, openTab, { html: PAGINA.replace('<!doctype html>', '<!doctype html><html lang="en">') });
  await page.locator('#en').click();
  await batti(page, 'seeng ');
  const segno = segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: 'seeng' });
  await expect(segno).toHaveCount(1, { timeout: 5000 });
  const prima = await primaProposta(page, segno);
  await expect(prima).not.toHaveText(/ginseng/i);
  await expect(prima).not.toBeEmpty();
});

// Le parole inglesi d'uso comune in una frase italiana sono prestiti, non errori, e il refuso di un prestito si corregge.
test('in un testo italiano le parole inglesi non sono errori, e «selfei» diventa «selfie»', async ({ app, openTab, testServer }) => {
  const page = await apri(app, testServer, openTab, { modello: true });
  await page.locator('#it').click();
  await batti(page, 'ho fatto lo screenshot della nuova feature e poi ho mandato il fix al team, scrivo dal laptop ');
  await page.waitForTimeout(2000);
  expect(await segnate(page)).toEqual([]);
  await page.locator('#it').fill('');
  await page.locator('#it').click();
  await batti(page, 'ieri ho fatto un selfei con mia sorella e non era venuto bene ');
  const segno = segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: 'selfei' });
  await expect(segno).not.toHaveClass(/sn-dubbio/, { timeout: 8000 });
  await expect(await primaProposta(page, segno)).toHaveText(/selfie/);
});

test('«Ignora» su un refuso inglese non lo impara: è il refuso di una parola inglese vera', async ({ app, openTab, testServer }) => {
  const page = await apri(app, testServer, openTab);
  await page.locator('#en').click();
  await batti(page, INGLESE);
  const segno = segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: 'improvemnts' });
  await expect(segno).toHaveCount(1, { timeout: 5000 });
  const b = await riquadroDelSegno(segno);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
  await menuDi(page).voce('Ignora').click();
  await expect(segno).toHaveCount(0);
  await page.waitForTimeout(1500);
  const dizionario = await app.evaluate(async () => (await globalThis.chrome.storage.local.get('sn_personal_dict')).sn_personal_dict ?? []);
  expect(dizionario).not.toContain('improvemnts');
});

// Nelle caselle di una riga Filo non disegna segni: il tasto destro chiede al dizionario, nella lingua del testo.
const CASELLA = PAGINA.replace('</body>', '<input id="riga" style="display:block;width:900px;font:20px monospace;padding:0 4px;border:1px solid #888"></body>');
const RIGA = 'i honestly think the rate is seeng a slowdown';

async function tastoDestroSuSeeng(page) {
  await page.locator('#riga').click();
  await batti(page, RIGA);
  const x = await page.evaluate((t) => {
    const c = document.createElement('canvas').getContext('2d');
    c.font = '20px monospace';
    return c.measureText(t.slice(0, t.indexOf('seeng') + 2)).width;
  }, RIGA);
  const b = await page.locator('#riga').boundingBox();
  await page.mouse.click(b.x + 5 + x, b.y + b.height / 2, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.primaCorrezione).toBeVisible({ timeout: 5000 });
  return menu.primaCorrezione;
}

test('il tasto destro su una parola di una casella di una riga propone nella lingua del testo', async ({ app, openTab, testServer }) => {
  const page = await apri(app, testServer, openTab, { html: CASELLA });
  const prima = await tastoDestroSuSeeng(page);
  await expect(prima).not.toHaveText(/ginseng/i);
  await expect(prima).not.toBeEmpty();
});

// #2756.2 — col modello acceso il tasto destro chiede al modello: la lingua parte con la domanda, e una correzione
// tradotta lo stesso non arriva nel menu.
test('il controllo chiesto col tasto destro manda la lingua al modello e non propone la sua traduzione', async ({ app, openTab, testServer }) => {
  const page = await apri(app, testServer, openTab, { html: CASELLA, modello: true, traduce: true });
  const inizio = Date.now();
  const prima = await tastoDestroSuSeeng(page);
  const chiesta = () => app.evaluate(() => globalThis.__rapide.find((t) => t.includes('chiesta col tasto destro')) || '');
  await expect.poll(chiesta, { timeout: 8000 }).toContain('[seeng]');
  console.log(`[misura] risposta del modello ${Date.now() - inizio} ms dopo l'inizio della scrittura`);
  expect(await chiesta()).toContain('Il testo è scritto in inglese');
  // Il menu si aggiorna appena arriva la risposta: si lascia il tempo di farlo.
  await page.waitForTimeout(1000);
  const inglesi = await app.evaluate(() => globalThis.__filoDizionarioDiFilo.proposte('seeng', 'en'));
  expect(inglesi.length).toBeGreaterThan(0);
  await expect(prima).not.toHaveText(/vedendo/);
  const parola = inglesi[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  await expect(prima).toHaveText(new RegExp(`(^|\\s)${parola}(\\s|▸|$)`));
});

// #2756.2 — la lingua si decideva per riga intera: la frase italiana in una riga inglese riceveva «mandatory».
test('il refuso di una frase italiana in una riga con frasi inglesi riceve proposte italiane', async ({ app, openTab, testServer }) => {
  const page = await apri(app, testServer, openTab);
  await page.locator('#it').click();
  await batti(page, 'ieri sono andatto al cinema. The ending was great but the middle was really slow and I think they could have cut it ');
  const segno = segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: 'andatto' });
  await expect(segno).toHaveCount(1, { timeout: 8000 });
  // «mandatory» contiene «andato»: si guarda la parola intera.
  await expect((await primaProposta(page, segno)).locator('.sn-menu-correction-main')).toHaveText('andato');
});

test('il controllo ragionato riceve la lingua del testo', async ({ app, openTab, testServer }) => {
  const page = await apri(app, testServer, openTab, { ragionato: true });
  await page.locator('#en').click();
  await batti(page, 'I think the rate of improvement is slowing down, honestly. ');
  await expect.poll(() => app.evaluate(() => globalThis.__ragionate.length), { timeout: 15_000 }).toBeGreaterThan(0);
  expect((await app.evaluate(() => globalThis.__ragionate)).join('\n')).toContain('Il testo è scritto in inglese');
});

// Su un sistema inglese una riga italiana si controllava con le due lingue: i prestiti inglesi restano giusti.
test.describe('su un sistema inglese', () => {
  test.use({ argomentiInPiu: ['--lang=en-US'], envInPiu: { LANG: 'en_US.UTF-8', LANGUAGE: 'en_US' } });

  test('le parole inglesi d\'uso comune in un testo italiano non sono errori', async ({ app, openTab, testServer }) => {
    const page = await apri(app, testServer, openTab, { serie: ['it-IT', 'en-US'] });
    await page.locator('#it').click();
    await batti(page, 'ho fatto lo screenshot della nuova feature e poi ho mandato il fix al team, scrivo dal laptop ');
    await page.waitForTimeout(2000);
    expect(await segnate(page)).toEqual([]);
    await batti(page, 'e sono andatto via ');
    await expect(segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: 'andatto' })).toHaveCount(1, { timeout: 5000 });
  });
});

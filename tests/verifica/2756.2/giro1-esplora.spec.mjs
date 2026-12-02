// #2756.2 giro 1 — la frase italiana in una riga con frasi inglesi: le altre strade (campo modificabile, casella di una
// riga col modello acceso), la virgola al posto del punto, la frase italiana corta, il refuso inglese dopo una italiana.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { riquadroDelSegno, segniDi } from '../../helpers/segniDelCorrettore.mjs';
import { batti } from '../../helpers/tastiera.mjs';

test.use({ argomentiInPiu: ['--lang=it-IT'], envInPiu: { LANG: 'it_IT.UTF-8', LANGUAGE: 'it_IT' } });

const PAGINA = `<!doctype html><meta charset="utf-8">
<body style="margin:0;padding:20px;font:16px sans-serif">
  <textarea id="t" style="display:block;width:1100px;height:90px;font:20px monospace"></textarea>
  <div id="ce" contenteditable="true" style="width:1100px;min-height:60px;font:20px monospace;border:1px solid #888;margin-top:12px"></div>
  <input id="riga" style="display:block;width:1600px;font:16px monospace;padding:0 4px;border:1px solid #888;margin-top:12px">
</body>`;

async function apri(app, testServer, openTab, { modello = false } = {}) {
  await app.evaluate(async (_e, { modello }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: true, spellcheckContext: false },
      correttore: { modelloErrori: modello, automatica: false },
    });
    globalThis.__rapide = [];
    // Il modello finto fa quello che faceva il vero quando credeva il testo inglese: traduce in inglese.
    const finto = async ({ messages }) => {
      const t = String(messages[messages.length - 1].content);
      globalThis.__rapide.push(t);
      const fine = (text) => ({ text, model: 'finto', provider: 'openrouter', costEur: 0, usage: {} });
      if (t.includes('andatto')) return fine(t.includes('Il testo è scritto in inglese') ? '[andatto][gone][refuso][errore]' : '[andatto][andato][refuso][errore]');
      return fine('NIENTE');
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, { modello });
  await expect.poll(() => app.evaluate(() => globalThis.__filoDizionarioDiFilo.stato().fase), { timeout: 20_000 }).toBe('pronto');
  const page = await testServer.openReady(openTab, PAGINA, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  return page;
}

const FINE_EN = 'The ending was great but the middle was really slow and I think they could have cut it ';

async function propostaSu(page, sel, testo, parola = 'andatto') {
  await page.locator(sel).click();
  await batti(page, testo);
  const segno = segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: parola });
  await expect(segno).toHaveCount(1, { timeout: 8000 });
  await page.waitForTimeout(800);
  const b = await riquadroDelSegno(segno);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.primaCorrezione).toBeVisible({ timeout: 5000 });
  return menu.primaCorrezione.locator('.sn-menu-correction-main');
}

test('campo modificabile: la frase italiana riceve «andato»', async ({ app, openTab, testServer }) => {
  const page = await apri(app, testServer, openTab);
  await expect(await propostaSu(page, '#ce', `ieri sono andatto al cinema. ${FINE_EN}`)).toHaveText(/^\s*andato(?!\p{Ll})/u);
});

test('virgola al posto del punto', async ({ app, openTab, testServer }) => {
  const page = await apri(app, testServer, openTab);
  const p = await propostaSu(page, '#t', `ieri sono andatto al cinema, ${FINE_EN.replace('The', 'the')}`);
  console.log('[esplora] virgola:', await p.textContent());
  await expect(p).toHaveText(/^\s*andato(?!\p{Ll})/u);
});

test('frase italiana corta', async ({ app, openTab, testServer }) => {
  const page = await apri(app, testServer, openTab);
  const p = await propostaSu(page, '#t', `sono andatto. ${FINE_EN}`);
  console.log('[esplora] corta:', await p.textContent());
  await expect(p).toHaveText(/^\s*andato(?!\p{Ll})/u);
});

test('refuso inglese dopo una frase italiana lunga', async ({ app, openTab, testServer }) => {
  const page = await apri(app, testServer, openTab);
  const p = await propostaSu(page, '#t', 'ieri sono andato al cinema con mia sorella e non abbiamo trovato posto. The endng was great ', 'endng');
  await expect(p).toHaveText(/^\s*ending(?!\p{Ll})/u);
});

test('modello acceso: la domanda sul refuso italiano non dice che il testo è inglese', async ({ app, openTab, testServer }) => {
  const page = await apri(app, testServer, openTab, { modello: true });
  const p = await propostaSu(page, '#t', `ieri sono andatto al cinema. ${FINE_EN}`);
  // Il motivo del modello finto, «refuso», segue la proposta nella stessa voce.
  await expect(p).toHaveText(/^\s*andato(?:refuso)?\s*$/u);
  const domande = (await app.evaluate(() => globalThis.__rapide)).filter((t) => t.includes('andatto'));
  expect(domande.length).toBeGreaterThan(0);
  for (const d of domande) expect(d).not.toContain('Il testo è scritto in inglese');
});

test('casella di una riga col modello acceso: tasto destro su «andatto»', async ({ app, openTab, testServer }) => {
  const page = await apri(app, testServer, openTab, { modello: true });
  const riga = `ieri sono andatto al cinema. ${FINE_EN.trim()}`;
  await page.locator('#riga').click();
  await batti(page, riga);
  const x = await page.evaluate((t) => {
    const c = document.createElement('canvas').getContext('2d');
    c.font = '16px monospace';
    return c.measureText(t.slice(0, t.indexOf('andatto') + 3)).width;
  }, riga);
  const b = await page.locator('#riga').boundingBox();
  await page.mouse.click(b.x + 5 + x, b.y + b.height / 2, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.primaCorrezione).toBeVisible({ timeout: 5000 });
  await page.waitForTimeout(1500);
  await expect(menu.primaCorrezione.locator('.sn-menu-correction-main')).toHaveText(/^\s*andato(?:refuso|(?!\p{Ll}))/u);
  const domande = (await app.evaluate(() => globalThis.__rapide)).filter((t) => t.includes('andatto'));
  for (const d of domande) expect(d).not.toContain('Il testo è scritto in inglese');
});

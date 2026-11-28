// #2756 giro 2 — esplorazione: il campo di Reddit (modificabile, a paragrafi), righe miste, avvio a freddo.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { riquadroDelSegno, segniDi } from '../../helpers/segniDelCorrettore.mjs';
import { batti } from '../../helpers/tastiera.mjs';

test.use({ argomentiInPiu: ['--lang=it-IT'], envInPiu: { LANG: 'it_IT.UTF-8', LANGUAGE: 'it_IT' } });

const FRASE = 'seeng the current rate of improvements i honestly think the best comparison is agriculture. electricity seems too small in comparison, but time will tell. ';
const PAGINA = (lang) => `<!doctype html><html${lang ? ` lang="${lang}"` : ''}><meta charset="utf-8">
<body style="margin:0;padding:20px;font:16px sans-serif">
  <div id="ce" contenteditable="true" style="width:900px;min-height:120px;font:20px monospace;border:1px solid #888"></div>
  <textarea id="ta" style="display:block;width:900px;height:120px;font:20px monospace;margin-top:12px"></textarea>
</body></html>`;

async function prepara(app, { modello = false, aspetta = true } = {}) {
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
    const finto = async ({ messages }) => {
      const t = String(messages[messages.length - 1].content);
      globalThis.__rapide.push(t);
      const fine = (text) => ({ text, model: 'finto', provider: 'openrouter', costEur: 0, usage: {} });
      const corretta = t.includes('Il testo è scritto in inglese') ? 'seeing' : 'vedendo';
      if (t.includes('seeng')) return fine(`[seeng][${corretta}][refuso][errore]`);
      return fine('NIENTE');
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, { modello });
  if (aspetta) await expect.poll(() => app.evaluate(() => globalThis.__filoDizionarioDiFilo.stato().fase), { timeout: 20_000 }).toBe('pronto');
}

const segnate = (page) => segniDi(page, '.sn-spell-overlay .sn-errore').evaluateAll((els) => els.map((e) => e.textContent.trim()));

async function menuSu(page, testo) {
  const segno = segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: testo });
  await expect(segno).toHaveCount(1, { timeout: 8000 });
  await expect(segno).not.toHaveClass(/sn-dubbio/, { timeout: 8000 });
  const b = await riquadroDelSegno(segno);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.pannelli.first()).toBeVisible({ timeout: 5000 });
  const t = await menu.principale.innerText();
  await page.keyboard.press('Escape');
  return t;
}

test('campo modificabile su pagina inglese: la frase della segnalazione', async ({ app, openTab, testServer }) => {
  await prepara(app, { modello: true });
  const page = await testServer.openReady(openTab, PAGINA('en'), { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await page.locator('#ce').click();
  await batti(page, FRASE);
  await page.waitForTimeout(2500);
  console.log('[ce] segnate', JSON.stringify(await segnate(page)));
  console.log('[ce] menu seeng', JSON.stringify(await menuSu(page, 'seeng')));
  await page.screenshot({ path: 'tests/.shots/giro2-ce.png', clip: { x: 0, y: 0, width: 960, height: 320 } });
});

test('campo modificabile a due paragrafi, pagina senza lingua: italiano poi inglese', async ({ app, openTab, testServer }) => {
  await prepara(app);
  const page = await testServer.openReady(openTab, PAGINA(''), { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await page.locator('#ce').click();
  await batti(page, 'sono andatto al mare con mia sorella');
  await page.keyboard.press('Enter');
  await batti(page, 'great video! loved the endng ');
  await page.waitForTimeout(2500);
  console.log('[2p] segnate', JSON.stringify(await segnate(page)));
  console.log('[2p] menu andatto', JSON.stringify(await menuSu(page, 'andatto')));
  console.log('[2p] menu endng', JSON.stringify(await menuSu(page, 'endng')));
});

test('riga mista: frase italiana e frase inglese sulla stessa riga', async ({ app, openTab, testServer }) => {
  await prepara(app);
  const page = await testServer.openReady(openTab, PAGINA(''), { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await page.locator('#ta').click();
  await batti(page, 'ieri sono andatto al cinema. The ending was great but the middle was really slow and I think they could have cut it ');
  await page.waitForTimeout(2500);
  console.log('[mista] segnate', JSON.stringify(await segnate(page)));
  console.log('[mista] menu andatto', JSON.stringify(await menuSu(page, 'andatto')));
});

test('avvio a freddo: scrivo in inglese prima che il dizionario sia pronto', async ({ app, openTab, testServer }) => {
  await prepara(app, { aspetta: false });
  const page = await testServer.openReady(openTab, PAGINA(''), { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  console.log('[freddo] fase', await app.evaluate(() => globalThis.__filoDizionarioDiFilo.stato().fase));
  await page.locator('#ta').click();
  await batti(page, 'honestly the ending was great ');
  await page.waitForTimeout(300);
  console.log('[freddo] segnate subito', JSON.stringify(await segnate(page)));
  await expect.poll(() => app.evaluate(() => globalThis.__filoDizionarioDiFilo.stato().fase), { timeout: 20_000 }).toBe('pronto');
  await batti(page, 'and seeng you tomorrow ');
  await page.waitForTimeout(2500);
  console.log('[freddo] segnate dopo', JSON.stringify(await segnate(page)));
});

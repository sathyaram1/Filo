// #2925 giro 3: le porte riprovate. L'anno di quest'anno nella pagina a cavallo del capodanno (con la data di oggi),
// la pagina delicata con la data sbagliata in tutti e due gli anni, l'anno scritto dopo la data, e il valore di un
// segnaposto sotto una tendina della pagina.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { riquadroDelSegno, segniDi } from '../../helpers/segniDelCorrettore.mjs';
import { batti } from '../../helpers/tastiera.mjs';

const NOMI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const giudicato = (testo, correzione, spiegazione) => JSON.stringify({ issues: [{ tipo: 'suggerimento', testo, correzione, spiegazione }] });
const PAGINA = ({ fuori = '', titolo = 'Note' }) => `<!doctype html><meta charset="utf-8"><title>${titolo}</title>
<body style="margin:0;padding:20px;font:16px sans-serif">${fuori}
<main><textarea id="ta" spellcheck="true" lang="it" style="display:block;width:760px;height:140px;font:22px monospace"></textarea></main>
</body>`;

async function apri(app, openTab, testServer, risposta, html) {
  await app.evaluate(async (_e, risposta) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: true, spellcheckContext: true },
    });
    globalThis.__ocra = [];
    globalThis.__ocraRisposta = risposta;
    const righe = (json) => {
      let issues = [];
      try { issues = JSON.parse(json).issues || []; } catch (_) {}
      return issues.map((i) => `[${i.testo}][${i.correzione || ''}][${i.spiegazione || ''}][suggerimento]`).join('\n') || '[][][][nessuno]';
    };
    const finto = async ({ messages }) => {
      const t = JSON.stringify(messages);
      const fine = (text) => ({ text, model: 'finto', provider: 'openrouter', costEur: 0, usage: {} });
      if (t.includes('proponi SUGGERIMENTI')) {
        globalThis.__ocra.push(messages[messages.length - 1].content);
        return fine(righe(globalThis.__ocraRisposta));
      }
      return fine('[][][][nessuno]');
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, risposta);
  const page = await testServer.openReady(openTab, html, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  return page;
}
const ocra = (page) => segniDi(page, '.sn-spell-overlay .sn-suggerimento');
const chiamate = (app) => app.evaluate(() => globalThis.__ocra.length);

// Una data dall'altra parte del capodanno, giusta nell'anno di oggi: a fine anno il 12 gennaio passato, a inizio anno
// il 15 dicembre che arriva. Fra maggio e agosto non c'è.
function capodanno() {
  const oggi = new Date();
  const y = oggi.getFullYear();
  const m = oggi.getMonth();
  if (m >= 8) return { y, n: 12, mese: 0, altro: y + 1 };
  if (m <= 3) return { y, n: 15, mese: 11, altro: y - 1 };
  return null;
}
const giornoDi = (a, mese, n) => NOMI[new Date(a, mese, n).getDay()];

test('capodanno: sotto un titolo con l\'anno di oggi una data giusta di quell\'anno non si segna, e il modello riceve tutte e due le letture', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const c = capodanno();
  test.skip(!c, 'fuori dai mesi vicini al capodanno');
  const giusto = giornoDi(c.y, c.mese, c.n);
  const page = await apri(app, openTab, testServer, '{"issues":[]}', PAGINA({ fuori: `<header><h1>Riepilogo attività ${c.y}</h1></header>` }));
  await page.locator('#ta').click();
  await batti(page, `${giusto} ${c.n} ${MESI[c.mese]} abbiamo cominciato.`);
  await expect.poll(() => chiamate(app), { timeout: 12_000 }).toBeGreaterThan(0);
  const [prompt] = await app.evaluate(() => globalThis.__ocra);
  expect(prompt).toContain(`il ${c.n} ${MESI[c.mese]} ${c.y} è ${giusto} (anno scritto`);
  expect(prompt).toContain(`il ${c.n} ${MESI[c.mese]} ${c.altro} è ${giornoDi(c.altro, c.mese, c.n)} (vicino a oggi)`);
  await page.waitForTimeout(1500);
  await expect(ocra(page)).toHaveCount(0);
});

test('capodanno su una pagina delicata: la data sbagliata in tutti e due gli anni si segna da sola', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const c = capodanno();
  test.skip(!c, 'fuori dai mesi vicini al capodanno');
  const vicino = new Date(c.altro, c.mese, c.n);
  const sbagliato = NOMI.find((g) => g !== giornoDi(c.y, c.mese, c.n) && g !== NOMI[vicino.getDay()]);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ security: { pagineDelicate: { siti: ['sito-pubblico.test'] } } }));
  const page = await apri(app, openTab, testServer, '{"issues":[]}', PAGINA({ fuori: `<header><h1>Riepilogo attività ${c.y}</h1></header>` }));
  await page.locator('#ta').click();
  await batti(page, `${sbagliato} ${c.n} ${MESI[c.mese]}, partenza.`);
  await expect(ocra(page)).toHaveText([`${sbagliato} ${c.n} ${MESI[c.mese]}`], { timeout: 8000 });
  const b = await riquadroDelSegno(ocra(page).first());
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
  const menu = menuDi(page).pannelli;
  await expect(menu).toBeVisible({ timeout: 5000 });
  await expect(menu.locator('.sn-menu-segno')).toContainText(`Il ${c.n} ${MESI[c.mese]} ${c.altro} è ${NOMI[vicino.getDay()]}`);
});

test('l\'anno scritto sopra dopo la data: la data perde il segno del codice e parte al modello, che la segna', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await apri(app, openTab, testServer, giudicato('martedì 9 ottobre', 'mercoledì 9 ottobre', 'Il 9 ottobre 2024 è mercoledì.'), PAGINA({}));
  await page.locator('#ta').click();
  await batti(page, 'martedì 9 ottobre, pioveva.');
  await page.waitForTimeout(3000);
  const prima = await chiamate(app);
  await page.keyboard.press('Control+Home');
  await batti(page, 'Diario 2024\n');
  await expect.poll(async () => (await app.evaluate(() => globalThis.__ocra)).slice(prima).some((p) => p.includes('«martedì 9 ottobre»: il 9 ottobre')),
    { timeout: 15_000, message: 'la data parte al modello col calendario' }).toBe(true);
  await expect(ocra(page)).toHaveText(['martedì'], { timeout: 12_000 });
});

// Il valore sopra le x sotto una tendina della pagina: i puntini lì non si vedono, e nemmeno il valore.
test('il valore di un segnaposto sotto una tendina della pagina non resta disegnato sopra di lei', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const SFONDO = '#3c3c3c';
  const html = `<!doctype html><meta charset="utf-8"><body style="margin:0;font:16px sans-serif;background:#fff">
    <main style="padding:40px 20px;position:relative">
    <textarea id="f" lang="it" style="display:block;width:700px;height:120px;font:22px sans-serif;padding:28px 8px 8px"></textarea>
    <ul id="tendina" style="display:none;position:absolute;left:0;top:0;width:800px;height:120px;margin:0;padding:0;background:${SFONDO};list-style:none;z-index:3"><li>&nbsp;</li></ul>
    </main></body>`;
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: true, spellcheckContext: true },
      correttore: { automatica: false, segnaposti: true, pausaRagionatoMs: 1000 },
    });
    const finto = async ({ messages }) => {
      const t = String(messages[messages.length - 1].content);
      const text = String(messages[0].content).includes('proponi SUGGERIMENTI') && t.includes('14xx')
        ? '[nel 14xx][nel 1492][Cristoforo Colombo sbarcò in America il 12 ottobre 1492][segnaposto]' : '[][][][nessuno]';
      return { text, model: 'finto', provider: 'openrouter', costEur: 0, usage: {} };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  });
  const page = await testServer.openReady(openTab, html, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await page.locator('#f').click();
  await page.keyboard.type("l'America l'hanno scoperta nel 14xx. ");
  const v = segniDi(page, '.sn-spell-valori .sn-spell-valore', { hasText: '1492' });
  await expect(v).toBeVisible({ timeout: 10_000 });
  const caldi = (rect) => app.evaluate(async ({ BrowserWindow }, { u, rect }) => {
    for (const win of BrowserWindow.getAllWindows()) {
      const tab = (win._filoTabs?.tabs || []).find((t) => { try { return t.view?.webContents?.getURL() === u; } catch (_) { return false; } });
      if (!tab) continue;
      const b = (await tab.view.webContents.capturePage(rect)).toBitmap();
      let n = 0;
      for (let i = 0; i + 2 < b.length; i += 4) if (b[i + 2] - b[i] > 50) n++;
      return n;
    }
    return null;
  }, { u: page.url(), rect });
  const bv = await v.boundingBox();
  const r = { x: Math.round(bv.x) - 2, y: Math.round(bv.y) - 2, width: Math.round(bv.width) + 4, height: Math.round(bv.height) + 4 };
  expect(await caldi(r), 'il valore si vede sul campo').toBeGreaterThan(5);
  await page.evaluate(() => { document.getElementById('tendina').style.display = 'block'; });
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'tests/.shots/2925-giro3-valore-tendina.png' }).catch(() => {});
  await expect.poll(() => caldi(r), { timeout: 3000 }).toBe(0);
});

// #2993 giro 1: le risposte del controllo rapido che arrivano mentre si continua a scrivere.
import { test, expect } from '../../fixtures/electron.mjs';
import { segniDi } from '../../helpers/segniDelCorrettore.mjs';
import { nelMondoDelMenu } from '../../helpers/menuContestuale.mjs';
import { batti } from '../../helpers/tastiera.mjs';

const PAGINA = `<!doctype html><meta charset="utf-8">
<body style="margin:0;padding:20px;font:16px sans-serif">
  <textarea id="ta" lang="it" style="display:block;width:760px;height:120px;font:22px monospace"></textarea>
  <div id="ce" contenteditable="true" lang="it" style="width:760px;min-height:90px;font:22px monospace;border:1px solid #999;margin-top:12px"></div>
</body>`;

async function apri(app, openTab, testServer, errori) {
  await app.evaluate(async (_e, errori) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: true, spellcheckContext: false },
      correttore: { modelloErrori: true, ripetizioni: true, automatica: false },
    });
    Object.assign(globalThis, { __rapide: [], __errori: errori, __trattieni: false, __inAttesa: [], __ritardo: 0 });
    globalThis.__rilascia = () => { globalThis.__trattieni = false; for (const r of globalThis.__inAttesa.splice(0)) r(); };
    const M = globalThis.SN_ESTERNO.marcature('TESTO_IN_PAGINA');
    const tag = (t, nome) => {
      const a = t.indexOf(`<${nome}>\n`);
      const b = t.indexOf(`</${nome}>`, a);
      if (a < 0 || b < 0) return '';
      const dentro = t.slice(a, b);
      const i = dentro.indexOf(M.inizio);
      return i < 0 ? '' : dentro.slice(i + M.inizio.length + 1, dentro.indexOf(M.fine) - 1);
    };
    const finto = async ({ messages }) => {
      const sistema = String(messages[0].content);
      const t = String(messages[messages.length - 1].content);
      const fine = (text) => ({ text, model: 'finto', provider: 'openrouter', costEur: 0, usage: {} });
      if (!sistema.includes('Sei il controllo rapido')) return fine('');
      const nuovo = tag(t, 'testo_nuovo');
      globalThis.__rapide.push({ nuovo, candidati: tag(t, 'candidati') });
      if (globalThis.__trattieni) await new Promise((r) => globalThis.__inAttesa.push(r));
      if (globalThis.__ritardo) await new Promise((r) => setTimeout(r, globalThis.__ritardo));
      const righe = Object.entries(globalThis.__errori).filter(([p]) => nuovo.includes(p)).map(([p, v]) => `[${p}][${v[0]}][${v[1]}][errore]`);
      return fine(righe.join('\n') || 'NIENTE');
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, errori);
  const page = await testServer.openReady(openTab, PAGINA, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await expect.poll(() => nelMondoDelMenu(app, page, 'globalThis.SN_DIZIONARIO.sbagliata("quseta")'), { timeout: 20_000 }).toBe(true);
  return page;
}

const errore = (page, testo) => segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: testo });
const rapide = (app) => app.evaluate(() => globalThis.__rapide);
const QUSETA = { quseta: ['questa', 'Refuso.'] };

test('textarea: conferma trattenuta mentre si batte la parola dopo', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, QUSETA);
  await app.evaluate(() => { globalThis.__trattieni = true; });
  await page.locator('#ta').click();
  await batti(page, 'Prima riga\nseconda riga con quseta ');
  await expect.poll(async () => (await rapide(app)).filter((r) => r.candidati.includes('quseta')).length).toBe(1);
  await batti(page, 'dentro ');
  await page.waitForTimeout(800);
  await app.evaluate(() => globalThis.__rilascia());
  await expect(errore(page, 'quseta')).not.toHaveClass(/sn-dubbio/, { timeout: 6000 });
});

test('contenteditable: tre parole battute in tre controlli mentre la conferma è trattenuta', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, QUSETA);
  await app.evaluate(() => { globalThis.__trattieni = true; });
  await page.locator('#ce').click();
  await batti(page, 'Prima riga');
  await page.keyboard.press('Enter');
  await batti(page, 'seconda riga con quseta ');
  await expect.poll(async () => (await rapide(app)).filter((r) => r.candidati.includes('quseta')).length).toBe(1);
  for (const w of ['dentro ', 'e ', 'fuori ']) { await batti(page, w); await page.waitForTimeout(700); }
  await app.evaluate(() => globalThis.__rilascia());
  await expect(errore(page, 'quseta')).not.toHaveClass(/sn-dubbio/, { timeout: 6000 });
});

test('contenteditable: modello lento (900 ms) e battitura continua, senza trattenere', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, QUSETA);
  await app.evaluate(() => { globalThis.__ritardo = 900; });
  await page.locator('#ce').click();
  await batti(page, 'Prima riga');
  await page.keyboard.press('Enter');
  await batti(page, 'seconda riga con quseta dentro la frase che continua ancora un poco ', { delay: 60 });
  await expect(errore(page, 'quseta')).not.toHaveClass(/sn-dubbio/, { timeout: 8000 });
});

test('textarea: modello lento e battitura continua, senza trattenere', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, QUSETA);
  await app.evaluate(() => { globalThis.__ritardo = 900; });
  await page.locator('#ta').click();
  await batti(page, 'ciao quseta dentro la frase che continua ancora un poco ', { delay: 60 });
  await expect(errore(page, 'quseta')).not.toHaveClass(/sn-dubbio/, { timeout: 8000 });
});

test('il dubbio che il modello non conferma sparisce anche se si continua a scrivere', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, {});
  await app.evaluate(() => { globalThis.__trattieni = true; });
  await page.locator('#ce').click();
  await batti(page, 'Prima riga');
  await page.keyboard.press('Enter');
  await batti(page, 'seconda riga con quseta ');
  await expect(errore(page, 'quseta')).toHaveClass(/sn-dubbio/, { timeout: 4000 });
  await expect.poll(async () => (await rapide(app)).filter((r) => r.candidati.includes('quseta')).length).toBe(1);
  await batti(page, 'dentro ');
  await page.waitForTimeout(800);
  await app.evaluate(() => globalThis.__rilascia());
  await expect(errore(page, 'quseta')).toHaveCount(0, { timeout: 6000 });
});

test('la parola corretta a mano mentre la conferma viaggia non riceve il segno', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, QUSETA);
  await app.evaluate(() => { globalThis.__trattieni = true; });
  await page.locator('#ta').click();
  await batti(page, 'ciao quseta ');
  await expect.poll(async () => (await rapide(app)).length).toBe(1);
  for (let i = 0; i < 7; i++) await page.keyboard.press('Backspace');
  await batti(page, 'questa ');
  await page.waitForTimeout(800);
  await app.evaluate(() => globalThis.__rilascia());
  await page.waitForTimeout(1500);
  await expect(page.locator('#ta')).toHaveValue('ciao questa ');
  await expect(segniDi(page, '.sn-spell-overlay .sn-errore')).toHaveCount(0);
});

test('il segno confermato mentre si scrive sta sotto la parola giusta', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, QUSETA);
  await app.evaluate(() => { globalThis.__trattieni = true; });
  await page.locator('#ta').click();
  await batti(page, 'ciao quseta ');
  await expect.poll(async () => (await rapide(app)).length).toBe(1);
  await batti(page, 'e quseta ');
  await page.waitForTimeout(800);
  await app.evaluate(() => globalThis.__rilascia());
  await expect(errore(page, 'quseta')).toHaveCount(2, { timeout: 6000 });
  for (const i of [0, 1]) await expect(errore(page, 'quseta').nth(i)).not.toHaveClass(/sn-dubbio/, { timeout: 6000 });
});

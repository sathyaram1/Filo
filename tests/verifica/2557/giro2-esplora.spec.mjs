// #2557 giro 2 — esplorazione (si cancella).
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { apriCronologia, htmlNegliAppunti } from '../../helpers/cronologiaAppunti.mjs';

const PAGINA = '<!doctype html><html><body style="padding:24px;font:16px sans-serif"><p id="p">una frase <a href="/relativo">rel</a> e <b>poi</b></p><input id="campo" style="width:420px"><textarea id="ta"></textarea><div id="ricco" contenteditable="true" style="min-height:60px;border:1px solid"></div></body></html>';

async function misura(app, page, nome) {
  const t = [];
  for (let i = 0; i < 4; i++) {
    const t0 = Date.now();
    await page.locator('#campo').click({ button: 'right' });
    await expect(menuDi(page).pannelli.first()).toBeVisible({ timeout: 30_000 });
    t.push(Date.now() - t0);
    await menuDi(page).superficie.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
  }
  console.log(nome, 'apertura menu ms', t.join(' '));
}

const copiaTesto = (app, testo) => app.evaluate(async (_e, t) => {
  let max = 0; let ultimo = performance.now(); let vivo = true;
  const giro = () => { const n = performance.now(); max = Math.max(max, n - ultimo); ultimo = n; if (vivo) setImmediate(giro); };
  setImmediate(giro);
  const t0 = performance.now();
  await globalThis.__filoAppunti.aggiungi({ type: 'text', text: t }, { da: 'filo' });
  await globalThis.__filoAppunti.scritto();
  await new Promise((r) => setTimeout(r, 100));
  vivo = false;
  return { totale: Math.round(performance.now() - t0 - 100), blocco: Math.round(max) };
}, testo);

test('peso: menu e copia con la cronologia piena di immagini', async ({ app, openTab, testServer }) => {
  test.setTimeout(240_000);
  const page = await testServer.openReady(openTab, PAGINA);
  await misura(app, page, 'vuota');
  console.log('copia vuota', JSON.stringify(await copiaTesto(app, 'uno')));
  const n = await app.evaluate(async ({ nativeImage }) => {
    for (let k = 0; k < 14; k++) {
      const w = 1300; const h = 900;
      const b = Buffer.alloc(w * h * 4);
      let x = 12345 + k * 777;
      for (let i = 0; i < b.length; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; b[i] = i % 4 === 3 ? 255 : (x >> 16) & 255; }
      await globalThis.__filoAppunti.aggiungi({ type: 'image', dataUrl: nativeImage.createFromBitmap(b, { width: w, height: h }).toDataURL(), description: '' }, { da: 'programma' });
    }
    const v = await globalThis.__filoAppunti.leggi();
    return [v.length, Math.round(v.reduce((s, e) => s + (e.dataUrl || '').length, 0) / 1e6)];
  });
  console.log('piena', n);
  await misura(app, page, 'piena');
  for (let i = 0; i < 3; i++) console.log('copia piena', JSON.stringify(await copiaTesto(app, `due ${i}`)));
  const t0 = Date.now();
  await apriCronologia(app, page, '#campo');
  console.log('cronologia aperta ms', Date.now() - t0);
  await menuDi(page).superficie.screenshot({ path: 'tests/.shots/2557-g2-cronologia-piena.png' });
});

const DOMANDA = 'spiegami';
const RISPOSTA = [
  '## Titolo', '', 'Formula $E = mc^2$ e poi $$\\int_0^1 x dx$$', '', '```js\nconst a = 1;\n  if (a < 2) { b(); }\n```', '',
  '| Nome | Prezzo |', '|---|---|', '| Pane | [[calc: 2*3]] |', '', '> una citazione', '', '1. primo', '2. secondo', '   - dentro', '', 'Fine *corsivo*{spiegazione qui} e ~~via~~ `codice` <b>x</b>.',
].join('\n');

test('forme di una risposta ricca', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await app.evaluate(async (_e, testo) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages, onDelta }) => {
      const chat = !!messages[0] && String(messages[0].content || '').startsWith(C.PROMPTS.filoChatStatic());
      const text = chat ? testo : '{}';
      if (chat) try { onDelta && onDelta(text); } catch (_) {}
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
  }, RISPOSTA);
  const home = await openTab('filo://newtab/');
  await expect(home.locator('#input')).toBeEditable({ timeout: 15_000 });
  await home.locator('#input').fill(DOMANDA);
  await home.locator('#input').press('Enter');
  const b = home.locator('#bubbles > .dash-bubble-filo', { hasText: 'Fine' });
  await expect(b).toHaveAttribute('data-key', /^m:/, { timeout: 20_000 });
  await b.hover();
  await b.locator('.dash-msg-azioni').getByRole('button', { name: 'Copia' }).click();
  await home.waitForTimeout(800);
  console.log('TESTO:\n' + await app.evaluate(({ clipboard }) => clipboard.readText()));
  console.log('HTML:\n' + await htmlNegliAppunti(app));
  // incollata in una mail, da vedere
  const mail = await testServer.openReady(openTab, PAGINA);
  await mail.locator('#ricco').click({ button: 'right' });
  await menuDi(mail).incolla.click();
  await mail.waitForTimeout(500);
  await mail.screenshot({ path: 'tests/.shots/2557-g2-risposta-incollata.png' });
});

test('selezione con relativo, campi diversi', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await page.locator('#p').evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); getSelection().removeAllRanges(); getSelection().addRange(r); });
  await page.locator('#p').click({ button: 'right', position: { x: 12, y: 8 } });
  await menuDi(page).icona('copy').click();
  await page.waitForTimeout(500);
  console.log('SEL', await htmlNegliAppunti(app));
  const s = await apriCronologia(app, page, '#ta');
  console.log('FORME ta', JSON.stringify(s.forme.map((f) => [f.forma, f.testo])));
  await menuDi(page).superficie.screenshot({ path: 'tests/.shots/2557-g2-incolla-come.png' });
});

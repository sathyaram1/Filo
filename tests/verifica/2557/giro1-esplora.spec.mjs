import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const daFuori = (app, testo) => app.evaluate(({ clipboard }, t) => clipboard.writeText(t), testo);
const voci = (app) => app.evaluate(async () => (await globalThis.__filoAppunti.leggi()).map((v) => ({ t: v.type, x: v.text, da: v.da, d: v.description, html: v.html, n: (v.dataUrl || '').length })));
const PAGINA = '<!doctype html><html><body style="padding:40px"><p id="p">una frase del sito</p><div id="ricco" contenteditable="true" style="border:1px solid;min-height:60px"></div><input id="campo" style="width:420px"></body></html>';

test('messaggio', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages, onDelta }) => {
      const chat = !!messages[0] && String(messages[0].content || '').startsWith(C.PROMPTS.filoChatStatic());
      const text = chat ? 'La ricetta è **qui**: [Pasta al forno](https://ricette.test/pasta), prova.' : '{}';
      if (chat) onDelta?.(text);
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
  });
  const home = await openTab('filo://newtab/');
  await expect(home.locator('#input')).toBeEditable({ timeout: 15_000 });
  await home.locator('#input').fill('ricetta?');
  await home.locator('#input').press('Enter');
  const r = home.locator('#bubbles > .dash-bubble-filo', { hasText: 'Pasta al forno' });
  await expect(r).toBeVisible({ timeout: 20_000 });
  await expect(r).toHaveAttribute('data-key', /^m:/, { timeout: 10_000 });
  console.log('LINK NELLA BOLLA', await r.locator('a').count());
  await r.hover();
  await r.locator('.dash-msg-azioni').getByRole('button', { name: 'Copia' }).click();
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toContain('Pasta al forno');
  console.log('BARRA', await app.evaluate(async ({ clipboard }) => [await clipboard.readText(), await clipboard.has('text/html')]));
  await app.evaluate(({ clipboard }) => clipboard.writeText('x'));
  await r.click({ button: 'right', position: { x: 8, y: 8 } });
  console.log(JSON.stringify(await menuDi(home).superficie.locator('[data-sn-verbo]').evaluateAll((els) => els.map((e) => `${e.dataset.snVerbo}:${e.getAttribute('aria-label')}`))));
  await menuDi(home).icona('copy').first().click();
  await home.waitForTimeout(800);
  console.log('MENU', await app.evaluate(async ({ clipboard }) => [await clipboard.readText(), await clipboard.has('text/html')]));
});

test('passo dopo immagine', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, PAGINA);
  const g = await app.evaluate(async ({ nativeImage, clipboard, ClipboardItem }) => {
    const w = 3840; const h = 2160;
    const b = Buffer.alloc(w * h * 4);
    for (let i = 0; i < b.length; i++) b[i] = (i * 7919 + (i >> 9)) & 255;
    const png = nativeImage.createFromBitmap(b, { width: w, height: h }).toPNG();
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);
    return png.length;
  });
  console.log('png', g);
  await new Promise((r) => setTimeout(r, 4000));
  console.log(JSON.stringify(await voci(app)));
  await daFuori(app, 'primo testo');
  await new Promise((r) => setTimeout(r, 2500));
  await daFuori(app, 'secondo testo');
  await new Promise((r) => setTimeout(r, 15000));
  console.log(JSON.stringify(await voci(app)));
});

test('a capo', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, PAGINA);
  await daFuori(app, 'riga uno\nriga due');
  await new Promise((r) => setTimeout(r, 2000));
  await daFuori(app, 'riga uno riga due');
  await new Promise((r) => setTimeout(r, 2500));
  console.log(JSON.stringify(await voci(app)));
});

test('immagine ripresa da Sicurezza', async ({ app, openTab }) => {
  const pagina = await openTab('filo://security/');
  await app.evaluate(async ({ nativeImage }) => {
    const mk = (s) => { const b = Buffer.alloc(120 * 80 * 4); for (let i = 0; i < b.length; i++) b[i] = i % 4 === 3 ? 255 : (i * s) & 255; return nativeImage.createFromBitmap(b, { width: 120, height: 80 }).toDataURL(); };
    const A = globalThis.__filoAppunti || require('/tmp/filo-lavori/1/src/main/services/cronologiaAppunti.js');
    await A.aggiungi({ type: 'image', dataUrl: mk(3), description: 'un gatto', html: '<img src="https://a.test/g.png">' }, { da: 'sito:a.test' });
    await A.aggiungi({ type: 'text', text: 'dopo' }, { da: 'filo' });
  });
  await expect(pagina.locator('#sec-clip-list .sn-clip-item')).toHaveCount(2);
  await pagina.locator('#sec-clip-list .sn-clip-copy').nth(1).click();
  await pagina.waitForTimeout(3000);
  console.log('IMG', JSON.stringify(await voci(app)));
  await pagina.locator('#sec-clipboard').screenshot({ path: 'tests/.shots/2557-dopo.png' });
});

test('incognito: Ctrl+C del browser poi Incolla in una finestra normale', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  console.log(await app.evaluate(({ BrowserWindow }) => String(BrowserWindow.getFocusedWindow() && 1)));
  await page.locator('#p').selectText();
  await app.evaluate(({ webContents }, u) => webContents.getAllWebContents().find((w) => w.getURL() === u).copy(), page.url());
  await page.waitForTimeout(2500);
  console.log('CTRLC', JSON.stringify(await voci(app)));
});

import { test, expect } from '../../fixtures/electron.mjs';
import { paginaDellAiuto } from '../../helpers/riquadri.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';

const PAGINA = `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Il blog del pane</title></head><body><h1>Pane</h1><div style="height:1500px"></div>
<section id="comments"><ol class="comment-list" id="l"></ol><button id="b">Carica altri commenti</button></section><script>
let n=0;const l=document.getElementById('l');function m(){for(let i=0;i<10;i++){n++;const d=document.createElement('li');d.className='comment';d.innerHTML='<div class="comment-content"><p>parere '+n+(n===55?' manca il sale':'')+'</p></div>';l.append(d);}if(n>=60)document.getElementById('b')?.remove();}
m();document.getElementById('b').onclick=()=>setTimeout(m,300);</script></body></html>`;

async function modelli(app, url) {
  await app.evaluate(async (_e, url) => {
    const C = globalThis.SN_CONST;
    globalThis.SN_LETTURA_PAGINE._dip.pubblico = async () => {};
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.HELP]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry });
    globalThis.__turni = [];
    const f = ({ attempts, messages, onDelta, onToolCall }) => {
      const testi = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content || '')));
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      const aiuto = testi[0].includes('# Protocollo di risposta');
      const tool = messages.filter((m) => m.role === 'tool').map((m) => String(m.content || ''));
      if (!aiuto && !onDelta) return { ...base, text: JSON.stringify({ text: '', actions: [], message: '', suggestions: [] }) };
      const ultimo = aiuto ? testi[testi.length - 1] : tool[tool.length - 1] || '';
      globalThis.__turni.push(ultimo);
      const dice = /manca il sale/.test(ultimo) ? 'I critici: manca il sale.' : 'NON TROVATO';
      if (aiuto) return { ...base, text: JSON.stringify(/Commenti raccolti|non riuscita|non è riuscita/.test(ultimo) ? { text: dice, status: 'done' } : { action: 'commenti', domanda: 'cosa obiettano?' }) };
      if (tool.length) { onDelta(dice); return { ...base, text: dice }; }
      const c = { id: 'c1', name: 'LEGGI_PAGINA', arguments: JSON.stringify({ url, commenti: true }) };
      if (onToolCall) onToolCall({ id: c.id, name: c.name });
      return { ...base, text: '', toolCalls: [c], finishReason: 'tool_calls' };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = async (o) => f(o);
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async (o) => f(o);
  }, url);
}

for (const tema of ['light', 'dark']) {
  test(`preferenze ${tema}`, async ({ app, openTab }) => {
    await app.evaluate(({ nativeTheme }, t) => { nativeTheme.themeSource = t; }, tema);
    await app.evaluate((_e, t) => globalThis.SN_STORAGE.updateSettings({ theme: t }), tema);
    const page = await openTab('filo://preferences/preferences.html');
    await page.locator('#sec-lettura-pagine').scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `tests/.shots/3063-pref-${tema}.png` });
    expect(1).toBe(1);
  });
}

test('aiuto su un sito qualunque', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const url = testServer.html(PAGINA);
  const page = await openTab(url);
  await modelli(app, url);
  const id = await app.evaluate(({ BrowserWindow }, u) => (BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.url === u) || {}).id, url);
  await shell.evaluate((i) => window.filoShell.tabs.help(i), id);
  const aiuto = await paginaDellAiuto(app, page);
  await aiuto.waitForSelector('.sn-sidebar-input textarea');
  await aiuto.fill('.sn-sidebar-input textarea', 'cosa obiettano nei commenti?');
  const t = Date.now();
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');
  await expect(aiuto.locator('.sn-sidebar')).toContainText('Raccolgo i commenti');
  await aiuto.waitForTimeout(3000);
  await aiuto.screenshot({ path: 'tests/.shots/3063-aiuto-attesa.png' });
  await expect(aiuto.locator('.sn-sidebar-msg-assistant').last()).toContainText('manca il sale', { timeout: 60_000 });
  console.log('AIUTO ms', Date.now() - t, (await app.evaluate(() => globalThis.__turni.at(-1))).slice(-900));
  await aiuto.screenshot({ path: 'tests/.shots/3063-aiuto-fatto.png' });
  // La scheda dell'utente non si tocca.
  expect(await page.evaluate(() => [scrollY, n])).toEqual([0, 10]);
});

test('chat', async ({ app, testServer }) => {
  test.setTimeout(120_000);
  const url = testServer.html(PAGINA);
  await modelli(app, url);
  const page = await home(app);
  await chiedi(page, `cosa obiettano nei commenti di ${url} ?`);
  await page.waitForTimeout(3500);
  await page.screenshot({ path: 'tests/.shots/3063-chat-attesa.png' });
  await expect(page.locator('.dash-bubble-filo', { hasText: 'manca il sale' })).toBeVisible({ timeout: 60_000 });
  await page.screenshot({ path: 'tests/.shots/3063-chat-fatto.png' });
});

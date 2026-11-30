// Esplorazione 3 del giro 2 di #1815: <source>, preload="none", indirizzi relativi, audio in un iframe.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { statoDi } from '../../helpers/riquadri.mjs';

function wav(secondi) {
  const sr = 8000;
  const n = Math.round(sr * secondi);
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) data.writeInt16LE(Math.round(8000 * Math.sin(i / 3)), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

async function trascrittoreFinto(app) {
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.setSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
      models: { ...globalThis.SN_TEST_MODELS.models },
    });
    globalThis.__pezzi = [];
    globalThis.SN_PROVIDER_OPENROUTER.transcribe = async () => {
      const n = globalThis.__pezzi.push(1);
      return { text: ` PEZZO-${n} `, usage: { seconds: 1, costUsd: 0.0001 }, generationId: null };
    };
  });
}
const testo = async (app, page) => (await statoDi(app, page, '.sn-popup'))?.testo || '';

test('right-click: <source>, preload none, iframe', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  await trascrittoreFinto(app);
  const src = testServer.asset(wav(3), 'audio/wav');
  const id = src.split('/').pop();
  const interno = testServer.html(`<!doctype html><html><body><audio id="i" src="${src}" controls style="width:300px"></audio></body></html>`);
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px">
    <audio id="s" controls style="display:block;width:320px"><source src="/${id}" type="audio/wav"></audio>
    <div style="height:30px"></div>
    <audio id="p" preload="none" controls style="display:block;width:320px"><source src="${src}" type="audio/wav"></audio>
    <div style="height:30px"></div>
    <audio id="q" preload="none" src="${src}" controls style="display:block;width:320px"></audio>
    <div style="height:30px"></div>
    <iframe id="f" src="${interno}" style="width:400px;height:80px;border:0"></iframe></body></html>`);
  for (const sel of ['#s', '#p', '#q']) {
    await page.locator(sel).click({ button: 'right', position: { x: 10, y: 10 } });
    const menu = menuDi(page);
    await expect(menu.principale).toBeVisible();
    const nomi = await menu.nomi();
    console.log(sel, nomi.includes('Trascrivi'), nomi.filter((n) => /Salva|Trascri/.test(n)));
    if (nomi.includes('Trascrivi')) {
      await menu.scegli('Trascrivi');
      await page.waitForTimeout(6000);
      console.log(sel, 'riquadro', JSON.stringify((await testo(app, page)).replace(/\s+/g, ' ')));
      await page.keyboard.press('Escape');
    } else await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
  }
  const box = await page.locator('#f').boundingBox();
  await page.mouse.click(box.x + 20, box.y + 15, { button: 'right' });
  await page.waitForTimeout(1500);
  const menu = menuDi(page);
  console.log('iframe menu visibile', await menu.principale.isVisible().catch(() => false), await menu.nomi().catch(() => 'n/d'));
});

test('chat: pagina chiusa con <source> relativo, e con preload none', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  await trascrittoreFinto(app);
  const src = testServer.asset(wav(3), 'audio/wav');
  const id = src.split('/').pop();
  const pagine = [
    testServer.html(`<!doctype html><html><body><audio controls><source src="/${id}" type="audio/wav"></audio></body></html>`),
    testServer.html(`<!doctype html><html><body><audio controls preload="none" src="${id}"></audio></body></html>`),
    testServer.html(`<!doctype html><html><body><video controls width="320"><source src="${src}" type="video/webm"></video></body></html>`),
  ];
  const chat = await openTab('filo://newtab/');
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({ models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' } });
    globalThis.SN_TRASCRIVI_MEDIA_MAIN._dip.scarica = (url, opts) => fetch(url, opts);
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({
      text: JSON.stringify({ text: '', actions: [] }), model: attempts[0].model, provider: attempts[0].provider, usage: {},
    });
    globalThis.__esiti = [];
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      const ultima = messages.map((m) => m.role).lastIndexOf('user');
      const esiti = messages.slice(ultima + 1).filter((m) => m.role === 'tool').map((m) => String(m.content || ''));
      if (!esiti.length) {
        const url = (/https?:\/\/\S+/.exec(String(messages[ultima]?.content || '')) || [''])[0];
        return { ...base, text: '', toolCalls: [{ id: `t${ultima}`, name: 'web', arguments: JSON.stringify({ azione: 'trascrivi', url }) }], finishReason: 'tool_calls' };
      }
      globalThis.__esiti.push(esiti.join(' '));
      const t = 'FATTO';
      try { onDelta && onDelta(t); } catch (_) {}
      return { ...base, text: t, toolCalls: [], finishReason: 'stop' };
    };
  });
  for (const [i, u] of pagine.entries()) {
    await chat.locator('#input').fill(`trascrivi ${u}`);
    await chat.locator('#sendBtn').click();
    await expect.poll(async () => (await app.evaluate(() => globalThis.__esiti)).length, { timeout: 60_000 }).toBe(i + 1);
    const e = (await app.evaluate(() => globalThis.__esiti))[i];
    console.log('chat', i, e.slice(0, 160).replace(/\s+/g, ' '), '…', (e.match(/PEZZO-\d/g) || []).join(','));
  }
});

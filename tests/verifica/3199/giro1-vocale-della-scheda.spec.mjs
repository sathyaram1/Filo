// #3199, giro 1 — «trascrivi il vocale della scheda N» su una conversazione disegnata come WhatsApp Web: i vocali
// di fila partono da soli uno dopo l'altro, e il sito ha i suoi suoni (invio, avviso), suonati da un Audio staccato.
import { test, expect } from '../../fixtures/electron.mjs';

const PAGINA = ({ testa = '' } = {}) => `<!doctype html><html><body style="margin:0;font:16px sans-serif">${testa}
  <div id="lista" style="height:80vh;overflow:auto">${[5, 4, 6].map((s, i) => `
    <div role="row" style="padding:16px"><div style="width:320px;height:56px;display:flex;background:#dcf8c6">
      <span class="posto" data-s="${s}" data-n="${i + 1}"></span><span style="flex:1">onda</span></div></div>`).join('')}
    <div role="row" style="height:70vh"><p>Un messaggio di testo.</p></div></div>
  <footer style="height:48px;display:flex"><span id="invio"><button type="button" id="invia" aria-label="Invia"><span data-icon="send">&gt;</span></button></span></footer>
  <script>
    window.__suoni = [];
    const wav = (s) => { const n = Math.round(8000 * s); const b = new DataView(new ArrayBuffer(44 + n * 2)); const t = (o, x) => [...x].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
      t(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); t(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
      b.setUint32(24, 8000, true); b.setUint32(28, 16000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); t(36, 'data'); b.setUint32(40, n * 2, true);
      for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, 8000 * Math.sin(i / 3), true); return new Blob([b.buffer], { type: 'audio/wav' }); };
    const posti = [...document.querySelectorAll('.posto')];
    const suona = (i) => {
      const posto = posti[i];
      const a = new Audio(URL.createObjectURL(wav(Number(posto.dataset.s))));
      const v = { n: i + 1, finito: false }; window.__suoni.push(v);
      a.onplaying = () => disegna(posto, 'pause', i);
      a.onpause = () => disegna(posto, 'play', i);
      a.onended = () => { v.finito = true; if (window.__difila && posti[i + 1] && i < 1) suona(i + 1); };
      a.play().catch(() => {}); v.muto = a.muted; v.ferma = () => a.pause();
    };
    const disegna = (posto, stato, i) => {
      posto.innerHTML = '<button type="button" id="' + stato + '-' + (i + 1) + '" aria-label="' + (stato === 'play' ? 'Riproduci messaggio vocale' : 'Metti in pausa messaggio vocale') + '"><span data-icon="audio-' + stato + '">o</span></button>';
      if (stato === 'play') posto.firstChild.onclick = () => setTimeout(() => suona(i), 150);
    };
    posti.forEach((p, i) => disegna(p, 'play', i));
    const tono = URL.createObjectURL(wav(1));
    document.getElementById('invia').onclick = () => { new Audio(tono).play().catch(() => {}); window.__tono = true; };
  </script></body></html>`;

async function prepara(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.setSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
      models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
    });
    globalThis.__sec = []; globalThis.__esiti = []; globalThis.__args = {};
    globalThis.SN_PROVIDER_OPENROUTER.transcribe = async ({ audioBase64 }) => {
      const s = (Buffer.from(String(audioBase64 || ''), 'base64').length - 44) / 32000;
      globalThis.__sec.push(Math.round(s));
      return { text: `PARLATO-DI-${Math.round(s)}`, usage: { seconds: s, costUsd: 0.0001 }, generationId: null };
    };
    globalThis.SN_TRASCRIVI_MEDIA_MAIN._dip.scarica = (u, o) => fetch(u, o);
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({ text: JSON.stringify({ text: '', actions: [] }), model: attempts[0].model, provider: attempts[0].provider, usage: {} });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      const u = messages.map((m) => m.role).lastIndexOf('user');
      const esiti = messages.slice(u + 1).filter((m) => m.role === 'tool').map((m) => String(m.content || ''));
      if (!esiti.length) return { ...base, text: '', toolCalls: [{ id: `t${u}`, name: 'web', arguments: JSON.stringify({ azione: 'trascrivi', ...globalThis.__args }) }], finishReason: 'tool_calls' };
      globalThis.__esiti.push(esiti.join('\n'));
      const t = (/PARLATO-DI-\d+/.exec(esiti.join('\n')) || ['NIENTE'])[0];
      if (onDelta) onDelta(t);
      return { ...base, text: t, toolCalls: [], finishReason: 'stop' };
    };
  });
}

async function chiediVocale(app, chat, pagina, extra = {}) {
  const scheda = await app.evaluate(async ({ BrowserWindow }, u) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoTabs.incognito);
    return (await globalThis.SN_FILO_STATE.listTabs({ windowId: w.id, barra: true })).findIndex((t) => t.url === u) + 1;
  }, pagina.url());
  expect(scheda).toBeGreaterThan(0);
  const prima = await app.evaluate((_e, a) => { globalThis.__args = a; return globalThis.__esiti.length; }, { scheda, ...extra });
  await chat.locator('#input').fill(`trascrivi il vocale della scheda ${scheda}`);
  await chat.locator('#sendBtn').click();
  await expect.poll(() => app.evaluate(() => globalThis.__esiti.length), { timeout: 60_000 }).toBe(prima + 1);
  return app.evaluate(() => globalThis.__esiti.at(-1));
}

async function ascolta(page, n) {
  await page.locator(`#play-${n}`).click();
  await expect(page.locator(`#pause-${n}`)).toBeVisible();
  await page.evaluate(() => window.__suoni.at(-1).ferma());
  await expect(page.locator(`#play-${n}`)).toBeVisible();
}

test('la richiesta: il vocale mai ascoltato e quello ascoltato arrivano nella risposta della chat', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  await prepara(app);
  const wa = await testServer.openReady(openTab, PAGINA());
  const chat = await openTab('filo://newtab/');
  expect(await chiediVocale(app, chat, wa)).toContain('PARLATO-DI-6');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'PARLATO-DI-6' })).toBeVisible();
  expect(await wa.evaluate(() => window.__suoni.every((s) => s.muto))).toBe(true);
  await ascolta(wa, 1);
  expect(await chiediVocale(app, chat, wa)).toContain('PARLATO-DI-5');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'PARLATO-DI-5' })).toBeVisible();
  expect(await chiediVocale(app, chat, wa, { vocale: 2 })).toContain('PARLATO-DI-4');
});

test('r1 due vocali di fila, il secondo partito da sé: «l\'ultimo ascoltato» è il secondo', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  await prepara(app);
  const wa = await testServer.openReady(openTab, PAGINA());
  await wa.evaluate(() => { window.__difila = true; });
  await wa.locator('#play-1').click();
  await expect.poll(() => wa.evaluate(() => window.__suoni.map((s) => s.finito)), { timeout: 30_000 }).toEqual([true, true]);
  const chat = await openTab('filo://newtab/');
  const esito = await chiediVocale(app, chat, wa);
  console.log(esito);
  expect(esito).toContain('PARLATO-DI-4');
});

test('r2 il suono di invio del sito non è un vocale: dopo aver risposto, «trascrivi il vocale» dà quello ascoltato', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  await prepara(app);
  const wa = await testServer.openReady(openTab, PAGINA());
  await ascolta(wa, 1);
  await wa.locator('#invia').click();
  await expect.poll(() => wa.evaluate(() => window.__tono === true)).toBe(true);
  const chat = await openTab('filo://newtab/');
  const esito = await chiediVocale(app, chat, wa);
  console.log(esito);
  expect(esito).toContain('PARLATO-DI-5');
});

test('r2 una pagina col suo lettore in vista e un suono d\'interfaccia: si trascrive il lettore, non il suono', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  await prepara(app);
  const wa = await testServer.openReady(openTab, PAGINA({ testa: '<audio id="podcast" controls></audio>' }));
  await wa.evaluate(() => { document.getElementById('lista').remove(); document.getElementById('podcast').src = URL.createObjectURL(wav(9)); });
  await wa.locator('#invia').click();
  await expect.poll(() => wa.evaluate(() => window.__tono === true)).toBe(true);
  const chat = await openTab('filo://newtab/');
  const esito = await chiediVocale(app, chat, wa);
  console.log(esito);
  expect(esito).toContain('PARLATO-DI-9');
});

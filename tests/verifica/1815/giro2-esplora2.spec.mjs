// Esplorazione 2 del giro 2 di #1815: salvare un vocale blob:, due trascrizioni di fila, avanzamento e chiusura.
import { test, expect } from '../../fixtures/electron.mjs';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { statoDi, paginaDelloStrato, conta } from '../../helpers/riquadri.mjs';

function wav(secondi, freq = 3) {
  const sr = 8000;
  const n = Math.round(sr * secondi);
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) data.writeInt16LE(Math.round(8000 * Math.sin(i / freq)), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

async function trascrittoreLento(app, ms) {
  await app.evaluate(async (_e, attesa) => {
    await globalThis.SN_STORAGE.setSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
      models: { ...globalThis.SN_TEST_MODELS.models },
    });
    globalThis.__pezzi = [];
    globalThis.SN_PROVIDER_OPENROUTER.transcribe = async ({ audioBase64 }) => {
      const byte = Buffer.from(String(audioBase64 || ''), 'base64');
      const secondi = (byte.length - 44) / 32000;
      const n = globalThis.__pezzi.push({ secondi, t: Date.now() });
      await new Promise((r) => setTimeout(r, attesa));
      return { text: ` PEZZO-${n} `, usage: { seconds: secondi, costUsd: 0.0001 }, generationId: null };
    };
  }, ms);
}

async function apriMenu(page, selettore) {
  await page.locator(selettore).click({ button: 'right', position: { x: 10, y: 10 } });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  return menu;
}
const testo = async (app, page, sel = '.sn-popup') => (await statoDi(app, page, sel))?.testo || '';

test('vocale disegnato dal sito con audio blob: «Salva audio come…» salva i byte del vocale', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await trascrittoreLento(app, 0);
  const audio = wav(4);
  const b64 = audio.toString('base64');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px">
    <div class="bolla" style="width:300px;height:56px;background:#dcf8c6;display:flex;align-items:center;gap:8px;padding:0 12px">
      <span>▶</span><span id="onda1" style="flex:1;height:20px;background:#9c9">&nbsp;</span>
      <audio id="h" style="display:none"></audio>
    </div>
    <div style="height:300px"></div>
    <div class="bolla" style="width:300px;height:56px;background:#dcf8c6;display:flex;align-items:center;gap:8px;padding:0 12px">
      <button id="play" type="button">▶</button><span id="onda2" style="flex:1;height:20px;background:#9c9">&nbsp;</span>
    </div>
    <script>
      const bytes = Uint8Array.from(atob('${b64}'), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/ogg' }));
      document.getElementById('h').src = url;
      document.getElementById('play').addEventListener('click', () => { const a = new Audio(url); a.muted = true; a.play().catch(() => {}); });
    </script></body></html>`);
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  const prima = existsSync(dir) ? new Set(readdirSync(dir)) : new Set();
  let menu = await apriMenu(page, '#onda1');
  console.log('voci onda1', await menu.nomi());
  await menu.voce('Salva audio come').click();
  let nome = '';
  await expect.poll(() => {
    nome = existsSync(dir) ? readdirSync(dir).find((f) => !prima.has(f) && !/\.(part|crdownload)$/.test(f)) || '' : '';
    return nome;
  }, { timeout: 20_000 }).not.toBe('');
  await new Promise((r) => setTimeout(r, 1000));
  nome = readdirSync(dir).find((f) => !prima.has(f) && !/\.(part|crdownload)$/.test(f));
  console.log('salvato onda1', nome, readFileSync(join(dir, nome)).length, 'atteso', audio.length);

  await page.locator('#play').click();
  const prima2 = new Set(readdirSync(dir));
  menu = await apriMenu(page, '#onda2');
  console.log('voci onda2', await menu.nomi());
  await menu.voce('Salva audio come').click();
  let nome2 = '';
  await expect.poll(() => {
    nome2 = readdirSync(dir).find((f) => !prima2.has(f) && !/\.(part|crdownload)$/.test(f)) || '';
    return nome2;
  }, { timeout: 20_000 }).not.toBe('');
  await new Promise((r) => setTimeout(r, 1000));
  nome2 = readdirSync(dir).find((f) => !prima2.has(f) && !/\.(part|crdownload)$/.test(f));
  console.log('salvato onda2', nome2, readFileSync(join(dir, nome2)).length);
});

test('due audio di fila e avanzamento: ogni riquadro ha il suo testo, la chiusura ferma i pezzi', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  await trascrittoreLento(app, 1500);
  const a = testServer.asset(wav(100), 'audio/wav');
  const b = testServer.asset(wav(40, 5), 'audio/wav');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px">
    <audio id="a" src="${a}" controls style="display:block;width:320px"></audio>
    <div style="height:40px"></div>
    <audio id="b" src="${b}" controls style="display:block;width:320px"></audio></body></html>`);
  let menu = await apriMenu(page, '#a');
  await menu.scegli('Trascrivi');
  const visti = new Set();
  const t0 = Date.now();
  while (Date.now() - t0 < 4000) { visti.add((await testo(app, page)).replace(/\s+/g, ' ')); await page.waitForTimeout(200); }
  console.log('durante A', [...visti].slice(0, 6));
  menu = await apriMenu(page, '#b');
  await menu.scegli('Trascrivi');
  await page.waitForTimeout(9000);
  console.log('riquadri', await conta(app, page, '.sn-popup'));
  console.log('dopo B', JSON.stringify((await testo(app, page)).replace(/\s+/g, ' ')));
  console.log('pezzi', JSON.stringify(await app.evaluate(() => globalThis.__pezzi.map((p) => Math.round(p.secondi)))));
  const strato = await paginaDelloStrato(app, page);
  await strato.screenshot({ path: join('tests', '.shots', 'giro2-due.png') });
  await strato.locator('.sn-popup-close').first().click();
  const n = await app.evaluate(() => globalThis.__pezzi.length);
  await page.waitForTimeout(6000);
  console.log('pezzi dopo la chiusura', n, '→', await app.evaluate(() => globalThis.__pezzi.length));
});

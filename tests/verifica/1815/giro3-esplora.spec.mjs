// Esplorazione del giro 3 di #1815: casi che le prove del lavoro non toccano.

import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { statoDi } from '../../helpers/riquadri.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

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
    globalThis.SN_PROVIDER_OPENROUTER.transcribe = async ({ audioBase64 }) => {
      const secondi = (Buffer.from(String(audioBase64 || ''), 'base64').length - 44) / 32000;
      return { text: ` PEZZO-${globalThis.__pezzi.push({ secondi })} `, usage: { seconds: secondi, costUsd: 0.0001 }, generationId: null };
    };
  });
}

const testoDelRiquadro = async (app, page) => (await statoDi(app, page, '.sn-popup-body'))?.testo || '';
const toast = (page) => page.evaluate(() => Array.from(document.querySelectorAll('.sn-toast')).map((t) => t.innerText).join(' | '));

test('E1 audio aperto dal computer: Trascrivi', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await trascrittoreFinto(app);
  const dir = cartellaTemporanea('filo-1815-');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'nota.wav'), wav(4));
  const url = pathToFileURL(join(dir, 'nota.wav')).href;
  const aperta = await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  console.log('E1 aperta:', JSON.stringify(aperta));
  let page = null;
  await expect.poll(async () => Boolean(page = await paginaDellaScheda(app, aperta.id, (p) => /^file:/.test(p.url()))), { timeout: 15_000 }).toBe(true);
  await page.waitForTimeout(2000);
  console.log('E1 dom:', await page.evaluate(() => document.body.innerHTML.slice(0, 300)), 'pronto', await page.evaluate(() => document.documentElement.dataset.filoReady));
  await page.locator('video, audio').first().click({ button: 'right', position: { x: 20, y: 20 } });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  console.log('E1 voci:', (await menu.principale.innerText().catch(() => '')).replace(/\s+/g, ' '));
  if (await menu.voce('Trascrivi').count()) {
    await menu.scegli('Trascrivi');
    await page.waitForTimeout(4000);
    console.log('E1 toast:', await toast(page));
    console.log('E1 riquadro:', await testoDelRiquadro(app, page));
    console.log('E1 pezzi:', await app.evaluate(() => globalThis.__pezzi.length));
  }
});

test('E5 dove sta Trascrivi nel menu di un vocale disegnato dal sito', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await trascrittoreFinto(app);
  const b64 = wav(4).toString('base64');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px">
    <div style="width:300px;height:56px;background:#dcf8c6;display:flex;align-items:center;gap:8px;padding:0 12px">
      <button id="play" type="button">▶</button><span id="onda2" style="flex:1;height:20px;background:#9c9">&nbsp;</span>
    </div>
    <audio id="a" controls style="display:block;width:320px;margin-top:40px"></audio>
    <script>
      const url = URL.createObjectURL(new Blob([Uint8Array.from(atob('${b64}'), (c) => c.charCodeAt(0))], { type: 'audio/wav' }));
      document.getElementById('a').src = url;
      document.getElementById('play').addEventListener('click', () => { const a = new Audio(url); a.muted = true; a.play().catch(() => {}); });
    </script></body></html>`);
  await page.locator('#play').click();
  await page.locator('#onda2').click({ button: 'right', position: { x: 10, y: 10 } });
  let menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  console.log('E5 vocale:', (await menu.principale.innerText()).replace(/\s+/g, ' '));
  await page.screenshot({ path: join('tests', '.shots', 'g3-e5-vocale.png') });
  await page.keyboard.press('Escape');
  await page.locator('#a').click({ button: 'right', position: { x: 10, y: 10 } });
  menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  console.log('E5 audio:', (await menu.principale.innerText()).replace(/\s+/g, ' '));
  await page.screenshot({ path: join('tests', '.shots', 'g3-e5-audio.png') });
});

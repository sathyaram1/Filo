// Esplorazione del giro 3 di #1815: casi che le prove del lavoro non toccano.

import { test, expect } from '../../fixtures/electron.mjs';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { menuDi } from '../../helpers/menuContestuale.mjs';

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

test('E6 nome del vocale salvato, E7 testo accanto a un audio nascosto', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const b64 = wav(4).toString('base64');
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><title>Chat con Anna</title></head><body style="padding:24px">
    <div style="width:300px;height:56px;background:#dcf8c6;display:flex;align-items:center;gap:8px;padding:0 12px">
      <span>▶</span><span id="onda1" style="flex:1;height:20px;background:#9c9">&nbsp;</span><audio id="h" style="display:none"></audio>
    </div>
    <div id="riga" style="width:400px;height:40px;margin-top:40px">Notifiche attive per questa conversazione<audio src="${testServer.asset(wav(1), 'audio/wav')}" style="display:none"></audio></div>
    <script>
      document.getElementById('h').src = URL.createObjectURL(new Blob([Uint8Array.from(atob('${b64}'), (c) => c.charCodeAt(0))], { type: 'audio/ogg' }));
    </script></body></html>`);
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  const prima = new Set(existsSync(dir) ? readdirSync(dir) : []);
  let menu;
  await page.locator('#onda1').click({ button: 'right', position: { x: 10, y: 10 } });
  menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  await menu.voce('Salva audio come').click();
  await page.waitForTimeout(4000);
  console.log('E6 nomi:', readdirSync(dir).filter((f) => !prima.has(f)).join(', '));
  await page.keyboard.press('Escape');
  await page.locator('#riga').click({ button: 'right', position: { x: 30, y: 10 } });
  menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  console.log('E7 voci:', (await menu.principale.innerText()).replace(/\s+/g, ' '));
});

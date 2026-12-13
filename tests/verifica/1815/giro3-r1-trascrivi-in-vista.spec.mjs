// #1815 giro 3, rilievo 1: «Trascrivi», la voce chiesta, sta nella fila del tasto destro di un vocale, non dietro il «+».

import { test, expect } from '../../fixtures/electron.mjs';
import { wav, trascrittoreFinto, apriMenu } from './aiuti-giro3.mjs';

test('r1 sul vocale disegnato dal sito «Trascrivi» si vede nella fila, accanto a «Salva audio come…»', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await trascrittoreFinto(app);
  const b64 = wav(4).toString('base64');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px">
    <div style="width:300px;height:56px;background:#dcf8c6;display:flex;align-items:center;gap:8px;padding:0 12px">
      <button id="play" type="button">▶</button><span id="onda" style="flex:1;height:20px;background:#9c9">&nbsp;</span>
    </div>
    <script>
      const url = URL.createObjectURL(new Blob([Uint8Array.from(atob('${b64}'), (c) => c.charCodeAt(0))], { type: 'audio/wav' }));
      document.getElementById('play').addEventListener('click', () => { const a = new Audio(url); a.muted = true; a.play().catch(() => {}); });
    </script></body></html>`);
  await page.locator('#play').click();
  const menu = await apriMenu(page, '#onda');
  // Quello che si legge, non il testo nascosto dietro il «+».
  await expect(menu.principale).toContainText('Salva audio come', { useInnerText: true });
  await expect(menu.principale).toContainText('Trascrivi', { useInnerText: true });
});

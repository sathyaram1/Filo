// Esplorazione del giro 3 di #1815: casi che le prove del lavoro non toccano.

import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { statoDi, paginaDelloStrato, conta, scrivi, clicca } from '../../helpers/riquadri.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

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

async function trascrittoreFinto(app, { ritardo = 0, guasto = '' } = {}) {
  await app.evaluate(async (_e, o) => {
    await globalThis.SN_STORAGE.setSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
      models: { ...globalThis.SN_TEST_MODELS.models },
    });
    globalThis.__pezzi = [];
    globalThis.__chiamate = 0;
    globalThis.__guasto = o.guasto;
    const P = globalThis.SN_PROVIDER_OPENROUTER;
    P.transcribe = async ({ audioBase64 }) => {
      const n = ++globalThis.__chiamate;
      if (globalThis.__guasto === 'terzo' && n >= 3) { const e = new Error('Servizio in panne'); e.status = 500; throw e; }
      if (o.ritardo) await new Promise((r) => setTimeout(r, o.ritardo));
      const secondi = (Buffer.from(String(audioBase64 || ''), 'base64').length - 44) / 32000;
      return { text: ` PEZZO-${globalThis.__pezzi.push({ secondi })} `, usage: { seconds: secondi, costUsd: 0.0001 }, generationId: null };
    };
    P.streamComplete = async ({ onDelta }) => { onDelta('RISPOSTA-DOMANDA'); return { text: 'RISPOSTA-DOMANDA', usage: {} }; };
  }, { ritardo, guasto });
}

async function apriMenu(page, selettore) {
  await page.locator(selettore).click({ button: 'right', position: { x: 10, y: 10 } });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  return menu;
}

const testoDelRiquadro = async (app, page) => (await statoDi(app, page, '.sn-popup-body'))?.testo || '';
const toast = (page) => page.evaluate(() => Array.from(document.querySelectorAll('.sn-toasts, .sn-toast')).map((t) => t.innerText).join(' | '));

test('E1 audio aperto dal computer: Trascrivi', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await trascrittoreFinto(app);
  const dir = cartellaTemporanea('filo-1815-');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'nota.wav'), wav(4));
  writeFileSync(join(dir, 'pagina.html'), '<!doctype html><html><body style="padding:24px"><audio id="a" src="nota.wav" controls style="display:block;width:320px"></audio></body></html>');
  const page = await openTab(pathToFileURL(join(dir, 'pagina.html')).href);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 }).catch(() => {});
  const menu = await apriMenu(page, '#a');
  const voci = await menu.principale.innerText().catch(() => '');
  console.log('E1 voci:', voci.replace(/\s+/g, ' '));
  if (await menu.voce('Trascrivi').count()) {
    await menu.scegli('Trascrivi');
    await page.waitForTimeout(4000);
    console.log('E1 toast:', await toast(page));
    console.log('E1 riquadro:', await testoDelRiquadro(app, page));
    console.log('E1 pezzi:', await app.evaluate(() => globalThis.__pezzi.length));
  }
});

test('E2 domanda dopo un pezzo fallito', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await trascrittoreFinto(app, { guasto: 'terzo' });
  const src = testServer.asset(wav(70), 'audio/wav');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px">
    <audio id="a" src="${src}" controls style="display:block;width:320px"></audio></body></html>`);
  const menu = await apriMenu(page, '#a');
  await menu.scegli('Trascrivi');
  await expect.poll(() => conta(app, page, '.sn-popup .sn-msg-error'), { timeout: 60_000 }).toBe(1);
  console.log('E2 prima:', await testoDelRiquadro(app, page));
  await scrivi(app, page, '.sn-popup-input', 'di cosa parla?');
  await (await paginaDelloStrato(app, page)).keyboard.press('Enter');
  await page.waitForTimeout(5000);
  console.log('E2 dopo:', await testoDelRiquadro(app, page));
  await (await paginaDelloStrato(app, page)).screenshot({ path: join('tests', '.shots', 'g3-e2.png') });
});

test('E3 video in streaming (MediaSource)', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await trascrittoreFinto(app);
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px">
    <video id="v" width="320" height="180" style="background:#000"></video>
    <script>const ms = new MediaSource(); document.getElementById('v').src = URL.createObjectURL(ms);</script></body></html>`);
  const menu = await apriMenu(page, '#v');
  console.log('E3 voci:', (await menu.principale.innerText().catch(() => '')).replace(/\s+/g, ' '));
  if (await menu.voce('Trascrivi').count()) {
    await menu.scegli('Trascrivi');
    await page.waitForTimeout(3000);
    console.log('E3 toast:', await toast(page));
  }
});

test('E4 video con audio e avanzamento a metà', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await trascrittoreFinto(app, { ritardo: 2500 });
  const src = testServer.asset(wav(95), 'audio/wav');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px">
    <video id="v" src="${src}" width="320" height="180" controls style="background:#000"></video></body></html>`);
  const menu = await apriMenu(page, '#v');
  console.log('E4 voci:', (await menu.principale.innerText().catch(() => '')).replace(/\s+/g, ' '));
  await menu.scegli('Trascrivi');
  await expect.poll(async () => (await statoDi(app, page, '.sn-popup-meta'))?.testo || '', { timeout: 30_000 }).toMatch(/di/);
  await page.waitForTimeout(2800);
  console.log('E4 meta a metà:', (await statoDi(app, page, '.sn-popup-meta'))?.testo);
  await (await paginaDelloStrato(app, page)).screenshot({ path: join('tests', '.shots', 'g3-e4-meta.png') });
  await expect.poll(() => testoDelRiquadro(app, page), { timeout: 60_000 }).toMatch(/PEZZO-3/);
  await page.waitForTimeout(1500);
  console.log('E4 fine:', (await statoDi(app, page, '.sn-popup-meta'))?.testo, '|', await testoDelRiquadro(app, page));
  await (await paginaDelloStrato(app, page)).screenshot({ path: join('tests', '.shots', 'g3-e4-fine.png') });
  // Chiusura a metà di una seconda trascrizione: i pezzi smettono di partire.
  await clicca(app, page, '.sn-popup-close');
  await app.evaluate(() => { globalThis.__pezzi = []; globalThis.__chiamate = 0; });
  const m2 = await apriMenu(page, '#v');
  await m2.scegli('Trascrivi');
  await expect.poll(() => app.evaluate(() => globalThis.__chiamate), { timeout: 30_000 }).toBeGreaterThan(0);
  await clicca(app, page, '.sn-popup-close');
  const alla = await app.evaluate(() => globalThis.__chiamate);
  await page.waitForTimeout(8000);
  console.log('E4 chiamate alla chiusura', alla, 'dopo', await app.evaluate(() => globalThis.__chiamate));
});

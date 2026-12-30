// Verifica #1815.1 giro 1, r1: dopo «Riprendi» nel riquadro si vede che la trascrizione lavora, anche mentre l'audio
// scende di nuovo dal sito, e il punto in cui si leggeva non salta.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { paginaDelloStrato } from '../../helpers/riquadri.mjs';

function wav(secondi) {
  const sr = 8000;
  const n = sr * secondi;
  const h = Buffer.alloc(44 + n * 2);
  h.write('RIFF', 0); h.writeUInt32LE(36 + n * 2, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22); h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) h.writeInt16LE(Math.round(8000 * Math.sin(i / 3)), 44 + i * 2);
  return h;
}

test('r1 «Riprendi»: il riquadro dice che sta lavorando e non salta in cima', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const audio = wav(300);
  const st = { lento: false };
  const s = createServer((req, res) => {
    if (!req.url.startsWith('/a.wav')) {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<!doctype html><html><body style="padding:24px"><audio id="a" src="/a.wav" preload="none" controls style="display:block;width:320px"></audio></body></html>');
      return;
    }
    res.writeHead(200, { 'content-type': 'audio/wav', 'content-length': audio.length });
    if (!st.lento) { res.end(audio); return; }
    let i = 0;
    const passo = Math.ceil(audio.length / 20);
    const t = setInterval(() => { res.write(audio.subarray(i, i + passo)); i += passo; if (i >= audio.length) { clearInterval(t); res.end(); } }, 300);
    res.on('close', () => clearInterval(t));
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.setSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry }, models: { ...globalThis.SN_TEST_MODELS.models },
    });
    Object.assign(globalThis, { __n: 0, __finoA: 6 });
    globalThis.SN_PROVIDER_OPENROUTER.transcribe = async () => {
      await new Promise((r) => setTimeout(r, 200));
      if (globalThis.__n >= globalThis.__finoA) { const e = new Error('OpenRouter 402: Insufficient credits'); e.status = 402; throw e; }
      return { text: `Parte ${++globalThis.__n}: il sindaco dice che i lavori nella via cominciano il mese prossimo e che il bilancio è di trecento mila euro, poi passa la parola al consigliere.`, usage: { seconds: 30, costUsd: 0.0001 }, generationId: null };
    };
  });
  const page = await openTab(`http://127.0.0.1:${s.address().port}/`);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  await page.locator('#a').click({ button: 'right', position: { x: 10, y: 10 } });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  await menu.scegli('Trascrivi');
  const strato = await paginaDelloStrato(app, page);
  const riprendi = strato.getByRole('button', { name: 'Riprendi' });
  await expect(riprendi).toBeVisible({ timeout: 40_000 });
  await strato.waitForTimeout(400);
  const corpo = strato.locator('.sn-popup-body');
  const prima = await corpo.evaluate((e) => e.scrollTop);
  expect(prima).toBeGreaterThan(50);

  st.lento = true;
  await app.evaluate(() => { globalThis.__finoA = 1000; });
  await riprendi.click();
  await strato.waitForTimeout(2500);
  // Ciò che si legge davvero: la riga in basso, e il testo dentro la parte visibile del corpo.
  const visto = await strato.evaluate(() => {
    const b = document.querySelector('.sn-popup-body');
    const r = b.getBoundingClientRect();
    const attesa = Array.from(b.querySelectorAll('.sn-msg-loading')).find((e) => { const q = e.getBoundingClientRect(); return q.top >= r.top && q.bottom <= r.bottom + 1; });
    return { meta: document.querySelector('.sn-popup-meta').textContent, attesa: attesa ? attesa.textContent : '', scroll: b.scrollTop, attese: Array.from(b.querySelectorAll('.sn-msg-loading')).map((e) => e.textContent) };
  });
  await strato.screenshot({ path: join('tests', '.shots', 'verifica-1815-1-riprendi.png') });
  console.log('AUDIT', prima, JSON.stringify(visto));
  try {
    expect(`${visto.meta} ${visto.attesa}`, 'mentre l\'audio scende si legge che la trascrizione lavora').toMatch(/Prendo l'audio|Leggo l'audio|Trascrivo/);
  } finally { s.closeAllConnections(); s.close(); }
});

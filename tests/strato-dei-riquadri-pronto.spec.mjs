// #1509.2 — Quanto aspetta il primo riquadro su una pagina (lo strato sopra la scheda nasce lì) contro i successivi, e
// quanta memoria tiene uno strato pronto per scheda. Regole: patterns/i-riquadri-di-filo-su-un-sito-stanno-sopra-la-scheda.md

import { test, expect } from './fixtures/electron.mjs';
import { tastoSullaScheda } from './helpers/riquadri.mjs';

const pagina = '<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;padding:40px;font:16px sans-serif">'
  + '<p style="font-size:20px">Il <span id="parola">gatto</span> dorme.</p></body></html>';

async function modelloFinto(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.TRANSLATE_SELECTION]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const orig = globalThis.SN_PROVIDER_OPENROUTER;
    globalThis.SN_PROVIDER_OPENROUTER = {
      ...orig,
      streamComplete: async ({ onDelta }) => { onDelta('The cat sleeps.'); return { text: 'The cat sleeps.', usage: {} }; },
    };
  });
}

// Dal comando «traduci» allo strato a schermo col riquadro aperto, misurato nel main: ms, -1 se non arriva.
function traduciEMisura(app, url) {
  return app.evaluate(async ({ BrowserWindow }, u) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    const tm = win._filoTabs;
    const tab = tm.tabs.find((t) => { try { return t.view.webContents.getURL() === u; } catch (_) { return false; } });
    const wc = tab.view.webContents;
    const t0 = performance.now();
    globalThis.__filoShortcuts.dispatch('translate-selection', win);
    return new Promise((res) => {
      const iv = setInterval(() => {
        const s = tm.riquadri?.strati?.get(wc);
        if (s && s.visibile && s.aperti > 0) { clearInterval(iv); res(Math.round(performance.now() - t0)); }
        else if (performance.now() - t0 > 10_000) { clearInterval(iv); res(-1); }
      }, 2);
    });
  }, url);
}

// Il processo dello strato sopra la scheda: memoria in KB (working set e privata), null se lo strato non c'è.
function memoriaDelloStrato(app, url) {
  return app.evaluate(({ app: a, BrowserWindow }, u) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    const tm = win._filoTabs;
    const tab = tm.tabs.find((t) => { try { return t.view.webContents.getURL() === u; } catch (_) { return false; } });
    const s = tab && tm.riquadri?.strati?.get(tab.view.webContents);
    if (!s || s.vista.webContents.isDestroyed()) return null;
    const pid = s.vista.webContents.getOSProcessId();
    const m = a.getAppMetrics().find((x) => x.pid === pid);
    // Su Linux privateBytes non c'è: la parte propria del processo la dice /proc (Pss e pagine private).
    let proc = null;
    try {
      const testo = process.getBuiltinModule('node:fs').readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8');
      const kb = (k) => Number((testo.match(new RegExp(`^${k}:\\s+(\\d+)`, 'm')) || [])[1] || 0);
      proc = { pss: kb('Pss'), privata: kb('Private_Clean') + kb('Private_Dirty') };
    } catch (_) {}
    return m ? { pid, ws: m.memory.workingSetSize, privata: m.memory.privateBytes ?? null, proc } : null;
  }, url);
}

const aperti = (app, url) => app.evaluate(({ BrowserWindow }, u) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const tab = tm.tabs.find((t) => { try { return t.view.webContents.getURL() === u; } catch (_) { return false; } });
  const s = tab && tm.riquadri?.strati?.get(tab.view.webContents);
  return s ? s.aperti : -1;
}, url);

test('misura: primo riquadro su una pagina contro i successivi, e memoria di uno strato', async ({ app, openTab, testServer }) => {
  test.setTimeout(180_000);
  await modelloFinto(app);
  const primi = [];
  const dopo = [];
  const memorie = [];
  for (let i = 0; i < 3; i++) {
    const p = await testServer.openReady(openTab, pagina.replace('gatto', `gatto${i}`));
    await p.waitForTimeout(500);
    const url = p.url();
    await p.locator('#parola').dblclick();
    primi.push(await traduciEMisura(app, url));
    memorie.push(await memoriaDelloStrato(app, url));
    for (let j = 0; j < 2; j++) {
      await tastoSullaScheda(app, p, 'Escape');
      await expect.poll(() => aperti(app, url)).toBe(0);
      await p.locator('#parola').dblclick();
      dopo.push(await traduciEMisura(app, url));
    }
  }
  // Con lo strato preparato prima (come farebbe la scelta A o B): quanto ci mette a nascere, e il primo riquadro dopo.
  const preparati = [];
  const nascite = [];
  for (let i = 0; i < 3; i++) {
    const p = await testServer.openReady(openTab, pagina.replace('gatto', `micio${i}`));
    await p.waitForTimeout(500);
    const url = p.url();
    nascite.push(await app.evaluate(async ({ BrowserWindow }, u) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      const tab = tm.tabs.find((t) => { try { return t.view.webContents.getURL() === u; } catch (_) { return false; } });
      const t0 = performance.now();
      const s = tm.riquadri._strato(tab.view.webContents);
      return new Promise((res) => {
        const iv = setInterval(() => { if (s.pronta) { clearInterval(iv); res(Math.round(performance.now() - t0)); } }, 2);
      });
    }, url));
    await p.locator('#parola').dblclick();
    preparati.push(await traduciEMisura(app, url));
  }
  console.log(`[1509.2] primo riquadro ms: ${primi.join(', ')}; successivi ms: ${dopo.join(', ')}`);
  console.log(`[1509.2] strato preparato: nasce in ms ${nascite.join(', ')}; primo riquadro dopo ms ${preparati.join(', ')}`);
  console.log(`[1509.2] memoria strato KB: ${JSON.stringify(memorie)}`);
  expect(primi.every((x) => x > 0) && dopo.every((x) => x > 0)).toBe(true);
});

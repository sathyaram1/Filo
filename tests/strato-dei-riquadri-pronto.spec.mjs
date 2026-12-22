// #1509.2 — Un tasto destro o una selezione preparano lo strato sopra la scheda: il primo riquadro su una pagina non
// aspetta la sua nascita, e uno strato mai usato se ne va. Regole: patterns/i-riquadri-di-filo-su-un-sito-stanno-sopra-la-scheda.md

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

// Lo strato della pagina: { c'è, pronto, aperti, attesa del timer di rilascio in ms } o null.
const strato = (app, url) => app.evaluate(({ BrowserWindow }, u) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const tab = tm.tabs.find((t) => { try { return t.view.webContents.getURL() === u; } catch (_) { return false; } });
  const s = tab && tm.riquadri?.strati?.get(tab.view.webContents);
  if (!s || s.vista.webContents.isDestroyed()) return null;
  return { pronta: s.pronta, aperti: s.aperti, rilascioMs: s.timerVuoto && !s.timerVuoto._destroyed ? s.timerVuoto._idleTimeout : null };
}, url);
// Il rilascio dello strato vuoto, adesso invece che fra un minuto.
const scadeIlRilascio = (app, url) => app.evaluate(({ BrowserWindow }, u) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const tab = tm.tabs.find((t) => { try { return t.view.webContents.getURL() === u; } catch (_) { return false; } });
  const s = tm.riquadri.strati.get(tab.view.webContents);
  const scadenza = s.timerVuoto._onTimeout;
  clearTimeout(s.timerVuoto);
  scadenza();
}, url);

test('una selezione prepara lo strato: il primo riquadro sulla pagina arriva come i successivi', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await modelloFinto(app);
  const primi = [];
  const dopo = [];
  const memorie = [];
  for (let i = 0; i < 3; i++) {
    const p = await testServer.openReady(openTab, pagina.replace('gatto', `gatto${i}`));
    const url = p.url();
    expect(await strato(app, url), 'nessuno strato prima di un gesto').toBeNull();
    await p.locator('#parola').dblclick();
    // Il tempo di chi ha appena selezionato e sceglie cosa fare: lo strato intanto nasce.
    await expect.poll(async () => (await strato(app, url))?.pronta, { timeout: 5_000 }).toBe(true);
    primi.push(await traduciEMisura(app, url));
    memorie.push(await memoriaDelloStrato(app, url));
    await tastoSullaScheda(app, p, 'Escape');
    await expect.poll(() => aperti(app, url)).toBe(0);
    await p.locator('#parola').dblclick();
    dopo.push(await traduciEMisura(app, url));
  }
  console.log(`[1509.2] primo riquadro ms: ${primi.join(', ')}; successivi ms: ${dopo.join(', ')}`);
  console.log(`[1509.2] memoria strato KB: ${JSON.stringify(memorie)}`);
  // Senza strato pronto il primo arrivava in 280-590 ms (mediana 390); i successivi in 9-40.
  for (const ms of primi) expect(ms, `primo riquadro in ${ms} ms`).toBeGreaterThan(0);
  const mediana = [...primi].sort((a, b) => a - b)[1];
  expect(mediana, `primi in ${primi.join(', ')} ms`).toBeLessThan(Math.max(...dopo) + 150);
  for (const ms of primi) expect(ms, `primo riquadro in ${ms} ms`).toBeLessThan(270);
});

test('il tasto destro prepara lo strato; uno strato preparato e mai usato se ne va dopo il suo minuto', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const p = await testServer.openReady(openTab, pagina);
  const url = p.url();
  await p.locator('#parola').click({ button: 'right' });
  await expect.poll(async () => (await strato(app, url))?.pronta, { timeout: 5_000 }).toBe(true);
  await p.keyboard.press('Escape');
  const s = await strato(app, url);
  expect(s.aperti).toBe(0);
  expect(s.rilascioMs, 'il rilascio è armato anche senza riquadri').toBe(60_000);
  await scadeIlRilascio(app, url);
  await expect.poll(() => strato(app, url)).toBeNull();
});

// Lo strato parla col frame della pagina sotto: il suo documento vuoto non deve cancellare la bozza della pagina (#1832).
test('una bozza scritta e poi il tasto destro che prepara lo strato: la pulizia delle schede la lascia aperta', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const titoli = () => shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).tabs.map((t) => t.title));
  const protetta = () => shell.evaluate(async () => !!(await window.filoShell.tabs.snapshot()).tabs.find((t) => t.title === 'Bozza')?.formDirty);
  const p = await testServer.openReady(openTab, '<!doctype html><html><head><title>Bozza</title></head><body style="padding:30px">'
    + '<p id="frase">Una frase sulla pagina.</p><textarea id="t" style="width:320px;height:90px"></textarea></body></html>');
  await p.locator('#t').click();
  await p.keyboard.type('Risposta lunga scritta a mano e non ancora mandata');
  await expect.poll(protetta, { timeout: 8_000 }).toBe(true);
  await p.locator('#t').click({ button: 'right' });
  await expect.poll(async () => (await strato(app, p.url()))?.pronta, { timeout: 5_000 }).toBe(true);
  await p.keyboard.press('Escape');
  await testServer.openReady(openTab, '<!doctype html><title>Altra</title><p>altra pagina');
  await app.evaluate(async ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    globalThis.SN_TAB_TRIAGE_DECIDE = async ({ tabs }) => ({ decisions: tabs.map((t, i) => ({ i, action: 'archive', reason: 'pulizia' })) });
    return win._filoTabs.runAutoTriage({ trigger: 'manual' });
  });
  expect(await titoli()).toContain('Bozza');
  expect(await protetta()).toBe(true);
});

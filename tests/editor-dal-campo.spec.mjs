// #2389 — l'Editor nasce dal campo della chat: la bozza diventa un documento nuovo e lascia il campo, il velo cresce
// fino a dove l'editor disegna e torna nel campo alla chiusura, con la riduzione del movimento niente animazione, e
// nell'editor l'Aiuto di lato riscrive la parte selezionata. Fotogrammi dell'apertura in tests/.shots/editor-dal-campo/.

import { test, expect } from './fixtures/electron.mjs';
import { mkdirSync, rmSync, readdirSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { conLeCarteSotto } from './helpers/tastiHome.mjs';

const SHOTS = 'tests/.shots/editor-dal-campo';

async function finestraCon(app, prova) {
  const scadenza = Date.now() + 15_000;
  while (Date.now() < scadenza) {
    const w = app.windows().find((x) => { try { return prova(x.url()); } catch (_) { return false; } });
    if (w) { await w.waitForLoadState('domcontentloaded'); return w; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('pagina non trovata');
}

async function home(app) {
  const h = await finestraCon(app, (u) => u.startsWith('filo://newtab') && !u.includes('incognito'));
  await conLeCarteSotto(app, h);
  await expect(h.locator('#tieni .dash-carta[data-tipo="editor"]')).toBeVisible({ timeout: 15_000 });
  return h;
}

const davanti = (app) => app.evaluate(({ BrowserWindow }) => {
  const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
  const t = win._filoTabs.tabs.find((x) => x.id === win._filoTabs.activeId);
  return t ? t.url : '';
});
const documenti = (ed) => ed.evaluate(() => {
  try { return JSON.parse(localStorage.getItem('filo.editor.collection')).files.length; } catch (_) { return 0; }
});

test('la bozza del campo diventa un documento nuovo, il campo si svuota e l\'Aiuto sta di lato', async ({ app }) => {
  test.setTimeout(60_000);
  const h = await home(app);
  await h.fill('#input', 'Caro condominio,');
  await h.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-az.principale').click();
  await expect.poll(() => davanti(app), { timeout: 10_000 }).toMatch(/^filo:\/\/editor\/editor\.html\?file=/);
  const ed = await finestraCon(app, (u) => u.startsWith('filo://editor/'));
  await expect(ed.locator('#doc p').first()).toHaveText('Caro condominio,');
  await expect(h.locator('#input')).toHaveValue('');
  // Profilo nuovo: la bozza prende il posto del foglio bianco, niente «Documento senza titolo» vuoto accanto (#2389.1).
  await expect.poll(() => ed.evaluate(() => JSON.parse(localStorage.getItem('filo.editor.collection')).files
    .map((f) => JSON.stringify(f.content).includes('Caro condominio,')))).toEqual([true]);
  await expect(ed.locator('html > .sn-sidebar')).toBeVisible();
  await expect(ed.locator('.sn-sidebar-input textarea')).toHaveAttribute('placeholder', 'Chiedi al documento…');
  // Il cursore è nel documento, in fondo: si continua a scrivere.
  await ed.keyboard.type(' vi scrivo');
  await expect(ed.locator('#doc p').first()).toHaveText('Caro condominio, vi scrivo');
  mkdirSync(SHOTS, { recursive: true });
  await ed.screenshot({ path: `${SHOTS}/editor-arrivato.png` });

  // Una seconda bozza è un altro documento, nello stesso editor: la prima resta.
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    const t = win._filoTabs.tabs.find((x) => x.url.startsWith('filo://newtab'));
    win._filoTabs.activate(t.id);
  });
  await expect.poll(() => h.evaluate(() => !document.querySelector('.dash-velo-editor'))).toBe(true);
  const prima = await documenti(ed);
  // Righe rientrate: i paragrafi li fa la stessa regola degli appunti che Filo scrive nell'Editor.
  await h.fill('#input', '  Seconda lettera\n\n\tCon due paragrafi');
  // Dalla tastiera, Invio sulla carta: la stessa strada del bottone.
  await h.locator('#tieni .dash-carta[data-tipo="editor"]').focus();
  await h.keyboard.press('Enter');
  await expect.poll(() => davanti(app), { timeout: 10_000 }).toMatch(/^filo:\/\/editor\//);
  const ed2 = await finestraCon(app, (u) => u.startsWith('filo://editor/'));
  await expect(ed2.locator('#doc p')).toHaveText(['Seconda lettera', '', 'Con due paragrafi']);
  await expect.poll(() => documenti(ed2)).toBe(prima + 1);
  const tabsEditor = await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    return win._filoTabs.tabs.filter((x) => x.url.startsWith('filo://editor/')).length;
  });
  expect(tabsEditor).toBe(1);
});

test('col campo vuoto l\'Editor si apre come prima: nessun documento nuovo, nessun velo', async ({ app }) => {
  const h = await home(app);
  await h.fill('#input', '   ');
  await h.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-az.principale').click();
  await expect.poll(() => davanti(app), { timeout: 10_000 }).toBe('filo://editor/editor.html');
  const ed = await finestraCon(app, (u) => u.startsWith('filo://editor/'));
  await ed.waitForSelector('#doc');
  await ed.waitForTimeout(500);
  expect(await documenti(ed)).toBeLessThanOrEqual(1);
  expect(await h.evaluate(() => !!document.querySelector('.dash-velo-editor'))).toBe(false);
  await expect(h.locator('#input')).toHaveValue('   ');
});

// #3927 — anche col testo ingrandito dalle Preferenze, che è uno zoom della pagina.
for (const scala of [1, 1.5]) test(`testo ${scala * 100}%: il velo finisce dove l'editor disegna il testo, e alla chiusura torna nel campo`, async ({ app }) => {
  test.setTimeout(60_000);
  let h = await home(app);
  if (scala !== 1) {
    await h.evaluate((s) => window.filo.message({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { textScale: s } }), scala);
    await h.reload();
    h = await home(app);
    await expect.poll(() => h.evaluate(() => document.documentElement.style.zoom)).toBe(String(scala));
  }
  // Le misure del velo a ogni fotogramma dell'apertura.
  await h.evaluate(() => {
    window.__veli = [];
    const guarda = () => {
      const v = document.querySelector('.dash-velo-editor');
      const p = v && v.querySelector('.dash-velo-testo p');
      if (v) window.__veli.push({ box: v.getBoundingClientRect().toJSON(), testo: p ? p.getBoundingClientRect().toJSON() : null, stato: window.SN_DASH_EDITOR_CAMPO._stato() });
      requestAnimationFrame(guarda);
    };
    requestAnimationFrame(guarda);
  });
  const campo = await h.locator('#inputForm').boundingBox();
  await h.fill('#input', 'Caro condominio,');
  await h.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-az.principale').click();
  await expect.poll(() => davanti(app), { timeout: 10_000 }).toMatch(/^filo:\/\/editor\//);
  const ed = await finestraCon(app, (u) => u.startsWith('filo://editor/'));
  await expect(ed.locator('#doc p').first()).toHaveText('Caro condominio,');
  const veli = await h.evaluate(() => window.__veli);
  expect(veli.length).toBeGreaterThan(3);
  // Parte dal campo e arriva a tutta la finestra.
  expect(Math.abs(veli[0].box.left - campo.x)).toBeLessThan(40);
  const ultimo = veli[veli.length - 1];
  expect(Math.abs(ultimo.box.width - await h.evaluate(() => innerWidth))).toBeLessThan(2);
  const vero = await ed.evaluate(() => {
    const r = document.createRange();
    r.selectNodeContents(document.querySelector('#doc p'));
    return document.querySelector('#doc p').getBoundingClientRect().toJSON();
  });
  // Nessun salto: l'ultimo fotogramma del velo ha il testo dove l'editor lo disegna.
  expect(Math.abs(ultimo.testo.left - vero.left)).toBeLessThan(2);
  expect(Math.abs(ultimo.testo.top - vero.top)).toBeLessThan(2);
  expect(Math.abs(ultimo.testo.height - vero.height)).toBeLessThan(2);

  // Chiuso l'editor, la home torna davanti e il velo si restringe nel campo, poi sparisce.
  await h.evaluate(() => { window.__veli = []; });
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    const t = win._filoTabs.tabs.find((x) => x.url.startsWith('filo://editor/'));
    win._filoTabs.closeTab(t.id);
  });
  await expect.poll(() => davanti(app)).toMatch(/^filo:\/\/newtab/);
  await expect.poll(() => h.evaluate(() => !document.querySelector('.dash-velo-editor'))).toBe(true);
  const ritorno = await h.evaluate(() => window.__veli);
  const primoRitorno = ritorno.find((v) => v.stato && v.stato.stato === 'chiude');
  expect(primoRitorno).toBeTruthy();
  // Il ritorno parte da dove l'editor disegnava: nessun salto al primo fotogramma.
  expect(Math.abs(primoRitorno.box.width - ultimo.box.width)).toBeLessThan(ultimo.box.width * 0.1);
  expect(Math.abs(primoRitorno.box.left - ultimo.box.left)).toBeLessThan(20);
  const fine = ritorno[ritorno.length - 1];
  expect(fine.box.width).toBeLessThan(campo.width + 30);
  await expect(h.locator('#input')).toHaveValue('');
  await expect(h.locator('#input')).toBeFocused();
});

// L'ora in cui il campo si svuota (dalla pagina, non a campionamento: una home nascosta ha i timer rallentati) e quella
// in cui l'editor viene davanti (dal main), sullo stesso orologio.
async function orologi(app, h) {
  await h.evaluate(() => {
    window.__vuotoAlle = null;
    const input = document.getElementById('input');
    const p = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
    Object.defineProperty(input, 'value', {
      configurable: true, get() { return p.get.call(this); },
      set(v) { if (v === '' && window.__vuotoAlle == null) window.__vuotoAlle = Date.now(); p.set.call(this, v); },
    });
  });
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const attiva = tm.activate.bind(tm);
    globalThis.__editorDavantiAlle = null;
    tm.activate = (id, ...resto) => {
      const t = tm.tabs.find((x) => x.id === id);
      if (t && t.url.startsWith('filo://editor/') && globalThis.__editorDavantiAlle == null) globalThis.__editorDavantiAlle = Date.now();
      return attiva(id, ...resto);
    };
  });
  return async () => ({ vuoto: await h.evaluate(() => window.__vuotoAlle), davanti: await app.evaluate(() => globalThis.__editorDavantiAlle) });
}

test('con la riduzione del movimento l\'editor si apre senza animazione, e il testo resta nel campo finché non è davanti', async ({ app }) => {
  const h = await home(app);
  await h.emulateMedia({ reducedMotion: 'reduce' });
  await h.evaluate(() => {
    window.__velo = false;
    new MutationObserver(() => { if (document.querySelector('.dash-velo-editor')) window.__velo = true; }).observe(document.body, { childList: true });
  });
  const ore = await orologi(app, h);
  await h.fill('#input', 'Caro condominio,');
  await h.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-az.principale').click();
  await expect.poll(() => davanti(app), { timeout: 10_000 }).toMatch(/^filo:\/\/editor\//);
  const ed = await finestraCon(app, (u) => u.startsWith('filo://editor/'));
  await expect(ed.locator('#doc p').first()).toHaveText('Caro condominio,');
  expect(await h.evaluate(() => window.__velo)).toBe(false);
  await expect(h.locator('#input')).toHaveValue('');
  // #2389.1 — prima il testo era sparito dal campo quasi un secondo prima dell'editor: non si vedeva da nessuna parte.
  const { vuoto, davanti: avanti } = await ore();
  expect(vuoto).not.toBeNull();
  expect(vuoto).toBeGreaterThanOrEqual(avanti - 5);
  expect(vuoto - avanti).toBeLessThan(300);
});

// #2389.1 — la voce «Durata del campo che diventa l'Editor» in Preferenze, Avanzate, arriva al velo della home.
async function durataNellePreferenze(app, openTab, valore) {
  const pref = await openTab('filo://preferences/preferences.html');
  const riga = pref.locator('.sn-token-row[data-token="editor.campo.durata"]');
  await riga.locator('input').first().fill(valore);
  await riga.locator('input').first().blur();
  await expect(riga.locator('.sn-token-error')).toBeHidden();
  await expect.poll(() => app.evaluate(async () => ((await globalThis.SN_STORAGE.getSettings()).themeTokens || {})['editor.campo.durata'])).toBe(valore);
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    tm.closeTab(tm.tabs.find((x) => x.url.startsWith('filo://preferences')).id);
    tm.activate(tm.tabs.find((x) => x.url.startsWith('filo://newtab')).id);
  });
  await expect.poll(() => davanti(app)).toMatch(/^filo:\/\/newtab/);
  const h = await home(app);
  await expect.poll(() => h.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--dash-editor-campo').trim())).toBe(valore);
  return h;
}

test('la durata scelta nelle Preferenze allunga il velo, e a zero l\'editor si apre senza', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  let h = await durataNellePreferenze(app, openTab, '1.5s');
  await h.evaluate(() => {
    window.__veli = [];
    const guarda = () => {
      const v = document.querySelector('.dash-velo-editor');
      const s = window.SN_DASH_EDITOR_CAMPO._stato();
      if (v && s && s.stato === 'apre') window.__veli.push({ t: performance.now(), w: v.getBoundingClientRect().width });
      requestAnimationFrame(guarda);
    };
    requestAnimationFrame(guarda);
  });
  await h.fill('#input', 'Piano piano');
  await h.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-az.principale').click();
  await expect.poll(() => davanti(app), { timeout: 15_000 }).toMatch(/^filo:\/\/editor\//);
  const veli = await h.evaluate(() => ({ f: window.__veli, vw: window.innerWidth }));
  const pieno = veli.f.find((v) => v.w >= veli.vw - 1);
  expect(pieno, 'il velo non arriva a tutta la finestra').toBeTruthy();
  const crescita = pieno.t - veli.f[0].t;
  expect(crescita).toBeGreaterThan(1200);
  expect(crescita).toBeLessThan(2500);

  h = await durataNellePreferenze(app, openTab, '0ms');
  await h.evaluate(() => {
    window.__velo = false;
    new MutationObserver(() => { if (document.querySelector('.dash-velo-editor')) window.__velo = true; }).observe(document.body, { childList: true });
  });
  await h.fill('#input', 'Subito');
  await h.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-az.principale').click();
  await expect.poll(() => davanti(app), { timeout: 10_000 }).toMatch(/^filo:\/\/editor\//);
  const ed = await finestraCon(app, (u) => u.startsWith('filo://editor/'));
  await expect(ed.locator('#doc p').first()).toHaveText('Subito');
  expect(await h.evaluate(() => window.__velo)).toBe(false);
  await expect(h.locator('#input')).toHaveValue('');
});

// #2389.1 — la scheda Editor compare subito nella barra: chiusa mentre l'editor si prepara, la home torna com'era.
test('l\'editor chiuso mentre arriva: la home non resta sotto il velo, e il testo è nel documento', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  // Un velo lungo: la chiusura cade di sicuro mentre l'editor si prepara sotto la home.
  const h = await durataNellePreferenze(app, openTab, '4s');
  await h.fill('#input', 'Chiudo a metà');
  await h.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-az.principale').click();
  const ed = await finestraCon(app, (u) => u.startsWith('filo://editor/'));
  await expect.poll(() => ed.locator('#doc').innerText(), { timeout: 8000, intervals: [20] }).toContain('Chiudo a metà');
  expect(await davanti(app)).toMatch(/^filo:\/\/newtab/);
  await expect(h.locator('.dash-velo-editor')).toHaveCount(1);
  const chiusa = Date.now();
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    tm.closeTab(tm.tabs.find((x) => x.url.startsWith('filo://editor/')).id);
  });
  await expect(h.locator('.dash-velo-editor')).toHaveCount(0, { timeout: 1500 });
  expect(Date.now() - chiusa).toBeLessThan(1500);
  expect(await davanti(app)).toMatch(/^filo:\/\/newtab/);
  // Il campo risponde, ed è vuoto: il testo sta nel documento, che l'Editor riaperto mostra.
  await h.locator('#input').click({ timeout: 3000 });
  await h.keyboard.type('ok');
  await expect(h.locator('#input')).toHaveValue('ok');
  // La carta dell'Editor lo sa senza che la home cambi scheda (#2820).
  const carta = h.locator('#tieni .dash-carta[data-tipo="editor"]');
  await expect(carta.locator('.dash-carta-stato')).toHaveText('1 documento', { timeout: 3000 });
  await expect(carta.locator('.dash-carta-az.principale')).toHaveText('Apri l’Editor');
  mkdirSync(SHOTS, { recursive: true });
  await h.screenshot({ path: `${SHOTS}/chiuso-mentre-arriva.png` });
  const ed2 = await openTab('filo://editor/editor.html');
  await expect.poll(() => ed2.evaluate(() => JSON.parse(localStorage.getItem('filo.editor.collection')).files
    .some((f) => JSON.stringify(f.content).includes('Chiudo a metà')))).toBe(true);
});

// #2820.1 — in incognito l'Editor salva solo in memoria: la carta della home incognito lo sa lo stesso, e la finestra
// normale non sente niente.
test('in incognito l\'editor chiuso mentre arriva: la carta conta il documento, la finestra normale no', async ({ app, openTab, shell }) => {
  test.setTimeout(90_000);
  const normale = await durataNellePreferenze(app, openTab, '4s');
  await normale.evaluate(() => {
    window.__annunciEditor = 0;
    chrome.runtime.onMessage.addListener((m) => { if (m && m.type === 'editor_documenti_cambiati') window.__annunciEditor++; });
  });
  await shell.evaluate(() => window.filoShell.openIncognito());
  // Le due home hanno lo stesso indirizzo: quella della finestra incognito la segna il main.
  await expect.poll(() => app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito);
    const t = w && w._filoTabs && w._filoTabs.tabs[0];
    if (!t || !t.view || !String(t.view.webContents.getURL()).startsWith('filo://newtab')) return false;
    try { await t.view.webContents.executeJavaScript('document.documentElement.dataset.provaIncognito = "1"; true'); } catch (_) { return false; }
    return true;
  }), { timeout: 10_000 }).toBe(true);
  let h = null;
  await expect.poll(async () => {
    for (const w of app.windows()) {
      if (!w.url().startsWith('filo://newtab')) continue;
      if (await w.evaluate(() => document.documentElement.dataset.provaIncognito === '1').catch(() => false)) { h = w; return true; }
    }
    return false;
  }, { timeout: 10_000 }).toBe(true);
  const carta = h.locator('#tieni .dash-carta[data-tipo="editor"]');
  await expect(carta.locator('.dash-carta-stato')).toHaveText('nessun documento', { timeout: 15_000 });
  await expect.poll(() => h.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--dash-editor-campo').trim())).toBe('4s');
  const davantiIncognito = () => app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && w._filoIncognito)._filoTabs;
    const t = tm.tabs.find((x) => x.id === tm.activeId);
    return t ? t.url : '';
  });

  await h.fill('#input', 'Segreto a metà');
  await carta.locator('.dash-carta-az.principale').click();
  const ed = await finestraCon(app, (u) => u.startsWith('filo://editor/'));
  await expect.poll(() => ed.locator('#doc').innerText(), { timeout: 8000, intervals: [20] }).toContain('Segreto a metà');
  expect(await davantiIncognito()).toMatch(/^filo:\/\/newtab/);
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && w._filoIncognito)._filoTabs;
    tm.closeTab(tm.tabs.find((x) => x.url.startsWith('filo://editor/')).id);
  });
  await expect(h.locator('.dash-velo-editor')).toHaveCount(0, { timeout: 1500 });
  expect(await davantiIncognito()).toMatch(/^filo:\/\/newtab/);
  await expect(carta.locator('.dash-carta-stato')).toHaveText('1 documento', { timeout: 3000 });
  await expect(carta.locator('.dash-carta-az.principale')).toHaveText('Apri l’Editor');
  mkdirSync(SHOTS, { recursive: true });
  await h.screenshot({ path: `${SHOTS}/incognito-chiuso-mentre-arriva.png` });

  // La finestra normale non ha sentito l'incognito, e il suo Editor resta vuoto.
  expect(await normale.evaluate(() => window.__annunciEditor)).toBe(0);
  await expect(normale.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-stato')).toHaveText('nessun documento');
});

test('nell\'editor l\'Aiuto vede la selezione e «riscrivilo più breve» cambia solo quel paragrafo', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__aiutoVisto = [];
    // Il documento sta nel contesto del passo, in testa all'ultimo messaggio accanto allo screenshot (#1098).
    const tuttoIlTesto = (messages) => messages.map((m) => (typeof m.content === 'string' ? m.content
      : (Array.isArray(m.content) ? m.content.filter((p) => p && p.type === 'text').map((p) => p.text).join('\n') : ''))).join('\n');
    const risponde = async ({ attempts, messages }) => {
      const sistema = String((messages.find((m) => m.role === 'system') || {}).content || '');
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, finishReason: 'stop' };
      if (!sistema.includes('# Protocollo di risposta')) return { ...base, text: 'ok' };
      globalThis.__aiutoVisto.push(tuttoIlTesto(messages));
      return { ...base, text: JSON.stringify({ text: 'Fatto: più breve.', formatta: [{ op: 'riscrivi', target: 'selection', testo: 'Ci vediamo giovedì.' }] }) };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = risponde;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = risponde;
  });
  const ed = await openTab('filo://editor/editor.html');
  await ed.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1' && typeof window.SN_SIDEBAR?.open === 'function');
  await ed.evaluate(() => {
    const doc = document.getElementById('doc');
    doc.innerHTML = '<p>Caro condominio,</p><p>vi scrivo per dirvi che la riunione di giovedì sera, quella sulle spese, si farà come previsto nella sala comune.</p><p>Saluti</p>';
    doc.dispatchEvent(new Event('input', { bubbles: true }));
  });
  // Il paragrafo selezionato col triplo clic, come l'utente.
  await ed.locator('#doc p').nth(1).click({ clickCount: 3 });
  await ed.evaluate(() => window.SN_SIDEBAR.open());
  await expect(ed.locator('.sn-sidebar')).toBeVisible();
  await ed.fill('.sn-sidebar-input textarea', 'riscrivilo più breve');
  await ed.press('.sn-sidebar-input textarea', 'Enter');
  await expect(ed.locator('.sn-sidebar-msg-assistant').last()).toContainText('più breve');
  await expect(ed.locator('#doc p')).toHaveText(['Caro condominio,', 'Ci vediamo giovedì.', 'Saluti']);
  const visto = await app.evaluate(() => globalThis.__aiutoVisto.join('\n'));
  expect(visto).toContain('La parte del documento che l\'utente ha selezionato');
  expect(visto).toMatch(/selezionato[\s\S]*vi scrivo per dirvi che la riunione/);
  expect(visto).toContain('"op":"riscrivi"');
  // Annullabile, come le altre modifiche di Filo.
  await expect(ed.locator('.ed-toast-action', { hasText: 'Annulla' })).toBeVisible();
  // L'avviso sta sotto l'Aiuto aperto: il clic arriva al bottone come lo manda la tastiera.
  await ed.locator('.ed-toast-action', { hasText: 'Annulla' }).evaluate((b) => b.click());
  await expect(ed.locator('#doc p').nth(1)).toContainText('vi scrivo per dirvi');

  // Senza selezione il modello non ha la parte da riscrivere, e una «riscrivi» non tocca niente.
  await ed.locator('#doc p').first().click();
  await ed.fill('.sn-sidebar-input textarea', 'riscrivilo più breve');
  await ed.press('.sn-sidebar-input textarea', 'Enter');
  await expect(ed.locator('.sn-sidebar-msg-assistant').last()).toContainText('Selezionala di nuovo');
  await expect(ed.locator('#doc p').nth(1)).toContainText('vi scrivo per dirvi');
  const ultimo = await app.evaluate(() => globalThis.__aiutoVisto[globalThis.__aiutoVisto.length - 1]);
  expect(ultimo).toContain('digli di selezionarla');
});

// #2389.1 — le strade di «riscrivi» oltre il paragrafo che diventa un paragrafo: blocchi fusi e ricreati senza
// mescolare né perdere il testo intorno, e una selezione oltre il tetto che il modello ha visto a metà non si tocca.
test('«riscrivi» su più paragrafi tiene il testo intorno, e una selezione troppo lunga non si riscrive', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__aiutoVisto = [];
    const tuttoIlTesto = (messages) => messages.map((m) => (typeof m.content === 'string' ? m.content
      : (Array.isArray(m.content) ? m.content.filter((p) => p && p.type === 'text').map((p) => p.text).join('\n') : ''))).join('\n');
    const risponde = async ({ attempts, messages }) => {
      const sistema = String((messages.find((m) => m.role === 'system') || {}).content || '');
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, finishReason: 'stop' };
      if (!sistema.includes('# Protocollo di risposta')) return { ...base, text: 'ok' };
      globalThis.__aiutoVisto.push(tuttoIlTesto(messages));
      return { ...base, text: JSON.stringify({ text: 'Fatto.', formatta: [{ op: 'riscrivi', target: 'selection', testo: globalThis.__riscritto }] }) };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = risponde;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = risponde;
  });
  const ed = await openTab('filo://editor/editor.html');
  await ed.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1' && typeof window.SN_SIDEBAR?.open === 'function');
  await ed.evaluate(() => window.SN_SIDEBAR.open());
  await expect(ed.locator('.sn-sidebar')).toBeVisible();
  const foglio = (html) => ed.evaluate((h) => {
    const doc = document.getElementById('doc');
    doc.innerHTML = h;
    doc.dispatchEvent(new Event('input', { bubbles: true }));
  }, html);
  // Seleziona da `da` (paragrafo, carattere) ad `a`, come un trascinamento del mouse.
  const seleziona = async (da, a) => {
    await ed.evaluate(([x, y]) => {
      const ps = document.querySelectorAll('#doc p');
      const r = document.createRange();
      r.setStart(ps[x[0]].firstChild, x[1] === -1 ? ps[x[0]].firstChild.length : x[1]);
      r.setEnd(ps[y[0]].firstChild, y[1] === -1 ? ps[y[0]].firstChild.length : y[1]);
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(r);
    }, [da, a]);
    await ed.waitForTimeout(50);
  };
  const chiedi = async (domanda, riscritto) => {
    const prima = await ed.locator('.sn-sidebar-msg-assistant').count();
    await app.evaluate((_e, t) => { globalThis.__riscritto = t; }, riscritto);
    await ed.fill('.sn-sidebar-input textarea', domanda);
    await ed.press('.sn-sidebar-input textarea', 'Enter');
    await expect(ed.locator('.sn-sidebar-msg-assistant')).toHaveCount(prima + 1);
    return ed.locator('.sn-sidebar-msg-assistant').last();
  };
  const TRE = '<p>Caro condominio,</p><p>vi scrivo per la riunione di giovedì.</p><p>Saluti</p>';

  // Due paragrafi selezionati per intero diventano uno.
  await foglio(TRE);
  await seleziona([0, 0], [1, -1]);
  await chiedi('riscrivili in uno', 'Caro condominio, ci vediamo giovedì.');
  await expect(ed.locator('#doc p')).toHaveText(['Caro condominio, ci vediamo giovedì.', 'Saluti']);

  // Una selezione a cavallo di due paragrafi, con un testo nuovo di due: l'inizio del primo e la fine del secondo restano.
  await foglio(TRE);
  await seleziona([0, 5], [1, 9]);
  await chiedi('riscrivi questo pezzo', 'gentili vicini,\nvi aspetto');
  await expect(ed.locator('#doc p')).toHaveText(['Caro gentili vicini,', 'vi aspetto per la riunione di giovedì.', 'Saluti']);

  // Un paragrafo che diventa tre, fra due che non si toccano.
  await foglio(TRE);
  await seleziona([1, 0], [1, -1]);
  await chiedi('dividilo', 'Uno.\nDue.\nTre.');
  await expect(ed.locator('#doc p')).toHaveText(['Caro condominio,', 'Uno.', 'Due.', 'Tre.', 'Saluti']);

  // Oltre i centomila caratteri il modello ne vede solo l'inizio: la riscrittura non si fa, niente sparisce.
  const lungo = 'parola '.repeat(16_000).trim();
  await foglio(`<p>Inizio</p><p>${lungo}</p><p>Fine</p>`);
  await seleziona([1, 0], [1, -1]);
  const risposta = await chiedi('riscrivilo più breve', 'Breve.');
  await expect(risposta).toContainText('Non ho cambiato il testo');
  await expect(ed.locator('#doc p')).toHaveCount(3);
  expect(await ed.locator('#doc p').nth(1).evaluate((p) => p.textContent.length)).toBe(lungo.length);
  const visto = await app.evaluate(() => globalThis.__aiutoVisto[globalThis.__aiutoVisto.length - 1]);
  expect(visto).toContain('È troppo lunga');
  expect(visto).toContain('digli di selezionarla');
});

// La finestra a schermo: i fotogrammi sono quelli che compone X, la cosa che vede l'utente.
test.describe('a schermo', () => {
  test.use({ envInPiu: { FILO_HIDE_WINDOW: '0' } });
// 2,2 secondi della pagina a 30 fotogrammi, con `azione` lanciata dopo 300 ms; torna i fotogrammi «bianchi», quelli con
// più di un terzo dell'area pagina in bianco pieno: lo sfondo di Filo non lo è mai.
async function fotogrammiBianchi(app, nome, azione) {
  const area = await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    const c = win.getContentBounds();
    const a = win._filoTabs._areaPagina();
    return { x: c.x + a.x, y: c.y + a.y, w: a.width, h: a.height };
  });
  const cartella = join(SHOTS, 'fotogrammi', nome);
  rmSync(cartella, { recursive: true, force: true });
  mkdirSync(cartella, { recursive: true });
  const w = area.w - (area.w % 2);
  const hh = area.h - (area.h % 2);
  const rec = spawn('ffmpeg', ['-loglevel', 'error', '-f', 'x11grab', '-framerate', '30', '-video_size', `${w}x${hh}`,
    '-i', `${process.env.DISPLAY}+${area.x},${area.y}`, '-t', '2.2', join(cartella, 'f%03d.png')]);
  let errore = '';
  rec.stderr.on('data', (b) => { errore += b; });
  const finito = new Promise((ok) => rec.on('exit', ok));
  await new Promise((r) => setTimeout(r, 300));
  await azione();
  await finito;
  const file = readdirSync(cartella).filter((f) => f.endsWith('.png')).sort();
  expect(file.length, `ffmpeg: ${errore} area ${JSON.stringify(area)}`).toBeGreaterThan(20);
  return app.evaluate(async ({ nativeImage }, percorsi) => {
    const out = [];
    for (const n of percorsi) {
      const buf = nativeImage.createFromPath(n).toBitmap();
      let bianco = 0;
      for (let i = 0; i < buf.length; i += 16) if (buf[i] > 250 && buf[i + 1] > 250 && buf[i + 2] > 250) bianco++;
      if (bianco / (buf.length / 16) > 0.33) out.push(n);
    }
    return out;
  }, file.map((f) => join(process.cwd(), cartella, f)));
}

test('fotogrammi dell\'apertura e della chiusura: nessun fotogramma bianco fra la home e l\'editor', async ({ app }) => {
  test.skip(process.platform !== 'linux' || !process.env.DISPLAY || spawnSync('ffmpeg', ['-version']).status !== 0, 'fotogrammi solo con ffmpeg su X');
  test.setTimeout(60_000);
  const h = await home(app);
  await h.fill('#input', 'Caro condominio,\nvi scrivo per la riunione di giovedì.');
  const apertura = await fotogrammiBianchi(app, 'apertura', () => h.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-az.principale').click());
  expect(apertura).toEqual([]);
  await expect.poll(() => davanti(app), { timeout: 10_000 }).toMatch(/^filo:\/\/editor\//);
  // #2389.1 — il ritorno: la home, rimasta nascosta, torna a disegnarsi col velo a tutta finestra.
  const chiusura = await fotogrammiBianchi(app, 'chiusura', () => app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    tm.closeTab(tm.tabs.find((x) => x.url.startsWith('filo://editor/')).id);
  }));
  expect(chiusura).toEqual([]);
  await expect(h.locator('.dash-velo-editor')).toHaveCount(0);
});
});

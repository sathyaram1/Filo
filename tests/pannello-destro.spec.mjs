// #1433 — L'Editor senza griglia: foglio a tutta larghezza, strumenti nel pannello che si apre dal bordo destro, chat
// come Aiuto. Qui i gesti di Playwright (clic, tasti, trascinamenti nella pagina); il bordo col puntatore vero sta in
// tests/pannello-destro-bordo.spec.mjs. Modello finto nel main: il resto è il codice vero.

import { test, expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const EDITOR = 'filo://editor/editor.html';
const SHOTS = 'tests/.shots';

async function apriEditor(openTab) {
  const ed = await openTab(EDITOR);
  await ed.waitForSelector('#doc');
  await ed.waitForFunction(() => document.querySelector('.pd-pannello') && document.querySelector('.pd-elemento[data-elemento="word-count"]'));
  return ed;
}
const aperto = (ed) => ed.evaluate(() => document.documentElement.classList.contains('pd-aperto'));
const elementi = (ed) => ed.evaluate(() => [...document.querySelectorAll('.pd-elementi > .pd-elemento')].map((n) => n.dataset.elemento));

async function premi(app, key, modifiers = []) {
  await app.evaluate(({ BrowserWindow }, { key, modifiers }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    const t = win._filoTabs.tabs.find((x) => x.id === win._filoTabs.activeId);
    const wc = t.view.webContents;
    wc.focus();
    wc.sendInputEvent({ type: 'keyDown', keyCode: key, modifiers });
    wc.sendInputEvent({ type: 'keyUp', keyCode: key, modifiers });
  }, { key, modifiers });
}

test('l\'Editor non ha più griglia né splitter: il foglio prende tutta la larghezza, il testo resta al centro', async ({ openTab }) => {
  const ed = await apriEditor(openTab);
  const m = await ed.evaluate(() => {
    const wrap = document.getElementById('docWrap').getBoundingClientRect();
    const docR = document.getElementById('doc').getBoundingClientRect();
    return {
      griglia: !!document.querySelector('#grid, .ed-grid, #splitter, .ed-splitter, #sidebar, .ed-module, #settingsView'),
      larghezza: wrap.width, finestra: window.innerWidth,
      centro: (docR.left + docR.right) / 2,
    };
  });
  expect(m.griglia).toBe(false);
  expect(m.larghezza).toBeGreaterThan(m.finestra - 2);
  // La colonna di testo è centrata nel foglio (la barra di scorrimento a destra sposta il centro di qualche pixel).
  expect(Math.abs(m.centro - m.finestra / 2)).toBeLessThan(16);
  expect(await aperto(ed)).toBe(false);
  expect(await elementi(ed)).toEqual(['word-count', 'search-replace', 'comment']);
});

test('il conteggio nel pannello cambia scrivendo; Ctrl+\\ apre e chiude il pannello; un clic sul foglio lo chiude', async ({ app, openTab }) => {
  const ed = await apriEditor(openTab);
  await ed.click('#doc');
  await ed.keyboard.type('uno due tre');
  await expect(ed.locator('.pd-elemento[data-elemento="word-count"] .wc-num')).toHaveText('3');
  await ed.keyboard.type(' quattro');
  await expect(ed.locator('.pd-elemento[data-elemento="word-count"] .wc-num')).toHaveText('4');

  await premi(app, '\\', ['control']);
  await expect.poll(() => aperto(ed)).toBe(true);
  await expect(ed.locator('.pd-pannello')).toBeVisible();
  const vw = await ed.evaluate(() => window.innerWidth);
  // Finito di scivolare dentro, il pannello sta alla sinistra della barra di scorrimento.
  await expect.poll(async () => { const b = await ed.locator('.pd-pannello').boundingBox(); return b.x + b.width; }).toBeLessThan(vw - 4);
  await premi(app, '\\', ['control']);
  await expect.poll(() => aperto(ed)).toBe(false);

  await premi(app, '\\', ['control']);
  await expect.poll(() => aperto(ed)).toBe(true);
  await ed.mouse.click(200, 300);
  await expect.poll(() => aperto(ed)).toBe(false);
});

test('Ctrl+F apre il pannello sul campo di Cerca e sostituisci, e la ricerca trova nel foglio', async ({ app, openTab }) => {
  const ed = await apriEditor(openTab);
  await ed.click('#doc');
  await ed.keyboard.type('il gatto e il cane');
  await premi(app, 'F', ['control']);
  await expect.poll(() => aperto(ed)).toBe(true);
  await expect(ed.locator('.pd-elemento[data-elemento="search-replace"] [data-sr="find"]')).toBeFocused();
  await ed.keyboard.type('il');
  await expect(ed.locator('#doc mark.ed-find-hit')).toHaveCount(2);
});

test('il lucchetto tiene aperto il pannello e il foglio si restringe; sbloccato si apre sopra senza spostare il testo', async ({ app, openTab }) => {
  const ed = await apriEditor(openTab);
  await ed.click('#doc');
  await ed.keyboard.type('Testo di prova abbastanza lungo da riempire una riga della colonna centrale del foglio.');
  const destroTesto = () => ed.evaluate(() => document.getElementById('doc').getBoundingClientRect().right);
  const prima = await destroTesto();

  await ed.evaluate(() => document.querySelector('.pd-striscia').click());
  await expect.poll(() => aperto(ed)).toBe(true);
  await ed.waitForTimeout(400);
  expect(await destroTesto(), 'sbloccato il pannello copre, il testo non si sposta').toBe(prima);

  await ed.click('.pd-lucchetto');
  await expect.poll(() => ed.evaluate(() => document.documentElement.classList.contains('pd-bloccato'))).toBe(true);
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).pannelloDestro.bloccato)).toBe(true);
  await ed.waitForTimeout(400);
  const pan = await ed.locator('.pd-pannello').boundingBox();
  expect(await destroTesto(), 'bloccato il foglio si stringe e il testo resta a sinistra del pannello').toBeLessThanOrEqual(pan.x);
  // Bloccato, un clic sul foglio non lo chiude.
  await ed.mouse.click(150, 300);
  await ed.waitForTimeout(300);
  expect(await aperto(ed)).toBe(true);
  mkdirSync(SHOTS, { recursive: true });
  await ed.screenshot({ path: `${SHOTS}/pannello-destro-bloccato.png` });

  await ed.click('.pd-lucchetto');
  await expect.poll(() => ed.evaluate(() => document.documentElement.classList.contains('pd-bloccato'))).toBe(false);
  await ed.mouse.click(150, 300);
  await expect.poll(() => aperto(ed)).toBe(false);
});

test('il «+» mostra tutti gli strumenti: uno trascinato dentro resta dopo il riavvio, uno tolto sparisce', async () => {
  test.setTimeout(120_000);
  const userData = cartellaTemporanea('filo-pannello-');
  const env = { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' };
  const avvia = async () => {
    const app = await electron.launch({ args: [...argomentiScala, '.'], cwd: APP_ROOT, env });
    const shell = await primaFinestra(app);
    await shell.waitForLoadState('domcontentloaded');
    await shell.evaluate((u) => window.filoShell.tabs.open(u), EDITOR);
    let ed = null;
    await expect.poll(() => Boolean(ed = app.windows().find((w) => { try { return w.url().startsWith(EDITOR); } catch (_) { return false; } })), { timeout: 15_000 }).toBe(true);
    await ed.waitForSelector('.pd-elemento[data-elemento="word-count"]', { state: 'attached' });
    return { app, ed };
  };
  try {
    let { app, ed } = await avvia();
    await ed.evaluate(() => document.querySelector('.pd-striscia').click());
    await expect.poll(() => aperto(ed)).toBe(true);
    await ed.click('.pd-piu');
    await expect(ed.locator('.pd-catalogo')).toBeVisible();
    await expect(ed.locator('.pd-catalogo .pd-voce[data-elemento="bold"]')).toBeVisible();
    mkdirSync(SHOTS, { recursive: true });
    await ed.screenshot({ path: `${SHOTS}/pannello-destro-espanso.png` });

    // Il grassetto trascinato fra Conteggio e Cerca e sostituisci.
    const voce = await ed.locator('.pd-catalogo .pd-voce[data-elemento="bold"]').boundingBox();
    const meta = await ed.locator('.pd-elemento[data-elemento="search-replace"]').boundingBox();
    await ed.mouse.move(voce.x + voce.width / 2, voce.y + voce.height / 2);
    await ed.mouse.down();
    await ed.mouse.move(voce.x + 20, voce.y - 20, { steps: 4 });
    await ed.mouse.move(meta.x + meta.width / 2, meta.y + 6, { steps: 8 });
    await ed.mouse.up();
    await expect.poll(() => elementi(ed)).toEqual(['word-count', 'bold', 'search-replace', 'comment']);

    // Il commento trascinato fuori dal pannello se ne va.
    const cm = await ed.locator('.pd-elemento[data-elemento="comment"]').boundingBox();
    await ed.mouse.move(cm.x + cm.width / 2, cm.y + cm.height / 2);
    await ed.mouse.down();
    await ed.mouse.move(cm.x - 40, cm.y + 10, { steps: 4 });
    await ed.mouse.move(200, 300, { steps: 8 });
    await ed.mouse.up();
    await expect.poll(() => elementi(ed)).toEqual(['word-count', 'bold', 'search-replace']);
    await expect(ed.locator('.pd-catalogo .pd-voce[data-elemento="comment"]')).toBeVisible();

    await chiudiApp(app);
    ({ app, ed } = await avvia());
    await expect.poll(() => elementi(ed)).toEqual(['word-count', 'bold', 'search-replace']);
    // Il grassetto del pannello mette davvero il grassetto.
    await ed.click('#doc');
    await ed.keyboard.type('forte');
    await ed.keyboard.press('Control+A');
    await ed.evaluate(() => document.querySelector('.pd-striscia').click());
    await ed.locator('.pd-elemento[data-elemento="bold"] .ed-fmt-btn').dispatchEvent('mousedown', { button: 0 });
    await expect(ed.locator('#doc b, #doc strong')).toHaveText('forte');
    // Col tasto destro si toglie.
    await ed.click('.pd-elemento[data-elemento="bold"] .pd-contenuto', { button: 'right' });
    await menuDi(ed).scegli('Togli dal pannello');
    await expect.poll(() => elementi(ed)).toEqual(['word-count', 'search-replace']);
    await chiudiApp(app);
  } finally {
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});

test('la chat è l\'Aiuto: vede il documento e una richiesta ne cambia la formattazione, annullabile', async ({ app, openTab }) => {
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
      return { ...base, text: JSON.stringify({ text: 'Fatto: titoli in grassetto.', formatta: [{ op: 'format', target: 'headings', style: 'bold', value: true }] }) };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = risponde;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = risponde;
  });
  const ed = await apriEditor(openTab);
  await ed.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1' && typeof window.SN_SIDEBAR?.open === 'function');
  await ed.evaluate(() => {
    document.getElementById('doc').innerHTML = '<h1>Capitolo primo</h1><p>Il testo del capitolo segreto.</p>';
    document.getElementById('doc').dispatchEvent(new Event('input', { bubbles: true }));
  });
  // Dall'icona Aiuto della barra laterale, come l'utente.
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    win._filoTabs.barra.esegui('help');
  });
  await expect(ed.locator('.sn-sidebar')).toBeVisible();
  await expect(ed.locator('.sn-sidebar-input textarea')).toHaveAttribute('placeholder', 'Chiedi al documento…');
  await ed.fill('.sn-sidebar-input textarea', 'metti in grassetto i titoli');
  await ed.press('.sn-sidebar-input textarea', 'Enter');
  await expect(ed.locator('.sn-sidebar-msg-assistant').last()).toContainText('titoli in grassetto');
  await expect.poll(() => ed.evaluate(() => {
    const h = document.querySelector('#doc h1');
    return !!(h && (h.querySelector('b, strong') || /bold|700/.test(getComputedStyle(h.querySelector('span, b, strong') || h).fontWeight)));
  })).toBe(true);
  const visto = await app.evaluate(() => globalThis.__aiutoVisto.join('\n'));
  expect(visto).toContain('Il testo del capitolo segreto.');
  expect(visto).toContain('"formatta"');
  // La modifica di Filo è annullabile.
  await expect(ed.locator('.ed-toast-action', { hasText: 'Annulla' })).toBeVisible();

  // Aiuto e pannello aperti insieme: il pannello sta alla sinistra dell'Aiuto.
  await ed.evaluate(() => document.querySelector('.pd-striscia').click());
  await expect.poll(() => aperto(ed)).toBe(true);
  await ed.waitForTimeout(350);
  const aiuto = await ed.locator('.sn-sidebar').boundingBox();
  const pan = await ed.locator('.pd-pannello').boundingBox();
  expect(pan.x + pan.width).toBeLessThanOrEqual(aiuto.x + 1);
  mkdirSync(SHOTS, { recursive: true });
  await ed.screenshot({ path: `${SHOTS}/pannello-destro-con-aiuto.png` });
});

test('l\'Aiuto dell\'Editor si apre anche dal tasto destro sul foglio', async ({ openTab }) => {
  const ed = await apriEditor(openTab);
  await ed.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1');
  await ed.click('#doc');
  await ed.keyboard.type('una riga');
  await ed.locator('#doc').click({ button: 'right' });
  await menuDi(ed).voce('Chiedi a Filo').first().click();
  await expect(ed.locator('.sn-sidebar')).toBeVisible();
  await expect(ed.locator('.sn-sidebar-input textarea')).toHaveAttribute('placeholder', 'Chiedi al documento…');
});

test('a parole: Filo apre il pannello, ci mette e toglie uno strumento, lo blocca', async ({ app, openTab }) => {
  const ed = await apriEditor(openTab);
  const esegui = (azione) => app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a), azione);
  let r = await esegui({ type: 'PANNELLO_APP', operazione: 'apri' });
  expect(r.executed).toBe(true);
  await expect.poll(() => aperto(ed)).toBe(true);
  r = await esegui({ type: 'PANNELLO_APP', operazione: 'aggiungi', elemento: 'corsivo' });
  expect(r.executed).toBe(true);
  await expect.poll(() => elementi(ed)).toEqual(['word-count', 'search-replace', 'comment', 'italic']);
  r = await esegui({ type: 'PANNELLO_APP', operazione: 'togli', elemento: 'conteggio' });
  await expect.poll(() => elementi(ed)).toEqual(['search-replace', 'comment', 'italic']);
  r = await esegui({ type: 'PANNELLO_APP', operazione: 'blocca' });
  await expect.poll(() => ed.evaluate(() => document.documentElement.classList.contains('pd-bloccato'))).toBe(true);
  r = await esegui({ type: 'PANNELLO_APP', operazione: 'sblocca' });
  await expect.poll(() => ed.evaluate(() => document.documentElement.classList.contains('pd-bloccato'))).toBe(false);
  r = await esegui({ type: 'PANNELLO_APP', operazione: 'chiudi' });
  await expect.poll(() => aperto(ed)).toBe(false);
});

test('i vecchi moduli: il conteggio dei caratteri e la scorciatoia passano allo strumento, la griglia sparisce dai documenti', async ({ app, openTab }) => {
  const ed0 = await openTab(EDITOR);
  await ed0.waitForSelector('#doc');
  await ed0.evaluate(() => {
    localStorage.setItem('filo.editor.collection', JSON.stringify({
      version: 2, activeId: 'f1',
      files: [{
        id: 'f1', meta: { title: 'Vecchio', created: '2026-01-01T00:00:00Z', modified: '2026-01-02T00:00:00Z', version: 1, grid: { cols: 9, rows: 12 } },
        content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'ciao mondo' }] }] },
        comments: [],
        modules: [
          { id: 'm1', type: 'word-count', cells: [{ x: 0, y: 0, z: 0 }], data: { count: 'chars', shortcut: 'Ctrl+Shift+7' } },
          { id: 'm2', type: 'chat', cells: [{ x: 0, y: 3, z: 1 }], data: { messages: [] } },
        ],
      }],
    }));
  });
  await ed0.reload();
  await ed0.waitForSelector('.pd-elemento[data-elemento="word-count"]', { state: 'attached' });
  await expect(ed0.locator('#doc')).toContainText('ciao mondo');
  await expect(ed0.locator('.pd-elemento[data-elemento="word-count"] .wc-cap')).toHaveText('caratteri');
  await expect(ed0.locator('.pd-elemento[data-elemento="word-count"] .wc-num')).toHaveText('10');
  await expect.poll(() => ed0.evaluate(() => {
    const c = JSON.parse(localStorage.getItem('filo.editor.collection'));
    return c.files.every((f) => (!f.modules || !f.modules.length) && !(f.meta && f.meta.grid));
  })).toBe(true);
  const salvato = await app.evaluate(async () => (await globalThis.SN_STORAGE.getRaw('sn_pannelli_app', null)));
  expect(salvato.editor.config['word-count']).toMatchObject({ count: 'chars', shortcut: 'Ctrl+Shift+7' });
});

test('bloccato, con l\'Aiuto aperto accanto il foglio si stringe fino al pannello e il testo non finisce sotto', async ({ app, openTab }) => {
  const ed = await apriEditor(openTab);
  await ed.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1');
  await ed.evaluate(() => {
    const doc = document.getElementById('doc');
    doc.innerHTML = Array.from({ length: 12 }, () => '<p>Una riga di testo abbastanza lunga da arrivare fino al bordo destro della colonna centrale del foglio, e anche oltre.</p>').join('');
    doc.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await ed.evaluate(() => document.querySelector('.pd-striscia').click());
  await ed.click('.pd-lucchetto');
  await expect.poll(() => ed.evaluate(() => document.documentElement.classList.contains('pd-bloccato'))).toBe(true);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.barra.esegui('help'));
  await expect(ed.locator('.sn-sidebar')).toBeVisible();
  const misure = () => ed.evaluate(() => ({
    testo: document.getElementById('doc').getBoundingClientRect().right,
    pannello: document.querySelector('.pd-pannello').getBoundingClientRect().left,
    pannelloDestra: document.querySelector('.pd-pannello').getBoundingClientRect().right,
    aiuto: document.querySelector('.sn-sidebar').getBoundingClientRect().left,
  }));
  await expect.poll(async () => { const m = await misure(); return m.testo <= m.pannello && m.pannelloDestra <= m.aiuto + 1; }).toBe(true);
  mkdirSync(SHOTS, { recursive: true });
  await ed.screenshot({ path: `${SHOTS}/pannello-destro-bloccato-con-aiuto.png` });
  // Chiuso l'Aiuto, il foglio torna largo quanto basta al solo pannello.
  const conAiuto = await misure();
  await ed.locator('.sn-sidebar-close').click();
  await expect(ed.locator('.sn-sidebar')).toHaveCount(0);
  await expect.poll(() => ed.evaluate(() => document.documentElement.classList.contains('pd-accanto'))).toBe(false);
  await expect.poll(() => ed.evaluate((prima) => {
    const testo = document.getElementById('doc').getBoundingClientRect().right;
    const pannello = document.querySelector('.pd-pannello').getBoundingClientRect().left;
    return pannello > prima.pannello && testo > prima.testo && testo <= pannello;
  }, conAiuto)).toBe(true);
});

test('la scorciatoia data a un vecchio modulo fuori dalla partenza continua a funzionare: lo strumento entra nel pannello', async ({ app, openTab }) => {
  const ed0 = await openTab(EDITOR);
  await ed0.waitForSelector('#doc');
  await ed0.evaluate(() => {
    localStorage.setItem('filo.editor.collection', JSON.stringify({
      version: 2, activeId: 'f1',
      files: [{
        id: 'f1', meta: { title: 'Vecchio', created: '2026-01-01T00:00:00Z', modified: '2026-01-02T00:00:00Z', version: 1, grid: { cols: 7, rows: 10 } },
        content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'ciao mondo' }] }] },
        comments: [],
        modules: [{ id: 'm2', type: 'bold', cells: [{ x: 1, y: 0, z: 0 }], data: { shortcut: 'Ctrl+G' } }],
      }],
    }));
  });
  await ed0.reload();
  await ed0.waitForSelector('.pd-elemento[data-elemento="word-count"]', { state: 'attached' });
  await expect.poll(() => elementi(ed0)).toEqual(['word-count', 'search-replace', 'comment', 'bold']);
  await ed0.click('#doc');
  await ed0.keyboard.press('Control+KeyA');
  await ed0.keyboard.press('Control+KeyG');
  await expect(ed0.locator('#doc b, #doc strong').first()).toContainText('ciao');
  const salvato = await app.evaluate(async () => (await globalThis.SN_STORAGE.getRaw('sn_pannelli_app', null)));
  expect(salvato.editor.elementi).toContain('bold');
});

test('a parole: Filo apre l\'Aiuto sull\'Editor, ed è la chat del documento', async ({ app, openTab }) => {
  const ed = await apriEditor(openTab);
  await ed.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1');
  const r = await app.evaluate((_e) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'COMANDO_FINESTRA', comando: 'aiuto' }));
  expect(r.executed).toBe(true);
  await expect(ed.locator('.sn-sidebar')).toBeVisible();
  await expect(ed.locator('.sn-sidebar-input textarea')).toHaveAttribute('placeholder', 'Chiedi al documento…');
  // Chiesto di nuovo, resta aperto: «apri» non chiude.
  await app.evaluate((_e) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'COMANDO_FINESTRA', comando: 'aiuto' }));
  await ed.waitForTimeout(300);
  await expect(ed.locator('.sn-sidebar')).toBeVisible();
});

test('la modifica chiesta all\'Aiuto su un documento non tocca quello aperto mentre Filo risponde, e l\'Aiuto lo dice', async ({ app, openTab }) => {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__aiutoVisto = [];
    const risponde = async ({ attempts, messages }) => {
      const sistema = String((messages.find((m) => m.role === 'system') || {}).content || '');
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, finishReason: 'stop' };
      if (!sistema.includes('# Protocollo di risposta')) return { ...base, text: 'ok' };
      globalThis.__aiutoVisto.push(JSON.stringify(messages));
      if (globalThis.__aiutoVisto.length === 1) await new Promise((r) => setTimeout(r, 2000));
      return { ...base, text: JSON.stringify({ text: 'Fatto: titoli in grassetto.', formatta: [{ op: 'format', target: 'headings', style: 'bold', value: true }] }) };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = risponde;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = risponde;
  });
  const ed = await apriEditor(openTab);
  await ed.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1');
  await ed.evaluate(() => {
    document.getElementById('doc').innerHTML = '<h1>Capitolo A</h1><p>Testo del documento A.</p>';
    document.getElementById('doc').dispatchEvent(new Event('input', { bubbles: true }));
  });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.barra.esegui('help'));
  await ed.fill('.sn-sidebar-input textarea', 'metti in grassetto i titoli');
  await ed.press('.sn-sidebar-input textarea', 'Enter');
  await expect.poll(() => app.evaluate(() => globalThis.__aiutoVisto.length)).toBe(1);
  await ed.click('#docSwitch');
  await ed.click('#docNew');
  await ed.evaluate(() => {
    document.getElementById('doc').innerHTML = '<h1>Capitolo B</h1><p>Testo del documento B.</p>';
    document.getElementById('doc').dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(ed.locator('.sn-sidebar-msg-assistant').last()).toContainText('altro documento', { timeout: 15_000 });
  await expect(ed.locator('#doc h1')).toContainText('Capitolo B');
  expect(await ed.locator('#doc h1 b, #doc h1 strong').count(), 'il documento nuovo resta com\'era').toBe(0);
  // La domanda dopo, sul documento nuovo: il modello sa che è cambiato, e la modifica lo tocca.
  await ed.fill('.sn-sidebar-input textarea', 'metti in grassetto i titoli');
  await ed.press('.sn-sidebar-input textarea', 'Enter');
  await expect(ed.locator('#doc h1 b, #doc h1 strong')).toHaveCount(1);
  expect(await app.evaluate(() => globalThis.__aiutoVisto[1])).toContain('altro documento');
});

test('finestra stretta: bloccato con l\'Aiuto aperto il pannello non stringe il foglio a poche lettere, e torna chiuso l\'Aiuto', async ({ app, openTab }) => {
  const ed = await apriEditor(openTab);
  await ed.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1');
  await ed.evaluate(() => {
    const doc = document.getElementById('doc');
    doc.innerHTML = Array.from({ length: 6 }, () => '<p>Una riga di testo abbastanza lunga da arrivare fino al bordo destro della colonna.</p>').join('');
    doc.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito).setBounds({ x: 0, y: 0, width: 820, height: 700 }));
  await app.evaluate((_e) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'PANNELLO_APP', operazione: 'blocca' }));
  await expect.poll(() => ed.evaluate(() => document.documentElement.classList.contains('pd-bloccato'))).toBe(true);
  // Il puntatore sul foglio, non sul pannello: chi ci lavora dentro non se lo vede chiudere sotto la mano.
  await ed.mouse.move(100, 300);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.barra.esegui('help'));
  await expect(ed.locator('.sn-sidebar')).toBeVisible();
  await expect.poll(() => ed.evaluate(() => document.getElementById('doc').getBoundingClientRect().width)).toBeGreaterThanOrEqual(280);
  await expect.poll(() => aperto(ed)).toBe(false);
  mkdirSync(SHOTS, { recursive: true });
  await ed.screenshot({ path: `${SHOTS}/pannello-destro-stretta-con-aiuto.png` });
  await ed.locator('.sn-sidebar-close').click();
  await expect.poll(() => ed.evaluate(() => document.documentElement.classList.contains('pd-bloccato'))).toBe(true);
  const m = await ed.evaluate(() => ({
    testo: document.getElementById('doc').getBoundingClientRect().right,
    pannello: document.querySelector('.pd-pannello').getBoundingClientRect().left,
  }));
  expect(m.testo).toBeLessThanOrEqual(m.pannello);
});

test('l\'Impostazioni degli strumenti nel pannello ha la cornice degli altri strumenti', async ({ app, openTab }) => {
  const ed = await apriEditor(openTab);
  for (const id of ['settings', 'undo']) await app.evaluate((_e, el) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'PANNELLO_APP', operazione: 'aggiungi', elemento: el }), id);
  await app.evaluate((_e) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'PANNELLO_APP', operazione: 'apri' }));
  await expect.poll(() => aperto(ed)).toBe(true);
  const m = await ed.evaluate(() => Object.fromEntries(['settings', 'undo'].map((id) => {
    const n = document.querySelector(`.pd-elemento[data-elemento="${id}"] button`);
    const r = n.getBoundingClientRect();
    const c = n.closest('.pd-elemento').getBoundingClientRect();
    const cs = getComputedStyle(n);
    return [id, { sinistra: Math.round(r.left - c.left), destra: Math.round(c.right - r.right), sfondo: cs.backgroundColor, bordo: cs.borderTopWidth }];
  })));
  expect(m.settings).toEqual(m.undo);
});

test('ogni strumento del pannello tiene i suoi comandi alla stessa distanza dalla cornice', async ({ app, openTab }) => {
  const ed = await apriEditor(openTab);
  const tutti = ['text-size', 'align', 'font', 'undo', 'redo', 'settings', 'bold', 'italic', 'underline'];
  for (const id of tutti) await app.evaluate((_e, el) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'PANNELLO_APP', operazione: 'aggiungi', elemento: el }), id);
  await ed.waitForSelector('.pd-elemento[data-elemento="underline"]', { state: 'attached' });
  await app.evaluate((_e) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'PANNELLO_APP', operazione: 'apri' }));
  await expect.poll(() => aperto(ed)).toBe(true);
  const margini = await ed.evaluate((ids) => Object.fromEntries(ids.map((id) => {
    const sez = document.querySelector(`.pd-elemento[data-elemento="${id}"]`);
    const primo = [...sez.querySelectorAll('.pd-contenuto .ed-mod-pad > *')].find((n) => n.getBoundingClientRect().width > 0);
    return [id, Math.round(primo.getBoundingClientRect().left - sez.getBoundingClientRect().left)];
  })), ['word-count', 'search-replace', 'comment', ...tutti]);
  expect(new Set(Object.values(margini)).size, JSON.stringify(margini)).toBe(1);
});

test('Commenta col testo già selezionato apre subito il commento su quel testo', async ({ openTab }) => {
  const ed = await apriEditor(openTab);
  await ed.click('#doc');
  await ed.keyboard.type('alfa beta gamma delta');
  await ed.keyboard.press('Control+A');
  await ed.evaluate(() => document.querySelector('.pd-striscia').click());
  await expect.poll(() => aperto(ed)).toBe(true);
  await ed.locator('.pd-elemento[data-elemento="comment"] .ed-cm-nuovo').click();
  await expect(ed.locator('#cmText')).toBeVisible();
  await expect(ed.locator('#overlay')).toContainText('alfa beta gamma delta');
  await ed.fill('#cmText', 'da rivedere');
  await ed.click('#cmSave');
  await expect(ed.locator('#doc [data-comment-id]').first()).toHaveText('alfa beta gamma delta');
});

// Un clic sulla striscia o sul vuoto del pannello lascia la selezione al foglio: gli strumenti di formattazione la usano.
test('aperto con un clic sulla striscia o cliccato sul vuoto, il pannello formatta il testo selezionato nel foglio', async ({ app, openTab }) => {
  const ed = await apriEditor(openTab);
  for (const el of ['bold', 'align']) await app.evaluate((_e, x) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'PANNELLO_APP', operazione: 'aggiungi', elemento: x }), el);
  await ed.waitForSelector('.pd-elemento[data-elemento="align"]', { state: 'attached' });
  await ed.click('#doc');
  await ed.keyboard.type('primo paragrafo');
  await ed.keyboard.press('Enter');
  await ed.keyboard.type('secondo paragrafo');
  await ed.keyboard.press('Control+A');
  const s = await ed.locator('.pd-striscia').boundingBox();
  await ed.mouse.click(s.x + s.width / 2, 400);
  await expect.poll(() => aperto(ed)).toBe(true);
  await ed.locator('.pd-elemento[data-elemento="align"] button[data-align="right"]').click();
  await expect.poll(() => ed.evaluate(() => [...document.querySelectorAll('#doc > *')].map((n) => getComputedStyle(n).textAlign))).toEqual(['right', 'right']);
  const t = await ed.locator('.pd-testa').boundingBox();
  await ed.mouse.click(t.x + 10, t.y + t.height / 2);
  await ed.locator('.pd-elemento[data-elemento="bold"] .pd-contenuto button').first().click();
  await expect.poll(() => ed.evaluate(() => [...document.querySelectorAll('#doc b, #doc strong')].map((n) => n.textContent).join('|'))).toBe('primo paragrafo|secondo paragrafo');
});

// Chi scrive in un campo del pannello ci sta lavorando anche col mouse sul foglio: il pannello resta, la tastiera pure.
test('aperto dalla striscia, si scrive in Cerca col mouse sul foglio: il pannello resta aperto e le lettere vanno nel campo', async ({ openTab }) => {
  const ed = await apriEditor(openTab);
  await ed.click('#doc');
  await ed.keyboard.type('il gatto e il cane e il topo');
  const s = await ed.locator('.pd-striscia').boundingBox();
  await ed.mouse.click(s.x + s.width / 2, 400);
  await expect.poll(() => aperto(ed)).toBe(true);
  const campo = ed.locator('.pd-elemento[data-elemento="search-replace"] [data-sr="find"]');
  await campo.click();
  await ed.keyboard.type('il');
  await ed.mouse.move(400, 300, { steps: 5 });
  await ed.waitForTimeout(900);
  await ed.keyboard.type(' gatto');
  expect(await aperto(ed)).toBe(true);
  await expect(campo).toHaveValue('il gatto');
  await expect(ed.locator('#doc')).toHaveText('il gatto e il cane e il topo');
  // Un clic sul foglio lo chiude, come sempre.
  await ed.mouse.click(300, 300);
  await expect.poll(() => aperto(ed)).toBe(false);
});

test('con l\'Aiuto aperto la striscia sta alla sua sinistra: un clic la apre e il pannello resta sotto il puntatore', async ({ app, openTab }) => {
  const ed = await apriEditor(openTab);
  await ed.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1' && typeof window.SN_SIDEBAR?.open === 'function');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.barra.esegui('help'));
  await expect(ed.locator('.sn-sidebar')).toBeVisible();
  // Finito di entrare, l'Aiuto non copre la striscia: sta dove si apre il pannello, a un passo da lui.
  await expect.poll(() => ed.evaluate(() => {
    const s = document.querySelector('.pd-striscia').getBoundingClientRect();
    const aiuto = document.querySelector('.sn-sidebar');
    const a = aiuto.getBoundingClientRect();
    return !aiuto.getAnimations().length && Math.abs(s.right + 8 - a.left) < 1
      && document.elementFromPoint(s.left + s.width / 2, 400) === document.querySelector('.pd-striscia');
  })).toBe(true);
  mkdirSync(SHOTS, { recursive: true });
  await ed.screenshot({ path: `${SHOTS}/pannello-destro-striscia-con-aiuto.png` });
  const s = await ed.locator('.pd-striscia').boundingBox();
  await ed.mouse.click(s.x + s.width / 2, 400);
  await expect.poll(() => aperto(ed)).toBe(true);
  await ed.waitForTimeout(900);
  expect(await aperto(ed), 'il puntatore fermo dove ha cliccato non lo chiude').toBe(true);
});

test('con l\'Aiuto aperto, anche dopo un clic sul foglio, nessuna riga del documento resta sotto l\'Aiuto', async ({ app, openTab }) => {
  // Una finestra da portatile: con la colonna di testo al centro, la fine delle righe cadrebbe sotto l'Aiuto.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito).setContentSize(1180, 760));
  const ed = await apriEditor(openTab);
  await ed.click('#doc');
  await ed.keyboard.type('Un paragrafo abbastanza lungo da occupare tutta la colonna di testo del foglio e andare a capo almeno una volta, per vedere dove finisce davvero ogni riga.');
  await ed.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1' && typeof window.SN_SIDEBAR?.open === 'function');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.barra.esegui('help'));
  await expect(ed.locator('.sn-sidebar')).toBeVisible();
  const righeSotto = () => ed.evaluate(() => {
    const a = document.querySelector('.sn-sidebar').getBoundingClientRect();
    const r = document.createRange();
    r.selectNodeContents(document.getElementById('doc'));
    return [...r.getClientRects()].filter((x) => x.width > 0 && x.right > a.left + 1 && x.left < a.right && x.bottom > a.top && x.top < a.bottom).length;
  });
  await expect.poll(righeSotto).toBe(0);
  await ed.mouse.click(300, 300);
  await ed.waitForTimeout(600);
  expect(await righeSotto()).toBe(0);
  await ed.keyboard.type(' Fine.');
  await expect(ed.locator('#doc')).toContainText('Fine.');
});

test('Ctrl+F, cerca, Esc: il pannello si chiude e si torna a scrivere nel foglio, dopo la parola trovata', async ({ openTab }) => {
  const ed = await apriEditor(openTab);
  await ed.click('#doc');
  await ed.keyboard.type('alfa beta gamma alfa');
  await ed.keyboard.press('Control+f');
  await expect.poll(() => aperto(ed)).toBe(true);
  await ed.keyboard.type('gamma');
  await ed.keyboard.press('Enter');
  await ed.keyboard.press('Escape');
  await expect.poll(() => aperto(ed)).toBe(false);
  await expect(ed.locator('mark.ed-find-hit')).toHaveCount(0);
  await ed.keyboard.type('X');
  await expect(ed.locator('#doc')).toHaveText('alfa beta gammaX alfa');
  // Anche da Sostituisci.
  await ed.keyboard.press('Control+f');
  await expect.poll(() => aperto(ed)).toBe(true);
  await ed.click('[data-sr="repl"]');
  await ed.keyboard.press('Escape');
  await expect.poll(() => aperto(ed)).toBe(false);
  expect(await ed.evaluate(() => document.getElementById('doc').contains(document.activeElement) || document.activeElement.id === 'doc')).toBe(true);
});

test('nel catalogo del «+» ogni nome si legge intero', async ({ app, openTab }) => {
  const ed = await apriEditor(openTab);
  await premi(app, '\\', ['control']);
  await expect.poll(() => aperto(ed)).toBe(true);
  await ed.click('.pd-piu');
  await expect(ed.locator('.pd-catalogo')).toBeVisible();
  const tagliati = await ed.evaluate(() => [...document.querySelectorAll('.pd-catalogo .pd-voce-nome')]
    .filter((n) => n.scrollWidth > n.clientWidth + 0.5 || n.scrollHeight > n.clientHeight + 0.5).map((n) => n.textContent));
  expect(tagliati).toEqual([]);
});

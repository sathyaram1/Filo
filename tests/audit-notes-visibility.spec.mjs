// #379.3, #379.12 — gli appunti di Filo stanno DENTRO l'editor: «prendi nota che…» scrive testo in un file (stesso
// argomento, stesso file), un editor aperto lo mostra da solo, nessun'altra porta agli appunti nella home, e l'Editor
// porta l'icona degli appunti nell'elenco del «+» della barra laterale.

import { test, expect } from './fixtures/electron.mjs';
import { elencoDellaBarra, premiNellaBarra } from './helpers/barra.mjs';
import { homeIntera } from './helpers/tastiHome.mjs';

const EDITOR = 'filo://editor/editor.html';

// Tratto distintivo del disegno "appunti" (foglio con l'angolo piegato, `note` in src/shared/icons.js).
const NOTE_PATH = 'M6 3.5h8l4 4v13H6z';

// Scrive un appunto passando dal VERO percorso di runtime: l'azione SALVA_APPUNTO
// (come la emette la chat) inviata al main, che la esegue scrivendo nel file
// dell'editor e avvisa le superfici aperte. Restituisce la risposta del main.
async function filoWritesNote(page, { text, topic, forceNew }) {
  return page.evaluate(([t, c, n]) => new Promise((resolve) => {
    chrome.runtime.sendMessage({
      type: window.SN_MSG.MSG.FILO_RUN_ACTION,
      action: { type: 'SALVA_APPUNTO', text: t, context: c, nuovo: n },
    }, (r) => resolve(r));
  }), [text, topic, !!forceNew]);
}

// Aspetta che l'editor abbia rispecchiato la sua collezione sull'archivio
// condiviso (storage.json) — così la scrittura di Filo, che legge di lì, parte
// da uno stato stabile e non viene poi sovrascritta dal mirror di boot.
async function waitCollectionMirrored(app) {
  await expect.poll(async () => app.evaluate(async () => {
    try {
      const r = await chrome.storage.local.get('filo.editor.collection');
      const c = r && r['filo.editor.collection'];
      return !!(c && Array.isArray(c.files));
    } catch (_) { return false; }
  }), { timeout: 8_000 }).toBe(true);
}

// Legge la collezione dei file come la vede l'editor (dopo il merge locale↔archivio).
async function readCollection(page) {
  return page.evaluate(() => {
    try { return JSON.parse(localStorage.getItem('filo.editor.collection')); } catch (_) { return null; }
  });
}

// Testo concatenato di un file serializzato.
function fileText(file) {
  const out = [];
  const walk = (n) => {
    if (!n) return;
    if (n.type === 'text' && n.text) out.push(n.text);
    if (Array.isArray(n.content)) n.content.forEach(walk);
  };
  walk(file && file.content);
  return out.join('\n');
}

test('un appunto di Filo compare come testo in un file dell’editor (e l’editor aperto si aggiorna)', async ({ app, openTab }) => {
  const page = await openTab(EDITOR);
  await page.waitForSelector('#doc');
  await page.evaluate(() => window.__filoEditorVersions.ready());
  await waitCollectionMirrored(app);

  const NOTE = 'AUDIT_appunto_riunione_alle_10';
  const r = await filoWritesNote(page, { text: NOTE, topic: 'lavoro' });
  expect(r?.executed, 'l’appunto deve essere eseguito e scritto').toBe(true);

  // L'editor aperto ricarica da solo: compare un file "Lavoro" col testo.
  await expect.poll(async () => {
    const col = await readCollection(page);
    if (!col || !Array.isArray(col.files)) return null;
    const f = col.files.find((x) => fileText(x).includes(NOTE));
    return f ? f.meta.title : null;
  }, { timeout: 8_000 }).toBe('Lavoro');
});

test('stesso argomento → stesso file; argomento diverso → file nuovo', async ({ app, openTab }) => {
  const page = await openTab(EDITOR);
  await page.waitForSelector('#doc');
  await page.evaluate(() => window.__filoEditorVersions.ready());
  await waitCollectionMirrored(app);

  const A = 'AUDIT_progetto_idea_uno';
  const B = 'AUDIT_progetto_idea_due';
  const C = 'AUDIT_spesa_comprare_latte';

  await filoWritesNote(page, { text: A, topic: 'progetto alfa' });
  await filoWritesNote(page, { text: B, topic: 'progetto alfa' });

  // I due appunti dello stesso argomento stanno in UN solo file, entrambi.
  await expect.poll(async () => {
    const col = await readCollection(page);
    if (!col) return null;
    const withA = col.files.filter((f) => fileText(f).includes(A));
    const sameHasBoth = withA.length === 1 && fileText(withA[0]).includes(B);
    return sameHasBoth ? withA[0].id : null;
  }, { timeout: 8_000 }).not.toBeNull();

  const colBefore = await readCollection(page);
  const projFile = colBefore.files.find((f) => fileText(f).includes(A));

  // Argomento diverso → un file DIVERSO col nuovo testo.
  await filoWritesNote(page, { text: C, topic: 'spesa' });
  await expect.poll(async () => {
    const col = await readCollection(page);
    if (!col) return null;
    const withC = col.files.find((f) => fileText(f).includes(C));
    if (!withC) return null;
    return withC.id !== projFile.id ? withC.meta.title : null;
  }, { timeout: 8_000 }).toBe('Spesa');
});

// ─── #379.12: l'unica porta d'accesso agli appunti è l'editor ───────────────

const PAGE_HTML = `<!doctype html><html><body style="padding:40px;font:16px sans-serif">
  <h1>Filo test page</h1><p>Click destro qui.</p></body></html>`;

// La newtab (home) è aperta dal main subito dopo il load della shell.
async function newtabPage(app) {
  const deadline = Date.now() + 10_000;
  let win = null;
  while (Date.now() < deadline) {
    win = app.windows().find((w) => w.url().startsWith('filo://newtab'));
    if (win) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  expect(win, 'newtab non trovata entro 10s').toBeTruthy();
  await win.waitForLoadState('domcontentloaded');
  return win;
}

test('nella home i controlli sono solo quelli del browser: nessuna porta agli appunti', async ({ app, shell }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  // L'elenco del «+» ha tutte le app, quelle già nella griglia comprese (#4310).
  await homeIntera(app);
  await page.reload();
  await page.locator('#altroPiu').click();
  const controls = page.locator('#altroFuori .dash-altro-app[data-tasto="1"]');
  await expect(controls.first()).toBeVisible({ timeout: 8_000 });

  // Assert POSITIVO sull'insieme completo: se tornasse una voce "Appunti"
  // (o qualsiasi altra porta separata) l'elenco non combacerebbe più.
  // Il Red Team in pausa (#896) non c'è per chi non è owner; le altre voci stanno nella barra laterale (#871).
  await expect(controls).toHaveCount(9);
  const items = await controls.evaluateAll((els) => els.map((e) => ({
    command: e.dataset.id,
    label: `${e.getAttribute('aria-label') || ''} ${e.textContent}`,
  })));
  expect(items.map((i) => i.command))
    .toEqual(['cerca', 'perDopo', 'scaricamenti', 'cronologia', 'bacheca', 'ricorrenti', 'profilo', 'file', 'impostazioni']);
  // (l'etichetta del profilo cambia con lo stato di accesso: qui basta che
  //  nessun controllo si presenti come porta agli appunti)
  expect(items.some((i) => /appunt/i.test(i.label))).toBe(false);

  // E nessun overlay appunti può aprirsi: il pannello non esiste più.
  await expect(page.locator('.dash-notes-overlay')).toHaveCount(0);

  await page.screenshot({ path: 'tests/.shots/379-12-home-controlli.png' }).catch(() => {});
});

test('l’Editor porta l’icona degli appunti nell’elenco del «+» della barra laterale', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, PAGE_HTML);
  const barra = await elencoDellaBarra(app);
  const btn = barra.locator('#elenco .cosa[data-id="editorApp"]');
  await expect(btn).toBeVisible();
  expect(await btn.locator('svg').first().innerHTML(), 'l’icona Editor non disegna il foglio appunti').toContain(NOTE_PATH);
});

test('la conferma «Salvato» porta all’editor, non è un vicolo cieco', async ({ app, openTab }) => {
  const page = await openTab('filo://newtab/');
  await page.waitForFunction(() => !!window.__filoDashActions, null, { timeout: 8_000 });

  // Renderizza la ricevuta dell'azione come farebbe una bolla di chat.
  await page.evaluate(() => {
    const host = document.createElement('div');
    host.id = 'test-actions';
    document.body.appendChild(host);
    window.__filoDashActions.renderActions(host, [{ type: 'SALVA_APPUNTO', text: 'nota di prova' }]);
  });

  const btn = page.locator('#test-actions .dash-action-btn[data-action="openNotes"]');
  await expect(btn).toBeVisible();
  await expect(btn).toBeEnabled(); // prima era un chip inerte: da lì non si andava da nessuna parte
  await btn.click();

  const deadline = Date.now() + 8_000;
  let win = null;
  while (Date.now() < deadline) {
    win = app.windows().find((w) => w.url().startsWith('filo://editor'));
    if (win) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  expect(win, 'la conferma «Salvato» non apre l’editor').toBeTruthy();
  await win.waitForSelector('#doc', { timeout: 10_000 });
});

test('dal «+» della barra l’Editor si apre normalmente', async ({ app }) => {
  await premiNellaBarra(app, 'editorApp');

  const deadline = Date.now() + 8_000;
  let win = null;
  while (Date.now() < deadline) {
    win = app.windows().find((w) => w.url().startsWith('filo://editor'));
    if (win) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  expect(win, 'l’Editor non si è aperto dalla barra').toBeTruthy();
  await win.waitForSelector('#doc', { timeout: 10_000 });
});

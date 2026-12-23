// Giro 1 di #1449.1: i passi della segnalazione rifatti su pagine diverse da quelle di chi ha lavorato (editor a blocchi
// col markup di WordPress e di Editor.js, campi di tipo diverso, scelte sotto un parere). Nessuna chiamata esce.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { paginaDellAiuto } from '../../helpers/riquadri.mjs';

const FATTA = /sn-sidebar-correzione-fatta/;
const parere = (text, correzioni, altro = {}) => JSON.stringify({
  text, correzioni: correzioni.map(([prima, dopo]) => ({ prima, dopo, perche: 'refuso' })), status: 'done', ...altro,
});

// `regole`: [[parola nel turno dell'utente, risposta, nome]]; una risposta col nome aspetta `arriva`.
async function prepara(app, regole) {
  await app.evaluate(async (_e, regole) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.HELP]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT]: 'deepseek' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: false, spellcheckContext: false },
    });
    globalThis.__turni = [];
    globalThis.__ferme = {};
    const testo = (m) => (!m ? '' : typeof m.content === 'string' ? m.content : m.content.map((p) => p.text || '').join('\n'));
    const finto = async ({ attempts, messages }) => {
      const fine = (text) => ({ model: attempts[0].model, provider: attempts[0].provider, usage: {}, text });
      const aiuto = messages[0]?.role === 'system' && String(messages[0].content).includes('aiuta l\'utente a navigare/usare la pagina');
      if (!aiuto) return fine('{}');
      const turno = testo(messages[messages.length - 2]);
      globalThis.__turni.push(turno);
      const r = regole.find(([parola]) => turno.includes(parola)) || regole[regole.length - 1];
      if (r[2]) await new Promise((via) => { globalThis.__ferme[r[2]] = via; });
      return fine(r[1]);
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, regole);
}
const turni = (app) => app.evaluate(() => globalThis.__turni);
async function arriva(app, nome) {
  await expect.poll(() => app.evaluate((_e, n) => !!globalThis.__ferme[n], nome), { timeout: 20_000 }).toBe(true);
  await app.evaluate((_e, n) => { globalThis.__ferme[n](); delete globalThis.__ferme[n]; }, nome);
}
async function valuta(page, sel) {
  await page.locator(sel).click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.voce('Valuta')).toHaveCount(1, { timeout: 5000 });
  await menu.scegli('Valuta');
}
const pagina = (corpo) => `<!doctype html><meta charset="utf-8"><title>Prova</title><body style="margin:0;padding:20px;font:16px sans-serif">${corpo}</body>`;

test('due campi di tipo diverso con lo stesso errore: ogni parere corregge il suo, anche dalla scelta sotto il primo', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await prepara(app, [
    ['rendilo allegro', parere('Allegro.', [['Al lago', 'Evviva, al lago']])],
    ['Al lago', parere('Lago.', [['mei amici', 'miei amici']], { choices: [{ label: 'Più allegro', prompt: 'rendilo allegro' }] }), 'uno'],
    ['In montagna', parere('Montagna.', [['mei amici', 'miei amici']]), 'due'],
  ]);
  const page = await testServer.openReady(openTab, pagina(`<input id="uno" style="width:400px;display:block" value="">
    <div id="due" contenteditable="true" style="width:400px;border:1px solid #999;margin-top:20px">In montagna con i mei amici.</div>`));
  await page.fill('#uno', 'Al lago con i mei amici.');
  await valuta(page, '#uno');
  const A = await paginaDellAiuto(app, page);
  await expect(A.locator('.sn-sidebar-msg-user')).toHaveCount(1, { timeout: 8000 });
  await valuta(page, '#due');
  await expect(A.locator('.sn-sidebar-msg-user')).toHaveCount(2, { timeout: 8000 });
  await arriva(app, 'uno');
  const c = A.locator('.sn-sidebar-correzione');
  await expect(c).toHaveCount(1, { timeout: 20_000 });
  // Il passo esatto della segnalazione: il primo parere è arrivato, il secondo ancora no.
  await c.first().click();
  await expect(page.locator('#uno')).toHaveValue('Al lago con i miei amici.');
  await expect(page.locator('#due')).toHaveText('In montagna con i mei amici.');
  await arriva(app, 'due');
  await expect(c).toHaveCount(2, { timeout: 20_000 });
  await c.last().click();
  await expect(page.locator('#due')).toHaveText('In montagna con i miei amici.');
  await A.getByRole('button', { name: 'Più allegro' }).click();
  const allegra = A.locator('.sn-sidebar-correzione', { hasText: 'Evviva' });
  await expect(allegra).toHaveCount(1, { timeout: 20_000 });
  await allegra.click();
  await expect(page.locator('#uno')).toHaveValue('Evviva, al lago con i miei amici.');
  await expect(page.locator('#due')).toHaveText('In montagna con i miei amici.');
});

test('più correzioni annullate una dopo l’altra con Ctrl+Z perdono la spunta e si riapplicano', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await prepara(app, [['', parere('Refusi.', [['mei amici', 'miei amici'], ['aqua', 'acqua'], ['proprio molto', 'molto']])]]);
  const page = await testServer.openReady(openTab, pagina('<textarea id="t" style="width:500px;height:100px"></textarea>'));
  const T0 = 'I mei amici. L\'aqua era proprio molto calda. Altri mei amici.';
  await page.fill('#t', T0);
  await valuta(page, '#t');
  const A = await paginaDellAiuto(app, page);
  const c = A.locator('.sn-sidebar-correzione');
  await expect(c).toHaveCount(3, { timeout: 20_000 });
  const T3 = 'I miei amici. L\'acqua era molto calda. Altri mei amici.';
  for (let giro = 0; giro < 2; giro++) {
    for (let i = 0; i < 3; i++) { await c.nth(i).click(); await expect(c.nth(i)).toHaveClass(FATTA); }
    await expect(page.locator('#t')).toHaveValue(T3);
    await page.locator('#t').click();
    for (let i = 2; i >= 0; i--) {
      await page.keyboard.press('ControlOrMeta+z');
      await expect(c.nth(i), 'annullata, perde la spunta').not.toHaveClass(FATTA);
    }
    await expect(page.locator('#t')).toHaveValue(T0);
  }
  await page.locator('#t').fill(T3);
  for (let i = 0; i < 3; i++) await expect(c.nth(i), 'corrette a mano').toHaveClass(FATTA);
  await expect(A.locator('.sn-sidebar-log-intera')).toHaveCount(0);
});

test('r1 due correzioni annullate con due Ctrl+Z di fila, una toglieva una parola di troppo: si riapplica e non raddoppia', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await prepara(app, [['', parere('Refusi.', [['mei amici', 'miei amici'], ['più migliori', 'migliori']])]]);
  const page = await testServer.openReady(openTab, pagina('<textarea id="t" style="width:500px;height:100px"></textarea>'));
  const T0 = 'I mei amici sono più migliori di me.';
  await page.fill('#t', T0);
  await valuta(page, '#t');
  const A = await paginaDellAiuto(app, page);
  const c = A.locator('.sn-sidebar-correzione');
  await expect(c).toHaveCount(2, { timeout: 20_000 });
  for (let i = 0; i < 2; i++) { await c.nth(i).click(); await expect(c.nth(i)).toHaveClass(FATTA); }
  await page.locator('#t').click();
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('#t')).toHaveValue(T0);
  await expect(c.first()).not.toHaveClass(FATTA);
  await c.last().click();
  await expect(page.locator('#t'), 'un clic la riapplica').toHaveValue('I mei amici sono migliori di me.');
  await expect(c.last()).toHaveClass(FATTA);
});

const RT ='contenteditable="true" class="block-editor-rich-text__editable"';
const WP = `<div class="editor-styles-wrapper" style="width:620px">
  <div class="edit-post-visual-editor__post-title-wrapper"><h1 id="tit" contenteditable="true" class="wp-block-post-title">Una gita al mare</h1></div>
  <div class="block-editor-block-list__layout is-root-container">
    <p id="a" ${RT} role="document">Siamo partiti con i mei amici.</p>
    <figure><img alt="" width="200" height="60" style="background:#ccc"><figcaption id="cap" ${RT}>La spiagia al tramonto</figcaption></figure>
    <ul><li><div id="l1" ${RT}>pane e aqua</div></li><li><div id="l2" ${RT}>un ombrelone</div></li></ul>
    <div class="wp-block-embed"><label>URL da incorporare <input value="x"></label></div>
    <p id="b" ${RT}>Siamo tornati tradi.</p>
    <p id="vuoto" ${RT}></p>
  </div></div>`;

test('editor col markup di WordPress: titolo, didascalia, elenco e paragrafi arrivano insieme e si correggono tutti', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await prepara(app, [['', parere('Refusi.', [['mei amici', 'miei amici'], ['spiagia', 'spiaggia'], ['aqua', 'acqua'], ['ombrelone', 'ombrellone'], ['tradi', 'tardi'], ['Una gita', 'La gita']])]]);
  const page = await testServer.openReady(openTab, pagina(WP));
  await valuta(page, '#l1');
  const A = await paginaDellAiuto(app, page);
  const c = A.locator('.sn-sidebar-correzione');
  await expect(c).toHaveCount(6, { timeout: 20_000 });
  const [t] = await turni(app);
  let da = -1;
  for (const r of ['Una gita al mare', 'Siamo partiti con i mei', 'La spiagia', 'pane e aqua', 'un ombrelone', 'Siamo tornati tradi']) {
    const i = t.indexOf(r);
    expect(i, `«${r}» arriva al modello, in ordine`).toBeGreaterThan(da);
    da = i;
  }
  const attesi = [['#a', 'Siamo partiti con i miei amici.'], ['#cap', 'La spiaggia al tramonto'], ['#l1', 'pane e acqua'], ['#l2', 'un ombrellone'], ['#b', 'Siamo tornati tardi.'], ['#tit', 'La gita al mare']];
  for (let i = 0; i < 6; i++) {
    await c.nth(i).click();
    await expect(page.locator(attesi[i][0])).toHaveText(attesi[i][1]);
    await expect(c.nth(i)).toHaveClass(FATTA);
  }
  // L'editor toglie un blocco e ne ridisegna un altro: le correzioni degli altri tengono.
  await page.evaluate(() => {
    document.getElementById('cap').closest('figure').remove();
    const b = document.getElementById('b');
    const n = b.cloneNode(true);
    b.replaceWith(n);
  });
  await c.nth(4).click();
  await expect(page.locator('#b')).toHaveText('Siamo tornati tradi.');
  await expect(page.locator('#a')).toHaveText('Siamo partiti con i miei amici.');
  await c.nth(4).click();
  await expect(page.locator('#b')).toHaveText('Siamo tornati tardi.');
});

test('editor col markup di Editor.js: il testo intero, e una pagina di campi separati resta di campi separati', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await prepara(app, [['', parere('Refusi.', [['mei amici', 'miei amici']])]]);
  const bl = (id, t) => `<div class="ce-block"><div class="ce-block__content"><div id="${id}" class="ce-paragraph cdx-block" contenteditable="true">${t}</div></div></div>`;
  const page = await testServer.openReady(openTab, pagina(`<div class="codex-editor"><div class="codex-editor__redactor" style="width:600px">
    ${bl('e1', 'Primo blocco.')}${bl('e2', 'Con i mei amici.')}${bl('e3', 'Terzo blocco.')}</div><div class="ce-toolbar"><div class="ce-toolbar__plus">+</div></div></div>
    <p>Nome</p><div id="m1" contenteditable="true" style="width:300px">Mario segreto</div><p>Nota</p><div id="m2" contenteditable="true" style="width:300px">Una nota breve</div>`));
  await valuta(page, '#e3');
  const A = await paginaDellAiuto(app, page);
  await expect(A.locator('.sn-sidebar-correzione')).toHaveCount(1, { timeout: 20_000 });
  const [t] = await turni(app);
  expect(t).toContain('Primo blocco.\nCon i mei amici.\nTerzo blocco.');
  expect(t).not.toContain('Mario segreto');
  await A.locator('.sn-sidebar-correzione').click();
  await expect(page.locator('#e2')).toHaveText('Con i miei amici.');
  await valuta(page, '#m2');
  await expect.poll(async () => (await turni(app)).length, { timeout: 20_000 }).toBe(2);
  const due = (await turni(app))[1];
  expect(due).toContain('Una nota breve');
  expect(due).not.toContain('Mario segreto');
});

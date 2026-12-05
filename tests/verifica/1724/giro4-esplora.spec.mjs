// Verifica #1724 giro 4: esplorazione della correzione automatica negli editor ricchi.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi, nelMondoDelMenu } from '../../helpers/menuContestuale.mjs';
import { paginaDellAiuto } from '../../helpers/riquadri.mjs';
import { segniDi } from '../../helpers/segniDelCorrettore.mjs';
import { batti } from '../../helpers/tastiera.mjs';

const EDITORI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'editori');
const pagina = (nome, avvio) => `<!doctype html><meta charset="utf-8">
<body style="padding:20px;font:22px sans-serif" lang="it"><div style="width:700px"><div id="m"></div></div>
<script>${fs.readFileSync(path.join(EDITORI, `${nome}.js`), 'utf8')}</script><script>${avvio}(document.getElementById('m'));</script></body>`;

async function apri(app, openTab, testServer, html, { aiuto = null, correttore = {} } = {}) {
  await app.evaluate(async (_e, { aiuto, correttore }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      ...(aiuto ? {
        useDefaultModels: false,
        apiKeys: { openrouter: 'k-test' },
        models: {
          [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash',
          [C.ACTIONS.HELP]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT]: 'deepseek',
        },
        modelRegistry: globalThis.SN_TEST_MODELS.registry,
      } : {}),
      featureFlags: { spellcheck: true, spellcheckContext: false },
      correttore: { modelloErrori: false, automatica: true, ...correttore },
    });
    if (!aiuto) return;
    const finto = async ({ messages, attempts }) => {
      const fine = (text) => ({ text, model: attempts?.[0]?.model || 'finto', provider: 'openrouter', costEur: 0, usage: {} });
      const tutto = JSON.stringify(messages);
      if (tutto.includes('Sei il controllo rapido')) return fine('NIENTE');
      if (tutto.includes('proponi SUGGERIMENTI')) return fine('[][][][nessuno]');
      return fine(aiuto || '');
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, { aiuto, correttore });
  const page = await testServer.openReady(openTab, html, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await expect.poll(() => nelMondoDelMenu(app, page, 'globalThis.SN_DIZIONARIO.sbagliata("quseta")'), { timeout: 20_000 }).toBe(true);
  return page;
}

const sp = (t) => String(t).replace(/ /g, ' ');
const CASI = [
  { nome: 'Slate', file: 'slate', avvio: 'avviaSL', campo: '#m [contenteditable="true"]', modello: () => window.slText() },
  { nome: 'Draft.js', file: 'draft', avvio: 'avviaDR', campo: '#m [contenteditable="true"]', modello: () => window.drText() },
  { nome: 'CKEditor 5', file: 'ckeditor', avvio: 'avviaCK', campo: '.ck-editor__editable', modello: () => window.ckText() },
  { nome: 'Quill', file: 'quill', avvio: 'avviaQL', campo: '#m .ql-editor', modello: () => window.qlText() },
];

for (const c of CASI) {
  test(`${c.nome}: secondo annulla dopo una correzione respinta non la rimette`, async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, pagina(c.file, c.avvio));
    const modello = async () => sp(await page.evaluate(c.modello));
    await page.locator(c.campo).click();
    await batti(page, 'Non so perchè ');
    await expect.poll(modello).toBe('Non so perché ');
    await page.keyboard.press('Control+z');
    await expect.poll(modello).toBe('Non so perchè ');
    await page.keyboard.type('ok');
    await expect.poll(modello).toBe('Non so perchè ok');
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(800);
    expect(await modello()).toBe('Non so perchè ');
  });

  test(`${c.nome}: il tasto destro sulla parola corretta la riporta com'era`, async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, pagina(c.file, c.avvio));
    const modello = async () => sp(await page.evaluate(c.modello));
    await page.locator(c.campo).click();
    await batti(page, 'Ciao marco come va, non so perchè ');
    await expect.poll(modello).toBe('Ciao Marco come va, non so perché ');
    await page.keyboard.type('ok');
    await expect.poll(modello).toBe('Ciao Marco come va, non so perché ok');
    await page.waitForTimeout(1500);
    const p = await page.evaluate((sel) => {
      const w = document.createTreeWalker(document.querySelector(sel), NodeFilter.SHOW_TEXT);
      let t; while ((t = w.nextNode()) && !t.nodeValue.includes('Marco'));
      const i = t.nodeValue.indexOf('Marco');
      const r = document.createRange();
      r.setStart(t, i + 1); r.setEnd(t, i + 4);
      const q = r.getBoundingClientRect();
      return { x: q.left + q.width / 2, y: q.top + q.height / 2 };
    }, c.campo);
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await menuDi(page).voce('Annulla correzione').click();
    await expect.poll(modello).toBe('Ciao marco come va, non so perché ok');
  });

  test(`${c.nome}: due annulla insegnano a non correggere più`, async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, pagina(c.file, c.avvio));
    const modello = async () => sp(await page.evaluate(c.modello));
    await page.locator(c.campo).click();
    await batti(page, 'vedo marco ');
    await expect.poll(modello).toBe('vedo Marco ');
    await page.keyboard.press('Control+z');
    await expect.poll(modello).toBe('vedo marco ');
    const svuota = async () => {
      await page.keyboard.press('Control+a');
      await page.keyboard.press('Backspace');
      await expect.poll(modello).toBe('');
    };
    await svuota();
    await batti(page, 'Domani Vedo marco ');
    await expect.poll(modello).toBe('Domani Vedo Marco ');
    await page.keyboard.press('Control+z');
    await expect.poll(modello).toBe('Domani Vedo marco ');
    await expect.poll(async () => (await app.evaluate(async () => (await globalThis.chrome.storage.local.get('sn_correttore_imparato')).sn_correttore_imparato))?.rifiutate).toEqual(['marco']);
    await svuota();
    await batti(page, 'Oggi Con marco ');
    await page.waitForTimeout(1000);
    expect(await modello()).toBe('Oggi Con marco ');
  });

  test(`${c.nome}: emoji prima della parola e testo lungo incollato`, async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, pagina(c.file, c.avvio));
    const modello = async () => sp(await page.evaluate(c.modello));
    await page.locator(c.campo).click();
    await batti(page, '😀👍🏽 ciao marco perchè ');
    await expect.poll(modello).toBe('😀👍🏽 ciao Marco perché ');
    const lungo = 'parole qualunque scritte bene '.repeat(80);
    await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), lungo);
    await page.keyboard.press('Control+v');
    await expect.poll(async () => (await modello()).length).toBeGreaterThan(2000);
    const t0 = Date.now();
    await batti(page, 'perchè ');
    await expect.poll(async () => (await modello()).endsWith('bene perché ')).toBe(true);
    const ms = Date.now() - t0;
    await page.keyboard.type('fine');
    await expect.poll(async () => (await modello()).endsWith('bene perché fine')).toBe(true);
    expect((await modello()).startsWith('😀👍🏽 ciao Marco perché parole')).toBe(true);
    console.log(`${c.nome}: correzione su testo lungo in ${ms} ms`);
  });

  test(`${c.nome}: Maiusc+Invio chiude l'ultima parola`, async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, pagina(c.file, c.avvio));
    const modello = async () => sp(await page.evaluate(c.modello));
    await page.locator(c.campo).click();
    await batti(page, 'Non so perchè');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('ok');
    await expect.poll(async () => sp(await page.locator(c.campo).innerText()).trim()).toMatch(/^Non so perché\n+ok$/);
  });

  test(`${c.nome}: correzioni che cambiano lunghezza, battute di fila`, async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, pagina(c.file, c.avvio));
    const modello = async () => sp(await page.evaluate(c.modello));
    await page.locator(c.campo).click();
    await batti(page, "ok marco ne vuole piu' di un pò di sale perchè sì ");
    await expect.poll(modello).toBe("ok Marco ne vuole più di un po' di sale perché sì ");
    await page.waitForTimeout(500);
    await page.keyboard.type('fine');
    await expect.poll(modello).toBe("ok Marco ne vuole più di un po' di sale perché sì fine");
  });

  test(`${c.nome}: correzione a inizio riga col cursore in mezzo al testo`, async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, pagina(c.file, c.avvio));
    const modello = async () => sp(await page.evaluate(c.modello));
    await page.locator(c.campo).click();
    await page.keyboard.type('va bene');
    await expect.poll(modello).toBe('va bene');
    await page.keyboard.press('Home');
    await batti(page, 'perchè ');
    await expect.poll(modello).toBe('perché va bene');
    await page.keyboard.type('x');
    await expect.poll(modello).toBe('perché xva bene');
  });
}

test('chat Slate che invia con Invio: due messaggi di fila, la casella resta vuota e pulita', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, pagina('slate', 'avviaSL').replace("avviaSL(document.getElementById('m'));", "avviaSL(document.getElementById('m'), { invio: true });"));
  await page.locator('#m [contenteditable="true"]').click();
  await batti(page, 'Ciao marco');
  await page.keyboard.press('Enter');
  await batti(page, 'non so perchè');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1500);
  expect({ inviati: await page.evaluate(() => window.slInviati), resto: await page.evaluate(() => window.slText()) })
    .toEqual({ inviati: ['Ciao Marco', 'non so perché'], resto: '' });
  await batti(page, 'ok');
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.slText())).toBe('ok');
});

// Un editor che tiene il suo modello e rifiuta ogni scrittura che non viene da un tasto: niente lampo né annulla finto.
const RIFIUTA = `<!doctype html><meta charset="utf-8"><body style="padding:20px;font:22px sans-serif" lang="it">
<div id="ed" contenteditable="true" style="width:700px;min-height:80px;border:1px solid #999"></div><script>
let model = ''; const ed = document.getElementById('ed');
const render = () => { ed.textContent = model; const r = document.createRange(); r.selectNodeContents(ed); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); };
ed.addEventListener('beforeinput', (e) => {
  e.preventDefault();
  if (!e.isTrusted) return;
  if (e.inputType === 'insertText') { model += e.data; render(); }
  else if (e.inputType === 'deleteContentBackward') { model = model.slice(0, -1); render(); }
});
ed.addEventListener('input', () => render());
window.modello = () => model;
</script></body>`;

test('editor che rifiuta la scrittura: né lampo né correzione finta', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, RIFIUTA);
  await page.locator('#ed').click();
  await batti(page, 'ciao marco ');
  await page.waitForTimeout(1500);
  const testo = sp(await page.locator('#ed').innerText());
  const lampi = await segniDi(page, '.sn-spell-lampo').count();
  await page.keyboard.type('ok');
  await page.waitForTimeout(300);
  expect({ testo, lampi, modello: await page.evaluate(() => window.modello()), dopo: sp(await page.locator('#ed').innerText()) })
    .toEqual({ testo: 'ciao marco ', lampi: 0, modello: 'ciao marco ok', dopo: 'ciao marco ok' });
});

const PARERE = JSON.stringify({
  text: 'C\'è un refuso.',
  correzioni: [{ prima: 'i mei amici', dopo: 'i miei amici', perche: 'refuso' }],
  status: 'done',
});
test('Draft.js: la correzione di «Valuta» si scrive, l\'Aiuto lo sa e il secondo clic la toglie', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const c = CASI[1];
  const page = await apri(app, openTab, testServer, pagina(c.file, c.avvio), { aiuto: PARERE, correttore: { automatica: false } });
  const modello = async () => sp(await page.evaluate(c.modello));
  const campo = page.locator(c.campo);
  await campo.click();
  await page.keyboard.type('Sono uscito con i mei amici.');
  await expect.poll(modello).toBe('Sono uscito con i mei amici.');
  await campo.click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.voce('Valuta')).toHaveCount(1, { timeout: 5000 });
  await menu.scegli('Valuta');
  const A = await paginaDellAiuto(app, page);
  const correzione = A.locator('.sn-sidebar-correzione');
  await expect(correzione).toHaveCount(1, { timeout: 20_000 });
  await correzione.click();
  await expect.poll(modello).toBe('Sono uscito con i miei amici.');
  await expect(correzione).toHaveClass(/sn-sidebar-correzione-fatta/);
  await expect(A.locator('.sn-sidebar')).not.toContainText('non si è lasciato scrivere');
  await correzione.click();
  await expect.poll(modello).toBe('Sono uscito con i mei amici.');
});

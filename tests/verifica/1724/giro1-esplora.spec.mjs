// Esplorazione della verifica di #1724, giro 1.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi, nelMondoDelMenu } from '../../helpers/menuContestuale.mjs';
import { segniDi } from '../../helpers/segniDelCorrettore.mjs';
import { batti } from '../../helpers/tastiera.mjs';

const EDITORI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'editori');
const pagina = (nome, avvio) => `<!doctype html><meta charset="utf-8"><body style="padding:20px;font:22px sans-serif" lang="it">
<div id="m" style="width:700px;min-height:80px"></div>
<script>${fs.readFileSync(path.join(EDITORI, `${nome}.js`), 'utf8')}</script><script>${avvio}</script></body>`;

const ED = {
  slate: { html: () => pagina('slate', "avviaSL(document.getElementById('m'))"), sel: '#m [contenteditable="true"]', testo: 'window.slText()' },
  slateChat: { html: () => pagina('slate', "avviaSL(document.getElementById('m'), { invio: true })"), sel: '#m [contenteditable="true"]', testo: 'window.slText()' },
  draft: { html: () => pagina('draft', "avviaDR(document.getElementById('m'))"), sel: '#m [contenteditable="true"]', testo: 'window.drText()' },
  ck: { html: () => pagina('ckeditor', "avviaCK(document.getElementById('m'))"), sel: '[contenteditable="true"]', testo: 'window.ckText()' },
  quill: { html: () => pagina('quill', "avviaQL(document.getElementById('m'))"), sel: '#m .ql-editor', testo: 'window.qlText()' },
  pm: { html: () => pagina('prosemirror', "avviaPM(document.getElementById('m'))"), sel: '#m .ProseMirror', testo: 'window.pmView.state.doc.textBetween(0, window.pmView.state.doc.content.size, "\\n")' },
  lexical: { html: () => `<!doctype html><meta charset="utf-8"><body style="padding:20px;font:22px sans-serif" lang="it">
<div id="m" contenteditable="true" style="width:700px;min-height:80px"></div>
<script>${fs.readFileSync(path.join(EDITORI, 'lexical.js'), 'utf8')}</script><script>avviaLX(document.getElementById('m'))</script></body>`, sel: '#m', testo: 'window.lxText()' },
  ce: { html: () => '<!doctype html><meta charset="utf-8"><body lang="it"><div id="m" contenteditable="true" style="width:700px;min-height:80px;font:22px sans-serif"></div></body>', sel: '#m', testo: 'document.getElementById("m").innerText' },
  ta: { html: () => '<!doctype html><meta charset="utf-8"><body lang="it"><textarea id="m" style="width:700px;height:120px;font:22px sans-serif"></textarea></body>', sel: '#m', testo: 'document.getElementById("m").value' },
};

async function apri(app, openTab, testServer, nome) {
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({
      featureFlags: { spellcheck: true, spellcheckContext: false },
      correttore: { modelloErrori: false, automatica: true },
    });
  });
  const page = await testServer.openReady(openTab, ED[nome].html(), { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await expect.poll(() => nelMondoDelMenu(app, page, 'globalThis.SN_DIZIONARIO.sbagliata("quseta")'), { timeout: 20_000 }).toBe(true);
  await page.locator(ED[nome].sel).first().waitFor({ timeout: 10_000 });
  await page.locator(ED[nome].sel).first().click();
  const testo = () => page.evaluate((e) => String(eval(e)).replace(/ /g, ' ').replace(/\n+$/, ''), ED[nome].testo);
  const dom = () => page.locator(ED[nome].sel).first().evaluate((el) => el.innerText.replace(/ /g, ' ').replace(/\n+$/, ''));
  return { page, testo, dom };
}

for (const nome of ['slate', 'draft', 'ck', 'quill']) {
  test(`${nome}: frase corretta nel modello e nel testo, lampo, annulla, poi si continua`, async ({ app, openTab, testServer }) => {
    const { page, testo, dom } = await apri(app, openTab, testServer, nome);
    const lampo = segniDi(page, '.sn-spell-lampo');
    let visto = false;
    const guarda = (async () => { try { await lampo.first().waitFor({ state: 'attached', timeout: 15000 }); visto = true; } catch (_) {} })();
    await batti(page, 'Ciao marco come va, non so perchè ');
    await expect.poll(testo).toBe('Ciao Marco come va, non so perché ');
    expect((await dom()).trim()).toBe('Ciao Marco come va, non so perché');
    await guarda;
    expect(visto).toBe(true);
    await page.keyboard.press('Control+z');
    await expect.poll(testo).toBe('Ciao Marco come va, non so perchè ');
    await page.keyboard.type('ok');
    await expect.poll(testo).toBe('Ciao Marco come va, non so perchè ok');
    expect(await dom()).toBe('Ciao Marco come va, non so perchè ok');
    // Un secondo annulla non rimette la correzione.
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(400);
    expect(await testo()).not.toContain('perché');
  });

  test(`${nome}: annulla dal tasto destro e dall'annulla della barra dei menu`, async ({ app, openTab, testServer }) => {
    const { page, testo } = await apri(app, openTab, testServer, nome);
    await batti(page, 'Domani vedo marco ');
    await expect.poll(testo).toBe('Domani vedo Marco ');
    const p = await page.evaluate(() => {
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const i = n.nodeValue.indexOf('Marco');
        if (i < 0) continue;
        const r = document.createRange();
        r.setStart(n, i + 1); r.setEnd(n, i + 4);
        const q = r.getBoundingClientRect();
        return { x: q.left + q.width / 2, y: q.top + q.height / 2 };
      }
      return null;
    });
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await menuDi(page).voce('Annulla correzione').click();
    await expect.poll(testo).toBe('Domani vedo marco ');
    await page.locator(ED[nome].sel).first().click();
    await page.keyboard.press('End');
    await page.keyboard.press('Control+End');
    await batti(page, 'e paolo ');
    await expect.poll(testo).toBe('Domani vedo marco e Paolo ');
    const h = new URL(page.url()).host;
    await app.evaluate(({ webContents }, h) => {
      for (const wc of webContents.getAllWebContents()) {
        try { if (new URL(wc.getURL()).host === h) wc.undo(); } catch (_) {}
      }
    }, h);
    await expect.poll(testo).toBe('Domani vedo marco e paolo ');
  });

  test(`${nome}: con un'emoji davanti e in mezzo al testo`, async ({ app, openTab, testServer }) => {
    const { page, testo } = await apri(app, openTab, testServer, nome);
    await batti(page, '😀 ciao, non so perchè ');
    await expect.poll(testo).toBe('😀 ciao, non so perché ');
    await page.keyboard.press('Home');
    for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowRight');
    await batti(page, 'perchè ');
    await expect.poll(testo).toBe('😀 ciao, perché non so perché ');
  });

  test(`${nome}: scritto in fretta, una parola in mezzo e un secondo paragrafo`, async ({ app, openTab, testServer }) => {
    const { page, testo } = await apri(app, openTab, testServer, nome);
    await page.keyboard.type('Ciao marco come va, non so perchè non viene, ');
    await batti(page, 'perchè ');
    await expect.poll(testo).toBe('Ciao Marco come va, non so perchè non viene, perché ');
    await page.keyboard.press('Shift+Enter');
    await batti(page, 'non so perchè ');
    await expect.poll(testo).toMatch(/non so perché $/);
    await page.keyboard.type('fine');
    await expect.poll(testo).toMatch(/non so perché fine$/);
  });
}

const capo = ['ce', 'ta', 'pm', 'lexical', 'slate', 'draft', 'ck', 'quill'];
for (const nome of capo) {
  test(`${nome}: Invio chiude la parola sulla riga giusta, col cursore sulla nuova`, async ({ app, openTab, testServer }) => {
    const { page, testo } = await apri(app, openTab, testServer, nome);
    await batti(page, 'Saluti,');
    await page.keyboard.press('Enter');
    await batti(page, 'marco');
    await page.keyboard.press('Enter');
    await page.keyboard.type('x');
    await expect.poll(testo).toBe('Saluti,\nMarco\nx');
  });
  test(`${nome}: Maiusc+Invio dopo «perchè»`, async ({ app, openTab, testServer }) => {
    const { page, testo } = await apri(app, openTab, testServer, nome);
    await batti(page, 'Non so perchè');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('y');
    await expect.poll(testo).toBe('Non so perché\ny');
  });
}

for (const nome of ['pm', 'ck']) {
  test(`${nome}: controllo, Maiusc+Invio senza correzione`, async ({ app, openTab, testServer }) => {
    const { page, testo } = await apri(app, openTab, testServer, nome);
    await batti(page, 'Non so bene');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('y');
    await expect.poll(testo).toBe('Non so bene\ny');
  });
}

test('chat Slate che manda con Invio: mai una correzione dopo l\'invio, e il messaggio mandato è corretto o intatto', async ({ app, openTab, testServer }) => {
  const { page, testo } = await apri(app, openTab, testServer, 'slateChat');
  await batti(page, 'Ciao, non so perchè');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.slInviati.length)).toBe(1);
  const inviato = await page.evaluate(() => window.slInviati[0]);
  expect(['Ciao, non so perché', 'Ciao, non so perchè']).toContain(inviato);
  await page.waitForTimeout(800);
  expect(await testo()).toBe('');
  await page.keyboard.type('nuovo');
  await page.waitForTimeout(500);
  expect(await testo()).toBe('nuovo');
});

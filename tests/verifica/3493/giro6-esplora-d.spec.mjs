// Esplorazione del giro 6, quarta parte.
import { test, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { davanti, menuDi } from '../../helpers/menuContestuale.mjs';
import { writeFileSync, readFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

test.describe.configure({ retries: 0 });
const leggi = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '(non c\'è)');
const viste = new Set();
mkdirSync('tests/.shots/g6', { recursive: true });
const scatta = (page, n) => page.screenshot({ path: `tests/.shots/g6/${n}.png` }).catch((e) => console.log('shot', e.message));
const lancia = (app, file) => app.evaluate(async (_e, p) => {
  const rq = process.mainModule.require;
  const win = rq('electron').BrowserWindow.getAllWindows().find((w) => w._filoTabs);
  const r = await rq(rq('node:path').join(process.cwd(), 'src/main/services/fileCodice.js')).apriInSchede([p], win);
  return JSON.stringify(r);
}, file);
async function apri(app, file) {
  await lancia(app, file);
  const page = await aspettaFinestra(app, (w) => /codice\.html\?f=/.test(w.url()) && !viste.has(w), `la scheda di ${file} non è nata`);
  viste.add(page);
  await page.waitForFunction(() => window.__filoCodice && window.__filoCodice.vista(), null, { timeout: 15000 }).catch(() => console.log('!! nessuna vista', file));
  await page.waitForTimeout(700);
  await davanti(app, page);
  return page;
}
const avvisi = (page) => page.evaluate(() => `${document.getElementById('toasts').innerText} | ${document.getElementById('avvisoSalva').innerText} | ${document.getElementById('saveState').innerText}`.replace(/\n/g, ' / '));
const voci = async (page, dove, opz = {}) => {
  await dove.click({ button: 'right', ...opz });
  const menu = menuDi(page);
  const ok = await menu.locator('.sn-menu').first().waitFor({ timeout: 4000 }).then(() => true, () => false);
  if (!ok) return { menu, nomi: 'NESSUN MENU' };
  const nomi = await menu.valuta(() => [document.querySelector('.sn-menu').innerText.slice(0, 300), ...[...document.querySelectorAll('.sn-menu .sn-menu-row-btn, .sn-menu .sn-menu-item')].filter((x) => !x.hidden).map((x) => x.getAttribute('aria-label') || x.textContent.trim())]);
  return { menu, nomi };
};
const appunti = (app) => app.evaluate(({ clipboard }) => clipboard.readText());

test('cerca lettera per lettera', async ({ app }) => {
  const dir = cartellaTemporanea('filo-g6-');
  const L = Array.from({ length: 200 }, (_, i) => `2026-12-26 02:00:00 ${i % 50 === 7 ? 'ERROR rotto' : 'INFO copia'} ${i}`).join('\n') + '\n';
  for (const n of ['a.txt', 'a.log']) {
    writeFileSync(join(dir, n), L);
    const p = await apri(app, join(dir, n));
    await p.keyboard.press('Control+f');
    await p.waitForTimeout(300);
    for (const c of 'ERROR') { await p.keyboard.type(c); await p.waitForTimeout(150); console.log(n, c, await p.locator('[data-sr="count"]').innerText()); }
  }
  writeFileSync(join(dir, 'binario.dat'), Buffer.from(Array.from({ length: 4000 }, (_, i) => (i * 7) % 256)));
  console.log('BINARIO', await lancia(app, join(dir, 'binario.dat')));
  await new Promise((r) => setTimeout(r, 2000));
  for (const w of app.windows()) { const t = await w.evaluate(() => document.body.innerText).catch(() => ''); if (/binario/.test(t)) console.log('  detto in', w.url().slice(0, 50), t.match(/.*binario.*/g)); }
  writeFileSync(join(dir, 'grosso.txt'), 'riga di prova con parole\n'.repeat(500_000));
  console.log('GROSSO', await lancia(app, join(dir, 'grosso.txt')));
  await new Promise((r) => setTimeout(r, 3000));
  for (const w of app.windows()) { const t = await w.evaluate(() => document.body.innerText.slice(0, 5000)).catch(() => ''); if (/grosso|10 MB/.test(t)) console.log('  detto in', w.url().slice(0, 50), t.slice(0, 300)); }
});

test('markdown vero', async ({ app }) => {
  test.setTimeout(200_000);
  const dir = cartellaTemporanea('filo-g6-');
  const md = join(dir, 'guida.md');
  writeFileSync(md, '# Guida\r\n\r\nCiao [sito](https://filo.example/x) e **grassetto**\r\nseconda riga\r\n\r\n- [ ] uno\r\n  - [ ] dentro\r\n- [x] due\r\n\r\n1. a\r\n2. [ ] b\r\n\r\n| nome | età |\r\n|:--|--:|\r\n| Anna | 3 |\r\n\r\nTitolo sotto\r\n====\r\n\r\n    codice rientrato\r\n\r\nFine.\r\n');
  const page = await apri(app, md);
  await scatta(page, 'md-guida');
  const T = leggi(md);
  await page.locator('.lf-md input[type="checkbox"]').nth(1).click();
  await page.waitForTimeout(1000);
  console.log('SPUNTA', JSON.stringify(leggi(md).split('\r\n').filter((r, i) => r !== T.split('\r\n')[i])), leggi(md).length === T.length);
  let m = await voci(page, page.locator('.lf-md p').first());
  console.log('MENU PARAGRAFO', m.nomi); await page.keyboard.press('Escape');
  m = await voci(page, page.locator('.lf-md a').first());
  console.log('MENU LINK', m.nomi); await page.keyboard.press('Escape');
  await page.locator('.lf-md p').first().dblclick();
  await page.keyboard.press('Control+c');
  await page.waitForTimeout(300);
  console.log('PAROLA', JSON.stringify(await appunti(app)));
  await page.keyboard.type('b');
  await page.waitForTimeout(500);
  console.log('BATTUTO dopo una selezione:', await page.locator('.sn-sidebar-casella .sn-sidebar-input textarea').inputValue(), leggi(md).length === T.length);
  await scatta(page, 'md-dopo');
});

test('csv: numeri, menu, cella che manca, due schede sullo stesso file', async ({ app }) => {
  test.setTimeout(200_000);
  const dir = cartellaTemporanea('filo-g6-');
  const f = join(dir, 'conti.csv');
  writeFileSync(f, 'voce;importo;cap\nA;12,5;00184\nB;950;20121\nC;2500\nD;3100;00100\nE;n/a;\n');
  const page = await apri(app, f);
  await scatta(page, 'csv');
  let m = await voci(page, page.locator('.lf-t-col').nth(1));
  console.log('MENU COLONNA', m.nomi); await page.keyboard.press('Escape');
  m = await voci(page, page.locator('.lf-t-riga').nth(1).locator('.lf-t-cella').nth(1));
  console.log('MENU CELLA', m.nomi); await page.keyboard.press('Escape');
  await page.locator('.lf-t-riga').nth(2).locator('.lf-t-cella').nth(2).dblclick();
  await page.keyboard.type('10100');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1000);
  console.log('CELLA MANCANTE', JSON.stringify(leggi(f)), 'casella:', await page.locator('.sn-sidebar-casella .sn-sidebar-input textarea').inputValue());
  await scatta(page, 'csv-cella-mancante');
  const prima = app.windows().length;
  console.log('RIAPERTO', await lancia(app, f));
  await page.waitForTimeout(1500);
  console.log('schede nuove', app.windows().length - prima);
});

test('chiudi e riapri: originale, forma, file con link simbolico e nome lungo', async ({ app }) => {
  test.setTimeout(200_000);
  const dir = cartellaTemporanea('filo-g6-');
  const f = join(dir, `${'nome molto lungo '.repeat(8)}.py`);
  writeFileSync(f, 'def f(x):\n    return x\n');
  let p = await apri(app, f);
  await p.evaluate(() => { const v = window.__filoCodice.vista(); v.textarea.focus(); v.seleziona(0, 0); });
  await p.keyboard.type('# mio');
  await p.keyboard.press('Enter');
  await p.waitForTimeout(1200);
  await p.locator('#colonna button').last().click();
  await p.waitForTimeout(500);
  await scatta(p, 'piu');
  await p.locator('[data-elemento="porta-fuori"]').first().click();
  await p.waitForTimeout(500);
  await scatta(p, 'porta-fuori');
  await p.close();
  await new Promise((r) => setTimeout(r, 800));
  p = await apri(app, f);
  await p.locator('#colonna [data-elemento="cambi"]').click();
  await p.waitForTimeout(500);
  console.log('RIAPERTO cambi', await p.locator('#fianco').innerText());
  await p.locator('#fianco').getByText('Torna com\'era').click();
  await p.waitForTimeout(1200);
  console.log('TORNA', JSON.stringify(leggi(f)), await avvisi(p), readdirSync(dir));
  await p.keyboard.press('Control+z');
  await p.waitForTimeout(1200);
  console.log('ANNULLA IL TORNA', JSON.stringify(leggi(f)));
});

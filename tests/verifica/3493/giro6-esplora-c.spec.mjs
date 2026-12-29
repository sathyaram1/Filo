// Esplorazione del giro 6, terza parte: registro, segni, esegui, finestra stretta, dimentica l'originale.
import { test, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { davanti, menuDi } from '../../helpers/menuContestuale.mjs';
import { writeFileSync, readFileSync, appendFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

test.describe.configure({ retries: 0 });
const leggi = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '(non c\'è)');
const viste = new Set();
mkdirSync('tests/.shots/g6', { recursive: true });
const scatta = (page, n) => page.screenshot({ path: `tests/.shots/g6/${n}.png` }).catch((e) => console.log('shot', e.message));
async function apri(app, file) {
  await app.evaluate(async (_e, p) => {
    const rq = process.mainModule.require;
    const win = rq('electron').BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    await rq(rq('node:path').join(process.cwd(), 'src/main/services/fileCodice.js')).apriInSchede([p], win);
  }, file);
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
  const nomi = await menu.valuta(() => [...document.querySelectorAll('.sn-menu .sn-menu-row-btn, .sn-menu .sn-menu-item')].filter((x) => !x.hidden).map((x) => x.getAttribute('aria-label') || x.textContent.trim()));
  return { menu, nomi };
};
const chiudiMenu = async (page) => { await page.keyboard.press('Escape'); await page.waitForTimeout(200); };

test('il registro: cerca, tasto destro, testo mentre un altro ci scrive', async ({ app }) => {
  test.setTimeout(150_000);
  const dir = cartellaTemporanea('filo-g6-');
  const l = join(dir, 'x.log');
  const L = Array.from({ length: 200 }, (_, i) => `2026-12-26 02:${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')} ${i % 50 === 7 ? 'ERROR rotto' : i % 40 === 3 ? 'WARN lento' : 'INFO copia'} ${i}`).join('\n') + '\n';
  writeFileSync(l, L);
  const p = await apri(app, l);
  await scatta(p, 'log');
  let m = await voci(p, p.locator('.cd-testo'), { position: { x: 300, y: 200 } });
  console.log('MENU LOG', m.nomi);
  await chiudiMenu(p);
  await p.keyboard.press('Control+f');
  await p.waitForTimeout(300);
  await p.keyboard.type('ERROR');
  await p.waitForTimeout(400);
  await scatta(p, 'log-cerca');
  m = await voci(p, p.locator('#colonna [data-elemento="search-replace"]'));
  console.log('MENU cerca log', m.nomi);
  await chiudiMenu(p);
  await p.locator('#colonna [data-elemento="forma"]').click();
  await p.waitForTimeout(500);
  await p.evaluate(() => { const v = window.__filoCodice.vista(); v.textarea.focus(); v.seleziona(0, 0); });
  await p.keyboard.type('NOTA ');
  appendFileSync(l, 'riga nuova da fuori\n');
  await p.waitForTimeout(3000);
  console.log('LOG modificato e cresciuto: nota', leggi(l).startsWith('NOTA '), 'riga nuova', leggi(l).includes('riga nuova'), await avvisi(p));
  await scatta(p, 'log-conflitto');
});

test('segni a margine, rimetti la riga, dimentica l\'originale, finestra stretta', async ({ app, shell }) => {
  test.setTimeout(150_000);
  const dir = cartellaTemporanea('filo-g6-');
  const f = join(dir, 'conf.ini');
  const T = Array.from({ length: 30 }, (_, i) => `chiave${i} = valore${i}`).join('\n') + '\n';
  writeFileSync(f, T);
  const p = await apri(app, f);
  await p.evaluate(() => { const v = window.__filoCodice.vista(); v.textarea.focus(); const i = v.valore().indexOf('valore3'); v.seleziona(i, i + 7); });
  await p.keyboard.type('nuovo');
  await p.evaluate(() => { const v = window.__filoCodice.vista(); const i = v.valore().indexOf('chiave10'); v.seleziona(i, i + v.valore().slice(i).indexOf('\n') + 1); });
  await p.keyboard.press('Delete');
  await p.waitForTimeout(1500);
  console.log('SEGNI', await p.evaluate(() => [...document.querySelectorAll('.cd-n')].filter((x) => x.className !== 'cd-n' || x.title).map((x) => `${x.textContent} ${x.className} «${x.title}»`)));
  const segno = p.locator('.cd-n').nth(3);
  await segno.hover(); await p.waitForTimeout(700); await scatta(p, 'segno-hover');
  let m = await voci(p, segno);
  console.log('MENU SEGNO', m.nomi); await chiudiMenu(p);
  await segno.click(); await p.waitForTimeout(500); await scatta(p, 'segno-clic');
  m = await voci(p, p.locator('#fianco .cd-voce').first());
  console.log('MENU CAMBIO', m.nomi); await chiudiMenu(p);
  m = await voci(p, p.locator('#colonna [data-elemento="cambi"]'));
  await m.menu.locator('[aria-label^="Dimentica"]').first().click();
  await p.waitForTimeout(1000);
  console.log('DIMENTICA', await avvisi(p), 'colonna', await p.evaluate(() => [...document.querySelectorAll('#colonna [data-elemento]')].map((x) => x.dataset.elemento)));
  for (const w of app.windows()) { const t = await w.evaluate(() => document.querySelector('[role="alertdialog"],[role="dialog"]')?.innerText || '').catch(() => ''); if (t) console.log('DIALOGO', w.url().slice(0, 40), t.slice(0, 300)); }
  await scatta(p, 'dimentica');
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); w.setSize(560, 600); });
  await p.waitForTimeout(800);
  await scatta(p, 'stretta');
  await p.keyboard.press('Control+f'); await p.waitForTimeout(500);
  await scatta(p, 'stretta-cerca');
});

test('esegui uno script, porta fuori, casella con un errore', async ({ app }) => {
  test.setTimeout(150_000);
  const dir = cartellaTemporanea('filo-g6-');
  const f = join(dir, 'conta.sh');
  writeFileSync(f, 'echo uno\nsleep 1\necho due >&2\n');
  const p = await apri(app, f);
  await p.locator('#colonna [data-elemento="esegui"]').click();
  await p.waitForTimeout(500);
  await scatta(p, 'esegui');
  await p.locator('#fianco [data-c="via"]').click();
  await p.waitForTimeout(800);
  await scatta(p, 'esegui-in-corso');
  await p.waitForTimeout(3000);
  console.log('USCITA', await p.locator('#fianco').innerText());
  await scatta(p, 'esegui-finito');
  const campo = p.locator('.sn-sidebar-casella .sn-sidebar-input textarea');
  await campo.fill('cosa fa?');
  await campo.press('Enter');
  await p.waitForTimeout(3500);
  await scatta(p, 'casella-senza-modello');
  await p.locator('#colonna button').last().click();
  await p.waitForTimeout(500);
  await scatta(p, 'piu');
});

// Esplorazione del giro 6, seconda parte: stampa ciò che resta sul disco e ciò che Filo dice.
import { test, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { davanti, menuDi } from '../../helpers/menuContestuale.mjs';
import { writeFileSync, readFileSync, mkdirSync, unlinkSync, renameSync, existsSync } from 'node:fs';
import { join } from 'node:path';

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
const voci = async (page, dove) => {
  await dove.click({ button: 'right' });
  const menu = menuDi(page);
  await menu.locator('.sn-menu').first().waitFor({ timeout: 5000 });
  const nomi = await menu.valuta(() => [...document.querySelectorAll('.sn-menu .sn-menu-row-btn, .sn-menu .sn-menu-item')].filter((x) => !x.hidden).map((x) => x.getAttribute('aria-label') || x.textContent.trim()));
  return { menu, nomi };
};
const piu = async (page, id) => {
  if (!(await page.locator(`#colonna [data-elemento="${id}"]`).count())) await page.locator('#colonna button').last().click();
  await page.waitForTimeout(200);
  await page.locator(`[data-elemento="${id}"]`).first().click();
  await page.waitForTimeout(300);
};

test('codifica che non sa scrivere le lettere', async ({ app }) => {
  const dir = cartellaTemporanea('filo-g6-');
  const f = join(dir, 'nota.txt');
  const T = 'Prezzo 5 € 😀 łódź\nseconda\n';
  writeFileSync(f, T);
  const page = await apri(app, f);
  await piu(page, 'codifica');
  await scatta(page, 'codifica');
  await page.locator('#fianco select').first().selectOption('latin1');
  await page.waitForTimeout(1500);
  console.log('CODIFICA:', JSON.stringify(readFileSync(f, 'latin1')), await avvisi(page));
  await scatta(page, 'codifica-dopo');
});

test('file tolto, spostato, cambiato fuori mentre scrivo', async ({ app }) => {
  test.setTimeout(200_000);
  const dir = cartellaTemporanea('filo-g6-');
  const f = join(dir, 'nota.txt');
  writeFileSync(f, 'uno\ndue\n');
  let page = await apri(app, f);
  await page.locator('.cd-testo').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('tre');
  await page.waitForTimeout(1200);
  unlinkSync(f);
  await page.waitForTimeout(3500);
  console.log('TOLTO:', await avvisi(page));
  await page.keyboard.type(' quattro');
  await page.waitForTimeout(2500);
  console.log('TOLTO e scritto:', JSON.stringify(leggi(f)), await avvisi(page));
  await scatta(page, 'tolto');

  const g = join(dir, 'due.txt');
  writeFileSync(g, 'uno\ndue\n');
  page = await apri(app, g);
  await page.locator('.cd-testo').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('mio');
  writeFileSync(g, 'ALTRO\ndue\n');
  await page.waitForTimeout(3500);
  console.log('CONFLITTO:', JSON.stringify(leggi(g)), await avvisi(page));
  await scatta(page, 'conflitto');

  const d2 = join(dir, 'sotto');
  mkdirSync(d2);
  const h = join(d2, 'tre.txt');
  writeFileSync(h, 'uno\n');
  page = await apri(app, h);
  renameSync(d2, join(dir, 'sotto2'));
  await page.locator('.cd-testo').click();
  await page.keyboard.type('x');
  await page.waitForTimeout(3000);
  console.log('CARTELLA SPOSTATA:', leggi(h), await avvisi(page));
  await scatta(page, 'cartella-spostata');
});

test('sostituisci tutto nelle forme, json modificato, log non scritto', async ({ app }) => {
  test.setTimeout(200_000);
  const dir = cartellaTemporanea('filo-g6-');
  const j = join(dir, 'dati.json');
  writeFileSync(j, '{\r\n  "nome": "Anna \\"la\\" rossa",\r\n  "grande": 12345678901234567890,\r\n  "vero": true,\r\n  "lista": [1, 2]\r\n}\r\n');
  const page = await apri(app, j);
  await scatta(page, 'json');
  const cambia = async (nome, valore) => {
    await page.locator('.lf-v-riga', { hasText: nome }).first().locator('.lf-v-valore').dblclick();
    await page.waitForTimeout(200);
    console.log('  campo:', await page.evaluate(() => document.activeElement.value));
    await page.keyboard.press('Control+a');
    await page.keyboard.type(valore);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(900);
    console.log(`JSON ${nome} -> ${valore}:`, JSON.stringify(leggi(j)), await avvisi(page));
  };
  await cambia('nome', 'Lia "x"\\');
  await cambia('grande', 'ciao');
  await cambia('vero', 'false');
  let m = await voci(page, page.locator('.lf-v-riga', { hasText: 'nome' }).first());
  console.log('MENU JSON', m.nomi);
  await m.menu.principale?.screenshot({ path: 'tests/.shots/g6/menu-json.png' }).catch(() => {});
  await page.keyboard.press('Escape');
  m = await voci(page, page.locator('.cd-cosa'));
  console.log('MENU COSA', m.nomi);
  await page.keyboard.press('Escape');
  for (const id of ['search-replace', 'forma', 'cambi']) { m = await voci(page, page.locator(`#colonna [data-elemento="${id}"]`)); console.log('MENU', id, m.nomi); await page.keyboard.press('Escape'); }
  m = await voci(page, page.locator('#colonna button').last());
  console.log('MENU +', m.nomi);
  await page.keyboard.press('Escape');
  await page.locator('#colonna [data-elemento="cambi"]').click();
  await page.waitForTimeout(400);
  await scatta(page, 'json-cambi');
  await page.locator('#colonna button').last().click();
  await page.waitForTimeout(400);
  await scatta(page, 'piu');

  const l = join(dir, 'x.log');
  const L = Array.from({ length: 50 }, (_, i) => `2026-12-26 02:00:${String(i).padStart(2, '0')} INFO copia ${i}`).join('\n') + '\n';
  writeFileSync(l, L);
  const p2 = await apri(app, l);
  await p2.keyboard.press('Control+f');
  await p2.waitForTimeout(300);
  await p2.keyboard.type('copia');
  m = await voci(p2, p2.locator('#colonna [data-elemento="search-replace"]'));
  console.log('MENU cerca log', m.nomi);
  await m.menu.locator('[aria-label^="Sostituisci"]').first().click().catch((e) => console.log(e.message.slice(0, 200)));
  await p2.waitForTimeout(500);
  await p2.locator('[data-sr="repl"]').fill('ZZ').catch(() => console.log('niente sostituisci'));
  await p2.locator('[data-sr="all"]').click().catch(() => {});
  await p2.waitForTimeout(1200);
  console.log('LOG toccato?', leggi(l) !== L, await avvisi(p2));
  await scatta(p2, 'log-cerca');
});

test('spazio incollato, non proporlo più, preferenze, scuro', async ({ app, openTab }) => {
  test.setTimeout(200_000);
  const dir = cartellaTemporanea('filo-g6-');
  const f = join(dir, 'a.env');
  writeFileSync(f, 'DB_PASSWORD=vecchia\nPORT=1\n');
  const page = await apri(app, f);
  await app.evaluate(({ clipboard }) => clipboard.writeText('Nuova!88 '));
  await page.evaluate(() => { const v = window.__filoCodice.vista(); v.textarea.focus(); v.seleziona(12, 19); });
  await page.keyboard.press('Control+v');
  await page.waitForTimeout(2000);
  console.log('PROPOSTE', await page.locator('.cd-proposta').allInnerTexts(), JSON.stringify(leggi(f)));
  await scatta(page, 'spazio');
  const p = page.locator('.cd-proposta').first();
  if (await p.count()) {
    await p.hover(); await page.waitForTimeout(900); await scatta(page, 'spazio-hover');
    const m = await voci(page, p); console.log('MENU PROPOSTA', m.nomi); await page.keyboard.press('Escape');
    await p.click(); await page.waitForTimeout(1200); console.log('DOPO', JSON.stringify(leggi(f)));
  }
  await page.evaluate(() => { document.documentElement.dataset.snTheme = 'dark'; });
  await page.locator('#colonna [data-elemento="cambi"]').click();
  await page.waitForTimeout(400);
  await scatta(page, 'scuro-cambi');
  const segno = page.locator('.cd-n.cd-cambiata, .cd-segno, .cd-numeri [title]').first();
  console.log('SEGNO', await segno.count());
  const pref = await openTab('filo://preferences/preferences.html');
  await pref.waitForTimeout(1000);
  await pref.evaluate(() => { const el = [...document.querySelectorAll('*')].find((x) => x.children.length === 0 && /File di testo e di codice/.test(x.textContent)); for (let p = el; p; p = p.parentElement) if (p.tagName === 'DETAILS') p.open = true; el?.scrollIntoView(); });
  await pref.waitForTimeout(500);
  await scatta(pref, 'preferenze');
});

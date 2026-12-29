// Esplorazione del giro 6, quinta parte: riapertura, modifiche chieste a Filo, trascinamento.
import { test, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { davanti } from '../../helpers/menuContestuale.mjs';
import { writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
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
const chiudi = (app, page) => app.evaluate(({ BrowserWindow }, u) => {
  for (const w of BrowserWindow.getAllWindows()) { const t = w._filoTabs?.tabs.find((x) => x.view.webContents.getURL() === u); if (t) w._filoTabs.closeTab(t.id); }
}, page.url());
const avvisi = (page) => page.evaluate(() => `${document.getElementById('toasts').innerText} | ${document.getElementById('avvisoSalva').innerText} | ${document.getElementById('saveState').innerText}`.replace(/\n/g, ' / '));

test('chiudi e riapri', async ({ app }) => {
  test.setTimeout(100_000);
  const dir = cartellaTemporanea('filo-g6-');
  const f = join(dir, 'a.py');
  writeFileSync(f, 'def f(x):\n    return x\n');
  let p = await apri(app, f);
  await p.evaluate(() => { const v = window.__filoCodice.vista(); v.textarea.focus(); v.seleziona(0, 0); });
  await p.keyboard.type('# mio');
  await p.keyboard.press('Enter');
  await chiudi(app, p);
  await new Promise((r) => setTimeout(r, 1500));
  console.log('CHIUSO SUBITO', JSON.stringify(leggi(f)));
  p = await apri(app, f);
  await p.locator('#colonna [data-elemento="cambi"]').click();
  await p.waitForTimeout(500);
  console.log('RIAPERTO cambi', await p.locator('#fianco').innerText());
  await p.locator('#fianco').getByText('Torna com\'era').click();
  await p.waitForTimeout(1200);
  console.log('TORNA', JSON.stringify(leggi(f)), await avvisi(p));
  await p.keyboard.press('Control+z');
  await p.waitForTimeout(1200);
  console.log('ANNULLA IL TORNA', JSON.stringify(leggi(f)));
});

test('modifiche chieste a Filo in ogni forma, e una che non si trova', async ({ app }) => {
  test.setTimeout(150_000);
  const dir = cartellaTemporanea('filo-g6-');
  const risponde = (formatta, text = 'Fatto.') => app.evaluate(async (_e, t) => {
    const models = Object.fromEntries(Object.values(globalThis.SN_CONST.ACTIONS).map((k) => [k, 'deepseek-flash']));
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models, modelRegistry: globalThis.SN_TEST_MODELS.registry, security: { privacy: { livello: 'delicate' } } });
    globalThis.__visti = [];
    const finto = async ({ attempts, messages }) => { globalThis.__visti.push(JSON.stringify(messages)); return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: t }; };
    globalThis.SN_PROVIDERS.completeWithFallback = finto; globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, JSON.stringify({ text, status: 'done', ...(formatta ? { formatta } : {}) }));
  const chiedi = async (p, t) => { const c = p.locator('.sn-sidebar-casella .sn-sidebar-input textarea'); await c.fill(t); await c.press('Enter'); await p.waitForTimeout(2500); };
  const casi = [
    ['m.csv', 'nome;eta\nAnna;3\nLia;4\n', 'Anna;3', 'Anna;5'],
    ['d.json', '{\n  "a": 1\n}\n', '"a": 1', '"a": 2'],
    ['l.md', '# T\n\n- [ ] uno\n', '- [ ] uno', '- [x] uno'],
    ['r.log', '2026-12-26 02:00:00 INFO a\n2026-12-26 02:00:01 INFO b\n2026-12-26 02:00:02 ERROR c\n', 'INFO a', 'INFO z'],
    ['n.txt', 'uno due uno\n', 'non c\'è', 'x'],
    ['v.txt', 'uno due uno\n', 'uno', 'tre'],
  ];
  for (const [n, t, cerca, con] of casi) {
    writeFileSync(join(dir, n), t);
    await risponde([{ op: 'sostituisci', cerca, con }]);
    const p = await apri(app, join(dir, n));
    await chiedi(p, 'cambia');
    console.log(`\n${n}:`, JSON.stringify(leggi(join(dir, n))), '|', await avvisi(p));
    console.log('  chat:', (await p.locator('.sn-sidebar-casella').innerText()).replace(/\n+/g, ' / ').slice(0, 400));
    await scatta(p, `chiesto-${n}`);
  }
});

test('casella piena: chat aperta su un file lungo, e la colonna col fuoco da tastiera', async ({ app }) => {
  const dir = cartellaTemporanea('filo-g6-');
  const f = join(dir, 'a.txt');
  writeFileSync(f, Array.from({ length: 120 }, (_, i) => `riga ${i}`).join('\n'));
  const p = await apri(app, f);
  await p.locator('.cd-testo').click();
  for (let i = 0; i < 6; i++) { await p.keyboard.press('Tab'); console.log('TAB', await p.evaluate(() => `${document.activeElement.tagName}.${document.activeElement.className} ${document.activeElement.title || ''}`)); }
  await p.waitForTimeout(900);
  console.log('INTATTO', leggi(f).slice(0, 30), leggi(f).includes('\t'));
});

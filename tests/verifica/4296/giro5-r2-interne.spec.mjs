// Giro 5 di #4296: testo a metà nelle pagine di Filo.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { readdirSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SHOTS = join(ROOT, 'tests', '.shots');
const impedimento = (app) => app.evaluate(async (_e, f) => {
  const M = process.mainModule.require(f);
  const r = await M.impedimento({ ...M.FONTI, schermoIntero: async () => false, batteria: async () => null, modelli: () => false }, { ultimo: true });
  return r ? r.codice : null;
}, join(ROOT, 'src', 'main', 'impedimentiAggiornamento.js'));
const dice = (...x) => console.log('ESITO |', ...x);
const CAMPI = 'textarea, input:not([type]), input[type=text], input[type=search], input[type=password], input[type=number], input[type=url], input[type=email], input[type=date], [contenteditable=true], [contenteditable=plaintext-only], [contenteditable=""]';
const chiudiTutte = (app) => app.evaluate(({ BrowserWindow }) => { const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; for (const s of [...t.tabs].slice(1)) t.closeTab(s.id); });

test('r2 pagine di Filo con un campo scritto a metà', async ({ app, openTab }) => {
  test.setTimeout(600_000);
  mkdirSync(SHOTS, { recursive: true });
  await home(app);
  for (const d of readdirSync(join(ROOT, 'src', 'pages'))) {
    if (!existsSync(join(ROOT, 'src', 'pages', d, `${d}.html`)) || ['menu', 'error', 'riquadri', 'home'].includes(d)) continue;
    const u = `filo://${d}/${d}.html`;
    let p;
    try { p = await openTab(u); } catch (e) { dice(d, 'non si apre', e.message.slice(0, 80)); continue; }
    await p.waitForTimeout(1500);
    const n = await p.locator(CAMPI).count();
    const visti = [];
    for (let i = 0; i < n && visti.length < 5; i++) {
      const c = p.locator(CAMPI).nth(i);
      if (!await c.isVisible().catch(() => false) || !await c.isEditable().catch(() => false)) continue;
      const nome = await c.evaluate((x) => x.id || x.className || x.placeholder || x.tagName);
      try {
        await c.click({ timeout: 2000 });
        await p.keyboard.type('una frase lunga a mano 12', { delay: 5 });
        await p.waitForTimeout(700);
        visti.push(`${nome} → ${await impedimento(app)}`);
        await c.fill('').catch(() => {});
      } catch (e) { visti.push(`${nome} non si clicca`); }
    }
    dice(d, '|', visti.join(' ; ') || `nessun campo visibile (${n})`);
    await chiudiTutte(app);
    await new Promise((r) => setTimeout(r, 200));
  }
});

test('r2 documenti del computer a metà', async ({ app }) => {
  test.setTimeout(200_000);
  const d = cartellaTemporanea('doc-g5-');
  writeFileSync(join(d, 'nota.txt'), 'prima riga\nseconda riga\n');
  writeFileSync(join(d, 'conti.csv'), 'a,b\n1,2\n3,4\n');
  writeFileSync(join(d, 'legge.md'), '# Titolo\n\ntesto\n');
  writeFileSync(join(d, 'pagina.html'), '<title>Locale</title><textarea id="x"></textarea>');
  for (const f of ['nota.txt', 'conti.csv', 'legge.md', 'pagina.html']) {
    await app.evaluate(({ BrowserWindow }, url) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(url, { fileDelComputer: true }); }, pathToFileURL(join(d, f)).href);
    await new Promise((r) => setTimeout(r, 3000));
    const url = await app.evaluate(({ BrowserWindow }) => { const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; return t.tabs.find((s) => s.id === t.activeId).url; });
    const p = app.windows().find((w) => w.url() === url);
    dice(f, url, 'impedimento', await impedimento(app));
    if (p) {
      await p.screenshot({ path: join(SHOTS, `g5-${f}.png`) });
      const c = p.locator(CAMPI);
      const n = await c.count();
      for (let i = 0; i < n; i++) if (await c.nth(i).isVisible()) { await c.nth(i).click(); await p.keyboard.type('riga aggiunta a mano'); await p.waitForTimeout(1200); dice(f, 'scritto in', await c.nth(i).evaluate((x) => x.id || x.className), 'impedimento', await impedimento(app)); break; }
    }
    await chiudiTutte(app);
  }
  dice(JSON.stringify(readdirSync(d)));
});

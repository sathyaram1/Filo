// Dalla pagina Markdown una password coperta si copia vera, come dal testo e dalle altre forme.
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { davanti, menuDi } from '../../helpers/menuContestuale.mjs';

const appunti = (app) => app.evaluate(async ({ clipboard }) => String(await clipboard.readText()));
async function scelta(app) {
  const f = join(cartellaInCasa('filo-3493-'), 'L.md');
  writeFileSync(f, '# Accesso\n\nPassword: Tramonto!42x\n\nultima riga\n');
  await home(app);
  await app.evaluate(({ app: a, clipboard }, p) => { clipboard.writeText('VUOTO'); a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, f);
  const p = await aspettaFinestra(app, (w) => /codice\.html\?f=/.test(w.url()), 'il lettore non si è aperto');
  await p.locator('.sn-sidebar-casella .sn-sidebar-input textarea').waitFor();
  await davanti(app, p);
  await p.locator('.lf-md p').first().evaluate((el) => { const s = getSelection(); s.removeAllRanges(); const r = document.createRange(); r.selectNodeContents(el); s.addRange(r); });
  return p;
}

test('r2 pagina Markdown: Ctrl+C su una password coperta copia quella vera', async ({ app }) => {
  const p = await scelta(app);
  await p.keyboard.press('ControlOrMeta+c');
  await expect.poll(() => appunti(app)).toContain('Tramonto!42x');
});

test('r2 pagina Markdown: «Copia» del tasto destro su una password coperta copia quella vera', async ({ app }) => {
  const p = await scelta(app);
  await p.locator('.lf-md p').first().click({ button: 'right', position: { x: 20, y: 8 } });
  await menuDi(p).scegli('Copia');
  await expect.poll(() => appunti(app)).toContain('Tramonto!42x');
});

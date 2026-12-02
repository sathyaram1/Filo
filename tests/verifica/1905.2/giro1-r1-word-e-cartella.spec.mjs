// #1905.2 giro 1, rilievo 1 — Da un file aperto, un collegamento a un Word o a una sottocartella della stessa cartella
// non si apre in una scheda per un motivo suo, non di sicurezza: l'avviso deve dire quello, come quando lo si chiede in chat.

import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

const schedaFile = (app, fine) => app.evaluate(({ BrowserWindow }, fine) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => {
    try { const u = x.view.webContents.getURL() || x.url; return /^file:/.test(u) && u.endsWith(fine); } catch (_) { return false; }
  });
  return t ? t.id : null;
}, fine);
const attiva = (app, id) => app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(i), id);

test('r1 da un file aperto, il Word e la sottocartella accanto non si aprono e l\'avviso dice perché, non «bloccato per sicurezza»', async ({ app, avvisi }) => {
  test.setTimeout(60_000);
  const dir = join(cartellaTemporanea('r1-'), 'libro');
  mkdirSync(join(dir, 'capitoli'), { recursive: true });
  writeFileSync(join(dir, 'lettera.docx'), 'PK finto');
  writeFileSync(join(dir, 'capitoli', 'uno.html'), '<!doctype html><title>Uno</title>');
  const file = join(dir, 'indice.html');
  writeFileSync(file, `<!doctype html><meta charset="utf-8"><title>Indice</title>
    <p><a id="doc" href="lettera.docx">lettera</a></p><p><a id="cartella" href="capitoli/">capitoli</a></p>`);
  await home(app);
  const r = await app.evaluate((_e, url) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url }, { parole: `apri ${url}` }), file);
  expect(r.executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'indice.html')), { timeout: 10_000 }).toBeTruthy();
  await attiva(app, id);
  let p = null;
  await expect.poll(async () => Boolean(p = await paginaDellaScheda(app, id, (x) => x.url().endsWith('indice.html'))), { timeout: 10_000 }).toBe(true);
  await expect(p).toHaveTitle('Indice', { timeout: 10_000 });
  const tasto = process.platform === 'darwin' ? 'Meta' : 'Control';

  await p.locator('#doc').click({ modifiers: [tasto] });
  const v = await avvisi();
  await expect(v.locator('.shell-notif.show', { hasText: 'lettera.docx' })).toBeVisible({ timeout: 8000 });
  await expect(v.locator('.shell-notif.show', { hasText: 'lettera.docx' }), 'un Word accanto non è un rischio di sicurezza')
    .toContainText('non si mostra in una scheda');

  await attiva(app, id);
  await p.locator('#cartella').click({ modifiers: [tasto] });
  await expect(v.locator('.shell-notif.show', { hasText: 'capitoli' }), 'una sottocartella accanto non è un rischio di sicurezza')
    .toContainText('cartella, non un file', { timeout: 8000 });
});

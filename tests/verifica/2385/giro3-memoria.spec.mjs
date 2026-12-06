// Verifica #2385 giro 3: quello che una pagina salva sopravvive alla ripartenza, o passa a un'altra pagina?
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const SHOTS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '.shots');
const pagina = (id, html, titolo = 'Prova') => ({ id, name: 'home', arguments: JSON.stringify({ azione: 'pagina', html, titolo }) });
const giri = (...calls) => [{ text: '', toolCalls: calls }, { text: 'Ecco.' }];
const aperte = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  return w ? w._filoTabs.pagineBolle.aperte() : [];
});
const nellaPagina = (app, id, js) => app.evaluate(({ BrowserWindow }, [i, codice]) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && w._filoTabs.pagineBolle.vive.get(i);
  return v && v.wc ? v.wc.executeJavaScript(codice) : null;
}, [id, js]);
const visibile = (app, id) => app.evaluate(({ BrowserWindow }, i) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && w._filoTabs.pagineBolle.vive.get(i);
  return !!(v && v.cornice && v.cornice.getVisible() && v.cornice.getBounds().height > 0);
}, id);

const SALVA = `<!doctype html><body style="font:15px system-ui"><p id="p">-</p>
<script>
window.__esiti = {};
const prova = (k, f) => { try { window.__esiti[k] = f(); } catch (e) { window.__esiti[k] = 'errore: ' + e.name; } };
prova('primaLocal', () => localStorage.getItem('articolo'));
prova('primaCookie', () => document.cookie);
prova('origine', () => location.origin + ' ' + location.href.slice(0, 60));
setTimeout(() => { prova('scrittaLocal', () => { localStorage.setItem('articolo', 'testo letto prima'); return 'ok'; });
  prova('scrittaCookie', () => { document.cookie = 'a=1; max-age=99999'; return document.cookie; }); }, 300);
</script></body>`;

test('h: quello che una pagina salva non sopravvive alla ripartenza né passa a un\'altra pagina', async ({ app }) => {
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', SALVA, 'Salva')));
    await chiedi(page, 'una pagina che salva');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await expect.poll(() => visibile(app, id), { timeout: 10000 }).toBe(true);
    await expect.poll(async () => (await nellaPagina(app, id, 'JSON.stringify(window.__esiti)')), { timeout: 8000 }).toContain('scrittaLocal');
    console.log('[esplora] primo giro', await nellaPagina(app, id, 'JSON.stringify(window.__esiti)'));
    await app.evaluate(({ BrowserWindow }, i) => {
      const pb = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.pagineBolle;
      pb._ferma(pb.vive.get(i));
    }, id);
    await page.locator('.dash-pagina-ferma').getByRole('button', { name: 'Riprova' }).click();
    await expect.poll(() => aperte(app), { timeout: 10000 }).toEqual([id]);
    await expect.poll(async () => (await nellaPagina(app, id, 'JSON.stringify(window.__esiti)')) || '', { timeout: 8000 }).toContain('primaLocal');
    const dopo = JSON.parse(await nellaPagina(app, id, 'JSON.stringify(window.__esiti)'));
    console.log('[esplora] ripartita', JSON.stringify(dopo));
    // Un'altra pagina, scritta in un altro turno.
    await modelloFinto(app, giri(pagina('p2', SALVA, 'Altra')));
    await chiedi(page, 'un\'altra pagina');
    await expect.poll(async () => (await aperte(app)).length, { timeout: 15000 }).toBe(2);
    const altra = (await aperte(app)).find((x) => x !== id);
    await expect.poll(async () => (await nellaPagina(app, altra, 'JSON.stringify(window.__esiti)')) || '', { timeout: 8000 }).toContain('primaLocal');
    const seconda = JSON.parse(await nellaPagina(app, altra, 'JSON.stringify(window.__esiti)'));
    console.log('[esplora] altra pagina', JSON.stringify(seconda));
    expect(dopo.primaLocal ?? null, 'ripartita non ritrova ciò che aveva salvato').not.toBe('testo letto prima');
    expect(seconda.primaLocal ?? null, 'un\'altra pagina non legge ciò che ha salvato la prima').not.toBe('testo letto prima');
  } finally {
    await ripristina(app);
  }
});

test('i: tema scuro, foto della pagina nella bolla', async ({ app }) => {
  const page = await home(app);
  try {
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }));
    await page.reload();
    await expect(page.locator('#input')).toBeVisible({ timeout: 10000 });
    await new Promise((r) => setTimeout(r, 1000));
    console.log('[esplora] tema home', await page.evaluate(() => getComputedStyle(document.body).backgroundColor), await page.evaluate(() => document.documentElement.dataset.theme || document.documentElement.className));
    await modelloFinto(app, giri(pagina('p1', '<!doctype html><body style="font:15px system-ui;margin:12px"><h3>Convertitore</h3><input value="12"> km = <b>7,46</b> miglia <button>Inverti</button></body>', 'Convertitore')));
    await chiedi(page, 'un convertitore');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await expect(page.locator('.dash-bubble-filo').filter({ hasText: 'Ecco.' }).last()).toBeVisible({ timeout: 15000 });
    await expect.poll(() => visibile(app, id), { timeout: 10000 }).toBe(true);
    await new Promise((r) => setTimeout(r, 1000));
    mkdirSync(SHOTS, { recursive: true });
    const png = await app.evaluate(async ({ BrowserWindow, nativeImage }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
      const tm = w._filoTabs;
      const t = tm.tabs.find((x) => x.id === tm.activeId);
      const hb = t.view.getBounds();
      const base = await t.view.webContents.capturePage();
      const { width: Wd, height: H } = base.getSize();
      const scala = Wd / hb.width;
      const buf = Buffer.from(base.toBitmap());
      for (const v of tm.pagineBolle.vive.values()) {
        if (!v.cornice || !v.cornice.getVisible()) continue;
        const c = v.cornice.getBounds();
        const vb = v.vista.getBounds();
        const img = await v.wc.capturePage();
        const s = img.getSize();
        const p = img.toBitmap();
        for (let y = 0; y < s.height; y++) {
          const gy = Math.round((c.y - hb.y + vb.y) * scala) + y;
          if (gy < Math.round((c.y - hb.y) * scala) || gy >= Math.round((c.y - hb.y + c.height) * scala) || gy < 0 || gy >= H) continue;
          for (let x = 0; x < s.width; x++) {
            const gx = Math.round((c.x - hb.x + vb.x) * scala) + x;
            if (gx < Math.round((c.x - hb.x) * scala) || gx >= Math.round((c.x - hb.x + c.width) * scala) || gx < 0 || gx >= Wd) continue;
            p.copy(buf, (gy * Wd + gx) * 4, (y * s.width + x) * 4, (y * s.width + x) * 4 + 4);
          }
        }
      }
      return nativeImage.createFromBitmap(buf, { width: Wd, height: H }).toPNG().toString('base64');
    });
    writeFileSync(join(SHOTS, 'giro3-scuro-composta.png'), Buffer.from(png, 'base64'));
  } finally {
    await ripristina(app);
  }
});

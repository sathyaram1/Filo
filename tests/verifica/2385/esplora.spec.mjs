// Esplorazione, da cancellare: memoria condivisa fra pagine e aspetto col tema scuro.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const SHOTS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '.shots');
const pagina = (id, html, titolo = 'Prova') => ({ id, name: 'home', arguments: JSON.stringify({ azione: 'pagina', html, titolo }) });
const giri = (...calls) => [{ text: '', toolCalls: calls }, { text: 'Ecco.' }];
const vive = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  return w ? w._filoTabs.pagineBolle.aperte() : [];
});
const nella = (app, id, js) => app.evaluate(({ BrowserWindow }, [i, c]) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && w._filoTabs.pagineBolle.vive.get(i);
  return v && v.wc ? v.wc.executeJavaScript(c) : null;
}, [id, js]);

async function foto(app, nome) {
  mkdirSync(SHOTS, { recursive: true });
  const png = await app.evaluate(async ({ BrowserWindow, nativeImage }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const tm = w._filoTabs;
    const t = tm.tabs.find((x) => x.id === tm.activeId);
    const hb = t.view.getBounds();
    const base = await t.view.webContents.capturePage();
    const { width: W, height: H } = base.getSize();
    const scala = W / hb.width;
    const buf = Buffer.from(base.toBitmap());
    for (const v of tm.pagineBolle.vive.values()) {
      if (!v.cornice || !v.cornice.getVisible()) continue;
      const c = v.cornice.getBounds();
      const vb = v.vista.getBounds();
      let img = null;
      try { img = await v.wc.capturePage(); } catch (_) { continue; }
      const s = img.getSize();
      const p = img.toBitmap();
      for (let y = 0; y < s.height; y++) {
        const gy = Math.round((c.y - hb.y + vb.y) * scala) + y;
        if (gy < Math.round((c.y - hb.y) * scala) || gy >= Math.round((c.y - hb.y + c.height) * scala) || gy < 0 || gy >= H) continue;
        for (let x = 0; x < s.width; x++) {
          const gx = Math.round((c.x - hb.x + vb.x) * scala) + x;
          if (gx < Math.round((c.x - hb.x) * scala) || gx >= Math.round((c.x - hb.x + c.width) * scala) || gx < 0 || gx >= W) continue;
          p.copy(buf, (gy * W + gx) * 4, (y * s.width + x) * 4, (y * s.width + x) * 4 + 4);
        }
      }
    }
    return nativeImage.createFromBitmap(buf, { width: W, height: H }).toPNG().toString('base64');
  });
  writeFileSync(join(SHOTS, nome), Buffer.from(png, 'base64'));
}

test('memoria condivisa fra due pagine', async ({ app }) => {
  const A = `<!doctype html><body><p>A</p><script>
window.__e = {};
try { localStorage.setItem('k', 'da-A'); window.__e.ls = 'scritto'; } catch (e) { window.__e.ls = 'errore ' + e.name; }
try { document.cookie = 'k=da-A'; window.__e.ck = document.cookie; } catch (e) { window.__e.ck = 'errore ' + e.name; }
try { const bc = new BroadcastChannel('x'); setInterval(() => bc.postMessage('da-A'), 200); window.__e.bc = 'ok'; } catch (e) { window.__e.bc = 'errore ' + e.name; }
try { const r = indexedDB.open('d'); r.onsuccess = () => { window.__e.idb = 'aperto'; }; r.onerror = () => { window.__e.idb = 'errore'; }; } catch (e) { window.__e.idb = 'errore ' + e.name; }
window.__e.origine = location.origin;
</script></body>`;
  const B = `<!doctype html><body><p>B</p><script>
window.__e = {};
setTimeout(() => { try { window.__e.ls = localStorage.getItem('k'); } catch (e) { window.__e.ls = 'errore ' + e.name; } window.__e.ck = (() => { try { return document.cookie; } catch (e) { return 'errore'; } })(); }, 800);
try { const bc = new BroadcastChannel('x'); bc.onmessage = (m) => { window.__e.bc = m.data; }; } catch (e) { window.__e.bc = 'errore ' + e.name; }
</script></body>`;
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', A, 'A'), pagina('p2', B, 'B')));
    await chiedi(page, 'due pagine');
    await expect.poll(() => vive(app), { timeout: 15000 }).toHaveLength(2);
    await new Promise((r) => setTimeout(r, 2500));
    const [a, b] = await vive(app);
    console.log('[esplora] A', JSON.stringify(await nella(app, a, 'window.__e')), 'B', JSON.stringify(await nella(app, b, 'window.__e')));
  } finally {
    await ripristina(app);
  }
});

test('aspetto chiaro e scuro', async ({ app }) => {
  const CELLA = '<!doctype html><body style="font:15px system-ui;margin:12px"><svg width="300" height="120"><circle cx="60" cy="60" r="40" fill="#e9b872"/></svg><p>Clicca un organo.</p></body>';
  const page = await home(app);
  try {
    for (const tema of ['light', 'dark']) {
      await app.evaluate((_e, t) => globalThis.SN_STORAGE.updateSettings({ theme: t }), tema);
      await modelloFinto(app, giri(pagina(`p-${tema}`, CELLA, 'Cella')));
      await chiedi(page, `una pagina ${tema}`);
      await expect.poll(async () => (await vive(app)).length, { timeout: 15000 }).toBeGreaterThan(0);
      await new Promise((r) => setTimeout(r, 2000));
      await foto(app, `verifica-2385-${tema}.png`);
      await page.screenshot({ path: join(SHOTS, `verifica-2385-${tema}-solo-home.png`) });
    }
  } finally {
    await ripristina(app);
  }
});

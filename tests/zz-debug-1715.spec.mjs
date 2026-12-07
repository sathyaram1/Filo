import { test, expect } from './fixtures/electron.mjs';
import { menuAperto } from './helpers/menuContestuale.mjs';

const PULSANTE = `<button id="fs" style="font-size:20px">schermo intero</button>
<script>document.getElementById('fs').addEventListener('click', function () { try { document.documentElement.requestFullscreen(); } catch (_) {} });</script>`;

for (const riscritta of [false, true]) {
  test(`debug riscritta=${riscritta}`, async ({ app, openTab, testServer }) => {
    const dentro = testServer.html('<!doctype html><body style="margin:0;font:16px sans-serif"><p id="r" style="margin:30px">parola dentro il riquadro</p></body>', { pubblico: true });
    const corpo = `<!doctype html><html><body style="margin:0;height:1200px"><p id="t">parola dentro una frase</p>${PULSANTE}<iframe id="f" src="${dentro}" style="display:block;width:600px;height:260px;border:0"></iframe></body></html>`;
    const html = riscritta ? `<!doctype html><html><body><p>prima</p><script>setTimeout(function () { document.open(); document.write(${JSON.stringify(corpo).replace(/<\//g, '<\\/')}); document.close(); }, 300);</script></body></html>` : corpo;
    const page = await testServer.openReady(openTab, html);
    await expect(page.locator('#t')).toHaveText('parola dentro una frase', { timeout: 8000 });
    await expect.poll(() => page.frames().length, { timeout: 8000 }).toBeGreaterThan(1);
    await new Promise((r) => setTimeout(r, 800));
    await page.locator('#fs').click();
    await new Promise((r) => setTimeout(r, 1500));
    const riquadro = page.frames().find((f) => f !== page.mainFrame());
    await riquadro.locator('#r').click({ button: 'right' });
    await expect.poll(() => menuAperto(riquadro), { timeout: 8000 }).toBe(true);
    await page.evaluate(() => document.getElementById('fs').focus());
    await app.evaluate(({ BrowserWindow }) => {
      const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      globalThis.__log = [];
      const vero = t.setContentFullscreen.bind(t);
      t.setContentFullscreen = (on) => { globalThis.__log.push('set ' + on + ' ' + new Error().stack.split('\n').slice(2, 6).join(' | ')); return vero(on); };
      const ve = t.escConsumato.bind(t);
      t.escConsumato = (id) => { globalThis.__log.push('consumato ' + id + ' timer=' + !!t._escUscitaTimer); return ve(id); };
      const vh = t.handleFullscreenEscape.bind(t);
      t.handleFullscreenEscape = (id) => { const r = vh(id); globalThis.__log.push('handle ' + id + ' -> ' + r + ' pageFs=' + t.pageFullscreen + ' owner=' + t.pageFullscreenTabId); return r; };
      const wc = t.tabs.find((x) => x.id === t.activeId).view.webContents;
      for (const [nome, o] of [['strato', t.strato], ['barra', t.barra], ['proposta', t.propostaEmail], ['riquadri', t.riquadri]]) {
        const v = o.tasto.bind(o);
        o.tasto = (...a) => { const r = v(...a); globalThis.__log.push(nome + ' ' + a.map((x) => x && x.type).join(',') + ' -> ' + r); return r; };
      }
      const vt = t.tastoDelBrowser.bind(t);
      t.tastoDelBrowser = (...a) => { const r = vt(...a); globalThis.__log.push('browser -> ' + r); return r; };
      wc.on('before-input-event', (e, input) => { globalThis.__log.push('bie ' + input.type + ' ' + input.key + ' prevented=' + e.defaultPrevented); });
      globalThis.__log.push('stato cf=' + t.contentFullscreen + ' pageFs=' + t.pageFullscreen + ' focus=' + (wc.focusedFrame === wc.mainFrame) + ' attivo=' + (wc._filoActiveFrame && wc._filoActiveFrame.url));
      wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
      wc.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
    });
    await new Promise((r) => setTimeout(r, 1500));
    const log = await app.evaluate(() => globalThis.__log);
    console.log(`RISCRITTA=${riscritta}`, JSON.stringify(log, null, 1), 'menu', await menuAperto(riquadro));
  });
}

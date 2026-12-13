// Esplorazione temporanea: tempo della ricerca dei campi con e senza il debugger della guardia agganciato.
import { test, expect } from '../../fixtures/electron.mjs';

const misura = (app, p, stacca) => app.evaluate(async ({ webContents }, [p, stacca]) => {
  const rq = process.mainModule.require;
  const M = rq(rq('node:path').join(process.cwd(), 'src/main/services/campiNeiRiquadri.js'));
  const wc = webContents.getAllWebContents().find((w) => w.getURL().includes(p));
  if (stacca && wc.debugger.isAttached()) wc.debugger.detach();
  const out = [];
  for (let i = 0; i < 3; i++) { const t = Date.now(); await M.campiSegretiFuoriPagina(wc); out.push(Date.now() - t); }
  return out;
}, [p, stacca]);

test('tempi', async ({ app, openTab, testServer }) => {
  test.setTimeout(240_000);
  const riquadri = Array.from({ length: 20 }, (_, i) => testServer.html(`<!doctype html><html><body>
    ${'<div><span>x</span><a href="#">y</a></div>'.repeat(2000)}<p>r${i}</p></body></html>`, { pubblico: true }));
  const html = `<!doctype html><html><head><title>Lunga</title></head><body>
    <form><input name="q" value="scarpe da corsa"> <textarea>una nota</textarea></form>
    <script>document.write('<div><p>testo <b>uno</b> <i>due</i></p><ul><li>a</li><li>b</li></ul></div>'.repeat(13000));</script>
    ${riquadri.map((u) => `<iframe src="${u}" width="200" height="100"></iframe>`).join('')}</body></html>`;
  for (let giro = 0; giro < 2; giro++) {
    for (const stacca of [false, true]) {
      const u = testServer.html(html);
      const page = await openTab(u);
      await expect.poll(() => page.frames().length, { timeout: 30_000 }).toBeGreaterThan(15);
      const out = await misura(app, new URL(u).pathname, stacca);
      console.log(`[tempi] giro ${giro} ${stacca ? 'staccato' : 'agganciato'}: ${out.join('/')} ms`);
    }
  }
});

// Esplorazione temporanea: tempo della ricerca dei campi con e senza il debugger della guardia agganciato.
import { test } from '../../fixtures/electron.mjs';

const CASELLE = `<table>${'<tr><td><input type="checkbox"></td><td>ordine</td></tr>'.repeat(3000)}</table>`;

const misura = (app, p, stacca) => app.evaluate(async ({ webContents }, [p, stacca]) => {
  const rq = process.mainModule.require;
  const M = rq(rq('node:path').join(process.cwd(), 'src/main/services/campiNeiRiquadri.js'));
  const wc = webContents.getAllWebContents().find((w) => w.getURL().includes(p));
  if (stacca && wc.debugger.isAttached()) wc.debugger.detach();
  const out = [];
  for (let i = 0; i < 3; i++) { const t = Date.now(); await M.campiSegretiFuoriPagina(wc); out.push(Date.now() - t); }
  return { out, agganciato: wc.debugger.isAttached() };
}, [p, stacca]);

test('tempi', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  for (let giro = 0; giro < 3; giro++) {
    const a = testServer.html(`<title>A</title>${CASELLE}`);
    await openTab(a);
    const con = await misura(app, new URL(a).pathname, false);
    const b = testServer.html(`<title>B</title>${CASELLE}`);
    await openTab(b);
    const senza = await misura(app, new URL(b).pathname, true);
    console.log(`[tempi] giro ${giro}: agganciato ${con.out.join('/')} ms; staccato ${senza.out.join('/')} ms (dopo: ${senza.agganciato})`);
  }
});

// #3063 giro 5, r1: se mentre parte la raccolta la scheda passa a un'altra pagina dello stesso sito, i commenti di quella
// finiscono fra quelli della pagina chiesta.
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

const doc = (corpo) => `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Prova</title></head><body>${corpo}</body></html>`;
const pagina = (n, testo) => doc(`<a id="v" href="/secondo">Un altro articolo</a>${'<p>testo dell\'articolo lungo.</p>'.repeat(30)}<section id="comments"><h2>${n} commenti</h2><ol class="comment-list">${Array.from({ length: n }, (_, i) => `<li class="comment"><p>${testo} ${i + 1}.</p></li>`).join('')}</ol></section>`);

test('r1 la scheda sta andando su un altro articolo dello stesso sito: i suoi commenti non si mescolano', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const srv = createServer((req, res) => {
    const secondo = req.url.startsWith('/secondo');
    setTimeout(() => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(secondo ? pagina(3, 'parere sul secondo articolo') : pagina(5, 'parere sul primo articolo'));
    }, secondo ? 1500 : 0);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const url = `http://127.0.0.1:${srv.address().port}/primo`;
    const page = await openTab(url);
    await page.locator('#v').click({ noWaitAfter: true });
    const r = await app.evaluate(async (_e, u) => {
      globalThis.SN_LETTURA_PAGINE._dip.pubblico = async () => {};
      const { output: o } = await globalThis.SN_EXECUTE_FILO_ACTION({ type: 'LEGGI_PAGINA', url: u, commenti: true });
      return { ok: o.ok, testo: String(o.testo || ''), nota: o.commenti && o.commenti.nota, raccolti: o.commenti && o.commenti.raccolti };
    }, url);
    expect(r.ok).toBe(true);
    expect(r.testo).toContain('parere sul primo articolo 5.');
    expect(r.testo, r.nota).not.toContain('secondo articolo');
    expect(r.raccolti).toBe(5);
  } finally { srv.closeAllConnections?.(); await new Promise((r) => srv.close(r)); }
});

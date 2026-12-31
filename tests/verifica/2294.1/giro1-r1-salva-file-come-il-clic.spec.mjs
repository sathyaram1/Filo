// Verifica #2294.1, giro 1, rilievo 1: «Salva file» dal tasto destro dà lo stesso risultato del clic sul collegamento.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const PDF = Buffer.from('%PDF-1.4\n% finto pdf di prova\n' + 'x'.repeat(4096));
const elenco = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];

async function sito({ protetto = false } = {}) {
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/p') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><meta charset=utf-8><body style="padding:40px"><a id="l" download="fattura marzo.pdf" href="/get?id=5">fattura</a>');
      return;
    }
    if (u.pathname !== '/get') { res.writeHead(404); res.end(); return; }
    if (protetto && !String(req.headers.referer || '').endsWith('/p')) { res.writeHead(403, { 'Content-Type': 'text/plain' }); res.end('no'); return; }
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': PDF.length });
    res.end(PDF);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { base: `http://127.0.0.1:${srv.address().port}`, close: async () => { srv.closeAllConnections?.(); await new Promise((r) => srv.close(r)); } };
}

async function finito(shell) {
  let v = null;
  await expect.poll(async () => { v = (await elenco(shell)).find((x) => x.url.includes('/get?id=5')); return !!v && v.state !== 'progressing'; }, { timeout: 25000 }).toBe(true);
  return v;
}

for (const via of ['clic', 'Salva file']) {
  test(`r1 ${via}: il file prende il nome che gli dà la pagina`, async ({ shell, openTab }) => {
    const s = await sito();
    try {
      const page = await openTab(`${s.base}/p`);
      await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
      if (via === 'clic') await page.locator('#l').click();
      else { await page.locator('#l').click({ button: 'right' }); await menuDi(page).voce('Salva file').click(); }
      const v = await finito(shell);
      expect([v.filename, v.state]).toEqual(['fattura marzo.pdf', 'completed']);
    } finally { await s.close(); }
  });

  test(`r1 ${via}: un file dato solo a chi arriva dalla sua pagina arriva`, async ({ shell, openTab }) => {
    const s = await sito({ protetto: true });
    try {
      const page = await openTab(`${s.base}/p`);
      await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
      if (via === 'clic') await page.locator('#l').click();
      else { await page.locator('#l').click({ button: 'right' }); await menuDi(page).voce('Salva file').click(); }
      const v = await finito(shell);
      expect(v.state, v.nota || '').toBe('completed');
    } finally { await s.close(); }
  });
}

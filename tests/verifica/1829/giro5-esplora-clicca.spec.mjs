import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const CREA = `const crea = (nome) => { const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['1 Sol Ring'], { type: 'text/csv' })); a.download = nome;
  document.body.appendChild(a); a.click(); a.remove(); };`;
const PAGINE = {
  '/pressione': `<button id="apri">Esporta</button><div id="menu" role="menu" hidden><div role="menuitem" id="voce">Scarica CSV</div></div>
    <script>${CREA} document.getElementById('apri').addEventListener('pointerdown', () => { document.getElementById('menu').hidden = false; });
    document.getElementById('voce').onclick = () => crea('pressione.csv');</script>`,
  '/voci': `<button id="apri">Esporta</button><ul id="menu" style="cursor:pointer" hidden><li id="voce">Scarica CSV</li></ul>
    <script>${CREA} document.getElementById('apri').onclick = () => { document.getElementById('menu').hidden = false; };
    document.getElementById('voce').onclick = () => crea('voci.csv');</script>`,
};
for (const p of Object.keys(PAGINE)) {
  test(`clicca ${p}`, async ({ app, shell, openTab }) => {
    test.setTimeout(120_000);
    const srv = createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(`<!doctype html><title>Mazzo</title><h1>Mazzo</h1>${PAGINE[new URL(req.url, 'http://x').pathname] || ''}`); });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const url = `http://sito-pubblico.test:${srv.address().port}${p}`;
    try {
      await openTab(url);
      const c = (id, name, a) => ({ toolCalls: [{ id, name, arguments: JSON.stringify(a) }] });
      await modelloFinto(app, [c('g', 'ELEMENTI_PAGINA', { url }), c('c1', 'CLICCA', { url, elemento: 1 }), c('g2', 'ELEMENTI_PAGINA', { url }), c('c2', 'CLICCA', { url, elemento: 2 }), { text: 'Fine giro.' }]);
      const page = await home(app);
      await chiedi(page, 'scaricami l\'export csv del mazzo che ho aperto');
      await expect(page.locator('.dash-bubble', { hasText: 'Fine giro.' })).toBeVisible({ timeout: 60000 }).catch(() => {});
      console.log(p, (await app.evaluate(() => globalThis.__chatFinta_calls.at(-1))).filter((m) => m.role === 'tool').map((m) => JSON.stringify(m.content)).join('\n'));
      console.log(p, JSON.stringify(((await shell.evaluate(() => window.filoShell.downloads.list())).items || []).map((v) => [v.filename, v.state])));
    } finally { await ripristina(app); srv.closeAllConnections?.(); srv.close(); }
  });
}

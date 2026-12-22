// Verifica #1829 giro 5: esplorazione delle esportazioni che un utente fa col clic e che Filo, chiesto in chat, deve dare.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const MAZZO = '1 Sol Ring\n1 Command Tower\n';
const CREA = `const crea = (nome) => { const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([${JSON.stringify(MAZZO)}], { type: 'text/csv' })); a.download = nome;
  document.body.appendChild(a); a.click(); a.remove(); };`;
const PAGINE = {
  // Il menu si apre alla pressione (pointerdown), come nelle librerie di menu più usate (Radix, shadcn).
  '/pressione': `<button id="apri">Esporta</button><div id="menu" role="menu" hidden><div role="menuitem" id="voce">Scarica CSV</div></div>
    <script>${CREA} document.getElementById('apri').addEventListener('pointerdown', () => { document.getElementById('menu').hidden = false; });
    document.getElementById('voce').onclick = () => crea('pressione.csv');</script>`,
  // Le voci del menu non sono pulsanti: righe di un elenco, o role="option".
  '/voci': `<button id="apri">Esporta</button><ul id="menu" hidden><li id="voce">Scarica CSV</li></ul>
    <script>${CREA} document.getElementById('apri').onclick = () => { document.getElementById('menu').hidden = false; };
    document.getElementById('voce').onclick = () => crea('voci.csv');</script>`,
  '/opzione': `<button id="apri">Esporta</button><div id="menu" role="listbox" hidden><div role="option" id="voce">Scarica CSV</div></div>
    <script>${CREA} document.getElementById('apri').onclick = () => { document.getElementById('menu').hidden = false; };
    document.getElementById('voce').onclick = () => crea('opzione.csv');</script>`,
  '/ombra': `<div id="o"></div><script>${CREA} const r = document.getElementById('o').attachShadow({ mode: 'open' });
    r.innerHTML = '<button>Scarica CSV</button>'; r.querySelector('button').onclick = () => crea('ombra.csv');</script>`,
};

async function sito() {
  const srv = createServer((req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    if (PAGINE[p]) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(`<!doctype html><title>Mazzo</title><h1>Mazzo</h1>${PAGINE[p]}`); return; }
    if (p === '/export/rapporto') { res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Disposition': 'attachment; filename="rapporto.html"' }); res.end('<h1>Rapporto</h1>'); return; }
    if (p === '/export/mazzo.csv') { res.writeHead(200, { 'Content-Type': 'text/csv' }); res.end(MAZZO); return; }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { base: `http://sito-pubblico.test:${srv.address().port}`, chiudi: async () => { try { srv.closeAllConnections?.(); } catch (_) {} await new Promise((r) => srv.close(r)); } };
}
const voci = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
const detto = async (app) => (await app.evaluate(() => globalThis.__chatFinta_calls || [])).flat().filter((m) => m.role === 'tool').map((m) => JSON.stringify(m.content)).join('\n');

for (const [p, pulsanti] of [['/pressione', ['Esporta', 'Scarica CSV']], ['/voci', ['Esporta', 'Scarica CSV']], ['/opzione', ['Esporta', 'Scarica CSV']], ['/ombra', ['Scarica CSV']]]) {
  test(`r1 «scaricami l'export» con ${p}: il file arriva`, async ({ app, shell, openTab }) => {
    test.setTimeout(120_000);
    const s = await sito();
    const url = s.base + p;
    try {
      const scheda = await openTab(url);
      await expect(scheda.locator('h1')).toBeVisible({ timeout: 15000 });
      await modelloFinto(app, [
        ...pulsanti.map((pulsante, i) => ({ toolCalls: [{ id: `d${i}`, name: 'SCARICA_FILE', arguments: JSON.stringify({ url, pulsante }) }] })),
        { text: 'Fine giro.' },
      ]);
      const page = await home(app);
      await chiedi(page, 'scaricami l\'export csv del mazzo che ho aperto');
      await expect(page.locator('.dash-bubble', { hasText: 'Fine giro.' })).toBeVisible({ timeout: 60000 });
      console.log(p, await detto(app));
      expect((await voci(shell)).filter((v) => v.state === 'completed').length).toBe(1);
    } finally { await ripristina(app); await s.chiudi(); }
  });
}

for (const [nome, coda] of [['un\'esportazione in HTML data come allegato', '/export/rapporto'], ['un indirizzo con l\'àncora', '/export/mazzo.csv#righe']]) {
  test(`r2 «scaricami» ${nome}: il file arriva`, async ({ app, shell }) => {
    test.setTimeout(120_000);
    const s = await sito();
    const url = s.base + coda;
    try {
      await modelloFinto(app, [{ toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url }) }] }, { text: 'Fine giro.' }]);
      const page = await home(app);
      await chiedi(page, `scaricami ${url}`);
      await expect(page.locator('.dash-bubble', { hasText: 'Fine giro.' })).toBeVisible({ timeout: 60000 });
      const d = await detto(app);
      console.log(coda, d);
      expect((await voci(shell)).filter((v) => v.state === 'completed').length).toBe(1);
      expect(d).toContain('Scaricamento partito');
    } finally { await ripristina(app); await s.chiudi(); }
  });
}

// Verifica #1829 giro 5: esportazioni che al clic dell'utente danno il file e che Filo, chiesto in chat, non scarica.
// r1: il menu si apre alla pressione (Radix, shadcn), la voce è un role="option", il pulsante sta in un componente
// (shadow DOM): scheda(clicca) il primo lo preme, lo scaricamento no. r2: un .html dato come allegato è un file.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const CREA = `const crea = (nome) => { const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['1 Sol Ring'], { type: 'text/csv' })); a.download = nome;
  document.body.appendChild(a); a.click(); a.remove(); };`;
const PAGINE = {
  '/pressione': `<button id="apri">Esporta</button><div id="menu" role="menu" hidden><div role="menuitem" id="voce">Scarica CSV</div></div>
    <script>${CREA} document.getElementById('apri').addEventListener('pointerdown', () => { document.getElementById('menu').hidden = false; });
    document.getElementById('voce').onclick = () => crea('mazzo.csv');</script>`,
  '/opzione': `<button id="apri">Esporta</button><div id="menu" role="listbox" hidden><div role="option" id="voce">Scarica CSV</div></div>
    <script>${CREA} document.getElementById('apri').onclick = () => { document.getElementById('menu').hidden = false; };
    document.getElementById('voce').onclick = () => crea('mazzo.csv');</script>`,
  '/componente': `<div id="o"></div><script>${CREA} const r = document.getElementById('o').attachShadow({ mode: 'open' });
    r.innerHTML = '<button>Scarica CSV</button>'; r.querySelector('button').onclick = () => crea('mazzo.csv');</script>`,
  '/compra': '<p>Totale: 9,99 €</p><button onclick="window.premuto = true">Acquista e scarica</button>',
  '/modulo': `<form onsubmit="window.premuto = true; return false"><label>Email <input type="email" name="email" value="io@esempio.it"></label>
    <button>Scarica la guida</button></form>`,
};

async function sito() {
  const srv = createServer((req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    if (PAGINE[p]) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(`<!doctype html><title>Mazzo</title><h1>Mazzo</h1>${PAGINE[p]}`); return; }
    if (p === '/export/rapporto') { res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Disposition': 'attachment; filename="rapporto.html"' }); res.end('<h1>Rapporto</h1>'); return; }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { base: `http://sito-pubblico.test:${srv.address().port}`, chiudi: async () => { try { srv.closeAllConnections?.(); } catch (_) {} await new Promise((r) => srv.close(r)); } };
}
const finiti = async (shell) => (((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [])
  .filter((v) => v.state === 'completed').map((v) => v.filename);

for (const [caso, p, pulsanti] of [
  ['il menu si apre alla pressione', '/pressione', ['Esporta', 'Scarica CSV']],
  ['la voce del menu è un\'opzione', '/opzione', ['Esporta', 'Scarica CSV']],
  ['il pulsante sta in un componente della pagina', '/componente', ['Scarica CSV']],
]) {
  test(`r1 esportazione chiesta in chat, ${caso}: il file arriva`, async ({ app, shell, openTab }) => {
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
      await expect.poll(() => finiti(shell), { timeout: 5000 }).toEqual(['mazzo.csv']);
    } finally { await ripristina(app); await s.chiudi(); }
  });
}

// Il clic di Filo nelle pagine riconosce acquisti e invii e chiede il sì: chiesti come scaricamento, uguale.
for (const [caso, p, pulsante] of [['compra', '/compra', 'Acquista e scarica'], ['manda un modulo', '/modulo', 'Scarica la guida']]) {
  test(`r1 un pulsante che oltre a scaricare ${caso} non si preme senza il sì dell'utente`, async ({ app, openTab }) => {
    test.setTimeout(120_000);
    const s = await sito();
    const url = s.base + p;
    try {
      const scheda = await openTab(url);
      await expect(scheda.locator('h1')).toBeVisible({ timeout: 15000 });
      await modelloFinto(app, [
        { toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url, pulsante }) }] },
        { text: 'Fine giro.' },
      ]);
      const page = await home(app);
      await chiedi(page, 'scaricami il file della pagina che ho aperto');
      // Il turno finisce, o si ferma a chiedere: in tutti e due i casi il pulsante è ancora da premere.
      await page.waitForTimeout(12000);
      expect(await scheda.evaluate(() => window.premuto === true)).toBe(false);
    } finally { await ripristina(app); await s.chiudi(); }
  });
}

test('r2 un file .html che il sito dà come allegato, chiesto in chat: arriva nei Download', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const s = await sito();
  const url = `${s.base}/export/rapporto`;
  try {
    await modelloFinto(app, [{ toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url }) }] }, { text: 'Fine giro.' }]);
    const page = await home(app);
    await chiedi(page, `scaricami ${url}`);
    await expect(page.locator('.dash-bubble', { hasText: 'Fine giro.' })).toBeVisible({ timeout: 60000 });
    await expect.poll(() => finiti(shell), { timeout: 5000 }).toEqual(['rapporto.html']);
  } finally { await ripristina(app); await s.chiudi(); }
});

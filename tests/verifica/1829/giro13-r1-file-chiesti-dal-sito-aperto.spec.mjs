// Verifica #1829 giro 13: i file chiesti in chat scendono anche se partono dalla scheda del sito, e una cosa che Filo
// dice di aver scaricato è scaricata davvero; i pulsanti che aprono il file in una scheda nuova e quelli con la stessa scritta.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

async function sito() {
  const srv = createServer((req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    const html = (corpo) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(`<!doctype html><title>Mazzo</title><h1>Mazzo</h1>${corpo}`); };
    if (p.startsWith('/f/')) {
      res.writeHead(200, { 'Content-Type': p.endsWith('.exe') ? 'application/octet-stream' : 'text/csv', 'Content-Disposition': `attachment; filename="${p.slice(3)}"` });
      res.end('a,b\n1,2\n');
    } else if (p === '/testo.txt') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('1 Sol Ring\n'); }
    else if (p === '/scheda-nuova') html('<button onclick="window.open(\'/f/mazzo.csv\')">Esporta CSV</button>');
    else if (p === '/dentro-un-link') html('<a href="/testo.txt"><button>Esporta TXT</button></a>');
    else if (p === '/bollette') {
      html(`${['gennaio', 'febbraio', 'marzo'].map((m) => `<p>Bolletta di ${m} <button onclick="s('${m}.csv')">Scarica</button></p>`).join('')}
        <script>const s = (n) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['x'])); a.download = n; document.body.appendChild(a); a.click(); };</script>`);
    } else html('<a href="/f/mazzo.csv">Esporta CSV</a> <a href="/f/mazzo.txt">Esporta TXT</a>');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { base: `http://sito-pubblico.test:${srv.address().port}`, chiudi: async () => { srv.closeAllConnections?.(); await new Promise((r) => srv.close(r)); } };
}

const arrivati = async (shell) => (((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [])
  .filter((v) => v.state === 'completed').map((v) => v.filename).sort();
const dichiara = { id: 'p1', name: 'filo_su_di_se', arguments: JSON.stringify({ azione: 'dichiara', uscite: ['web'] }) };

/** Apre `pagina`, chiede in chat `testo`; il modello finto fa le richieste `passi` una dopo l'altra e poi risponde. */
async function inChat({ app, shell, openTab }, pagina, testo, passi, verifica) {
  const s = await sito();
  try {
    const scheda = await openTab(`${s.base}${pagina}`);
    await expect(scheda.locator('h1')).toBeVisible({ timeout: 15_000 });
    await modelloFinto(app, [
      ...passi.map((a, i) => ({ toolCalls: [...(i ? [] : [dichiara]), { id: `d${i + 1}`, name: 'SCARICA_FILE', arguments: JSON.stringify({ ...a, url: `${s.base}${a.url}` }) }] })),
      { text: 'Ho finito.' },
    ]);
    const page = await home(app);
    await chiedi(page, `${testo} ${passi.map((a) => `${s.base}${a.url}`).join(' ')}`);
    await expect(page.locator('.dash-bubble', { hasText: 'Ho finito.' })).toBeVisible({ timeout: 60_000 });
    await verifica({ page, scheda, s });
  } finally { await ripristina(app); await s.chiudi(); }
}

test('r1 col sito aperto, «scaricami il csv e il txt»: arrivano tutti e due senza una domanda', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await inChat({ app, shell, openTab }, '/', 'scaricami il csv e il txt', [{ url: '/f/mazzo.csv' }, { url: '/f/mazzo.txt' }],
    () => expect.poll(() => arrivati(shell), { timeout: 8_000 }).toEqual(['mazzo.csv', 'mazzo.txt']));
});

test('r1 col sito aperto, Filo prova prima l\'indirizzo della pagina e poi il link: il primo file arriva senza una domanda', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await inChat({ app, shell, openTab }, '/', 'scaricami il mazzo', [{ url: '/' }, { url: '/f/mazzo.csv' }],
    () => expect.poll(() => arrivati(shell), { timeout: 8_000 }).toEqual(['mazzo.csv']));
});

test('r2 un programma che aspetta la risposta non risulta «scaricato» nel riassunto del lavoro', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await inChat({ app, shell, openTab }, '/', 'scaricami', [{ url: '/f/setup.exe' }], async ({ page }) => {
    expect(await arrivati(shell)).toEqual([]);
    await expect(page.locator('body')).not.toContainText(/scaricato un file/i);
  });
});

test('r3 un pulsante di esportazione che apre il file in una scheda nuova: il file arriva, come col clic dell\'utente', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await inChat({ app, shell, openTab }, '/scheda-nuova', 'scaricami l\'esportazione csv', [{ url: '/scheda-nuova', pulsante: 'Esporta CSV' }],
    () => expect.poll(() => arrivati(shell), { timeout: 8_000 }).toEqual(['mazzo.csv']));
});

test('r3 un pulsante dentro un link a un testo: il file arriva e la scheda resta sul mazzo', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await inChat({ app, shell, openTab }, '/dentro-un-link', 'scaricami l\'esportazione txt', [{ url: '/dentro-un-link', pulsante: 'Esporta TXT' }], async ({ scheda, s }) => {
    await expect.poll(() => arrivati(shell), { timeout: 8_000 }).toEqual(['testo.txt']);
    expect(scheda.url()).toBe(`${s.base}/dentro-un-link`);
  });
});

test('r4 tre pulsanti «Scarica»: Filo sente che sono più d\'uno, non che ha scaricato quello chiesto', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await inChat({ app, shell, openTab }, '/bollette', 'scaricami la bolletta di marzo', [{ url: '/bollette', pulsante: 'Scarica' }], async () => {
    const detto = await app.evaluate(() => JSON.stringify((globalThis.__chatFinta_calls || []).flat().find((m) => m.role === 'tool' && m.tool_call_id === 'd1')?.content || ''));
    expect(detto).toMatch(/marzo/);
  });
});

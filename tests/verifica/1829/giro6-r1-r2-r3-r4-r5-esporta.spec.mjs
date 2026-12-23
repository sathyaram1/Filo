// Verifica #1829 giro 6: esportazioni che l'utente fa con un clic, chieste a Filo in chat. In fondo a ogni strada c'è il
// file nei Download, o il modello che sa cosa è successo. Il clic vero dell'utente fa da controprova dove serve.
import { test, expect } from '../../fixtures/electron.mjs';
import http from 'node:http';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { home, modelloFinto, chiedi, ripristina, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { confirmState, clickConfirm } from '../../helpers/confirm.mjs';

const FILE = `<script>const file = (nome) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['1 Sol Ring'], { type: 'text/csv' }));
  a.download = nome; document.body.appendChild(a); a.click(); a.remove(); };</script>`;
const PAGINE = {
  '/finestra': `<button onclick="window.open('/f/finestra.csv')">Esporta CSV</button>`,
  '/modulo-finestra': `<form action="/f/modulofinestra.csv" method="post" target="_blank"><input type="hidden" name="id" value="3"><button>Esporta CSV</button></form>`,
  '/riga': `<div id="d" style="cursor:pointer">Esporta CSV</div><script>document.getElementById('d').addEventListener('click', () => file('riga.csv'))</script>`,
  '/voce': `<ul class="menu"><li id="d" style="cursor:pointer">Esporta CSV</li></ul><script>document.getElementById('d').addEventListener('click', () => file('voce.csv'))</script>`,
  '/nel-link': `<a href="/t/nellink.txt"><button>Esporta TXT</button></a>`,
  '/bollette': ['gennaio', 'febbraio', 'marzo'].map((m) => `<p>Bolletta di ${m} <button onclick="file('${m}.csv')">Scarica</button></p>`).join(''),
  '/modulo': '<form action="/f/modulo.csv" method="get"><input type="hidden" name="id" value="3"><button>Esporta CSV</button></form>',
  '/riquadro': `<button id="e">Export</button><dialog id="m"><button type="button" onclick="file('riquadro.csv')">Download CSV</button></dialog>
    <script>document.getElementById('e').onclick = () => document.getElementById('m').showModal()</script>`,
};

async function server() {
  const srv = http.createServer((req, res) => {
    const p = req.url.split('?')[0];
    if (p.startsWith('/f/')) { res.setHeader('content-type', 'text/csv'); res.setHeader('content-disposition', `attachment; filename="${p.slice(3)}"`); res.end('1 Sol Ring'); return; }
    if (p.startsWith('/t/')) { res.setHeader('content-type', 'text/plain'); res.end('1 Sol Ring'); return; }
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(`<!doctype html><meta charset="utf-8"><title>Mazzo</title><h1>Mazzo</h1>${FILE}${PAGINE[p] || ''}`);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { base: `http://sito-pubblico.test:${srv.address().port}`, chiudi: async () => { srv.closeAllConnections?.(); await new Promise((r) => srv.close(r)); } };
}
const esegui = (app, a, ctx = {}) => app.evaluate((_e, [x, c]) => globalThis.SN_EXECUTE_FILO_ACTION(x, c), [a, ctx]);
const scaricati = async (shell) => (((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [])
  .filter((v) => v.state === 'completed').map((v) => v.filename);
async function apri(app, openTab, url) {
  await home(app);
  await livelloAutonomia(app, 'automatico');
  const scheda = await openTab(url);
  await expect(scheda.locator('h1')).toBeVisible({ timeout: 15_000 });
  return scheda;
}
// Lo scaricamento chiesto in chat e, se il pulsante chiede il sì, il clic normale col sì dell'utente.
async function esporta(app, url, pulsante) {
  const r = await esegui(app, { type: 'SCARICA_FILE', url, pulsante });
  const conSi = r.output && r.output.colSi && r.output.colSi[0];
  if (!conSi) return r;
  return esegui(app, { type: 'CLICCA', url, elemento: conSi.rif }, { confirmed: true });
}

for (const [p, scritta, nome] of [['/finestra', 'Esporta CSV', 'finestra.csv'], ['/modulo-finestra', 'Esporta CSV', 'modulofinestra.csv']]) {
  test(`r1 un'esportazione che apre il file in una scheda nuova (${p}): col clic dell'utente arriva, chiesta a Filo pure`, async ({ app, shell, openTab }) => {
    test.setTimeout(120_000);
    const s = await server();
    try {
      const scheda = await apri(app, openTab, s.base + p);
      await esporta(app, s.base + p, scritta);
      await expect.poll(() => scaricati(shell), { timeout: 10_000, message: 'chiesta a Filo' }).toContain(nome);
      await scheda.getByText(scritta).click();
      await expect.poll(async () => (await scaricati(shell)).length, { timeout: 10_000, message: 'col clic dell\'utente' }).toBe(2);
    } finally { await s.chiudi(); }
  });
}

test('r1 controprova: col clic dell\'utente il file in una scheda nuova arriva', async ({ app, shell, openTab }) => {
  const s = await server();
  try {
    for (const [p, nome] of [['/finestra', 'finestra.csv'], ['/modulo-finestra', 'modulofinestra.csv'], ['/riga', 'riga.csv']]) {
      const scheda = await apri(app, openTab, s.base + p);
      await scheda.getByText('Esporta CSV').click();
      await expect.poll(() => scaricati(shell), { timeout: 10_000 }).toContain(nome);
    }
  } finally { await s.chiudi(); }
});

for (const [p, scritta, nome] of [['/riga', 'Esporta CSV', 'riga.csv'], ['/voce', 'Esporta CSV', 'voce.csv'], ['/nel-link', 'Esporta TXT', 'nellink.txt']]) {
  test(`r2 un'esportazione che non è un pulsante dichiarato (${p}): il file arriva e la scheda resta sul mazzo`, async ({ app, shell, openTab }) => {
    test.setTimeout(120_000);
    const s = await server();
    try {
      const scheda = await apri(app, openTab, s.base + p);
      await esporta(app, s.base + p, scritta);
      await expect.poll(() => scaricati(shell), { timeout: 10_000 }).toContain(nome);
      expect(scheda.url()).toBe(s.base + p);
    } finally { await s.chiudi(); }
  });
}

test('r3 tre bollette, ognuna col suo «Scarica»: Filo non prende la prima facendola passare per quella chiesta', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const s = await server();
  try {
    await apri(app, openTab, `${s.base}/bollette`);
    const r = await esegui(app, { type: 'SCARICA_FILE', url: `${s.base}/bollette`, pulsante: 'Scarica' });
    await new Promise((ok) => setTimeout(ok, 1500));
    expect(await scaricati(shell)).not.toContain('gennaio.csv');
    expect(JSON.stringify(r.output), 'il modello sa che ce n\'è più d\'uno').toMatch(/marzo|"rif"/);
  } finally { await s.chiudi(); }
});

test('r4 esportazione in un modulo: dopo il sì Filo sa presto che il file è arrivato', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const s = await server();
  const url = `${s.base}/modulo`;
  try {
    const scheda = await openTab(url);
    await expect(scheda.locator('h1')).toBeVisible({ timeout: 15_000 });
    await modelloFinto(app, [
      { toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url, pulsante: 'Esporta CSV' }) }] },
      { toolCalls: [{ id: 'c1', name: 'CLICCA', arguments: JSON.stringify({ url, elemento: 1 }) }] },
      { text: 'Fine del giro.' },
    ]);
    const page = await home(app);
    await chiedi(page, `scaricami l'esportazione csv del mazzo che ho aperto (${url})`);
    await expect.poll(async () => {
      await page.locator('.dash-action-btn-primary').first().click({ timeout: 300 }).catch(() => {});
      if (await confirmState(page).catch(() => null)) await clickConfirm(page, 'ok');
      return scaricati(shell);
    }, { timeout: 30_000 }).toContain('modulo.csv');
    const arrivato = Date.now();
    const prima = (await chiamateAlModello(app)).length;
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 30_000 }).toBeGreaterThan(prima).catch(() => console.log('nessuna ripresa', prima));
    const ms = Date.now() - arrivato;
    const chiamate = await chiamateAlModello(app);
    const ultima = chiamate[chiamate.length - 1].slice(-3).map((m) => JSON.stringify(m)).join('\n');
    console.log('ms dal file alla risposta', ms, '\n', ultima.slice(0, 2500));
    console.log('PAGINA', (await page.locator('body').innerText()).slice(0, 1500));
    expect.soft(ms, 'attesa dopo che il file è già arrivato').toBeLessThan(6000);
    expect(ultima, 'il modello sa del file').toMatch(/scaricat|scaricament|modulo\.csv/i);
  } finally { await ripristina(app); await s.chiudi(); }
});

test('r5 un\'esportazione che apre un riquadro: Filo vede il passo dopo appena compare, non dopo otto secondi', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const s = await server();
  try {
    await apri(app, openTab, `${s.base}/riquadro`);
    const t = Date.now();
    const r = await esegui(app, { type: 'SCARICA_FILE', url: `${s.base}/riquadro`, pulsante: 'Export' });
    expect(r.output.simili).toContain('Download CSV');
    expect(Date.now() - t).toBeLessThan(4000);
  } finally { await s.chiudi(); }
});

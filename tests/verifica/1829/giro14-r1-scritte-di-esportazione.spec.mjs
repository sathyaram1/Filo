// Verifica #1829 giro 14: un pulsante che dice solo di esportare si preme anche con un segno davanti o il formato detto a
// parole; uno che manda il file altrove chiede il sì, in italiano come in inglese.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const SOLO_ESPORTANO = ['⬇ Esporta CSV', 'Esporta…', 'CSV Export', 'Export to Excel'];
const ALTROVE = ['Esporta su Google Drive', 'Esporta via email'];
const PAGINA = `<!doctype html><meta charset="utf-8"><title>Mazzo</title><h1>Mazzo</h1>
${[...SOLO_ESPORTANO, ...ALTROVE].map((s) => `<button>${s}</button>`).join('')}
<script>window.premuti = [];
document.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; window.premuti.push(b.textContent);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['1 Sol Ring'], { type: 'text/csv' }));
  a.download = 'mazzo.csv'; document.body.appendChild(a); a.click(); a.remove(); });</script>`;

async function conPagina(app, openTab, fai) {
  const srv = createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(PAGINA); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://sito-pubblico.test:${srv.address().port}/`;
  try {
    await home(app);
    await livelloAutonomia(app, 'automatico');
    const scheda = await openTab(url);
    await expect(scheda.locator('h1')).toBeVisible({ timeout: 15_000 });
    const scarica = (pulsante) => app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a), { type: 'SCARICA_FILE', url, pulsante });
    await fai({ scarica, premuti: () => scheda.evaluate(() => window.premuti) });
  } finally { srv.closeAllConnections?.(); await new Promise((r) => srv.close(r)); }
}

test('r1 i pulsanti che dicono solo di esportare fanno arrivare il file senza un altro sì', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await conPagina(app, openTab, async ({ scarica }) => {
    for (const s of SOLO_ESPORTANO) expect.soft((await scarica(s)).executed, s).toBe(true);
  });
});

test('r1 un\'esportazione verso un altro servizio non parte senza il sì', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await conPagina(app, openTab, async ({ scarica, premuti }) => {
    for (const s of ALTROVE) expect.soft((await scarica(s)).executed, s).toBe(false);
    expect(await premuti()).toEqual([]);
  });
});

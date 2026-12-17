// Verifica #1829 giro 4: dopo una pagina letta, uno scaricamento che la richiesta non aveva dichiarato chiede il sì
// (perimetro delle uscite, #533). Il riquadro deve dire che si tratta di scaricare un file, e il sì deve farlo arrivare.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST, confirmText, clickConfirm } from '../../helpers/confirm.mjs';

const lista = (shell) => shell.evaluate(() => window.filoShell.downloads.list()).then((r) => (r && r.items) || []);

test('r1 dopo la lettura del mazzo, il riquadro dello scaricamento parla di scaricare un file e il sì lo fa arrivare', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const pagina = `<!doctype html><html><body><h1>Mazzo Atraxa</h1><ul><li>1 Sol Ring</li></ul>
    <button id="esporta">Esporta CSV</button>
    <script>document.getElementById('esporta').onclick = () => { const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['qty,name\\n1,Sol Ring\\n'], { type: 'text/csv' })); a.download = 'Atraxa.csv';
      document.body.appendChild(a); a.click(); a.remove(); };</script>
    </body></html>`;
  const scheda = await testServer.openReady(openTab, pagina, { pubblico: true });
  const url = scheda.url();
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'l1', name: 'LEGGI_PAGINA', arguments: JSON.stringify({ url }) }] },
      { toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url, pulsante: 'Esporta CSV' }) }] },
      { text: 'Fatto.' },
    ]);
    const page = await home(app);
    await chiedi(page, `scaricami l'esportazione csv del mazzo che ho aperto (${url})`);
    await page.locator('.dash-action-btn-primary').first().click({ timeout: 30_000 });
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
    const testo = await confirmText(page);
    expect.soft(testo, 'il perché del riquadro non parla di disegnare immagini').not.toContain('disegnare immagini');
    expect.soft(testo.split('Te lo chiedo perché')[1] || '', 'il perché nomina lo scaricamento').toMatch(/scaric/i);
    await clickConfirm(page, 'ok');
    await expect.poll(async () => (await lista(shell)).filter((r) => /\.csv$/i.test(r.filename) && r.state === 'completed').length,
      { timeout: 30_000 }).toBeGreaterThan(0);
  } finally { await ripristina(app); }
});

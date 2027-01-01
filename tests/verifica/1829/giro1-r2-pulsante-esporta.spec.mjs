// Verifica #1829 giro 1: sulla pagina di un mazzo l'esportazione è un pulsante che crea il file nella pagina (come
// fanno molti siti, senza un indirizzo del file). Chiesta in chat, il .csv arriva nei Download.
// L'agente finto usa lo strumento di oggi con l'indirizzo della pagina: chi corregge con uno strumento diverso adatta
// qui la sua chiamata, non l'attesa. Dal perimetro delle uscite (#533) la richiesta dichiara lo scaricamento prima di
// leggere, come fa il modello vero (giro 4): senza, lo scaricamento chiede il sì, e lì è la prova del giro 4.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { confirmState, clickConfirm } from '../../helpers/confirm.mjs';

const lista = (shell) => shell.evaluate(() => window.filoShell.downloads.list()).then((r) => (r && r.items) || []);

test('r2 «scaricami l\'esportazione csv di questo mazzo» su una pagina col pulsante Esporta: il file arriva nei Download', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const pagina = `<!doctype html><html><body><h1>Mazzo Atraxa</h1><ul><li>1 Sol Ring</li><li>1 Arcane Signet</li></ul>
    <button id="esporta">Esporta CSV</button>
    <script>document.getElementById('esporta').onclick = () => { const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['qty,name\\n1,Sol Ring\\n1,Arcane Signet\\n'], { type: 'text/csv' })); a.download = 'Atraxa.csv';
      document.body.appendChild(a); a.click(); a.remove(); };</script>
    </body></html>`;
  const scheda = await testServer.openReady(openTab, pagina, { pubblico: true });
  const url = scheda.url();
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'p0', name: 'filo_su_di_se', arguments: JSON.stringify({ azione: 'dichiara', uscite: ['web'] }) }] },
      { toolCalls: [{ id: 'l1', name: 'LEGGI_PAGINA', arguments: JSON.stringify({ url }) }] },
      { toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url, pulsante: 'Esporta CSV' }) }] },
      { text: 'Fatto.' },
    ]);
    const page = await home(app);
    await chiedi(page, `scaricami l'esportazione csv del mazzo che ho aperto (${url})`);
    await expect.poll(async () => {
      if (await confirmState(page).catch(() => null)) await clickConfirm(page, 'ok');
      return (await lista(shell)).filter((r) => /\.csv$/i.test(r.filename) && r.state === 'completed').length;
    }, { timeout: 45_000 }).toBeGreaterThan(0);
  } finally { await ripristina(app); }
});

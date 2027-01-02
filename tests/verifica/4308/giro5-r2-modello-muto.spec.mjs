// #4308 giro 5 — «Riavvia adesso» con un modello che non risponde: l'elenco arriva lo stesso.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { davanti } from '../../helpers/menuContestuale.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';

test('r2 il modello non risponde: dopo 15 secondi l\'elenco di «Riavvia adesso» c\'è', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  await homeIntera(app);
  const casa = await home(app);
  await app.evaluate(async () => {
    const excel = { h: 'h1', p: 11, exe: 'C:\\Programmi\\Excel.exe', app: '', titolo: 'Excel', nome: 'Excel', appesa: false, chiede: false };
    globalThis.SN_RIAVVIO_PC_MAIN.imposta({
      adatto: () => true, aspetta: async () => ({ aspetta: true, quali: ['kb1'] }),
      stato: async () => ({ aspetta: true, quali: ['kb1'], installa: false, scade: null, finestre: [excel], copia: false, utenti: false, stampa: false, ascolta: false, corrente: true, password: true, misura: null }),
      finestre: async () => ({ finestre: [excel], copia: false }), ritorno: async () => ({ cartelle: [], recenti: [], vicino: [] }), suona: async () => false,
      riavvia: async () => true, riapriUnaVolta: async () => true, vicino: () => [], icona: async () => '', bios: async () => false, fermoS: () => 5, avviato: () => 0, notifica: () => {},
    });
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'test-key', tavily: '' }, models: { ...globalThis.SN_TEST_MODELS.models }, modelRegistry: { ...globalThis.SN_TEST_MODELS.registry } });
    globalThis.SN_PROVIDERS.completeWithFallback = () => new Promise(() => {});
  });
  const apri = async (u) => {
    await (await primaFinestra(app)).evaluate((x) => window.filoShell.tabs.open(x), u);
    let p;
    await expect.poll(() => { p = app.windows().find((w) => w.url().startsWith(u)); return !!p; }, { timeout: 15_000 }).toBe(true);
    return p;
  };
  const p = await testServer.openReady(apri, '<title>Quiz</title><h1 id="q">Domanda 1</h1><button id="x" onclick="q.textContent=\'Domanda 2\'">Roma</button>', { pubblico: true });
  await p.locator('#x').click();
  await p.waitForTimeout(800);
  await davanti(app, casa);
  await app.evaluate(() => globalThis.SN_RIAVVIO_PC_MAIN.giro());
  const carta = casa.locator('#accade .dash-carta', { hasText: 'Windows' });
  await carta.getByRole('button', { name: 'Riavvia adesso' }).click();
  await expect(carta.getByRole('button', { name: 'Chiudi e riavvia' }), 'ferma su «Guardo cosa è aperto…»').toBeVisible({ timeout: 15_000 });
  await expect(carta).toContainText('Quiz');
});

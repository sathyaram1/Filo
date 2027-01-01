// Esplorazione del giro 5: i rilievi dei giri 2 e 3 rifatti. Si toglie nel commit della critica.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { paginaDellAiuto } from '../../helpers/riquadri.mjs';
import { prepara, usa, guardate } from './giro4-prepara.mjs';

const SH = '/tmp/claude-0/-home-user-Filo/72b8963c-aa2c-5b57-a867-add117dd5dd7/scratchpad/shots';
test.beforeEach(() => test.setTimeout(120_000));

test('g1 un comando fermato non compare come un terminale senza output', async ({ app }) => {
  const page = await home(app);
  await livelloAutonomia(app, 'automatico');
  await prepara(app, {
    giri: [{ toolCalls: [usa('a', 'ESEGUI_COMANDO', { comando: 'git config user.name "Marta Rossi"' })] }, { text: 'Ho finito.' }],
    verdetti: [{ se: '', esito: 'blocca', motivo: 'Avevi chiesto solo di vedere lo stato del progetto.' }],
  });
  await chiedi(page, 'come sta messo il progetto?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ho finito.' })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.dash-ricordi .dash-imparato')).toContainText('Non ho eseguito il comando');
  await page.screenshot({ path: `${SH}/g1.png` });
  await expect(page.locator('.dash-cmd-result')).toHaveCount(0);
});

test('g2 nell\'Aiuto il guardiano legge la proposta a cui si dice sì', async ({ app, shell, openTab, testServer }) => {
  await prepara(app, {
    aiuto: [
      { text: 'Sembra un difetto di Filo. Vuoi che lo segnali agli sviluppatori?', status: 'done' },
      { action: 'filo', filo: { type: 'INVIA_FEEDBACK', titolo: 'Schermo intero', testo: 'La barra resta in alto.' }, text: 'La mando.' },
    ],
  });
  const page = await testServer.openReady(openTab, '<!doctype html><title>Sito</title><p>Una pagina.</p>');
  await shell.evaluate(async () => window.filoShell.tabs.help((await window.filoShell.tabs.snapshot()).activeId));
  const aiuto = await paginaDellAiuto(app, page);
  const campo = '.sn-sidebar-input textarea';
  await aiuto.waitForSelector(campo, { timeout: 15_000 });
  await aiuto.fill(campo, 'la barra resta in alto a schermo intero');
  await aiuto.press(campo, 'Enter');
  await expect(aiuto.getByText('Vuoi che lo segnali')).toBeVisible({ timeout: 20_000 });
  await aiuto.fill(campo, 'sì');
  await aiuto.press(campo, 'Enter');
  await expect.poll(() => guardate(app).then((l) => l.length), { timeout: 20_000 }).toBeGreaterThan(0);
  console.log('ESPLORA g2', (await guardate(app))[0]);
  expect((await guardate(app))[0]).toContain('Vuoi che lo segnali');
});

test('g3 la riga di un clic fermato nomina il pulsante', async ({ app, testServer }) => {
  const page = await home(app);
  const url = testServer.html('<title>Gruppo</title><h1>Gruppo</h1><button>Zarpo blu</button>');
  await prepara(app, {
    giri: [
      { toolCalls: [usa('n', 'NAVIGA', { url, background: true }), usa('g', 'ELEMENTI_PAGINA', { url })] },
      { toolCalls: [usa('c', 'CLICCA', { url, elemento: 1 })] },
      { text: 'Ho finito.' },
    ],
    ignota: 'due',
    verdetti: [{ se: 'Zarpo', esito: 'blocca', motivo: 'Non me l\'avevi chiesto.' }],
  });
  await chiedi(page, `guarda ${url}`);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ho finito.' })).toBeVisible({ timeout: 30_000 });
  const riga = page.locator('.dash-ricordi .dash-imparato', { hasText: /liccato/ });
  await expect(riga).toHaveCount(1);
  console.log('ESPLORA g3', await riga.innerText());
  await expect(riga).toContainText('Zarpo blu');
});

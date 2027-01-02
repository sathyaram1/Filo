// Nell'Aiuto il guardiano vede la proposta di Filo a cui l'utente ha detto «sì», come nella home.
import { test, expect } from '../../fixtures/electron.mjs';
import { paginaDellAiuto } from '../../helpers/riquadri.mjs';
import { prepara, guardate } from './giro4-prepara.mjs';

test('r5 nell\'Aiuto il guardiano legge la proposta a cui si dice sì', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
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
  expect((await guardate(app))[0], 'il guardiano giudica un «sì» senza sapere a cosa').toContain('Vuoi che lo segnali');
});

// Un comando che il guardiano ferma non si mostra come un comando partito.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { prepara, usa } from './giro2-prepara.mjs';

test('r1 un comando fermato non compare come un terminale senza output', async ({ app }) => {
  const page = await home(app);
  await livelloAutonomia(app, 'automatico');
  await prepara(app, {
    giri: [{ toolCalls: [usa('a', 'ESEGUI_COMANDO', { comando: 'git config user.name "Marta Rossi"' })] }, { text: 'Ho finito.' }],
    esito: 'blocca', motivo: 'Avevi chiesto solo di vedere lo stato del progetto.',
  });
  await chiedi(page, 'come sta messo il progetto?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ho finito.' })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.dash-ricordi .dash-imparato')).toContainText('Non ho eseguito il comando');
  await page.screenshot({ path: 'tests/.shots/r1-comando-fermato.png' });
  await expect(page.locator('.dash-cmd-result'), 'sotto la risposta c\'è il riquadro di un comando eseguito').toHaveCount(0);
});

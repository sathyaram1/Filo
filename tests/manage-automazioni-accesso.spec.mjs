// Gestione aperta prima di essere riconosciuti, poi «Accedi» dal banner: la scheda Automazioni si sblocca
// e deve mostrare i valori del server, non quelli di partenza della pagina.
import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';

test('accesso dal banner: le impostazioni sbloccate sono quelle lette dal server', async ({ openTab }) => {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await apriScheda(page, 'automation');
  await expect(page.locator('#mgBanner')).toBeVisible();
  // I Modelli di supporto stanno nella stessa pagina (#1110): da non owner il main li rifiuta.
  await expect(page.locator('#mgSmDenied')).toBeVisible();
  await page.evaluate(() => {
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_signin') return { ok: true };
      if (t === 'auth_status') return { ok: true, isAdmin: true };
      if (t === 'automation_get') return { ok: true, enabled: false, autoApprove: { fidato: true, non_fidato: false }, routinesEnabled: false, lavoriServer: true };
      if (t === 'automation_caps_get') return { ok: true, cap3: 7, cap2: 3, cap1: 1, fixInstructions: 'Istruzioni del server' };
      if (t === 'automation_classi_get') return { ok: true, scritte: true, classi: { nascosto: { parte: 'catena', cap3: 4 } } };
      if (t === 'automation_sessions_get') return { ok: true, letto: true, maxSessions: 4, priorityAccount: 'B', accountAOff: false, accountBOff: false };
      if (t === 'support_models_get') return { ok: true, models: { judgeTimeoutMs: 120000, judge1: 'dal-server', openrouterKeyPresent: true } };
      return orig(msg);
    };
  });
  await page.locator('#mgSignIn').click();
  await expect(page.locator('#mgBanner')).toBeHidden();
  await expect(page.locator('#mgCap3')).toBeEnabled();

  await expect(page.locator('#mgRoutinesState')).toHaveText('Off');
  await expect(page.locator('#mgLavoriServer')).toBeChecked();
  await expect(page.locator('#mgAutoApproveNonFidato')).not.toBeChecked();
  await expect(page.locator('#mgAutoApproveFidato')).toBeChecked();
  await expect(page.locator('#mgCap3')).toHaveValue('7');
  await expect(page.locator('#mgCap2')).toHaveValue('3');
  await expect(page.locator('#mgCap1')).toHaveValue('1');
  await expect(page.locator('#mgCap0')).toHaveCount(0);
  await expect(page.locator('#mgFixInstructions')).toHaveValue('Istruzioni del server');
  // Le classi di rischio (#2506): quelle del server, e sbloccate col resto.
  await expect(page.locator('select[data-classe="nascosto"][data-campo="parte"]')).toHaveValue('catena');
  await expect(page.locator('input[data-classe="nascosto"][data-campo="cap3"]')).toHaveValue('4');
  await expect(page.locator('input[data-classe="nascosto"][data-campo="cap3"]')).toBeEnabled();
  await expect(page.locator('#mgMaxSessions')).toHaveValue('4');
  await expect(page.locator('#mgMaxSessionsMsg')).not.toContainText('Non ho potuto leggere');
  await expect(page.locator('#mgJudgeTimeout')).toHaveValue('120');
  // …e si sbloccano insieme al resto, senza cambiare scheda.
  await expect(page.locator('#mgSmEditor')).toBeVisible();
  await expect(page.locator('#mgSmDenied')).toBeHidden();
  await expect(page.locator('#mgSmChain-judge1 .sn-chain-input').first()).toHaveValue('dal-server');
  await expect(page.locator('#mgSmKeyOpenrouterState')).toHaveText('(configurata)');
});

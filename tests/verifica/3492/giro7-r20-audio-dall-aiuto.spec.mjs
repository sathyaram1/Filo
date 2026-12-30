// Un audio trovato dall'Aiuto si apre nel lettore di Filo, come dalla chat e dai Download.
import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { mkdirSync, rmSync } from 'node:fs';
import { confermaSopraPagina, clickConfirm } from '../../helpers/confirm.mjs';
import { paginaDellAiuto } from '../../helpers/riquadri.mjs';
import { parlato, scriviAudio } from '../../helpers/audioDiProva.mjs';
import { lettori } from './lettore.mjs';

const NOME = 'Vocale sopralluogo cantiere.wav';

test('r20: un audio trovato dall’Aiuto si apre nel lettore', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const dir = join(await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR), 'Vocali');
  mkdirSync(dir, { recursive: true });
  scriviAudio(join(dir, NOME), parlato(12));
  try {
    const page = await testServer.openReady(openTab, '<!doctype html><title>Cantiere</title><h1>Cantiere</h1>');
    await app.evaluate(async ({ shell: sistema }) => {
      const C = globalThis.SN_CONST;
      await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
      await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
        models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.HELP]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry });
      globalThis.__aperti = [];
      sistema.openPath = async (p) => { globalThis.__aperti.push(p); return ''; };
      const risposta = ({ attempts, messages }) => {
        const sistemaTesto = String((messages.find((m) => m.role === 'system') || {}).content || '');
        const ultimo = JSON.stringify([...messages].reverse().find((m) => m.role === 'user') || '');
        const text = !sistemaTesto.includes('# Protocollo di risposta') ? '{"message":"Ciao.","suggestions":[],"issues":[]}'
          : ultimo.includes('ho cercato fra i documenti') ? JSON.stringify({ text: 'Eccolo.', file: 1, status: 'done' })
            : JSON.stringify({ action: 'documenti', cosa: 'vocale sopralluogo cantiere', text: 'Lo cerco.' });
        return { text, model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      };
      globalThis.SN_PROVIDERS.completeWithFallback = async (o) => risposta(o);
      globalThis.SN_PROVIDERS.streamCompleteWithFallback = async (o) => risposta(o);
    });
    const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
    await shell.evaluate((t) => window.filoShell.tabs.help(t), id);
    const aiuto = await paginaDellAiuto(app, page);
    await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
    await aiuto.fill('.sn-sidebar-input textarea', 'trova il vocale del sopralluogo');
    await aiuto.press('.sn-sidebar-input textarea', 'Enter');
    await clickConfirm(await confermaSopraPagina(app, { timeout: 20_000 }), 'ok');
    const file = aiuto.locator('.sn-sidebar .sn-sidebar-file');
    await expect(file.locator('.sn-sidebar-file-nome')).toHaveText(NOME, { timeout: 20_000 });
    await file.click();
    await expect.poll(async () => ({ lettore: lettori(app).length, colProgramma: await app.evaluate(() => globalThis.__aperti.length) }), { timeout: 10_000 })
      .toEqual({ lettore: 1, colProgramma: 0 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

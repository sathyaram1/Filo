// Verifica #1565 giro 1, rilievo 1: l'utente ha tolto dal quaderno una riga vecchia («a Torino») e poi chiede in chat di
// ricordare il fatto nuovo («a Milano»). La memoria nuova deve arrivare al sì dell'utente e poi stare in memoria.

import { test, expect } from '../../fixtures/electron.mjs';

async function configura(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT_TRIAGE]: 'deepseek-flash', [C.ACTIONS.FILO_DASHBOARD]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__v_esiti = [];
    const testo = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content));
    const rispondi = async ({ attempts, messages }) => {
      const joined = messages.map(testo).join('\n');
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      if (joined.includes('Classifichi le conversazioni')) return { ...base, text: JSON.stringify({ tipo: 'conversazione', titolo: 'Lavoro' }) };
      if (!joined.includes('═══ CONTENUTO ESTERNO ═══')) return { ...base, text: '' };
      const ultimo = messages[messages.length - 1];
      if (ultimo.role === 'tool') { globalThis.__v_esiti.push(testo(ultimo)); return { ...base, text: 'Fatto.' }; }
      return {
        ...base, text: '', finishReason: 'tool_calls',
        toolCalls: [{ id: 'v1', name: 'memoria', arguments: JSON.stringify({ azione: 'scrivi', testo: 'Lavora come medico a Milano.', argomento: 'chi' }) }],
      };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = rispondi;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = rispondi;
  });
}

test('r1 tolta la riga vecchia, il fatto nuovo chiesto in chat si propone e col sì si ricorda', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await configura(app);
  await app.evaluate(async () => {
    const M = globalThis.SN_FILO_MEMORY;
    await M.setMemory({ PROFILO: 'Si chiama Paolo\nLavora come medico a Torino.', PREFERENZE: '' });
    await M.hideLine({ modulo: 'PROFILO', riga: 'Lavora come medico a Torino.' });
  });
  expect((await app.evaluate(() => globalThis.SN_FILO_MEMORY.getMemory())).PROFILO).toBe('Si chiama Paolo');

  const r = await app.evaluate(() => globalThis.SN_HANDLE_FILO_CHAT({
    userMessage: 'ricordati che da questo mese lavoro come medico a Milano', threadHistory: [], chatId: 'chat-milano',
  }));
  const proposte = ((r && r.actions) || []).filter((a) => a && a._confirm && a.type === 'SALVA_LEZIONE');
  // Il sì nel riquadro, se Filo lo chiede: l'utente lo dà, perché è lui ad averlo chiesto.
  await app.evaluate(async (_e, azioni) => {
    for (const a of azioni) await globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.FILO_CONFIRM_ACTION, action: a, chatId: 'chat-milano' }, { url: 'filo://newtab/' });
  }, proposte);
  const esiti = await app.evaluate(() => globalThis.__v_esiti);
  await expect.poll(async () => (await app.evaluate(() => globalThis.SN_FILO_MEMORY.getMemory())).PROFILO, {
    timeout: 10_000, message: `il fatto nuovo chiesto dall'utente sta in memoria; esiti del modello: ${esiti.join(' | ').slice(0, 400)}`,
  }).toContain('Lavora come medico a Milano.');
});

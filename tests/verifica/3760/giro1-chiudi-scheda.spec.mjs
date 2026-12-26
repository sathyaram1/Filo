// Esplorazione col modello vero: si cancella prima di registrare.
import { appendFileSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';

for (let i = 0; i < Number(process.env.VERIFICA_VOLTE || 6); i++) {
  test(`chiudi ${i}`, async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(70_000);
    const righe = [];
    app.process().stdout.on('data', (b) => { for (const r of String(b).split('\n')) if (r.includes('[giro]')) righe.push(r); });
    app.on('close', () => righe.push(`APP CHIUSA ${Date.now()}`));
    await app.evaluate(async (_e, { chiave, tronca }) => {
      const A = globalThis.SN_CONST.ACTIONS;
      await globalThis.SN_STORAGE.updateSettings({
        theme: 'light', useDefaultModels: false, apiKeys: { openrouter: chiave },
        models: { [A.FILO_CHAT]: 'deepseek-flash', [A.FILO_CHAT_TRIAGE]: 'deepseek-flash', [A.FILO_CHAT_CORSIA]: 'dec' },
        modelRegistry: { ...globalThis.SN_TEST_MODELS.registry, dec: { label: 'Dec', provider: 'openrouter', model: 'perplexity/pplx-decider-v1.2' } },
      });
      const P = globalThis.SN_PROVIDERS;
      const prima = P.streamCompleteWithFallback;
      let n = 0;
      P.streamCompleteWithFallback = async (o) => {
        const s = JSON.stringify((o.messages && o.messages[0] && o.messages[0].content) || '');
        const chat = s.length > 5000;
        const k = chat ? ++n : 0;
        const r = await prima(tronca && k === 1 ? { ...o, onToolCall: null } : o);
        if (tronca && k === 1) r.toolCalls = (r.toolCalls || []).slice(0, 1);
        if (chat) console.log(`[giro] ${k} ${JSON.stringify({ azioni: (r.toolCalls || []).map((c) => c.name + c.arguments), testo: r.text })}`);
        return r;
      };
    }, { chiave: process.env.OPENROUTER_API_KEY, tronca: process.env.VERIFICA_TRONCA !== '0' });
    const page = await home(app);
    await openTab(testServer.html('<title>Posta</title><h1>Posta</h1>'));
    await chiedi(page, process.env.VERIFICA_FRASE || 'metti il tema scuro e chiudi la scheda');
    await new Promise((r) => setTimeout(r, 20_000));
    let schede = '?';
    try { schede = await shell.locator('.tab').allInnerTexts(); } catch (e) { schede = `errore ${e.message.slice(0, 80)}`; }
    let stato = '?';
    try { stato = await page.locator('#sendBtn').isVisible(); } catch (e) { stato = `errore ${e.message.slice(0, 80)}`; }
    appendFileSync(process.env.VERIFICA_LOG, `--- ${i} ${process.env.VERIFICA_FRASE || ''}\n${righe.join('\n')}\nschede ${JSON.stringify(schede)} invio ${stato}\n`);
    expect(true).toBe(true);
  });
}

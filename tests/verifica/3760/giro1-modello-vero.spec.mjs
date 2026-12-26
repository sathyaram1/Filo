// Esplorazione col modello vero: si cancella prima di registrare.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';

const CORSIA = process.env.VERIFICA_CORSIA !== '0';
const FRASI = [
  'metti il tema scuro e chiudi la scheda della posta',
  'metti il tema scuro e chiudi la scheda',
  'svegliami alle 7 e un quarto',
  'metti una sveglia alle 6 e 30 per la palestra',
  'svegliami alle 8 e venti',
  'metti un timer di un\'ora e un quarto',
  'metti un promemoria alle 5 e un quarto',
  'sveglia alle 7 e 10 domani mattina',
  'sfondo blu e nero',
  'rendi la barra più piccola e trasparente',
  'aumenta la luminosità, non vedo niente',
  'blocca le pubblicità e i popup',
  'apri youtube e gmail e crea un quiz',
  'apri youtube e gmail e la ricetta della carbonara',
  'spegni wifi e bluetooth e scrivi una lettera di auguri',
  'metti il tema scuro e un tema su Dante',
  'metti il tema scuro e programma la settimana',
  'metti il tema scuro e 15 per 23',
  'dark mode e che ore sono',
  'dark mode e la ricetta della carbonara',
  'oscura tutto e un\'altra barzelletta',
  'dark mode e quanto fa 15 per 23',
];

for (const [i, frase] of FRASI.entries()) {
  test(`vero ${i} ${frase}`, async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(150_000);
    await app.evaluate(async (_e, { chiave, corsia }) => {
      const A = globalThis.SN_CONST.ACTIONS;
      await globalThis.SN_STORAGE.updateSettings({
        theme: 'light', useDefaultModels: false, apiKeys: { openrouter: chiave },
        models: { [A.FILO_CHAT]: 'deepseek-flash', [A.FILO_CHAT_TRIAGE]: 'deepseek-flash', [A.FILO_CHAT_CORSIA]: corsia ? 'dec' : '' },
        modelRegistry: { ...globalThis.SN_TEST_MODELS.registry, dec: { label: 'Dec', provider: 'openrouter', model: 'perplexity/pplx-decider-v1.2' } },
      });
      globalThis.__n = [];
      const P = globalThis.SN_PROVIDERS;
      const prima = P.streamCompleteWithFallback;
      P.streamCompleteWithFallback = async (o) => {
        const s = o.messages && o.messages[0] && (typeof o.messages[0].content === 'string' ? o.messages[0].content : JSON.stringify(o.messages[0].content));
        const chat = !!s && s.includes(globalThis.SN_CONST.PROMPTS.filoChatStatic().slice(0, 200));
        const v = { chat, avviso: JSON.stringify(o.messages).includes('sono già riuscite: non rifarle') };
        if (chat) globalThis.__n.push(v);
        try {
          const r = await prima(o);
          v.azioni = (r.toolCalls || []).map((c) => `${c.name}${c.arguments}`.slice(0, 160)); v.testo = String(r.text || '').slice(0, 160);
          return r;
        } catch (e) { v.errore = String(e && e.message).slice(0, 200); throw e; }
      };
    }, { chiave: process.env.OPENROUTER_API_KEY, corsia: CORSIA });
    const page = await home(app);
    await openTab(testServer.html('<title>Posta</title><h1>Posta</h1>'));
    const t0 = Date.now();
    await chiedi(page, frase);
    await expect(page.locator('.dash-activity, .dash-bubble-filo').first()).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 120_000 });
    const ms = Date.now() - t0;
    await page.waitForTimeout(300);
    const v = await app.evaluate(async () => ({
      n: globalThis.__n, tema: (await globalThis.SN_STORAGE.getSettings()).theme,
      timer: (await globalThis.SN_FILO_MEMORY.listTimers()).map((t) => `${t.label}@${t.endsAt || t.at || t.when || ''}`),
    }));
    const bolle = await page.locator('.dash-bubble-filo').allInnerTexts();
    console.log(`ESITO ${JSON.stringify({ frase, ms, giri: v.n.length, schede: await shell.locator('.tab').count(), tema: v.tema, timer: v.timer, n: v.n, bolle: bolle.map((b) => b.slice(0, 250)) }, null, 1)}`);
  });
}

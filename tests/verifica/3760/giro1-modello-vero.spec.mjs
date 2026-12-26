// Esplorazione col modello vero: si cancella prima di registrare.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';

const CORSIA = process.env.VERIFICA_CORSIA !== '0';
import { clickConfirm, scrollConfirmToEnd, CONFIRM_HOST } from '../../helpers/confirm.mjs';
// [frase, azioni che il primo giro lascia passare, risposta alle conferme]
const FRASI = [
  ['metti il tema scuro e chiudi la scheda', 1],
  ['metti il tema scuro e chiudi la scheda', 1],
  ['metti il tema scuro e chiudi la scheda della posta', 1],
  ['metti la sveglia alle 7 e 20 e chiudi la scheda della posta', 1],
  ['imposta una sveglia alle 7 e una alle 8', 1],
  ['metti il tema scuro, un timer di 5 minuti e dimmi quanto fa 15 per 23', 1],
  ['set a timer for 10 minutes and turn on dark mode', 1],
  ['metti il tema scuro e 15 per 23', 1],
  ['spegni wifi e bluetooth e scrivi una lettera di auguri', 9, 'ok'],
  ['spegni wifi e bluetooth e scrivi una lettera di auguri', 9, 'cancel'],
  ['spegni il wifi e metti il tema scuro', 1, 'ok'],
  ['spegni il wifi e metti il tema scuro', 1, 'cancel'],
  ['metti una sveglia alle 6 e 30 per la palestra', 1],
  ['svegliami alle 7 e un quarto', 1],
  ['metti il tema scuro, non vedo niente', 1],
  ['chiudi la scheda della posta, non mi serve più', 1],
];

for (const [i, [frase, tronca, risposta]] of FRASI.entries()) {
  test(`vero ${i} ${frase}`, async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(150_000);
    await app.evaluate(async (_e, { chiave, corsia, tronca }) => {
      globalThis.__radio = [];
      globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
        async radio(p) { globalThis.__radio.push(p); return { ok: true, acceso: p.acceso }; },
        async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; },
        async wifiElenco() { return { ok: true, acceso: true, attuale: null, reti: [], scansione: [] }; },
      });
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
          // Il modello della segnalazione: nel primo giro fa solo la prima azione.
          const taglia = chat && globalThis.__n.length === 1;
          const r = await prima(taglia ? { ...o, onToolCall: null } : o);
          if (taglia && (r.toolCalls || []).length > tronca) { r.toolCalls = r.toolCalls.slice(0, tronca); v.tagliato = true; }
          v.azioni = (r.toolCalls || []).map((c) => `${c.name}${c.arguments}`.slice(0, 160)); v.testo = String(r.text || '').slice(0, 160);
          return r;
        } catch (e) { v.errore = String(e && e.message).slice(0, 200); throw e; }
      };
    }, { chiave: process.env.OPENROUTER_API_KEY, corsia: CORSIA, tronca });
    const page = await home(app);
    await openTab(testServer.html('<title>Posta</title><h1>Posta</h1>'));
    const t0 = Date.now();
    await chiedi(page, frase);
    await expect(page.locator('.dash-activity, .dash-bubble-filo').first()).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 120_000 });
    const ms = Date.now() - t0;
    for (let k = 0; risposta && k < 4; k++) {
      const c = await page.locator(CONFIRM_HOST).first().waitFor({ timeout: 8_000 }).then(() => true, () => false);
      if (!c) break;
      await scrollConfirmToEnd(page).catch(() => {});
      await page.waitForTimeout(800);
      await clickConfirm(page, risposta);
      await page.waitForTimeout(800);
    }
    if (risposta) { await page.waitForTimeout(6_000); await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 60_000 }); }
    await page.waitForTimeout(300);
    const v = await app.evaluate(async () => ({
      radio: globalThis.__radio, n: globalThis.__n, tema: (await globalThis.SN_STORAGE.getSettings()).theme,
      timer: (await globalThis.SN_FILO_MEMORY.listTimers()).map((t) => `${t.label}@${t.endsAt || t.at || t.when || ''}`),
    }));
    const bolle = await page.locator('.dash-bubble-filo').allInnerTexts();
    console.log(`ESITO ${JSON.stringify({ frase, risposta, radio: v.radio, ms,giri: v.n.length, schede: await shell.locator('.tab').count(), tema: v.tema, timer: v.timer, n: v.n, bolle: bolle.map((b) => b.slice(0, 250)) }, null, 1)}`);
  });
}

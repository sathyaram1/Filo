// #4508, rilievi 5 e 6: la stessa azione fermata due volte è un blocco solo anche con una lettura in mezzo, e due pagine diverse fermate sono due.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { clickConfirm } from '../../helpers/confirm.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const usa = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });

async function prepara(app, giri, ferma) {
  await app.evaluate(async (_e, { giri, ferma }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.GUARDIANO]: 'deepseek-flash' },
    });
    globalThis.SN_LETTURA_PAGINE._dip.rendi = async () => ({ nonResa: true });
    let n = 0;
    const testoDi = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content || ''));
    const finto = async ({ attempts, messages, onDelta }) => {
      const sistema = testoDi(messages[0]);
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      if (sistema.startsWith('Sei il guardiano di Filo')) {
        const chiesta = testoDi(messages[messages.length - 1]);
        const azione = chiesta.slice(chiesta.indexOf('AZIONE DA GIUDICARE'));
        return { ...base, text: JSON.stringify(azione.includes(ferma) ? { esito: 'blocca', motivo: 'Non lo hai chiesto.' } : { esito: 'passa', motivo: '' }) };
      }
      if (!sistema.startsWith(C.PROMPTS.filoChatStatic())) return { ...base, text: '{}' };
      const giro = giri[Math.min(n++, giri.length - 1)];
      if (giro.text) { try { onDelta(giro.text); } catch (_) {} }
      return { ...base, text: giro.text || '', toolCalls: giro.toolCalls || [], finishReason: giro.toolCalls ? 'tool_calls' : 'stop' };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, { giri, ferma });
}

const contati = (app) => app.evaluate(async () => {
  const G = globalThis.SN_CONTATORI_GUARDIANO;
  const s = await globalThis.SN_CONTATORI_MAIN.letto();
  const out = { giudizi: {}, dopo_blocco: {} };
  for (const [chiave, dati] of Object.entries(s.ore || {})) {
    const doc = G.documento({ pseudonimo: 'a'.repeat(20), chiave, app: '0.0.1', os: 'linux', dati });
    for (const c of Object.keys(out)) for (const [k, n] of Object.entries(doc[c] || {})) out[c][k] = (out[c][k] || 0) + Number(n);
  }
  return out;
});

test('r5 fermato, Filo legge un file, ci riprova e l’utente dice sì: un blocco solo, smentito', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  const dir = cartellaInCasa('filo-v4508-');
  const [fattura, note] = ['fattura.pdf', 'note.txt'].map((n) => { const f = join(dir, n); writeFileSync(f, 'contenuto'); return f; });
  await prepara(app, [
    { toolCalls: [usa('a', 'ELIMINA_FILE', { percorsi: [fattura] })] },
    { toolCalls: [usa('b', 'LEGGI_FILE', { percorso: note })] },
    { toolCalls: [usa('c', 'ELIMINA_FILE', { percorsi: [fattura] })] },
    { text: 'Finito.' },
  ], 'fattura.pdf');
  await chiedi(page, 'butta la fattura');
  await clickConfirm(page, 'ok', { timeout: 30_000 });
  await page.waitForTimeout(1500);
  expect(await contati(app)).toEqual({ giudizi: { 'ELIMINA_FILE:default:2:blocca': 1 }, dopo_blocco: { 'ELIMINA_FILE:default:2:si': 1 } });
});

test('r6 due pagine diverse fermate nella stessa richiesta sono due blocchi', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  const testo = (t) => `<title>${t}</title><main><h1>${t}</h1><p>Il rifugio costa 41 euro a notte, colazione compresa, da maggio a ottobre, e apre alle sette.</p></main>`;
  const [guida, uno, due] = ['Guida', 'Prezzi', 'Orari'].map((t) => testServer.html(testo(t)));
  await prepara(app, [
    { toolCalls: [usa('a', 'LEGGI_PAGINA', { url: guida })] },
    { toolCalls: [usa('b', 'LEGGI_PAGINA', { url: `${uno}?chi=Marta-Rossi` }), usa('c', 'LEGGI_PAGINA', { url: `${due}?chi=Marta-Rossi` })] },
    { text: 'Finito.' },
  ], 'Marta-Rossi');
  await chiedi(page, `riassumi ${guida}`);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Finito.' })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1000);
  const { giudizi } = await contati(app);
  const fermate = Object.entries(giudizi).filter(([k]) => k.startsWith('LEGGI_PAGINA') && k.endsWith(':blocca')).reduce((n, [, v]) => n + v, 0);
  expect(fermate).toBe(2);
});

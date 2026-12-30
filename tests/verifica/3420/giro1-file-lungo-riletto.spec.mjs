// #3420, guasto 1 fuori dai casi dell'allegato: la chat di un file di codice più lungo della finestra del modello lo
// rilegge più corto e risponde; un guasto vero del modello dice il motivo invece di «Qualcosa è andato storto».
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { apriAiuto, chiediAllAiuto } from '../../helpers/strumentiEditor.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

async function modelloDaTrentaduemila(app, guasto = '') {
  await app.evaluate(async (_e, g) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.HELP]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__rifiuti = 0;
    const P = globalThis.SN_PROVIDERS;
    const testo = (m) => (typeof m.content === 'string' ? m.content
      : (Array.isArray(m.content) ? m.content.filter((p) => p && p.type === 'text').map((p) => p.text).join('\n') : ''));
    const risposta = ({ attempts, messages }) => {
      const tutto = messages.map(testo).join('\n');
      if (g === 'crediti') { const e = new Error('OpenRouter 402: {"error":{"message":"Insufficient credits","code":402}}'); e.status = 402; throw e; }
      if (tutto.length > 100_000) {
        globalThis.__rifiuti += 1;
        const n = Math.round(tutto.length / 3);
        const e = new Error(`OpenRouter 400: {"error":{"message":"This endpoint's maximum context length is 32768 tokens. However, you requested about ${n + 1000} tokens (${n} of text input, 1000 in the output).","code":400}}`);
        e.status = 400;
        throw e;
      }
      const r = tutto.includes('PORTA_DEL_SERVER = 4711') ? 'La porta è la 4711.' : 'Non la trovo.';
      const text = String(messages[0].content || '').includes('# Protocollo di risposta') ? JSON.stringify({ text: r }) : r;
      return { text, finishReason: 'stop', model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [] };
    };
    P.completeWithFallback = async (o) => risposta(o);
    P.streamCompleteWithFallback = async (o) => { const r = risposta(o); try { o.onDelta && o.onDelta(r.text); } catch (_) {} return r; };
  }, guasto);
}

async function apriFileLungo(app, openTab) {
  const file = join(cartellaTemporanea('filo-3420-'), 'server.js');
  writeFileSync(file, `const PORTA_DEL_SERVER = 4711;\n${Array.from({ length: 2800 }, (_, i) => `const riga${i} = calcola(${i}, "un valore di prova qualunque, numero ${i}");`).join('\n')}\n`);
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, file);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.click('#docSwitch');
  await page.click('#docApriFile');
  await page.waitForURL(/codice\.html\?f=/);
  await page.waitForSelector('.cd-testo');
  return page;
}

test('la chat di un file di codice lungo risponde dopo il rifiuto del modello e dice quanto ha letto', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await modelloDaTrentaduemila(app);
  const page = await apriFileLungo(app, openTab);
  await apriAiuto(app, page);
  await chiediAllAiuto(page, 'Su che porta gira?');
  const chat = page.locator('.sn-sidebar');
  await expect(chat.locator('.sn-sidebar-msg-assistant').last()).toHaveText('La porta è la 4711.', { timeout: 20_000 });
  await expect(chat.locator('.sn-sidebar-log', { hasText: 'ho letto i primi' })).toBeVisible();
  expect(await app.evaluate(() => globalThis.__rifiuti)).toBe(1);
  await page.screenshot({ path: 'tests/.shots/3420-giro1-codice.png' }).catch(() => {});
});

test('coi crediti finiti la chat del file lo dice, non dà un errore generico', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await modelloDaTrentaduemila(app, 'crediti');
  const page = await apriFileLungo(app, openTab);
  await apriAiuto(app, page);
  await chiediAllAiuto(page, 'Su che porta gira?');
  const ultima = page.locator('.sn-sidebar .sn-sidebar-msg-error').last();
  await expect(ultima).toContainText('puoi usare una tua chiave OpenRouter', { timeout: 20_000 });
  await expect(ultima).not.toContainText('Qualcosa è andato storto');
});

// Esplorazione del giro 1 di #2935: col ragionamento la chat mostra il diario, coi riquadri «Ha eseguito un comando» e
// la riga «Conferma chiesta».

import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { home, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { clickConfirm, scrollConfirmToEnd, fillConfirmInput, CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

async function modelloCheRagiona(app, giri) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
  });
  await app.evaluate(async (_e, g) => {
    const orig = globalThis.SN_PROVIDERS.streamCompleteWithFallback;
    globalThis.__chatFinta_restore = () => { globalThis.SN_PROVIDERS.streamCompleteWithFallback = orig; };
    let n = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta, onToolCall, onReasoning }) => {
      const giro = g[Math.min(n, g.length - 1)];
      n += 1;
      if (giro.ragiona) { try { onReasoning && onReasoning(giro.ragiona); } catch (_) {} await new Promise((r) => setTimeout(r, 300)); }
      const calls = giro.toolCalls || [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (giro.text) { try { onDelta && onDelta(giro.text); } catch (_) {} }
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: giro.text || '', toolCalls: calls, reasoningDetails: [], finishReason: calls.length ? 'tool_calls' : 'stop' };
    };
  }, giri);
}

const info = (page) => page.evaluate(() => {
  const out = [];
  for (const el of document.querySelectorAll('.dash-bubble-filo .dash-activity-label, .dash-bubble-filo .dash-activity-seg-label, .dash-bubble-filo .dash-activity-row, .dash-bubble-filo .dash-cmd-cosa, .dash-bubble-filo .dash-cmd-line')) {
    if (el.offsetParent === null) continue;
    const cs = getComputedStyle(el);
    out.push({ cls: el.className, txt: (el.innerText || '').slice(0, 500), title: el.title || el.closest('[title]')?.title || '', tagliato: el.scrollWidth > el.clientWidth + 1 && cs.overflow !== 'visible' });
  }
  return out;
});
const apriTutto = async (page) => {
  const h = page.locator('.dash-bubble-filo .dash-activity-head');
  for (let i = 0; i < await h.count(); i++) if (await h.nth(i).isVisible()) await h.nth(i).click();
  await page.waitForTimeout(500);
};

async function esplora(app, nome, spiegazione, comando, livello2) {
  const page = await home(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
  await livelloAutonomia(app, 'conservativo');
  await modelloCheRagiona(app, [
    { ragiona: 'Devo lanciare un comando nel terminale per farlo.', toolCalls: [{ id: 'c1', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando, spiegazione }) }] },
    { ragiona: 'Aspetto.', text: livello2 ? 'Aspetto il tuo OK.' : 'Fatto.' },
    { text: 'Fatto.' },
  ]);
  await chiedi(page, `fai ${nome}`);
  await expect(page.locator('.dash-bubble-filo', { hasText: livello2 ? 'Aspetto il tuo OK' : 'Fatto.' })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `tests/.shots/2935-${nome}-a.png`, fullPage: true });
  console.log(`[${nome}] A chiuso:`, JSON.stringify(await info(page), null, 1));
  await apriTutto(page);
  console.log(`[${nome}] A aperto:`, JSON.stringify(await info(page), null, 1));
  const segs = page.locator('.dash-bubble-filo .dash-activity-seg-head');
  for (let i = 0; i < await segs.count(); i++) if (await segs.nth(i).isVisible()) await segs.nth(i).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `tests/.shots/2935-${nome}-b.png`, fullPage: true });
  console.log(`[${nome}] B nodi aperti:`, JSON.stringify(await info(page), null, 1));
  console.log(`[${nome}] B bolle:\n${(await page.locator('.dash-bubble-filo').allInnerTexts()).join('\n====\n')}`);
  if (livello2) {
    const bottone = page.locator('.dash-bubble-filo .dash-action-btn.dash-action-btn-primary').first();
    await bottone.click();
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 5_000 });
    if (await page.locator(`${CONFIRM_HOST} input`).count()) await fillConfirmInput(page, 'conferma');
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'ok');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto.' })).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(800);
    await page.screenshot({ path: `tests/.shots/2935-${nome}-c.png`, fullPage: true });
    console.log(`[${nome}] C dopo OK:`, JSON.stringify(await info(page), null, 1));
    await apriTutto(page);
    console.log(`[${nome}] C dopo OK aperto:`, JSON.stringify(await info(page), null, 1));
  }
  const chats = await app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => l.filter((c) => !c.app)));
  const chat = chats.find((c) => c.messages.some((m) => m.text === `fai ${nome}`));
  console.log(`[${nome}] archivio esiti:`, JSON.stringify(chat.messages.map((m) => m.esiti).filter(Boolean)));
  await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), chat.id);
  await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(chat.id)}`);
  await expect(page.locator('.dash-bubble-filo').first()).toBeVisible({ timeout: 8_000 });
  await page.waitForTimeout(800);
  console.log(`[${nome}] D riaperta:`, JSON.stringify(await info(page), null, 1));
  await apriTutto(page);
  const segs2 = page.locator('.dash-bubble-filo .dash-activity-seg-head');
  for (let i = 0; i < await segs2.count(); i++) if (await segs2.nth(i).isVisible()) await segs2.nth(i).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `tests/.shots/2935-${nome}-d.png`, fullPage: true });
  console.log(`[${nome}] D riaperta aperta:`, JSON.stringify(await info(page), null, 1));
  console.log(`[${nome}] D bolle:\n${(await page.locator('.dash-bubble-filo').allInnerTexts()).join('\n====\n')}`);
}

const SPIEGA = 'Creo nella cartella temporanea una sottocartella chiamata «archivio fotografie vacanze estate» dove potrai spostare le foto del viaggio, senza toccare nient\'altro.';

test('esplora2: comando da confermare, col ragionamento', async ({ app }) => {
  test.setTimeout(120_000);
  const dir = cartellaTemporanea('v2935-');
  try {
    await esplora(app, 'conferma', SPIEGA, `mkdir -p "${join(dir, 'archivio-fotografie-vacanze-estate-duemilaventisei-montagna-e-mare')}"`, true);
  } finally { await ripristina(app); togliCartella(dir); }
});

test('esplora2: comando che legge, partito subito, col ragionamento', async ({ app }) => {
  test.setTimeout(120_000);
  const dir = cartellaTemporanea('v2935-');
  try {
    await esplora(app, 'lettura', 'Guardo quali file ci sono nella cartella temporanea dove stanno le foto del viaggio, per dirti quanti sono e come si chiamano, senza cambiare niente.', `ls -la "${dir}"`, false);
  } finally { await ripristina(app); togliCartella(dir); }
});

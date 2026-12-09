// Esplorazione del giro 1 di #2935: il diario del turno («Ha eseguito un comando», «Conferma chiesta») prima e dopo
// l'OK e nella chat riaperta.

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

const SEL = '.dash-activity-label, .dash-activity-seg-label, .dash-activity-row, .dash-cmd-cosa, .dash-cmd-line, .dash-cmd-btn-cosa, .dash-cmd-btn-codice';
const info = (page) => page.evaluate((sel) => {
  const out = [];
  for (const el of document.querySelectorAll(sel)) {
    if (el.offsetParent === null) continue;
    const cs = getComputedStyle(el);
    out.push({ cls: el.className, txt: (el.innerText || '').slice(0, 600), title: (el.closest('[title]') || {}).title || '', tagliato: el.scrollWidth > el.clientWidth + 1 && cs.overflow !== 'visible' });
  }
  return out;
}, SEL);
const apriTesta = async (page) => {
  const h = page.locator('.dash-activity-head');
  for (let i = 0; i < await h.count(); i++) if (await h.nth(i).isVisible()) { await h.nth(i).click(); }
  await page.waitForTimeout(700);
};
const apriNodi = async (page) => {
  const s = page.locator('.dash-activity-seg-head');
  for (let i = 0; i < await s.count(); i++) if (await s.nth(i).isVisible()) await s.nth(i).click();
  await page.waitForTimeout(700);
};
const log = (nome, fase, x) => console.log(`[${nome}] ${fase}:`, JSON.stringify(x, null, 1));

async function esplora(app, nome, spiegazione, comando, livello2) {
  const page = await home(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
  await livelloAutonomia(app, 'conservativo');
  await modelloCheRagiona(app, [
    { ragiona: 'Devo lanciare un comando nel terminale per farlo.', toolCalls: [{ id: 'c1', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando, spiegazione }) }] },
    { ragiona: 'Ho finito.', text: 'Fatto.' },
    { text: 'Fatto.' },
  ]);
  await chiedi(page, `fai ${nome}`);
  if (livello2) await expect(page.locator('.dash-cmd-btn, .dash-action-btn-primary').first()).toBeVisible({ timeout: 10_000 });
  else await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto.' })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `tests/.shots/2935-${nome}-a.png`, fullPage: true });
  log(nome, 'A chiuso', await info(page));
  await apriTesta(page);
  await page.screenshot({ path: `tests/.shots/2935-${nome}-b.png`, fullPage: true });
  log(nome, 'B testa aperta', await info(page));
  await apriNodi(page);
  await page.screenshot({ path: `tests/.shots/2935-${nome}-c.png`, fullPage: true });
  log(nome, 'C nodi aperti', await info(page));
  if (livello2) {
    const bottone = page.locator('.dash-action-btn.dash-action-btn-primary').first();
    await bottone.click();
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 5_000 });
    if (await page.locator(`${CONFIRM_HOST} input`).count()) await fillConfirmInput(page, 'conferma');
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'ok');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto.' }).first()).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `tests/.shots/2935-${nome}-d.png`, fullPage: true });
    log(nome, 'D dopo OK', await info(page));
    await apriTesta(page);
    await apriNodi(page);
    await page.screenshot({ path: `tests/.shots/2935-${nome}-e.png`, fullPage: true });
    log(nome, 'E dopo OK aperto', await info(page));
  }
  const chats = await app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => l.filter((c) => !c.app)));
  const chat = chats.find((c) => c.messages.some((m) => m.text === `fai ${nome}`));
  log(nome, 'archivio', chat.messages.map((m) => m.esiti).filter(Boolean));
  await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), chat.id);
  await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(chat.id)}`);
  await expect(page.locator('.dash-bubble-filo').first()).toBeVisible({ timeout: 8_000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `tests/.shots/2935-${nome}-f.png`, fullPage: true });
  log(nome, 'F riaperta', await info(page));
  await apriTesta(page);
  await apriNodi(page);
  await page.screenshot({ path: `tests/.shots/2935-${nome}-g.png`, fullPage: true });
  log(nome, 'G riaperta aperta', await info(page));
}

const SPIEGA = 'Creo nella cartella temporanea una sottocartella chiamata «archivio fotografie vacanze estate» dove potrai spostare le foto del viaggio, senza toccare nient\'altro.';
const LUNGHE = ['clienti-principali-della-ditta-individuale', 'anno-duemilaventisei-esercizio-fiscale', 'trimestre-quarto-ottobre-novembre-dicembre', 'fatture-emesse-e-ricevute-con-note-di-credito', 'documenti-da-archiviare-entro-fine-mese-corrente', 'copie-di-sicurezza'];

for (const [nome, lungo, l2] of [['conferma', false, true], ['lettura', false, false], ['conferma-lunga', true, true]]) {
  test(`esplora2: ${nome}`, async ({ app }) => {
    test.setTimeout(120_000);
    const dir = cartellaTemporanea('v2935-');
    try {
      const cmd = l2 ? `mkdir -p "${lungo ? join(dir, ...LUNGHE) : join(dir, 'archivio-fotografie-vacanze-estate-duemilaventisei-montagna-e-mare')}"` : `ls -la "${dir}"`;
      const sp = l2 ? SPIEGA : 'Guardo quali file ci sono nella cartella temporanea dove stanno le foto del viaggio, per dirti quanti sono e come si chiamano, senza cambiare niente.';
      await esplora(app, nome, sp, cmd, l2);
    } finally { await ripristina(app); togliCartella(dir); }
  });
}

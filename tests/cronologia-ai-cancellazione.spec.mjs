// #1259 — Cancellare una chat con 20 MB di Cronologia AI non ferma Filo: un'altra scheda che chiede qualcosa al
// processo principale mentre le copie della chat si tolgono riceve risposta entro 100 ms. A lavoro finito il testo
// della chat non resta in nessuna voce, e le voci che non la riguardavano sono intatte.

import { test, expect } from './fixtures/electron.mjs';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SEGRETO = 'Il referto della biopsia ZEBRA-1259 dice che la lesione è benigna, cosa devo fare adesso?';

test('cancellata una chat con 20 MB di Cronologia AI, un\'altra scheda riceve risposta entro 100 ms e il testo sparisce', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  const { chatId, cartella } = await app.evaluate(async (_e, segreto) => {
    const C = globalThis.SN_FILO_CHATS;
    const chat = await C.open({});
    await C.append(chat.id, [{ role: 'user', text: segreto }, { role: 'assistant', text: 'Ne parliamo con calma: ecco cosa chiedere al medico.' }]);
    // Richieste come quelle della chat: il filo intero della conversazione a ogni turno, qualche KB di pagina.
    const pagina = 'testo della pagina letta dal modello durante la conversazione '.repeat(175);
    const ora = new Date().toISOString();
    const voci = [];
    for (let i = 0; i < 2000; i++) {
      const tocca = i % 400 === 7;
      voci.push({
        id: `finta-${i}`, timestamp: ora, action: 'filo_chat', provider: 'openrouter', model: 'm',
        input: { threadMessages: [{ role: 'user', content: tocca ? segreto : `domanda qualunque ${i}` }], pageText: pagina },
        output: `risposta ${i}`, origin: 'filo:chat', costEur: 0.001,
      });
    }
    await globalThis.SN_HISTORY.importa(voci);
    return { chatId: chat.id, cartella: globalThis.SN_HISTORY.cartella() };
  }, SEGRETO);
  const byte = readdirSync(cartella).reduce((n, f) => n + statSync(join(cartella, f)).size, 0);
  expect(byte).toBeGreaterThan(20 * 1024 * 1024);

  const altra = await openTab('filo://history/history.html');
  await expect(altra.locator('.sn-history-item').first()).toBeVisible({ timeout: 30_000 });
  // L'altra scheda chiede al processo principale per tutta la durata della cancellazione, come un clic dopo l'altro.
  const attese = altra.evaluate(async () => {
    const { MSG } = window.SN_MSG;
    const tempi = [];
    const fine = performance.now() + 6000;
    while (performance.now() < fine) {
      const t = performance.now();
      await chrome.runtime.sendMessage({ type: MSG.GET_COSTS });
      tempi.push(performance.now() - t);
      await new Promise((r) => setTimeout(r, 15));
    }
    return tempi;
  });
  await new Promise((r) => setTimeout(r, 300));
  const tolta = app.evaluate(async (_e, id) => {
    const t = Date.now();
    await globalThis.SN_FILO_CHATS.remove(id);
    const elenco = Date.now() - t;
    await globalThis.SN_FILO_CHATS.copieDimenticate?.();
    return { elenco, tutto: Date.now() - t };
  }, chatId);
  const tempi = await attese;
  const { elenco, tutto } = await tolta;
  const peggiore = Math.max(...tempi);
  console.log(`[#1259] 20 MB: chat fuori dall'elenco in ${elenco} ms, copie tolte in ${tutto} ms; risposta più lenta dell'altra scheda ${Math.round(peggiore)} ms su ${tempi.length}`);
  expect(peggiore, `l'altra scheda ha aspettato ${Math.round(peggiore)} ms`).toBeLessThan(100);
  expect(tempi.length).toBeGreaterThan(50);

  const testo = readdirSync(cartella).map((f) => readFileSync(join(cartella, f), 'utf8')).join('\n');
  expect(testo).not.toContain('ZEBRA-1259');
  expect(testo).toContain('domanda qualunque 1999');
  const voci = await app.evaluate(() => globalThis.SN_HISTORY.list());
  expect(voci).toHaveLength(2000);
  expect(voci.find((v) => v.id === 'finta-7').input.threadMessages[0].content).toBe('[chat cancellata]');
  expect(voci.find((v) => v.id === 'finta-8').input.pageText.length).toBeGreaterThan(5000);
  expect(await app.evaluate((_e, id) => globalThis.SN_FILO_CHATS.get(id), chatId)).toBeNull();
});

// La ripulitura va in sottofondo: chi porta fuori la cronologia (esportazione, backup) deve aspettarla.
test('un\'esportazione chiesta subito dopo aver cancellato una chat non ne porta fuori il testo', async ({ app }) => {
  test.setTimeout(120_000);
  const fuori = await app.evaluate(async (_e, segreto) => {
    const C = globalThis.SN_FILO_CHATS;
    const chat = await C.open({});
    await C.append(chat.id, [{ role: 'user', text: segreto }, { role: 'assistant', text: 'Ne parliamo con calma.' }]);
    const pagina = 'testo della pagina letta dal modello durante la conversazione '.repeat(175);
    const ora = new Date().toISOString();
    const voci = [];
    for (let i = 0; i < 600; i++) {
      voci.push({ id: `esp-${i}`, timestamp: ora, action: 'filo_chat', model: 'm',
        input: { threadMessages: [{ role: 'user', content: i % 100 === 3 ? segreto : `domanda ${i}` }], pageText: pagina },
        output: `risposta ${i}`, costEur: 0.001 });
    }
    await globalThis.SN_HISTORY.importa(voci);
    await C.remove(chat.id);
    return JSON.stringify(await globalThis.SN_HISTORY.list());
  }, SEGRETO);
  expect(fuori).toContain('domanda 599');
  expect(fuori).not.toContain('ZEBRA-1259');
});

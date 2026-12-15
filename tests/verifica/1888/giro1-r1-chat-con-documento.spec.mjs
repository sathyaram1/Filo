// Verifica #1888 giro 1, rilievo 1: una chat che ha letto un documento lungo (un file intero, qualche centinaio di KB
// in un messaggio solo) porta quel testo in ogni sua voce di Cronologia AI. Cancellarla non deve fermare il main.

import { test, expect } from '../../fixtures/electron.mjs';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

test('r1 cancellata una chat che ha letto un documento lungo, il main non resta fermo oltre 100 ms e il testo sparisce', async ({ app }) => {
  test.setTimeout(240_000);
  const { cartella, chatId } = await app.evaluate(async () => {
    const C = globalThis.SN_FILO_CHATS;
    const chat = await C.open({});
    const msgs = [];
    for (let i = 0; i < 8; i++) msgs.push({ role: i % 2 ? 'assistant' : 'user', text: `Messaggio OMEGA${i}Z della chat sul contratto, con qualche parola in più per essere riconoscibile.` });
    await C.append(chat.id, msgs);
    // Il file letto in chat resta intero nel suo turno: ~300 KB in una stringa sola.
    const documento = 'Articolo del contratto di locazione con le sue clausole e le eccezioni previste. '.repeat(3800);
    const ora = new Date().toISOString();
    const voci = [];
    for (let i = 0; i < 500; i++) voci.push({ id: `f-${i}`, timestamp: ora, action: 'filo_chat', model: 'm', input: { userMessage: `domanda ${i}` }, output: `risposta ${i}`, costEur: 0.001 });
    for (let j = 0; j < msgs.length; j += 2) {
      voci.push({ id: `c-${j}`, timestamp: ora, action: 'filo_chat', model: 'm', input: {
        userMessage: msgs[j].text,
        threadMessages: [{ role: 'user', content: `${msgs[0].text}\n\n[file letto]\n${documento}` }, ...msgs.slice(1, j + 1).map((m) => ({ role: m.role, content: m.text }))],
      }, output: msgs[j + 1].text, costEur: 0.001 });
    }
    await globalThis.SN_HISTORY.importa(voci);
    return { cartella: globalThis.SN_HISTORY.cartella(), chatId: chat.id };
  });

  const esito = await app.evaluate(async (_e, id) => {
    let max = 0;
    let ultimo = performance.now();
    const h = setInterval(() => { const t = performance.now(); max = Math.max(max, t - ultimo - 5); ultimo = t; }, 5);
    const t0 = Date.now();
    await globalThis.SN_FILO_CHATS.remove(id);
    await globalThis.SN_FILO_CHATS.copieDimenticate();
    clearInterval(h);
    return { max: Math.round(max), tutto: Date.now() - t0 };
  }, chatId);
  console.log(`[verifica 1888 r1] copie tolte in ${esito.tutto} ms, main fermo al massimo ${esito.max} ms`);
  const testo = readdirSync(cartella).map((f) => readFileSync(join(cartella, f), 'utf8')).join('\n');
  expect(testo.match(/OMEGA\dZ/g) || []).toEqual([]);
  expect(esito.max, `il main è rimasto fermo ${esito.max} ms`).toBeLessThan(100);
});

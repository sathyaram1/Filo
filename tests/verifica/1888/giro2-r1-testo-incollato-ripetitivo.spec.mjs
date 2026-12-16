// Verifica #1888 giro 2, rilievo 1: una chat in cui l'utente ha incollato una tabella lunga che si ripete (righe uguali a
// cicli, come un CSV) porta quel testo nelle sue voci di Cronologia AI. Cancellarla non deve fermare il main.

import { test, expect } from '../../fixtures/electron.mjs';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

test('r1 cancellata una chat con una tabella incollata di 150 KB, il main non resta fermo oltre 100 ms e il testo sparisce', async ({ app }) => {
  test.setTimeout(240_000);
  const { cartella, chatId } = await app.evaluate(async () => {
    const C = globalThis.SN_FILO_CHATS;
    const chat = await C.open({});
    let tabella = 'nome;cognome;importo;nota TABELLA-ZETA\n';
    for (let i = 0; tabella.length < 150_000; i++) tabella += `Mario;Rossi;${(i % 7) * 10};rata\n`;
    const msgs = [
      { role: 'user', text: tabella },
      { role: 'assistant', text: 'Ecco il totale delle rate della tabella che mi hai incollato: 1.050 euro.' },
      { role: 'user', text: 'E quante righe hanno importo zero, nella tabella di prima?' },
      { role: 'assistant', text: 'Le righe con importo zero sono circa una su sette, in tutto poco più di cinquecento.' },
    ];
    await C.append(chat.id, msgs);
    const ora = new Date().toISOString();
    const voci = [];
    for (let i = 0; i < 300; i++) voci.push({ id: `f-${i}`, timestamp: ora, action: 'filo_chat', model: 'm', input: { userMessage: `domanda ${i}` }, output: `risposta ${i}`, costEur: 0.001 });
    for (let j = 0; j < msgs.length; j += 2) {
      voci.push({ id: `c-${j}`, timestamp: ora, action: 'filo_chat', model: 'm', input: {
        userMessage: msgs[j].text,
        threadMessages: msgs.slice(0, j + 1).map((m) => ({ role: m.role, content: m.text })),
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
  console.log(`[verifica 1888 giro 2 r1] copie tolte in ${esito.tutto} ms, main fermo al massimo ${esito.max} ms`);
  const testo = readdirSync(cartella).map((f) => readFileSync(join(cartella, f), 'utf8')).join('\n');
  expect(testo.includes('TABELLA-ZETA')).toBe(false);
  expect(esito.max, `il main è rimasto fermo ${esito.max} ms`).toBeLessThan(100);
});

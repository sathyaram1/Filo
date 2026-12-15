// Verifica #1888 giro 1: prove avversariali su cancellazione e dettaglio della Cronologia AI.

import { test, expect } from '../../fixtures/electron.mjs';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const PAROLE = 'albero fiume pietra nuvola vento sabbia lampada finestra strada campo ponte torre mare collina bosco prato neve fuoco ombra luce'.split(' ');
function frase(seme, n) {
  const out = [];
  let x = seme * 7919 + 13;
  for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) % 2147483648; out.push(PAROLE[x % PAROLE.length]); }
  return out.join(' ');
}

test('chat lunga: ogni turno porta il filo intero, la cancellazione non ferma il main e il testo sparisce', async ({ app }) => {
  test.setTimeout(240_000);
  const messaggi = Array.from({ length: 60 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: `KAPPA${i}X ${frase(i, 60)}` }));
  const { cartella, chatId } = await app.evaluate(async (_e, msgs) => {
    const C = globalThis.SN_FILO_CHATS;
    const chat = await C.open({});
    await C.append(chat.id, msgs);
    const pagina = 'testo della pagina letta dal modello durante la conversazione '.repeat(175);
    const grande = 'contenuto di un documento lungo allegato alla chat, '.repeat(2000);
    const ora = new Date().toISOString();
    const voci = [];
    for (let i = 0; i < 2000; i++) {
      voci.push({ id: `f-${i}`, timestamp: ora, action: 'filo_chat', model: 'm', input: { threadMessages: [{ role: 'user', content: `domanda qualunque ${i}` }], pageText: pagina }, output: `risposta ${i}`, costEur: 0.001 });
    }
    for (let j = 0; j < msgs.length; j += 2) {
      voci.push({ id: `c-${j}`, timestamp: ora, action: 'filo_chat', model: 'm', input: { threadMessages: msgs.slice(0, j + 1).map((m) => ({ role: m.role, content: m.text })), pageText: grande }, output: msgs[j + 1] ? msgs[j + 1].text : '', costEur: 0.001 });
    }
    await globalThis.SN_HISTORY.importa(voci);
    return { cartella: globalThis.SN_HISTORY.cartella(), chatId: chat.id };
  }, messaggi);

  const esito = await app.evaluate(async (_e, id) => {
    const lag = { max: 0, n: 0 };
    let ultimo = performance.now();
    const h = setInterval(() => { const t = performance.now(); lag.max = Math.max(lag.max, t - ultimo - 5); ultimo = t; lag.n++; }, 5);
    const t0 = Date.now();
    await globalThis.SN_FILO_CHATS.remove(id);
    const elenco = Date.now() - t0;
    await globalThis.SN_FILO_CHATS.copieDimenticate();
    const tutto = Date.now() - t0;
    clearInterval(h);
    return { elenco, tutto, lag };
  }, chatId);
  console.log(`[verifica 1888] chat lunga: elenco ${esito.elenco} ms, copie ${esito.tutto} ms, blocco massimo del main ${Math.round(esito.lag.max)} ms su ${esito.lag.n} battiti`);
  expect(esito.lag.max).toBeLessThan(100);
  const testo = readdirSync(cartella).map((f) => readFileSync(join(cartella, f), 'utf8')).join('\n');
  expect(testo.match(/KAPPA\d+X/g) || []).toEqual([]);
});

test('dettaglio di una voce vecchia (fuori dalle recenti) dopo rimozioni, ripuliture e compattazione', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  const SEL = `selezione-lunga ${frase(1, 200)}`;
  const FR = `Frase di contesto con ${SEL} dentro, e poi ${frase(2, 200)} fine.`;
  const { segnata } = await app.evaluate(async (_e, { sel, fr }) => {
    const H = globalThis.SN_HISTORY;
    const voci = [];
    for (let i = 0; i < 160; i++) {
      voci.push({ id: `v-${i}`, timestamp: new Date(Date.now() - (200 - i) * 1000).toISOString(), action: 'explain_selection', model: 'm',
        input: i === 120 ? { selection: sel, sentence: fr } : { selection: `parola ${i} ${'é'.repeat(i)}`, sentence: `frase ${i} 😀 ${'x'.repeat(i * 7)}` },
        output: `spiegazione ${i}`, costEur: 0.001 });
    }
    await H.importa(voci);
    await H.remove('v-130');
    await H.remove('v-40');
    for (let k = 0; k < 400; k++) await H.patch(`v-${k % 150 === 120 ? 121 : k % 150}`, { servedBy: `host-${k}` });
    await H.redigi((it) => (it.output === 'spiegazione 10' ? { ...it, output: 'cambiata molto più lunga di prima '.repeat(5) } : it));
    await new Promise((r) => setTimeout(r, 500));
    return { segnata: await H.dettaglio('v-120') };
  }, { sel: SEL, fr: FR });
  expect(segnata && segnata.turni[0].selezione).toBe(SEL);
  expect(segnata.turni[0].frase).toBe(FR);

  const page = await openTab('filo://history/history.html');
  await expect(page.locator('.sn-history-item').first()).toBeVisible({ timeout: 20_000 });
  await page.locator('#search').fill('spiegazione 120');
  await page.locator('.sn-history-item', { hasText: 'spiegazione 120' }).click();
  await expect(page.locator('#dettaglio .sn-history-frase')).toHaveText(FR, { timeout: 5000 });
  await expect(page.locator('#dettaglio .sn-history-frase mark')).toHaveText(SEL);
  // Le altre voci vecchie leggono ancora il loro testo.
  const altre = await app.evaluate(async () => {
    const out = [];
    for (const i of [0, 39, 41, 100, 129, 131, 159]) { const d = await globalThis.SN_HISTORY.dettaglio(`v-${i}`); out.push(d ? d.turni[0].frase.length : -1); }
    return out;
  });
  expect(altre).toEqual([0, 39, 41, 100, 129, 131, 159].map((i) => `frase ${i} 😀 ${'x'.repeat(i * 7)}`.length));
});

test('nell\'elenco si può ancora selezionare un pezzo di testo di una voce col mouse', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await app.evaluate(async () => {
    await globalThis.SN_HISTORY.append({ action: 'explain_selection', model: 'm', input: { selection: 'parola' }, output: 'Una risposta abbastanza lunga da selezionarne un pezzo col mouse trascinando.', costEur: 0.001 });
  });
  const page = await openTab('filo://history/history.html');
  const out = page.locator('.sn-history-item .sn-history-output').first();
  await expect(out).toBeVisible({ timeout: 20_000 });
  const b = await out.boundingBox();
  await page.mouse.move(b.x + 3, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.5, b.y + b.height / 2, { steps: 10 });
  await page.mouse.up();
  const sel = await page.evaluate(() => String(window.getSelection()));
  await page.screenshot({ path: 'tests/.shots/verifica-1888-selezione.png' });
  expect(sel.length).toBeGreaterThan(5);
});

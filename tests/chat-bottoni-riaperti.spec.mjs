// #1685.5 — riaperta, la chat ridisegna i bottoni che la risposta lasciava da cliccare con la stessa scelta della
// diretta («Annulla» della rinomina, il riquadro del colore; «Apri comunque» in siteBlock-chat.spec.mjs); un «Annulla»
// già usato non torna da premere; un no al pannello del riordino lo legge il modello, nella stessa scheda e dopo un
// riavvio. Modello finto.

import { test, expect } from './fixtures/electron.mjs';
import { writeFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { cartellaInCasa, togliCartella } from './helpers/percorsi.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from './helpers/chatFinta.mjs';
import { clickConfirm, confirmText } from './helpers/confirm.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';

const chatsDellaHome = (app) => app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => l.filter((c) => !c.app)));
const chatCon = async (app, testo) => (await chatsDellaHome(app)).find((c) => c.messages.some((m) => m.text === testo)) || null;
// La memoria del main come dopo un riavvio: al modello resta solo quello che l'archivio ha scritto su disco.
const dimenticaLaMemoria = (app, id) => app.evaluate((_e, c) => globalThis.SN_CONTESTO_FILO.dimentica(c), id);
async function riapri(app, page, id, testo) {
  await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), id);
  await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(id)}`);
  await expect(page.locator('.dash-bubble-user', { hasText: testo })).toBeVisible({ timeout: 8_000 });
}
const NO = 'NON fatta, l\'utente ha detto NO alla conferma (non riproporla da te: se ne riparla solo se lo chiede lui)';
// Tutto quello che il modello riceve fra un messaggio dell'utente e il suo prossimo.
function rispostaA(storia, testo) {
  const i = storia.findIndex((m) => m.role === 'user' && typeof m.content === 'string' && m.content.includes(testo));
  const dopo = [];
  for (const m of storia.slice(i + 1)) {
    if (m.role === 'user') break;
    dopo.push(typeof m.content === 'string' ? m.content : JSON.stringify(m.content || ''));
  }
  return dopo.join('\n');
}

async function rinominaDallaChat(app, page, dir) {
  await livelloAutonomia(app, 'conservativo');
  writeFileSync(join(dir, 'scan_00231.txt'), 'bolletta della luce marzo');
  await modelloFinto(app, [
    { text: 'Ecco.', toolCalls: [{ id: 'r1', name: 'RINOMINA_FILE', arguments: JSON.stringify({ percorsi: [join(dir, 'scan_00231.txt')], nome: 'Bolletta luce marzo' }) }] },
    { text: '' },
  ]);
  await chiedi(page, 'chiama quel file bolletta luce marzo');
  await expect.poll(() => confirmText(page), { timeout: 20_000 }).toContain('Bolletta luce marzo');
  await clickConfirm(page, 'ok');
  await expect(page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Annulla' })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  expect(readdirSync(dir)).toEqual(['Bolletta luce marzo.txt']);
  return chatCon(app, 'chiama quel file bolletta luce marzo');
}
const rimessiNellArchivio = async (app) => (await chatCon(app, 'chiama quel file bolletta luce marzo')).messages
  .flatMap((m) => m.esiti || []).some((v) => v.ridisegno && v.ridisegno.output && v.ridisegno.output.rimessi === true);

test('#1685.5 file rinominato dalla chat: riaperta, «Annulla» c\'è ancora e rimette il nome; premuto, non torna da premere', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-riaperti-');
  try {
    const page = await home(app);
    const chat = await rinominaDallaChat(app, page, dir);
    await dimenticaLaMemoria(app, chat.id);
    await riapri(app, page, chat.id, 'chiama quel file');
    const bolla = page.locator('.dash-bubble-filo').last();
    await expect(bolla.locator('.dash-activity-row', { hasText: 'Rinominato un file' }), 'la riga dice cosa rimette').toHaveCount(1);
    const annulla = bolla.locator('.dash-action-btn', { hasText: 'Annulla' });
    await expect(annulla, 'riaperta, il nome di prima si rimette dal suo bottone').toHaveCount(1, { timeout: 5_000 });
    await page.screenshot({ path: 'tests/.shots/chat-bottoni-riaperti-rinomina.png' });
    await annulla.click();
    await expect.poll(() => readdirSync(dir), { timeout: 10_000 }).toEqual(['scan_00231.txt']);
    await expect.poll(() => rimessiNellArchivio(app), { timeout: 8_000 }).toBe(true);
    await riapri(app, page, chat.id, 'chiama quel file');
    const ricevuta = page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Nomi di prima rimessi' });
    await expect(ricevuta, 'riaperta di nuovo, l\'Annulla usato non si ripreme').toBeDisabled({ timeout: 5_000 });
    await expect(page.locator('.dash-bubble-filo .dash-action-btn', { hasText: /^↺ Annulla$/ })).toHaveCount(0);
    expect((await chatCon(app, 'chiama quel file bolletta luce marzo')).messages, 'nessuna riga in più').toHaveLength(2);
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});

test('#1685.5 l\'«Annulla» premuto nella risposta in diretta: riaperta, la chat lo dice già usato', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-riaperti-');
  try {
    const page = await home(app);
    const chat = await rinominaDallaChat(app, page, dir);
    await page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Annulla' }).click();
    await expect.poll(() => readdirSync(dir), { timeout: 10_000 }).toEqual(['scan_00231.txt']);
    await expect.poll(() => rimessiNellArchivio(app), { timeout: 8_000 }).toBe(true);
    await dimenticaLaMemoria(app, chat.id);
    await riapri(app, page, chat.id, 'chiama quel file');
    await expect(page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Nomi di prima rimessi' })).toBeDisabled({ timeout: 5_000 });
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});

// #1685.8 — rinomina e cancellazione lasciate senza risposta: riaperta dopo un riavvio, l'OK al bottone fa quello che il
// popup mostra, perché l'elenco del popup resta con la conferma salvata.
async function lasciataInSospeso(app, page, chiamata, testo, nelPopup) {
  await livelloAutonomia(app, 'conservativo');
  await modelloFinto(app, [{ text: 'Te lo chiedo.', toolCalls: [chiamata] }, { text: '' }, { text: '' }]);
  await chiedi(page, testo);
  await expect.poll(() => confirmText(page), { timeout: 20_000 }).toContain(nelPopup);
  await expect.poll(async () => (await chatCon(app, testo))?.messages.flatMap((m) => m.esiti || []).map((v) => v.esito), { timeout: 8_000 })
    .toEqual(['chiesto']);
  const chat = await chatCon(app, testo);
  await dimenticaLaMemoria(app, chat.id);
  await riapri(app, page, chat.id, testo);
  const bottone = page.locator('.dash-bubble-filo .dash-action-btn-primary');
  await expect(bottone, 'riaperta, la conferma ha il suo bottone').toHaveCount(1, { timeout: 8_000 });
  await bottone.click();
  await expect.poll(() => confirmText(page), { timeout: 10_000 }).toContain(nelPopup);
  await clickConfirm(page, 'ok');
  return bottone;
}

test('#1685.8 rinomina lasciata in sospeso: riaperta dopo un riavvio, l\'OK al bottone rinomina il file e si annulla', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-sospesi-');
  try {
    const page = await home(app);
    writeFileSync(join(dir, 'scan_00231.txt'), 'bolletta della luce marzo');
    const chiamata = { id: 'r1', name: 'RINOMINA_FILE', arguments: JSON.stringify({ percorsi: [join(dir, 'scan_00231.txt')], nome: 'Bolletta luce marzo' }) };
    const bottone = await lasciataInSospeso(app, page, chiamata, 'chiama quel file bolletta luce marzo', 'Bolletta luce marzo');
    await expect.poll(() => readdirSync(dir), { timeout: 10_000 }).toEqual(['Bolletta luce marzo.txt']);
    await expect(bottone).toHaveText(/^✓/, { timeout: 10_000 });
    await expect(page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Annulla' }), 'e il nome di prima si rimette').toHaveCount(1);
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});

test('#1685.8 cancellazione lasciata in sospeso: riaperta dopo un riavvio, l\'OK al bottone sposta il file nel cestino', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-sospesi-');
  const nome = `vecchio ${Date.now()}.txt`;
  try {
    const page = await home(app);
    writeFileSync(join(dir, nome), 'da buttare');
    const chiamata = { id: 'e1', name: 'ELIMINA_FILE', arguments: JSON.stringify({ percorsi: [join(dir, nome)] }) };
    const bottone = await lasciataInSospeso(app, page, chiamata, 'butta via vecchio.txt', nome);
    await expect.poll(() => readdirSync(dir), { timeout: 10_000 }).toEqual([]);
    await expect(bottone).toHaveText(/^✓/, { timeout: 10_000 });
  } finally {
    await ripristina(app);
    togliCartella(dir);
    if (process.platform === 'linux') {
      const cestino = join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'Trash');
      rmSync(join(cestino, 'files', nome), { force: true, recursive: true });
      rmSync(join(cestino, 'info', `${nome}.trashinfo`), { force: true });
    }
  }
});

test('#1685.5 colore cambiato dalla chat: riaperta, il riquadro per scegliere il colore esatto c\'è ancora', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  try {
    await modelloFinto(app, [
      { text: 'Fatto.', toolCalls: [{ id: 'e1', name: 'IMPOSTA_ESTETICA', arguments: '{"token":"accent","valore":"#c0392b"}' }] },
      { text: '' },
    ]);
    await chiedi(page, 'fai il colore principale più rosso');
    await expect(page.locator('.dash-bubble-filo .sn-refine-trigger')).toHaveCount(1, { timeout: 10_000 });
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    const chat = await chatCon(app, 'fai il colore principale più rosso');
    await dimenticaLaMemoria(app, chat.id);
    await riapri(app, page, chat.id, 'fai il colore');
    await page.screenshot({ path: 'tests/.shots/chat-bottoni-riaperti-colore.png' });
    await expect(page.locator('.dash-bubble-filo .sn-refine-trigger'), 'riaperta, il colore si corregge ancora dal suo riquadro').toHaveCount(1, { timeout: 5_000 });
    await expect(page.locator('.dash-bubble-filo .dash-activity-row', { hasText: /colore/i })).toHaveCount(1);
  } finally {
    await ripristina(app);
  }
});

test('#1685.5 un no al pannello del riordino: il modello lo legge nella stessa scheda e dopo un riavvio, come un no al bottone', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  try {
    await livelloAutonomia(app, 'conservativo');
    await modelloFinto(app, [{ toolCalls: [{ id: 'i1', name: 'PULISCI_TAB', arguments: '{}' }] }, { text: 'Valuto le schede.' }, { text: 'Va bene.' }, { text: 'Certo.' }]);
    await chiedi(page, 'riordina le schede');
    const btn = page.locator('.dash-action-btn', { hasText: 'Riordina e archivia' });
    await expect(btn).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    await btn.click();
    await clickConfirm(page, 'cancel', { timeout: 10_000 });
    await expect.poll(async () => (await chatCon(app, 'riordina le schede')).messages.flatMap((m) => m.esiti || []).map((v) => v.motivo), { timeout: 8_000 })
      .toEqual(['detto no alla conferma']);
    await chiedi(page, 'lascia stare, che ore sono?');
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 10_000 }).toBe(3);
    // Il turno della proposta resta com'era, il no arriva in testa alla domanda dopo (#1562.1), come per il bottone.
    const domanda = (await chiamateAlModello(app))[2].filter((m) => m.role === 'user').at(-1);
    const nellaScheda = typeof domanda.content === 'string' ? domanda.content
      : domanda.content.map((p) => (p && typeof p.text === 'string' ? p.text : '')).join('\n');
    expect(nellaScheda, 'nella stessa scheda il modello sa del no').toMatch(/Dopo la tua risposta[\s\S]*NON fatta, l'utente ha detto NO alla conferma[\s\S]*Riordinare le schede/);
    expect(nellaScheda).toContain(NO);
    const chat = await chatCon(app, 'riordina le schede');
    await dimenticaLaMemoria(app, chat.id);
    await riapri(app, page, chat.id, 'riordina le schede');
    await chiedi(page, 'e quindi?');
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 10_000 }).toBe(4);
    const dalDisco = rispostaA((await chiamateAlModello(app))[3], 'riordina le schede');
    expect(dalDisco, 'dopo un riavvio, la stessa frase').toContain(NO);
  } finally {
    await ripristina(app);
  }
});

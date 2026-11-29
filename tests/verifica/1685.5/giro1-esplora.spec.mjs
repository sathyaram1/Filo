// #1685.5 giro 1 — verifica: cosa legge il modello dopo un «Annulla» premuto, la riga del pannello ancora da
// confermare in diretta e riaperta, il tasto del permesso nella chat riaperta.

import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa, togliCartella } from '../../helpers/percorsi.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText, CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const chatsDellaHome = (app) => app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => l.filter((c) => !c.app)));
const chatCon = async (app, testo) => (await chatsDellaHome(app)).find((c) => c.messages.some((m) => m.text === testo)) || null;
const dimenticaLaMemoria = (app, id) => app.evaluate((_e, c) => globalThis.SN_CONTESTO_FILO.dimentica(c), id);
async function riapri(app, page, id, testo) {
  await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), id);
  await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(id)}`);
  await expect(page.locator('.dash-bubble-user', { hasText: testo })).toBeVisible({ timeout: 8_000 });
}
function rispostaA(storia, testo) {
  const i = storia.findIndex((m) => m.role === 'user' && typeof m.content === 'string' && m.content.includes(testo));
  const dopo = [];
  for (const m of storia.slice(i + 1)) {
    if (m.role === 'user') break;
    dopo.push(typeof m.content === 'string' ? m.content : JSON.stringify(m.content || ''));
  }
  return dopo.join('\n');
}
const tutto = (storia) => storia.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content || ''))).join('\n');

test('rA annullata la rinomina col suo bottone, il modello non la legge come ancora fatta', async ({ app }) => {
  test.setTimeout(120_000);
  const dir = cartellaInCasa('filo-verifica-');
  try {
    const page = await home(app);
    await livelloAutonomia(app, 'conservativo');
    writeFileSync(join(dir, 'scan_00231.txt'), 'bolletta della luce marzo');
    await modelloFinto(app, [
      { text: 'Ecco.', toolCalls: [{ id: 'r1', name: 'RINOMINA_FILE', arguments: JSON.stringify({ percorsi: [join(dir, 'scan_00231.txt')], nome: 'Bolletta luce marzo' }) }] },
      { text: '' },
      { text: 'Si chiama così.' },
      { text: 'Si chiama così.' },
    ]);
    await chiedi(page, 'chiama quel file bolletta luce marzo');
    await expect.poll(() => confirmText(page), { timeout: 20_000 }).toContain('Bolletta luce marzo');
    await clickConfirm(page, 'ok');
    const annulla = page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Annulla' });
    await expect(annulla).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    await annulla.click();
    await expect.poll(() => readdirSync(dir), { timeout: 10_000 }).toEqual(['scan_00231.txt']);
    await page.waitForTimeout(1500);

    // Nella stessa scheda.
    let prima = (await chiamateAlModello(app)).length;
    await chiedi(page, 'come si chiama adesso quel file?');
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 15_000 }).toBeGreaterThan(prima);
    let ch = await chiamateAlModello(app);
    const scheda = rispostaA(ch[ch.length - 1], 'chiama quel file bolletta luce marzo') + '\n' + tutto(ch[ch.length - 1]).slice(-3000);
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });

    // Dopo un riavvio: resta quello che l'archivio ha scritto.
    const chat = await chatCon(app, 'chiama quel file bolletta luce marzo');
    await dimenticaLaMemoria(app, chat.id);
    await riapri(app, page, chat.id, 'chiama quel file');
    prima = (await chiamateAlModello(app)).length;
    await chiedi(page, 'e il nome di adesso qual è?');
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 15_000 }).toBeGreaterThan(prima);
    ch = await chiamateAlModello(app);
    const riletta = rispostaA(ch[ch.length - 1], 'chiama quel file bolletta luce marzo');
    console.log('SCHEDA>>>', scheda, '\nRILETTA>>>', riletta, '\nTUTTO>>>', tutto(ch[ch.length - 1]).split('\n').filter((l) => /scan_00231|Rinomin|rimess/i.test(l)).join('\n'));
    expect(riletta, 'riletta, il modello sa che il nome di prima è stato rimesso').toMatch(/rimess|annullat|nom[ei] di prima/i);
    expect(scheda, 'nella stessa scheda il modello sa che il nome di prima è stato rimesso').toMatch(/rimess|annullat|nom[ei] di prima/i);
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});

test('rB il pannello dell\'eliminazione dall\'archivio ancora da confermare: la stessa riga in diretta e riaperta', async ({ app }) => {
  const r = await app.evaluate(() => {
    const E = globalThis.SN_ESITO;
    const RA = globalThis.SN_RIGHE_ATTIVITA;
    const out = {};
    for (const [k, a] of Object.entries({
      archivio: { type: 'CANCELLA_ARCHIVIO', query: 'vecchie ricette', _executed: false, _domanda: 'chiede' },
      riordino: { type: 'PULISCI_TAB', _executed: false, _domanda: 'chiede' },
    })) {
      const voce = E.voceArchivio(JSON.parse(JSON.stringify(E.voceArchivio(a))));
      out[k] = { diretta: RA.riga(a).text, riaperta: E.rigaDellaVoce(voce).testo };
    }
    return out;
  });
  console.log(JSON.stringify(r));
  expect(r.archivio.riaperta, 'la riga della chat riaperta è quella del diario in diretta').toBe(r.archivio.diretta);
});

test('rD una rinomina ancora da confermare, confermata nella chat riaperta: «Annulla» c\'è, e premuto non torna da premere', async ({ app }) => {
  test.setTimeout(120_000);
  const dir = cartellaInCasa('filo-verifica-');
  try {
    const page = await home(app);
    await livelloAutonomia(app, 'conservativo');
    writeFileSync(join(dir, 'scan_00231.txt'), 'bolletta della luce marzo');
    await modelloFinto(app, [
      { text: 'Te lo chiedo.', toolCalls: [{ id: 'r1', name: 'RINOMINA_FILE', arguments: JSON.stringify({ percorsi: [join(dir, 'scan_00231.txt')], nome: 'Bolletta luce marzo' }) }] },
      { text: '' }, { text: '' }, { text: '' },
    ]);
    await chiedi(page, 'chiama quel file bolletta luce marzo');
    await expect.poll(() => confirmText(page), { timeout: 20_000 }).toContain('Bolletta luce marzo');
    await expect.poll(async () => (await chatCon(app, 'chiama quel file bolletta luce marzo'))?.messages.flatMap((m) => m.esiti || []).map((v) => v.esito), { timeout: 8_000 })
      .toEqual(['chiesto']);
    const chat = await chatCon(app, 'chiama quel file bolletta luce marzo');
    console.log('VOCE>>>', JSON.stringify(chat.messages.flatMap((m) => m.esiti || [])));
    await dimenticaLaMemoria(app, chat.id);
    await riapri(app, page, chat.id, 'chiama quel file');
    await page.waitForTimeout(1500);
    console.log('POPUP DOPO RIAPERTURA>>>', await page.locator(CONFIRM_HOST).count());
    // Il popup della risposta di prima, se è ancora aperto, si lascia: si conferma dal bottone ridisegnato.
    const btn = page.locator('.dash-bubble-filo .dash-action-btn-primary').last();
    await expect(btn).toBeVisible({ timeout: 8_000 });
    await btn.click();
    await expect.poll(() => confirmText(page), { timeout: 10_000 }).toContain('Bolletta luce marzo');
    console.log('POPUP>>>', await confirmText(page));
    await clickConfirm(page, 'ok');
    await page.waitForTimeout(3000);
    console.log('BOLLA>>>', await page.locator('.dash-bubble-filo').last().innerText(), readdirSync(dir));
    await expect.poll(() => readdirSync(dir), { timeout: 10_000 }).toEqual(['Bolletta luce marzo.txt']);
    const annulla = page.locator('.dash-bubble-filo .dash-action-btn', { hasText: /^↺ Annulla$/ });
    await expect(annulla, 'confermata nella chat riaperta, il nome di prima si rimette dal suo bottone').toHaveCount(1, { timeout: 8_000 });
    await page.waitForTimeout(1500);
    await riapri(app, page, chat.id, 'chiama quel file');
    await expect(page.locator('.dash-bubble-filo .dash-action-btn', { hasText: /^↺ Annulla$/ }), 'riaperta ancora, l\'Annulla c\'è').toHaveCount(1, { timeout: 8_000 });
    await page.locator('.dash-bubble-filo .dash-action-btn', { hasText: /^↺ Annulla$/ }).click();
    await expect.poll(() => readdirSync(dir), { timeout: 10_000 }).toEqual(['scan_00231.txt']);
    await page.waitForTimeout(1500);
    await riapri(app, page, chat.id, 'chiama quel file');
    await page.screenshot({ path: 'tests/.shots/verifica-1685-5-rinomina-confermata-riaperta.png' });
    await expect(page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Nomi di prima rimessi' })).toBeDisabled({ timeout: 8_000 });
    await expect(page.locator('.dash-bubble-filo .dash-action-btn', { hasText: /^↺ Annulla$/ })).toHaveCount(0);
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});

test('rC il tasto del permesso mancante torna nella chat riaperta', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  const id = await app.evaluate(async () => {
    const E = globalThis.SN_ESITO;
    const voce = E.voceArchivio({ type: 'BLUETOOTH', acceso: true, _executed: false,
      _output: { ok: false, apri: 'win-bluetooth', frase: 'Serve il permesso del Bluetooth', dove: 'Impostazioni › Bluetooth' } });
    const c = await globalThis.SN_FILO_CHATS.append('chat-permesso', [
      { role: 'user', text: 'accendi il bluetooth' },
      { role: 'assistant', text: 'Non ci riesco da qui.', actions: ['BLUETOOTH'], esiti: [voce] },
    ]);
    return c && c.id;
  });
  await riapri(app, page, id, 'accendi il bluetooth');
  const bolla = page.locator('.dash-bubble-filo').last();
  await page.screenshot({ path: 'tests/.shots/verifica-1685-5-permesso.png' });
  await expect(bolla.locator('.dash-action-btn', { hasText: 'Apri le impostazioni' })).toHaveCount(1);
});

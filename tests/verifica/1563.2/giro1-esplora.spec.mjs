// Esplorazione del giro 1 (si cancella prima della critica).
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText } from '../../helpers/confirm.mjs';

const QUADERNO = 'filo://quaderno/quaderno.html';
const semina = (app, cose) => app.evaluate(async (_e, cose) => {
  const C = globalThis.SN_COMPATTAZIONE;
  const alle = (g, h) => { const d = new Date(); d.setDate(d.getDate() - g); d.setHours(h, 0, 0, 0); return d.getTime(); };
  for (const [i, c] of cose.entries()) {
    const chat = `diario-${i}`;
    await globalThis.SN_FILO_CHATS.append(chat, { role: 'user', text: c.testo, ts: new Date(alle(c.giorniFa, c.h)).toISOString() });
    await globalThis.SN_FILO_CHATS.append(chat, { role: 'filo', text: 'Va bene.', ts: new Date(alle(c.giorniFa, c.h) + 4000).toISOString() });
  }
  C._dip.chiama = async ({ messages, motivo }) => {
    const t = messages[1].content;
    if (motivo === 'giorni') {
      const [, g, m] = t.match(/^GIORNO: (\d+)\/(\d+)/);
      return `${g}/${m}: ${t.split('\n').filter((r) => r.startsWith('- ')).map((r) => r.replace(/^- (\d+:\d+ )?/, '')).join(', ')}`;
    }
    const ore = [];
    for (const pezzo of t.split(/^(?=\[\d+\])/m)) {
      const n = Number((pezzo.match(/^\[(\d+)\]/) || [])[1]);
      for (const c of cose) if (n && pezzo.includes(c.testo)) ore.push({ testo: `${String(c.h).padStart(2, '0')}:00 ${c.riga}`, righe: [n] });
    }
    return JSON.stringify({ ore, memorie: [] });
  };
  const tetti = { giorni: 60, token: 100000, soglia: 70000, cache: '1h' };
  const r = await C.compatta({ incognito: false, motivo: 'prova', ora: Date.now() + 26 * 3600e3, tetti, forza: true });
  if (!r.fatto) throw new Error(r.motivo);
  await C.riassumiGiorni({});
}, cose);
const DIARIO = [
  { giorniFa: 2, h: 10, testo: 'scrivo la mail al relatore', riga: 'scritta la mail al relatore' },
  { giorniFa: 2, h: 15, testo: 'prenota il volo per Lisbona', riga: 'prenotato il volo per Lisbona' },
  { giorniFa: 1, h: 15, testo: 'mail al padrone di casa', riga: 'mail al padrone di casa' },
  { giorniFa: 0, h: 0, testo: 'porto Pepe dal veterinario', riga: 'portato Pepe dal veterinario' },
];
const riga = (page, t) => page.locator('.qd-riga', { hasText: t });
const dai = (r) => JSON.stringify(r);

test('A aspetto con memoria e diario', async ({ app, openTab }) => {
  test.setTimeout(120000);
  await semina(app, [...DIARIO, ...Array.from({ length: 16 }, (_, i) => ({ giorniFa: i + 3, h: 9, testo: `cosa numero ${i}.`, riga: `tesi capitolo ${i}, mail al relatore, ricetta della carbonara senza guanciale, cercato un volo per Lisbona a gennaio` }))]);
  await app.evaluate(async () => {
    await globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: '- Si chiama Marta e studia architettura\n- Ha un cane di nome Pepe', PREFERENZE: '- Preferisce risposte corte\n- Vuole le ricette senza lattosio', TESI: '- La tesi parla dei mercati coperti\n- Il relatore e il professor Bianchi' });
  });
  const page = await openTab(QUADERNO);
  await expect(riga(page, 'Pepe dal')).toHaveCount(1);
  for (const tema of ['light', 'dark']) {
    await app.evaluate((_e, t) => globalThis.SN_STORAGE.updateSettings({ theme: t }), tema);
    await page.reload();
    await expect(riga(page, 'Pepe dal')).toHaveCount(1);
    await page.screenshot({ path: `tests/.shots/v-diario-${tema}.png` });
  }
});

test('B secondo messaggio, corretta e cancellata per sempre', async ({ app, openTab }) => {
  test.setTimeout(150000);
  const casa = await home(app);
  await semina(app, DIARIO);
  await modelloFinto(app, [{ text: 'Uno.' }, { text: 'Due.' }, { text: 'Tre.' }, { text: 'Quattro.' }]);
  await chiedi(casa, 'ciao');
  await expect(casa.locator('.dash-bubble').filter({ hasText: 'Uno.' })).toBeVisible({ timeout: 15000 });
  const page = await openTab(QUADERNO);
  await riga(page, 'Pepe').locator('.qd-tasto[title="Correggi"]').click();
  await page.locator('.qd-campo').fill('portato Pepe a fare il vaccino segreto');
  await page.locator('.qd-campo').press('Enter');
  await expect(riga(page, 'vaccino segreto')).toHaveCount(1);
  const pc = async (testo, r) => { await casa.evaluate(() => {}); await chiedi(casa, testo); await expect(casa.locator('.dash-bubble').filter({ hasText: r })).toBeVisible({ timeout: 15000 }); };
  await app.evaluate(() => { const { BrowserWindow } = process.mainModule ? process.mainModule.require('electron') : {}; });
  await pc('secondo', 'Due.');
  let c = dai((await chiamateAlModello(app)).at(-1));
  console.log('B2 vecchio?', c.includes('Pepe dal veterinario'), 'nuovo?', (c.match(/vaccino segreto/g) || []).length);
  await riga(page, 'vaccino segreto').locator('.qd-tasto.qd-via').click({ force: true });
  await page.locator('.qd-nascoste summary').click();
  const n = page.locator('[data-gruppo="nascoste"] .qd-riga', { hasText: 'vaccino' });
  await pc('terzo', 'Tre.');
  c = dai((await chiamateAlModello(app)).at(-1));
  console.log('B3 dopo togli, vaccino:', (c.match(/.{120}vaccino segreto.{60}/g) || []));
  await n.hover();
  await n.locator('.qd-tasto[title="Cancella per sempre"]').click();
  await expect.poll(() => confirmText(page)).toContain('vaccino');
  await clickConfirm(page, 'ok');
  await expect(page.locator('#esito')).toContainText('Cancellata per sempre');
  await pc('quarto', 'Quattro.');
  c = dai((await chiamateAlModello(app)).at(-1));
  console.log('B4 dopo per sempre, vaccino:', (c.match(/.{160}vaccino segreto.{60}/g) || []));
  const acc = await app.evaluate(async () => JSON.stringify(await globalThis.SN_IL_FILO.accaduti({ da: new Date(Date.now() - 864e5).toISOString() }, { incognito: false })));
  console.log('B5 accaduti:', acc.slice(0, 1500));
  await ripristina(app);
});

test('B-memoria stesso giro sulla memoria', async ({ app, openTab }) => {
  test.setTimeout(150000);
  const casa = await home(app);
  await app.evaluate(async () => { await globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: '- Ha un cane di nome Pepe' }); });
  await modelloFinto(app, [{ text: 'Uno.' }, { text: 'Due.' }, { text: 'Tre.' }]);
  await chiedi(casa, 'ciao');
  await expect(casa.locator('.dash-bubble').filter({ hasText: 'Uno.' })).toBeVisible({ timeout: 15000 });
  const page = await openTab(QUADERNO);
  await riga(page, 'Pepe').locator('.qd-tasto[title="Correggi"]').click();
  await page.locator('.qd-campo').fill('Ha un gatto col vaccino segreto');
  await page.locator('.qd-campo').press('Enter');
  await expect(riga(page, 'vaccino segreto')).toHaveCount(1);
  await chiedi(casa, 'secondo');
  await expect(casa.locator('.dash-bubble').filter({ hasText: 'Due.' })).toBeVisible({ timeout: 15000 });
  await riga(page, 'vaccino segreto').locator('.qd-tasto.qd-via').click({ force: true });
  await page.locator('.qd-nascoste summary').click();
  const n = page.locator('[data-gruppo="nascoste"] .qd-riga', { hasText: 'vaccino' });
  await n.hover();
  await n.locator('.qd-tasto[title="Cancella per sempre"]').click();
  await expect.poll(() => confirmText(page)).toContain('vaccino');
  await clickConfirm(page, 'ok');
  await expect(page.locator('#esito')).toContainText('Cancellata per sempre');
  await chiedi(casa, 'terzo');
  await expect(casa.locator('.dash-bubble').filter({ hasText: 'Tre.' })).toBeVisible({ timeout: 15000 });
  const c = dai((await chiamateAlModello(app)).at(-1));
  console.log('M dopo per sempre, vaccino:', (c.match(/.{160}vaccino segreto.{60}/g) || []));
  await ripristina(app);
});

test('C dimentica in chat con parola comune', async ({ app }) => {
  test.setTimeout(120000);
  const casa = await home(app);
  await semina(app, DIARIO);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'd1', name: 'memoria', arguments: JSON.stringify({ azione: 'dimentica', testo: 'mail' }) }] }, { text: 'Tolta.' },
    { toolCalls: [{ id: 'd2', name: 'memoria', arguments: JSON.stringify({ azione: 'dimentica', testo: 'Pepe', per_sempre: true }) }] }, { text: 'Via.' },
  ]);
  await chiedi(casa, 'dimentica della mail');
  await expect(casa.locator('.dash-bubble').filter({ hasText: 'Tolta.' })).toBeVisible({ timeout: 15000 });
  console.log('C sezione:', await app.evaluate(() => globalThis.SN_COMPATTAZIONE.sezione(false)));
  console.log('C esito:', dai((await chiamateAlModello(app)).at(-1).slice(-2)));
  await casa.screenshot({ path: 'tests/.shots/v-diario-chat.png' });
  await chiedi(casa, 'dimentica Pepe per sempre');
  await expect.poll(() => confirmText(casa), { timeout: 15000 }).toContain('Pepe');
  console.log('C popup:', await confirmText(casa));
  await clickConfirm(casa, 'ok');
  await expect.poll(() => app.evaluate(() => globalThis.SN_COMPATTAZIONE.sezione(false)), { timeout: 10000 }).not.toContain('Pepe');
  await expect(casa.locator('.dash-bubble').filter({ hasText: 'Via.' })).toBeVisible({ timeout: 15000 });
  console.log('C stato:', await app.evaluate(async () => JSON.stringify((await globalThis.SN_COMPATTAZIONE.carica()).nascoste.map((n) => n.testo))));
  await ripristina(app);
});

test('D testa della riga', async ({ app }) => {
  const r = await app.evaluate(() => {
    const L = globalThis.SN_FILO_COMPATTAZIONE;
    return [['20:24 cena al bar', '12.50 euro spesi al bar'], ['9/10: tesi', '10:30 chiamato il medico'], ['20:24 torta', '3/4 della torta finiti'], ['9/10: tesi', 'niente tesi']].map(([a, b]) => L.conTesta(a, b));
  });
  console.log('D', r);
});

test('E tempi con tanti giorni', async ({ app, openTab }) => {
  test.setTimeout(240000);
  await app.evaluate(async () => {
    const C = globalThis.SN_COMPATTAZIONE;
    const s = await C.carica();
    const t0 = Date.now() - 300 * 864e5;
    for (let g = 0; g < 300; g++) {
      const fonti = [];
      for (let k = 0; k < 4; k++) {
        const chat = `c${g}-${k}`;
        const ts = new Date(t0 + g * 864e5 + k * 3600e3).toISOString();
        await globalThis.SN_FILO_CHATS.append(chat, { role: 'user', text: `domanda ${g} ${k}`, ts });
        fonti.push(`${chat}|${ts}`);
      }
      const d = C && globalThis.SN_FILO_COMPATTAZIONE.giornoDi(t0 + g * 864e5);
      s.giorni.push({ id: `g${g}`, giorno: d, testo: `${d}: cose del giorno ${g}`, ore: [], fonti });
    }
    s.da = new Date(t0 - 1000).toISOString(); s.a = new Date().toISOString();
  });
  const t = Date.now();
  await app.evaluate(async () => { await globalThis.SN_COMPATTAZIONE.diario(); });
  console.log('E diario() ms', Date.now() - t);
  const page = await openTab(QUADERNO);
  await expect(page.locator('.qd-riga').first()).toBeVisible({ timeout: 60000 });
  const t1 = Date.now();
  await page.locator('.qd-riga').first().locator('.qd-via').click({ force: true });
  await expect(page.locator('#esito')).toContainText('Tolta');
  await expect(page.locator('.qd-riga', { hasText: 'giorno 299' }).first()).toBeHidden({ timeout: 60000 });
  console.log('E togli ms', Date.now() - t1);
  await page.screenshot({ path: 'tests/.shots/v-diario-300.png' });
});

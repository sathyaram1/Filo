// Giro 1 di #3918: il diario svuotato, corretto e cancellato nelle condizioni che si incrociano.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText, fillConfirmInput, scrollConfirmToEnd } from '../../helpers/confirm.mjs';

// `cose`: [{ giorniFa, h, chat, testo, riga }]. `giorni: false` lascia i giorni passati ancora da riassumere.
const semina = (app, cose, { giorni = true } = {}) => app.evaluate(async (_e, { cose, giorni }) => {
  const C = globalThis.SN_COMPATTAZIONE;
  const alle = (g, h) => { const d = new Date(); d.setDate(d.getDate() - g); d.setHours(h, 0, 0, 0); return d.getTime(); };
  for (const [i, c] of cose.entries()) {
    const chat = c.chat || `diario-${i}`;
    await globalThis.SN_FILO_CHATS.append(chat, { role: 'user', text: c.testo, ts: new Date(alle(c.giorniFa, c.h)).toISOString() });
    await globalThis.SN_FILO_CHATS.append(chat, { role: 'filo', text: 'Va bene.', ts: new Date(alle(c.giorniFa, c.h) + 4000).toISOString() });
  }
  globalThis.__v = { chiamate: [] };
  C._dip.chiama = async ({ messages, motivo }) => {
    const t = messages[1].content;
    globalThis.__v.chiamate.push({ motivo, t });
    if (globalThis.__v.ferma) await globalThis.__v.ferma(motivo, t);
    if (motivo === 'giorni') {
      const [, g, m] = t.match(/^GIORNO: (\d+)\/(\d+)/);
      const righe = t.split('\n').filter((r) => r.startsWith('- ')).map((r) => r.replace(/^- (\d+:\d+ )?/, ''));
      return righe.length ? `${g}/${m}: ${righe.join(', ')}` : `${g}/${m}: nessuna attività registrata`;
    }
    if (motivo === 'correzione') {
      if (globalThis.__v.senzaRete) throw new Error('senza rete');
      return JSON.stringify({ ore: [...t.matchAll(/^\[(\d+)\] (.*)$/gm)]
        .map(([, n, r]) => ({ n: Number(n), testo: r.replace('al relatore', 'alla segreteria').replace('Lisbona', 'Porto') })) });
    }
    const ore = [];
    for (const pezzo of t.split(/^(?=\[\d+\])/m)) {
      const n = Number((pezzo.match(/^\[(\d+)\]/) || [])[1]);
      for (const c of cose) if (n && pezzo.includes(c.testo)) ore.push({ testo: `${String(c.h).padStart(2, '0')}:00 ${c.riga}`, righe: [n] });
    }
    return JSON.stringify({ ore, memorie: [] });
  };
  const tetti = { giorni: 60, token: 100000, soglia: 70000, cache: '1h' };
  const r = await C.compatta({ incognito: false, motivo: 'prova', ora: Date.now() + 26 * 60 * 60 * 1000, tetti, forza: true });
  if (!r.fatto) throw new Error(`compattazione non fatta: ${r.motivo}`);
  if (giorni) await C.riassumiGiorni({});
}, { cose, giorni });

const DIARIO = [
  { giorniFa: 2, h: 10, chat: 'mail', testo: 'scrivo la mail al relatore', riga: 'scritta la mail al relatore' },
  { giorniFa: 2, h: 15, chat: 'volo', testo: 'prenota il volo per Lisbona', riga: 'prenotato il volo per Lisbona' },
  { giorniFa: 1, h: 9, chat: 'cane', testo: 'porto Pepe dal veterinario', riga: 'portato Pepe dal veterinario' },
];
const sezione = (app) => app.evaluate(() => globalThis.SN_COMPATTAZIONE.sezione(false));
const usa = (azione, resto = {}) => ({ toolCalls: [{ id: `m${JSON.stringify(resto).length}`, name: 'memoria', arguments: JSON.stringify({ azione, ...resto }) }] });

test('A svuotato mentre il giro dei giorni ne ha ancora altri da riassumere: il diario resta vuoto', async ({ app }) => {
  test.setTimeout(90_000);
  await home(app);
  await semina(app, DIARIO, { giorni: false });
  await app.evaluate(async () => {
    const C = globalThis.SN_COMPATTAZIONE;
    let libera;
    const fermo = new Promise((r) => { libera = r; });
    let entrato;
    const dentro = new Promise((r) => { entrato = r; });
    globalThis.__v.ferma = async (motivo) => { if (motivo === 'giorni') { entrato(); await fermo; } };
    const giro = C.riassumiGiorni({});
    await dentro;
    await C.svuota({});
    libera();
    await giro;
  });
  const quante = await app.evaluate(() => globalThis.__v.chiamate.filter((c) => c.motivo === 'giorni').map((c) => c.t));
  console.log('CHIAMATE GIORNI', JSON.stringify(quante));
  expect(await sezione(app)).toBe('');
});

test('B corretto un giorno senza rete, cancellata una conversazione: dove va il resto', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await home(app);
  await semina(app, DIARIO);
  const page = await openTab('filo://quaderno/quaderno.html');
  await app.evaluate(async () => {
    globalThis.__v.senzaRete = true;
    const C = globalThis.SN_COMPATTAZIONE;
    const g = (await C.diario()).giorni.find((x) => /Lisbona/.test(x.testo));
    await C.correggiRiga(g.id, 'mail alla segreteria, volo per Porto');
    await new Promise((r) => setTimeout(r, 300));
    await globalThis.SN_FILO_CHATS.remove('mail');
  });
  await expect(page.locator('.qd-gruppo[data-gruppo="nascoste"] .qd-riga')).toHaveCount(1);
  await page.locator('.qd-gruppo[data-gruppo="nascoste"] summary').click();
  await page.screenshot({ path: 'tests/.shots/v3918-b.png' });
  console.log('SEZIONE B', await sezione(app));
  console.log('NASCOSTE B', await app.evaluate(async () => JSON.stringify((await globalThis.SN_COMPATTAZIONE.diario()).nascoste.map((n) => n.testo))));
});

test('C «cancella tutto»: riquadro nei due temi, quaderno aperto che si svuota, conversazione che va avanti', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const casa = await home(app);
  await semina(app, DIARIO);
  await app.evaluate(() => globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: '- Vive a Roma', PREFERENZE: '- Risposte brevi' }));
  const quaderno = await openTab('filo://quaderno/quaderno.html');
  await expect(quaderno.locator('.qd-riga')).toHaveCount(4);
  try {
    for (const tema of ['light', 'dark']) {
      await app.evaluate((_e, t) => globalThis.SN_STORAGE.updateSettings({ theme: t }), tema);
      await modelloFinto(app, [usa('cancella_tutto'), { text: 'Aspetto.' }]);
      await chiedi(casa, `cancella tutto quello che sai di me (${tema})`);
      await casa.locator('.dash-action-btn', { hasText: 'Eliminare DEFINITIVAMENTE' }).last().click({ timeout: 15_000 });
      await expect.poll(() => confirmText(casa)).toContain('diario delle tue giornate');
      await casa.screenshot({ path: `tests/.shots/v3918-svuota-${tema}.png` });
      if (tema === 'light') {
        await clickConfirm(casa, 'cancel');
        await expect(quaderno.locator('.qd-riga'), 'un no non tocca niente').toHaveCount(4);
        await ripristina(app);
      }
    }
    const t0 = Date.now();
    await fillConfirmInput(casa, 'conferma');
    await scrollConfirmToEnd(casa);
    await clickConfirm(casa, 'danger');
    await expect(quaderno.locator('.qd-riga')).toHaveCount(0, { timeout: 15_000 });
    console.log('MS PER SVUOTARE', Date.now() - t0);
    await casa.screenshot({ path: 'tests/.shots/v3918-svuotata.png' });
    await quaderno.screenshot({ path: 'tests/.shots/v3918-quaderno-vuoto.png' });
    await ripristina(app);
    await modelloFinto(app, [{ text: 'Eccomi qui.' }]);
    await chiedi(casa, 'cosa sai della mail e del volo?');
    await expect(casa.locator('.dash-bubble').filter({ hasText: 'Eccomi qui.' })).toBeVisible({ timeout: 15_000 });
    const r = JSON.stringify((await chiamateAlModello(app)).at(-1));
    for (const p of ['scritta la mail', 'prenotato il volo', 'portato Pepe', 'Vive a Roma', 'Risposte brevi']) expect(r, p).not.toContain(p);
    for (const p of ['scrivo la mail al relatore', 'prenota il volo per Lisbona']) console.log('GREZZO DAVANTI', p, r.includes(p));
    const i = r.indexOf('scrivo la mail al relatore');
    if (i >= 0) console.log(r.slice(Math.max(0, i - 600), i + 200));
    // Il diario ricomincia da capo dalle cose dette dopo.
    const dopo = await app.evaluate(async () => {
      const C = globalThis.SN_COMPATTAZIONE;
      C._dip.chiama = async ({ messages }) => { globalThis.__v.ultima = messages[1].content; return JSON.stringify({ ore: [{ testo: '10:00 chiesto della mail', righe: [1] }], memorie: [] }); };
      const x = await C.compatta({ incognito: false, motivo: 'prova', ora: Date.now() + 26 * 60 * 60 * 1000, tetti: { giorni: 60, token: 100000, soglia: 70000, cache: '1h' }, forza: true });
      return { fatto: x.fatto, vista: globalThis.__v.ultima, sez: await C.sezione(false) };
    });
    console.log('DOPO', JSON.stringify(dopo).slice(0, 1800));
    expect(dopo.fatto).toBe(true);
    expect(dopo.vista).not.toMatch(/relatore|Lisbona|Pepe|Vive a Roma/);
  } finally { await ripristina(app); }
});

test('D corretto un giorno aggiungendo una cosa, cancellata una conversazione: l\'aggiunta', async ({ app }) => {
  test.setTimeout(90_000);
  await home(app);
  await semina(app, DIARIO);
  await app.evaluate(async () => {
    const C = globalThis.SN_COMPATTAZIONE;
    const g = (await C.diario()).giorni.find((x) => /Lisbona/.test(x.testo));
    await C.correggiRiga(g.id, 'mail alla segreteria, volo per Porto, cena con Anna');
    await C.riassumiGiorni({});
    await globalThis.SN_FILO_CHATS.remove('mail');
    await C.riassumiGiorni({});
  });
  console.log('SEZIONE D', await sezione(app));
});

test('E incognito: svuotare di là non tocca il diario di sempre', async ({ app }) => {
  test.setTimeout(90_000);
  await home(app);
  await semina(app, DIARIO);
  await app.evaluate(async () => { await globalThis.SN_COMPATTAZIONE.svuota({ incognito: true }); });
  expect(await sezione(app)).toContain('Lisbona');
});

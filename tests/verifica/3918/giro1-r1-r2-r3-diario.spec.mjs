// Giro 1 di #3918: il diario svuotato, corretto e cancellato nelle condizioni che si incrociano.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText, fillConfirmInput, scrollConfirmToEnd } from '../../helpers/confirm.mjs';

const TETTI = { giorni: 60, token: 100000, soglia: 70000, cache: '1h' };

// `cose`: [{ giorniFa, h, chat, testo, riga }]. `giorni: false` lascia i giorni passati ancora da riassumere.
// Le ore di un giorno corretto il modello finto le riscrive come Haiku 4.5 (provato col prompt vero): quello che l'utente
// ha aggiunto e nessun'ora dice non lo riporta, e di una cosa tolta lascia la sola ora («12:00»).
const semina = (app, cose, { giorni = true } = {}) => app.evaluate(async (_e, { cose, giorni, tetti }) => {
  const C = globalThis.SN_COMPATTAZIONE;
  const alle = (g, h) => { const d = new Date(); d.setDate(d.getDate() - g); d.setHours(h, 0, 0, 0); return d.getTime(); };
  for (const c of cose) {
    await globalThis.SN_FILO_CHATS.append(c.chat, { role: 'user', text: c.testo, ts: new Date(alle(c.giorniFa, c.h)).toISOString() });
    await globalThis.SN_FILO_CHATS.append(c.chat, { role: 'filo', text: 'Va bene.', ts: new Date(alle(c.giorniFa, c.h) + 4000).toISOString() });
  }
  globalThis.__v = {};
  C._dip.chiama = async ({ messages, motivo }) => {
    const t = messages[1].content;
    if (motivo === 'giorni') {
      if (globalThis.__v.ferma) await globalThis.__v.ferma();
      const [, g, m] = t.match(/^GIORNO: (\d+)\/(\d+)/);
      const righe = t.split('\n').filter((r) => r.startsWith('- ')).map((r) => r.replace(/^- (\d+:\d+ ?)?/, ''));
      return righe.length ? `${g}/${m}: ${righe.join(', ')}` : `${g}/${m}: nessuna attività registrata`;
    }
    if (motivo === 'correzione') {
      if (globalThis.__v.senzaRete) throw new Error('senza rete');
      const sua = t.split('RIGA DELL\'UTENTE:')[1].split('ORE:')[0];
      return JSON.stringify({ ore: [...t.matchAll(/^\[(\d+)\] (.*)$/gm)].map(([, n, r]) => ({
        n: Number(n), testo: /medico/.test(r) && !/medico/.test(sua) ? r.slice(0, 5) : r.replace('al relatore', 'alla segreteria').replace('Lisbona', 'Porto'),
      })) });
    }
    const ore = [];
    for (const pezzo of t.split(/^(?=\[\d+\])/m)) {
      const n = Number((pezzo.match(/^\[(\d+)\]/) || [])[1]);
      for (const c of cose) if (n && pezzo.includes(c.testo)) ore.push({ testo: `${String(c.h).padStart(2, '0')}:00 ${c.riga}`, righe: [n] });
    }
    return JSON.stringify({ ore, memorie: [] });
  };
  const r = await C.compatta({ incognito: false, motivo: 'prova', ora: Date.now() + 26 * 60 * 60 * 1000, tetti, forza: true });
  if (!r.fatto) throw new Error(`compattazione non fatta: ${r.motivo}`);
  if (giorni) await C.riassumiGiorni({});
}, { cose, giorni, tetti: TETTI });

const DIARIO = [
  { giorniFa: 2, h: 10, chat: 'mail', testo: 'scrivo la mail al relatore', riga: 'scritta la mail al relatore' },
  { giorniFa: 2, h: 15, chat: 'volo', testo: 'prenota il volo per Lisbona', riga: 'prenotato il volo per Lisbona' },
  { giorniFa: 1, h: 9, chat: 'cane', testo: 'porto Pepe dal veterinario', riga: 'portato Pepe dal veterinario' },
];
const QUADERNO = 'filo://quaderno/quaderno.html';
const sezione = (app) => app.evaluate(() => globalThis.SN_COMPATTAZIONE.sezione(false));
const usa = (azione, resto = {}) => ({ toolCalls: [{ id: `m${JSON.stringify(resto).length}`, name: 'memoria', arguments: JSON.stringify({ azione, ...resto }) }] });

async function correggiGiorno(page, quale, nuovo) {
  const riga = page.locator('.qd-riga', { hasText: quale });
  await riga.locator('.qd-tasto[title="Correggi"]').click({ force: true });
  await page.locator('.qd-campo').fill(nuovo);
  await page.locator('.qd-campo').press('Enter');
  await expect(page.locator('#esito')).toContainText('Corretta');
}
// Il giro che riscrive le ore di un giorno corretto parte da sé: qui si aspetta che abbia finito.
const giroFinito = (app) => app.evaluate(() => globalThis.SN_COMPATTAZIONE.riassumiGiorni({}));

test('r1 corretto un giorno senza rete e cancellata una sua conversazione: le parole dell\'utente sul resto ci sono ancora', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await home(app);
  await semina(app, DIARIO);
  await app.evaluate(() => { globalThis.__v.senzaRete = true; });
  const page = await openTab(QUADERNO);
  await correggiGiorno(page, 'Lisbona', 'mail alla segreteria, volo per Porto');
  await giroFinito(app);
  await app.evaluate(() => globalThis.SN_FILO_CHATS.remove('mail'));
  await app.evaluate(() => { globalThis.__v.senzaRete = false; });
  await giroFinito(app);
  expect(await sezione(app), 'l\'errore corretto non torna').not.toContain('Lisbona');
  const tutto = await app.evaluate(async () => JSON.stringify(await globalThis.SN_COMPATTAZIONE.diario()));
  expect(tutto, 'la correzione del volo è ancora da qualche parte nel quaderno').toContain('volo per Porto');
});

test('r1 aggiunta una cosa a un giorno e cancellata una sua conversazione: l\'aggiunta resta nel diario', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await home(app);
  await semina(app, DIARIO);
  const page = await openTab(QUADERNO);
  await correggiGiorno(page, 'Lisbona', 'mail alla segreteria, volo per Porto, cena con Anna');
  await giroFinito(app);
  await app.evaluate(() => globalThis.SN_FILO_CHATS.remove('mail'));
  await giroFinito(app);
  expect(await sezione(app)).toContain('volo per Porto');
  expect(await sezione(app)).toContain('cena con Anna');
});

test('r2 tolta una cosa da un giorno e nascosta una sua conversazione: non resta una riga con la sola ora', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await home(app);
  await semina(app, [...DIARIO, { giorniFa: 2, h: 12, chat: 'medico', testo: 'prenota la visita dal medico', riga: 'prenotata la visita dal medico' }]);
  const page = await openTab(QUADERNO);
  await correggiGiorno(page, 'medico', 'mail al relatore, volo per Lisbona');
  await giroFinito(app);
  await app.evaluate(() => require('electron') && globalThis.SN_FILO_CHATS.nascondi('mail', true)).catch(() => app.evaluate(() => globalThis.SN_FILO_CHATS.nascondi('mail', true)));
  await page.reload();
  await expect(page.locator('.qd-riga', { hasText: 'volo per' })).toHaveCount(1);
  await page.screenshot({ path: 'tests/.shots/v3918-r2.png' });
  const testi = await page.locator('.qd-gruppo[data-gruppo="diario"] .qd-testo').allTextContents();
  expect(testi.filter((t) => /^\d+:\d+\s*$/.test(t))).toEqual([]);
});

test('r3 svuotato mentre il giro dei giorni ne ha ancora altri da riassumere: il diario resta vuoto', async ({ app }) => {
  test.setTimeout(90_000);
  await home(app);
  await semina(app, DIARIO, { giorni: false });
  await app.evaluate(async () => {
    const C = globalThis.SN_COMPATTAZIONE;
    let libera;
    let entrato;
    const fermo = new Promise((r) => { libera = r; });
    const dentro = new Promise((r) => { entrato = r; });
    globalThis.__v.ferma = async () => { entrato(); await fermo; };
    const giro = C.riassumiGiorni({});
    await dentro;
    await C.svuota({});
    libera();
    await giro;
  });
  expect(await sezione(app)).toBe('');
});

test('«cancella tutto»: un no non tocca niente, un sì svuota anche il quaderno aperto, e il diario riparte da quello che si dice dopo', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const casa = await home(app);
  await semina(app, DIARIO);
  await app.evaluate(() => globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: '- Vive a Roma', PREFERENZE: '- Risposte brevi' }));
  const quaderno = await openTab(QUADERNO);
  await expect(quaderno.locator('.qd-riga')).toHaveCount(4);
  try {
    await modelloFinto(app, [usa('cancella_tutto'), { text: 'Aspetto.' }]);
    await chiedi(casa, 'cancella tutto quello che sai di me');
    const bottone = casa.locator('.dash-action-btn', { hasText: 'Eliminare DEFINITIVAMENTE' });
    for (const tema of ['light', 'dark']) {
      await app.evaluate((_e, t) => globalThis.SN_STORAGE.updateSettings({ theme: t }), tema);
      await bottone.click({ timeout: 15_000 });
      await expect.poll(() => confirmText(casa)).toContain('diario delle tue giornate');
      await casa.screenshot({ path: `tests/.shots/v3918-svuota-${tema}.png` });
      if (tema === 'dark') break;
      await clickConfirm(casa, 'cancel');
      await expect(quaderno.locator('.qd-riga'), 'un no non tocca niente').toHaveCount(4);
    }
    const t0 = Date.now();
    await fillConfirmInput(casa, 'conferma');
    await scrollConfirmToEnd(casa);
    await clickConfirm(casa, 'danger');
    await expect(quaderno.locator('.qd-riga')).toHaveCount(0, { timeout: 15_000 });
    expect(Date.now() - t0, 'si svuota subito').toBeLessThan(5000);
    await ripristina(app);

    await modelloFinto(app, [{ text: 'Eccomi qui.' }]);
    await chiedi(casa, 'cosa sai della mail e del volo?');
    await expect(casa.locator('.dash-bubble').filter({ hasText: 'Eccomi qui.' })).toBeVisible({ timeout: 15_000 });
    const r = JSON.stringify((await chiamateAlModello(app)).at(-1));
    for (const p of ['al relatore', 'volo per Lisbona', 'Pepe', 'Vive a Roma', 'Risposte brevi']) expect(r, p).not.toContain(p);

    const dopo = await app.evaluate(async (_e, tetti) => {
      const C = globalThis.SN_COMPATTAZIONE;
      let vista = '';
      C._dip.chiama = async ({ messages }) => { vista = messages[1].content; return JSON.stringify({ ore: [{ testo: '10:00 chiesto della mail', righe: [1] }], memorie: [] }); };
      const x = await C.compatta({ incognito: false, motivo: 'prova', ora: Date.now() + 26 * 60 * 60 * 1000, tetti, forza: true });
      return { fatto: x.fatto, vista, sezione: await C.sezione(false) };
    }, TETTI);
    expect(dopo.fatto).toBe(true);
    expect(dopo.vista).not.toMatch(/relatore|Lisbona|Pepe|Vive a Roma/);
    expect(dopo.sezione).toContain('chiesto della mail');
  } finally { await ripristina(app); }
});

test('svuotare il diario dell\'incognito non tocca quello di sempre', async ({ app }) => {
  test.setTimeout(90_000);
  await home(app);
  await semina(app, DIARIO);
  await app.evaluate(() => globalThis.SN_COMPATTAZIONE.svuota({ incognito: true }));
  expect(await sezione(app)).toContain('Lisbona');
});

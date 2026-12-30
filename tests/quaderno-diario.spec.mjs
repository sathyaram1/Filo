// Il diario delle conversazioni nel quaderno delle memorie (#1563.2): le righe che la compattazione scrive si leggono, si
// correggono e si tolgono, dal quaderno e in chat, e dal messaggio dopo il modello ha davanti il diario com'è adesso.
// Senza il lavoro ogni prova è rossa: il diario non si vedeva da nessuna parte.
import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi, chiamateAlModello } from './helpers/chatFinta.mjs';
import { clickConfirm, confirmText, fillConfirmInput, scrollConfirmToEnd } from './helpers/confirm.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const QUADERNO = 'filo://quaderno/quaderno.html';

// Un diario vero, scritto dalla compattazione con un modello finto: `cose` [{ giorniFa, h, testo, riga, chat }], ognuna una
// conversazione se `chat` non le unisce. I giorni passati diventano una riga, tranne quelli di `ore` (oggi) che restano ore.
// Corretto un giorno, il modello finto porta nelle sue ore «segreteria» e «Porto».
const semina = (app, cose) => app.evaluate(async (_e, cose) => {
  const C = globalThis.SN_COMPATTAZIONE;
  const alle = (g, h) => { const d = new Date(); d.setDate(d.getDate() - g); d.setHours(h, 0, 0, 0); return d.getTime(); };
  for (const [i, c] of cose.entries()) {
    const chat = c.chat || `diario-${i}`;
    await globalThis.SN_FILO_CHATS.append(chat, { role: 'user', text: c.testo, ts: new Date(alle(c.giorniFa, c.h)).toISOString() });
    await globalThis.SN_FILO_CHATS.append(chat, { role: 'filo', text: 'Va bene.', ts: new Date(alle(c.giorniFa, c.h) + 4000).toISOString() });
  }
  globalThis.__diario_giorni = [];
  C._dip.chiama = async ({ messages, motivo }) => {
    const t = messages[1].content;
    if (motivo === 'giorni') {
      globalThis.__diario_giorni.push(t);
      const [, g, m] = t.match(/^GIORNO: (\d+)\/(\d+)/);
      return `${g}/${m}: ${t.split('\n').filter((r) => r.startsWith('- ')).map((r) => r.replace(/^- (\d+:\d+ )?/, '')).join(', ')}`;
    }
    if (motivo === 'correzione') {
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
  await C.riassumiGiorni({});
}, cose);

const DIARIO = [
  { giorniFa: 2, h: 10, testo: 'scrivo la mail al relatore', riga: 'scritta la mail al relatore' },
  { giorniFa: 2, h: 15, testo: 'prenota il volo per Lisbona', riga: 'prenotato il volo per Lisbona' },
  { giorniFa: 0, h: 0, testo: 'porto Pepe dal veterinario', riga: 'portato Pepe dal veterinario' },
];
const gruppo = (page, id = 'diario') => page.locator(`.qd-gruppo[data-gruppo="${id}"]`);
const riga = (page, testo) => page.locator('.qd-riga', { hasText: testo });
const sezione = (app) => app.evaluate(() => globalThis.SN_COMPATTAZIONE.sezione(false));
const messaggio = (richiesta) => JSON.stringify(richiesta);
const usa = (azione, resto) => ({ toolCalls: [{ id: `m${JSON.stringify(resto).length}`, name: 'memoria', arguments: JSON.stringify({ azione, ...resto }) }] });
const bolla = (page, testo) => expect(page.locator('.dash-bubble').filter({ hasText: testo })).toBeVisible({ timeout: 15_000 });
// Tutto quello che il modello riceve col prossimo messaggio: la richiesta di adesso e i turni passati.
async function riceve(app, page, testo, risposta) {
  await chiedi(page, testo);
  await bolla(page, risposta);
  return messaggio((await chiamateAlModello(app)).at(-1));
}
async function correggi(page, quale, nuovo) {
  await riga(page, quale).locator('.qd-tasto[title="Correggi"]').click({ force: true });
  await page.locator('.qd-campo').fill(nuovo);
  await page.locator('.qd-campo').press('Enter');
  await expect(riga(page, nuovo)).toHaveCount(1);
}
async function perSempre(page, testo) {
  const nascoste = gruppo(page, 'nascoste');
  const n = nascoste.locator('.qd-riga', { hasText: testo });
  await expect(n).toHaveCount(1);
  if (!await n.isVisible()) await nascoste.locator('summary').click();
  await n.hover();
  await n.locator('.qd-tasto[title="Cancella per sempre"]').click();
  await expect.poll(() => confirmText(page)).toContain(testo);
  await clickConfirm(page, 'ok');
  await expect(page.locator('#esito')).toContainText('Cancellata per sempre');
}
// La Cronologia AI, dopo la pulizia che gira in coda.
const copie = (app) => app.evaluate(async () => {
  await globalThis.SN_FILO_CHATS.copieDimenticate();
  return JSON.stringify(await globalThis.SN_HISTORY.list());
});

test('il diario si legge nel quaderno; corretto e tolto, dal messaggio dopo Filo ha davanti quello', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const casa = await home(app);
  await semina(app, DIARIO);
  const page = await openTab(QUADERNO);
  const d = gruppo(page);
  await expect(d.locator('h2')).toContainText('Diario');
  await expect(d.locator('.qd-testo')).toHaveText([/^00:00 portato Pepe dal veterinario$/, /^\d+\/\d+: scritta la mail al relatore, prenotato il volo per Lisbona$/]);
  const [a, b] = [await d.locator('.qd-riga').first().boundingBox(), await d.locator('.qd-riga').last().boundingBox()];
  expect(b.x, 'un diario corto sta in una colonna, sotto il suo titolo').toBe(a.x);
  await expect(d.locator('.qd-salto').first()).toHaveAttribute('title', /Vai alla conversazione/);
  for (const tema of ['light', 'dark']) {
    await app.evaluate((_e, t) => globalThis.SN_STORAGE.updateSettings({ theme: t }), tema);
    await page.reload();
    await riga(page, 'Pepe').hover();
    await expect(riga(page, 'Pepe').locator('.qd-tasti')).toHaveCSS('opacity', '1');
    await page.screenshot({ path: `tests/.shots/quaderno-diario-${tema}.png` });
  }

  // Corretta con la matita: tiene la sua ora anche se chi scrive la toglie.
  await riga(page, 'Pepe').locator('.qd-tasto[title="Correggi"]').click();
  await page.locator('.qd-campo').fill('portato Pepe a fare il vaccino <b>');
  const t0 = Date.now();
  await page.locator('.qd-campo').press('Enter');
  await expect(d.locator('.qd-testo').first()).toHaveText('00:00 portato Pepe a fare il vaccino <b>');
  expect(Date.now() - t0, 'la correzione si vede subito').toBeLessThan(2000);
  await expect(riga(page, 'vaccino').locator('.qd-meta')).toContainText('corretta da te');

  // Tolto il giorno: via dal modello anche le ore che riassumeva.
  await riga(page, 'relatore').hover();
  await riga(page, 'relatore').locator('.qd-tasto.qd-via').click();
  await expect(page.locator('#esito')).toContainText('Tolta');
  await expect(d.locator('.qd-riga')).toHaveCount(1);

  try {
    await modelloFinto(app, [{ text: 'Ciao.' }]);
    await chiedi(casa, 'buongiorno');
    await expect(casa.locator('.dash-bubble').filter({ hasText: 'Ciao.' })).toBeVisible({ timeout: 15_000 });
    const prima = messaggio((await chiamateAlModello(app))[0]);
    expect(prima).toContain('portato Pepe a fare il vaccino');
    expect(prima).not.toContain('portato Pepe dal veterinario');
    expect(prima).not.toMatch(/scritta la mail al relatore|prenotato il volo/);
  } finally { await ripristina(app); }

  // Rimesso dal quaderno torna intero, e la riga resta dopo un ricaricamento.
  await page.locator('#esito button', { hasText: 'Rimetti' }).click();
  await expect(d.locator('.qd-riga')).toHaveCount(2);
  expect(await sezione(app)).toContain('prenotato il volo per Lisbona');
  await page.reload();
  await expect(d.locator('.qd-riga')).toHaveCount(2);
});

test('tasto destro, nascoste e «Cancella per sempre» sul diario; troppo lunga si rifiuta, svuotata si toglie', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await semina(app, DIARIO);
  const page = await openTab(QUADERNO);
  const pepe = riga(page, 'Pepe');
  await expect(pepe).toHaveCount(1);
  await pepe.locator('.qd-testo').click({ button: 'right' });
  const menu = menuDi(page);
  for (const v of ['Correggi', 'Togli dal diario', 'Vai al punto del filo', 'Copia il testo']) await expect(menu.voce(v)).toHaveCount(1);
  await menu.voce('Correggi').click();
  const campo = page.locator('.qd-campo');
  await campo.fill('x'.repeat(2100));
  await campo.press('Enter');
  await expect(page.locator('.qd-errore:not([hidden])')).toContainText('2.000');
  await campo.fill('   ');
  await campo.press('Enter');
  await expect(page.locator('#esito')).toContainText('Tolta');
  await expect(gruppo(page).locator('.qd-riga')).toHaveCount(1);
  expect(await sezione(app)).not.toContain('Pepe');

  const nascoste = gruppo(page, 'nascoste');
  await nascoste.locator('summary').click();
  const nascosta = nascoste.locator('.qd-riga', { hasText: 'Pepe' });
  await nascosta.locator('.qd-testo').click({ button: 'right' });
  await menuDi(page).voce('Rimetti nel diario').click();
  await expect(gruppo(page).locator('.qd-riga', { hasText: 'Pepe' })).toHaveCount(1);
  expect(await sezione(app)).toContain('Pepe');

  await riga(page, 'relatore').locator('.qd-tasto.qd-via').click({ force: true });
  const via = nascoste.locator('.qd-riga', { hasText: 'relatore' });
  await expect(via).toHaveCount(1);
  if (!await via.isVisible()) await nascoste.locator('summary').click();
  await via.hover();
  await via.locator('.qd-tasto[title="Cancella per sempre"]').click();
  await expect.poll(() => confirmText(page)).toContain('relatore');
  await clickConfirm(page, 'ok');
  await expect(page.locator('#esito')).toContainText('Cancellata per sempre');
  await expect(nascoste).toHaveCount(0);
  const resta = await app.evaluate(async () => JSON.stringify(await globalThis.SN_COMPATTAZIONE.carica()));
  expect(resta).not.toMatch(/mail al relatore|Lisbona/);
});

test('il quaderno aperto segue il diario che cambia, e i giorni lontani stanno chiusi', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await openTab(QUADERNO);
  await expect(page.locator('#vuoto')).toBeVisible();
  const tanti = Array.from({ length: 17 }, (_, i) => ({ giorniFa: i + 1, h: 10, testo: `parliamo della ricetta numero ${i + 1}.`, riga: `ricetta numero ${i + 1}` }));
  await semina(app, tanti);
  await expect(gruppo(page).locator('.qd-riga')).toHaveCount(14, { timeout: 10_000 });
  await expect(gruppo(page).locator('.qd-testo').first()).toHaveText(/ricetta numero 1$/);
  const prima = gruppo(page, 'diario-prima');
  await expect(prima.locator('h2')).toContainText('Giorni più vecchi');
  await expect(prima.locator('.qd-conto')).toHaveText('3');
  await expect(prima.locator('.qd-riga').first()).toBeHidden();
  await prima.locator('summary').click();
  await expect(prima.locator('.qd-testo').last()).toHaveText(/ricetta numero 17$/);
  await page.screenshot({ path: 'tests/.shots/quaderno-diario-lungo.png' });
});

test('in chat: «dimentica» e «correggi» trovano la riga del diario quando la memoria non ce l\'ha', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  await semina(app, DIARIO);
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'd1', name: 'memoria', arguments: JSON.stringify({ azione: 'dimentica', testo: 'Pepe' }) }] },
      { text: 'Tolta.' },
      { toolCalls: [{ id: 'c1', name: 'memoria', arguments: JSON.stringify({ azione: 'correggi', testo: 'relatore', nuovo: 'scritta la mail alla segreteria' }) }] },
      { text: 'Corretta.' },
    ]);
    await chiedi(page, 'dimentica di Pepe');
    await expect(page.locator('.dash-bubble').filter({ hasText: 'Tolta.' })).toBeVisible({ timeout: 15_000 });
    expect(await sezione(app)).not.toContain('Pepe');
    expect(await app.evaluate(async () => (await globalThis.SN_COMPATTAZIONE.diario()).nascoste.map((n) => n.testo))).toEqual(['00:00 portato Pepe dal veterinario']);

    await chiedi(page, 'non era il relatore, era la segreteria');
    await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('segreteria');
    expect(await confirmText(page)).toContain('scritta la mail al relatore');
    expect(await confirmText(page), 'cambia solo quella cosa del giorno').not.toMatch(/Lisbona|giorno intero/);
    await clickConfirm(page, 'ok');
    await expect.poll(() => sezione(app), { timeout: 15_000 }).toMatch(/\d+\/\d+: scritta la mail alla segreteria, prenotato il volo per Lisbona/);
    expect(await sezione(app)).not.toContain('relatore');
    await bolla(page, 'Corretta.');

    // Il pezzo lo nomina, ma riscrive il giorno intero: è la riga del giorno a cambiare, non un'ora che direbbe tutto due volte.
    const giorno = (await sezione(app)).match(/\d+\/\d+: scritta[^\n]*/)[0];
    await modelloFinto(app, [usa('correggi', { testo: 'Lisbona', nuovo: giorno.replace('Lisbona', 'Porto') }), { text: 'Anche il volo.' }]);
    await chiedi(page, 'e il volo era per Porto');
    await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('È la riga di un giorno intero');
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'ok');
    await expect.poll(() => sezione(app), { timeout: 15_000 }).toContain(giorno.replace('Lisbona', 'Porto'));
    expect((await sezione(app)).split('segreteria').length - 1).toBe(1);
  } finally { await ripristina(app); }
});

test('in chat: un giorno che dice anche altro non si sostituisce con un pezzo; con la riga intera, il riquadro avverte', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  await semina(app, DIARIO);
  const testa = await app.evaluate(async () => {
    const C = globalThis.SN_COMPATTAZIONE;
    const g = (await C.diario()).giorni[0];
    return (await C.correggiRiga(g.id, 'mail alla segreteria, volo per Porto')).split(' ')[0];
  });
  try {
    await modelloFinto(app, [
      usa('correggi', { testo: 'Porto', nuovo: 'volo per Oporto' }),
      usa('correggi', { testo: `${testa} mail alla segreteria, volo per Porto`, nuovo: 'mail alla segreteria, volo per Oporto' }),
      { text: 'Corretta.' },
    ]);
    await chiedi(page, 'non Porto, Oporto');
    await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('È la riga di un giorno intero');
    expect(await confirmText(page)).toContain('mail alla segreteria, volo per Oporto');
    await page.screenshot({ path: 'tests/.shots/quaderno-diario-giorno-intero.png' });
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'ok');
    await expect.poll(() => sezione(app), { timeout: 15_000 }).toContain('mail alla segreteria, volo per Oporto');
    expect(messaggio((await chiamateAlModello(app))[1]), 'al modello torna la riga intera').toMatch(/riga di un giorno intero.*mail alla segreteria, volo per Porto/);
  } finally { await ripristina(app); }
});

test('in chat: «cancella tutto quello che sai di me» svuota anche il diario, e niente lo riscrive', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const casa = await home(app);
  await semina(app, DIARIO);
  const quaderno = await openTab(QUADERNO);
  await riga(quaderno, 'Pepe').locator('.qd-tasto.qd-via').click({ force: true });
  await expect(gruppo(quaderno, 'nascoste').locator('.qd-riga')).toHaveCount(1);
  try {
    await modelloFinto(app, [{ text: 'Buongiorno.' }, usa('cancella_tutto', {}), { text: 'Fatto.' }, { text: 'Eccomi.' }]);
    expect(await riceve(app, casa, 'ciao, prenota il volo per Lisbona', 'Buongiorno.')).toContain('scritta la mail al relatore');
    await chiedi(casa, 'cancella tutto quello che sai di me');
    const bottone = casa.locator('.dash-action-btn', { hasText: 'Eliminare DEFINITIVAMENTE' });
    await bottone.click({ timeout: 15_000 });
    await expect.poll(() => confirmText(casa)).toMatch(/diario delle tue giornate[^]*Le conversazioni restano/);
    await casa.screenshot({ path: 'tests/.shots/quaderno-diario-svuota.png' });
    await fillConfirmInput(casa, 'conferma');
    await scrollConfirmToEnd(casa);
    await clickConfirm(casa, 'danger');
    await expect(quaderno.locator('.qd-riga')).toHaveCount(0, { timeout: 15_000 });
    await expect(quaderno.locator('#vuoto')).toBeVisible();

    const visto = await riceve(app, casa, 'buongiorno', 'Eccomi.');
    expect(visto).not.toMatch(/mail al relatore|volo per Lisbona|Pepe/);
    const dopo = await app.evaluate(async () => {
      const C = globalThis.SN_COMPATTAZIONE;
      await C.compatta({ incognito: false, motivo: 'prova', ora: Date.now() + 26 * 60 * 60 * 1000, tetti: { giorni: 60, token: 100000, soglia: 70000, cache: '1h' }, forza: true });
      return JSON.stringify(await C.carica());
    });
    expect(dopo, 'nemmeno il riassunto dopo').not.toMatch(/relatore|Lisbona|Pepe/);
    expect(await copie(app)).not.toMatch(/scritta la mail al relatore|portato Pepe/);
  } finally { await ripristina(app); }
});

test('un gesto non riuscito si dice com\'è, e la riga resta: sul diario e sulla memoria', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await semina(app, DIARIO);
  await app.evaluate(() => globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: '- Vive a Roma', PREFERENZE: '' }));
  const page = await openTab(QUADERNO);
  const esito = page.locator('#esito');
  await expect(riga(page, 'Vive a Roma')).toHaveCount(1);
  // Il disco che non tiene la modifica, per il diario e per la memoria.
  await app.evaluate(() => {
    const C = globalThis.SN_COMPATTAZIONE;
    const S = chrome.storage.local;
    const vere = { cartella: C._dip.cartella, set: S.set };
    globalThis.__disco_torna = () => { C._dip.cartella = vere.cartella; S.set = vere.set; };
    C._dip.cartella = () => { throw new Error('disco pieno'); };
    S.set = async () => { throw new Error('disco pieno'); };
  });
  for (const t of ['Pepe', 'Vive a Roma']) {
    await riga(page, t).locator('.qd-tasto.qd-via').click({ force: true });
    await expect(esito, t).toHaveText('Non ci sono riuscito: riprova.');
    await expect(riga(page, t)).toHaveCount(1);
    await page.reload();
  }
  await app.evaluate(() => globalThis.__disco_torna());
  await riga(page, 'Vive a Roma').locator('.qd-tasto.qd-via').click({ force: true });
  await expect(esito).toContainText('Tolta');
  // La riga non c'è più davvero: un'altra finestra l'ha tolta mentre questa la mostrava ancora.
  await expect(riga(page, 'Pepe')).toHaveCount(1);
  await page.evaluate(() => {
    const vera = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (m, ...r) => vera(m && m.type === 'filo_diario_riga' ? { ...m, id: 'non-c-e' } : m, ...r);
  });
  await riga(page, 'Pepe').locator('.qd-tasto.qd-via').click({ force: true });
  await expect(esito).toContainText('Non c\'era più');
});

test('cancellato per sempre un testo che un\'altra riga dice ancora, i turni passati lo tengono finché c\'è lei', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const casa = await home(app);
  await semina(app, DIARIO);
  const passato = /"role":"tool"[^}]*Dimenticate [^}]*portato Pepe dal veterinario/;
  try {
    await modelloFinto(app, [usa('dimentica', { testo: 'Pepe' }), { text: 'Tolta.' }, { text: 'Uno.' }, { text: 'Due.' }]);
    await chiedi(casa, 'dimentica di Pepe');
    await bolla(casa, 'Tolta.');
    // La stessa cosa detta in un'altra conversazione: una riga uguale, nata da lì.
    await app.evaluate(async () => {
      const C = globalThis.SN_COMPATTAZIONE;
      const s = await C.carica();
      s.ore.push({ ...s.nascoste[0].ora, id: 'gemella', fonti: [] });
    });
    const page = await openTab(QUADERNO);
    await perSempre(page, 'Pepe');
    expect(await riceve(app, casa, 'ciao', 'Uno.')).toMatch(passato);
    await riga(page, 'Pepe').locator('.qd-tasto.qd-via').click({ force: true });
    await perSempre(page, 'Pepe');
    expect(await riceve(app, casa, 'buongiorno', 'Due.')).not.toContain('portato Pepe dal veterinario');
  } finally { await ripristina(app); }
});

test('dal quaderno: cancellata per sempre, o cancellata la sua conversazione, una riga corretta non resta in nessuna copia', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const casa = await home(app);
  await semina(app, DIARIO);
  try {
    await modelloFinto(app, [{ text: 'Buongiorno.' }, { text: 'Eccomi.' }]);
    expect(await riceve(app, casa, 'ciao', 'Buongiorno.')).toContain('portato Pepe dal veterinario');
    const page = await openTab(QUADERNO);
    await correggi(page, 'Pepe', 'portato Pepe a fare il vaccino');
    await correggi(page, 'relatore', 'mail alla segreteria e volo per Porto');
    await app.evaluate((_e, input) => globalThis.SN_HISTORY.append({ action: 'filo_chat', input: { contesto: input }, output: '' }),
      `- ${await riga(page, 'vaccino').locator('.qd-testo').textContent()}\n- ${await riga(page, 'segreteria').locator('.qd-testo').textContent()}`);
    expect(await copie(app)).toMatch(/fare il vaccino.*segreteria/);

    await riga(page, 'vaccino').locator('.qd-tasto.qd-via').click({ force: true });
    await perSempre(page, 'vaccino');
    // Nascosta o cancellata una sola conversazione del giorno, dell'altra resta la versione corretta.
    await expect.poll(() => app.evaluate(async () => JSON.stringify(await globalThis.SN_COMPATTAZIONE.carica()))).toContain('15:00 prenotato il volo per Porto');
    await app.evaluate(() => globalThis.SN_FILO_CHATS.nascondi('diario-0', true));
    await page.reload();
    await expect(riga(page, 'prenotato il volo per Porto')).toHaveCount(1);
    await expect(riga(page, 'segreteria')).toHaveCount(0);
    await app.evaluate(() => globalThis.SN_FILO_CHATS.nascondi('diario-0', false));
    await page.reload();
    await expect(riga(page, 'mail alla segreteria e volo per Porto')).toHaveCount(1);
    await app.evaluate(() => globalThis.SN_FILO_CHATS.remove('diario-0'));
    await expect(riga(page, 'segreteria')).toHaveCount(0);
    await expect(riga(page, 'prenotato il volo per Porto')).toHaveCount(1);

    const visto = await riceve(app, casa, 'buongiorno', 'Eccomi.');
    for (const t of ['fare il vaccino', 'portato Pepe dal veterinario', 'mail alla segreteria', 'scritta la mail al relatore', 'prenotato il volo per Lisbona']) expect(visto).not.toContain(t);
    expect(visto, 'il resto del giorno c\'è ancora, corretto').toContain('prenotato il volo per Porto');
    expect(await copie(app)).not.toMatch(/fare il vaccino|segreteria/);
  } finally { await ripristina(app); }
});

test('in chat: di un giorno se ne va solo il pezzo; cancellato per sempre, da qui o dal quaderno, non torna al modello', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const casa = await home(app);
  await semina(app, DIARIO);
  try {
    await modelloFinto(app, [
      usa('dimentica', { testo: 'mail al relatore' }), { text: 'Tolta la mail.' },
      usa('dimentica', { testo: 'Pepe', per_sempre: true }), { text: 'Aspetto il tuo sì.' },
      { text: 'Eccomi.' },
    ]);
    await chiedi(casa, 'dimentica che ho scritto al relatore');
    await bolla(casa, 'Tolta la mail.');
    expect(await sezione(app)).not.toContain('relatore');
    expect(await sezione(app)).toContain('prenotato il volo per Lisbona');
    expect(await app.evaluate(async () => (await globalThis.SN_COMPATTAZIONE.diario()).nascoste.map((n) => n.testo))).toEqual(['10:00 scritta la mail al relatore']);

    await chiedi(casa, 'dimentica per sempre di Pepe');
    await casa.locator('.dash-action-btn', { hasText: 'cancellare per sempre' }).click({ timeout: 15_000 });
    await fillConfirmInput(casa, 'conferma');
    await scrollConfirmToEnd(casa);
    await clickConfirm(casa, 'danger');
    await expect.poll(() => sezione(app), { timeout: 10_000 }).not.toContain('Pepe');
    await perSempre(await openTab(QUADERNO), 'relatore');

    const visto = await riceve(app, casa, 'buongiorno', 'Eccomi.');
    expect(visto).not.toMatch(/portato Pepe dal veterinario|scritta la mail al relatore/);
    expect(visto).toContain('prenotato il volo per Lisbona');
  } finally { await ripristina(app); }
});

test('in chat: se dal diario se ne va più di quello che si è detto, Filo chiede; una correzione lunga passa', async ({ app }) => {
  test.setTimeout(120_000);
  const casa = await home(app);
  await semina(app, [...DIARIO, { giorniFa: 3, h: 9, testo: 'mando la mail al notaio', riga: 'mandata la mail al notaio' }]);
  const lunga = `portato Pepe dal veterinario ${'e poi ancora '.repeat(90)}fine`;
  try {
    // Fermo sulla conferma il turno finisce lì: ogni passo ha il suo modello.
    await modelloFinto(app, [usa('dimentica', { testo: 'mail' }), { text: 'Va bene.' }]);
    await chiedi(casa, 'dimentica le mail');
    await expect.poll(() => confirmText(casa), { timeout: 15_000 }).toContain('mail al notaio');
    expect(await confirmText(casa)).toContain('mail al relatore');
    await clickConfirm(casa, 'cancel');
    expect(await sezione(app)).toMatch(/mail al notaio[^]*mail al relatore/);

    expect(lunga.length).toBeGreaterThan(1100);
    await modelloFinto(app, [usa('correggi', { testo: 'Pepe', nuovo: lunga }), { text: 'Corretta davvero.' }]);
    await chiedi(casa, 'correggi Pepe');
    await expect.poll(() => confirmText(casa), { timeout: 15_000 }).toContain('e poi ancora');
    await scrollConfirmToEnd(casa);
    await clickConfirm(casa, 'ok');
    await expect.poll(() => sezione(app), { timeout: 15_000 }).toContain(`00:00 ${lunga}`);
    await bolla(casa, 'Corretta davvero.');

    // Un giorno scritto dall'utente non ha più pezzi: intero, e dicendolo.
    const id = await app.evaluate(async () => (await globalThis.SN_COMPATTAZIONE.diario()).giorni.find((g) => g.testo.includes('Lisbona')).id);
    await app.evaluate((_e, id) => globalThis.SN_COMPATTAZIONE.correggiRiga(id, 'mail alla segreteria, volo per Porto'), id);
    await modelloFinto(app, [usa('dimentica', { testo: 'Porto' }), { text: 'Va bene.' }]);
    await chiedi(casa, 'dimentica Porto');
    await expect.poll(() => confirmText(casa), { timeout: 15_000 }).toContain('Dice anche altro');
    expect(await confirmText(casa)).toContain('mail alla segreteria');
    await clickConfirm(casa, 'ok');
    await expect.poll(() => sezione(app), { timeout: 15_000 }).not.toContain('Porto');
  } finally { await ripristina(app); }
});

test('la riga di un giorno porta a ogni conversazione che riassume', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await semina(app, DIARIO);
  const page = await openTab(QUADERNO);
  await expect(riga(page, 'relatore').locator('.qd-meta')).toContainText('2 punti del filo');
  await riga(page, 'relatore').locator('.qd-testo').click({ button: 'right' });
  await expect(menuDi(page).voce('Copia il testo')).toHaveCount(1);
  const salti = (await menuDi(page).vociScritte()).filter((v) => v.startsWith('Vai al tuo messaggio · '));
  expect(salti.map((v) => v.slice(-5)), JSON.stringify(salti)).toEqual(['10:00', '15:00']);
  await menuDi(page).scegli('15:00');
  await expect.poll(() => app.windows().some((w) => w.url().includes('?evento=')), { timeout: 10_000 }).toBe(true);
});

test('con più di otto punti il tasto destro ne elenca otto: uno per conversazione, l\'ultimo e i primi, anche per la memoria', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const cosa = (giorniFa, h, chat) => ({ giorniFa, h, chat, testo: `punto ${giorniFa} alle ${h}.`, riga: `giorno ${giorniFa} ora ${h}` });
  const ore = (da, a) => Array.from({ length: a - da + 1 }, (_, i) => da + i);
  await semina(app, [
    ...ore(8, 16).map((h) => cosa(2, h, 'sola')),
    ...ore(8, 17).map((h) => cosa(3, h, `tante-${h}`)),
    ...ore(8, 18).map((h) => cosa(4, h, h === 16 ? 'sera' : 'lunga')),
  ]);
  await app.evaluate(async () => {
    const g = (await globalThis.SN_COMPATTAZIONE.diario()).giorni.find((x) => x.testo.includes('giorno 2 ora'));
    await globalThis.SN_FILO_MEMORY.scriviLezione('Ama le liste', { fonti: g.fonti.map((f) => f.id) });
  });
  const page = await openTab(QUADERNO);
  const due = (h) => `${String(h).padStart(2, '0')}:00`;
  for (const [testo, attese] of [
    ['giorno 2 ora', [8, 9, 10, 11, 12, 13, 14, 16]],
    ['Ama le liste', [8, 9, 10, 11, 12, 13, 14, 16]],
    ['giorno 3 ora', [8, 9, 10, 11, 12, 13, 14, 17]],
    ['giorno 4 ora', [8, 9, 10, 11, 12, 13, 16, 18]],
  ]) {
    await riga(page, testo).locator('.qd-testo').click({ button: 'right' });
    await expect(menuDi(page).voce('Copia il testo')).toHaveCount(1);
    const salti = (await menuDi(page).vociScritte()).filter((v) => v.startsWith('Vai al tuo messaggio · '));
    expect(salti.map((v) => v.slice(-5)), testo).toEqual(attese.map(due));
    await page.keyboard.press('Escape');
    await expect(menuDi(page).voce('Copia il testo')).toHaveCount(0);
  }
});

test('una pagina visitata non legge né tocca il diario',async ({ app, openTab, testServer }) => {
  await semina(app, DIARIO);
  await openTab(testServer.html('<!doctype html><title>Sito</title><p>ciao</p>'));
  const r = await app.evaluate(async () => {
    const id = (await globalThis.SN_COMPATTAZIONE.diario()).ore[0].id;
    const M = globalThis.SN_MSG.MSG;
    const da = { url: 'https://sito.example/', origin: 'https://sito.example' };
    return [
      await globalThis.SN_HANDLE_MESSAGE({ type: M.FILO_DIARIO_RIGA, id, cosa: 'togli' }, da),
      await globalThis.SN_HANDLE_MESSAGE({ type: M.FILO_QUADERNO }, da),
      await globalThis.SN_HANDLE_MESSAGE({ type: M.FILO_DIARIO_RIGA, id, cosa: 'altro' }, { url: 'filo://quaderno/quaderno.html' }),
    ];
  });
  expect(r[0]).toMatchObject({ ok: false, error: 'forbidden' });
  expect(r[1]).toMatchObject({ ok: false, error: 'forbidden' });
  expect(r[2]).toMatchObject({ ok: false, error: 'bad_request' });
  expect(await sezione(app)).toContain('Pepe');
});

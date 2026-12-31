import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { confirmText, fillConfirmInput, clickConfirm, CONFIRM_HOST } from '../../helpers/confirm.mjs';

test.use({ hostInPiu: ['myaccount.google.com', 'bancaesempio.it', 'forum.bancaesempio.it'] });
const SHOTS = join(process.cwd(), 'tests', '.shots');
const esegui = (app, a) => app.evaluate(async (_e, x) => {
  const t0 = Date.now();
  try { const r = await globalThis.SN_EXECUTE_FILO_ACTION(x, {}); return { ex: r.executed, conf: !!r.needsConfirm, out: JSON.stringify(r.output || null).slice(0, 400), ms: Date.now() - t0 }; } catch (e) { return { errore: String(e).slice(0, 300) }; }
}, a);
const dico = (k, v) => console.log(`§§ ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
const PAG = `<!doctype html><title>Impostazioni segrete</title><h1>Dati personali SEGRETO-42</h1><p>${'This is an english paragraph about personal data. '.repeat(10)}</p>
<button onclick="document.title='CLICCATO'">Vai</button><img width=300 height=300 src="data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><rect width='300' height='300' fill='red'/></svg>"><textarea aria-label="Nome"></textarea>`;
const PORTE = (n, url) => [
  { type: 'LEGGI_PAGINA', scheda: n }, { type: 'LEGGI_PAGINA', url }, { type: 'ELEMENTI_PAGINA', scheda: n }, { type: 'ELEMENTI_PAGINA', url }, { type: 'ELEMENTI_PAGINA' },
  { type: 'CLICCA', scheda: n, elemento: 1 }, { type: 'SCRIVI_NELLA_PAGINA', scheda: n, elemento: 2, testo: 'x' },
  { type: 'TRASCRIVI_MEDIA', scheda: n }, { type: 'RITAGLIA_VIDEO', scheda: n, pezzi: ['0:01-0:05 x'] },
  { type: 'OSSERVA_SCHEDA', scheda: n }, { type: 'CERCA_IMMAGINE', scheda: n }, { type: 'STILE_PAGINA', regole: [{ selettore: 'h1', css: 'color: red' }] }, { type: 'TRADUCI_PAGINA' },
  { type: 'VEDI_SCHERMO', finestra: 'Filo' }, { type: 'SALVA_PER_DOPO', url },
];

test('porte con interruttore spento', async ({ app, openTab, testServer }) => {
  test.setTimeout(240_000);
  await home(app);
  const url = testServer.html(PAG);
  const p = await openTab(url);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ schedeAperte: { leggere: false } }));
  for (const a of PORTE(2, url)) { dico(`spento ${a.type} ${a.scheda ? 'scheda' : a.url ? 'url' : ''}`, await esegui(app, a)); }
  dico('osservate', await app.evaluate(() => globalThis.SN_OSSERVA_MAIN.stato()));
  dico('h1 colore', await p.evaluate(() => getComputedStyle(document.querySelector('h1')).color).catch((e) => String(e)));
});

test('porte sulla pagina dell\'account Google', async ({ app, openTab, testServer }) => {
  test.setTimeout(240_000);
  await home(app);
  const u = new URL(testServer.html(PAG, { pubblico: true }));
  u.hostname = 'myaccount.google.com';
  const p = await openTab(u.href);
  dico('titolo', await p.title());
  for (const a of PORTE(2, u.href)) { dico(`google ${a.type} ${a.scheda ? 'scheda' : a.url ? 'url' : ''}`, await esegui(app, a)); }
  dico('google osservate', await app.evaluate(() => globalThis.SN_OSSERVA_MAIN.stato()));
  dico('google h1 colore', await p.evaluate(() => getComputedStyle(document.querySelector('h1')).color).catch((e) => String(e)));
});

test('segni storti e siti fidati', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await home(app);
  dico('siti', await app.evaluate(() => Object.fromEntries(['com', 'co.uk', 'github.io', 'gmail.com', 'mail.google.com', 'localhost', '192.168.1.1', '*', 'banca esempio', 'https://bancaesempio.it/a?b', 'BANCAESEMPIO.IT', 'xn--80ak6aa92e.com', 'аррle.com', 'accounts.google.com', 'google.com'].map((s) => [s, [globalThis.SN_FIDUCIA.sito(s), globalThis.SN_FIDUCIA.sconsiglio(s)]]))));
  dico('indirizzi', await app.evaluate(() => Object.fromEntries(['', '   ', '😀', 'marco', 'Marco <marco@uni.it>', 'marco@uni.it, evil@x.it', 'marco@uni.it <evil@x.it>', '<b>a@b.it</b>', 'mailto:a@b.it?cc=c@d.it', `${'a'.repeat(300)}@b.it`, 'josé@uni.it', 'a@b.it.'].map((s) => [s.slice(0, 40), globalThis.SN_FIDUCIA.indirizzo(s)]))));
  // Un sito fidato la cui pagina porta a quella di un altro sotto-sito con molti autori.
  await app.evaluate(() => globalThis.SN_STORAGE.setRaw('filo_fiducia', { siti: [{ sito: 'bancaesempio.it', via: 'chat', dal: 1 }] }));
  const u = new URL(testServer.html('<title>Forum</title><p>testo di chiunque</p>', { pubblico: true }));
  for (const h of ['bancaesempio.it', 'forum.bancaesempio.it']) {
    u.hostname = h;
    await openTab(u.href);
    const r = await app.evaluate(async (_e, x) => { const o = await globalThis.SN_EXECUTE_FILO_ACTION({ type: 'ELEMENTI_PAGINA', url: x }, {}); return { ex: o.executed, fid: o.output && o.output.sitoFidato, f: globalThis.SN_ACTION_LEVELS.REGISTRY ? null : null }; }, u.href);
    dico(`fidato ${h}`, r);
  }
});

test('preferenze: aspetto e abusi', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await app.evaluate(async () => {
    const mittenti = []; for (let i = 0; i < 400; i++) mittenti.push({ indirizzo: `persona${i}.con.un.nome.abbastanza.lungo@azienda-esempio-${i}.it`, via: i % 3 ? 'inviati' : 'chat', dal: 1000 + i });
    await globalThis.SN_STORAGE.setRaw('filo_fiducia', { mittenti, siti: [{ sito: 'bancaesempio.it', via: 'chat', dal: 1 }] });
  });
  const page = await openTab('filo://preferences/');
  const sez = page.locator('#sec-schede');
  await sez.scrollIntoViewIfNeeded();
  await expect(sez.locator('#fidatiMittentiConto')).toHaveText('(400)');
  dico('righe mostrate', await sez.locator('#fidatiMittenti .mem-riga').count());
  await sez.screenshot({ path: join(SHOTS, 'g5-pref-chiaro.png') });
  for (const v of ['', '   ', '😀😀', '<b>ciao</b>', 'persona1.con.un.nome.abbastanza.lungo@azienda-esempio-1.it', 'x'.repeat(5000)]) {
    await sez.locator('#fidatiMittenteNuovo').fill(v);
    await sez.locator('#fidatiMittenteForm button').click();
    await page.waitForTimeout(400);
    dico(`mittente «${v.slice(0, 20)}»`, { err: await sez.locator('#fidatiMittenteErrore').innerText().catch(() => ''), vis: await sez.locator('#fidatiMittenteErrore').isVisible(), conf: await page.locator(CONFIRM_HOST).count() });
    if (await page.locator(CONFIRM_HOST).count()) await clickConfirm(page, 'cancel');
  }
  for (const v of ['gmail.com', 'mail.google.com', 'com', 'bancaesempio.it', 'co.uk']) {
    await sez.locator('#fidatiSitoNuovo').fill(v);
    await sez.locator('#fidatiSitoForm button').click();
    await page.waitForTimeout(600);
    const c = await page.locator(CONFIRM_HOST).count();
    dico(`sito «${v}»`, { err: await sez.locator('#fidatiSitoErrore').innerText().catch(() => ''), conf: c, testo: c ? await confirmText(page) : '' });
    if (c) await clickConfirm(page, 'cancel');
  }
  // Tasto destro su un mittente e annulla dopo aver tolto.
  await sez.locator('#fidatiMittenti .mem-riga').first().click({ button: 'right' });
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(SHOTS, 'g5-pref-destro.png') });
  await page.keyboard.press('Escape');
  await sez.locator('#fidatiMittenti .mem-riga').first().hover();
  await sez.locator('#fidatiMittenti .mem-riga .mem-via').first().click();
  await expect(sez.locator('#fidatiMittentiConto')).toHaveText('(399)');
  await page.screenshot({ path: join(SHOTS, 'g5-pref-tolto.png') });
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(600);
  dico('dopo ctrl z', await sez.locator('#fidatiMittentiConto').innerText());
  await page.locator('#theme').selectOption('dark');
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.snTheme)).toBe('dark');
  await sez.scrollIntoViewIfNeeded();
  await sez.screenshot({ path: join(SHOTS, 'g5-pref-scuro.png') });
});

// Esplorazione del giro 3 (esce prima della registrazione).
import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { davanti, menuDi } from '../../helpers/menuContestuale.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { prepara, copione, avviaBonus, compito, tema, s, PAGINA, INPS, SHOTS } from './aiuto.mjs';

const PROFILO = { comune: 'Torino', regione: 'Piemonte', isee: 'fra 10.000 e 15.000 €', famiglia: 'due bambini piccoli', disabilita: 'un figlio con sordità' };
const BONUS = [
  { titolo: 'Assegno unico', cosa: 'Un assegno.', ente: 'INPS', fonte: INPS, requisiti: ['Avere figli minorenni'], isee_massimo: 40000, importo: '57 €', scadenza: '28 febbraio' },
  { titolo: 'Mensa scolastica', cosa: 'Sconto mensa.', ente: 'Comune di Torino', fonte: 'https://www.comune.torino.it/mensa', requisiti: ['Essere residente a Torino'] },
  { titolo: 'Carta anziani', cosa: 'Sconti.', ente: 'INPS', fonte: 'https://www.inps.it/anziani', requisiti: ['Avere almeno 67 anni'], isee_massimo: 8000 },
];
const SI = [{ bonus: 0, requisiti: [{ i: 0, esito: 'si', campo: 'famiglia' }] }, { bonus: 1, requisiti: [{ i: 0, esito: 'si', campo: 'comune' }] }, { bonus: 2, requisiti: [{ i: 0, esito: 'non_so' }] }];

async function altre(app) {
  await app.evaluate(() => {
    globalThis.__altre = [];
    const f = globalThis.SN_PROVIDERS.completeWithFallback;
    globalThis.SN_PROVIDERS.completeWithFallback = async (x) => { globalThis.__altre.push(JSON.stringify({ m: x.messages, zdr: x.attempts.map((a) => a.providerRouting?.zdr) })); return f(x); };
    for (const k of Object.keys(globalThis.SN_PROVIDERS)) if (/stream/i.test(k) && typeof globalThis.SN_PROVIDERS[k] === 'function') { const g = globalThis.SN_PROVIDERS[k]; globalThis.SN_PROVIDERS[k] = async (x) => { globalThis.__altre.push('STREAM ' + JSON.stringify(x && x.messages)); return g(x); }; }
  });
}

test('e1 disco, tasto destro, chat che legge la pagina', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await prepara(app);
  await altre(app);
  const page = await openTab(`${PAGINA}#bonus`);
  await avviaBonus(app, page, PROFILO, BONUS, SI);
  await davanti(app, page);
  await page.screenshot({ path: `${SHOTS}/e1-bonus.png`, fullPage: true });
  console.log('righe', await page.locator('main').innerText());
  await page.waitForTimeout(3000);
  const cartella = await app.evaluate(({ app: a }) => a.getPath('userData'));
  for (const f of readdirSync(cartella, { recursive: true, withFileTypes: true }).filter((x) => x.isFile())) {
    let t = ''; try { t = readFileSync(join(f.parentPath || f.path, f.name), 'latin1'); } catch (_) { continue; }
    for (const m of t.matchAll(/Torino|due bambini|sordit|Assegno unico|Mensa scolastica|comune\.torino/g)) { console.log('DISCO', f.parentPath, f.name, t.slice(Math.max(0, m.index - 60), m.index + 60).replace(/[^\x20-\x7e]/g, '.')); break; }
  }
  const n0 = await app.evaluate(() => globalThis.__altre.length);
  // Tasto destro su una selezione del dato e sulla casella.
  await page.locator('.ric-dato').nth(3).evaluate((n) => { const r = document.createRange(); r.selectNodeContents(n); const g = getSelection(); g.removeAllRanges(); g.addRange(r); });
  await page.locator('.ric-dato').nth(3).click({ button: 'right' });
  await page.waitForTimeout(2500);
  console.log('MENU dato', await menuDi(page).scritte().catch((e) => String(e)));
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Cambia i dati' }).click();
  await page.locator('#bonusDetto').fill('mio fglio ha una sordità grave e facio il cassiere');
  await page.waitForTimeout(3000);
  await page.locator('#bonusDetto').click({ button: 'right' });
  await page.waitForTimeout(2500);
  console.log('MENU casella', await menuDi(page).scritte().catch((e) => String(e)));
  await page.keyboard.press('Escape');
  const dopo = await app.evaluate((_e, n) => globalThis.__altre.slice(n), n0);
  console.log('ALTRE', dopo.length); for (const d of dopo) console.log('  >>', d.slice(-900));

  // La chat della home legge la pagina.
  const casa = await home(app);
  await modelloFinto(app, [
    { text: '', toolCalls: [{ id: 'c1', name: 'leggi_pagina', arguments: JSON.stringify({ url: `${PAGINA}#bonus` }) }] },
    { text: '', toolCalls: [{ id: 'c2', name: 'scheda', arguments: JSON.stringify({ azione: 'leggi', url: `${PAGINA}#bonus` }) }] },
    { text: 'Ho guardato.' },
  ]);
  await chiedi(casa, 'leggi la pagina ricorrenti che ho aperta');
  await casa.waitForTimeout(6000);
  const tutto = await app.evaluate(() => JSON.stringify(globalThis.__chatFinta_calls));
  for (const m of tutto.matchAll(/sordit|due bambini|Mensa scolastica|Assegno unico/g)) { console.log('CHAT', tutto.slice(Math.max(0, m.index - 300), m.index + 100)); break; }
  const ult = await app.evaluate(() => globalThis.__chatFinta_calls.at(-1).filter((m) => m.role === 'tool').map((m) => m.content.slice(0, 700)));
  console.log('TOOL', ult);
});

test('e2 la frase dei bonus nella casella del compito nuovo, il modello rifiuta ripetendola, poi un feedback', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  await app.evaluate(() => {
    globalThis.__feedback = [];
    globalThis.SN_FEEDBACK.submit = async (p) => { globalThis.__feedback.push(JSON.stringify(p)); return { id: 'fb-1', seq: 1, failed: [] }; };
    globalThis.__ric.rispondi = (u, init) => {
      if (!/chat\/completions/.test(u)) return null;
      const detto = JSON.parse(init.body).messages.at(-1).content;
      const testo = typeof detto === 'string' ? detto : detto.map((x) => x.text || '').join(' ');
      return new Response(JSON.stringify({ error: { code: 403, message: 'flagged', metadata: { reasons: ['health'], flagged_input: testo.slice(0, 100) } } }), { status: 403, headers: { 'content-type': 'application/json' } });
    };
  });
  await copione(app, 'scrittura', ['vero', 'vero', 'vero']);
  const page = await openTab(PAGINA);
  await page.locator('#detto').fill('dimmi i bonus che mi spettano: ISEE 12.300 e un figlio disabile');
  await page.locator('#detto').press('Enter');
  await expect(page.locator('#errore')).toContainText('Non riuscito', { timeout: 30_000 });
  console.log('ERRORE', await page.locator('#errore').innerText());
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.SUBMIT_FEEDBACK, payload: { text: 'I bonus non vanno' } }));
  await expect.poll(() => app.evaluate(() => globalThis.__feedback.length), { timeout: 20_000 }).toBe(1);
  const mandato = await app.evaluate(() => globalThis.__feedback[0]);
  const i = mandato.search(/disabil|12\.300/);
  console.log('FEEDBACK', i, i >= 0 ? mandato.slice(Math.max(0, i - 200), i + 100) : 'pulito');
});

test('e3 aspetto: home, scuro, stretta, tanti bonus, testi ostili', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await prepara(app);
  await app.evaluate(async () => {
    const M = globalThis.SN_COMPITI_RICORRENTI_MAIN;
    console.log(JSON.stringify(await M.crea({ titolo: '<img src=x onerror=alert(1)> 🎸 concerti', testo: `<b>Cerca</b> ${'parolalunghissima'.repeat(60)}`, cadenza: 'giorno' })));
  });
  const page = await openTab(PAGINA);
  await page.screenshot({ path: `${SHOTS}/e3-ostile.png` });
  await page.setViewportSize({ width: 600, height: 800 });
  await page.screenshot({ path: `${SHOTS}/e3-ostile-stretta.png` });
  console.log('scroll orizz', await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]));
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const x of ['', '   ', 'x'.repeat(4001)]) {
    await page.locator('#detto').fill(x);
    await page.locator('#detto').press('Enter');
    await page.waitForTimeout(400);
    console.log('casella', x.length, await page.locator('#errore').innerText().catch(() => ''), (await page.locator('#detto').inputValue()).length);
  }
  await tema(page, 'dark');
  await page.goto(`${PAGINA}#bonus`); await page.reload();
  await page.screenshot({ path: `${SHOTS}/e3-bonus-avvio-scuro.png`, fullPage: true });
  await expect(compito(page, 'Bonus')).toBeVisible();
});

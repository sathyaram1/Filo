// Esplorazione del giro 3 (esce prima della registrazione).
import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { davanti, menuDi } from '../../helpers/menuContestuale.mjs';
import { prepara, copione, chiamate, compiti, fatto, avviaBonus, compito, menuSu, s, PAGINA, INPS, SHOTS } from './aiuto.mjs';

const PROFILO = { comune: 'Torino', isee: 'fra 10.000 e 15.000 €', famiglia: 'due bambini piccoli', disabilita: 'un figlio con sordità' };
const UNICO = { titolo: 'Assegno unico', cosa: 'Un assegno.', ente: 'INPS', fonte: INPS, requisiti: ['Avere figli minorenni'], isee_massimo: 40000, importo: '57 €', scadenza: '28 febbraio' };
const SI = [{ bonus: 0, requisiti: [{ i: 0, esito: 'si', campo: 'famiglia' }] }];

test('e1 cosa resta sul disco dopo il tasto destro', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await prepara(app);
  await app.evaluate(() => {
    globalThis.__altre = [];
    const f = globalThis.SN_PROVIDERS.completeWithFallback;
    globalThis.SN_PROVIDERS.completeWithFallback = async (x) => {
      globalThis.__altre.push(JSON.stringify({ m: x.messages, zdr: x.attempts.map((a) => a.providerRouting?.zdr) }));
      const r = await f(x);
      return /Testo selezionato/.test(JSON.stringify(x.messages)) ? { ...r, text: 'Una spiegazione.' } : r;
    };
  });
  const page = await openTab(`${PAGINA}#bonus`);
  await avviaBonus(app, page, PROFILO, [UNICO, { ...UNICO, titolo: 'Mensa', fonte: 'https://www.comune.torino.it/mensa', ente: 'Comune di Torino', requisiti: ['Essere residente a Torino'] }], SI);
  await davanti(app, page);
  for (const q of ['.ric-dato >> nth=3', '.ric-risultato li >> nth=0']) {
    await page.locator(q).evaluate((n) => { const r = document.createRange(); r.selectNodeContents(n); const g = getSelection(); g.removeAllRanges(); g.addRange(r); });
    await page.locator(q).click({ button: 'right' });
    await page.waitForTimeout(2500);
    console.log('MENU', await menuDi(page).scritte().catch((e) => String(e)));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }
  await page.waitForTimeout(3000);
  for (const d of await app.evaluate(() => globalThis.__altre)) { const i = d.search(/Testo selezionato/); if (i >= 0) console.log('CHIAMATA', d.slice(i, i + 250), d.slice(-22)); }
  const cartella = await app.evaluate(({ app: a }) => a.getPath('userData'));
  for (const f of readdirSync(cartella, { recursive: true, withFileTypes: true }).filter((x) => x.isFile())) {
    let t = ''; try { t = readFileSync(join(f.parentPath || f.path, f.name)); } catch (_) { continue; }
    for (const [nome, z] of [['latin', t.toString('latin1')], ['utf16', t.toString('utf16le')]]) {
      const m = /un figlio con sordit|residente a Torino/.exec(z);
      if (m) console.log('DISCO', nome, f.parentPath, f.name, z.slice(Math.max(0, m.index - 120), m.index + 80));
    }
  }
});

test('e2 un compito quotidiano dopo mesi di novità', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  const page = await openTab(PAGINA);
  for (const n of [0, 540, 1095]) {
    const r = await app.evaluate(async (_e, n) => {
      const M = globalThis.SN_COMPITI_RICORRENTI_MAIN;
      const c = await M.crea({ titolo: `Notizie ${n}`, testo: 'Cerca le notizie sul quartiere San Salvario a Torino.', cadenza: 'giorno' });
      const s = await globalThis.SN_STORAGE.getRaw(M.CHIAVE, null);
      s.compiti.find((x) => x.id === c.compito.id).risultati = Array.from({ length: n }, (_, i) => ({ id: `n${i}`, titolo: `Riapre la biblioteca di via Madama ${i} dopo i lavori`, testo: 'x', perche: 'y', fonte: `https://www.torinotoday.it/cronaca/riapre-biblioteca-${i}.html`, data: '3 marzo 2027' }));
      await globalThis.SN_STORAGE.setRaw(M.CHIAVE, s);
      const k = globalThis.__ric.chiamate.length;
      await M.corri(c.compito.id);
      const m = globalThis.__ric.chiamate[k];
      return { n, token: globalThis.SN_FILO_CONTESTO.stimaToken(JSON.stringify(m.messages)) };
    }, n);
    console.log('GIA', JSON.stringify(r));
  }
  await page.reload();
  const t0 = Date.now();
  await compito(page, 'Notizie 1095').click();
  await expect(page.locator('.ric-risultato')).toHaveCount(1095);
  console.log('ms 1095', Date.now() - t0);
});

test('e3 gemelli: poi la cadenza', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  await app.evaluate(async () => { const M = globalThis.SN_COMPITI_RICORRENTI_MAIN; const a = await M.crea({ titolo: 'Concerti', testo: 'Cerca.', cadenza: 'giorno' }); await M.stato(a.compito.id, 'elimina'); await M.crea({ titolo: 'Concerti', testo: 'Altro.', cadenza: 'giorno' }); });
  const page = await openTab(PAGINA);
  await page.locator('#eliminati summary').click();
  await page.locator('#eliminati').getByRole('button', { name: 'Rimetti' }).click();
  await expect(compito(page, 'Concerti')).toHaveCount(2);
  await page.locator('.ric-cadenze label', { hasText: 'Ogni mese' }).click();
  await page.waitForTimeout(800);
  console.log('ERR', await page.locator('#errore').innerText(), (await compiti(app)).map((c) => [c.titolo, c.cadenza]), await page.locator('.ric-cadenze input').evaluateAll((l) => l.map((x) => x.checked)));
  await page.screenshot({ path: `${SHOTS}/e3-gemelli.png` });
});

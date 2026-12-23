// Esplorazione del giro 2: non asserisce niente, si cancella prima del verdetto.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText, fillConfirmInput, scrollConfirmToEnd } from '../../helpers/confirm.mjs';
import { QUADERNO, semina, riga, correggi, manda, sezione } from './semina.mjs';

const usa = (azione, resto) => ({ toolCalls: [{ id: `m${JSON.stringify(resto).length}`, name: 'memoria', arguments: JSON.stringify({ azione, ...resto }) }] });

test('B cancella tutta la memoria', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const casa = await home(app);
  await semina(app);
  try {
    await modelloFinto(app, [usa('cancella_tutto', {}), { text: 'Aspetto.' }, { text: 'Fatto tutto.' }]);
    await chiedi(casa, 'cancella tutto quello che sai di me');
    await casa.waitForTimeout(2500);
    console.log('BOTTONI', await casa.locator('.dash-action-btn').allTextContents(), 'POPUP', await confirmText(casa));
    if (!await confirmText(casa)) await casa.locator('.dash-action-btn').first().click({ timeout: 5000 });
    await casa.waitForTimeout(500);
    console.log('POPUP', await confirmText(casa));
    await fillConfirmInput(casa, 'conferma');
    await scrollConfirmToEnd(casa);
    await clickConfirm(casa, 'danger');
    await casa.waitForTimeout(2000);
    console.log('CHAT', (await casa.locator('body').innerText()).slice(-500));
    console.log('SEZIONE DOPO', await sezione(app));
  } finally { await ripristina(app); }
});

test('F tempi del quaderno con tante conversazioni', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  const cose = [];
  for (let g = 1; g < 40; g++) for (const h of [8, 9, 10, 12, 14, 15, 17, 18, 20, 22]) cose.push({ giorniFa: g, h, testo: `parliamo della cosa numero ${g}x${h}.`, riga: `parlato della cosa ${g}x${h}` });
  await semina(app, cose);
  console.log('tempi ms', await app.evaluate(async () => {
    const D = globalThis.SN_COMPATTAZIONE; const out = [];
    for (let i = 0; i < 3; i++) { const t = performance.now(); await D.diario(); out.push(Math.round(performance.now() - t)); }
    const t = performance.now(); await D.sezione(false); out.push(['sezione', Math.round(performance.now() - t)]);
    const id = (await D.diario()).giorni[3].id;
    const t2 = performance.now(); await D.togliRiga(id); out.push(['togli', Math.round(performance.now() - t2)]);
    return out;
  }));
  const page = await openTab(QUADERNO);
  const t0 = Date.now();
  await page.reload();
  await expect(page.locator('body[data-pronto]')).toHaveCount(1);
  console.log('pagina', Date.now() - t0, 'righe', await page.locator('.qd-riga').count());
});

test('G conversazione nascosta e rimessa, e correzione aperta mentre il giorno cambia', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await semina(app);
  const page = await openTab(QUADERNO);
  await expect(riga(page, 'Pepe')).toHaveCount(1);
  await app.evaluate(() => globalThis.SN_FILO_CHATS.nascondi('diario-2', true));
  await page.waitForTimeout(700);
  console.log('nascosta la chat', await page.locator('.qd-riga .qd-testo').allTextContents());
  await app.evaluate(() => globalThis.SN_FILO_CHATS.nascondi('diario-2', false));
  await page.waitForTimeout(700);
  console.log('rimessa la chat', await page.locator('.qd-riga .qd-testo').allTextContents());
  // campo aperto sul giorno mentre un'ora sotto se ne va dalla chat
  await riga(page, 'relatore').locator('.qd-tasto[title="Correggi"]').click({ force: true });
  await page.locator('.qd-campo').fill('mail alla segreteria, volo per Porto');
  await app.evaluate(async () => { const D = globalThis.SN_COMPATTAZIONE; const o = (await D.aParole()).find((r) => r.giorno); await D.togliRiga(o.id); await new Promise((r) => setTimeout(r, 600)); });
  await page.waitForTimeout(600);
  console.log('campo aperto', await page.locator('.qd-campo').count(), await page.locator('.qd-campo').inputValue().catch(() => null), await page.locator('.qd-riga .qd-testo').allTextContents());
  await page.locator('.qd-campo').press('Enter');
  await page.waitForTimeout(700);
  console.log('salvato', await page.locator('#esito').textContent(), await page.locator('.qd-riga .qd-testo').allTextContents());
  await page.screenshot({ path: 'tests/.shots/g2-campo.png' });
});

test('H ore nuove sotto un giorno corretto: le parole restano, anche con un modello che risponde altro', async ({ app }) => {
  test.setTimeout(120_000);
  await semina(app);
  const r = await app.evaluate(async () => {
    const D = globalThis.SN_COMPATTAZIONE;
    const g = (await D.diario()).giorni[0];
    await D.correggiRiga(g.id, '3/4 della tesi finiti');
    const out = [(await D.diario()).giorni.map((x) => x.testo)];
    const s = await D.carica();
    const d = new Date(); d.setDate(d.getDate() - 2); d.setHours(21, 0, 0, 0);
    s.ore.push({ id: 'nuova1', testo: '21:00 cena con Marta', da: d.toISOString(), a: d.toISOString(), fonti: s.ore[0].fonti.slice() });
    for (const risposta of ['21/12: riscrivo tutto io', '-', 'cena con Marta']) {
      D._dip.chiama = async () => risposta;
      s.ore.push({ id: `n${risposta.length}`, testo: '22:00 altro', da: d.toISOString(), a: d.toISOString(), fonti: s.ore[0].fonti.slice() });
      await D.riassumiGiorni({});
      out.push((await D.diario()).giorni.map((x) => [x.testo, !!x.corretta]));
    }
    return out;
  });
  console.log('H', JSON.stringify(r, null, 1));
});

test('I incognito: il quaderno della finestra in incognito', async ({ app }) => {
  test.setTimeout(60_000);
  await semina(app);
  console.log('I', await app.evaluate(async () => JSON.stringify(await globalThis.SN_COMPATTAZIONE.diario(true))));
});

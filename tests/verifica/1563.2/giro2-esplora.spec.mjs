// Esplorazione del giro 2: non asserisce niente, si cancella prima del verdetto.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText, fillConfirmInput, scrollConfirmToEnd } from '../../helpers/confirm.mjs';
import { QUADERNO, semina, riga, correggi, manda, sezione } from './semina.mjs';

const usa = (azione, resto) => ({ toolCalls: [{ id: `m${JSON.stringify(resto).length}`, name: 'memoria', arguments: JSON.stringify({ azione, ...resto }) }] });
const dove = (s, t) => { const out = []; let i = -1; while ((i = s.indexOf(t, i + 1)) >= 0) out.push(s.slice(Math.max(0, i - 120), i + t.length + 60)); return out; };

test('A correzione e tolta a chat aperta: cosa resta davanti al modello', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const casa = await home(app);
  await semina(app);
  await app.evaluate(() => globalThis.SN_FILO_MEMORY.scriviLezione('Preferisce il caffè senza zucchero', { fonti: [] }));
  try {
    await modelloFinto(app, [{ text: 'Uno.' }, { text: 'Due.' }, { text: 'Tre.' }]);
    await manda(app, casa, 'ciao', 'Uno.');
    const page = await openTab(QUADERNO);
    await correggi(page, 'Pepe', 'portato Pepe a fare il vaccino');
    await correggi(page, 'caffè', 'Preferisce il tè');
    const v = await manda(app, casa, 'buongiorno', 'Due.');
    console.log('DIARIO vecchio dopo correzione', dove(v, 'Pepe dal veterinario'));
    console.log('DIARIO nuovo', dove(v, 'fare il vaccino'));
    console.log('MEMORIA vecchia', dove(v, 'senza zucchero'));
    await riga(page, 'relatore').locator('.qd-tasto.qd-via').click({ force: true });
    await expect(page.locator('#esito')).toContainText('Tolta');
    const w = await manda(app, casa, 'ancora', 'Tre.');
    console.log('DIARIO giorno tolto', dove(w, 'mail al relatore'));
    console.log('ULTIMO', w.slice(-1500));
  } finally { await ripristina(app); }
});

test('B cancella tutta la memoria', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const casa = await home(app);
  await semina(app);
  try {
    await modelloFinto(app, [usa('cancella', {}), { text: 'Aspetto.' }, { text: 'Fatto tutto.' }]);
    await chiedi(casa, 'cancella tutto quello che sai di me');
    await casa.waitForTimeout(3000);
    console.log('POPUP', await confirmText(casa));
    console.log('BOTTONI', await casa.locator('.dash-action-btn').allTextContents());
    await casa.screenshot({ path: 'tests/.shots/g2-cancella.png' });
    if (!await confirmText(casa)) await casa.locator('.dash-action-btn').first().click();
    console.log('POPUP', await confirmText(casa));
    await fillConfirmInput(casa, 'conferma');
    await scrollConfirmToEnd(casa);
    await clickConfirm(casa, 'danger');
    await casa.waitForTimeout(2000);
    console.log('SEZIONE DOPO', await sezione(app));
    const page = await openTab(QUADERNO);
    await page.waitForTimeout(800);
    await page.screenshot({ path: 'tests/.shots/g2-dopo-cancella.png' });
  } finally { await ripristina(app); }
});

test('C stress nel quaderno', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await semina(app);
  const page = await openTab(QUADERNO);
  await page.setViewportSize?.({ width: 1200, height: 800 }).catch(() => {});
  // doppio clic veloce sulla ×
  await riga(page, 'relatore').locator('.qd-tasto.qd-via').dblclick({ force: true }).catch((e) => console.log('dbl', e.message.slice(0, 200)));
  await page.waitForTimeout(600);
  console.log('esito', await page.locator('#esito').textContent(), await page.locator('.qd-riga .qd-testo').allTextContents());
  await page.locator('#esito button').click().catch(() => console.log('niente rimetti'));
  await page.waitForTimeout(600);
  console.log('dopo rimetti', await page.locator('.qd-gruppo[data-gruppo="diario"] .qd-testo').allTextContents());
  await correggi(page, 'Pepe', '😀 <img src=x onerror=alert(1)> **ciao** ' + 'parolalunghissima'.repeat(20));
  await page.screenshot({ path: 'tests/.shots/g2-stress.png' });
  const id = await app.evaluate(async () => (await globalThis.SN_COMPATTAZIONE.diario()).giorni[0].id);
  // due gesti insieme sulla stessa riga
  const r = await app.evaluate(async (_e, id) => {
    const D = globalThis.SN_COMPATTAZIONE;
    return Promise.all([D.togliRiga(id), D.togliRiga(id), D.correggiRiga(id, 'x')]);
  }, id);
  console.log('insieme', r);
  console.log(await app.evaluate(async () => JSON.stringify((await globalThis.SN_COMPATTAZIONE.diario()), null, 1)));
  // riletto dal disco
  console.log('disco', await app.evaluate(async () => { const D = globalThis.SN_COMPATTAZIONE; const a = JSON.stringify(await D.diario()); D.azzera(); return a === JSON.stringify(await D.diario()); }));
});

test('D un\'ora di un giorno passato, col modello giù e poi su', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await semina(app);
  const page = await openTab(QUADERNO);
  await page.waitForTimeout(500);
  await app.evaluate(() => { const D = globalThis.SN_COMPATTAZIONE; globalThis.__c = D._dip.chiama; D._dip.chiama = async () => { throw new Error('giù'); }; });
  const ore = await app.evaluate(async () => (await globalThis.SN_COMPATTAZIONE.aParole()).filter((r) => r.giorno));
  console.log('ore sotto', ore);
  await app.evaluate((_e, id) => globalThis.SN_COMPATTAZIONE.togliRiga(id), ore[0].id);
  await page.waitForTimeout(800);
  console.log('modello giù', await page.locator('.qd-riga .qd-testo').allTextContents());
  await page.screenshot({ path: 'tests/.shots/g2-ora-passata.png' });
  await app.evaluate(async () => { const D = globalThis.SN_COMPATTAZIONE; D._dip.chiama = globalThis.__c; await D.riassumiGiorni({}); });
  await page.waitForTimeout(600);
  console.log('modello su', await page.locator('.qd-riga .qd-testo').allTextContents());
  await app.evaluate((_e, id) => globalThis.SN_COMPATTAZIONE.rimettiRiga(id), ore[0].id);
  await page.waitForTimeout(800);
  console.log('rimessa', await page.locator('.qd-riga .qd-testo').allTextContents());
});

test('E schermate con memoria e diario', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const cose = [];
  for (let g = 1; g < 20; g++) for (const h of [9, 14, 18]) cose.push({ giorniFa: g, h, testo: `parliamo della cosa numero ${g}x${h}.`, riga: `parlato della cosa numero ${g}x${h} con qualche dettaglio in più` });
  cose.push({ giorniFa: 0, h: 0, testo: 'porto Pepe dal veterinario', riga: 'portato Pepe dal veterinario' });
  await semina(app, cose);
  await app.evaluate(async () => {
    const M = globalThis.SN_FILO_MEMORY;
    for (const t of ['Preferisce il tè', 'Vuole risposte brevi']) await M.scriviLezione(t, { fonti: [] });
    await M.scriviLezione('È una studentessa di filosofia', { fonti: [], argomento: 'chi' });
    await M.scriviLezione('Scrive la tesi su Spinoza', { fonti: [], argomento: 'Tesi' });
  });
  const page = await openTab(QUADERNO);
  await page.waitForTimeout(800);
  for (const tema of ['light', 'dark']) {
    await app.evaluate((_e, t) => globalThis.SN_STORAGE.updateSettings({ theme: t }), tema);
    await page.reload();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `tests/.shots/g2-pieno-${tema}.png`, fullPage: true });
  }
  await riga(page, '1x9').first().locator('.qd-testo').click({ button: 'right' });
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'tests/.shots/g2-menu.png' });
});

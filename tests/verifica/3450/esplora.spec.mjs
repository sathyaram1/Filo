// Esplorazione, da cancellare.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { homeIntera, campoRicerca } from '../../helpers/tastiHome.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const S = 'tests/.shots/e3450';
mkdirSync(S, { recursive: true });
const riga = (page) => page.locator('.dash-riflessione');

async function mettiRiga(app, voci, extra = {}) {
  await app.evaluate(async (_e, { voci, extra }) => {
    const ts = new Date(Date.now() - 1000).toISOString();
    await require('./services/accaduti').riflessione({ ts, da: ts, giorno: globalThis.SN_RIFLESSIONE.giornoDi(Date.now()), voci, titolo: globalThis.SN_RIFLESSIONE.titoloRiga({ ts, voci, ...extra }, { barra: 'imparato una parola che cercavi | imparato # parole che cercavi' }), ...extra });
  }, { voci, extra }).catch(async (e) => { console.log('ripiego', e.message); });
}

test('aspetto: molte voci, testi lunghi, html, finestra stretta', async ({ app }) => {
  test.setTimeout(120000);
  await homeIntera(app);
  await app.evaluate(async () => {
    const E = globalThis.SN_FILO_EVENTI;
    const ts = new Date(Date.now() - 1000).toISOString();
    const voci = Array.from({ length: 12 }, (_, i) => ({ id: `v${i}`, k: 'proposta', stato: i % 4 === 3 ? 'no' : 'attesa', argomento: 'barra', titolo: 'Ricerche della home senza risposta', testo: i === 1 ? `la parola <img src=x onerror=alert(1)> ${'lunghissima '.repeat(20)}` : `la parola numero ${i} trova anche enel energia`, fonte: `Alle 12:0${i} hai cercato`, perche: 'perché sì', letto: 'x', azione: { type: 'IMPOSTA_PREFERENZA', chiave: 'parole_barra', valore: `parola${i} = enel energia` } }));
    await globalThis.SN_IL_FILO.importa(E.riga(E.crea(E.TIPI.RIFLESSIONE, { giorno: globalThis.SN_RIFLESSIONE.giornoDi(Date.now()), da: ts, agg: ts, titolo: globalThis.SN_RIFLESSIONE.titoloRiga({ ts, voci }, {}), voci }, { ts, dispositivo: 'altrove' })));
  });
  const casa = await home(app);
  await casa.reload();
  await expect(riga(casa)).toHaveCount(1);
  await casa.screenshot({ path: `${S}/molte-chiusa.png` });
  await riga(casa).locator('.dash-pagine-testa').click();
  await casa.screenshot({ path: `${S}/molte-aperta.png` });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(520, 700));
  await casa.screenshot({ path: `${S}/molte-stretta.png` });
  await riga(casa).locator('.dash-riflessione-voce').nth(0).click({ button: 'right' });
  console.log('menu voce', await menuDi(casa).scritte());
  await casa.keyboard.press('Escape');
});

test('a parole in chat: spegnere un argomento, cambiare ora', async ({ app }) => {
  test.setTimeout(120000);
  await homeIntera(app);
  const casa = await home(app);
  await modelloFinto(app, [{ toolCalls: [
    { id: 'a', name: 'impostazioni', arguments: JSON.stringify({ azione: 'imposta', chiave: 'argomento_riflessione', valore: 'non guardare più le ricerche della home' }) },
    { id: 'b', name: 'impostazioni', arguments: JSON.stringify({ azione: 'imposta', chiave: 'ora_riflessione', valore: 'alle 9 e mezza di sera' }) },
    { id: 'c', name: 'impostazioni', arguments: JSON.stringify({ azione: 'imposta', chiave: 'parole_barra', valore: 'bollette = enel energia' }) },
  ] }, { text: 'Fatto tutto.' }]);
  await casa.locator('#input').fill('non guardare più le ricerche della home');
  await casa.locator('#input').press('Enter');
  await expect(casa.locator('.dash-bubble', { hasText: 'Fatto tutto.' }).first()).toBeVisible({ timeout: 20000 });
  console.log(JSON.stringify(await app.evaluate(async () => { const s = await globalThis.SN_STORAGE.getSettings(); return [s.riflessione, s.paroleBarra]; })));
  await casa.screenshot({ path: `${S}/chat.png` });
});

test('preferenze: campi vuoti e fuori limite, prima e dopo', async ({ app, openTab }) => {
  test.setTimeout(120000);
  await homeIntera(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ paroleBarra: { 'bollette = enel energia': 2, 'config = /preferenze': 3, [`${'x'.repeat(70)} = ${'enel energia '.repeat(5).trim()}`]: 1 } }));
  const pref = await openTab('filo://preferences/preferences.html#sec-riflessione');
  await pref.locator('#sec-riflessione').scrollIntoViewIfNeeded();
  await pref.screenshot({ path: `${S}/pref.png` });
  const cfg = () => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).riflessione);
  for (const [id, v] of [['#riflessioneOra', ''], ['#riflessionePausa', ''], ['#riflessionePausa', '0'], ['#riflessioneBatteria', '150'], ['#riflessioneSpesa', ''], ['#riflessioneSpesa', '100']]) {
    await pref.locator(id).fill(v); await pref.locator(id).press('Tab');
    await pref.waitForTimeout(700);
    console.log(id, JSON.stringify(v), '->', await pref.locator(id).inputValue(), JSON.stringify(await cfg()), await pref.locator('#riflessioneStima').textContent());
  }
  await pref.locator('#sec-riflessione-avanzate').scrollIntoViewIfNeeded();
  await pref.screenshot({ path: `${S}/pref-avanzate.png` });
  await pref.locator('#riflessioneAccesa').uncheck();
  await pref.locator('#sec-riflessione').scrollIntoViewIfNeeded();
  await pref.waitForTimeout(400);
  await pref.screenshot({ path: `${S}/pref-spenta.png` });
});

test('due home aperte e incognito', async ({ app, openTab }) => {
  test.setTimeout(120000);
  await homeIntera(app);
  const casa = await home(app);
  await app.evaluate(async () => {
    const r = await require('electron') && 0; return r;
  }).catch(() => {});
  await app.evaluate(() => globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.OPEN_INCOGNITO }, { url: 'filo://newtab/', tab: { id: 1, url: 'filo://newtab/' } }));
  await casa.waitForTimeout(2500);
  const inc = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoIncognito).length);
  console.log('finestre incognito', inc, 'blocca', await app.evaluate(() => globalThis.SN_RIFLESSIONE_MAIN._dip.incognito()));
  await app.evaluate(() => {
    const R = globalThis.SN_RIFLESSIONE;
    const sera = R.apre(R.giornoDi(Date.now()), '22:00') + 60000;
    globalThis.SN_RIFLESSIONE_MAIN.imposta({ adesso: () => Math.max(Date.now() + 1000, sera), fermo: () => 1200, batteria: async () => null });
  });
  console.log(JSON.stringify(await app.evaluate(() => globalThis.SN_RIFLESSIONE_MAIN.controlla())));
});

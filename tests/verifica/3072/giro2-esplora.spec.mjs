// Esplorazione del giro 2 (si cancella).
import { test } from '../../fixtures/electron.mjs';
import { apriScheda, GESTIONE } from '../../helpers/gestione.mjs';
import { home, chiedi, modelloFinto, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { accendi, spegni, azzera, metti, daOwner, rileggi, impostazioni, grezze, stato } from './finto.mjs';

test.beforeAll(accendi);
test.beforeEach(() => azzera());
test.afterAll(spegni);

test('annulli e ripristini', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  metti({ theme: 'dark', 'tts.rate': 1.5 });
  await rileggi(app);
  const page = await openTab('filo://preferences/preferences.html');
  const manda = (m) => page.evaluate((x) => chrome.runtime.sendMessage({ ...x, type: SN_MSG.MSG[x.type] }), m);
  const vedi = async (n) => { const s = await impostazioni(app); console.log('>>', n, s.theme, s.tts.rate, JSON.stringify((await grezze(app))._toccate)); };
  await manda({ type: 'UPDATE_SETTINGS', settings: { theme: 'system' } }); await vedi('scelto system (codice)');
  await manda({ type: 'UPDATE_SETTINGS', settings: { tts: { rate: 1.2 } } }); await vedi('rate 1.2');
  await manda({ type: 'RESET_SETTINGS' }); await vedi('ripristino');
  const ultimo = () => app.evaluate(async () => { const R = globalThis.SN_REGISTRO_CAMBI; await R.attesa?.(); const l = [...await R.lista()].sort((a, b) => b.ts - a.ts); return { id: l[0].id, frasi: globalThis.SN_CAMBI.frase(l[0]), r: await R.annulla(l[0].id) }; });
  console.log('>>', JSON.stringify(await ultimo()).slice(0, 600)); await vedi('annullato il ripristino');
  metti({ theme: 'light', 'tts.rate': 0.8 }); await rileggi(app); await vedi('owner cambia: le scelte restano');
  await manda({ type: 'UPDATE_SETTINGS', settings: { theme: 'x' }, partenza: ['theme', 'tts.rate', 'security.blockPopups', '__proto__.a', 'nonce'] }); await vedi('partenza doppia');
});

test('chat owner: elenco parole della conferma e più voci', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await daOwner(app);
  metti({ 'tabColor.opacita_tab': 0.2 });
  await rileggi(app);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'a', name: 'impostazioni', arguments: JSON.stringify({ azione: 'per_tutti', chiave: 'colore delle tab', valore: 'predefinito' }) }] },
    { text: 'Ok.' },
  ]);
  const h = await home(app);
  await chiedi(h, 'riporta il colore delle schede al predefinito per tutti');
  await h.waitForTimeout(3000);
  await h.screenshot({ path: 'tests/.shots/g2-chat.png' });
  console.log('>> chiamate', (await chiamateAlModello(app)).length, stato.scritture);
});

test('gestione: modifica in corso mentre arriva un cambio', async ({ app, openTab }) => {
  await daOwner(app);
  const g = await openTab(GESTIONE);
  await apriScheda(g, 'partenze');
  const n = g.locator('.mg-pz-riga[data-voce="tts.rate"] input');
  await n.waitFor();
  await n.fill('1.7');
  metti({ 'tts.rate': 1.3, theme: 'dark' });
  await rileggi(app);
  await g.waitForTimeout(500);
  console.log('>> in corso', await n.inputValue(), await g.locator('.mg-pz-riga[data-voce="theme"] select').inputValue());
  await n.press('Enter');
  await g.waitForTimeout(700);
  console.log('>> dopo', await n.inputValue(), JSON.stringify(stato.partenze), stato.registro.length);
  await g.locator('.mg-pz-riga[data-voce="tts.rate"] .mg-pz-nome').click({ button: 'right' });
  await g.waitForTimeout(300);
  await g.screenshot({ path: 'tests/.shots/g2-menu.png' });
});

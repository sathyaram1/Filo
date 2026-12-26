// Esplorazione del giro 2 (si cancella).
import { test } from '../../fixtures/electron.mjs';
import { accendi, spegni, azzera, metti, rileggi, impostazioni, grezze } from './finto.mjs';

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
  const lista = () => app.evaluate(async () => { const R = globalThis.SN_REGISTRO_CAMBI; await R.attesa?.(); return (await R.lista()).map((e) => ({ id: e.id, f: globalThis.SN_CAMBI.frase(e), cambi: e.cambi })); });
  const annulla = (id) => app.evaluate((_, x) => globalThis.SN_REGISTRO_CAMBI.annulla(x), id);
  await manda({ type: 'UPDATE_SETTINGS', settings: { theme: 'system' } }); await vedi('scelto system (codice)');
  await manda({ type: 'UPDATE_SETTINGS', settings: { tts: { rate: 1.2 } } }); await vedi('rate 1.2');
  await manda({ type: 'RESET_SETTINGS' }); await vedi('ripristino');
  const l = await lista();
  console.log('>>', JSON.stringify(l));
  const rip = l.find((e) => e.cambi.length === 2 && e.cambi.some((c) => c.chiave === 'theme' && c.dopo === 'dark')) || l.at(-1);
  console.log('>>', JSON.stringify(await annulla(rip.id)).slice(0, 300)); await vedi('annullato il ripristino');
  metti({ theme: 'light', 'tts.rate': 0.8 }); await rileggi(app); await vedi('owner cambia: le scelte restano');
  // tornare alla partenza quando la partenza e la scelta coincidono, poi annullare
  metti({ theme: 'light' }); await rileggi(app);
  await manda({ type: 'UPDATE_SETTINGS', settings: { theme: 'light' }, partenza: ['theme'] }); await vedi('torna');
  const l2 = await lista();
  console.log('>>', JSON.stringify(await annulla((l2.at(-1).cambi[0]?.dopo === 'light' ? l2.at(-1) : l2[0]).id)).slice(0, 300)); await vedi('annullato il torna');
});

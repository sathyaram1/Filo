// #1007 giro 1 — un'applicazione segnata «mai» non si guarda nemmeno con «guarda lo schermo» quando il titolo della sua
// finestra non porta il nome dell'applicazione (sul Mac è la regola). Finto solo il sistema delle catture; il driver
// finto dice di chi è ogni finestra, come in usa-computer-applicazioni.spec.mjs.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { driverFinto } from '../../helpers/cuaDriverFinto.mjs';

test.skip(process.platform === 'win32', 'il driver finto è uno script sh');

const D = driverFinto(test, 'filo-v1007-schermo-');

test('r1 la finestra di una «mai» col titolo senza il nome dell\'applicazione non si elenca e non si sceglie in «guarda lo schermo»', async ({ app }) => {
  test.setTimeout(90_000);
  D.scena([{ id: 6161, app: 'Banca Sella', titolo: 'Conto corrente' }, { id: 4242, app: 'Blocco note', titolo: 'Appunti - Blocco note' }], []);
  const page = await home(app);
  await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { schermo: { guarda: true }, altreApp: { enabled: true, applicazioni: { 'Banca Sella': 'mai' } } } }));
  await expect.poll(async () => (await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.ALTRE_APP_STATO }))).stato.fase,
    { timeout: 20_000 }).toBe('pronto');

  const esito = await app.evaluate(async (electron) => {
    const { createRequire } = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const req = createRequire(path.join(electron.app.getAppPath(), 'package.json'));
    const Schermo = req(path.join(electron.app.getAppPath(), 'src/main/services/schermo.js'));
    const img = () => ({ isEmpty: () => false, getSize: () => ({ width: 800, height: 600 }), toBitmap: () => Buffer.alloc(800 * 600 * 4, 200), resize: () => img(), toJPEG: () => Buffer.from('jpeg') });
    const fonti = [
      { id: 'window:61:0', nome: 'Conto corrente', tipo: 'finestra', displayId: '' },
      { id: 'window:42:0', nome: 'Appunti - Blocco note', tipo: 'finestra', displayId: '' },
      { id: 'screen:1:0', nome: 'Entire screen', tipo: 'schermo', displayId: '1' },
    ];
    const sistema = {
      piattaforma: () => 'win32', wayland: () => false, permessoMac: () => 'granted',
      chiediPermessoMac: async () => {}, apriPannello: async () => {},
      fonti: async ({ tipi = ['window', 'screen'], lato = 0 } = {}) => fonti
        .filter((f) => tipi.includes(f.tipo === 'schermo' ? 'screen' : 'window'))
        .map((f) => ({ ...f, immagine: lato > 0 ? img() : null })),
      finestreFilo: () => [], maniglieFilo: () => [], schermi: () => ({ primario: '1', conFilo: '1', lato: 1920 }), delicata: async () => '',
    };
    const S = Schermo.crea({ sistema });
    const settings = await globalThis.SN_STORAGE.getSettings();
    const r = await S.prepara({ type: 'VEDI_SCHERMO' }, { settings, chiave: 'v1007' });
    const elenco = ((r && r.esito && r.esito.output && r.esito.output.elenco) || []).map((v) => v.nome);
    const scelta = { type: 'VEDI_SCHERMO', finestra: 'Conto corrente' };
    await S.prepara(scelta, { settings, chiave: 'v1007b' });
    return { elenco, scelta: scelta._finestra ? scelta._finestra.nome : null };
  });
  expect(esito.elenco, 'il Blocco note resta guardabile').toContain('Appunti - Blocco note');
  expect(esito.elenco, 'la finestra della banca non si elenca').not.toContain('Conto corrente');
  expect(esito.scelta, 'la finestra della banca non si sceglie').toBeNull();
});

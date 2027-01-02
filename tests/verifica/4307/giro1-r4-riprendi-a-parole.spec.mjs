// «Riprendi il download» chiesto a Filo: su uno che aspetta e su uno fermo fa ciò che fa «Riprova» sulla riga.
import { test, expect } from './filo.mjs';
import { corpoACaso, impronta, serverCheCade, MB } from '../../helpers/serverCheCade.mjs';

const aParole = (filo, comando, cerca) => filo.app.evaluate(({ BrowserWindow }, [c, q]) => {
  const richiedi = process.getBuiltinModule('node:module').createRequire(`${process.cwd()}/x.js`);
  return richiedi(`${process.cwd()}/src/main/services/scaricamentiAParole.js`).esegui(BrowserWindow.getAllWindows().find((w) => w._filoTabs), c, q);
}, [comando, cerca]);

test('r4 a parole si riprende un download che aspetta e uno fermo su «Riprova»', async ({ filo }) => {
  test.setTimeout(180_000);
  const corpo = corpoACaso(6);
  const srv = await serverCheCade({ 'girato.mov': { corpo, riprese: true, etag: '"a"', pezzo: 24 * 1024 } });
  try {
    await filo.clicca(srv, 'girato.mov');
    await filo.oltre('girato.mov', MB);
    srv.cadi();
    await filo.diventa('girato.mov', 'waiting', 75_000);
    expect.soft(await aParole(filo, 'download_resume', 'girato')).toMatchObject({ ok: true });
    await filo.app.evaluate(() => globalThis.SN_HANDLE_MESSAGE(
      { type: globalThis.SN_MSG.MSG.UPDATE_SETTINGS, settings: { scaricamenti: { riprendiDaSoli: false } } }, { url: 'filo://preferences/preferences.html' },
    ));
    await filo.diventa('girato.mov', 'interrupted');
    srv.torna();
    expect(await aParole(filo, 'download_resume', 'girato')).toMatchObject({ ok: true });
    await filo.diventa('girato.mov', 'completed', 60_000);
    expect(filo.impronta('girato.mov')).toBe(impronta(corpo));
  } finally { await srv.close(); }
});

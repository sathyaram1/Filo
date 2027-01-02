// Esplorazione del giro 2 (usa e getta): immagini dello schermo.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const FOTO = 'tests/fixtures/marchi/foto-astronauta.jpg';
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));
const schermo = (n) => { try { execFileSync('import', ['-window', 'root', `tests/.shots/v4487-${n}.png`]); } catch (e) { console.log('schermo', e.message); } };
const sistema = (app, piattaforma, chi) => app.evaluate(({ shell }, { piattaforma: p, chi: c }) => {
  const rq = process.mainModule.require;
  const { prova } = rq(rq('node:path').join(process.cwd(), 'src/main/services/doppioClic.js'));
  const filo = { win32: 'Filo.Pagina', darwin: 'ai.filo.desktop', linux: 'filo-apri.desktop' }[p];
  const NOMI = { filo: { chi: filo, nome: 'Filo' }, foto: { chi: 'eog.desktop', nome: 'Visore' }, web: { chi: 'firefox.desktop', nome: 'Firefox' } };
  prova.piattaforma = p;
  prova.programmi = Object.fromEntries(Object.entries(c).map(([e, x]) => [e, NOMI[x]]));
  shell.openExternal = async () => {};
}, { piattaforma, chi });
const CHI = { jpg: 'foto', png: 'foto', gif: 'web', pdf: 'filo', html: 'web', js: 'foto', mp3: 'foto' };

for (const tema of ['light', 'dark']) {
  test(`schermo ${tema}`, async ({ app, shell, openTab }) => {
    await app.evaluate(async (_e, t) => { await globalThis.SN_STORAGE.updateSettings({ theme: t }); }, tema);
    await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) { w.setOpacity(1); w.setPosition(0, 0); } });
    await sistema(app, 'win32', CHI);
    await home(app);
    const jpg = join(cartellaTemporanea('filo-v4487-'), 'nipote.jpg'); copyFileSync(FOTO, jpg);
    await app.evaluate(async ({ BrowserWindow }, p) => {
      const rq = process.mainModule.require; const j = (f) => rq(rq('node:path').join(process.cwd(), f));
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); const F = j('src/main/services/fileDelComputer.js');
      await F.apriDaUnClic(w, F.indirizzoDi(p), { inFilo: true });
      await j('src/main/services/doppioClic.js').proponi([p], w);
    }, jpg);
    await attendi(2000);
    schermo(`proposta-${tema}`);
    const prefs = await openTab('filo://preferences/preferences.html#sec-doppio-clic');
    await attendi(1500);
    await prefs.locator('.dc-riga[data-tipo="foto"]').click({ button: 'right' });
    await attendi(900);
    schermo(`menu-foto-${tema}`);
    await prefs.keyboard.press('Escape');
    await prefs.locator('.dc-riga[data-tipo="testi"]').click();
    await attendi(1200);
    schermo(`testi-${tema}`);
    await prefs.locator('.dc-riga[data-tipo="testi"]').click({ button: 'right' });
    await attendi(900);
    schermo(`menu-testi-${tema}`);
    expect(1).toBe(1);
  });
}

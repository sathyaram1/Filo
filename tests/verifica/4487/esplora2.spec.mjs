// Esplorazione del giro 2 (usa e getta): le voci del tasto destro.
import { test } from '../../fixtures/electron.mjs';

test('menu', async ({ app, openTab }) => {
  await app.evaluate(() => {
    const rq = process.mainModule.require;
    const { prova } = rq(rq('node:path').join(process.cwd(), 'src/main/services/doppioClic.js'));
    prova.piattaforma = 'linux';
    prova.programmi = { jpg: { chi: 'eog.desktop', nome: 'Visore' }, png: { chi: 'filo-apri.desktop', nome: 'Filo' }, pdf: { chi: 'filo-apri.desktop', nome: 'Filo' }, mp3: { chi: 'vlc.desktop', nome: '<img src=x onerror=alert(1)>' } };
  });
  const prefs = await openTab('filo://preferences/preferences.html#sec-doppio-clic');
  await prefs.waitForTimeout(1200);
  console.log(await prefs.locator('.dc-riga[data-tipo="audio"]').innerText());
  for (const id of ['foto', 'pdf', 'audio', 'testi']) {
    await prefs.locator(`.dc-riga[data-tipo="${id}"]`).click({ button: 'right' });
    await prefs.waitForTimeout(800);
    const m = app.windows().find((w) => w.url().startsWith('filo://menu/'));
    console.log(id, await m.evaluate(() => { const o = []; const giu = (r) => r.querySelectorAll('*').forEach((e) => { const t = e.getAttribute('aria-label') || e.title; if (t) o.push(t); if (e.shadowRoot) giu(e.shadowRoot); }); giu(document); return o; }));
    await prefs.keyboard.press('Escape');
    await prefs.waitForTimeout(300);
  }
});

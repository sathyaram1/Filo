import { test } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { home } from '../../helpers/chatFinta.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const SOLA = `<!doctype html><meta charset="utf-8"><title>Sola</title><p>ciao</p><script>
const d = []; const dillo = (x) => { d.push(x); document.title = 'E ' + d.join(' | '); };
addEventListener('load', () => setTimeout(() => {
  dillo('attiva ' + navigator.userActivation.isActive + ' fuoco ' + document.hasFocus());
  navigator.clipboard.writeText('rubato').then(() => dillo('copia ok'), (e) => dillo('copia ' + e));
  document.documentElement.requestFullscreen().then(() => dillo('pieno ok'), (e) => dillo('pieno ' + e));
}, 1500));
</script>`;
const INTERNA = `<!doctype html><meta charset="utf-8"><button id="b">x</button><script>
b.onclick = () => navigator.clipboard.writeText('x').then(() => { window.r = 'ok'; }, (e) => { window.r = String(e); });
window.info = () => ({ policy: document.featurePolicy.allowsFeature('clipboard-write'), origin: location.origin, r: window.r });
</script>`;

test('esplora', async ({ app, openTab, testServer }) => {
  const c = cartellaTemporanea('filo-3128-e-');
  writeFileSync(join(c, 'sola.html'), SOLA);
  writeFileSync(join(c, 'i.html'), INTERNA);
  writeFileSync(join(c, 'fuori.html'), `<!doctype html><title>f</title><p>k</p><iframe name="src" src="i.html" allow="clipboard-write"></iframe><iframe name="tutti" src="i.html" allow="clipboard-write *"></iframe><iframe name="niente" src="i.html"></iframe>`);
  await home(app);
  await app.evaluate(({ session }) => {
    globalThis.__log = [];
    const orig = globalThis.__orig = new Map();
    void session; void orig;
  });
  const apri = (f) => app.evaluate((_e, x) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url: x }, { parole: `aprimi ${x}` }), join(c, f));
  const titoli = () => app.evaluate(({ webContents }) => webContents.getAllWebContents().map((w) => w.getURL().slice(0, 60) + ' => ' + w.getTitle()));
  console.log(JSON.stringify((await apri('sola.html')).executed));
  await new Promise((r) => setTimeout(r, 6000));
  console.log('FILE', JSON.stringify(await titoli(), null, 1));
  await openTab(testServer.html(SOLA));
  await new Promise((r) => setTimeout(r, 6000));
  console.log('SITO', JSON.stringify(await titoli(), null, 1));
  await apri('fuori.html');
  await new Promise((r) => setTimeout(r, 3000));
  const p = app.windows().find((w) => w.url().endsWith('fuori.html'));
  for (const n of ['src', 'tutti', 'niente']) {
    const f = p.frame({ name: n });
    await f.locator('#b').click();
    await new Promise((r) => setTimeout(r, 700));
    console.log(n, JSON.stringify(await f.evaluate(() => window.info())));
  }
  togliCartella(c);
});

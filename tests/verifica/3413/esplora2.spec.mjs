// Esplorazione del giro 1 su #3413: si cancella prima della critica.
import { test } from '@playwright/test';
import { join } from 'node:path';
import { mkdirSync, readdirSync, statSync, readFileSync } from 'node:fs';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { gestioneGrande, avviaGrande, apriGestione, parolaInFondo } from '../../helpers/gestioneGrande.mjs';

const N = 1500;
const dormi = (page, ms) => page.evaluate((m) => new Promise((r) => setTimeout(r, m)), ms);

test('esplora2', async () => {
  test.setTimeout(900_000);
  const userData = cartellaTemporanea('filo-esplora2-');
  const dati = gestioneGrande(N, join(userData, 'documenti-finti.json'));
  const app = await avviaGrande(userData, dati);
  mkdirSync('tests/.shots', { recursive: true });
  const dico = (...a) => console.log('·', ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));
  try {
    const { page } = await apriGestione(app);
    const errori = [];
    page.on('pageerror', (e) => errori.push(String(e)));
    // La lista disegnata è quella che la pagina dice, nell'ordine, con i nomi di adesso.
    const controlla = async (nome) => {
      await dormi(page, 500);
      dico(nome, await page.evaluate(() => {
        const ids = Array.from(document.querySelectorAll('#mgList .mg-item')).map((e) => e.dataset.id);
        const voluti = window.__mgTest.currentOrder();
        const vuote = Array.from(document.querySelectorAll('#mgList .mg-item')).filter((e) => !e.textContent.trim()).length;
        const nomi = Array.from(document.querySelectorAll('#mgList .mg-item')).filter((e) => {
          const r = window.__mgTest.riga(e.dataset.id);
          return !r || e.querySelector('.mg-item-title')?.textContent !== r.name;
        }).length;
        const sel = Array.from(document.querySelectorAll('.mg-item--selected')).map((e) => e.dataset.id);
        const sc = [document.getElementById('mgList'), document.getElementById('mgList').parentElement].find((x) => x.scrollHeight > x.clientHeight + 4);
        return { ordine: JSON.stringify(ids) === JSON.stringify(voluti), n: ids.length, vuote, nomi, sel, scroll: sc ? Math.round(sc.scrollTop) : null, nascosta: document.getElementById('mgList').hidden };
      }));
    };
    const clic = (t) => page.locator(`[data-tab="${t}"]`).first().click();
    const scorriA = (y) => page.evaluate((y) => {
      const sc = [document.getElementById('mgList'), document.getElementById('mgList').parentElement].find((x) => x.scrollHeight > x.clientHeight + 4);
      if (sc) sc.scrollTop = y;
    }, y);
    const cambia = (righe) => app.evaluate((_e, { righe }) => {
      const ora = new Date().toISOString();
      for (const { id, ...c } of righe) Object.assign(globalThis.__docs.find((d) => d._id === id), c, { _updateTime: ora, updatedAt: ora });
    }, { righe });

    await clic('resolved'); await controlla('risolti');
    await scorriA(8000); await controlla('risolti scrollati');
    await clic('archived'); await controlla('archiviati dopo scroll');
    await clic('resolved'); await controlla('risolti di nuovo');
    for (const s of ['num', 'priority', 'creator', 'smart']) { await page.evaluate((x) => window.__mgTest.setSortMode(x), s); await controlla(`ordine ${s}`); }
    // Un giro che cambia una riga in fondo, col lungo elenco scrollato.
    await scorriA(9000);
    await cambia([{ id: 'f101', name: dati.cifra('Nome nuovo f101') }, { id: 'f801', name: dati.cifra('Nome nuovo f801') }]);
    await page.evaluate(() => window.__mgTest.pollNow()); await controlla('giro con due nomi');
    // Ricerca, giro durante la ricerca, chiusura.
    await page.evaluate(() => document.getElementById('mgSearchToggle').click());
    await page.evaluate((q) => window.__mgTest.runSearch(q), parolaInFondo(1234));
    dico('ricerca', await page.locator('#mgList .mg-item').evaluateAll((e) => e.map((x) => x.dataset.id)));
    await cambia([{ id: 'f102', name: dati.cifra('Nome nuovo f102') }]);
    await page.evaluate(() => window.__mgTest.pollNow());
    dico('ricerca dopo giro', await page.locator('#mgList .mg-item').evaluateAll((e) => e.map((x) => x.dataset.id)));
    await page.locator('#mgList .mg-item').first().click();
    await dormi(page, 400);
    dico('dettaglio dalla ricerca intero', await page.locator('#mgDetail').evaluate((e, p) => e.textContent.includes(p), parolaInFondo(1234)));
    await page.evaluate(() => document.getElementById('mgSearchToggle').click()); await controlla('chiusa la ricerca');
    // Il testo di una riga cambia altrove: aperta mostra il nuovo, e la ricerca lo trova.
    await cambia([{ id: 'f103', text: dati.cifra(`${'parola '.repeat(300)} smeraldonuovo`) }]);
    await page.evaluate(() => window.__mgTest.pollNow());
    await page.evaluate(() => document.getElementById('mgSearchToggle').click());
    await page.evaluate((q) => window.__mgTest.runSearch(q), 'smeraldonuovo');
    dico('cerca testo cambiato', await page.locator('#mgList .mg-item').evaluateAll((e) => e.map((x) => x.dataset.id)));
    await page.evaluate((q) => window.__mgTest.runSearch(q), parolaInFondo(103));
    dico('cerca testo vecchio (vuoto atteso)', await page.locator('#mgList .mg-item').evaluateAll((e) => e.map((x) => x.dataset.id)));
    await page.evaluate(() => document.getElementById('mgSearchToggle').click());
    // Clic fulmineo su molte righe: il dettaglio è dell'ultima.
    await clic('resolved');
    await page.evaluate(() => { for (const e of Array.from(document.querySelectorAll('#mgList .mg-item')).slice(0, 15)) e.click(); });
    await dormi(page, 1200);
    dico('ultima aperta', await page.evaluate(() => {
      const id = document.querySelectorAll('#mgList .mg-item')[14].dataset.id;
      return { id, intero: document.getElementById('mgDetail').textContent.includes(`zaffiro${id.slice(1)}fine`), sel: document.querySelectorAll('.mg-item--selected').length };
    }));
    // La cancellazione altrove esce dalla lista e dal disco.
    await page.evaluate(() => window.__mgTest.ricarica());
    await app.evaluate(() => globalThis.__filoChiaroGestione.scritto());
    await dormi(page, 1500);
    const file = () => readdirSync(userData).filter((f) => f.startsWith('gestione-')).map((f) => [f, statSync(join(userData, f)).size, (statSync(join(userData, f)).mode & 0o777).toString(8)]);
    dico('file', file());
    dico('chiaro contiene il cancellando', readFileSync(join(userData, 'gestione-chiaro.json'), 'utf8').includes(parolaInFondo(777)));
    await app.evaluate(() => { const i = globalThis.__docs.findIndex((d) => d._id === 'f777'); globalThis.__docs.splice(i, 1); });
    await app.evaluate(() => {
      const FB = globalThis.SN_FEEDBACK;
      const vecchia = FB.listAllPaged;
      FB.listAllPaged = async (o) => vecchia(o);
    });
    await page.evaluate(() => window.__mgTest.ricarica());
    await app.evaluate(() => globalThis.__filoChiaroGestione.scritto());
    await dormi(page, 1500);
    dico('dopo la cancellazione', readFileSync(join(userData, 'gestione-chiaro.json'), 'utf8').includes(parolaInFondo(777)));
    await controlla('dopo la cancellazione');
    // Interi non arriva: il dettaglio lo dice?
    // Uscita: i file se ne vanno.
    const uscita = await page.evaluate(() => (window.filo?.message ? window.filo.message({ type: 'auth_signout' }) : null));
    await dormi(page, 1500);
    dico('uscita', uscita, file());
    dico('errori', errori);
    await page.screenshot({ path: 'tests/.shots/e2-fine.png' });
  } finally {
    await chiudiApp(app).catch(() => {});
    togliCartella(userData);
  }
});

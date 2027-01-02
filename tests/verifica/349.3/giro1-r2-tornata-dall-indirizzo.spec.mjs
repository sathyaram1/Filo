// r2: una scheda della pulizia tornata scrivendo il suo indirizzo non esce da ciò che «Riapri» e la scorciatoia ridanno.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const conTm = (app, js, arg) => app.evaluate(({ BrowserWindow }, { js, arg }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return new Function('tm', 'arg', `return (async () => { ${js} })()`)(tm, arg);
}, { js, arg });
const titoli = (shell) => shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).tabs.map((t) => t.title));
const fermo = () => new Promise((r) => setTimeout(r, 1000));

// La pulizia chiude Alfa e Beta, poi l'utente riapre Alfa scrivendone l'indirizzo.
async function alfaTornata({ app, shell, openTab, testServer }) {
  await home(app);
  const pag = (t) => testServer.html(`<!doctype html><title>${t}</title><h1>${t}</h1>`);
  const alfa = pag('Alfa');
  await openTab(alfa); await openTab(pag('Beta')); await openTab(pag('Resta'));
  await fermo();
  const giro = await conTm(app, `globalThis.SN_TAB_TRIAGE_DECIDE = async ({ tabs }) => ({ decisions: tabs.map((t, i) => ({ i, action: /Alfa|Beta/.test(t.title || '') ? 'archive' : 'keep', reason: 'prova' })) });
    return tm.runAutoTriage({ trigger: 'manual' });`);
  expect(giro.archived).toBe(2);
  await shell.evaluate((u) => window.filoShell.tabs.open(u), alfa);
  await expect.poll(() => titoli(shell), { timeout: 10_000 }).toContain('Alfa');
  await fermo();
  return pag;
}
const riapri = (app) => conTm(app, 'return tm.riapriPulizia(tm._ultimaPulizia.id)');

test('r2 tornata e lasciata aperta: dopo «Riapri» la scorciatoia non ne apre una seconda copia', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const f = { app, shell, openTab, testServer };
  await alfaTornata(f);
  await riapri(f.app);
  await expect.poll(() => titoli(f.shell)).toContain('Beta');
  await conTm(f.app, 'await tm.riapriChiusa()');
  await fermo();
  expect((await titoli(f.shell)).filter((t) => t === 'Alfa')).toHaveLength(1);
});

test('r2 tornata, portata su un\'altra pagina e chiusa: «Riapri» non la riporta', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const f = { app, shell, openTab, testServer };
  const pag = await alfaTornata(f);
  await conTm(f.app, 'tm.navigate(tm.activeId, arg)', pag('Gamma'));
  await expect.poll(() => titoli(f.shell)).toContain('Gamma');
  await fermo();
  await f.shell.evaluate(async () => { const t = (await window.filoShell.tabs.snapshot()).tabs.find((x) => x.title === 'Gamma'); await window.filoShell.tabs.close(t.id); });
  await riapri(f.app);
  await expect.poll(() => titoli(f.shell)).toContain('Beta');
  await fermo();
  expect(await titoli(f.shell)).not.toContain('Alfa');
});

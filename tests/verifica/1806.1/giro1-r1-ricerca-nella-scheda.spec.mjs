// #1806.1 giro 1 — chi lascia stare l'accesso e usa la scheda di Google come una scheda qualunque (cerca dalla barra,
// apre un risultato): la scheda è sua, e la fine dell'accesso non la chiude né la chiama «Accesso annullato».
import { test, expect } from '../../fixtures/electron.mjs';
import { googleFinto, schedeSu, indirizzoDellAccesso } from '../../helpers/googleFinto.mjs';

const ALTRO = 'altro-sito.test';
test.use({ hostInPiu: [ALTRO] });

async function avviaAccesso(shell) {
  await shell.evaluate(() => { window.__esito = window.filoShell.auth.signIn(); });
}

async function paginaSu(app, prefisso) {
  await expect.poll(() => app.windows().some((w) => { try { return w.url().startsWith(prefisso); } catch (_) { return false; } }), { timeout: 10_000 }).toBe(true);
  return app.windows().find((w) => { try { return w.url().startsWith(prefisso); } catch (_) { return false; } });
}

// La «ricerca» scritta nella barra della scheda d'accesso: una pagina del sito d'accesso (come google.com/search),
// coi risultati che portano fuori.
async function cercaEApriRisultato(app, shell, testServer) {
  const port = new URL(testServer.origin).port;
  const risultato = `http://${ALTRO}:${port}/` + testServer.html('<!doctype html><meta charset="utf-8"><title>Risultato</title><p id="letto">Articolo che sto leggendo</p>').split('/').pop();
  const ricerca = testServer.html(`<!doctype html><meta charset="utf-8"><title>Ricerca</title><a id="r" href="${risultato}">Primo risultato</a>`, { pubblico: true });
  const pagina = await googleFinto(app, testServer);
  await avviaAccesso(shell);
  await indirizzoDellAccesso(app, pagina);
  const [scheda] = await schedeSu(app, pagina);
  await shell.evaluate((a) => window.filoShell.tabs.navigate(a.id, a.url), { id: scheda.id, url: ricerca });
  const p = await paginaSu(app, ricerca);
  await p.locator('#r').click();
  await paginaSu(app, risultato);
  return { scheda, risultato };
}

test('r1 la scheda col risultato aperto resta quando l\'accesso lasciato a metà scade', async ({ app, shell, testServer }) => {
  // I dieci minuti dell'attesa dell'accesso, accorciati.
  await app.evaluate(() => {
    const vero = globalThis.setTimeout;
    globalThis.setTimeout = (fn, ms, ...a) => vero(fn, ms === 10 * 60 * 1000 ? 3000 : ms, ...a);
  });
  const { risultato } = await cercaEApriRisultato(app, shell, testServer);
  const r = await shell.evaluate(() => window.__esito);
  expect(r.code).toBe('scaduto');
  await new Promise((res) => setTimeout(res, 1000));
  expect((await schedeSu(app, risultato)).length, 'la scheda che l\'utente stava leggendo è sparita').toBe(1);
});

test('r1 chiudere la scheda col risultato non dice «Accesso annullato», e il profilo non la riporta davanti come l\'accesso', async ({ app, shell, testServer }) => {
  const { scheda } = await cercaEApriRisultato(app, shell, testServer);
  const riportata = await app.evaluate(() => {
    const M = process.getBuiltinModule('module');
    const k = Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x));
    return M._cache[k].exports.tornaAllaScheda();
  });
  expect.soft(riportata, 'il clic sul profilo riporta davanti il risultato come se fosse la pagina di Google').toBe(false);
  await shell.evaluate((id) => window.filoShell.tabs.close(id), scheda.id);
  const stato = await shell.evaluate(() => Promise.race([window.__esito, new Promise((r) => setTimeout(() => r('in attesa'), 1500))]));
  expect(stato && stato.code, 'chiusa una scheda qualunque, l\'accesso è dato per annullato').not.toBe('annullato');
});

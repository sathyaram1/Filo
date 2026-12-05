// #2876 giro 2, rilievo 1: un messaggio che arriva mentre Filo ricontrolla la pagina (gli 800 ms dopo una lettura con
// testo nuovo) viene segnato come già visto e non arriva mai al modello.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, ripristina } from '../../helpers/chatFinta.mjs';
import { CHAT, apri, accendi, modelloFintoDelMain, turniAlModello } from './aiuto-osserva.mjs';

// Le letture che l'osservatore fa della scheda, per mettere il messaggio nel momento giusto senza dipendere dai tempi.
async function spiaLetture(app) {
  await app.evaluate(() => {
    const rq = process.mainModule.require;
    const PR = rq(rq('node:path').join(process.cwd(), 'src/main/services/pageRead.js'));
    const orig = PR.testoDellaScheda;
    globalThis.__letture = [];
    PR.testoDellaScheda = async (wc) => { const r = await orig(wc); globalThis.__letture.push(String((r && r.testo) || '')); return r; };
  });
}
const lettoUnTesto = (app, pezzo) => expect.poll(() => app.evaluate((_e, p) => globalThis.__letture.some((t) => t.includes(p)), pezzo), { timeout: 20_000, intervals: [30] }).toBe(true);

test('r1 dopo «sta scrivendo», il messaggio che arriva subito dopo la lettura arriva a Filo', async ({ app, shell, testServer }) => {
  test.setTimeout(90_000);
  await home(app);
  await modelloFintoDelMain(app, [{ text: 'Niente da fare.' }]);
  const a = await apri(app, shell, testServer.html(CHAT('Gruppo', ['Marco: ciao'])));
  await spiaLetture(app);
  await accendi(shell, a.id);
  await a.page.waitForTimeout(2000);
  await a.page.evaluate(() => { const s = document.createElement('p'); s.id = 'sc'; s.textContent = 'Anna sta scrivendo…'; document.body.prepend(s); });
  await lettoUnTesto(app, 'Anna sta scrivendo');
  await a.page.evaluate(() => { document.getElementById('sc').remove(); window.aggiungi('Anna: metti Bohemian Rhapsody su YouTube'); });
  await expect.poll(async () => (await turniAlModello(app)).some((t) => t.includes('Anna: metti Bohemian Rhapsody')), { timeout: 20_000 }).toBe(true);
  await ripristina(app);
});

test('r1 due messaggi a un paio di secondi: anche il secondo arriva a Filo', async ({ app, shell, testServer }) => {
  test.setTimeout(90_000);
  await home(app);
  await modelloFintoDelMain(app, [{ text: 'Niente da fare.' }]);
  const a = await apri(app, shell, testServer.html(CHAT('Gruppo', ['Marco: ciao'])));
  await spiaLetture(app);
  await accendi(shell, a.id);
  await a.page.waitForTimeout(2000);
  await a.page.evaluate(() => window.aggiungi('Luca: Filo'));
  await lettoUnTesto(app, 'Luca: Filo');
  await a.page.evaluate(() => window.aggiungi('Luca: metti Don\'t Stop Me Now'));
  await expect.poll(async () => (await turniAlModello(app)).some((t) => t.includes('Luca: metti Don\'t Stop Me Now')), { timeout: 20_000 }).toBe(true);
  await ripristina(app);
});

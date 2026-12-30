// r2 di #3874, giro 1: in un modulo qualunque, con una casella semplice sola, il testo non torna più se è cambiata una
// scritta sopra. Su main tornava.
import { test, expect } from '../../fixtures/electron.mjs';
import { quanti, ricarica } from '../../helpers/editorDelSito.mjs';

test.describe.configure({ mode: 'parallel' });
test.setTimeout(90_000);

const T = '<textarea name="messaggio" class="scrivi" style="width:420px;height:60px"></textarea>';
const LUNGO = 'Prima di scriverci guarda se la risposta è già fra le domande più frequenti: rispondiamo di solito entro due giorni lavorativi, dal lunedì al venerdì.';
const lista = (l) => l.map((x) => `<li>${x}</li>`).join('');
const PAGINE = {
  'il saluto in cima': [`<h1 id="s"></h1><p>Apri una segnalazione</p><label>Descrivi il problema</label>${T}`, 'Buongiorno Mario', 'Buonasera Mario'],
  'la testata, prima «Accedi» e poi il nome': [`<header><b>Forum del giardino</b> <a id="s"></a></header><h1>Nuova discussione</h1><p>Scrivi il tuo messaggio</p>${T}`, 'Accedi', 'Ciao Mario'],
  'la frase del giorno': [`<p id="s"></p><h1>Contattaci</h1><p>Il tuo messaggio</p>${T}`, 'Chi dorme non piglia pesci', 'Una rondine non fa primavera'],
  'un avviso che se ne va': [`<p id="s"></p><h1>Contattaci</h1><p>Il tuo messaggio</p>${T}`, 'La sessione sta per scadere, salva il lavoro', ''],
  'gli articoli consigliati fra un articolo lungo e i commenti': [`<article><h1>La torta di mele</h1>${`<p>${LUNGO}</p>`.repeat(8)}</article><h3>Leggi anche</h3><ul id="s"></ul><h3>Lascia un commento</h3>${T}`,
    lista(['Il pane fatto in casa senza impasto e senza fatica', 'Dieci idee per la merenda dei bambini a scuola', 'Come scegliere le mele giuste al mercato']),
    lista(['Le crostate di marmellata più buone di Roma', 'Il segreto della pasta frolla che non si rompe', 'Biscotti di Natale da preparare con gli amici'])],
};
for (const [nome, [html, prima, poi]] of Object.entries(PAGINE)) {
  test(`r2 cambia ${nome}: il testo della casella torna`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><title>Modulo</title></head><body style="padding:24px;font-family:sans-serif">${html}<script>document.getElementById('s').innerHTML = localStorage.v ? ${JSON.stringify(poi).replaceAll('</', '<\\/')} : ${JSON.stringify(prima).replaceAll('</', '<\\/')};</script></body></html>`);
    await page.locator('.scrivi').click();
    await page.keyboard.type('un testo lungo che non voglio perdere');
    await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
    await page.evaluate(() => { localStorage.v = '1'; });
    await ricarica(page);
    await expect.poll(() => page.locator('.scrivi').inputValue(), { timeout: 9000 }).toBe('un testo lungo che non voglio perdere');
  });
}

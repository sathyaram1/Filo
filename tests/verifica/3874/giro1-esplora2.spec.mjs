// Esplorazione della verifica di #3874, giro 1, seconda parte: elenco vero di una chat, moduli con più testo, riquadri.
import { test, expect } from '../../fixtures/electron.mjs';
import { EDITOR, quanti, ricarica } from '../../helpers/editorDelSito.mjs';

test.describe.configure({ mode: 'parallel' });
test.setTimeout(90_000);

const CAMPO = {
  casella: '<textarea name="risposta" class="scrivi" style="width:420px;height:60px"></textarea>',
  editor: EDITOR('class="scrivi" role="textbox" aria-label="Rispondi"'),
};
const testo = (dove, sel) => dove.locator(sel).evaluate((b) => (b.value ?? b.innerText).trim());
const torna = (p, sel, t) => expect.poll(() => testo(p, sel), { timeout: 9000 }).toBe(t);
const vuota = async (p, sel) => { await p.waitForTimeout(4000); expect(await testo(p, sel)).toBe(''); };
const salvato = (app, n = 1) => expect.poll(() => quanti(app), { timeout: 8000 }).toBe(n);

// Un sito di messaggi con sei conversazioni e l'anteprima; `prima` e `poi` l'ordine dell'elenco, `scrive` a chi arriva
// un messaggio nuovo.
const NOMI = { anna: 'Anna Bianchi', ufficio: 'Ufficio tecnico', palestra: 'Palestra', luca: 'Luca Rossi', mamma: 'Mamma', scuola: 'Scuola' };
const CHAT = (campo, prima, poi, scrive) => `<!doctype html><html><head><meta charset="utf-8"><title>Messaggi</title></head><body style="padding:24px;font-family:sans-serif">
<h1>Posta</h1><div id="chi"></div><div id="chat"></div><script>
const N = ${JSON.stringify(NOMI)};
const M = { ufficio: ['Buongiorno, il preventivo è pronto', 'Lo mandiamo al solito indirizzo'], palestra: ['Il corso di domani è annullato'], anna: ['Allora stasera vieni a cena?', 'Fammi sapere entro le sei'], luca: ['Ti presto il trapano sabato'], mamma: ['Hai mangiato?'], scuola: ['Riunione dei genitori giovedì'] };
let ordine = ${JSON.stringify(prima)};
if (localStorage.nuovo) { M.${scrive}.push('Ho preso il pesce, ti va bene?'); ordine = ${JSON.stringify(poi)}; }
document.getElementById('chi').innerHTML = ordine.map((c) => '<div class="c" data-c="' + c + '"><b>' + N[c] + '</b><p>' + M[c].at(-1) + '</p></div>').join('');
for (const d of document.querySelectorAll('.c')) d.onclick = () => { const c = d.dataset.c;
  document.getElementById('chat').innerHTML = '<h2>' + N[c] + '</h2>' + M[c].map((t) => '<p>' + t + '</p>').join('') + ${JSON.stringify(CAMPO[campo])}; };
</script></body></html>`;
const giri = {
  'Anna è la prima e scrive ancora': [['anna', 'ufficio', 'palestra', 'luca', 'mamma', 'scuola'], ['anna', 'ufficio', 'palestra', 'luca', 'mamma', 'scuola'], 'anna'],
  'Anna è a metà elenco e sale in cima': [['ufficio', 'palestra', 'anna', 'luca', 'mamma', 'scuola'], ['anna', 'ufficio', 'palestra', 'luca', 'mamma', 'scuola'], 'anna'],
  'Anna è l\'ultima e sale in cima': [['ufficio', 'palestra', 'luca', 'mamma', 'scuola', 'anna'], ['anna', 'ufficio', 'palestra', 'luca', 'mamma', 'scuola'], 'anna'],
  'scrive un altro, l\'ultimo dell\'elenco': [['anna', 'ufficio', 'palestra', 'luca', 'mamma', 'scuola'], ['scuola', 'anna', 'ufficio', 'palestra', 'luca', 'mamma'], 'scuola'],
  'due conversazioni sole, scrive l\'altro': [['anna', 'ufficio'], ['ufficio', 'anna'], 'ufficio'],
};
for (const [nome, [prima, poi, scrive]] of Object.entries(giri)) for (const campo of ['casella', 'editor']) {
  test(`elenco (${campo}): ${nome}`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, CHAT(campo, prima, poi, scrive));
    await page.locator('.c[data-c=anna]').click();
    await page.locator('.scrivi').click();
    await page.keyboard.type('arrivo alle otto');
    await salvato(app);
    await page.evaluate(() => { localStorage.nuovo = '1'; });
    await ricarica(page);
    await page.locator('.c[data-c=anna]').click();
    await torna(page, '.scrivi', 'arrivo alle otto');
  });
}

// Moduli veri: tante scritte ferme, una che cambia.
const MODULO = (html, js) => `<!doctype html><html><head><meta charset="utf-8"><title>Modulo</title></head><body style="padding:24px;font-family:sans-serif">${html}<script>const V = localStorage.v || '0'; const s = document.getElementById('s'); ${js}</script></body></html>`;
const LUNGO = 'Prima di scriverci guarda se la risposta è già fra le domande più frequenti: rispondiamo di solito entro due giorni lavorativi, dal lunedì al venerdì.';
const T = CAMPO.casella;
const moduli = {
  'saluto in cima, poi tante istruzioni': [`<h1 id="s"></h1><h2>Assistenza</h2><p>${LUNGO}</p><label>Nome</label> <input name="n"><br><label>Descrivi il problema</label>${T}`, `s.textContent = V === '0' ? 'Buongiorno Mario' : 'Buonasera Mario';`],
  'articolo lungo, articoli consigliati sopra i commenti': [`<article><h1>La torta di mele</h1>${`<p>${LUNGO}</p>`.repeat(8)}</article><h3>Leggi anche</h3><ul id="s"></ul><h3>Lascia un commento</h3>${T}`,
    `s.innerHTML = (V === '0' ? ['Il pane fatto in casa senza impasto e senza fatica', 'Dieci idee per la merenda dei bambini a scuola', 'Come scegliere le mele giuste al mercato'] : ['Le crostate di marmellata più buone di Roma', 'Il segreto della pasta frolla che non si rompe', 'Biscotti di Natale da preparare con gli amici']).map((x) => '<li>' + x + '</li>').join('');`],
  'domanda di un sito domande e risposte, altra risposta arrivata sopra': [`<h1>Come tolgo la ruggine?</h1><p>${LUNGO}</p><h2 id="s"></h2><div id="r"></div><h2>La tua risposta</h2>${T}`,
    `s.textContent = V === '0' ? 'Nessuna risposta' : 'Una risposta'; document.getElementById('r').innerHTML = V === '0' ? '' : '<p>Prova con aceto e bicarbonato</p>';`],
  'post del social nuovo, la casella «A cosa stai pensando» in cima': [`<h1>Bacheca</h1><p id="s"></p>${T}<p>Altro</p>`, `s.textContent = V === '0' ? 'Oggi è il compleanno di Gianni' : 'Oggi è il compleanno di Teresa';`],
};
for (const [nome, [html, js]] of Object.entries(moduli)) {
  test(`modulo vero: ${nome}`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, MODULO(html, js));
    await page.locator('.scrivi').click();
    await page.keyboard.type('un testo lungo che non voglio perdere');
    await salvato(app);
    await page.evaluate(() => { localStorage.v = '1'; });
    await ricarica(page);
    await torna(page, '.scrivi', 'un testo lungo che non voglio perdere');
  });
}

// Riquadro d'altro sito, primo gesto dalla tastiera, e l'editor.
for (const campo of ['casella', 'editor']) test(`riquadro (${campo}): il primo clic è su «Rispondi»`, async ({ app, openTab, testServer }) => {
  const dentro = testServer.html(`<!doctype html><html><head><meta charset="utf-8"></head><body>${['anna', 'carla'].map((c) => `<div id="${c}"><b>${c}</b><p>Auguri!</p><p>Mi piace · Condividi con gli amici · Segnala questo commento</p><a href="#" class="rispondi">Rispondi</a><div class="qui"></div></div>`).join('')}
    <script>for (const m of document.querySelectorAll('div[id]')) m.querySelector('.rispondi').onclick = (e) => { e.preventDefault(); setTimeout(() => { m.querySelector('.qui').innerHTML = ${JSON.stringify(CAMPO[campo])}; m.querySelector('.scrivi').focus(); }, 300); };</script></body></html>`, { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><body><p>Un articolo</p><iframe src="${dentro}" style="width:600px;height:500px"></iframe></body>`);
  const r = () => page.frames().find((f) => f.url().split('#')[0] === dentro);
  await expect.poll(() => Boolean(r())).toBe(true);
  await r().locator('#carla .rispondi').click();
  await expect(r().locator('#carla .scrivi')).toBeFocused();
  await page.keyboard.type('questa è per Carla');
  await salvato(app);
  await ricarica(page);
  await expect.poll(() => (r() ? r().locator('#anna .rispondi').count().catch(() => 0) : 0)).toBe(1);
  await r().locator('#anna .rispondi').click();
  await page.waitForTimeout(600);
  await vuota(r().page ? { waitForTimeout: (n) => page.waitForTimeout(n), locator: (s) => r().locator(s) } : page, '#anna .scrivi');
  await r().locator('#carla .rispondi').click();
  await expect(r().locator('#carla .scrivi')).toHaveCount(1);
  await torna(r(), '#carla .scrivi', 'questa è per Carla');
});

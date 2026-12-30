// r3 di #3874, giro 1: basta che cambi una riga appena sopra la casella (un «mi piace» sotto il messaggio, l'ultima voce
// dell'elenco delle conversazioni) e il testo non torna al suo posto.
import { test, expect } from '../../fixtures/electron.mjs';
import { EDITOR, quanti, ricarica } from '../../helpers/editorDelSito.mjs';

test.describe.configure({ mode: 'parallel' });
test.setTimeout(90_000);

const CAMPO = {
  casella: '<textarea name="risposta" class="scrivi" style="width:420px;height:60px"></textarea>',
  editor: EDITOR('class="scrivi" role="textbox" aria-label="Rispondi"'),
};
const testo = (dove, sel) => dove.locator(sel).evaluate((b) => (b.value ?? b.innerText).trim());
const CHAT = (campo, prima, poi, scrive) => `<!doctype html><html><head><meta charset="utf-8"><title>Messaggi</title></head><body style="padding:24px;font-family:sans-serif">
<h1>Posta</h1><div id="chi"></div><div id="chat"></div><script>
const N = { anna: 'Anna Bianchi', ufficio: 'Ufficio tecnico', palestra: 'Palestra' };
const M = { ufficio: ['Buongiorno, il preventivo è pronto', 'Lo mandiamo al solito indirizzo'], palestra: ['Il corso di domani è annullato'], anna: ['Allora stasera vieni a cena?', 'Fammi sapere entro le sei'] };
let ordine = ${JSON.stringify(prima)};
if (localStorage.nuovo) { M.${scrive}.push('Ti va bene se ci sentiamo dopo?'); ordine = ${JSON.stringify(poi)}; }
document.getElementById('chi').innerHTML = ordine.map((c) => '<div class="c" data-c="' + c + '">' + N[c] + '</div>').join('');
for (const d of document.querySelectorAll('.c')) d.onclick = () => { const c = d.dataset.c;
  document.getElementById('chat').innerHTML = '<h2>' + N[c] + '</h2>' + M[c].map((t) => '<p>' + t + '</p>').join('') + ${JSON.stringify(CAMPO[campo])}; };
</script></body></html>`;
for (const campo of ['casella', 'editor']) test(`r3 (${campo}) sotto il messaggio di Carla è comparso «Piace a Gianni»: la risposta a Carla torna`, async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><title>Discussione</title></head><body style="padding:24px;font-family:sans-serif"><h1>Buon compleanno a Luca</h1><div id="el"></div><script>
    const M = [['anna', 'Anna', 'Ci vediamo alle otto davanti al cinema, chi viene con me?'], ['carla', 'Carla', 'Io porto il dolce, qualcuno è allergico alle noci oppure al latte?']];
    document.getElementById('el').innerHTML = M.map(([id, n, t]) => '<div id="' + id + '" class="msg"><b>' + n + '</b><p>' + t + '</p>' + (localStorage.piace && id === 'carla' ? '<p>Piace a Gianni</p>' : '') + '<a href="#" class="rispondi">Rispondi</a><div class="qui"></div></div>').join('');
    for (const m of document.querySelectorAll('.msg')) m.querySelector('.rispondi').onclick = (e) => { e.preventDefault(); const q = m.querySelector('.qui'); if (!q.firstChild) q.innerHTML = ${JSON.stringify(CAMPO[campo])}; q.firstChild.focus(); };
    </script></body></html>`);
  await page.locator('#carla .rispondi').click();
  await page.keyboard.type('per carla');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await page.evaluate(() => { localStorage.piace = '1'; });
  await ricarica(page);
  await page.locator('#carla .rispondi').click();
  await expect.poll(() => testo(page, '#carla .scrivi'), { timeout: 9000 }).toBe('per carla');
});

for (const campo of ['casella', 'editor']) for (const [nome, prima, poi, scrive] of [
  ['scrive un altro, e sale in cima all\'elenco', ['anna', 'ufficio'], ['ufficio', 'anna'], 'ufficio'],
  ['Anna era l\'ultima, scrive e sale in cima', ['palestra', 'ufficio', 'anna'], ['anna', 'palestra', 'ufficio'], 'anna'],
]) test(`r3 (${campo}) ${nome}: il testo per Anna torna da Anna`, async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, CHAT(campo, prima, poi, scrive));
  await page.locator('.c[data-c=anna]').click();
  await page.locator('.scrivi').click();
  await page.keyboard.type('arrivo alle otto');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await page.evaluate(() => { localStorage.nuovo = '1'; });
  await ricarica(page);
  await page.locator('.c[data-c=anna]').click();
  await expect.poll(() => testo(page, '.scrivi'), { timeout: 9000 }).toBe('arrivo alle otto');
});

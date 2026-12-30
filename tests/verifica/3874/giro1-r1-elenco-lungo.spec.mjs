// r1 di #3874, giro 1: in una chat con tante conversazioni in elenco il testo non torna più nella sua, anche se nella
// pagina non è cambiato niente.
import { test, expect } from '../../fixtures/electron.mjs';
import { EDITOR, quanti, ricarica } from '../../helpers/editorDelSito.mjs';

test.describe.configure({ mode: 'parallel' });
test.setTimeout(90_000);

const CAMPO = {
  casella: '<textarea name="risposta" class="scrivi" style="width:420px;height:60px"></textarea>',
  editor: EDITOR('class="scrivi" role="textbox" aria-label="Rispondi"'),
};
const testo = (dove, sel) => dove.locator(sel).evaluate((b) => (b.value ?? b.innerText).trim());
const NOMI = ['Anna Bianchi', 'Ufficio tecnico', 'Palestra', 'Luca Rossi', 'Mamma', 'Scuola', 'Giulia Verdi', 'Marco Neri', 'Condominio', 'Nonna Pina', 'Dottor Sala', 'Teresa Longo', 'Gianni Costa', 'Calcetto', 'Paolo Greco', 'Sara Fontana', 'Idraulico', 'Elena Serra', 'Coro', 'Davide Riva', 'Zia Rosa', 'Martina Gallo', 'Biblioteca', 'Fabio Leone', 'Irene Conti', 'Veterinario', 'Simone Ferri', 'Laura Marino', 'Trattoria', 'Pietro Villa'];
const CHAT = (campo, subito) => `<!doctype html><html><head><meta charset="utf-8"><title>Messaggi</title></head><body style="padding:24px;font-family:sans-serif">
<h1>Posta</h1><div id="chi" style="float:left;width:280px"></div><div id="chat" style="margin-left:300px"></div><script>
const N = ${JSON.stringify(NOMI)}; const M = N.map((n) => ['Ciao da ' + n, 'Ci sentiamo dopo']); M[0] = ['Allora stasera vieni a cena?', 'Fammi sapere entro le sei'];
if (localStorage.nuovo) M[0].push('Ho preso il pesce, ti va bene?');
document.getElementById('chi').innerHTML = N.map((n, i) => '<div class="c" data-c="' + i + '">' + n + '</div>').join('');
const apri = (i) => { document.getElementById('chat').innerHTML = '<h2>' + N[i] + '</h2>' + M[i].map((t) => '<p>' + t + '</p>').join('') + ${JSON.stringify(CAMPO[campo])}; };
for (const d of document.querySelectorAll('.c')) d.onclick = () => apri(d.dataset.c);
if (${subito}) apri(0);
</script></body></html>`;

for (const campo of ['casella', 'editor']) for (const subito of [false, true]) for (const nuovo of [false, true]) {
  test(`r1 trenta conversazioni (${campo}), la prima ${subito ? 'già aperta' : 'aperta con un clic'}, ${nuovo ? 'arrivato un messaggio nuovo' : 'niente di nuovo'}: il testo torna`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, CHAT(campo, subito));
    if (!subito) await page.locator('.c[data-c="0"]').click();
    await page.locator('.scrivi').click();
    await page.keyboard.type('arrivo alle otto');
    await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
    if (nuovo) await page.evaluate(() => { localStorage.nuovo = '1'; });
    await ricarica(page);
    if (!subito) await page.locator('.c[data-c="0"]').click();
    await expect.poll(() => testo(page, '.scrivi'), { timeout: 9000 }).toBe('arrivo alle otto');
  });
}

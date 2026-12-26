// #3063 giro 2, r1: lo stesso commento contato più volte quando attorno al suo testo cambia una scritta (l'ora, il link per
// rispondere, «Mostra risposte»), fuori da YouTube e Reddit.
import { test, expect } from '../../fixtures/electron.mjs';
import { doc, ARTICOLO, tuttiICommenti } from './aiuti.mjs';

const volte = (testo, cosa) => testo.split(cosa).length - 1;

test('r1 un link dentro il commento apre le risposte e cambia nome', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const r = await tuttiICommenti(app, testServer.html(doc(`${ARTICOLO}<section id="comments"><h2>6 commenti</h2><div class="comment-list">${[1, 2].map((i) => `<div class="comment"><p>parere ${i}</p><a href="#" class="apri">Mostra 2 risposte</a><div class="replies"></div></div>`).join('')}</div></section>
<script>document.querySelectorAll('.apri').forEach((a, i) => a.onclick = (e) => { e.preventDefault(); a.nextElementSibling.innerHTML = '<div class="comment"><p>risposta A' + i + '</p></div><div class="comment"><p>risposta B' + i + '</p></div>'; a.textContent = 'Nascondi 2 risposte'; });</script>`)));
  expect(r.testo).toContain('risposta B1');
  expect(volte(r.testo, 'parere 1')).toBe(1);
  expect(r.raccolti).toBe(6);
});

test('r1 l\'ora accanto al commento cambia mentre Filo raccoglie', async ({ app, testServer }) => {
  test.setTimeout(120_000);
  const r = await tuttiICommenti(app, testServer.html(doc(`${ARTICOLO}<section id="comments"><ol class="comment-list">${[1, 2, 3].map((i) => `<li class="comment"><b>P${i}</b> <time class="t">1 secondo fa</time><p>opinione ${i}</p></li>`).join('')}</ol></section>
<script>let s = 1; setInterval(() => { s++; document.querySelectorAll('.t').forEach((t) => { t.textContent = s + ' secondi fa'; }); }, 1000);</script>`)));
  expect(volte(r.testo, 'opinione 1')).toBe(1);
  expect(r.raccolti).toBe(3);
});

test('r1 la scheda di chi è entrato e la copia senza accessi scrivono lo stesso commento con un\'altra ora e un altro link', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const url = testServer.html(doc(`${ARTICOLO}<section id="comments"><h2>5 commenti</h2><ol class="comment-list" id="l"></ol></section><script>
const dentro = document.cookie.includes('dentro=1');
document.getElementById('l').innerHTML = [1, 2, 3, 4, 5].map((i) => '<li class="comment"><b>Persona ' + i + '</b> <time>' + (dentro ? '5 minuti fa' : '9 minuti fa') + '</time><p>parere numero ' + i + '</p><a href="#r">' + (dentro ? 'Rispondi' : 'Accedi per rispondere') + '</a></li>').join('');</script>`));
  const page = await openTab(url);
  await page.evaluate(() => { document.cookie = 'dentro=1'; location.reload(); });
  await expect(page.locator('body')).toContainText('5 minuti fa');
  const r = await tuttiICommenti(app, url);
  expect(volte(r.testo, 'parere numero 1')).toBe(1);
  expect(r.raccolti).toBe(5);
});

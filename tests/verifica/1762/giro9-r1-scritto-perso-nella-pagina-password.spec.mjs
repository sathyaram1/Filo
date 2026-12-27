// Giro 9, rilievo 1 (#1762): nella pagina Password un clic altrove non perde in silenzio ciò che l'utente ha scritto.
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi, salvate } from '../../helpers/cassaforte.mjs';

const VOCI = { accessi: [
  { origine: 'https://banca.example', utente: 'anna', password: 'Gatto-Blu-47!' },
  { origine: 'https://posta.example', utente: 'bea', password: 'Altra-Cosa-9' },
] };

async function apri(app, openTab) {
  await riempi(app, VOCI);
  const page = await openTab('filo://password/password.html');
  await page.waitForSelector('body[data-pronto="1"]');
  return page;
}
const riga = (page, t) => page.locator('.pw-riga', { hasText: t });
// Quello che l'utente legge: un avviso o un errore a schermo, o il testo ancora nel suo campo.
const visto = (page, scritto) => page.evaluate((s) => {
  const c = (el) => el && el.checkVisibility() && el.textContent.trim();
  return !!c(document.getElementById('flash')) || [...document.querySelectorAll('.pw-errore')].some(c)
    || [...document.querySelectorAll('.pw-modulo input')].some((i) => i.checkVisibility() && i.value === s);
}, scritto);

test('r1 una modifica che non si può salvare si vede anche passando a un’altra voce', async ({ app, openTab }) => {
  const page = await apri(app, openTab);
  await riga(page, 'banca.example').click();
  await page.locator('input[name="origine"]').fill('facebook');
  await riga(page, 'posta.example').click();
  await expect.poll(() => visto(page, 'facebook'), { timeout: 5000, message: 'la modifica è sparita senza una parola' }).toBe(true);
});

test('r1 una voce nuova scritta a metà non sparisce passando a un’altra voce', async ({ app, openTab }) => {
  const page = await apri(app, openTab);
  const aggiungi = page.locator('#sez-accessi .pw-titolo button').last();
  await aggiungi.click();
  await page.locator('input[name="origine"]').fill('nuovo.example');
  await page.locator('input[name="utente"]').fill('carla');
  await page.locator('input[name="password"]').fill('Password-Nuova-1');
  await riga(page, 'posta.example').click();
  await expect.poll(async () => {
    if ((await salvate(app)).accessi.some((x) => x.utente === 'carla') || await visto(page, 'nuovo.example')) return true;
    // O la ritrova dov'era, premendo di nuovo «Aggiungi».
    await aggiungi.click();
    return visto(page, 'nuovo.example');
  }, { timeout: 5000, message: 'sito, nome e password scritti sono spariti senza una parola' }).toBe(true);
});

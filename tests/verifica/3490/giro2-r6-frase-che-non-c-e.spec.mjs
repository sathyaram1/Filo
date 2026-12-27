import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { chatAccanto } from '../../helpers/chatAccanto.mjs';
import { apri } from './aiuti.mjs';

test('r6 — se la frase citata da Filo non è nel documento, chi clicca il numero di pagina lo viene a sapere', async ({ app }) => {
  await home(app);
  const p = await apri(app, Array.from({ length: 4 }, (_, i) => ({ testi: [[60, 700, 14, `Pagina ${i + 1}: il contratto dura un anno`]] })));
  await modelloFinto(app, [{ text: `Il recesso costa 300 euro ([p. 3](${p.url().split('#')[0]}#p=3&t=il+recesso+costa+300+euro)).` }]);
  await p.locator('#domanda').fill('quanto costa il recesso?');
  await p.keyboard.press('Enter');
  const chat = await chatAccanto(app);
  await chat.getByRole('link', { name: 'p. 3' }).click({ timeout: 15_000 });
  await expect(p.locator('#numero')).toHaveText('3 di 4');
  // Dove lo si dica, nel lettore o nella chat, lo decide chi corregge.
  const detto = async () => (await Promise.all([p, chat].map((x) => x.evaluate(() => {
    const tutto = (n) => [...n.querySelectorAll('*')].map((e) => (e.shadowRoot ? `${e.shadowRoot.textContent} ${tutto(e.shadowRoot)}` : '')).join(' ');
    // Gli avvisi di Filo stanno accanto al corpo, non dentro.
    const accanto = [...document.documentElement.children].filter((e) => e !== document.head && e !== document.body).map((e) => e.textContent).join(' ');
    return `${document.body.innerText} ${accanto} ${tutto(document)}`;
  })))).join(' ');
  await expect.poll(detto, { timeout: 5000 }).toMatch(/non (?:è|c['’]è|si trova|ho trovato|trovo|l['’]ho trovat|compare)|(?:frase|passaggio)[^.]{0,40}non/i);
});

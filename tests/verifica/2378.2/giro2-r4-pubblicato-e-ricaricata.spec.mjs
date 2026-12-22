// #2378.2, giro 2, r4 — un commento pubblicato non ricompare quando è il sito a ricaricare la pagina per mostrarlo.
import { test, expect } from '../../fixtures/electron.mjs';
import { EDITOR, quanti, scrive, testo } from '../../helpers/editorDelSito.mjs';

test('r4 pubblicato, e il sito ricarica da sé la stessa pagina: l\'editor resta vuoto', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"></head><body style="padding:24px"><h2>Il post del giorno sulle torte di mele</h2><ul id="l"></ul>
    ${EDITOR()}<button id="p">Pubblica</button><script>
    const l = JSON.parse(localStorage.getItem('l') || '[]'); for (const t of l) { const li = document.createElement('li'); li.textContent = t; document.getElementById('l').append(li); }
    document.getElementById('p').onclick = () => { l.push(document.getElementById('box').innerText.trim()); localStorage.setItem('l', JSON.stringify(l)); setTimeout(() => location.reload(), 300); };
    </script></body></html>`);
  await scrive(page, app, 'bella ricetta');
  await page.locator('#p').click();
  await expect(page.locator('#l li')).toHaveText('bella ricetta', { timeout: 8000 });
  await page.waitForTimeout(6000);
  expect({ testo: await testo(page), tenuti: await quanti(app) }).toEqual({ testo: '', tenuti: 0 });
});

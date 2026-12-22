// Esplorazione: le stesse porte con una casella semplice (textarea), per sapere se c'erano già su main.
import { test, expect } from '../../fixtures/electron.mjs';

const pagina = ({ bozza = false, dopo = 'svuota', chiusa = false } = {}) => `<!doctype html><html><body style="padding:24px"><h2>Il post del giorno sulle torte di mele</h2>
<button id="apri">Commenta</button><div id="qui"></div><button id="invia">Invia</button><ul id="mandati"></ul>
<script>
  const qui = document.getElementById('qui'); const ed = () => document.getElementById('box');
  function monta() { const b = document.createElement('textarea'); b.id = 'box'; b.setAttribute('aria-label', 'Scrivi un commento'); b.style = 'width:420px;height:80px';
    b.addEventListener('input', () => { if (${bozza}) localStorage.setItem('bozza', b.value); });
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); invia(); } }); qui.replaceChildren(b); }
  function invia() { const t = ed().value; if (!t) return; localStorage.removeItem('bozza');
    const li = document.createElement('li'); li.textContent = t; document.getElementById('mandati').append(li);
    if (${JSON.stringify(dopo)} === 'svuota') ed().value = ''; else if (${JSON.stringify(dopo)} === 'rimonta') monta(); else qui.replaceChildren(); }
  document.getElementById('invia').onclick = invia;
  document.getElementById('apri').onclick = () => { if (!ed()) monta(); ed().focus(); };
  if (!${chiusa}) monta();
  const b0 = localStorage.getItem('bozza'); if (b0) ed().value = b0;
</script></body></html>`;
const testo = (page) => page.evaluate(() => document.getElementById('box')?.value ?? null);
async function ricarica(page) { await page.reload(); await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1'); }

for (const [nome, o] of [['bozza del sito prima', { bozza: true }], ['rimontata', { dopo: 'rimonta' }], ['chiusa', { dopo: 'chiude', chiusa: true }]]) {
  test(`casella ${nome}: inviata, non torna`, async ({ openTab, testServer }) => {
    const page = await testServer.openReady(openTab, pagina(o));
    if (o.chiusa) await page.locator('#apri').click();
    await page.locator('#box').click();
    await page.keyboard.type('bella ricetta');
    await page.waitForTimeout(2000);
    if (o.bozza) { await ricarica(page); await page.waitForTimeout(1500); await page.locator('#box').click(); }
    await page.keyboard.press('Enter');
    await expect(page.locator('#mandati li')).toHaveText('bella ricetta');
    await page.waitForTimeout(3000);
    const subito = await testo(page);
    await ricarica(page);
    if (o.chiusa) await page.locator('#apri').click();
    await page.waitForTimeout(3000);
    expect({ subito, dopo: await testo(page) }).toEqual({ subito: o.chiusa ? null : '', dopo: '' });
  });
}

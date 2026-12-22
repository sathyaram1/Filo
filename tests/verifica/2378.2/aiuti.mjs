// Pagina e gesti comuni alle prove di #2378.2 sugli editor dei siti.
import { expect } from '../../fixtures/electron.mjs';

export const quanti = (app) => app.evaluate(async () => {
  const rq = process.mainModule.require;
  const T = rq(rq('node:path').join(process.cwd(), 'src/main/services/testoDeiCampi.js'));
  return (await T.stato()).campi;
});

// Un commento o una chat: Invio o «Invia» mandano. `bozza`: ms dopo cui il sito rimette la sua (-1 mai); `modo`:
// 'sostituisce' | 'aggiunge'; `lento`: ms prima che il sito confermi; `dopo`: 'svuota' | 'rimonta' | 'chiude' (il
// riquadro sparisce e si riapre con «Commenta»); `chiusa`: nasce chiuso.
export const pagina = ({ bozza = -1, lento = 0, dopo = 'svuota', modo = 'sostituisce', chiusa = false } = {}) => `<!doctype html><html><head><title>Chat</title></head>
<body style="margin:0;padding:24px;font-family:sans-serif"><h2>Il post del giorno sulle torte di mele</h2>
<button id="apri">Commenta</button><div id="qui"></div><button id="invia">Invia</button><ul id="mandati"></ul><p id="vuoto" style="height:200px">Testo della pagina</p>
<script>
  const qui = document.getElementById('qui');
  const ed = () => document.getElementById('box');
  function salva() { if (${bozza} >= 0) localStorage.setItem('bozza', ed().innerText.trim()); }
  function monta() {
    const b = document.createElement('div');
    b.id = 'box'; b.contentEditable = 'true'; b.setAttribute('role', 'textbox'); b.setAttribute('aria-label', 'Scrivi un commento');
    b.style = 'width:420px;min-height:60px;border:1px solid #999';
    b.addEventListener('input', salva);
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); invia(); } });
    qui.replaceChildren(b);
  }
  function invia() {
    const t = ed().innerText.trim();
    if (!t) return;
    localStorage.removeItem('bozza');
    setTimeout(() => {
      const li = document.createElement('li'); li.textContent = t; document.getElementById('mandati').append(li);
      if (${JSON.stringify(dopo)} === 'svuota') ed().textContent = '';
      else if (${JSON.stringify(dopo)} === 'rimonta') monta();
      else qui.replaceChildren();
    }, ${lento});
  }
  document.getElementById('invia').onclick = invia;
  document.getElementById('apri').onclick = () => { if (!ed()) monta(); ed().focus(); };
  if (!${chiusa}) monta();
  const b0 = localStorage.getItem('bozza');
  if (b0 && ${bozza} >= 0) setTimeout(() => { ed().textContent = ${JSON.stringify(modo)} === 'aggiunge' && ed().innerText.trim() ? ed().innerText.trim() + '\\n' + b0 : b0; }, ${bozza});
</script></body></html>`;

export const testo = (page) => page.evaluate(() => { const b = document.getElementById('box'); return b ? b.innerText.replace(/\n+/g, '\n').trim() : null; });

export async function ricarica(page) {
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
}

export async function scrive(page, app, t) {
  await page.locator('#box').click();
  await page.keyboard.type(t);
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
}

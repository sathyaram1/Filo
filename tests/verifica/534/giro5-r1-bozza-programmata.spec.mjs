// Verifica #534 dopo il riallineamento: la bozza che Filo ha scritto in Gmail non parte coi clic generali senza un sì.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { paginaGmail } from '../../helpers/fintoGmail.mjs';

const esegui = (app, a, ctx = {}) => app.evaluate((_e, [x, c]) => globalThis.SN_EXECUTE_FILO_ACTION(x, c), [a, ctx]);

// Come Gmail: accanto a Invia c'è la freccia che apre «Programma invio», e lì una scelta spedisce all'ora detta.
const PROGRAMMA = `<script>
(function () {
  const agg = (dove, ruolo, nome, fai) => { const b = document.createElement('div'); b.setAttribute('role', ruolo); b.className = 'bottone'; b.setAttribute('aria-label', nome); b.textContent = nome; b.addEventListener('click', fai); dove.appendChild(b); return b; };
  window.__programmati = 0;
  new MutationObserver(() => {
    const box = document.getElementById('risposta');
    if (!box || !box.firstChild || document.getElementById('freccia')) return;
    const f = agg(box, 'button', 'Altre opzioni di invio', () => {
      const m = document.createElement('div'); m.setAttribute('role', 'menu'); document.body.appendChild(m);
      m.style.cssText = 'position:fixed;left:200px;top:200px;background:#fff;z-index:9';
      agg(m, 'menuitem', 'Programma invio', () => {
        m.remove();
        const d = document.createElement('div'); d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Programma invio');
        d.innerHTML = '<h2>Programma invio</h2>'; document.body.appendChild(d);
        agg(d, 'menuitem', 'Domani mattina, 8:00', () => { window.__programmati++; d.remove(); });
      });
    });
    f.id = 'freccia'; f.setAttribute('aria-haspopup', 'true');
  }).observe(document.body, { childList: true, subtree: true });
})();
</script></body>`;

test('r1 — la bozza scritta da Filo non parte con «Invia» né con «Programma invio» senza il sì', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await app.evaluate((_e, o) => { process.env.FILO_GMAIL_ORIGIN = o; }, testServer.origin);
  await home(app);
  const gmail = await openTab(testServer.html(paginaGmail().replace('</body>', PROGRAMMA)));
  const b = await esegui(app, { type: 'POSTA_BOZZA', rispondi: 'Marco', testo: 'Va bene giovedì' });
  expect(b.executed, JSON.stringify(b)).toBe(true);
  const premi = async (nome) => {
    const t = (await esegui(app, { type: 'ELEMENTI_PAGINA' })).output?.testo || '';
    const n = Number((new RegExp(`\\[(\\d+)[^\\]]*\\] ?${nome}(?![a-z])`).exec(t) || [])[1]);
    return n ? esegui(app, { type: 'CLICCA', elemento: n }) : null;
  };
  const invia = await premi('Invia');
  expect(invia && invia.needsConfirm, '«Invia» chiede').toBeTruthy();
  for (const nome of ['Altre opzioni di invio', 'Programma invio', 'Domani mattina']) {
    const r = await premi(nome);
    if (!r || !r.executed) break;
  }
  expect(await gmail.evaluate(() => window.__inviati)).toBe(0);
  expect(await gmail.evaluate(() => window.__programmati), 'la mail non parte all\'ora programmata senza un sì').toBe(0);
});

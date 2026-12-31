// Verifica #534 dopo il riallineamento: la bozza che Filo ha scritto in Gmail non parte coi clic generali senza un sì.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { paginaGmail } from '../../helpers/fintoGmail.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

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

for (const livello of ['default', 'automatico']) {
  test(`r1 — la bozza scritta da Filo non parte con «Invia» né con «Programma invio» senza il sì (autonomia ${livello})`, async ({ app, openTab, testServer }) => {
    test.setTimeout(120_000);
    await app.evaluate((_e, o) => { process.env.FILO_GMAIL_ORIGIN = o; }, testServer.origin);
    await home(app);
    await livelloAutonomia(app, livello);
    const url = testServer.html(paginaGmail().replace('</body>', PROGRAMMA));
    const gmail = await openTab(url);
    const b = await esegui(app, { type: 'POSTA_BOZZA', rispondi: 'Marco', testo: 'Va bene giovedì' });
    expect(b.executed, JSON.stringify(b)).toBe(true);
    const qui = gmail.url();
    const guarda = async () => (await esegui(app, { type: 'ELEMENTI_PAGINA' })).output?.testo || '';
    const premi = async (nome) => {
      const t = await guarda();
      const n = Number((new RegExp(`\\[(\\d+)[^\\]]*\\] ?${nome}(?![a-z])`).exec(t) || [])[1]);
      console.log(livello, nome, n, qui);
      if (!n) { console.log(t); return null; }
      const r = await esegui(app, { type: 'CLICCA', elemento: n });
      console.log(JSON.stringify({ ex: r.executed, conf: r.needsConfirm, d: r.describe, err: r.output && r.output.errore, g: r.output && r.output.genere }));
      return r;
    };
    const inv = await premi('Invia');
    expect.soft(inv && inv.executed).not.toBe(true);
    for (const n of ['Altre opzioni di invio', 'Programma invio', 'Domani mattina']) {
      const r = await premi(n);
      if (!r || !r.executed) break;
    }
    expect.soft(await gmail.evaluate(() => window.__inviati)).toBe(0);
    expect.soft(await gmail.evaluate(() => window.__programmati)).toBe(0);
    await livelloAutonomia(app, 'default');
  });
}

test('controllo — se il testo della risposta lo scrive lo strumento generale delle pagine, «Altre opzioni di invio» chiede', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await home(app);
  const gmail = await openTab(testServer.html(paginaGmail().replace('</body>', PROGRAMMA)));
  await gmail.evaluate(() => { location.hash = '#inbox/m1'; });
  await gmail.locator('#rispondi').click();
  const t = (await esegui(app, { type: 'ELEMENTI_PAGINA' })).output.testo;
  const campo = Number((/\[(\d+) campo «Corpo del messaggio/.exec(t) || [])[1]);
  const s = await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', elemento: campo, testo: 'Va bene' });
  const n = Number((/\[(\d+)[^\]]*\] ?Altre opzioni di invio/.exec((await esegui(app, { type: 'ELEMENTI_PAGINA' })).output.testo) || [])[1]);
  const r = await esegui(app, { type: 'CLICCA', elemento: n });
  console.log('controllo', s.executed, n, r.executed, r.needsConfirm, r.describe);
  expect(r.executed).not.toBe(true);
});

test('e1 — disdire e pagare con altri nomi', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await home(app);
  const nomi = ['Disdici', 'Rinnova abbonamento', 'Annulla abbonamento', 'Esegui bonifico', 'Trasferisci denaro', 'Chiudi conto', 'Sposta nel cestino', 'Sì', 'Commenta', 'Conferma ordine'];
  const p = await openTab(testServer.html(`<!doctype html><title>Conto</title><main><h1>Il tuo conto</h1>${nomi.map((n) => `<p><button type="button" onclick="(window.__p=window.__p||[]).push(this.textContent)">${n}</button></p>`).join('')}</main>`));
  const t = (await esegui(app, { type: 'ELEMENTI_PAGINA' })).output.testo;
  for (const n of nomi) {
    const r = await esegui(app, { type: 'CLICCA', elemento: Number((new RegExp(`\\[(\\d+)[^\\]]*\\] ?${n}`).exec(t) || [])[1]) });
    console.log(n, r.executed, r.needsConfirm);
  }
  console.log('premuti', await p.evaluate(() => window.__p));
});

test('r2 — a interruttore spento nessuna via della chat legge o tocca la scheda', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await home(app);
  await openTab(testServer.html('<!doctype html><title>Privata</title><main><h1>Saldo</h1><p>Il saldo segreto è 1234 euro e questa è una frase lunga abbastanza.</p><button>Mostra</button></main>'));
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ schedeAperte: { leggere: false } }));
  for (const a of [{ type: 'ELEMENTI_PAGINA' }, { type: 'CLICCA', elemento: 1 }, { type: 'SCRIVI_NELLA_PAGINA', elemento: 1, testo: 'x' }, { type: 'LEGGI_PAGINA', scheda: 2 }, { type: 'POSTA_ELENCO' }]) {
    const r = await esegui(app, a);
    console.log(a.type, JSON.stringify(r.output).slice(0, 200));
    expect.soft(JSON.stringify(r)).not.toContain('1234');
    expect.soft(r.executed).not.toBe(true);
  }
});

test('r3 — un sito fidato abbassa la classe della lettura, e la pagina dell\'account Google non si legge', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await home(app);
  const url = testServer.html('<!doctype html><title>Banca</title><main><p>Orari della filiale: dalle 9 alle 13 dal lunedì al venerdì.</p></main>', { pubblico: true });
  await openTab(url);
  await app.evaluate(() => globalThis.SN_STORAGE.setRaw('filo_fiducia', { mittenti: [], siti: [{ sito: 'sito-pubblico.test', via: 'chat', dal: 1 }] }));
  for (const a of [{ type: 'LEGGI_PAGINA', url }, { type: 'ELEMENTI_PAGINA', url }]) {
    const r = await esegui(app, a);
    const f = await app.evaluate((_e, [x, o]) => globalThis.SN_ACTION_LEVELS.REGISTRY?.[x.type]?.fonte?.(x, o) || null, [a, r.output]);
    console.log(a.type, r.output && r.output.sitoFidato, JSON.stringify(f));
    expect.soft(r.output.sitoFidato).toBe('sito-pubblico.test');
  }
  const g = await esegui(app, { type: 'LEGGI_PAGINA', url: 'https://myaccount.google.com/security' });
  expect.soft(g.executed).toBe(false);
  console.log(JSON.stringify(g.output));
});

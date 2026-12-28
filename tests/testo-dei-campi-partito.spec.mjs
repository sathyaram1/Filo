// #2378.3, #2378.4 — Filo sa se un messaggio è partito: quello inviato non ricompare, quello mai inviato non si butta. La
// stessa cosa in un editor e in una casella semplice, qualunque cosa il sito faccia del campo.
import { test, expect } from './fixtures/electron.mjs';
import { EDITOR, quanti, ricarica, scrive } from './helpers/editorDelSito.mjs';

test.describe.configure({ mode: 'parallel' });

const doc = (b) => `<!doctype html><html><head><meta charset="utf-8"><title>Blog</title></head><body style="margin:0;padding:24px;font-family:sans-serif">${b}
<script>const box = () => document.getElementById('box'); const leggi = () => { const b = box(); return (b.value ?? b.innerText).trim(); };
const metti = (t) => { const b = box(); if ('value' in b) b.value = t; else b.textContent = t; };
const pubblica = (t) => { const li = document.createElement('li'); li.textContent = t; document.getElementById('mandati').append(li); };
const spedisci = (t) => fetch(location.pathname + '?api=1', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ corpo: t }) });</script>`;
const CAMPI = {
  editor: EDITOR('id="box" role="textbox" aria-label="Scrivi un commento"'),
  textarea: '<textarea id="box" name="commento" aria-label="Scrivi un commento" style="width:420px;height:60px"></textarea>',
};
const valore = (page) => page.evaluate(() => { const b = document.getElementById('box'); return b ? (b.value ?? b.innerText).trim() : null; });
// Il tempo in cui Filo rimetterebbe un testo che tiene ancora: un editor aspetta un paio di secondi vuoto.
const ATTESA = 4500;
async function resta(page, app, atteso) {
  await page.waitForTimeout(ATTESA);
  expect({ campo: await valore(page), tenuti: await quanti(app) }).toEqual(atteso);
}
const VUOTO = { campo: '', tenuti: 0 };

for (const campo of ['editor', 'textarea']) {
  test.describe(campo, () => {
    test('la risposta a metà resta sotto il suo commento quando si preme «Rispondi» sotto quello accanto', async ({ app, openTab, testServer }) => {
      // Commenti corti: fra il campo aperto e l'altro «Rispondi» c'è poco testo, e il pulsante somiglia a quello che manda.
      const page = await testServer.openReady(openTab, doc(`<h2>Le torte di mele</h2>
        ${[['a', 'Marta: io ci metto la cannella'], ['b', 'Luca: burro']].map(([i, t]) => `<div><p>${t}</p><button class="r" data-i="${i}">Rispondi</button><div id="q-${i}"></div></div>`).join('')}`)
        + `<script>document.querySelectorAll('.r').forEach((b) => b.onclick = () => { document.querySelectorAll('[id^=q-]').forEach((q) => q.replaceChildren());
          document.getElementById('q-' + b.dataset.i).innerHTML = ${JSON.stringify(CAMPI[campo])}; box().focus(); });</script>`);
      await page.locator('.r').first().click();
      await scrive(page, app, 'la metto anche io, ma poca');
      await page.locator('.r').nth(1).click();
      await page.waitForTimeout(2500);
      expect({ sottoLuca: await valore(page), tenuti: await quanti(app) }).toEqual({ sottoLuca: '', tenuti: 1 });
      await ricarica(page);
      await page.locator('.r').first().click();
      await expect.poll(() => valore(page), { timeout: 9000 }).toBe('la metto anche io, ma poca');
    });

    test('una faccina scelta dal pulsante accanto non è un invio: chiuso il riquadro il commento torna', async ({ app, openTab, testServer }) => {
      const page = await testServer.openReady(openTab, doc(`<h2>Le torte di mele</h2><button id="apri">Commenta</button><div id="v"></div><p id="fuori" style="height:200px">fondo della pagina</p>`)
        + `<script>const v = document.getElementById('v'); document.getElementById('apri').onclick = () => {
          v.innerHTML = '<div>' + ${JSON.stringify(CAMPI[campo])} + '<button id="f">😀</button><button>Pubblica</button></div>'; box().focus();
          document.getElementById('f').onclick = () => { if ('value' in box()) box().value += '😀'; else box().append('😀'); }; };
        document.getElementById('fuori').onclick = () => v.replaceChildren();</script>`);
      await page.locator('#apri').click();
      await scrive(page, app, 'che buona la torta della nonna');
      await page.locator('#f').click();
      await page.waitForTimeout(3000);
      await page.locator('#fuori').click();
      await page.waitForTimeout(2500);
      expect(await quanti(app)).toBe(1);
      await ricarica(page);
      await page.locator('#apri').click();
      await expect.poll(() => valore(page), { timeout: 9000 }).toBe('che buona la torta della nonna😀');
    });

    test('pubblicato fuori da un modulo, e il sito ricarica da sé la stessa pagina: il campo resta vuoto', async ({ app, openTab, testServer }) => {
      const page = await testServer.openReady(openTab, doc(`<h2>Le torte di mele</h2><ul id="mandati"></ul>${CAMPI[campo]}<button id="p">Pubblica</button>`)
        + `<script>const l = JSON.parse(localStorage.getItem('l') || '[]'); l.forEach(pubblica);
          document.getElementById('p').onclick = async () => { await spedisci(leggi()); l.push(leggi()); localStorage.setItem('l', JSON.stringify(l)); location.reload(); };</script>`);
      await scrive(page, app, 'bella ricetta');
      await page.locator('#p').click();
      await expect(page.locator('#mandati li')).toHaveText('bella ricetta', { timeout: 8000 });
      await resta(page, app, VUOTO);
    });

    test('la bozza che il sito aveva rimesso, inviata con Invio senza ritoccarla, non ricompare', async ({ app, openTab, testServer }) => {
      const page = await testServer.openReady(openTab, doc(`<h2>Le torte di mele</h2><ul id="mandati"></ul>${CAMPI[campo]}`)
        + `<script>metti(localStorage.getItem('b') || ''); box().addEventListener('input', () => localStorage.setItem('b', leggi()));
          box().addEventListener('keydown', (e) => { if (e.key !== 'Enter') return; e.preventDefault(); const t = leggi(); localStorage.removeItem('b'); setTimeout(() => { pubblica(t); metti(''); }, 200); });</script>`);
      await scrive(page, app, 'ci vediamo alle otto');
      await ricarica(page);
      await page.waitForTimeout(2500);
      expect(await valore(page)).toBe('ci vediamo alle otto');
      await page.locator('#box').click();
      await page.keyboard.press('Enter');
      await expect(page.locator('#mandati li')).toHaveText('ci vediamo alle otto');
      await page.waitForTimeout(1000);
      await ricarica(page);
      await resta(page, app, VUOTO);
    });

    const inviatoE = async (dopo, { app, openTab, testServer }) => {
      const page = await testServer.openReady(openTab, doc('<h2>Le torte di mele</h2><ul id="mandati"></ul><button id="apri">Apri i commenti</button><div id="v"></div><button id="p">Pubblica</button>')
        + `<script>const v = document.getElementById('v'); const monta = () => { v.innerHTML = ${JSON.stringify(CAMPI[campo])}; };
          document.getElementById('apri').onclick = monta; monta();
          document.getElementById('p').onclick = () => { const t = leggi(); setTimeout(() => { pubblica(t); ${dopo}; }, 300); };</script>`);
      await scrive(page, app, 'bella ricetta');
      await page.locator('#p').click();
      await expect(page.locator('#mandati li')).toHaveText('bella ricetta');
      await expect.poll(() => quanti(app), { timeout: 4000 }).toBe(0);
      await page.locator('#apri').click();
      await resta(page, app, VUOTO);
    };
    test('inviato, e il sito mette un campo nuovo al posto del vecchio: il messaggio non ricompare', async ({ app, openTab, testServer }) => {
      await inviatoE('monta()', { app, openTab, testServer });
    });
    test('inviato, e il sito chiude il riquadro del commento: il messaggio non ricompare', async ({ app, openTab, testServer }) => {
      await inviatoE('v.replaceChildren()', { app, openTab, testServer });
    });

    // Il gesto qui non dice niente (un'icona senza nome, lontana dal campo): decide la richiesta che porta il testo.
    const conPulsante = (azione) => doc(`<h2>Le torte di mele</h2><ul id="mandati"></ul><button id="apri">Apri i commenti</button><div id="v">${CAMPI[campo]}</div>
      <article>${'<p>Una lunga ricetta della torta, con tutti i suoi passaggi spiegati uno per uno.</p>'.repeat(8)}</article><button id="p">➤</button>`)
      + `<script>const v = document.getElementById('v'); document.getElementById('apri').onclick = () => { v.innerHTML = ${JSON.stringify(CAMPI[campo])}; };
        document.getElementById('p').onclick = async () => { const t = leggi(); ${azione} };</script>`;

    test('una richiesta riuscita ha portato il testo al sito: il messaggio non ricompare, qualunque pulsante l\'abbia mandato', async ({ app, openTab, testServer }) => {
      const page = await testServer.openReady(openTab, conPulsante('v.replaceChildren(); await new Promise((ok) => setTimeout(ok, 800)); await spedisci(t); pubblica(t);'));
      await scrive(page, app, 'bella ricetta della nonna');
      await page.locator('#p').click();
      await expect(page.locator('#mandati li')).toHaveText('bella ricetta della nonna');
      await expect.poll(() => quanti(app), { timeout: 5000 }).toBe(0);
      await page.locator('#apri').click();
      await resta(page, app, VUOTO);
    });

    test('lo stesso pulsante senza che il testo arrivi al sito non lo butta', async ({ app, openTab, testServer }) => {
      const page = await testServer.openReady(openTab, conPulsante('v.replaceChildren(); await spedisci("clic"); pubblica("fatto");'));
      await scrive(page, app, 'bella ricetta della nonna');
      await page.locator('#p').click();
      await expect(page.locator('#mandati li')).toHaveText('fatto');
      await page.waitForTimeout(2500);
      expect(await quanti(app)).toBe(1);
      await ricarica(page);
      await expect.poll(() => valore(page), { timeout: 9000 }).toBe('bella ricetta della nonna');
    });

    // Il modulo di molti blog e forum: il browser lo manda, o il sito lo ferma e lo manda da sé.
    const nelModulo = async (script, { app, openTab, testServer }) => {
      const page = await testServer.openReady(openTab, doc(`<h2>Le torte di mele</h2><ul id="mandati"></ul>
        <form method="post" id="f"><input type="hidden" name="t" id="t">${CAMPI[campo]}<button>Pubblica</button></form>`)
        + `<script>const f = document.getElementById('f'); f.addEventListener('formdata', (e) => e.formData.set('t', leggi())); ${script}</script>`);
      await scrive(page, app, 'bella ricetta della nonna');
      if (script) {
        await page.locator('#f button').click();
        await expect(page.locator('#mandati li')).toHaveText('bella ricetta della nonna');
      } else {
        await Promise.all([page.waitForNavigation(), page.locator('#f button').click()]);
        await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
      }
      await expect.poll(() => quanti(app), { timeout: 5000 }).toBe(0);
      await resta(page, app, VUOTO);
    };
    test('dentro un modulo che il browser invia, il commento pubblicato lascia il disco e non ricompare', async ({ app, openTab, testServer }) => {
      await nelModulo('', { app, openTab, testServer });
    });
    test('dentro un modulo che il sito ferma e invia da sé, il commento pubblicato lascia il disco e non ricompare', async ({ app, openTab, testServer }) => {
      await nelModulo('f.onsubmit = async (e) => { e.preventDefault(); const t = leggi(); await spedisci(t); pubblica(t); metti(""); };', { app, openTab, testServer });
    });
  });
}

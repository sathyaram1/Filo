import { appendFileSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { EDITOR, quanti, ricarica, scrive } from '../../helpers/editorDelSito.mjs';

test.describe.configure({ mode: 'parallel' });
const T = 'bella ricetta della nonna';
const CAMPI = {
  editor: EDITOR('id="box" role="textbox" aria-label="Scrivi un commento"'),
  textarea: '<textarea id="box" name="commento" aria-label="Scrivi un commento" style="width:420px;height:60px"></textarea>',
};
const valore = (page) => page.evaluate(() => { const b = document.getElementById('box'); return b ? (b.value ?? b.innerText).trim() : null; });
const pronta = (page) => page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
const doc = (b) => `<!doctype html><html><head><meta charset="utf-8"><title>Sito</title></head><body style="padding:24px;font-family:sans-serif">${b}</body></html>`;
const riquadro = (campo, bottoni, gesti) => doc(`<h2>Le torte di mele</h2><ul id="mandati"></ul><button id="apri">Apri i commenti</button><div id="v"></div><p id="stato"></p><p id="fuori" style="height:200px">fondo della pagina</p>
<script>const box = () => document.getElementById('box'); const leggi = () => { const b = box(); return (b.value ?? b.innerText).trim(); };
const metti = (t) => { const b = box(); if ('value' in b) b.value = t; else b.textContent = t; };
const pubblica = (t) => { const li = document.createElement('li'); li.textContent = t; document.getElementById('mandati').append(li); };
const spedisci = (t, u = location.pathname + '?api=1') => fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ corpo: t }) });
const v = document.getElementById('v'); const chiudi = () => v.replaceChildren(); const stato = (t) => { document.getElementById('stato').textContent = t; };
const su = (id, fai) => { document.getElementById(id).onclick = fai; };
const monta = () => { v.innerHTML = '<div>' + ${JSON.stringify(CAMPI[campo])} + ${JSON.stringify(bottoni)} + '</div>'; box().focus(); ${gesti} };
su('apri', () => { if (!box()) monta(); }); su('fuori', chiudi);</script>`);
async function apre({ app, openTab, testServer }, html) {
  const page = await testServer.openReady(openTab, html);
  await page.locator('#apri').click();
  await scrive(page, app, T);
  return page;
}
async function dopo(page, app, torna = () => ricarica(page)) {
  await page.waitForTimeout(2500);
  const tenuti = await quanti(app);
  await torna();
  await page.locator('#apri').click();
  await page.waitForTimeout(4500);
  return { campo: await valore(page), tenuti };
}
const TENUTO = { campo: T, tenuti: 1 };
const esito = (visto, atteso) => {
  appendFileSync('/tmp/claude-0/-home-user-Filo/da6283fd-e3aa-5d76-9d6a-aecf312e5bda/scratchpad/esiti.jsonl', `${JSON.stringify({ lato: process.cwd(), caso: test.info().titlePath.slice(1).join(' › '), visto })}\n`);
  expect(visto).toEqual(atteso);
};

for (const campo of ['editor', 'textarea']) {
  test.describe(campo, () => {
    const anteprima = '<button id="a">Anteprima</button><button id="p">Pubblica</button>';
    const gesti = `su('a', async () => { await spedisci(leggi()); stato('Anteprima pronta'); });`;
    test('A1 anteprima via POST, poi clic fuori', async ({ app, openTab, testServer }) => {
      const page = await apre({ app, openTab, testServer }, riquadro(campo, anteprima, gesti));
      await page.locator('#a').click();
      await expect(page.locator('#stato')).toHaveText('Anteprima pronta');
      await page.waitForTimeout(1500);
      await page.locator('#fuori').click();
      esito(await dopo(page, app), TENUTO);
    });
    test('A2 anteprima via POST, poi un collegamento altrove', async ({ app, openTab, testServer }) => {
      const page = await apre({ app, openTab, testServer }, riquadro(campo, `${anteprima}<a id="l" href="?altra=1">Le regole</a>`, gesti));
      const partenza = page.url();
      await page.locator('#a').click();
      await expect(page.locator('#stato')).toHaveText('Anteprima pronta');
      await page.waitForTimeout(1500);
      await page.locator('#l').click();
      await expect.poll(() => page.url()).toContain('altra=1');
      await pronta(page);
      esito(await dopo(page, app, async () => { await page.goto(partenza); await pronta(page); }), TENUTO);
    });
    test('A3 anteprima in una linguetta che nasconde la casella, poi un collegamento altrove', async ({ app, openTab, testServer }) => {
      const page = await apre({ app, openTab, testServer }, riquadro(campo, '<button role="tab" id="s">Scrivi</button><button role="tab" id="a">Anteprima</button><button id="p">Commenta</button><a id="l" href="?altra=1">Le regole</a>',
        `su('a', async () => { await spedisci(leggi()); box().style.display = 'none'; stato('Anteprima pronta'); });`));
      const partenza = page.url();
      await page.locator('#a').click();
      await expect(page.locator('#stato')).toHaveText('Anteprima pronta');
      await page.waitForTimeout(1500);
      await page.locator('#l').click();
      await expect.poll(() => page.url()).toContain('altra=1');
      await pronta(page);
      esito(await dopo(page, app, async () => { await page.goto(partenza); await pronta(page); }), TENUTO);
    });
    test('A4 anteprima via POST, poi la scheda si ricarica dopo 3 secondi', async ({ app, openTab, testServer }) => {
      const page = await apre({ app, openTab, testServer }, riquadro(campo, anteprima, gesti));
      await page.locator('#a').click();
      await expect(page.locator('#stato')).toHaveText('Anteprima pronta');
      await page.waitForTimeout(500);
      esito(await dopo(page, app), TENUTO);
    });
    test('B il sito al posto del riquadro mette «Accedi per commentare», senza richieste', async ({ app, openTab, testServer }) => {
      const page = await apre({ app, openTab, testServer }, riquadro(campo, '<button id="p">Pubblica</button>', `su('p', () => { setTimeout(() => { chiudi(); stato('Accedi per commentare'); }, 200); });`));
      await page.locator('#p').click();
      await expect(page.locator('#stato')).toHaveText('Accedi per commentare');
      esito(await dopo(page, app), TENUTO);
    });
    test('C modulo che il server respinge', async ({ app, openTab, testServer }) => {
      const page = await testServer.openReady(openTab, doc(`<h2>Le torte di mele</h2><form method="post" action="/non-qui" id="f"><input type="hidden" name="t" id="t">${CAMPI[campo]}<button>Pubblica</button></form>
        <script>document.getElementById('f').addEventListener('formdata', (e) => { const b = document.getElementById('box'); e.formData.set('t', b.value ?? b.innerText); });</script>`));
      const partenza = page.url();
      await scrive(page, app, T);
      await page.locator('#f button').click();
      await expect.poll(() => page.url()).toContain('non-qui');
      await page.waitForTimeout(2500);
      const tenuti = await quanti(app);
      await page.goto(partenza); await pronta(page);
      await page.waitForTimeout(4500);
      esito({ campo: await valore(page), tenuti }, TENUTO);
    });

    const chat = ({ testa = '', lista = '', msg }) => doc(`${testa ? `<div>${testa}</div>` : ''}<div style="display:flex">${lista ? `<div style="width:220px">${lista}</div>` : ''}
      <div><button id="anna">A</button><button id="marco">M</button><div id="conv"></div></div></div>
      <script>const M = ${JSON.stringify(msg)}; const N = { anna: 'Anna Bianchi', marco: 'Marco Rossi' };
      function apri(c) { localStorage.setItem('c', c); document.getElementById('conv').innerHTML = '<h2 id="chi">' + N[c] + '</h2><div>' + M[c] + '</div><div>' + ${JSON.stringify(CAMPI[campo])} + '</div>'; }
      for (const c of ['anna', 'marco']) document.getElementById(c).onclick = () => apri(c); apri(localStorage.getItem('c') || 'anna');</script>`);
    const DIVERSI = { anna: '<p>Stasera vieni a cena da noi?</p><p>Porta il vino</p>', marco: '<p>Il preventivo della caldaia è pronto</p><p>Lo mando domani</p>' };
    const LUNGHI = { anna: '<p>Allora stasera vieni a cena da noi oppure rimandiamo a domani, che facciamo la torta di mele con tutta la famiglia e i bambini giocano insieme in giardino fino a tardi</p><p>Fammi sapere entro le sei che faccio la spesa al mercato e prendo anche il pane fresco</p>',
      marco: '<p>Buongiorno, il preventivo per la caldaia è pronto e lo mando al vostro indirizzo di posta, con le condizioni di pagamento e i tempi di consegna previsti dal contratto</p><p>Resto a disposizione per qualsiasi chiarimento sulla documentazione tecnica allegata</p>' };
    const NOMI = ['Anna Bianchi', 'Marco Rossi', 'Ufficio tecnico'];
    const CASI = {
      'senza niente intorno, messaggi diversi': { msg: DIVERSI },
      'titolo Messaggi, messaggi diversi': { testa: 'Messaggi', msg: DIVERSI },
      'titolo Messaggi, messaggi lunghi': { testa: 'Messaggi', msg: LUNGHI },
      'lista con anteprime': { lista: NOMI.map((n, i) => `<div><b>${n}</b><p>${['Porta il vino e magari anche il dolce, grazie', 'Lo mando domani mattina con la documentazione', 'La riunione è spostata a giovedì pomeriggio alle tre'][i]}</p></div>`).join(''), msg: DIVERSI },
      'lista di nomi in un div': { lista: NOMI.map((n) => `<p>${n}</p>`).join(''), msg: DIVERSI },
    };
    for (const [nome, c] of Object.entries(CASI)) {
      test(`D chat, ${nome}`, async ({ app, openTab, testServer }) => {
        const page = await testServer.openReady(openTab, chat(c));
        await scrive(page, app, 'un bacio amore mio');
        await page.locator('#marco').click();
        await page.waitForTimeout(5000);
        const aMarco = await valore(page);
        await ricarica(page);
        await page.waitForTimeout(5000);
        const aMarcoDopo = await valore(page);
        await page.locator('#anna').click();
        await page.waitForTimeout(5000);
        const adAnna = await valore(page);
        await ricarica(page);
        await page.waitForTimeout(5000);
        esito({ aMarco, aMarcoDopo, adAnna, adAnnaDopo: await valore(page) }, { aMarco: '', aMarcoDopo: '', adAnna: 'un bacio amore mio', adAnnaDopo: 'un bacio amore mio' });
      });
    }

    for (const [come, link] of [['pulsante', 'button'], ['link', 'a']]) {
      test(`E risposta a metà sotto Marta, chiusa, e aperta quella sotto Luca (${come})`, async ({ app, openTab, testServer }) => {
        const page = await testServer.openReady(openTab, doc(`<h2>Le torte di mele</h2>
          ${[['a', 'Marta: io ci metto la cannella'], ['b', 'Luca: burro']].map(([i, t]) => `<div><p>${t}</p><p><${link} class="r" style="cursor:pointer" data-i="${i}">Rispondi</${link}></p><div id="q-${i}"></div></div>`).join('')}<p id="fuori" style="height:200px">fondo della pagina</p>
          <script>const chiudi = () => document.querySelectorAll('[id^=q-]').forEach((q) => q.replaceChildren());
          document.querySelectorAll('.r').forEach((b) => b.onclick = () => { chiudi(); document.getElementById('q-' + b.dataset.i).innerHTML = ${JSON.stringify(CAMPI[campo])}; document.getElementById('box').focus(); });
          document.getElementById('fuori').onclick = chiudi;</script>`));
        await page.locator('.r').first().click();
        await scrive(page, app, 'la metto anche io');
        await page.locator('#fuori').click();
        await page.waitForTimeout(2500);
        await page.locator('.r').nth(1).click();
        await page.waitForTimeout(5000);
        const aLuca = await valore(page);
        await page.locator('.r').first().click();
        await page.waitForTimeout(5000);
        const aMarta = await valore(page);
        await page.locator('#fuori').click();
        await page.waitForTimeout(1500);
        await ricarica(page);
        await page.locator('.r').nth(1).click();
        await page.waitForTimeout(5000);
        esito({ aLuca, aMarta, aLucaDopo: await valore(page) }, { aLuca: '', aMarta: 'la metto anche io', aLucaDopo: '' });
      });
    }
    test('G scartato con «Elimina bozza», e riaperto', async ({ app, openTab, testServer }) => {
      const page = await apre({ app, openTab, testServer }, riquadro(campo, '<button id="p">Pubblica</button><button id="x">Elimina bozza</button>', `su('x', chiudi);`));
      await page.locator('#x').click();
      await page.waitForTimeout(2500);
      await page.locator('#apri').click();
      await page.waitForTimeout(4500);
      esito(await valore(page), '');
    });
  });
}

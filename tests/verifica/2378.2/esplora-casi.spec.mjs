// Esplorazione: si cancella o si trasforma prima di registrare.
import { readFileSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { quanti, ricarica, scrive } from '../../helpers/editorDelSito.mjs';

const DIR = '/tmp/claude-0/-home-user-Filo/8b249768-a811-5e4b-9020-1eee24714655/scratchpad/ed/out/';
test.describe.configure({ mode: 'parallel' });
test.setTimeout(90000);
const doc = (b) => `<!doctype html><html><head><meta charset="utf-8"><title>x</title></head><body style="margin:0;padding:24px;font-family:sans-serif">${b}</body></html>`;
const ed = (a) => `<div contenteditable="true" role="textbox" ${a} style="width:420px;min-height:40px;border:1px solid #999"></div>`;
const T = (page, s = '#box') => page.evaluate((x) => { const b = document.querySelector(x); return b ? (b.innerText ?? b.value ?? '').trim() || b.value || '' : null; }, s);
const dillo = (n, o) => console.log(`CASO ${n}`, JSON.stringify(o));

// S1: una risposta a metà, poi «Rispondi» sotto un altro commento: il sito sposta l'editor.
for (const campo of ['editor', 'textarea']) {
  test(`S1 rispondi a un altro ${campo}`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, doc(`<h2>Le torte di mele</h2>
      ${[['a', 'Marta: io ci metto la cannella e un limone'], ['b', 'Luca: da noi si usa il burro salato']].map(([i, t]) => `<div class="c"><p>${t}</p><button class="r" data-i="${i}">Rispondi</button><div id="q-${i}"></div></div>`).join('')}
      <script>document.querySelectorAll('.r').forEach((b) => b.onclick = () => { document.querySelectorAll('[id^=q-]').forEach((q) => q.replaceChildren());
        const q = document.getElementById('q-' + b.dataset.i); q.innerHTML = ${JSON.stringify(campo === 'editor' ? ed('id="box" aria-label="Scrivi una risposta"') : '<textarea id="box" aria-label="Scrivi una risposta"></textarea>')} + '<button>Invia</button>'; document.getElementById('box').focus(); });</script>`));
    await page.locator('.r').first().click();
    await page.keyboard.type('la cannella la metto anche io, ma poca');
    await page.waitForTimeout(1500);
    const prima = await quanti(app);
    await page.locator('.r').nth(1).click();
    await page.waitForTimeout(2500);
    const poi = await quanti(app);
    await ricarica(page);
    await page.locator('.r').first().click();
    await page.waitForTimeout(4500);
    dillo(`S1 ${campo}`, { prima, poi, sottoMarta: await T(page) });
  });
}

// S2: bozze per conversazione tenute dal sito in memoria, l'indirizzo non cambia.
test('S2 bozze scambiate', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, doc(`<button id="anna">Anna</button><button id="ufficio">Ufficio</button><h2 id="chi"></h2><div id="msg"></div>${ed('id="box" aria-label="Scrivi un messaggio"')}
    <script>const bozze = {}; let ora = null; const M = { anna: 'Allora stasera vieni a cena da noi oppure rimandiamo a domani', ufficio: 'Buongiorno, il preventivo per la caldaia è pronto, lo mando al vostro indirizzo' };
    const box = document.getElementById('box');
    function apri(c) { if (ora) bozze[ora] = box.innerText.trim(); ora = c; document.getElementById('chi').textContent = c; document.getElementById('msg').textContent = M[c]; box.textContent = bozze[c] || ''; box.focus(); }
    document.getElementById('anna').onclick = () => apri('anna'); document.getElementById('ufficio').onclick = () => apri('ufficio'); apri(localStorage.getItem('prima') || 'anna');</script>`));
  await scrive(page, app, 'arrivo alle otto amore');
  await page.locator('#ufficio').click();
  await page.waitForTimeout(300);
  await page.keyboard.type('confermo il preventivo');
  await page.waitForTimeout(1500);
  await page.locator('#anna').click();
  await page.waitForTimeout(3000);
  const x = await T(page);
  await page.locator('#ufficio').click();
  await page.waitForTimeout(3000);
  const y = await T(page);
  await ricarica(page);
  await page.waitForTimeout(5000);
  const daAnna = await T(page);
  await page.evaluate(() => localStorage.setItem('prima', 'ufficio'));
  await ricarica(page);
  await page.waitForTimeout(5000);
  dillo('S2', { x, y, daAnna, daUfficio: await T(page), tenuti: await quanti(app) });
});

// S3: Invio va a capo (l'editor lo ferma da sé), poi un link entro pochi secondi.
for (const nome of ['pm', 'lexical', 'tiptap', 'draft', 'slate', 'quill']) {
  test(`S3 a capo e link ${nome}`, async ({ app, openTab, testServer }) => {
    const src = `${testServer.asset(readFileSync(`${DIR}${nome}.js`), 'text/javascript; charset=utf-8')}`;
    const altra = testServer.html(doc('altra pagina'));
    const page = await testServer.openReady(openTab, doc(`<h2>Il post del giorno sulle torte di mele</h2><a id="link" href="${altra}">Un altro articolo</a><div style="width:480px;border:1px solid #999">
      <div id="box" ${nome === 'lexical' ? 'contenteditable="true" role="textbox" aria-label="Scrivi un commento" style="min-height:60px"' : ''}></div></div><script src="${src}"></script>`));
    const url = page.url();
    await page.locator('[contenteditable=true]').first().click();
    await page.keyboard.type('Un commento scritto con calma.');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(3000);
    const prima = await quanti(app);
    await page.locator('#link').click();
    await page.waitForURL(altra);
    await page.waitForTimeout(1000);
    const poi = await quanti(app);
    await page.goto(url);
    await page.waitForTimeout(5000);
    dillo(`S3 ${nome}`, { prima, poi, torna: await page.evaluate(() => window.E.get()) });
  });
}

// S10: editor dentro un'ombra aperta.
test('S10 ombra', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, doc(`<h2>Il post del giorno</h2><x-c></x-c><script>customElements.define('x-c', class extends HTMLElement { connectedCallback() {
    this.attachShadow({ mode: 'open' }).innerHTML = ${JSON.stringify(`<slot></slot>${ed('id="box" aria-label="Scrivi un commento"')}`)}; } });</script>`));
  await page.locator('#box').click();
  await page.keyboard.type('dentro ombra');
  await page.waitForTimeout(1500);
  const prima = await quanti(app);
  await ricarica(page);
  await page.waitForTimeout(5000);
  dillo('S10', { prima, v: await page.locator('#box').innerText() });
});

// S26: pubblica con una richiesta e poi il sito ricarica la pagina stessa.
for (const campo of ['editor', 'textarea']) {
  test(`S26 pubblica e ricarica ${campo}`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, doc(`<h2>Il post del giorno sulle torte di mele</h2><ul id="l"></ul>${campo === 'editor' ? ed('id="box" aria-label="Scrivi un commento"') : '<textarea id="box" aria-label="Scrivi un commento"></textarea>'}<button id="p">Pubblica</button>
      <script>const l = JSON.parse(localStorage.getItem('l') || '[]'); document.getElementById('l').innerHTML = l.map((x) => '<li>' + x + '</li>').join('');
      document.getElementById('p').onclick = () => { const b = document.getElementById('box'); l.push((b.value ?? b.innerText).trim()); localStorage.setItem('l', JSON.stringify(l)); setTimeout(() => location.reload(), 300); };</script>`));
    await scrive(page, app, 'bella ricetta');
    await page.waitForTimeout(1000);
    await page.locator('#p').click();
    await page.waitForTimeout(7000);
    dillo(`S26 ${campo}`, { pubblicati: await page.locator('#l li').allInnerTexts(), dopo: await T(page), tenuti: await quanti(app) });
  });
}

// S45: conversazioni corte, con la lista delle altre a fianco; indirizzo uguale.
test('S45 conversazioni corte', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, doc(`<div style="display:flex"><nav style="width:200px"><p>Messaggi</p><p>Anna Bianchi</p><p>Ufficio tecnico</p><p>Palestra Rossi</p><p>Condominio</p></nav><main><h2 id="chi"></h2><div id="msg"></div>${ed('id="box" aria-label="Scrivi un messaggio"')}</main></div>
    <script>const c = localStorage.getItem('ultima') || 'Anna Bianchi'; document.getElementById('chi').textContent = c; document.getElementById('msg').innerHTML = c === 'Anna Bianchi' ? '<p>ciao</p>' : '<p>Salve</p>';</script>`));
  await scrive(page, app, 'arrivo alle otto, un bacio');
  await page.evaluate(() => localStorage.setItem('ultima', 'Ufficio tecnico'));
  await ricarica(page);
  await page.waitForTimeout(5000);
  dillo('S45', { chi: await T(page, '#chi'), v: await T(page) });
});

// S53: una faccina scelta dal riquadro, poi un clic fuori chiude il riquadro del commento.
for (const campo of ['editor', 'textarea']) {
  test(`S53 faccina e clic fuori ${campo}`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, doc(`<h2>Il post del giorno sulle torte di mele</h2><button id="apri">Commenta</button><div id="v"></div><p id="fuori" style="height:200px">fondo della pagina</p>
      <script>const v = document.getElementById('v'); document.getElementById('apri').onclick = () => { v.innerHTML = '<div id="d">' + ${JSON.stringify(campo === 'editor' ? ed('id="box" aria-label="Scrivi un commento"') : '<textarea id="box" aria-label="Scrivi un commento"></textarea>')} + '<button id="f">😀</button><button>Pubblica</button></div>'; document.getElementById('box').focus();
        document.getElementById('f').onclick = () => { const b = document.getElementById('box'); if ('value' in b) b.value += '😀'; else b.append('😀'); }; };
      document.getElementById('fuori').onclick = () => v.replaceChildren();</script>`));
    await page.locator('#apri').click();
    await page.keyboard.type('che buona la torta della nonna');
    await page.waitForTimeout(1200);
    await page.locator('#f').click();
    await page.waitForTimeout(3000);
    const prima = await quanti(app);
    await page.locator('#fuori').click();
    await page.waitForTimeout(3000);
    const poi = await quanti(app);
    await ricarica(page);
    await page.locator('#apri').click();
    await page.waitForTimeout(4500);
    dillo(`S53 ${campo}`, { prima, poi, torna: await T(page) });
  });
}

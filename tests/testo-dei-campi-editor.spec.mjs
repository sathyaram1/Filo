// #2378.2 — anche gli editor dei siti (messaggi e commenti a testo formattato) tornano dopo una ricarica, come testo
// semplice e solo se restano vuoti un paio di secondi; la bozza del sito vince sempre, prima o dopo. Documenti, codice
// ed editor che non si distinguono restano fuori.
import { test, expect } from './fixtures/electron.mjs';

// Un editor «controllato» come quelli dei siti moderni: ferma le battute e l'incolla e scrive dal suo modello, che è
// quello che il sito manderebbe (#ricevuto). Una bozza in localStorage la rimette da sé, dopo `ritardo` ms.
const pagina = ({ ritardo = -1, modo = 'sostituisce', extra = '' } = {}) => `<!doctype html><html><head><title>Chat</title></head>
<body style="margin:0;padding:24px;font-family:sans-serif">
  <div id="ctl" contenteditable="true" role="textbox" aria-label="Scrivi un messaggio" style="width:420px;min-height:60px;border:1px solid #999"></div>
  <p id="ricevuto"></p>
  ${extra}
  <script>
    const ed = document.getElementById('ctl');
    let model = '';
    const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    function render() {
      ed.innerHTML = model ? model.split('\\n').map((r) => '<p>' + (r ? esc(r) : '<br>') + '</p>').join('') : '<p><br></p>';
      const s = getSelection(); const r = document.createRange(); r.selectNodeContents(ed); r.collapse(false);
      if (document.activeElement === ed) { s.removeAllRanges(); s.addRange(r); }
      document.getElementById('ricevuto').textContent = model;
    }
    // Una posizione della pagina come posizione nel modello: un paragrafo per riga.
    function inModello(nodo, o) {
      let tot = 0;
      for (const p of ed.children) {
        if (p === nodo || p.contains(nodo)) return tot + (nodo.nodeType === 3 ? o : (o > 0 ? p.textContent.length : 0));
        tot += p.textContent.length + 1;
      }
      return model.length;
    }
    ed.addEventListener('beforeinput', (e) => {
      e.preventDefault();
      if (e.inputType === 'insertText' || e.inputType === 'insertReplacementText') model += e.data || '';
      else if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') model += '\\n';
      else if (e.inputType.startsWith('delete')) {
        const s = getSelection();
        const r = s.rangeCount ? s.getRangeAt(0) : null;
        if (r && !r.collapsed) {
          const da = inModello(r.startContainer, r.startOffset);
          const a = inModello(r.endContainer, r.endOffset);
          model = model.slice(0, da) + model.slice(a);
        } else model = model.slice(0, -1);
      }
      render();
    });
    ed.addEventListener('paste', (e) => { e.preventDefault(); model += e.clipboardData.getData('text/plain'); render(); });
    render();
    const bozza = localStorage.getItem('bozza');
    if (bozza && ${ritardo} >= 0) setTimeout(() => {
      model = ${JSON.stringify(modo)} === 'aggiunge' ? (model ? model + '\\n' : '') + bozza : bozza;
      render();
    }, ${ritardo});
  </script>
</body></html>`;

const testoDi = (page, sel) => page.locator(sel).evaluate((el) => el.innerText.replace(/\n+/g, '\n').trim());

function quanti(app) {
  return app.evaluate(async () => {
    const rq = process.mainModule.require;
    const T = rq(rq('node:path').join(process.cwd(), 'src/main/services/testoDeiCampi.js'));
    return (await T.stato()).campi;
  });
}

async function scriviNellEditor(page, sel, righe) {
  await page.locator(sel).click();
  for (let i = 0; i < righe.length; i++) {
    if (i) await page.keyboard.press('Enter');
    await page.keyboard.type(righe[i]);
  }
}

async function ricarica(page) {
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  return Date.now();
}

test.describe.configure({ mode: 'parallel' });

test('in un editor il testo torna dopo la ricarica, dopo un paio di secondi di editor vuoto, e il sito lo riceve', async ({ app, openTab, testServer }, info) => {
  const page = await testServer.openReady(openTab, pagina());
  await scriviNellEditor(page, '#ctl', ['Ciao Marta, ti scrivo 😀 <b>per</b> il pacco', 'seconda riga']);
  await expect(page.locator('#ricevuto')).toHaveText('Ciao Marta, ti scrivo 😀 <b>per</b> il pacco\nseconda riga');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);

  const pronta = await ricarica(page);
  // Aspetta: la bozza del sito, se c'è, deve poter arrivare prima.
  await page.waitForTimeout(1200);
  expect(await testoDi(page, '#ctl')).toBe('');
  await expect.poll(() => testoDi(page, '#ctl'), { timeout: 8000 }).toBe('Ciao Marta, ti scrivo 😀 <b>per</b> il pacco\nseconda riga');
  const dopo = Date.now() - pronta;
  info.annotations.push({ type: 'attesa', description: `testo rimesso ${dopo} ms dopo la pagina pronta` });
  expect(dopo).toBeLessThan(6000);
  await expect(page.locator('#ricevuto')).toHaveText('Ciao Marta, ti scrivo 😀 <b>per</b> il pacco\nseconda riga');
  // Il fuoco non resta nell'editor che l'utente non ha toccato.
  await expect.poll(() => page.evaluate(() => document.activeElement === document.getElementById('ctl')), { timeout: 2000 }).toBe(false);
});

test('un editor semplice (senza modello suo) torna come testo, e svuotato dall\'invio se ne va dal disco', async ({ app, openTab, testServer }) => {
  const html = `<!doctype html><body style="padding:24px"><div id="ed" contenteditable="true" aria-label="Commento" style="width:400px;min-height:50px;border:1px solid #999"></div>
    <script>document.getElementById('ed').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); e.target.innerHTML = ''; } });</script></body>`;
  const page = await testServer.openReady(openTab, html);
  await scriviNellEditor(page, '#ed', ['un commento semplice', 'su due righe']);
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await ricarica(page);
  await expect.poll(() => testoDi(page, '#ed'), { timeout: 8000 }).toBe('un commento semplice\nsu due righe');
  // Inviato: la pagina lo svuota, e il testo lascia il disco.
  await page.locator('#ed').click();
  await page.keyboard.press('Control+Enter');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(0);
  await ricarica(page);
  await page.waitForTimeout(3500);
  expect(await testoDi(page, '#ed')).toBe('');
});

test('la bozza del sito che arriva prima vince: Filo non scrive niente', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina({ ritardo: 700 }));
  await scriviNellEditor(page, '#ctl', ['il mio testo']);
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await page.evaluate(() => localStorage.setItem('bozza', 'bozza del sito'));
  await ricarica(page);
  await page.waitForTimeout(4000);
  expect(await testoDi(page, '#ctl')).toBe('bozza del sito');
  await expect(page.locator('#ricevuto')).toHaveText('bozza del sito');
});

async function bozzaTardi(app, openTab, testServer, modo) {
  const page = await testServer.openReady(openTab, pagina({ ritardo: 5000, modo }));
  await scriviNellEditor(page, '#ctl', ['testo di Filo']);
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await page.evaluate(() => localStorage.setItem('bozza', 'bozza arrivata tardi'));
  await ricarica(page);
  await expect.poll(() => testoDi(page, '#ctl'), { timeout: 4800 }).toBe('testo di Filo');
  await expect.poll(() => testoDi(page, '#ctl'), { timeout: 8000 }).toBe('bozza arrivata tardi');
  await page.waitForTimeout(1500);
  expect(await testoDi(page, '#ctl')).toBe('bozza arrivata tardi');
}

test('la bozza del sito che arriva dopo prende il posto di quella di Filo', async ({ app, openTab, testServer }) => {
  await bozzaTardi(app, openTab, testServer, 'sostituisce');
});

test('la bozza del sito che arriva dopo accanto a quella di Filo: Filo toglie la sua', async ({ app, openTab, testServer }) => {
  await bozzaTardi(app, openTab, testServer, 'aggiunge');
});

test('se l\'utente ci scrive prima, o due editor sono uguali, Filo non mette niente', async ({ app, openTab, testServer }) => {
  const doppio = `<!doctype html><body style="padding:24px">
    <div class="c" contenteditable="true" aria-label="Scrivi un commento" style="width:400px;min-height:40px;border:1px solid #999"></div>
    <div class="c" contenteditable="true" aria-label="Scrivi un commento" style="width:400px;min-height:40px;margin-top:200px;border:1px solid #999"></div></body>`;
  const page = await testServer.openReady(openTab, doppio);
  await scriviNellEditor(page, '.c >> nth=0', ['commento sotto il primo post']);
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await ricarica(page);
  await page.waitForTimeout(4000);
  expect(await testoDi(page, '.c >> nth=0')).toBe('');
  expect(await testoDi(page, '.c >> nth=1')).toBe('');

  const singolo = await testServer.openReady(openTab, pagina());
  await scriviNellEditor(singolo, '#ctl', ['vecchio testo']);
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(2);
  await ricarica(singolo);
  // L'utente comincia subito a scrivere altro: il suo testo resta com'è.
  await scriviNellEditor(singolo, '#ctl', ['nuovo']);
  await singolo.waitForTimeout(3500);
  expect(await testoDi(singolo, '#ctl')).toBe('nuovo');
});

// Una chat web: la conversazione sta nell'indirizzo e cambia senza ricaricare, l'editor è lo stesso e si svuota; Invio
// manda, e da una conversazione nuova l'indirizzo arriva un attimo dopo, con la risposta.
const chat = `<!doctype html><html><head><title>Chat</title></head><body style="margin:0;padding:24px;font-family:sans-serif">
<nav><button id="anna">Anna</button> <button id="marco">Marco</button></nav>
<div id="msg"></div><div id="qui"></div>
<script>
  const chi = () => new URLSearchParams(location.search).get('c') || '';
  const letti = () => JSON.parse(localStorage.getItem('m-' + chi()) || '[]');
  function disegna() { document.getElementById('msg').innerHTML = letti().map((t) => '<p>' + t + '</p>').join(''); }
  function monta() {
    const box = document.createElement('div');
    box.id = 'box'; box.contentEditable = 'true'; box.setAttribute('aria-label', 'Scrivi un messaggio');
    box.style = 'width:420px;min-height:60px;border:1px solid #999';
    box.onkeydown = (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      localStorage.setItem('m-' + (chi() || 'nuova'), JSON.stringify([...letti(), box.innerText.trim()]));
      box.textContent = '';
      if (chi()) disegna(); else setTimeout(() => { history.pushState({}, '', location.pathname + '?c=nuova'); disegna(); }, 500);
    };
    document.getElementById('qui').replaceChildren(box);
  }
  function apri(c) {
    history.pushState({}, '', location.pathname + '?c=' + c);
    const box = document.getElementById('box');
    if (box) box.textContent = ''; else monta();
    disegna();
  }
  document.getElementById('anna').onclick = () => apri('anna');
  document.getElementById('marco').onclick = () => apri('marco');
  const parti = () => { monta(); disegna(); };
  if (!localStorage.getItem('tardi')) parti();
</script></body></html>`;

test('cambiata conversazione dopo la ricarica, il testo per una non finisce nell\'altra, e tornando alla sua c\'è', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, chat);
  await page.locator('#marco').click();
  await scriviNellEditor(page, '#box', ['Marco, a domani']);
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await page.locator('#anna').click();
  await scriviNellEditor(page, '#box', ['Anna, alle otto']);
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(2);
  await ricarica(page);
  await page.locator('#marco').click();
  // A Marco torna il suo, mai quello di Anna; e il cambio non toglie dal disco nessuno dei due.
  await expect.poll(() => testoDi(page, '#box'), { timeout: 9000 }).toBe('Marco, a domani');
  await page.locator('#anna').click();
  await page.waitForTimeout(2500);
  expect(await testoDi(page, '#box')).not.toContain('Marco');
  expect(await quanti(app)).toBe(2);
  await ricarica(page);
  await expect.poll(() => testoDi(page, '#box'), { timeout: 9000 }).toBe('Anna, alle otto');
});

test('il primo messaggio di una conversazione nuova, inviato, non ricompare nella pagina da cui è partito', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, chat);
  const partenza = page.url();
  await scriviNellEditor(page, '#box', ['prima domanda']);
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await page.keyboard.press('Enter');
  await expect.poll(() => page.url(), { timeout: 4000 }).toContain('c=nuova');
  await expect.poll(() => quanti(app), { timeout: 5000 }).toBe(0);
  await page.goto(partenza);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await page.waitForTimeout(3500);
  expect(await testoDi(page, '#box')).toBe('');
});

test('in una chat aperta con un clic, la bozza scritta dopo altri messaggi inviati torna quando la si riapre', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, chat);
  await page.evaluate(() => { localStorage.setItem('tardi', '1'); });
  await ricarica(page);
  await page.locator('#anna').click();
  await scriviNellEditor(page, '#box', ['Ciao Anna come stai oggi']);
  await page.keyboard.press('Enter');
  await page.keyboard.type('Ti scrivo per la cena di compleanno di sabato');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  await page.keyboard.type('porto il vino');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await page.waitForTimeout(600);
  await ricarica(page);
  await page.locator('#anna').click();
  await expect.poll(() => testoDi(page, '#box'), { timeout: 9000 }).toBe('porto il vino');
});

test('fra editor uguali sotto messaggi diversi il testo torna sotto il suo, e il menu aperto e la selezione restano', async ({ app, openTab, testServer }) => {
  const post = (t) => `<article><p>${t}</p><div class="c" contenteditable="true" aria-label="Scrivi un commento" style="width:400px;min-height:40px;border:1px solid #999"></div></article>`;
  const html = `<!doctype html><body style="padding:24px">
    <button id="menu" onclick="document.getElementById('voci').hidden = false">Menu</button><ul id="voci" hidden><li>Una voce</li></ul>
    <script>document.getElementById('menu').addEventListener('blur', () => { document.getElementById('voci').hidden = true; });</script>
    ${post('La ricetta della torta di mele della nonna Caterina')}${post('Domani il treno per Bologna parte alle sette dal binario tre')}</body>`;
  const page = await testServer.openReady(openTab, html);
  await scriviNellEditor(page, '.c >> nth=1', ['prendo quello dopo']);
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await ricarica(page);
  await page.locator('#menu').click();
  await page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('article p')); getSelection().removeAllRanges(); getSelection().addRange(r); });
  await expect.poll(() => testoDi(page, '.c >> nth=1'), { timeout: 9000 }).toBe('prendo quello dopo');
  expect(await testoDi(page, '.c >> nth=0')).toBe('');
  await expect.poll(() => page.evaluate(() => document.activeElement.id)).toBe('menu');
  await expect(page.locator('#voci')).toBeVisible();
  expect(await page.evaluate(() => String(getSelection()))).toBe('La ricetta della torta di mele della nonna Caterina');
});

test('un documento e un editor di codice non si conservano; il commento accanto sì', async ({ app, openTab, testServer }) => {
  const html = `<!doctype html><body style="margin:0">
    <main><section><div><div id="commento" contenteditable="true" aria-label="Commento" style="width:400px;height:40px"></div></div></section></main>
    <div id="doc" contenteditable="true" style="width:1000px;height:700px"></div>
    <div class="cm-editor"><div id="codice" class="cm-content" contenteditable="true" style="width:400px;height:60px"></div></div></body>`;
  const page = await testServer.openReady(openTab, html);
  await scriviNellEditor(page, '#doc', ['Capitolo primo, una pagina intera']);
  await scriviNellEditor(page, '#codice', ['const x = 1;']);
  await scriviNellEditor(page, '#commento', ['un commento']);
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await page.waitForTimeout(1500);
  expect(await quanti(app)).toBe(1);
  await ricarica(page);
  await expect.poll(() => testoDi(page, '#commento'), { timeout: 8000 }).toBe('un commento');
  expect(await testoDi(page, '#doc')).toBe('');
});

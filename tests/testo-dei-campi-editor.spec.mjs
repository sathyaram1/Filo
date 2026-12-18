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

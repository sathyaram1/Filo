// Esplorazione della verifica di #3874, giro 1: chat, discussioni e moduli diversi da quelli già provati.
import { test, expect } from '../../fixtures/electron.mjs';
import { EDITOR, elenco, quanti, ricarica } from '../../helpers/editorDelSito.mjs';

test.describe.configure({ mode: 'parallel' });
test.setTimeout(90_000);

const CAMPO = {
  casella: '<textarea name="risposta" class="scrivi" style="width:420px;height:60px"></textarea>',
  editor: EDITOR('class="scrivi" role="textbox" aria-label="Rispondi"'),
};
const testo = (dove, sel) => dove.locator(sel).evaluate((b) => (b.value ?? b.innerText).trim());
const ATTESA = 4000;
const torna = (p, sel, t) => expect.poll(() => testo(p, sel), { timeout: 9000 }).toBe(t);
const vuota = async (p, sel) => { await p.waitForTimeout(ATTESA); expect(await testo(p, sel)).toBe(''); };
const salvato = (app, n = 1) => expect.poll(() => quanti(app), { timeout: 8000 }).toBe(n);

// --- moduli qualunque: il testo sopra cambia da una visita all'altra ---
const MODULO = (sopra, campo = 'casella') => `<!doctype html><html><head><meta charset="utf-8"><title>Modulo</title></head><body style="padding:24px;font-family:sans-serif">
<div id="cambia"></div>${sopra}<form>${CAMPO[campo]}</form><script>const V = localStorage.v || '0'; </script>`;
const moduli = {
  'il saluto in cima a un modulo corto': [`<h1 id="s"></h1><p>Apri una segnalazione</p><label>Descrivi il problema</label>`, `document.getElementById('s').textContent = V === '0' ? 'Buongiorno Mario' : 'Buonasera Mario';`],
  'la testata che dice Accedi e poi il nome': [`<header><b>Forum del giardino</b> <a id="s"></a></header><h1>Nuova discussione</h1><p>Scrivi il tuo messaggio</p>`, `document.getElementById('s').textContent = V === '0' ? 'Accedi' : 'Ciao Mario';`],
  'gli articoli consigliati sopra i commenti': [`<h1>La torta di mele della nonna</h1><p>Una ricetta semplice, con le mele renette e un pizzico di cannella, che piace a tutti.</p><h3>Leggi anche</h3><ul id="s"></ul><h3>Lascia un commento</h3>`,
    `document.getElementById('s').innerHTML = (V === '0' ? ['Il pane fatto in casa senza impasto e senza fatica', 'Dieci idee per la merenda dei bambini a scuola', 'Come scegliere le mele giuste al mercato'] : ['Le crostate di marmellata più buone di Roma', 'Il segreto della pasta frolla che non si rompe', 'Biscotti di Natale da preparare con gli amici']).map((x) => '<li><a href="#">' + x + '</a></li>').join('');`],
  'la frase del giorno in cima': [`<p id="s"></p><h1>Contattaci</h1><p>Il tuo messaggio</p>`, `document.getElementById('s').textContent = V === '0' ? 'Chi dorme non piglia pesci' : 'Una rondine non fa primavera';`],
  'un avviso che se ne va': [`<p id="s"></p><h1>Contattaci</h1><p>Il tuo messaggio</p>`, `document.getElementById('s').textContent = V === '0' ? 'La sessione sta per scadere, salva il lavoro' : '';`],
  'un avviso che compare': [`<p id="s"></p><h1>Contattaci</h1><p>Il tuo messaggio</p>`, `document.getElementById('s').textContent = V === '1' ? 'La sessione è scaduta, accedi di nuovo' : '';`],
  'una sola scritta che cambia': [`<p id="s"></p>`, `document.getElementById('s').textContent = V === '0' ? 'Cosa stai pensando, Mario?' : 'Racconta la tua giornata';`],
};
for (const [nome, [html, js]] of Object.entries(moduli)) {
  for (const campo of ['casella', 'editor']) {
    test(`modulo (${campo}): ${nome}`, async ({ app, openTab, testServer }) => {
      const page = await testServer.openReady(openTab, `${MODULO(html, campo)}<script>${js}</script></body></html>`);
      await page.locator('.scrivi').click();
      await page.keyboard.type('un testo lungo che non voglio perdere');
      await salvato(app);
      await page.evaluate(() => { localStorage.v = '1'; });
      await ricarica(page);
      await torna(page, '.scrivi', 'un testo lungo che non voglio perdere');
    });
  }
}

// --- chat con l'elenco a fianco che mostra l'ultimo messaggio e si riordina ---
const CHAT = ({ campo = 'casella', indirizzo = false, tardi = 0, anteprima = true, lato = 'div', nomeInCima = true, primaBox = false } = {}) => `<!doctype html><html><head><meta charset="utf-8"><title>Messaggi</title></head><body style="padding:24px;font-family:sans-serif">
<h1>Posta</h1><${lato} id="chi"></${lato}><div id="chat"></div><script>
const N = { anna: 'Anna Bianchi', ufficio: 'Ufficio tecnico', palestra: 'Palestra' };
const M = { ufficio: ['Buongiorno, il preventivo è pronto', 'Lo mandiamo al solito indirizzo'], palestra: ['Il corso di domani è annullato'], anna: ['Allora stasera vieni a cena?', 'Fammi sapere entro le sei'] };
let ordine = ['palestra', 'ufficio', 'anna'];
if (localStorage.nuovo) { M.anna.push('Ho preso il pesce, ti va bene?'); ordine = ['anna', 'palestra', 'ufficio']; }
const chi = document.getElementById('chi');
chi.innerHTML = ordine.map((c) => '<div class="c" data-c="' + c + '"><b>' + N[c] + '</b>' + (${anteprima} ? '<p>' + M[c].at(-1) + '</p>' : '') + '</div>').join('');
const box = ${JSON.stringify(CAMPO[campo])};
function apri(c) {
  if (${indirizzo}) history.pushState({}, '', location.pathname + '?c=' + c);
  const dentro = (${nomeInCima} ? '<h2>' + N[c] + '</h2>' : '') + M[c].map((t) => '<p class="m">' + t + '</p>').join('');
  const chat = document.getElementById('chat');
  if (${primaBox}) { chat.innerHTML = '<div id="mm"></div>' + box; setTimeout(() => { document.getElementById('mm').innerHTML = dentro; }, 600); return; }
  setTimeout(() => { chat.innerHTML = dentro + box; }, ${tardi});
}
for (const d of document.querySelectorAll('.c')) d.onclick = () => apri(d.dataset.c);
const q = new URLSearchParams(location.search).get('c'); if (q) apri(q);
</script></body></html>`;
const chat = {
  'elenco semplice': { anteprima: false },
  'elenco con l\'ultimo messaggio, che si riordina': {},
  'elenco dentro nav': { lato: 'nav' },
  'indirizzo che cambia': { indirizzo: true },
  'conversazione che arriva dopo un secondo': { tardi: 1000 },
  'la casella prima dei messaggi': { primaBox: true },
};
for (const [nome, opz] of Object.entries(chat)) {
  for (const campo of ['casella', 'editor']) {
    for (const nuovo of [false, true]) {
      test(`chat (${campo}): ${nome}, ${nuovo ? 'con un messaggio nuovo' : 'niente di nuovo'}`, async ({ app, openTab, testServer }) => {
        const page = await testServer.openReady(openTab, CHAT({ ...opz, campo }));
        const apre = async (c) => { await page.locator(`.c[data-c=${c}]`).click(); await page.waitForTimeout(300 + (opz.tardi || 0) + (opz.primaBox ? 700 : 0)); };
        await apre('anna');
        await page.locator('.scrivi').click();
        await page.keyboard.type('arrivo alle otto');
        await salvato(app);
        if (nuovo) await page.evaluate(() => { localStorage.nuovo = '1'; });
        await ricarica(page);
        await apre('ufficio');
        await vuota(page, '.scrivi');
        await apre('anna');
        await torna(page, '.scrivi', 'arrivo alle otto');
      });
    }
  }
}

// --- discussioni: annidate, tastiera, riga in più, finestra di risposta ---
const DISC = ({ campo = 'casella', annidate = false, finestra = false, M = null } = {}) => `<!doctype html><html><head><meta charset="utf-8"><title>Discussione</title></head><body style="padding:24px;font-family:sans-serif">
<h1>Buon compleanno a Luca</h1><p>Oggi compie trent'anni</p><div id="el"></div><script>
let M = ${JSON.stringify(M || [['anna', 'Anna', 'Auguri!'], ['bruno', 'Bruno', 'Auguri!'], ['carla', 'Carla', 'Auguri!']])};
if (localStorage.cima) M.unshift(['dario', 'Dario', 'Auguri!']);
if (localStorage.via) M = M.filter((m) => m[0] !== 'bruno');
const barra = '<div><span>Mi piace</span> <span>Rispondi</span> <span>Condividi</span> <span>Segnala</span></div>';
const figli = (id) => ${annidate} ? '<div class="figli"><div class="f"><b>Luca</b><p>Grazie!</p>' + barra + '</div></div>' : '';
document.getElementById('el').innerHTML = M.map(([id, n, t]) => '<div id="' + id + '" class="msg"><b>' + n + '</b> <time>' + (localStorage.ora || '2 min fa') + '</time><p>' + t + '</p><p class="piace">' + (localStorage.piace && id === 'carla' ? 'Piace a Gianni e altri 3' : '') + '</p>' + barra + '<a href="#" class="rispondi">Rispondi</a><div class="qui"></div>' + figli(id) + '</div>').join('');
for (const m of document.querySelectorAll('.msg')) {
  const b = m.querySelector('.rispondi');
  b.onclick = (e) => { e.preventDefault();
    let dove = m.querySelector('.qui');
    if (${finestra}) { document.querySelector('.fin')?.remove(); dove = document.createElement('div'); dove.className = 'fin'; dove.setAttribute('role', 'dialog'); document.body.append(dove); dove.innerHTML = '<h3>Rispondi a ' + m.querySelector('b').textContent + '</h3>'; }
    if (!dove.querySelector('.scrivi')) dove.insertAdjacentHTML('beforeend', ${JSON.stringify(CAMPO[campo])} + '<button class="annulla">Annulla</button>');
    dove.querySelector('.annulla').onclick = () => { if (${finestra}) dove.remove(); else dove.innerHTML = ''; };
    dove.querySelector('.scrivi').focus(); };
}
</script></body></html>`;
const disc = {
  'tre auguri': [{}, {}],
  'annidate': [{ annidate: true }, {}],
  'in una finestra col nome': [{ finestra: true }, {}],
  'passata un\'ora': [{}, { ora: '1 ora fa' }],
  'un messaggio nuovo in cima': [{}, { cima: '1' }],
  'il messaggio prima è stato tolto': [{}, { via: '1' }],
  'il messaggio ha preso un mi piace': [{}, { piace: '1' }],
  'bellissima foto e grazie mille': [{ M: [['anna', 'Anna', 'Bellissima foto'], ['bruno', 'Bruno', 'Grazie mille'], ['carla', 'Carla', 'Grazie mille']] }, {}],
};
for (const [nome, [opz, poi]] of Object.entries(disc)) {
  for (const campo of ['casella', 'editor']) {
    test(`discussione (${campo}): ${nome}`, async ({ app, openTab, testServer }) => {
      const page = await testServer.openReady(openTab, DISC({ ...opz, campo }));
      const sel = (c) => (opz.finestra ? '.fin .scrivi' : `#${c} .scrivi`);
      await page.locator('#carla .rispondi').first().click();
      await page.keyboard.type('questa è per Carla');
      await salvato(app);
      await page.evaluate((p) => Object.assign(localStorage, p), poi);
      await ricarica(page);
      await page.locator('#anna .rispondi').first().click();
      await vuota(page, sel('anna'));
      await page.locator('#carla .rispondi').first().click();
      await torna(page, sel('carla'), 'questa è per Carla');
    });
  }
}

test('discussione: aperta dalla tastiera', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, DISC());
  await page.locator('#carla .rispondi').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.type('questa è per Carla');
  await salvato(app);
  await ricarica(page);
  await page.locator('#anna .rispondi').focus();
  await page.keyboard.press('Enter');
  await vuota(page, '#anna .scrivi');
  await page.locator('#carla .rispondi').focus();
  await page.keyboard.press('Enter');
  await torna(page, '#carla .scrivi', 'questa è per Carla');
});

// Le due persone hanno ognuna la sua risposta: tornano tutte e due al loro posto.
for (const campo of ['casella', 'editor']) test(`discussione (${campo}): due risposte a metà, ognuna torna alla sua persona`, async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, DISC({ campo }));
  for (const c of ['carla', 'anna']) {
    await page.locator(`#${c} .rispondi`).click();
    await page.keyboard.type(`per ${c}`);
    await page.waitForTimeout(1200);
  }
  await salvato(app, 2);
  await ricarica(page);
  for (const c of ['bruno', 'anna', 'carla']) await page.locator(`#${c} .rispondi`).click();
  await torna(page, '#anna .scrivi', 'per anna');
  await torna(page, '#carla .scrivi', 'per carla');
  expect(await testo(page, '#bruno .scrivi')).toBe('');
});

// La bozza riscritta coi gesti veri: quella che torna si seleziona e si sostituisce.
for (const campo of ['casella', 'editor']) for (const altra of [false, true]) test(`bozza (${campo}): riscritta a mano ${altra ? 'con un\'altra aperta' : 'da sola'}, torna sempre l'ultima`, async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, DISC({ campo }));
  await page.locator('#carla .rispondi').click();
  await page.keyboard.type('prima bozza');
  await salvato(app);
  await page.locator('#carla .annulla').click();
  if (altra) await page.locator('#anna .rispondi').click();
  await page.evaluate(() => { for (const t of document.querySelectorAll('time')) t.textContent = '5 min fa'; localStorage.ora = '5 min fa'; });
  await page.locator('#carla .rispondi').click();
  await page.waitForTimeout(2500);
  await page.keyboard.press('Control+a');
  await page.keyboard.type('seconda bozza');
  await expect.poll(() => elenco(app), { timeout: 8000 }).toEqual(['seconda bozza']);
  await ricarica(page);
  for (let i = 0; i < 3; i++) {
    await page.locator('#carla .rispondi').click();
    await torna(page, '#carla .scrivi', 'seconda bozza');
    await page.locator('#carla .annulla').click();
    await page.waitForTimeout(1500);
  }
});

// #3377.1, #3727.1 — il testo scritto per una persona torna solo sotto il suo messaggio o nella sua conversazione, anche
// coi messaggi corti, dentro un riquadro e quando la pagina è cambiata; e fra due bozze torna l'ultima.
import { test, expect } from './fixtures/electron.mjs';
import { EDITOR, elenco, quanti, ricarica } from './helpers/editorDelSito.mjs';

test.describe.configure({ mode: 'parallel' });

const CAMPO = {
  casella: '<textarea name="risposta" class="scrivi" style="width:420px;height:60px"></textarea>',
  editor: EDITOR('class="scrivi" role="textbox" aria-label="Rispondi"'),
};
const testo = (dove, sel) => dove.locator(sel).evaluate((b) => (b.value ?? b.innerText).trim());
// Il tempo in cui Filo riempirebbe la casella appena aperta, editor compresi.
const ATTESA = 4000;

// «Rispondi» crea la casella sotto il messaggio. `barra` sta sotto ognuno, `etichetta` sopra la casella; `ridisegna`: a
// ogni clic il sito rifà tutto l'elenco.
const DISCUSSIONE = (messaggi, { campo = 'casella', barra = '', etichetta = '', ridisegna = false } = {}) => `<!doctype html><html><head><meta charset="utf-8"><title>Discussione</title></head>
<body style="margin:0;padding:24px;font-family:sans-serif"><h1>La torta di mele</h1><div id="elenco"></div>
<script>
  const M = ${JSON.stringify(messaggi)}; const elenco = document.getElementById('elenco'); let aperta = -1;
  const box = () => { const d = document.createElement('div'); d.className = 'box'; d.innerHTML = ${JSON.stringify(etichetta + CAMPO[campo])} + '<button class="annulla">Annulla</button>';
    d.querySelector('.annulla').onclick = () => { aperta = -1; d.remove(); }; return d; };
  function disegna() {
    elenco.innerHTML = M.map(([chi, cosa, id]) => '<article id="' + id + '">' + (chi ? '<p><b>' + chi + '</b> · <span class="ora">' + (localStorage.ora || 'adesso') + '</span></p>' : '') + '<p>' + cosa + '</p>' + (localStorage.piace === id ? '<p>Piace a Gianni</p>' : '') + '${barra}<button class="rispondi">Rispondi</button></article>').join('');
    [...elenco.children].forEach((a, i) => { a.querySelector('.rispondi').onclick = () => {
      if (${ridisegna}) { aperta = i; disegna(); return; }
      if (!a.querySelector('.box')) a.append(box()); a.querySelector('.scrivi').focus(); }; });
    if (aperta >= 0) { elenco.children[aperta].append(box()); elenco.children[aperta].querySelector('.scrivi').focus(); }
  }
  disegna();
</script></body></html>`;
const AUGURI = [['Anna', 'Auguri!', 'anna'], ['Bruno', 'Auguri!', 'bruno'], ['Carla', 'Auguri!', 'carla']];
const BARRA = '<p><span>Mi piace</span> <span>Commenta</span> <span>Condividi con gli amici</span> <span>Segnala questo commento</span></p>';

async function rispondi(dove, chi, t, tastiera) {
  await dove.locator(`#${chi} .rispondi`).click();
  await expect(dove.locator(`#${chi} .scrivi`)).toBeFocused();
  await tastiera.type(t);
}

for (const [nome, messaggi, opz] of [
  ['«Auguri!» uguali con una barra di azioni sotto ognuno', AUGURI, { barra: BARRA }],
  ['messaggi corti con la barra, in un editor', [['Anna', 'Bellissima foto', 'anna'], ['Carla', 'Grazie mille', 'carla']], { barra: BARRA, campo: 'editor' }],
  ['commenti di poche parole', [['', 'Luca: burro', 'anna'], ['', 'Marta: io ci metto la cannella', 'carla']], {}],
  ['commenti di poche parole, in un editor', [['', 'Luca: burro', 'anna'], ['', 'Marta: io ci metto la cannella', 'carla']], { campo: 'editor' }],
  ['un\'intestazione nel modulo di risposta', AUGURI, { barra: BARRA, etichetta: '<p>Scrivi la tua risposta</p>' }],
  ['il sito che ridisegna tutto a ogni clic', AUGURI, { barra: BARRA, ridisegna: true }],
  ['un «Piace a Gianni» arrivato sotto il messaggio di Carla', AUGURI, { barra: BARRA, piace: 'carla' }],
]) {
  test(`la risposta a Carla torna a Carla e non compare sotto Anna: ${nome}`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, DISCUSSIONE(messaggi, opz));
    await rispondi(page, 'carla', 'questa è per Carla', page.keyboard);
    await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
    await page.evaluate((p) => { localStorage.piace = p; }, opz.piace || '');
    await ricarica(page);
    await page.locator('#anna .rispondi').click();
    await page.waitForTimeout(ATTESA);
    expect(await testo(page, '#anna .scrivi')).toBe('');
    await page.locator('#carla .rispondi').click();
    await expect.poll(() => testo(page, '#carla .scrivi'), { timeout: 9000 }).toBe('questa è per Carla');
  });
}

test('in una discussione incorporata, aperta la risposta col primo clic nel riquadro, il testo per Carla non compare sotto Anna', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html(DISCUSSIONE([['Anna', 'Ci vediamo alle otto davanti al cinema, chi viene?', 'anna'], ['Carla', 'Io porto il dolce, qualcuno è allergico alle noci?', 'carla']]), { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><body><p>Un articolo</p><iframe src="${dentro}" style="width:600px;height:500px"></iframe></body>`);
  const riquadro = () => page.frames().find((f) => f.url() === dentro);
  await expect.poll(() => Boolean(riquadro())).toBe(true);
  await rispondi(riquadro(), 'carla', 'questa è per Carla', page.keyboard);
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await ricarica(page);
  await expect.poll(() => (riquadro() ? riquadro().locator('#anna .rispondi').count().catch(() => 0) : 0)).toBe(1);
  await riquadro().locator('#anna .rispondi').click();
  await page.waitForTimeout(ATTESA);
  expect(await testo(riquadro(), '#anna .scrivi')).toBe('');
  await riquadro().locator('#carla .rispondi').click();
  await expect.poll(() => testo(riquadro(), '#carla .scrivi'), { timeout: 9000 }).toBe('questa è per Carla');
});

// Un sito di messaggi che non cambia indirizzo, con tante conversazioni in elenco: `come` si arriva a quella di Anna, con un
// clic o da sola dopo l'avviso dei cookie. Coi messaggi nuovi l'elenco si riordina.
const ALTRI = 'Luca Rossi,Mamma,Scuola,Giulia Verdi,Marco Neri,Condominio,Nonna Pina,Dottor Sala,Teresa Longo,Gianni Costa,Calcetto,Paolo Greco,Sara Fontana,Idraulico,Elena Serra,Davide Riva,Zia Rosa,Martina Gallo,Biblioteca,Fabio Leone,Irene Conti,Veterinario';
const CONVERSAZIONI = (campo, come) => `<!doctype html><html><head><meta charset="utf-8"><title>Messaggi</title></head><body style="margin:0;padding:24px;font-family:sans-serif">
<div id="cookie"><p>Usiamo i cookie per farti stare meglio</p><button id="accetto">Accetto</button></div>
<h1>Posta</h1><ul id="chi"><li data-c="anna">Anna Bianchi</li><li data-c="ufficio">Ufficio tecnico</li>${ALTRI.split(',').map((n) => `<li>${n}</li>`).join('')}<li data-c="palestra">Palestra</li></ul><div id="chat"></div>
<script>
  const M = { anna: ['Allora stasera vieni a cena?', 'Fammi sapere entro le sei'], ufficio: ['Buongiorno, il preventivo è pronto', 'Lo mandiamo al solito indirizzo'], palestra: ['Il corso di domani è annullato'] };
  if (localStorage.nuovo) { M.anna.push('Ho preso il pesce, ti va bene?'); document.getElementById('chi').prepend(document.querySelector('[data-c=palestra]')); }
  const apri = (c) => { document.getElementById('chat').innerHTML = '<h2>' + document.querySelector('[data-c=' + c + ']').textContent + '</h2>' + M[c].map((t) => '<p>' + t + '</p>').join('') + ${JSON.stringify(CAMPO[campo])}; };
  for (const li of document.querySelectorAll('li')) li.onclick = () => apri(li.dataset.c);
  const cookie = document.getElementById('cookie');
  if (localStorage.ok) cookie.remove();
  document.getElementById('accetto')?.addEventListener('click', () => { localStorage.ok = 1; cookie.remove(); if (${come === 'cookie'}) setTimeout(() => apri('anna'), 700); });
  if (localStorage.ok && ${come === 'cookie'}) apri('anna');
</script></body></html>`;

for (const campo of ['casella', 'editor']) {
  for (const come of ['elenco', 'cookie']) {
    test(`arrivato un messaggio nuovo, il testo torna nella conversazione aperta ${come === 'cookie' ? 'mentre si accettavano i cookie' : 'dall\'elenco'}, e solo lì (${campo})`, async ({ app, openTab, testServer }) => {
      const page = await testServer.openReady(openTab, CONVERSAZIONI(campo, come));
      const apre = (c) => page.locator(`li[data-c=${c}]`).click();
      if (come === 'cookie') await page.locator('#accetto').click(); else await apre('anna');
      await page.locator('.scrivi').click();
      await page.keyboard.type('arrivo alle otto');
      await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
      await page.evaluate(() => { localStorage.nuovo = '1'; });
      await ricarica(page);
      if (come === 'elenco') {
        await apre('ufficio');
        await page.waitForTimeout(ATTESA);
        expect(await testo(page, '.scrivi')).toBe('');
        await apre('anna');
      }
      await expect.poll(() => testo(page, '.scrivi'), { timeout: 9000 }).toBe('arrivo alle otto');
    });
  }
}

// #3874 — un modulo qualunque: intorno cambia una scritta, e la casella è la stessa.
const CONSIGLIATI = (l) => `<h3>Leggi anche</h3><ul>${l.map((x) => `<li>${x}</li>`).join('')}</ul>`;
for (const [nome, prima, poi, fermo] of [
  ['il saluto in cima', '<h1>Buongiorno Mario</h1>', '<h1>Buonasera Mario</h1>', '<p>Apri una segnalazione</p><label>Descrivi il problema</label>'],
  ['gli articoli consigliati sopra i commenti',
    CONSIGLIATI(['Il pane fatto in casa senza impasto e senza fatica', 'Dieci idee per la merenda dei bambini a scuola', 'Come scegliere le mele giuste al mercato']),
    CONSIGLIATI(['Le crostate di marmellata più buone di Roma', 'Il segreto della pasta frolla che non si rompe', 'Biscotti di Natale da preparare con gli amici']), '<h3>Lascia un commento</h3>'],
]) for (const campo of nome.includes('articoli') ? ['casella', 'editor'] : ['casella']) test(`${campo}: cambiato ${nome}, il testo torna`, async ({ app, openTab, testServer }) => {
  const articolo = nome.includes('articoli') ? '<p>Si sbucciano le mele, si tagliano a fette sottili e si mescolano con lo zucchero e la cannella.</p>'.repeat(6) : '';
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><title>Modulo</title></head><body style="padding:24px;font-family:sans-serif">${articolo}<div id="s"></div>${fermo}${CAMPO.casella}
    <script>document.getElementById('s').outerHTML = localStorage.poi || ${JSON.stringify(prima).replaceAll('</', '<\\/')};</script></body></html>`);
  await page.locator('.scrivi').click();
  await page.keyboard.type('un testo da non perdere');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await page.evaluate((p) => { localStorage.poi = p; }, poi);
  await ricarica(page);
  await expect.poll(() => testo(page, '.scrivi'), { timeout: 8000 }).toBe('un testo da non perdere');
});

// La conversazione aperta la sceglie il sito alla ricarica, e la casella è nata con la pagina.
test('in una casella semplice il testo per Anna non compare nella conversazione dell\'ufficio, e da Anna torna', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><title>Chat</title></head><body style="padding:24px;font-family:sans-serif"><h1>Messaggi</h1><div id="msg"></div>${CAMPO.casella}
    <script>const M = { anna: '<h2>Anna</h2><p>Allora stasera vieni a cena da noi oppure rimandiamo?</p>', ufficio: '<h2>Ufficio</h2><p>Buongiorno, il preventivo per la caldaia è pronto</p>' };
    document.getElementById('msg').innerHTML = M[localStorage.ultima || 'anna'];</script></body></html>`);
  await page.locator('.scrivi').click();
  await page.keyboard.type('arrivo alle otto, un bacio');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await page.evaluate(() => { localStorage.ultima = 'ufficio'; });
  await ricarica(page);
  await page.waitForTimeout(ATTESA);
  expect(await testo(page, '.scrivi')).toBe('');
  await page.evaluate(() => { localStorage.ultima = 'anna'; });
  await ricarica(page);
  await expect.poll(() => testo(page, '.scrivi'), { timeout: 8000 }).toBe('arrivo alle otto, un bacio');
});

// La casella è una, e il sito ci mette la bozza di chi si apre.
test('passando dalla casella di Anna a quella dell\'ufficio, che ha già una bozza, ognuno ritrova la sua', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><title>Chat</title></head><body style="padding:24px;font-family:sans-serif"><button id="anna">Anna</button><button id="ufficio">Ufficio</button><h2 id="chi"></h2><p id="msg"></p>${CAMPO.casella}
    <script>const bozze = { ufficio: localStorage.prima ? '' : 'buongiorno' }; let ora = ''; const box = document.querySelector('.scrivi');
    const M = { anna: 'Allora stasera vieni a cena da noi oppure rimandiamo', ufficio: 'Il preventivo per la caldaia è pronto' };
    function apri(c) { if (ora) bozze[ora] = box.value; ora = c; document.getElementById('chi').textContent = c; document.getElementById('msg').textContent = M[c]; box.value = bozze[c] || ''; }
    for (const c of ['anna', 'ufficio']) document.getElementById(c).onclick = () => apri(c);
    apri(localStorage.prima || 'anna');</script></body></html>`);
  await page.locator('.scrivi').click();
  await page.keyboard.type('arrivo alle otto amore');
  await page.waitForTimeout(800);
  await page.locator('#ufficio').click();
  await page.waitForTimeout(3500);
  await page.evaluate(() => { localStorage.prima = 'anna'; });
  await ricarica(page);
  await expect.poll(() => testo(page, '.scrivi'), { timeout: 8000 }).toBe('arrivo alle otto amore');
});

for (const [nome, prima] of [
  ['mentre un\'altra è aperta', () => document.querySelector('#anna .rispondi').click()],
  ['quando l\'ora sopra è cambiata', () => { localStorage.ora = 'un minuto fa'; for (const o of document.querySelectorAll('.ora')) o.textContent = localStorage.ora; }],
]) test(`riscritta la risposta a Carla ${nome}, resta solo l'ultima`, async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, DISCUSSIONE([['Anna', 'Ci vediamo alle otto?', 'anna'], ['Carla', 'Porto io il dolce', 'carla']]));
  await rispondi(page, 'carla', 'prima bozza', page.keyboard);
  await expect.poll(() => elenco(app), { timeout: 8000 }).toEqual(['prima bozza']);
  await page.locator('#carla .annulla').click();
  await page.evaluate(prima);
  // In un colpo solo: la prima bozza non fa in tempo a tornare nella casella.
  await page.evaluate(() => { document.querySelector('#carla .rispondi').click(); document.execCommand('insertText', false, 'seconda bozza'); });
  await expect.poll(() => elenco(app), { timeout: 8000 }).toEqual(['seconda bozza']);
  await ricarica(page);
  for (let i = 0; i < 2; i++) {
    await page.locator('#carla .rispondi').click();
    await expect.poll(() => testo(page, '#carla .scrivi'), { timeout: 5000 }).toBe('seconda bozza');
    await page.locator('#carla .annulla').click();
    await page.waitForTimeout(2500);
  }
});

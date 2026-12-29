// #2378.4 — il testo di un editor torna alla persona giusta anche dove il sito non dice con chi si parla, torna negli
// editor dentro un componente della pagina, e non si confonde coi caratteri che non si vedono.
import { test, expect } from './fixtures/electron.mjs';
import { EDITOR, quanti, ricarica, scrive, testo } from './helpers/editorDelSito.mjs';

test.describe.configure({ mode: 'parallel' });
const doc = (dentro) => `<!doctype html><html><head><meta charset="utf-8"><title>Chat</title></head><body style="padding:24px;font-family:sans-serif">${dentro}</body></html>`;
const BOX = EDITOR('id="box" role="textbox" aria-label="Scrivi un messaggio"');

test('due conversazioni con un messaggio corto e la stessa lista a fianco: il testo per Anna non compare all\'ufficio, e da Anna torna', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, doc(`<div style="display:flex"><nav style="width:200px"><p>Messaggi</p><p>Anna Bianchi</p><p>Ufficio tecnico</p><p>Palestra Rossi</p><p>Condominio</p></nav>
    <main><h2 id="chi"></h2><div id="msg"></div>${BOX}</main></div>
    <script>const c = localStorage.getItem('ultima') || 'Anna Bianchi'; document.getElementById('chi').textContent = c;
    document.getElementById('msg').innerHTML = c === 'Anna Bianchi' ? '<p>ciao</p>' : '<p>Salve</p>';</script>`));
  await scrive(page, app, 'arrivo alle otto, un bacio');
  await page.evaluate(() => localStorage.setItem('ultima', 'Ufficio tecnico'));
  await ricarica(page);
  await expect(page.locator('#chi')).toHaveText('Ufficio tecnico');
  await page.waitForTimeout(5000);
  expect(await testo(page)).toBe('');
  await page.evaluate(() => localStorage.setItem('ultima', 'Anna Bianchi'));
  await ricarica(page);
  await expect.poll(() => testo(page), { timeout: 9000 }).toBe('arrivo alle otto, un bacio');
});

// Il sito tiene una bozza per conversazione e la rimette quando si cambia: l'editor è sempre lo stesso, e non è mai vuoto.
test('passando fra due conversazioni con la bozza, ognuna ritrova la sua anche dopo la ricarica', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, doc(`<button id="anna">Anna</button><button id="ufficio">Ufficio</button><h2 id="chi"></h2><p id="msg"></p>${BOX}
    <script>const bozze = {}; let ora = ''; const box = document.getElementById('box');
    const M = { anna: 'Allora stasera vieni a cena da noi oppure rimandiamo a domani', ufficio: 'Buongiorno, il preventivo per la caldaia è pronto, lo mando al vostro indirizzo' };
    function apri(c) { if (ora) bozze[ora] = box.innerText.trim(); ora = c; document.getElementById('chi').textContent = c; document.getElementById('msg').textContent = M[c]; box.textContent = bozze[c] || ''; box.focus(); }
    for (const c of ['anna', 'ufficio']) document.getElementById(c).onclick = () => apri(c);
    apri(localStorage.getItem('prima') || 'anna');</script>`));
  await scrive(page, app, 'arrivo alle otto amore');
  await page.locator('#ufficio').click();
  await page.waitForTimeout(500);
  await page.keyboard.type('confermo il preventivo');
  await page.waitForTimeout(1500);
  await page.locator('#anna').click();
  await page.waitForTimeout(3000);
  expect(await testo(page)).toBe('arrivo alle otto amore');
  for (const [chi, atteso] of [['ufficio', 'confermo il preventivo'], ['anna', 'arrivo alle otto amore']]) {
    await page.evaluate((c) => localStorage.setItem('prima', c), chi);
    await ricarica(page);
    await expect(page.locator('#chi')).toHaveText(chi);
    await page.waitForTimeout(4500);
    expect(await testo(page)).toBe(atteso);
  }
});

// Le ultime parole si salvano prima che il sito, al clic, metta nello stesso editor la bozza dell'altro.
test('scritto ad Anna e cliccato subito sull\'ufficio, senza fermarsi: alla ricarica ognuno ha il suo testo intero', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, doc(`<button id="anna">Anna</button><button id="ufficio">Ufficio</button><h2 id="chi"></h2><p id="msg"></p>${BOX}
    <script>const bozze = { ufficio: 'buongiorno' }; let ora = ''; const box = document.getElementById('box');
    const M = { anna: 'Allora stasera vieni a cena da noi oppure rimandiamo a domani', ufficio: 'Il preventivo per la caldaia è pronto, lo mando al vostro indirizzo' };
    function apri(c) { if (ora) bozze[ora] = box.innerText.trim(); ora = c; document.getElementById('chi').textContent = c; document.getElementById('msg').textContent = M[c]; box.textContent = bozze[c] || '';
      box.focus(); getSelection().selectAllChildren(box); getSelection().collapseToEnd(); }
    for (const c of ['anna', 'ufficio']) document.getElementById(c).onmousedown = (e) => { e.preventDefault(); apri(c); };
    const prima = localStorage.getItem('prima'); if (prima) bozze.ufficio = ''; apri(prima || 'anna');</script>`));
  await page.locator('#box').click();
  await page.keyboard.type('arrivo alle otto amore');
  await page.locator('#ufficio').click();
  await page.keyboard.type(' confermo il preventivo');
  await page.locator('#anna').click();
  await page.waitForTimeout(2500);
  for (const [chi, atteso] of [['ufficio', 'buongiorno confermo il preventivo'], ['anna', 'arrivo alle otto amore']]) {
    await page.evaluate((c) => localStorage.setItem('prima', c), chi);
    await ricarica(page);
    await expect(page.locator('#chi')).toHaveText(chi);
    await expect.poll(() => testo(page), { timeout: 9000 }).toBe(atteso);
  }
});

// Il sito, dopo la ricarica, ha intorno all'editor altre scritte (#3727): `prima` quando si scrive, `dopo` quando si torna.
const ricaricato = async (prima, dopo, { app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, doc(`<div id="c"></div><script>document.getElementById('c').innerHTML = (localStorage.getItem('d') ? ${JSON.stringify(dopo)} : ${JSON.stringify(prima)});</script>`));
  await scrive(page, app, 'arrivo alle otto con la torta');
  await page.evaluate(() => localStorage.setItem('d', '1'));
  await ricarica(page);
  return page;
};
const POST = '<article><h2>La torta di mele della nonna</h2><p>Si sbucciano le mele, si tagliano a fette sottili e si mescolano con lo zucchero e la cannella.</p></article>';
const MESSAGGI = '<div><p>Allora stasera vieni a cena da noi oppure rimandiamo a domani</p><p>Fammi sapere entro le sei che faccio la spesa</p></div>';
for (const [cosa, prima, dopo] of [
  ['«Nessun commento» è diventato «1 commento»', `${POST}<section><h3>Nessun commento</h3><div>${BOX}</div></section>`, `${POST}<section><h3>1 commento</h3><p>Luca: buonissima, la rifaccio</p><div>${BOX}</div></section>`],
  ['«Sii il primo a commentare» non c\'è più', `${POST}<section><p>Sii il primo a commentare</p><div>${BOX}</div></section>`, `${POST}<section><p>Luca: buonissima, la rifaccio</p><div>${BOX}</div></section>`],
  ['«Anna sta scrivendo» non c\'è più', `<h2>Anna Bianchi</h2>${MESSAGGI}<div><span>Anna sta scrivendo</span>${BOX}</div>`, `<h2>Anna Bianchi</h2>${MESSAGGI}<div>${BOX}</div>`],
  ['è comparso un avviso del sito', `<main><h2>Anna Bianchi</h2>${MESSAGGI}<div>${BOX}</div></main>`, `<main><h2>Anna Bianchi</h2>${MESSAGGI}<div><p>Sei di nuovo in linea</p>${BOX}</div></main>`],
]) {
  test(`vicino all'editor ${cosa}: il testo torna lo stesso`, async ({ app, openTab, testServer }) => {
    const page = await ricaricato(prima, dopo, { app, openTab, testServer });
    await expect.poll(() => testo(page), { timeout: 9000 }).toBe('arrivo alle otto con la torta');
  });
}
const CHAT = (nome) => `<nav><p>Anna Bianchi</p><p>Marco Rossi</p><p>Ufficio</p></nav><main><h2>${nome}</h2><p>Attivo ora</p><div><p>Oggi</p><p>ciao</p><p>Visualizzato</p></div><div>${BOX}</div></main>`;
const APPENA = (nome) => `<main><h2>${nome}</h2><p>Scrivi il primo messaggio</p><div>${BOX}</div></main>`;
for (const [cosa, chat] of [['lo stesso «ciao» e le stesse scritte del sito', CHAT], ['ancora nessun messaggio', APPENA]]) {
  test(`un'altra persona con ${cosa}: il testo per Anna non compare`, async ({ app, openTab, testServer }) => {
    const page = await ricaricato(chat('Anna Bianchi'), chat('Marco Rossi'), { app, openTab, testServer });
    await page.waitForTimeout(6000);
    expect(await testo(page)).toBe('');
  });
}

// Il riquadro dei commenti dei social: il sito lo costruisce come componente, e l'editor, da solo o col suo pulsante, sta
// oltre il confine dell'ombra.
const componente = (pulsanteDentro) => doc(`<h2>Il post del giorno sulle torte di mele</h2><ul id="mandati"></ul><x-commento id="host"></x-commento>${pulsanteDentro ? '' : '<button class="invia">Commenta</button>'}
  <script>customElements.define('x-commento', class extends HTMLElement { constructor() { super();
      this.attachShadow({ mode: 'open' }).innerHTML = ${JSON.stringify(`<div>${EDITOR('id="box" role="textbox" aria-label="Partecipa alla conversazione"')}</div>${pulsanteDentro ? '<button class="invia">Commenta</button>' : ''}`)}; } });
    const dentro = document.getElementById('host').shadowRoot;
    (dentro.querySelector('.invia') || document.querySelector('.invia')).onclick = () => { const b = dentro.getElementById('box'); const t = b.innerText.trim();
      setTimeout(() => { const li = document.createElement('li'); li.textContent = t; document.getElementById('mandati').append(li); b.textContent = ''; }, 300); };</script>`);
const nelComponente = (page) => page.evaluate(() => document.getElementById('host').shadowRoot.getElementById('box').innerText.trim());

const tornaEParte = async (pulsanteDentro, { app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, componente(pulsanteDentro));
  await scrive(page, app, 'anche io la faccio così');
  await ricarica(page);
  await expect.poll(() => nelComponente(page), { timeout: 9000 }).toBe('anche io la faccio così');
  // Rimesso, cancellarne un pezzo scrive nell'editor giusto.
  await page.locator('#box').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(1200);
  await ricarica(page);
  await expect.poll(() => nelComponente(page), { timeout: 9000 }).toBe('anche io la faccio cos');
  await page.locator('.invia').click();
  await expect(page.locator('#mandati li')).toHaveText('anche io la faccio cos');
  await expect.poll(() => quanti(app), { timeout: 5000 }).toBe(0);
  await ricarica(page);
  await page.waitForTimeout(4500);
  expect(await nelComponente(page)).toBe('');
};
test('in un editor dentro un componente della pagina il commento torna dopo la ricarica, e inviato dal pulsante lì dentro non ricompare', async ({ app, openTab, testServer }) => {
  await tornaEParte(true, { app, openTab, testServer });
});
test('in un editor dentro un componente della pagina il commento torna dopo la ricarica, e inviato dal pulsante fuori non ricompare', async ({ app, openTab, testServer }) => {
  await tornaEParte(false, { app, openTab, testServer });
});

test('un editor che sembra vuoto ma ha dentro caratteri che non si vedono ritrova il testo', async ({ app, openTab, testServer }) => {
  // Ognuno dei cinque, da solo, in un editor suo.
  const segni = ['\\u200b', '\\u200c', '\\u200d', '\\u2060', '\\ufeff'];
  const page = await testServer.openReady(openTab, doc(`${segni.map((_, i) => `<h3>Domanda ${'abcde'[i].repeat(6)} del questionario</h3>${EDITOR(`id="q${i}" role="textbox" aria-label="Risposta ${'abcde'[i]}"`)}`).join('')}
    <script>[${segni.map((s) => `'${s}'`).join(',')}].forEach((s, i) => { document.getElementById('q' + i).innerHTML = '<p>' + s + '<br></p>'; });</script>`));
  for (let i = 0; i < segni.length; i++) {
    await page.locator(`#q${i}`).click();
    await page.keyboard.type(`risposta numero ${i}`);
  }
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(segni.length);
  await ricarica(page);
  for (let i = 0; i < segni.length; i++) {
    await expect.poll(() => page.locator(`#q${i}`).innerText().then((t) => t.replace(/[\u200b-\u200d\u2060\ufeff]/g, '').trim()), { timeout: 20000 }).toBe(`risposta numero ${i}`);
  }
});

test('la bozza del sito che arriva accanto resta intera anche coi caratteri che non si vedono in mezzo', async ({ app, openTab, testServer }) => {
  const BOZZA = '\\u200bla bozza\\u2060 del \\ufeffsito\\u200b';
  const page = await testServer.openReady(openTab, doc(`<h2>Il post del giorno sulle torte di mele</h2>${BOX}
    <script>const riga = (t) => { const p = document.createElement('p'); p.textContent = t; return p; };
    if (localStorage.getItem('b')) setTimeout(() => { const b = document.getElementById('box'); const mio = b.innerText.trim(); b.replaceChildren(riga('${BOZZA}'), riga('\\u2060\\u200b' + mio + '\\ufeff')); }, 6000);</script>`));
  await scrive(page, app, 'testo di Filo');
  await page.evaluate(() => localStorage.setItem('b', '1'));
  await ricarica(page);
  await expect.poll(() => testo(page), { timeout: 5500 }).toBe('testo di Filo');
  const visto = () => page.evaluate(() => document.getElementById('box').innerText.replace(/[\u200b-\u200d\u2060\ufeff]/g, '').trim());
  await expect.poll(visto, { timeout: 5000 }).toContain('la bozza del sito');
  await expect.poll(visto, { timeout: 5000 }).toBe('la bozza del sito');
});

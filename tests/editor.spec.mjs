// Verifica l'app Editor: launcher nella shell, editor di testo contenteditable, conteggio parole live e cerca e
// sostituisci, che stanno nel pannello di destra (#1433).

import { test, expect } from './fixtures/electron.mjs';
import { apriPannello, strumento } from './helpers/strumentiEditor.mjs';

const conteggio = (page) => strumento(page, 'word-count').locator('.wc-num');
async function apriEditor(openTab) {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('.pd-elemento[data-elemento="word-count"] .wc-num', { state: 'attached' });
  return page;
}

test('il launcher app apre l\'editor', async ({ shell, openTab }) => {
  // Il bottone app è presente nella barra indirizzi.
  await expect(shell.locator('#nav-apps')).toHaveCount(1);

  // Il menu App è ora un popup nativo (Menu.popup) quindi non ha DOM nella
  // shell. Verifichiamo direttamente che l'editor si apra.
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await expect(page.locator('#doc')).toHaveAttribute('contenteditable', 'true');
});

test('conteggio parole si aggiorna in tempo reale', async ({ openTab }) => {
  const page = await apriEditor(openTab);
  await page.click('#doc');
  await page.evaluate(() => {
    const doc = document.getElementById('doc');
    doc.innerHTML = '<p>uno due tre quattro</p>';
    doc.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(conteggio(page)).toHaveText('4');
});

test('conteggio parole non fonde parole a cavallo dei blocchi', async ({ openTab }) => {
  const page = await apriEditor(openTab);
  await page.click('#doc');
  // Documento su più paragrafi: 6 parole reali. Prima del fix textContent
  // concatenava i blocchi ("worldFoo", "barapple"…) e contava solo 3.
  await page.evaluate(() => {
    const doc = document.getElementById('doc');
    doc.innerHTML = '<p>Hello world</p><p>Foo bar</p><p>apple</p><p>banana</p>';
    doc.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(conteggio(page)).toHaveText('6');

  // Anche con elenchi puntati e <br> le parole non si fondono.
  await page.evaluate(() => {
    const doc = document.getElementById('doc');
    doc.innerHTML = '<ul><li>primo punto</li><li>secondo punto</li></ul><p>uno<br>due</p>';
    doc.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(conteggio(page)).toHaveText('6');
});

test('statistiche di un documento vuoto sono tutte a zero', async ({ openTab }) => {
  const page = await apriEditor(openTab);
  // Documento vuoto: apri "Statistiche documento" cliccando il conteggio nel pannello.
  await apriPannello(page);
  await strumento(page, 'word-count').locator('.ed-wc').click();
  const rows = page.locator('.ed-stat-row');
  await expect(rows).toHaveCount(5);
  // Ogni metrica è 0 — incluso Paragrafi (prima mostrava 1 per il <p> vuoto)
  // e Tempo di lettura (prima forzato a ~1 min).
  await expect(page.locator('.ed-stat-row', { hasText: 'Parole' }).locator('.v')).toHaveText('0');
  await expect(page.locator('.ed-stat-row', { hasText: 'Caratteri' }).locator('.v')).toHaveText('0');
  await expect(page.locator('.ed-stat-row', { hasText: 'Frasi' }).locator('.v')).toHaveText('0');
  await expect(page.locator('.ed-stat-row', { hasText: 'Paragrafi' }).locator('.v')).toHaveText('0');
  await expect(page.locator('.ed-stat-row', { hasText: 'Tempo di lettura' }).locator('.v')).toHaveText('~0 min');

  // Ogni blocco che dà parole è anche un paragrafo, una volta sola: codice, righe di un incolla corto, celle.
  for (const [html, quanti] of [
    ['<pre>codice uno</pre>', '1'],
    ['<h1>Titolo</h1><div>una</div><div>due</div><p><br></p><blockquote><p>tre</p></blockquote>', '4'],
    ['<table><tbody><tr><td>a</td><td>b</td></tr></tbody></table>', '2'],
  ]) {
    await page.locator('#ovClose').click();
    await page.evaluate((h) => {
      const doc = document.getElementById('doc');
      doc.innerHTML = h;
      doc.dispatchEvent(new Event('input', { bubbles: true }));
    }, html);
    await strumento(page, 'word-count').locator('.ed-wc').click();
    await expect(page.locator('.ed-stat-row', { hasText: 'Paragrafi' }).locator('.v'), html).toHaveText(quanti);
  }
});

test('token di sola punteggiatura non contano come parole', async ({ openTab }) => {
  const page = await apriEditor(openTab);
  await page.click('#doc');
  // Solo punteggiatura: prima del fix ",,, ..." contava 2 parole.
  await page.evaluate(() => {
    const doc = document.getElementById('doc');
    doc.innerHTML = '<p>,,, ...</p>';
    doc.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(conteggio(page)).toHaveText('0');
  // Mescolando parole e punteggiatura conta solo le parole reali.
  await page.evaluate(() => {
    const doc = document.getElementById('doc');
    doc.innerHTML = '<p>ciao , mondo ... !</p>';
    doc.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(conteggio(page)).toHaveText('2');
});

// Feedback #310: "Sostituisci" (uno) deve avanzare alla corrispondenza
// successiva e NON ri-matchare dentro il testo appena inserito. Prima del fix
// la ricerca veniva rilanciata da capo dopo ogni sostituzione: con cerca "cat"
// e sostituisci "cats" tre click producevano "catsss cat cat" invece di
// "cats cats cats".
test('Sostituisci (uno) avanza alla successiva e non ri-matcha la sostituzione', async ({ openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.evaluate(() => {
    const doc = document.getElementById('doc');
    doc.innerHTML = '<p>cat cat cat</p>';
    doc.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await apriPannello(page);
  await page.fill('[data-sr="find"]', 'cat');
  await page.fill('[data-sr="repl"]', 'cats');
  await expect(page.locator('[data-sr="count"]')).toHaveText('1/3');

  // 1° click: sostituita la prima, la selezione avanza alla successiva
  // (2 rimaste, corrente è la prima delle rimaste) — niente reset né re-match.
  await page.click('[data-sr="one"]');
  await expect(page.locator('[data-sr="count"]')).toHaveText('1/2');
  await page.click('[data-sr="one"]');
  await expect(page.locator('[data-sr="count"]')).toHaveText('1/1');
  await page.click('[data-sr="one"]');
  await expect(page.locator('[data-sr="count"]')).toHaveText('nessun risultato');

  // Successo: tutte e tre le occorrenze sostituite una per volta.
  await expect(page.locator('#doc')).toHaveText('cats cats cats');
});

// Sostituendo una corrispondenza a metà documento la posizione non torna in
// cima: la corrente diventa quella subito dopo la sostituita.
test('Sostituisci (uno) a metà documento mantiene la posizione', async ({ openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.evaluate(() => {
    const doc = document.getElementById('doc');
    doc.innerHTML = '<p>foo uno foo due foo tre</p>';
    doc.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await apriPannello(page);
  await page.fill('[data-sr="find"]', 'foo');
  await page.fill('[data-sr="repl"]', 'bar');
  await expect(page.locator('[data-sr="count"]')).toHaveText('1/3');
  // Avanza alla seconda corrispondenza e sostituisci quella.
  await page.click('[data-sr="next"]');
  await expect(page.locator('[data-sr="count"]')).toHaveText('2/3');
  await page.click('[data-sr="one"]');
  // La corrente ora è la (ex) terza: contatore 2/2, non 1/2 (reset in cima).
  await expect(page.locator('[data-sr="count"]')).toHaveText('2/2');
  await expect(page.locator('#doc')).toHaveText('foo uno bar due foo tre');
  // La corrispondenza evidenziata come corrente è l'ultima ("foo tre").
  const currentIsLast = await page.evaluate(() => {
    const hits = [...document.querySelectorAll('mark.ed-find-hit')];
    return hits.length === 2 && hits[1].classList.contains('current');
  });
  expect(currentIsLast).toBe(true);
});

// Feedback #228: una parola spezzata da formattazione inline (una parte in
// grassetto) vive in più nodi testo ("al" + "fa"). Prima del fix la ricerca
// scorreva nodo per nodo: nessun nodo conteneva la parola intera, quindi quella
// occorrenza non veniva né contata né sostituita — "Sostituisci tutto" lasciava
// parole nel testo senza avvisare. Ora la ricerca lavora sul testo concatenato
// del blocco e mappa gli offset ai nodi.
test('Cerca e sostituisci trova le parole con formattazione mista (#228)', async ({ openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.evaluate(() => {
    const doc = document.getElementById('doc');
    // "Nome: alfa, alfa e alfa." con la SOLA parte "fa" dell'ultima "alfa" in grassetto.
    doc.innerHTML = '<p>Nome: alfa, alfa e al<strong>fa</strong>.</p>';
    doc.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await apriPannello(page);
  await page.fill('[data-sr="find"]', 'alfa');
  // Tutte e tre le occorrenze trovate, compresa quella spezzata dal grassetto.
  await expect(page.locator('[data-sr="count"]')).toHaveText('1/3');
  // "Sostituisci tutto" non deve lasciare nessuna "alfa" nel testo.
  await page.fill('[data-sr="repl"]', 'OMEGA');
  await page.click('[data-sr="all"]');
  await expect(page.locator('#doc')).toHaveText('Nome: OMEGA, OMEGA e OMEGA.');
  await expect(page.locator('[data-sr="count"]')).toHaveText('nessun risultato');
});

// #1475: un testo lungo incollato entrava una riga per volta e fermava la pagina per minuti. Adesso entra intero, a
// paragrafi, in pochi secondi, e si annulla; la riga a metà del paragrafo si unisce come prima.
async function incolla(app, page, testo) {
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), testo);
  const t0 = Date.now();
  await page.keyboard.press('Control+V');
  await page.evaluate(() => new Promise((r) => setTimeout(r, 0)));
  return Date.now() - t0;
}

test('un testo di 1.500 righe incollato entra intero, a paragrafi, in pochi secondi', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.locator('#doc').click();
  const righe = Array.from({ length: 1500 }, (_, i) => (i === 7 ? '' : `Riga ${i}: <b>non grassetto</b> &  due  spazi.`));
  const ms = await incolla(app, page, righe.join('\n'));
  expect(ms, `incolla durato ${ms} ms`).toBeLessThan(5_000);
  const dentro = await page.evaluate(() => {
    const ps = [...document.querySelectorAll('#doc > p')];
    return { n: ps.length, primo: ps[0].textContent, vuoto: ps[7].textContent, ultimo: ps[ps.length - 1].textContent, grassetti: document.querySelectorAll('#doc b').length };
  });
  expect(dentro.n).toBe(1500);
  expect(dentro.primo.replace(/ /g, ' ')).toBe('Riga 0: <b>non grassetto</b> &  due  spazi.');
  expect(dentro.vuoto).toBe('');
  expect(dentro.ultimo.replace(/ /g, ' ')).toBe('Riga 1499: <b>non grassetto</b> &  due  spazi.');
  expect(dentro.grassetti).toBe(0);
  // Un solo annulla toglie tutto l'incolla (#1475.2).
  await page.keyboard.press('Control+Z');
  await expect.poll(() => page.evaluate(() => document.getElementById('doc').innerText.trim())).toBe('');
});

// #1475.2: l'incolla lungo entra anche con la prima riga vuota o all'inizio di un paragrafo non primo, si annulla in un
// passo, e non ferma la pagina in un documento vuoto o in una voce di elenco.
function foglio(page, html, dove) {
  return page.evaluate(({ html, dove }) => {
    const d = document.getElementById('doc');
    d.innerHTML = html;
    d.focus();
    const nodo = new Function('d', `return ${dove.nodo}`)(d);
    const r = document.createRange();
    r.setStart(nodo, dove.off);
    r.collapse(true);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
    return d.innerHTML;
  }, { html, dove });
}
function erroriDi(page) {
  const errori = [];
  page.on('pageerror', (e) => errori.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errori.push(m.text()); });
  return errori;
}
// Lo spazio di larghezza zero è l'ancora dell'incolla lungo: non si vede e il documento salvato non lo porta.
const senzaAncora = (t) => t.split(String.fromCharCode(0x200b)).join('');
const blocchi = (page, sel = '#doc > p') => page.evaluate((s) => [...document.querySelectorAll(s)].map((p) => p.textContent), sel).then((b) => b.map(senzaAncora));
// Il tasto per chiudere una sezione lo rimette l'editor a ogni modifica: non è contenuto.
const foglioVisto = (page) => page.evaluate(() => {
  const c = document.getElementById('doc').cloneNode(true);
  c.querySelectorAll('.ed-collapse-toggle').forEach((b) => b.remove());
  return c.innerHTML;
}).then(senzaAncora);

test('all\'inizio di un paragrafo non primo, 60 righe con la prima vuota entrano, senza errori, e il cursore resta prima del resto', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await apriEditor(openTab);
  const errori = erroriDi(page);
  await foglio(page, '<p>uno</p><p>due</p>', { nodo: 'd.lastChild.firstChild', off: 0 });
  await incolla(app, page, ['', ...Array.from({ length: 59 }, (_, i) => `R${i + 1}`)].join('\n'));
  const ps = await blocchi(page);
  expect(ps).toEqual(['uno', '', ...Array.from({ length: 58 }, (_, i) => `R${i + 1}`), 'R59due']);
  await page.keyboard.type('X');
  expect((await blocchi(page)).at(-1)).toBe('R59Xdue');
  expect(errori).toEqual([]);
});

test('100 righe incollate in fondo a un paragrafo: un Ctrl+Z riporta il documento identico', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await apriEditor(openTab);
  const prima = await foglio(page, '<p>alfa beta</p><p>gamma</p>', { nodo: 'd.firstChild.firstChild', off: 9 });
  await incolla(app, page, Array.from({ length: 100 }, (_, i) => `R${i}`).join('\n'));
  const ps = await blocchi(page);
  expect(ps.length).toBe(101);
  expect(ps[0]).toBe('alfa betaR0');
  expect(ps[100]).toBe('gamma');
  await page.keyboard.press('Control+Z');
  await expect.poll(() => page.evaluate(() => document.getElementById('doc').innerHTML)).toBe(prima);
});

test('600 righe con la prima vuota in un documento vuoto, e 600 in una voce di elenco: entrano in fretta e si annullano in un passo', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const page = await apriEditor(openTab);
  const righe = ['', ...Array.from({ length: 599 }, (_, i) => `Riga ${i + 1} del testo incollato`)];
  await page.locator('#doc').click();
  let ms = await incolla(app, page, righe.join('\n'));
  expect(ms, `incolla durato ${ms} ms`).toBeLessThan(2_000);
  const ps = await blocchi(page);
  expect(ps.length).toBe(600);
  expect(ps[0]).toBe('');
  expect(ps[599]).toBe('Riga 599 del testo incollato');
  await page.keyboard.press('Control+Z');
  await expect.poll(() => page.evaluate(() => document.getElementById('doc').innerText.trim())).toBe('');

  const elenco = await foglio(page, '<ul><li>voce</li><li>dopo</li></ul>', { nodo: "d.querySelector('li').firstChild", off: 4 });
  const voci = Array.from({ length: 600 }, (_, i) => `V${i}`);
  ms = await incolla(app, page, voci.join('\n'));
  expect(ms, `incolla nell'elenco durato ${ms} ms`).toBeLessThan(2_000);
  const li = await blocchi(page, '#doc li');
  expect(li).toEqual(['voceV0', ...voci.slice(1), 'dopo']);
  await page.keyboard.type('!');
  expect((await blocchi(page, '#doc li')).at(-2)).toBe('V599!');
  await page.keyboard.press('Control+Z');
  await page.keyboard.press('Control+Z');
  await expect.poll(() => page.evaluate(() => document.getElementById('doc').innerHTML)).toBe(elenco);
});

test('in una riga vuota sopra un paragrafo, e su tutto il testo selezionato, l\'incolla lungo entra in fretta e si annulla in un passo', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await apriEditor(openTab);
  const righe = Array.from({ length: 600 }, (_, i) => `Riga ${i}`);
  const prima = await foglio(page, '<p><br></p><p>dopo</p>', { nodo: 'd.firstChild', off: 0 });
  let ms = await incolla(app, page, righe.join('\n'));
  expect(ms, `incolla durato ${ms} ms`).toBeLessThan(2_000);
  expect(await blocchi(page)).toEqual([...righe, 'dopo']);
  await page.keyboard.type('X');
  expect((await blocchi(page)).slice(-2)).toEqual(['Riga 599X', 'dopo']);
  await page.keyboard.press('Control+Z');
  await page.keyboard.press('Control+Z');
  await expect.poll(() => page.evaluate(() => document.getElementById('doc').innerHTML)).toBe(prima);

  const tutto = await foglio(page, '<p>uno <b>due</b></p><p>tre</p>', { nodo: 'd.firstChild.firstChild', off: 0 });
  await page.keyboard.press('Control+A');
  ms = await incolla(app, page, righe.join('\n'));
  expect(ms, `incolla su tutto durato ${ms} ms`).toBeLessThan(2_000);
  expect(await blocchi(page)).toEqual(righe);
  await page.keyboard.press('Control+Z');
  await expect.poll(() => foglioVisto(page)).toBe(tutto);
});

test('in una riga vuota sotto un paragrafo, 600 righe che cominciano con un carattere solo entrano in fretta', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await apriEditor(openTab);
  const prima = await foglio(page, '<p>titolo <b>forte</b></p><p><br></p>', { nodo: 'd.lastChild', off: 0 });
  const righe = ['x', ...Array.from({ length: 599 }, (_, i) => `Riga ${i + 1}`)];
  const ms = await incolla(app, page, righe.join('\n'));
  expect(ms, `incolla durato ${ms} ms`).toBeLessThan(2_000);
  expect(await blocchi(page)).toEqual(['titolo forte', ...righe]);
  expect(await page.evaluate(() => [...document.querySelectorAll('#doc > p:first-child b')].map((b) => b.textContent).join(''))).toBe('forte');
  await page.keyboard.press('Control+Z');
  await expect.poll(() => page.evaluate(() => document.getElementById('doc').innerHTML)).toBe(prima);
});

test('incollato a metà di un paragrafo, il testo lungo si unisce come una riga sola', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.evaluate(() => {
    const d = document.getElementById('doc');
    d.innerHTML = '<p>prima<b>GRAS</b>dopo</p>';
    d.focus();
    const t = d.querySelector('b').firstChild;
    const r = document.createRange();
    r.setStart(t, 2);
    r.collapse(true);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  });
  await incolla(app, page, Array.from({ length: 60 }, (_, i) => `R${i}`).join('\n'));
  const ps = await page.evaluate(() => [...document.querySelectorAll('#doc > p')].map((p) => p.textContent));
  expect(ps.length).toBe(60);
  expect(ps[0]).toBe('primaGRR0');
  expect(ps[1]).toBe('R1');
  expect(ps[59]).toBe('R59ASdopo');
});

// #1697: le strade che restavano lente. Tutto il documento con un titolo e un elenco, la fine di una citazione, il
// paragrafo vuoto dopo un elenco; e in un documento appena aperto con un elenco l'incolla resta nell'elenco.
test('su tutto un documento con titolo ed elenco, l\'incolla lungo entra in fretta, si annulla in un passo e non salva l\'ancora', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await apriEditor(openTab);
  await foglio(page, '<h1>Titolo</h1><p>testo di prima</p><ul><li>voce a</li><li>voce b</li></ul>', { nodo: "d.querySelector('p').firstChild", off: 0 });
  const prima = await foglioVisto(page);
  await page.keyboard.press('Control+A');
  const righe = Array.from({ length: 1000 }, (_, i) => `Riga ${i}`);
  const ms = await incolla(app, page, righe.join('\n'));
  expect(ms, `incolla durato ${ms} ms`).toBeLessThan(2_000);
  expect(await blocchi(page, '#doc > h1, #doc > p')).toEqual(righe);
  expect(await page.locator('#doc li').count()).toBe(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('filo.editor.collection') || ''), { timeout: 15_000 }).toContain('Riga 999');
  expect(await page.evaluate(() => localStorage.getItem('filo.editor.collection').includes(String.fromCharCode(0x200b)))).toBe(false);
  await page.keyboard.press('Control+Z');
  await expect.poll(() => foglioVisto(page)).toBe(prima);
});

test('in fondo a una citazione e nel paragrafo vuoto dopo un elenco, l\'incolla lungo entra in fretta', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await apriEditor(openTab);
  await foglio(page, '<blockquote>citato</blockquote><p>dopo</p>', { nodo: "d.querySelector('blockquote').firstChild", off: 6 });
  const righe = Array.from({ length: 600 }, (_, i) => `Riga ${i}`);
  let ms = await incolla(app, page, righe.join('\n'));
  expect(ms, `incolla nella citazione durato ${ms} ms`).toBeLessThan(2_000);
  const citate = (await blocchi(page, '#doc > blockquote')).join('|');
  expect(citate).toContain('Riga 0');
  expect(citate).toContain('Riga 599');
  expect((await blocchi(page)).at(-1)).toBe('dopo');

  const prima = await foglio(page, '<ul><li>uno</li><li>due</li></ul><p><br></p><p>sotto</p>', { nodo: "d.querySelector('p')", off: 0 });
  const tante = Array.from({ length: 1500 }, (_, i) => `Riga ${i}`);
  ms = await incolla(app, page, tante.join('\n'));
  expect(ms, `incolla dopo l'elenco durato ${ms} ms`).toBeLessThan(2_000);
  expect(await blocchi(page)).toEqual([...tante, 'sotto']);
  expect(await blocchi(page, '#doc li')).toEqual(['uno', 'due']);
  await page.keyboard.press('Control+Z');
  await expect.poll(() => foglioVisto(page)).toBe(prima);
});

test('in un documento vuoto che comincia con un elenco, l\'incolla lungo entra come voci e si annulla in un passo', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await apriEditor(openTab);
  const prima = await foglio(page, '<ul><li><br></li></ul>', { nodo: "d.querySelector('li')", off: 0 });
  const righe = Array.from({ length: 60 }, (_, i) => `V${i}`);
  await incolla(app, page, righe.join('\n'));
  expect(await blocchi(page, '#doc li')).toEqual(righe);
  await page.keyboard.press('Control+Z');
  await expect.poll(() => foglioVisto(page)).toBe(prima);
});

// #1697.2: le ultime strade lente, l'annulla che si perdeva in un foglio vuoto, e l'ancora invisibile che restava.
const ANCORA = String.fromCharCode(0x200b);
const ancoreNelFoglio = (page) => page.evaluate((z) => document.getElementById('doc').innerHTML.split(z).length - 1, ANCORA);
function selezione(page, html, imposta) {
  return page.evaluate(({ html, imposta }) => {
    const d = document.getElementById('doc');
    d.innerHTML = html;
    d.focus();
    const r = document.createRange();
    new Function('d', 'r', imposta)(d, r);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
    return d.innerHTML;
  }, { html, imposta });
}

test('una selezione che parte da una voce di elenco e finisce in un\'altra voce o fuori: 1000 righe entrano in fretta come voci', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await apriEditor(openTab);
  const righe = Array.from({ length: 1000 }, (_, i) => `R${i}`);
  await page.locator('#doc').click();
  await page.keyboard.type('- uno');
  await page.keyboard.press('Enter');
  await page.keyboard.type('due');
  await page.keyboard.press('Enter');
  await page.keyboard.type('tre');
  await page.keyboard.press('Shift+ArrowUp');
  await page.keyboard.press('Shift+ArrowUp');
  // Dove la freccia posa l'inizio della selezione nella prima voce lo decide la larghezza delle lettere.
  const [davanti, dietro] = await page.evaluate(() => {
    const r = getSelection().getRangeAt(0);
    return [r.startContainer.nodeValue.slice(0, r.startOffset), r.endContainer.nodeValue.slice(r.endOffset)];
  });
  let ms = await incolla(app, page, righe.join('\n'));
  expect(ms, `incolla da voce a voce durato ${ms} ms`).toBeLessThan(2_000);
  expect(await blocchi(page, '#doc li')).toEqual([`${davanti}R0`, ...righe.slice(1, -1), `R999${dietro}`]);

  const prima = await selezione(page, '<ul><li>voce uno</li><li>voce due</li></ul><p>paragrafo dopo</p>',
    'r.setStart(d.querySelectorAll("li")[1].firstChild, 3); r.setEnd(d.querySelector("p").firstChild, 5);');
  ms = await incolla(app, page, righe.join('\n'));
  expect(ms, `incolla da voce a paragrafo durato ${ms} ms`).toBeLessThan(2_000);
  expect(await blocchi(page, '#doc li')).toEqual(['voce uno', 'vocR0', ...righe.slice(1, -1), 'R999rafo dopo']);
  expect(await page.locator('#doc > p').count()).toBe(0);
  await page.keyboard.type('X');
  expect((await blocchi(page, '#doc li')).at(-1)).toBe('R999Xrafo dopo');
  await page.keyboard.press('Control+Z');
  await page.keyboard.press('Control+Z');
  await expect.poll(() => foglioVisto(page)).toBe(prima);
});

test('a metà e in fondo a una voce con altre voci dopo, 4000 righe entrano in fretta come voci e si annullano in un passo', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await apriEditor(openTab);
  const righe = Array.from({ length: 4000 }, (_, i) => `R${i}`);
  for (const [off, davanti, dietro] of [[4, 'voce', ' uno'], [8, 'voce uno', '']]) {
    const prima = await foglio(page, '<ol><li>voce uno</li><li>voce due</li></ol><p>dopo</p>', { nodo: 'd.querySelector("li").firstChild', off });
    const ms = await incolla(app, page, righe.join('\n'));
    expect(ms, `incolla a ${off} durato ${ms} ms`).toBeLessThan(2_000);
    expect(await page.locator('#doc ol').count()).toBe(1);
    expect(await blocchi(page, '#doc li')).toEqual([`${davanti}R0`, ...righe.slice(1, -1), `R3999${dietro}`, 'voce due']);
    await page.keyboard.press('Control+Z');
    await expect.poll(() => foglioVisto(page)).toBe(prima);
  }
});

test('a metà di un paragrafo 3000 righe entrano in fretta, e quello che seguiva chiude l\'ultima riga', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await apriEditor(openTab);
  const prima = await foglio(page, '<p>primo</p><p>prima parte<b> dopo</b> parte</p><p>ultimo</p>', { nodo: 'd.children[1].firstChild', off: 11 });
  const righe = Array.from({ length: 3000 }, (_, i) => `R${i}`);
  const ms = await incolla(app, page, righe.join('\n'));
  expect(ms, `incolla durato ${ms} ms`).toBeLessThan(2_000);
  expect(await blocchi(page)).toEqual(['primo', 'prima parteR0', ...righe.slice(1, -1), 'R2999 dopo parte', 'ultimo']);
  expect(await page.evaluate(() => [...document.querySelectorAll('#doc b')].map((b) => b.textContent))).toEqual([' dopo']);
  await page.keyboard.type('X');
  expect((await blocchi(page)).at(-2)).toBe('R2999X dopo parte');
  await page.keyboard.press('Control+Z');
  await page.keyboard.press('Control+Z');
  await expect.poll(() => foglioVisto(page)).toBe(prima);
});

test('in un foglio svuotato l\'incolla lungo si annulla e lascia la storia di prima; in un titolo appena aperto il titolo torna', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await apriEditor(openTab);
  const righe = Array.from({ length: 600 }, (_, i) => `Riga ${i}`);
  await page.locator('#doc').click();
  await page.keyboard.type('abc def');
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  const ms = await incolla(app, page, righe.join('\n'));
  expect(ms, `incolla durato ${ms} ms`).toBeLessThan(2_000);
  expect(await blocchi(page)).toEqual(righe);
  expect(await ancoreNelFoglio(page)).toBe(0);
  await page.keyboard.press('Control+Z');
  await expect.poll(() => page.evaluate(() => document.getElementById('doc').innerText.trim())).toBe('');
  expect(await ancoreNelFoglio(page)).toBe(0);
  await page.keyboard.press('Control+Z');
  await expect(page.locator('#doc')).toHaveText('abc def');
  // Ripetuto, l'incolla torna senza l'ancora.
  await page.keyboard.press('Control+Shift+Z');
  await page.keyboard.press('Control+Shift+Z');
  await expect.poll(() => blocchi(page)).toEqual(righe);
  expect(await ancoreNelFoglio(page)).toBe(0);

  await selezione(page, '<p><br></p>', 'r.setStart(d.firstChild, 0);');
  await page.keyboard.type('# ');
  await expect(page.locator('#doc h1')).toHaveCount(1);
  // «# » non lascia un paragrafo vuoto sotto il titolo (#2279).
  await expect(page.locator('#doc > p')).toHaveCount(0);
  await incolla(app, page, righe.join('\n'));
  expect(await blocchi(page, '#doc > h1, #doc > p')).toEqual(righe);
  expect(await blocchi(page, '#doc > h1')).toEqual(['Riga 0']);
  expect(await page.locator('#doc > p').count()).toBe(righe.length - 1);
  await page.keyboard.press('Control+Z');
  await expect(page.locator('#doc > h1')).toHaveCount(1);
  await expect(page.locator('#doc')).not.toContainText('Riga');
  await expect(page.locator('#doc > p')).toHaveCount(0);
});

test('l\'incolla lungo non lascia caratteri invisibili: né in una citazione appena aperta, né nel testo copiato, né dopo l\'annulla', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await apriEditor(openTab);
  await page.locator('#doc').click();
  await page.keyboard.type('> ');
  const righe = Array.from({ length: 60 }, (_, i) => `Riga ${i}`);
  await incolla(app, page, righe.join('\n'));
  expect(await blocchi(page, '#doc > blockquote')).toEqual(righe);
  expect(await ancoreNelFoglio(page)).toBe(0);

  await selezione(page, '<blockquote>citato</blockquote><p><br></p><ul><li>voce</li></ul>', 'r.setStart(d.children[1], 0);');
  const tante = Array.from({ length: 600 }, (_, i) => `Riga ${i}`);
  await incolla(app, page, tante.join('\n'));
  expect(await blocchi(page)).toEqual(tante);
  expect(await ancoreNelFoglio(page)).toBe(0);
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Control+C');
  const copiato = await app.evaluate(({ clipboard }) => clipboard.readText());
  expect(copiato).toContain('Riga 599');
  expect(copiato.includes(ANCORA)).toBe(false);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Control+Z');
  await expect.poll(() => blocchi(page)).toEqual(['']);
  expect(await ancoreNelFoglio(page)).toBe(0);
});

test('il cursore posato sul foglio fra due blocchi incolla nel blocco accanto, in fretta; in un foglio nuovo non resta una riga vuota', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await apriEditor(openTab);
  const righe = Array.from({ length: 1000 }, (_, i) => `R${i}`);
  await selezione(page, '<p>uno</p><ul><li>voce</li></ul><p>due</p>', 'r.setStart(d, 1);');
  let ms = await incolla(app, page, righe.join('\n'));
  expect(ms, `incolla dopo un paragrafo durato ${ms} ms`).toBeLessThan(2_000);
  expect(await blocchi(page)).toEqual(['unoR0', ...righe.slice(1), 'due']);
  expect(await blocchi(page, '#doc li')).toEqual(['voce']);

  await selezione(page, '<p>uno</p><ul><li>voce</li></ul><p>due</p>', 'r.setStart(d, 2);');
  ms = await incolla(app, page, righe.join('\n'));
  expect(ms, `incolla dopo un elenco durato ${ms} ms`).toBeLessThan(2_000);
  expect(await blocchi(page, '#doc li')).toEqual(['voceR0', ...righe.slice(1)]);
  expect(await blocchi(page)).toEqual(['uno', 'due']);

  // Un foglio nuovo tiene il cursore sul foglio, dopo il suo paragrafo vuoto.
  await selezione(page, '<p><br></p>', 'r.setStart(d, 1);');
  ms = await incolla(app, page, righe.join('\n'));
  expect(ms, `incolla nel foglio nuovo durato ${ms} ms`).toBeLessThan(2_000);
  expect(await blocchi(page)).toEqual(righe);
  expect(await ancoreNelFoglio(page)).toBe(0);
});

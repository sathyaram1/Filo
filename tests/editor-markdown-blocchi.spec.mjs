// Le scorciatoie Markdown di blocco dell'editor («# », «## », «### », «> », «- », «1. »): il blocco dove si scrive
// diventa titolo, citazione o elenco, e nessun altro blocco cambia né se ne aggiunge uno vuoto (#2279).

import { test, expect } from './fixtures/electron.mjs';

// Tag e testo di ogni blocco del foglio, senza la freccia dei titoli.
const blocchi = (page) => page.evaluate(() => [...document.getElementById('doc').children].map((el) => {
  const c = el.cloneNode(true);
  c.querySelectorAll('.ed-collapse-toggle').forEach((b) => b.remove());
  return `${el.tagName.toLowerCase()}:${c.textContent}`;
}));

async function apriFoglioNuovo(openTab) {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.locator('#doc').click();
  return page;
}

test('in un foglio nuovo «# » apre un titolo solo, senza un paragrafo vuoto sotto, e così resta dopo il salvataggio', async ({ openTab }) => {
  const page = await apriFoglioNuovo(openTab);
  await page.keyboard.type('# Titolo');
  expect(await blocchi(page)).toEqual(['h1:Titolo']);
  await page.keyboard.press('Enter');
  await page.keyboard.type('- voce');
  await page.keyboard.press('Enter');
  await page.keyboard.type('altra');
  expect(await blocchi(page)).toEqual(['h1:Titolo', 'ul:vocealtra']);
  expect(await page.locator('#doc li').allTextContents()).toEqual(['voce', 'altra']);
  await page.keyboard.press('Control+s');
  await expect(page.locator('.ed-save-state')).toHaveText('Salvato');
  await page.reload();
  await page.waitForSelector('#doc h1');
  expect(await blocchi(page)).toEqual(['h1:Titolo', 'ul:vocealtra']);
  expect(await page.locator('#doc li').allTextContents()).toEqual(['voce', 'altra']);
});

// Preme il tasto finché il foglio non è `atteso`, al più `volte` volte; torna il foglio visto per ultimo.
async function premiFinché(page, tasto, atteso, volte = 8) {
  let visti = await blocchi(page);
  for (let i = 0; i < volte && JSON.stringify(visti) !== JSON.stringify(atteso); i++) {
    await page.keyboard.press(tasto);
    visti = await blocchi(page);
  }
  return visti;
}

test('Annulla riporta «# » e «- » scritti com\'erano, e Ripeti rifà titolo ed elenco col loro testo', async ({ openTab }) => {
  const page = await apriFoglioNuovo(openTab);
  const errori = [];
  page.on('pageerror', (e) => errori.push(e.message));
  // Dopo un titolo Invio apre un <div>: anche lì l'elenco prende il posto della riga, non le sta dentro.
  for (const [html, seq, tag, riga] of [
    ['<p>sopra</p><p><br></p>', '# Tit', 'h1', 'p'],
    ['<p>sopra</p><p><br></p>', '- voce', 'ul', 'p'],
    ['<h1>sopra</h1><div><br></div>', '1. voce', 'ol', 'div'],
  ]) {
    await page.evaluate((html) => {
      const d = document.getElementById('doc');
      d.innerHTML = html;
      d.focus();
      const r = document.createRange();
      r.setStart(d.children[1], 0);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
    }, html);
    await page.keyboard.type(seq);
    const primo = (await blocchi(page))[0];
    const scritto = seq.slice(0, seq.indexOf(' '));
    const fatto = [primo, `${tag}:${seq.slice(scritto.length + 1)}`];
    expect(await blocchi(page), seq).toEqual(fatto);
    expect(await premiFinché(page, 'Control+Z', [primo, `${riga}:${scritto} `]), seq).toEqual([primo, `${riga}:${scritto} `]);
    expect(await premiFinché(page, 'Control+Shift+Z', fatto), seq).toEqual(fatto);
  }
  expect(errori).toEqual([]);
});

const CASI = [
  ['# ', 'h1'],
  ['## ', 'h2'],
  ['### ', 'h3'],
  ['> ', 'blockquote'],
  ['- ', 'ul'],
  ['1. ', 'ol'],
];

test('ogni scorciatoia in un foglio nuovo cambia solo il suo blocco, e il cursore resta lì dentro', async ({ openTab }) => {
  const page = await apriFoglioNuovo(openTab);
  for (const [seq, tag] of CASI) {
    await page.evaluate(() => {
      const d = document.getElementById('doc');
      d.innerHTML = '<p><br></p>';
      d.focus();
      const r = document.createRange();
      r.setStart(d.firstChild, 0);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
    });
    await page.keyboard.type(`${seq}scritto`);
    expect(await blocchi(page), seq).toEqual([`${tag}:scritto`]);
  }
});

// Il foglio con dentro `html` e il cursore all'inizio del blocco `dove`.
const mettiFoglio = (page, html, dove) => page.evaluate(([html, dove]) => {
  const d = document.getElementById('doc');
  d.innerHTML = html;
  d.focus();
  const r = document.createRange();
  r.setStart(d.querySelector(dove), 0);
  getSelection().removeAllRanges();
  getSelection().addRange(r);
}, [html, dove]);

// Il foglio come HTML, senza la freccia dei titoli: dice anche se un blocco sta dentro un altro.
const html = (page) => page.evaluate(() => {
  const c = document.getElementById('doc').cloneNode(true);
  c.querySelectorAll('.ed-collapse-toggle').forEach((b) => b.remove());
  return c.innerHTML;
});

const fatto = (tag, testo) => (/^[uo]l$/.test(tag) ? `<${tag}><li>${testo}</li></${tag}>` : `<${tag}>${testo}</${tag}>`);

test('in un titolo o in una citazione vuoti la scorciatoia cambia il blocco, e niente gli finisce dentro o sotto', async ({ openTab }) => {
  const page = await apriFoglioNuovo(openTab);
  for (const da of ['h1', 'h2', 'h3', 'blockquote']) {
    for (const [sopra, sotto] of [['<p>sopra</p>', '<p>sotto</p>'], ['', '']]) {
      for (const [seq, tag] of CASI) {
        await mettiFoglio(page, `${sopra}<${da}><br></${da}>${sotto}`, da);
        await page.keyboard.type(`${seq}mezzo`);
        expect(await html(page), `${da} ${seq}`).toBe(`${sopra}${fatto(tag, 'mezzo')}${sotto}`);
      }
    }
  }
});

test('in una voce di elenco vuota titolo e citazione escono dall\'elenco, e le altre voci restano dov\'erano', async ({ openTab }) => {
  const page = await apriFoglioNuovo(openTab);
  for (const el of ['ul', 'ol']) {
    const voci = (...t) => (t.length ? `<${el}>${t.map((x) => `<li>${x}</li>`).join('')}</${el}>` : '');
    for (const [seq, tag] of CASI) {
      for (const [prima, dopo] of [[['a'], ['c']], [[], ['c']], [['a'], []], [[], []]]) {
        await mettiFoglio(page, `<p>sopra</p>${voci(...prima, '<br>', ...dopo)}<p>sotto</p>`, `li:nth-child(${prima.length + 1})`);
        await page.keyboard.type(`${seq}mezzo`);
        // Il segno dello stesso elenco lascia la voce dov'è.
        const mezzo = tag === el ? voci(...prima, 'mezzo', ...dopo) : `${voci(...prima)}${fatto(tag, 'mezzo')}${voci(...dopo)}`;
        expect(await html(page), `${el} ${seq} ${prima}|${dopo}`).toBe(`<p>sopra</p>${mezzo}<p>sotto</p>`);
      }
    }
  }
});

test('elenco da un titolo e da una citazione, titolo da una voce: scritti da tastiera, restano dopo il salvataggio', async ({ openTab }) => {
  const page = await apriFoglioNuovo(openTab);
  for (const riga of ['## - uno', '1. due', '# tre']) {
    await page.keyboard.type(riga);
    await page.keyboard.press('Enter');
  }
  await page.keyboard.type('> 1. quattro');
  const atteso = '<ul><li>uno</li></ul><ol><li>due</li></ol><h1>tre</h1><ol><li>quattro</li></ol>';
  expect(await html(page)).toBe(atteso);
  await page.keyboard.press('Control+s');
  await expect(page.locator('.ed-save-state')).toHaveText('Salvato');
  await page.reload();
  await page.waitForSelector('#doc h1');
  expect(await html(page)).toBe(atteso);
});

test('Annulla e Ripeti anche da un titolo, da una citazione e da una voce di elenco', async ({ openTab }) => {
  const page = await apriFoglioNuovo(openTab);
  for (const [vuoto, dove, seq, dopo] of [
    ['<h2><br></h2>', 'h2', '- ', '<ul><li>X</li></ul>'],
    ['<h2><br></h2>', 'h2', '# ', '<h1>X</h1>'],
    ['<blockquote><br></blockquote>', 'blockquote', '1. ', '<ol><li>X</li></ol>'],
    ['<ul><li>a</li><li><br></li><li>c</li></ul>', 'li:nth-child(2)', '# ', '<ul><li>a</li></ul><h1>X</h1><ul><li>c</li></ul>'],
  ]) {
    await mettiFoglio(page, `<p>sopra</p>${vuoto}<p>sotto</p>`, dove);
    await page.keyboard.type(`${seq}X`);
    const finale = `<p>sopra</p>${dopo}<p>sotto</p>`;
    expect(await html(page), seq).toBe(finale);
    const scritto = `<p>sopra</p>${vuoto.replace('<br>', seq)}<p>sotto</p>`;
    const premi = async (tasto, atteso) => {
      for (let i = 0; i < 10 && (await html(page)).replaceAll('&nbsp;', ' ') !== atteso; i++) await page.keyboard.press(tasto);
      return (await html(page)).replaceAll('&nbsp;', ' ');
    };
    expect(await premi('Control+Z', scritto), `annulla ${dove} ${seq}`).toBe(scritto);
    expect(await premi('Control+Shift+Z', finale), `ripeti ${dove} ${seq}`).toBe(finale);
  }
});

test('in una riga vuota fra due paragrafi la scorciatoia cambia quella riga, non il paragrafo dopo', async ({ openTab }) => {
  const page = await apriFoglioNuovo(openTab);
  for (const [seq, tag] of CASI) {
    await page.evaluate(() => {
      const d = document.getElementById('doc');
      d.innerHTML = '<p>sopra</p><p><br></p><p>sotto</p>';
      d.focus();
      const r = document.createRange();
      r.setStart(d.children[1], 0);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
    });
    await page.keyboard.type(`${seq}mezzo`);
    expect(await blocchi(page), seq).toEqual(['p:sopra', `${tag}:mezzo`, 'p:sotto']);
  }
});

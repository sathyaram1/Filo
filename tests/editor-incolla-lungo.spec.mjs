// L'incolla lungo dell'Editor (dalle 50 righe) lascia il foglio come lo lascia quello corto: stile, righe vuote, codice
// (#1697.4, #1697.5). Le altre strade e i loro tempi stanno in editor.spec.mjs.

import { test, expect } from './fixtures/electron.mjs';

const ANCORA = String.fromCharCode(0x200b);
const righe = (n) => Array.from({ length: n }, (_, i) => `R${i}`);

async function apri(openTab) {
  test.setTimeout(90_000);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  return page;
}
// `imposta` riceve il foglio `d`, il range `r` e `t(sel)`, il primo testo dentro `sel`.
const prepara = (page, html, imposta) => page.evaluate(({ html, imposta }) => {
  const d = document.getElementById('doc');
  d.innerHTML = html;
  d.focus();
  const r = document.createRange();
  const t = (sel) => document.createTreeWalker(d.querySelector(sel), NodeFilter.SHOW_TEXT).nextNode();
  new Function('d', 'r', 't', imposta)(d, r, t);
  getSelection().removeAllRanges();
  getSelection().addRange(r);
}, { html, imposta });
async function incolla(app, page, testo, formattato = '') {
  await app.evaluate(({ clipboard, ClipboardItem }, [t, h]) => (h ? clipboard.write([new ClipboardItem({
    'text/plain': new Blob([t], { type: 'text/plain' }), 'text/html': new Blob([h], { type: 'text/html' }),
  })]) : clipboard.writeText(t)), [testo, formattato]);
  const t0 = Date.now();
  await page.keyboard.press('Control+V');
  await page.evaluate(() => new Promise((r) => setTimeout(r, 0)));
  return Date.now() - t0;
}
// Ogni blocco come `tag:testo`, senza il tasto che chiude le sezioni.
const foglio = (page) => page.evaluate(() => {
  const c = document.getElementById('doc').cloneNode(true);
  c.querySelectorAll('.ed-collapse-toggle').forEach((b) => b.remove());
  return [...c.querySelectorAll('p, div, h1, h2, h3, li, blockquote, pre')].map((b) => `${b.tagName.toLowerCase()}:${b.textContent}`);
});
const html = (page) => page.evaluate(() => {
  const c = document.getElementById('doc').cloneNode(true);
  c.querySelectorAll('.ed-collapse-toggle').forEach((b) => b.remove());
  return c.innerHTML;
});

test('incolla lungo in un titolo o in una citazione con del testo: la riga che si unisce ha lo stile del blocco, in fondo, a metà e all\'inizio', async ({ app, openTab }) => {
  const page = await apri(openTab);
  for (const tag of ['h2', 'blockquote']) {
    const resto = tag === 'h2' ? 'p' : tag;
    const tutte = righe(60);
    for (const [off, attese] of [
      [9, [`${tag}:Testo unoR0`, ...tutte.slice(1).map((x) => `${resto}:${x}`)]],
      [5, [`${tag}:TestoR0`, ...tutte.slice(1, -1).map((x) => `${resto}:${x}`), `${resto}:R59 uno`]],
      [0, [`${tag}:R0`, ...tutte.slice(1, -1).map((x) => `${resto}:${x}`), `${tag}:R59Testo uno`]],
    ]) {
      await prepara(page, `<${tag}>Testo uno</${tag}><p>sotto</p>`, `r.setStart(t('${tag}'), ${off});`);
      const prima = await html(page);
      await incolla(app, page, tutte.join('\n'));
      expect(await foglio(page)).toEqual([...attese, 'p:sotto']);
      const riga = off === 0 ? 'R59' : 'R0';
      const stili = await page.evaluate(({ tag, riga }) => {
        const vista = (el) => { const c = getComputedStyle(el); return `${c.fontSize} ${c.color}`; };
        const b = [...document.querySelectorAll(`#doc ${tag}`)].find((x) => x.textContent.includes(riga));
        const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
        let n = w.nextNode();
        while (n && !n.data.includes(riga)) n = w.nextNode();
        return { blocco: vista(b), riga: vista(n.parentElement), fissi: document.querySelectorAll('#doc [style*="color"], #doc [style*="font-size"]').length };
      }, { tag, riga });
      expect(stili.riga, `da ${off}`).toBe(stili.blocco);
      expect(stili.fissi).toBe(0);
      await page.keyboard.press('Control+Z');
      await expect.poll(() => html(page)).toBe(prima);
    }
  }
});

test('annullato un incolla lungo, la lettera dopo entra dove stava il cursore e non cancella niente; rifatto, prima del resto', async ({ app, openTab }) => {
  const page = await apri(openTab);
  const mezzo = (tag) => righe(60).slice(1, -1).map((x) => `${tag}:${x}`);
  const tabella = '<table><tbody><tr><td>uno due tre</td><td>accanto</td></tr></tbody></table><p>sotto</p>';
  for (const [sel, foglioHtml, resto] of [
    ['p', '<p>uno due tre</p><p>sotto</p>', 'p'],
    ['h1', '<h1>uno due tre</h1><p>sotto</p>', 'p'],
    ['li', '<ul><li>uno due tre</li><li>altra</li></ul>', 'li'],
    ['td', tabella, 'p'],
  ]) {
    await prepara(page, foglioHtml, `d.dispatchEvent(new Event('input', { bubbles: true })); r.setStart(t('${sel}'), 8);`);
    const prima = await page.locator('#doc').innerText();
    await incolla(app, page, righe(60).join('\n'));
    await page.keyboard.press('Control+Z');
    await page.keyboard.type('X');
    expect(await page.locator('#doc').innerText(), sel).toBe(prima.replace('tre', 'Xtre'));
    await page.keyboard.press('Control+Z');

    await incolla(app, page, righe(60).join('\n'));
    await page.keyboard.press('Control+Z');
    await page.keyboard.press('Control+Shift+Z');
    await page.keyboard.type('X');
    const blocchi = await foglio(page);
    expect(blocchi.slice(-61).filter((b) => /R\d/.test(b)), `${sel}, rifatto`).toEqual([...(sel === 'td' ? [] : [`${sel}:uno due R0`]), ...mezzo(resto), `${resto}:R59Xtre`]);
    if (sel === 'td') expect(await page.locator('#doc td').last().innerText(), 'la cella accanto resta sua').toBe('accanto');
  }
  // Una parola scelta torna scelta lei sola: scrivendo si cambia quella.
  await prepara(page, '<p>uno due tre</p>', 'r.setStart(t("p"), 4); r.setEnd(t("p"), 7);');
  await incolla(app, page, righe(60).join('\n'));
  await page.keyboard.press('Control+Z');
  await page.keyboard.type('X');
  expect(await foglio(page)).toEqual(['p:uno X tre']);
});

test('sulla seconda riga di una citazione, di un titolo o di una cella le righe di un incolla lungo restano una per una, anche riaprendo', async ({ app, openTab }) => {
  const page = await apri(openTab);
  const righeViste = async () => (await page.locator('#doc').innerText()).split('\n').map((x) => x.trim()).filter(Boolean);
  for (const [segno, seconda] of [['> ', 'due'], ['# ', 'due'], ['> ', ''], ['# ', '']]) {
    await prepara(page, '<p><br></p>', 'r.setStart(d.firstChild, 0);');
    await page.keyboard.type(`${segno}uno`);
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type(seconda);
    if (seconda) await page.keyboard.press('Home');
    await incolla(app, page, righe(60).join('\n'));
    const attese = ['uno', ...righe(59), `R59${seconda}`];
    const caso = `«${segno}», seconda riga ${seconda || 'vuota'}`;
    expect(await righeViste(), caso).toEqual(attese);
    await expect.poll(() => page.evaluate((s) => (localStorage.getItem('filo.editor.collection') || '').includes(`"R59${s}"`), seconda), { timeout: 15_000 }).toBe(true);
    await page.reload();
    await expect.poll(righeViste, { timeout: 15_000, message: `${caso}, riaperto` }).toEqual(attese);
  }
  // In testa a una cella piena l'ultima riga si unisce al testo, e il salvataggio la tiene divisa da quella sopra.
  await prepara(page, '<table><tbody><tr><td>uno</td><td>accanto</td></tr></tbody></table>', 'r.setStart(t("td"), 0);');
  await incolla(app, page, righe(60).join('\n'));
  await expect.poll(() => page.evaluate(() => /"R59uno"/.test(localStorage.getItem('filo.editor.collection') || '')), { timeout: 15_000 }).toBe(true);
  await page.reload();
  await expect.poll(() => page.locator('#doc td').allInnerTexts(), { timeout: 15_000 }).toEqual([[...righe(59), 'R59uno'].join('\n'), 'accanto']);
});

test('un incolla lungo che comincia o finisce con un a capo lascia le stesse righe vuote di uno corto', async ({ app, openTab }) => {
  const page = await apri(openTab);
  // Tolte le righe incollate di mezzo, corto e lungo devono coincidere: il corto apre dei <div> dove il lungo apre dei <p>.
  const forma = async (n) => (await foglio(page)).map((b) => b.replace(/^div:/, 'p:')
    .replace(new RegExp(`R${n - 1}(?!\\d)`), 'Rf')).filter((b) => !/^\w+:R[1-9]\d*$/.test(b));
  for (const [dove, foglioHtml, imposta] of [
    ['riga vuota fra due paragrafi', '<p>sopra</p><p><br></p><p>sotto</p>', 'r.setStart(d.children[1], 0);'],
    ['riga vuota in fondo', '<p>sopra</p><p><br></p>', 'r.setStart(d.children[1], 0);'],
    ['voce vuota', '<ul><li>uno</li><li><br></li></ul>', 'r.setStart(d.querySelectorAll("li")[1], 0);'],
    ['inizio di un paragrafo', '<p>testo</p><p>sotto</p>', 'r.setStart(t("p"), 0);'],
    ['fine di un paragrafo', '<p>testo</p><p>sotto</p>', 'r.setStart(t("p"), 5);'],
    ['un paragrafo intero selezionato', '<p>testo</p><p>sotto</p>', 'r.setStart(t("p"), 0); r.setEnd(t("p"), 5);'],
    ['da un paragrafo a quello dopo', '<p>testo</p><p>sotto</p>', 'r.setStart(t("p"), 2); r.setEnd(d.lastChild.firstChild, 3);'],
  ]) {
    for (const [davanti, dietro] of [['', '\n'], ['\n', '']]) {
      // Una voce vuota con la prima riga vuota: il corto esce dall'elenco, il lungo ci resta.
      if (dove === 'voce vuota' && davanti) continue;
      await prepara(page, foglioHtml, imposta);
      await incolla(app, page, davanti + righe(10).join('\n') + dietro);
      const corto = await forma(10);
      await prepara(page, foglioHtml, imposta);
      const prima = await html(page);
      await incolla(app, page, davanti + righe(100).join('\n') + dietro);
      const caso = `${dove}, a capo ${davanti ? 'davanti' : 'in fondo'}`;
      expect(await forma(100), caso).toEqual(corto);
      const alti = await page.evaluate(() => [...document.querySelectorAll('#doc p, #doc li')].filter((b) => !b.getBoundingClientRect().height).length);
      expect(alti, `${caso}: righe alte zero`).toBe(0);
      expect((await html(page)).includes(ANCORA), caso).toBe(false);
      await page.keyboard.press('Control+Z');
      await expect.poll(() => html(page), { message: `${caso}, annullato` }).toBe(prima);
    }
  }
});

test('una selezione da un paragrafo a una voce di elenco o al paragrafo dopo, e il cursore all\'inizio di un paragrafo: 4000 righe entrano in fretta e si salvano', async ({ app, openTab }) => {
  const page = await apri(openTab);
  const tante = righe(4000);
  const mezzo = tante.slice(1, -1).map((x) => `p:${x}`);
  const conElenco = '<p>paragrafo</p><ul><li>voce uno</li><li>voce due</li></ul>';
  for (const [dove, foglioHtml, imposta, attese] of [
    ['da metà paragrafo a metà voce', conElenco, 'r.setStart(t("p"), 4); r.setEnd(t("li"), 4);', ['p:paraR0', ...mezzo, 'p:R3999 uno', 'li:voce due']],
    ['dall\'inizio di un paragrafo a metà voce', conElenco, 'r.setStart(t("p"), 0); r.setEnd(t("li"), 4);', ['p:R0', ...mezzo, 'p:R3999 uno', 'li:voce due']],
    ['dall\'inizio di un paragrafo a metà di quello dopo', '<p>primo</p><p>secondo</p><p>terzo</p>', 'r.setStart(t("p"), 0); r.setEnd(d.children[1].firstChild, 3);', ['p:R0', ...mezzo, 'p:R3999ondo', 'p:terzo']],
    ['dall\'inizio di un paragrafo a metà di un titolo', '<p>primo</p><h2>secondo</h2><p>terzo</p>', 'r.setStart(t("p"), 0); r.setEnd(t("h2"), 3);', ['p:R0', ...mezzo, 'p:R3999ondo', 'p:terzo']],
    ['all\'inizio di un paragrafo', '<p>primo</p><p>secondo</p>', 'r.setStart(d.children[1].firstChild, 0);', ['p:primo', 'p:R0', ...mezzo, 'p:R3999secondo']],
  ]) {
    await prepara(page, foglioHtml, imposta);
    const prima = await html(page);
    const ms = await incolla(app, page, tante.join('\n'));
    expect(ms, `${dove}: ${ms} ms`).toBeLessThan(2_000);
    expect(await foglio(page), dove).toEqual(attese);
    // Il cursore sta fra quello che è entrato e quello che c'era.
    await page.keyboard.type('!');
    expect((await foglio(page)).some((b) => b.startsWith('p:R3999!')), dove).toBe(true);
    await expect.poll(() => page.evaluate(() => /R2000"/.test(localStorage.getItem('filo.editor.collection') || '')), { timeout: 15_000, message: `${dove}: salvato` }).toBe(true);
    await page.keyboard.press('Control+Z');
    await page.keyboard.press('Control+Z');
    await expect.poll(() => html(page), { message: `${dove}: annullato` }).toBe(prima);
  }
});

test('più righe coi loro collegamenti a metà di un paragrafo, di una voce, di una citazione o di un titolo: i collegamenti restano e il testo attorno pure', async ({ app, openTab }) => {
  const page = await apri(openTab);
  const copia = '<p>Uno <a href="https://a.test/1?x=1&amp;y=2">primo</a></p><p>Due</p><p><a href="https://b.test/">terzo</a> fine</p>';
  for (const [dove, foglioHtml, sel, attese] of [
    ['paragrafo', '<p>Testo mio</p><p>sotto</p>', 'p', ['p:TestoUno primo', 'p:Due', 'p:terzo fine mio', 'p:sotto']],
    ['elenco', '<ul><li>Testo mio</li><li>altra</li></ul>', 'li', ['li:TestoUno primo', 'li:Due', 'li:terzo fine mio', 'li:altra']],
    ['citazione', '<blockquote>Testo mio</blockquote><p>sotto</p>', 'blockquote', ['blockquote:TestoUno primo', 'blockquote:Due', 'blockquote:terzo fine mio', 'p:sotto']],
    ['titolo', '<h2>Testo mio</h2><p>sotto</p>', 'h2', ['h2:TestoUno primo', 'p:Due', 'p:terzo fine mio', 'p:sotto']],
  ]) {
    await prepara(page, foglioHtml, `r.setStart(t('${sel}'), 5);`);
    const prima = await html(page);
    await incolla(app, page, 'Uno primo\nDue\nterzo fine', copia);
    expect(await foglio(page), dove).toEqual(attese);
    expect(await page.evaluate(() => [...document.querySelectorAll('#doc a')].map((a) => [a.textContent, a.getAttribute('href')])), dove)
      .toEqual([['primo', 'https://a.test/1?x=1&y=2'], ['terzo', 'https://b.test/']]);
    // Si continua a scrivere fra quello che è entrato e quello che c'era, fuori dal collegamento.
    await page.keyboard.type('!');
    expect((await foglio(page)).some((b) => b.endsWith(':terzo fine! mio')), dove).toBe(true);
    await page.keyboard.press('Control+Z');
    await page.keyboard.press('Control+Z');
    await expect.poll(() => html(page), { message: `${dove}: annullato` }).toBe(prima);
  }
});

test('in un blocco di codice 4000 righe restano nel codice, a metà, in fondo e con una selezione che ne esce', async ({ app, openTab }) => {
  const page = await apri(openTab);
  const codice = '<pre>codice uno\ncodice due</pre><p>sotto</p>';
  const tante = ['', '  if (a < b && "<b>") {', '\tx();', ...righe(4000)].join('\n');
  for (const [dove, imposta, attese] of [
    ['a metà', 'r.setStart(t("pre"), 6);', [`pre:codice${tante} uno\ncodice due`, 'p:sotto']],
    ['in fondo', 'r.setStart(t("pre"), 21);', [`pre:codice uno\ncodice due${tante}`, 'p:sotto']],
    ['all\'inizio', 'r.setStart(t("pre"), 0);', [`pre:${tante}codice uno\ncodice due`, 'p:sotto']],
    ['tutto il codice', 'r.selectNodeContents(d.firstChild);', [`pre:${tante}`, 'p:sotto']],
    ['fino al paragrafo sotto', 'r.setStart(t("pre"), 6); r.setEnd(t("p"), 2);', [`pre:codice${tante}tto`]],
  ]) {
    await prepara(page, codice, imposta);
    const prima = await html(page);
    const ms = await incolla(app, page, tante);
    expect(ms, `${dove}: ${ms} ms`).toBeLessThan(2_000);
    expect(await foglio(page), dove).toEqual(attese);
    await page.keyboard.press('Control+Z');
    await expect.poll(() => html(page), { message: `${dove}: annullato` }).toBe(prima);
  }

  // Finito con un a capo, si continua a scrivere sulla riga nuova.
  await prepara(page, codice, 'r.setStart(t("pre"), 21);');
  await incolla(app, page, `${righe(60).join('\n')}\n`);
  await page.keyboard.type('poi');
  expect((await page.evaluate(() => document.querySelector('#doc pre').innerText)).trimEnd().split('\n').slice(-2)).toEqual(['R59', 'poi']);

  // Le righe rimaste nel codice si ritrovano riaprendo il documento, coi loro a capo.
  await prepara(page, codice, 'r.setStart(t("pre"), 0);');
  await incolla(app, page, tante);
  await expect.poll(() => page.evaluate(() => /R3999codice uno/.test(localStorage.getItem('filo.editor.collection') || '')), { timeout: 15_000 }).toBe(true);
  await page.reload();
  await expect.poll(() => foglio(page), { timeout: 15_000 }).toEqual([`pre:${tante}codice uno\ncodice due`, 'p:sotto']);

  // Il resto del codice che finisce in un paragrafo resta su righe sue.
  await prepara(page, '<p>testo</p><pre>uno\n  due</pre>', 'r.setStart(t("p"), 2); r.setEnd(t("pre"), 1);');
  await incolla(app, page, righe(60).join('\n'));
  expect((await page.evaluate(() => document.querySelector('#doc').lastElementChild.innerText)).replace(/\u00a0/g, ' ')).toBe('R59no\n  due');
});

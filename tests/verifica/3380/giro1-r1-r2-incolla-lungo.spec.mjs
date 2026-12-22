// L'incolla lungo deve lasciare quello che lascia l'incolla corto: la riga vuota davanti dopo un Maiusc+Invio (r1), il
// resto di un blocco di codice quando la selezione ci finisce dentro (r2).
import { test, expect } from '../../fixtures/electron.mjs';

const righe = (n) => Array.from({ length: n }, (_, i) => `R${i}`);

async function apri(openTab) {
  test.setTimeout(60_000);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  return page;
}
async function incolla(app, page, testo) {
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), testo);
  await page.keyboard.press('Control+V');
  await page.evaluate(() => new Promise((r) => setTimeout(r, 0)));
}
const foglioVuoto = (page) => page.evaluate(() => {
  const d = document.getElementById('doc');
  d.innerHTML = '<p><br></p>';
  d.focus();
  getSelection().collapse(d.firstChild, 0);
});

test('r1 dopo un Maiusc+Invio, un incolla lungo che comincia con un a capo lascia la riga vuota come uno corto', async ({ app, openTab }) => {
  const page = await apri(openTab);
  // Quanto la prima riga incollata sta sotto «uno».
  const distanza = () => page.evaluate(() => {
    const alto = (re) => {
      const w = document.createTreeWalker(document.getElementById('doc'), NodeFilter.SHOW_TEXT);
      for (let t = w.nextNode(); t; t = w.nextNode()) if (re.test(t.data)) {
        const r = document.createRange(); r.selectNodeContents(t); return r.getBoundingClientRect().top;
      }
      return NaN;
    };
    return Math.round(alto(/^R0$/) - alto(/^uno$/));
  });
  for (const tasti of [['uno', 'Shift+Enter'], ['uno', 'Shift+Enter', 'due', 'Home']]) {
    const misura = async (n) => {
      await foglioVuoto(page);
      for (const t of tasti) await (/^(Shift\+Enter|Home)$/.test(t) ? page.keyboard.press(t) : page.keyboard.type(t));
      await incolla(app, page, `\n${righe(n).join('\n')}`);
      return distanza();
    };
    const corto = await misura(10);
    // Mezza riga: il margine fra due paragrafi (11px) può esserci o no, una riga vuota (28px) no.
    expect(corto - (await misura(60)), tasti.join(' ')).toBeLessThan(16);
    const zeri = await page.evaluate(() => [...document.querySelectorAll('#doc p')].filter((b) => !b.getBoundingClientRect().height).length);
    expect(zeri, 'paragrafi alti zero').toBe(0);
  }
});

test('r2 una selezione dall\'inizio di un paragrafo a dentro un blocco di codice lascia nel codice le righe che restano', async ({ app, openTab }) => {
  const page = await apri(openTab);
  const codice = async (n) => {
    await page.evaluate(() => {
      const d = document.getElementById('doc');
      d.innerHTML = '<p>testo</p><pre>uno\n  due\n  tre</pre>';
      d.focus();
      const r = document.createRange();
      r.setStart(d.firstChild.firstChild, 0);
      r.setEnd(d.lastChild.firstChild, 1);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
    });
    await incolla(app, page, righe(n).join('\n'));
    return page.evaluate(() => [...document.querySelectorAll('#doc pre')].map((p) => p.innerText));
  };
  const corto = await codice(10);
  expect(corto).toEqual(['  due\n  tre']);
  expect(await codice(60)).toEqual(corto);
});

import { test } from '../../fixtures/electron.mjs';
import { readFileSync, writeFileSync } from 'node:fs';

const LATO = readFileSync('src/pages/editor/editor.js', 'utf8').includes('function unita(') ? 'ramo' : 'main';
const OUT = `${process.env.ESPLORA_OUT}.${LATO}.json`;
const righe = (n) => Array.from({ length: n }, (_, i) => `R${i}`);

const prepara = (page, html, imposta) => page.evaluate(({ html, imposta }) => {
  const d = document.getElementById('doc');
  d.innerHTML = html;
  d.focus();
  const r = document.createRange();
  const t = (sel, k = 0) => document.createTreeWalker(d.querySelectorAll(sel)[k], NodeFilter.SHOW_TEXT).nextNode();
  new Function('d', 'r', 't', imposta)(d, r, t);
  getSelection().removeAllRanges();
  getSelection().addRange(r);
}, { html, imposta });
async function incolla(app, page, testo) {
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), testo);
  const t0 = Date.now();
  await page.keyboard.press('Control+V');
  await page.evaluate(() => new Promise((r) => setTimeout(r, 0)));
  return Date.now() - t0;
}
const html = (page) => page.evaluate(() => {
  const c = document.getElementById('doc').cloneNode(true);
  c.querySelectorAll('.ed-collapse-toggle').forEach((b) => b.remove());
  return c.innerHTML;
});
// Stile di prima e ultima riga incollata.
const stili = (page, n) => page.evaluate((n) => {
  const cerca = (re) => {
    const w = document.createTreeWalker(document.getElementById('doc'), NodeFilter.SHOW_TEXT);
    for (let x = w.nextNode(); x; x = w.nextNode()) if (re.test(x.data)) {
      const c = getComputedStyle(x.parentElement); return `${c.fontSize} ${c.color} ${c.fontWeight} ${c.fontFamily.slice(0, 12)} ${c.backgroundColor}`;
    }
    return 'manca';
  };
  return [cerca(/R0(?!\d)/), cerca(/R2(?!\d)/), cerca(new RegExp(`R${n - 1}(?!\\d)`))];
}, n);

const B = 'r.setStart';
const CASI = [
  ['h2 fine', '<h2>Testo uno</h2><p>sotto</p>', `${B}(t("h2"),9)`],
  ['h1 meta', '<h1>Testo uno</h1><p>sotto</p>', `${B}(t("h1"),5)`],
  ['h3 inizio', '<h3>Testo uno</h3><p>sotto</p>', `${B}(t("h3"),0)`],
  ['h2 vuoto', '<h2><br></h2><p>sotto</p>', `${B}(d.firstChild,0)`],
  ['h2 parola selezionata', '<h2>Testo uno due</h2><p>sotto</p>', `${B}(t("h2"),6);r.setEnd(t("h2"),9)`],
  ['h2 tutto selezionato', '<h2>Testo uno</h2><p>sotto</p>', `${B}(t("h2"),0);r.setEnd(t("h2"),9)`],
  ['h2 con grassetto fine', '<h2>Testo <strong>uno</strong></h2><p>sotto</p>', `${B}(t("h2 strong"),3)`],
  ['h2 centrato fine', '<h2 style="text-align:center">Testo uno</h2><p>sotto</p>', `${B}(t("h2"),9)`],
  ['h2 -> p', '<h2>Testo uno</h2><p>sotto</p>', `${B}(t("h2"),5);r.setEnd(t("p"),2)`],
  ['p -> h2', '<p>sopra</p><h2>Testo uno</h2><p>sotto</p>', `${B}(t("p"),2);r.setEnd(t("h2"),5)`],
  ['quote fine', '<blockquote>Testo uno</blockquote><p>sotto</p>', `${B}(t("blockquote"),9)`],
  ['quote meta', '<blockquote>Testo uno</blockquote><p>sotto</p>', `${B}(t("blockquote"),5)`],
  ['quote inizio', '<blockquote>Testo uno</blockquote><p>sotto</p>', `${B}(t("blockquote"),0)`],
  ['quote vuota', '<blockquote><br></blockquote><p>sotto</p>', `${B}(d.firstChild,0)`],
  ['quote tutta', '<blockquote>Testo uno</blockquote><p>sotto</p>', `${B}(t("blockquote"),0);r.setEnd(t("blockquote"),9)`],
  ['quote parola', '<blockquote>Testo uno due</blockquote><p>sotto</p>', `${B}(t("blockquote"),6);r.setEnd(t("blockquote"),9)`],
  ['quote grassetto', '<blockquote>Testo <strong>uno</strong> due</blockquote><p>sotto</p>', `${B}(t("strong"),2)`],
  ['quote -> p', '<blockquote>Testo uno</blockquote><p>sotto</p>', `${B}(t("blockquote"),5);r.setEnd(t("p"),2)`],
  ['p -> quote', '<p>sopra</p><blockquote>Testo uno</blockquote>', `${B}(t("p"),2);r.setEnd(t("blockquote"),5)`],
  ['quote a due righe br', '<blockquote>uno<br>due</blockquote><p>sotto</p>', `${B}(t("blockquote"),3)`],
  ['quote con p dentro', '<blockquote><p>uno</p><p>due</p></blockquote><p>sotto</p>', `${B}(t("blockquote p"),3)`],
  ['quote con p dentro 2', '<blockquote><p>uno</p><p>due</p></blockquote><p>sotto</p>', `${B}(t("blockquote p",1),2)`],
  ['quote con immagine in fondo', '<blockquote>uno<img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="></blockquote><p>sotto</p>', `${B}(d.firstChild,2)`],
  ['h2 solo immagine, dopo', '<h2><img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="></h2><p>sotto</p>', `${B}(d.firstChild,1)`],
  ['p fine', '<p>Testo uno</p><p>sotto</p>', `${B}(t("p"),9)`],
  ['p meta', '<p>Testo uno</p><p>sotto</p>', `${B}(t("p"),5)`],
  ['p inizio', '<p>Testo uno</p><p>sotto</p>', `${B}(t("p"),0)`],
  ['p grassetto fine', '<p>Testo <strong>uno</strong></p><p>sotto</p>', `${B}(t("strong"),3)`],
  ['p dimensione', '<p><span style="font-size:24px">Testo uno</span></p><p>sotto</p>', `${B}(t("p span"),5)`],
  ['p evidenziato', '<p><span style="background-color:rgb(255, 255, 0)">Testo uno</span></p><p>sotto</p>', `${B}(t("p span"),5)`],
  ['p con br', '<p>uno<br>due</p><p>sotto</p>', `${B}(d.firstChild.lastChild,0)`],
  ['riga vuota mezzo', '<p>sopra</p><p><br></p><p>sotto</p>', `${B}(d.children[1],0)`],
  ['riga vuota fondo', '<p>sopra</p><p><br></p>', `${B}(d.children[1],0)`],
  ['foglio vuoto', '<p><br></p>', `${B}(d.firstChild,0)`],
  ['tutto', '<h2>tit</h2><p>sopra</p><p>sotto</p>', 'r.selectNodeContents(d)'],
  ['pre meta', '<pre>codice uno\ncodice due</pre><p>sotto</p>', `${B}(t("pre"),6)`],
  ['pre fine', '<pre>codice uno\ncodice due</pre><p>sotto</p>', `${B}(t("pre"),21)`],
  ['pre fine con a capo finale', '<pre>codice uno\ncodice due\n</pre><p>sotto</p>', `${B}(t("pre"),21)`],
  ['pre ultimo del foglio', '<pre>codice uno</pre>', `${B}(t("pre"),10)`],
  ['pre inizio', '<pre>codice uno\ncodice due</pre><p>sotto</p>', `${B}(t("pre"),0)`],
  ['pre vuoto', '<pre><br></pre><p>sotto</p>', `${B}(d.firstChild,0)`],
  ['pre tutto', '<pre>codice uno\ncodice due</pre><p>sotto</p>', `${B}(t("pre"),0);r.setEnd(t("pre"),21)`],
  ['pre parola', '<pre>codice uno\ncodice due</pre><p>sotto</p>', `${B}(t("pre"),7);r.setEnd(t("pre"),10)`],
  ['pre con br', '<pre>codice uno<br>codice due</pre><p>sotto</p>', `${B}(t("pre"),6)`],
  ['pre con grassetto', '<pre>codice <strong>uno</strong>\ncodice due</pre><p>sotto</p>', `${B}(t("strong"),1)`],
  ['pre -> p', '<pre>codice uno\ncodice due</pre><p>sotto</p>', `${B}(t("pre"),6);r.setEnd(t("p"),2)`],
  ['pre -> fine p', '<pre>codice uno\ncodice due</pre><p>sotto</p><p>fine</p>', `${B}(t("pre"),6);r.setEnd(t("p"),5)`],
  ['pre -> p inizio (0)', '<pre>codice uno\ncodice due</pre><p>sotto</p>', `${B}(t("pre"),6);r.setEnd(t("p"),0)`],
  ['pre -> li', '<pre>codice uno</pre><ul><li>aaa</li><li>bbb</li></ul>', `${B}(t("pre"),6);r.setEnd(t("li"),2)`],
  ['pre -> pre', '<pre>codice uno</pre><p>x</p><pre>altro\nblocco</pre>', `${B}(t("pre"),6);r.setEnd(t("pre",1),2)`],
  ['p -> pre', '<p>testo</p><pre>uno\n  due</pre>', `${B}(t("p"),2);r.setEnd(t("pre"),1)`],
  ['p inizio -> pre', '<p>testo</p><pre>uno\n  due</pre>', `${B}(t("p"),0);r.setEnd(t("pre"),1)`],
  ['h2 -> pre', '<h2>testo</h2><pre>uno\n  due</pre>', `${B}(t("h2"),2);r.setEnd(t("pre"),1)`],
  ['li -> pre', '<ul><li>aaa</li></ul><pre>uno\n  due</pre>', `${B}(t("li"),2);r.setEnd(t("pre"),1)`],
  ['li fine', '<ul><li>aaa</li><li>bbb</li></ul><p>sotto</p>', `${B}(t("li"),3)`],
  ['li vuota', '<ul><li>aaa</li><li><br></li></ul><p>sotto</p>', `${B}(d.querySelectorAll("li")[1],0)`],
  ['p -> li', '<p>paragrafo</p><ul><li>voce uno</li><li>voce due</li></ul>', `${B}(t("p"),4);r.setEnd(t("li"),4)`],
  ['p -> li ultima unica', '<p>paragrafo</p><ul><li>voce uno</li></ul><p>sotto</p>', `${B}(t("p"),4);r.setEnd(t("li"),4)`],
  ['p -> li tutta', '<p>paragrafo</p><ul><li>voce uno</li><li>voce due</li></ul>', `${B}(t("p"),0);r.setEnd(t("li"),8)`],
  ['p -> li annidata', '<p>paragrafo</p><ul><li>voce uno<ul><li>figlia</li></ul></li><li>voce due</li></ul>', `${B}(t("p"),4);r.setEnd(t("li"),4)`],
  ['p -> fine h2 intero', '<p>sopra</p><h2>Testo uno</h2><p>sotto</p>', `${B}(t("p"),0);r.setEnd(t("h2"),9)`],
  ['p0 -> p meta', '<p>primo</p><p>secondo</p><p>terzo</p>', `${B}(t("p"),0);r.setEnd(t("p",1),3)`],
  ['tripla: p sel fino inizio successivo', '<p>primo</p><p>secondo</p>', `${B}(t("p"),0);r.setEnd(d.children[1],0)`],
  ['h2 tripla fino inizio successivo', '<h2>primo</h2><p>secondo</p>', `${B}(t("h2"),0);r.setEnd(d.children[1],0)`],
  ['cella', '<table><tbody><tr><td>uno</td><td>due</td></tr></tbody></table><p>sotto</p>', `${B}(t("td"),3)`],
  ['cella vuota', '<table><tbody><tr><td><br></td><td>due</td></tr></tbody></table><p>sotto</p>', `${B}(d.querySelector("td"),0)`],
  ['div fine', '<div>Testo uno</div><p>sotto</p>', `${B}(t("div"),9)`],
  ['link', '<p>vai <a href="https://a.it">qui</a></p><p>sotto</p>', `${B}(t("a"),2)`],
];
const TESTI = [
  ['liscio', (n) => righe(n).join('\n')],
  ['acapo fondo', (n) => `${righe(n).join('\n')}\n`],
  ['acapo testa', (n) => `\n${righe(n).join('\n')}`],
  ['due acapo fondo', (n) => `${righe(n).join('\n')}\n\n`],
  ['due acapo testa', (n) => `\n\n${righe(n).join('\n')}`],
];

// Come scrive un utente: tutto da tastiera, poi l'incolla.
test('da tastiera', async ({ app, openTab }) => {
  test.setTimeout(600_000);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  const esiti = [];
  const tasti = async (seq) => { for (const s of seq) { if (s.startsWith('<')) await page.keyboard.press(s.slice(1)); else await page.keyboard.type(s); } };
  for (const [nome, seq] of [
    ['citazione fine', ['> Una citazione']],
    ['citazione meta', ['> Una citazione', '<Control+ArrowLeft']],
    ['citazione due righe fine', ['> prima', '<Enter', 'seconda']],
    ['citazione due righe, sulla prima', ['> prima', '<Enter', 'seconda', '<ArrowUp', '<End']],
    ['citazione due righe, meta prima', ['> prima riga', '<Enter', 'seconda', '<ArrowUp', '<Home', '<ArrowRight', '<ArrowRight']],
    ['citazione shift invio', ['> prima', '<Shift+Enter', 'seconda']],
    ['titolo e sotto', ['# Titolo', '<Enter', 'sotto', '<ArrowUp', '<End']],
    ['titolo, riga sotto', ['# Titolo', '<Enter', 'sotto']],
    ['titolo, riga vuota sotto', ['# Titolo', '<Enter']],
    ['titolo2 selezione parola', ['## Titolo due', '<Control+Shift+ArrowLeft']],
    ['elenco fine', ['- uno', '<Enter', 'due']],
    ['tutto selezionato', ['# Titolo', '<Enter', 'sotto', '<Control+a']],
    ['citazione selezionata', ['> Una citazione', '<Shift+Home']],
  ]) for (const [tn, tf] of TESTI.slice(0, 2)) {
    const giro = async (n) => {
      await page.evaluate(() => { const d = document.getElementById('doc'); d.innerHTML = '<p><br></p>'; d.focus(); getSelection().collapse(d.firstChild, 0); });
      await tasti(seq);
      const prima = await html(page);
      const ms = await incolla(app, page, tf(n));
      const dopo = await html(page);
      const st = await stili(page, n);
      await page.keyboard.type('#!');
      const scritto = await html(page);
      const comprimi = (s) => s.replace(new RegExp(`R${n - 1}(?!\\d)`, 'g'), 'RF').replace(/(<(p|div|li|blockquote|h\d)[^>]*>(?:<p>)?)R[1-9]\d*((?:<\/p>)?<\/\2>)/g, '~').replace(/(<br>R[1-9]\d*)+/g, '<br>~').replace(/~{2,}/g, '~');
      return { ms, prima, dopo: comprimi(dopo), scritto: comprimi(scritto), st, annulla: 'ok', ripeti: 'ok', z: dopo.includes('\u200b') };
    };
    esiti.push({ nome, tn, corto: await giro(10), lungo: await giro(60) });
    writeFileSync(OUT.replace('.json', '.tasti.json'), JSON.stringify(esiti, null, 1));
  }
});

test('esplora', async ({ app, openTab }) => {
  test.setTimeout(1_500_000);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  const esiti = [];
  const filtro = process.env.ESPLORA_SOLO ? new RegExp(process.env.ESPLORA_SOLO) : null;
  for (const [nome, h, imp] of CASI) {
    if (filtro && !filtro.test(nome)) continue;
    for (const [tn, tf] of TESTI) {
      const giro = async (n) => {
        await prepara(page, h, imp);
        const prima = await html(page);
        const ms = await incolla(app, page, tf(n));
        const dopo = await html(page);
        const st = await stili(page, n);
        await page.keyboard.press('Control+Z');
        await page.waitForTimeout(10);
        const annullato = await html(page);
        await page.keyboard.press('Control+Y');
        await page.waitForTimeout(10);
        const rifatto = await html(page);
        await page.keyboard.type('#!');
        const scrittoDopo = await html(page);
        await prepara(page, h, imp);
        await incolla(app, page, tf(n));
        await page.keyboard.type('#!');
        const scritto = await html(page);
        void scrittoDopo;
        const comprimi = (s) => s.replace(new RegExp(`R${n - 1}(?!\\d)`, 'g'), 'RF')
          .replace(/(<(p|div|li|blockquote|h\d)[^>]*>(?:<p>)?)R[1-9]\d*((?:<\/p>)?<\/\2>)/g, '~').replace(/(\nR[1-9]\d*)+/g, '\n~').replace(/(<br>R[1-9]\d*)+/g, '<br>~').replace(/~{2,}/g, '~');
        return { ms, dopo: comprimi(dopo), scritto: comprimi(scritto), st, annulla: annullato === prima ? 'ok' : comprimi(annullato), ripeti: rifatto === dopo ? 'ok' : comprimi(rifatto), z: dopo.includes('\u200b') };
      };
      esiti.push({ nome, tn, corto: await giro(10), lungo: await giro(60) });
      writeFileSync(OUT, JSON.stringify(esiti, null, 1));
    }
  }
});

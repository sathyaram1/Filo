import { test } from '../../fixtures/electron.mjs';
import { readFileSync, writeFileSync } from 'node:fs';

const LATO = readFileSync('src/pages/editor/editor.js', 'utf8').includes('function unita(') ? 'ramo' : 'main';
const OUT = `${process.env.ESPLORA_OUT}.${LATO}.json`;
const righe = (n) => Array.from({ length: n }, (_, i) => `R${i}`);
async function incolla(app, page, testo) {
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), testo);
  await page.keyboard.press('Control+V');
  await page.evaluate(() => new Promise((r) => setTimeout(r, 0)));
}
const html = (page) => page.evaluate(() => {
  const c = document.getElementById('doc').cloneNode(true);
  c.querySelectorAll('.ed-collapse-toggle').forEach((b) => b.remove());
  return c.innerHTML;
});
const SH = [['', ''], ['', '\n'], ['\n', '']];
test('da tastiera 2', async ({ app, openTab }) => {
  test.setTimeout(900_000);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  const esiti = [];
  const tasti = async (seq) => { for (const s of seq) { if (s.startsWith('<')) await page.keyboard.press(s.slice(1)); else await page.keyboard.type(s); } };
  for (const [nome, seq] of [
    ['titolo inizio', ['# Titolo', '<Enter', 'sotto', '<ArrowUp', '<Home']],
    ['titolo meta', ['## Titolo due', '<Enter', 'sotto', '<ArrowUp', '<End', '<Control+ArrowLeft']],
    ['titolo tutto', ['# Titolo due', '<Shift+Home']],
    ['titolo tutto, con sotto', ['# Titolo', '<Enter', 'sotto', '<ArrowUp', '<Home', '<Shift+End']],
    ['titolo vuoto', ['# ']],
    ['citazione vuota', ['> ']],
    ['citazione inizio', ['> Una citazione', '<Home']],
    ['titolo fino a sotto', ['# Titolo', '<Enter', 'sotto', '<Home', '<ArrowRight', '<ArrowRight', '<Shift+ArrowUp']],
    ['shift invio, inizio seconda', ['uno', '<Shift+Enter', 'due', '<Home']],
    ['shift invio, vuota in fondo', ['uno', '<Shift+Enter']],
    ['shift invio, vuota in mezzo', ['uno', '<Shift+Enter', '<Shift+Enter', 'due', '<ArrowUp']],
    ['shift invio, fine prima', ['uno', '<Shift+Enter', 'due', '<ArrowUp', '<End']],
    ['shift invio citazione, inizio seconda', ['> uno', '<Shift+Enter', 'due', '<Home']],
    ['shift invio titolo, inizio seconda', ['# uno', '<Shift+Enter', 'due', '<Home']],
    ['shift invio voce, inizio seconda', ['- uno', '<Shift+Enter', 'due', '<Home']],
    ['paragrafo da inizio a inizio dopo', ['uno', '<Enter', 'due', '<ArrowUp', '<Home', '<Shift+ArrowDown']],
    ['grassetto acceso', ['uno ', '<Control+b', 'due']],
  ]) for (const [a, b] of SH) {
    const giro = async (n) => {
      await page.evaluate(() => { const d = document.getElementById('doc'); d.innerHTML = '<p><br></p>'; d.focus(); getSelection().collapse(d.firstChild, 0); });
      await tasti(seq);
      const prima = await html(page);
      await incolla(app, page, a + righe(n).join('\n') + b);
      const dopo = await html(page);
      const testo = await page.evaluate(() => document.getElementById('doc').innerText);
      const zeri = await page.evaluate(() => [...document.querySelectorAll('#doc p, #doc div, #doc li, #doc h1, #doc h2, #doc blockquote')].filter((x) => !x.getBoundingClientRect().height).length);
      const alto = await page.evaluate(() => Math.round(document.getElementById('doc').lastElementChild.getBoundingClientRect().bottom - document.getElementById('doc').firstElementChild.getBoundingClientRect().top));
      await page.keyboard.press('Control+Z');
      await page.waitForTimeout(10);
      const ann = await html(page);
      await page.keyboard.press('Control+Y');
      await page.waitForTimeout(10);
      const rip = await html(page);
      await page.keyboard.press('Control+Z');
      await page.waitForTimeout(10);
      await incolla(app, page, a + righe(n).join('\n') + b);
      const riprova = await html(page);
      await page.keyboard.type('#!');
      const scritto = await html(page);
      const comprimi = (s) => s.replace(new RegExp(`R${n - 1}(?!\\d)`, 'g'), 'RF').replace(/(<(p|div|li|blockquote|h\d)[^>]*>(?:<p>)?)R[1-9]\d*((?:<\/p>)?<\/\2>)/g, '~').replace(/~{2,}/g, '~');
      return { prima, dopo: comprimi(dopo), scritto: comprimi(scritto), testo: testo.replace(/\n(R[1-9]\d*\n+)+/g, '\n~\n'), zeri, alto, annulla: ann === prima ? 'ok' : ann, ripeti: rip === dopo ? 'ok' : comprimi(rip), riprova: riprova === dopo ? 'ok' : comprimi(riprova) };
    };
    esiti.push({ nome, tn: JSON.stringify([a, b]), corto: await giro(10), lungo: await giro(60) });
    writeFileSync(OUT, JSON.stringify(esiti, null, 1));
  }
});

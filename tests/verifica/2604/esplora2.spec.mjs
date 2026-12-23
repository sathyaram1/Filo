// Esplorazione del giro 2 di #2604: si cancella prima della critica.
import { test } from '../../fixtures/electron.mjs';

const html = (page) => page.evaluate(() => {
  const c = document.getElementById('doc').cloneNode(true);
  c.querySelectorAll('.ed-collapse-toggle').forEach((b) => b.remove());
  c.querySelectorAll('[class=""]').forEach((b) => b.removeAttribute('class'));
  return c.innerHTML.replaceAll('&nbsp;', ' ');
});
const metti = (page, h) => page.evaluate((h) => {
  const d = document.getElementById('doc');
  d.innerHTML = h; d.focus();
  const q = d.querySelector('[data-q]'); q.removeAttribute('data-q');
  getSelection().collapse(q, 0);
}, h);

const SOPRA = ['', '<p>s</p>', '<ul><li>s</li></ul>', '<ol><li>s</li></ol>', '<h2>s</h2>', '<blockquote>s</blockquote>'];
const SOTTO = ['', '<p>y</p>', '<p><br></p>', '<ul><li>b</li></ul>', '<ol><li>b</li></ol>', '<h2>T</h2>', '<p style="text-align:center">z</p>', '<blockquote>c</blockquote>', '<p><b>g</b> n</p>'];
const DA = ['<p data-q="1"><br></p>', '<div data-q="1"><br></div>', '<h1 data-q="1"><br></h1>', '<h2 data-q="1"><br></h2>', '<h3 data-q="1"><br></h3>', '<blockquote data-q="1"><br></blockquote>', '<h2 data-q="1" style="text-align:center"><br></h2>', '<h2 data-q="1"><span style="font-size:30px"><br></span></h2>'];

for (const [seq, el] of [['- ', 'ul'], ['1. ', 'ol']]) {
  test(`matrice ${seq}`, async ({ openTab }) => {
    test.setTimeout(900000);
    const page = await openTab('filo://editor/editor.html');
    await page.waitForSelector('#doc');
    await page.locator('#doc').click();
    let ok = 0; const no = [];
    for (const da of DA) for (const s of SOPRA) for (const t of SOTTO) {
      await metti(page, s + da + t);
      await page.keyboard.type(`${seq}X`);
      await page.keyboard.press('Enter');
      await page.keyboard.type('Y');
      const v = await html(page);
      const a = `${s}<${el}><li>X</li><li>Y</li></${el}>${t}`;
      if (v === a) ok++; else no.push(`${da} | ${s} | ${t} -> ${v}`);
    }
    console.log(`MATRICE ${seq} ok ${ok}, diversi ${no.length}\n${no.join('\n')}`);
  });
}

test('titoli dalle voci, con vicini', async ({ openTab }) => {
  test.setTimeout(900000);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.locator('#doc').click();
  let ok = 0; const no = [];
  for (const [seq, tag] of [['# ', 'h1'], ['### ', 'h3'], ['> ', 'blockquote'], ['1. ', 'ol']]) {
    for (const pre of ['', '<li>a</li>']) for (const post of ['', '<li>c</li>', '<li><img src="data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA="></li>']) for (const s of SOPRA) for (const t of SOTTO) {
      const L = (x) => (x ? `<ul>${x}</ul>` : '');
      await metti(page, `${s}<ul>${pre}<li data-q="1"><br></li>${post}</ul>${t}`);
      await page.keyboard.type(`${seq}X`);
      const v = await html(page);
      const a = `${s}${L(pre)}${tag === 'ol' ? '<ol><li>X</li></ol>' : `<${tag}>X</${tag}>`}${L(post)}${t}`;
      if (v === a) ok++; else no.push(`${seq}| ${s} | ${pre}[]${post} | ${t} -> ${v}`);
    }
  }
  console.log(`VOCI ok ${ok}, diversi ${no.length}\n${no.join('\n')}`);
});

test('annulla e ripeti con un vicino', async ({ openTab }) => {
  test.setTimeout(300000);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.locator('#doc').click();
  const out = [];
  for (const da of ['<p data-q="1"><br></p>', '<div data-q="1"><br></div>', '<h2 data-q="1"><br></h2>', '<blockquote data-q="1"><br></blockquote>']) for (const t of SOTTO) {
    await metti(page, `<p>s</p>${da}${t}`);
    const prima = await html(page);
    await page.keyboard.type('- X');
    const dopo = await html(page);
    let i = 0;
    for (; i < 12 && (await html(page)) !== prima; i++) await page.keyboard.press('Control+z');
    const u = (await html(page)) === prima;
    const vu = await html(page);
    for (let k = 0; k < 12 && (await html(page)) !== dopo; k++) await page.keyboard.press('Control+Shift+z');
    const r = (await html(page)) === dopo;
    if (!u || !r) out.push(`${da} | ${t}: annulla ${u} ripeti ${r}: ${prima} => ${vu} // ${await html(page)}`);
  }
  console.log(`ANNULLA diversi ${out.length}\n${out.join('\n')}`);
});

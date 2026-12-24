import { test } from './fixtures/electron.mjs';
const html = (page) => page.evaluate(() => { const c = document.getElementById('doc').cloneNode(true); c.querySelectorAll('.ed-collapse-toggle').forEach((b) => b.remove()); return c.innerHTML; });
test('esplora', async ({ openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  const IMG = '<img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7">';
  const casi = [
    ['<p id=q><br></p>', ['1. uno', 'Enter', 'Enter', '- ', '1. due']],
    ['<p id=q><br></p>', ['1. uno', 'Enter', 'Enter', '1. due']],
    ['<p id=q><br></p>', ['- uno', 'Enter', 'Enter', '1. ', '- due']],
    ['<p id=q><br></p>', ['- uno', 'Enter', 'Enter', '- due']],
    ['<p id=q><br></p>', ['- ', '1. due']],
    ['<p id=q><br></p>', ['- ', '- due']],
    ['<p id=q><br></p>', ['- ', '# due']],
    ['<p id=q><br></p>', ['1. ', '> due']],
    ['<ol><li>uno</li></ol><ul><li id=q><br></li></ul>', ['1. due']],
    ['<ul><li id=q><br></li></ul><ol><li>uno</li></ol>', ['1. due']],
    ['<ol><li>uno</li></ol><ul><li id=q><br></li></ul><ol><li>tre</li></ol>', ['1. due']],
    ['<ol><li>uno</li></ol><ul><li id=q><br></li><li>b</li></ul>', ['1. due']],
    ['<ol><li>uno</li></ol><ul><li>a</li><li id=q><br></li></ul>', ['1. due']],
    ['<ol><li>uno</li></ol><ul><li>a</li><li id=q><br></li><li>b</li></ul>', ['1. due']],
    ['<ul><li>a</li><li id=q><br></li></ul><ol><li>uno</li></ol>', ['1. due']],
    ['<ol><li>uno</li></ol><ul><li id=q><br></li></ul>', ['- due']],
    ['<ol><li>uno</li><li id=q><br></li></ol>', ['# due']],
    ['<ol><li>uno</li></ol><p id=q><br></p><ol><li>tre</li></ol>', ['1. due']],
    ['<ol><li>uno</li></ol><p>x</p><ul><li id=q><br></li></ul><p>y</p>', ['1. due']],
    ['<ol><li>uno</li></ol><ul><li id=q>testo</li></ul>', ['1. due']],
    [`<p id=q>${IMG}</p>`, ['# due']],
    [`<blockquote id=q><br></blockquote>`, ['- due']],
    [`<h1 id=q><br></h1>`, ['- due']],
  ];
  for (const [h, seq] of casi) {
    await page.evaluate((h) => { const d = document.getElementById('doc'); d.innerHTML = h; d.focus(); const q = document.getElementById('q'); q.removeAttribute('id'); getSelection().collapse(q, 0); }, h);
    for (const s of seq) s === 'Enter' ? await page.keyboard.press('Enter') : await page.keyboard.type(s);
    console.log(`${h.slice(0, 90)} | ${seq.join(' ⏎ ')}\n   => ${await html(page)}`);
    const passi = [];
    for (let i = 0; i < 4; i++) { await page.keyboard.press('Control+Z'); passi.push(await html(page)); }
    console.log('   annulla: ' + passi.join('  ||  '));
  }
});

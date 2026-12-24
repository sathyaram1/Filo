import { test } from './fixtures/electron.mjs';
test('esplora2', async ({ openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  const casi = [
    '<ol><li>uno</li></ol><p id=q><br></p>',
    '<ol><li>uno</li></ol><p id=q><br></p><ol><li>tre</li></ol>',
    '<p id=q><br></p><ol><li>tre</li></ol>',
    '<ol><li>uno</li></ol><ul><li id=q><br></li></ul>',
    '<ol><li>uno</li></ol><ul><li id=q><br></li></ul><ol><li>tre</li></ol>',
    '<ul><li id=q><br></li></ul><ol><li>tre</li></ol>',
    '<h2>x</h2><ul><li id=q><br></li></ul><p>y</p>',
    '<ul><li id=q><br></li></ul>',
  ];
  const strade = {
    nativo: () => { document.execCommand('insertOrderedList'); },
    html: () => { document.execCommand('insertHTML', false, '<ol><li><br></li></ol>'); },
    sostituisci: () => { const s = getSelection(); let b = s.anchorNode; while (b.parentNode.id !== 'doc') b = b.parentNode; const r = document.createRange(); r.selectNode(b); s.removeAllRanges(); s.addRange(r); document.execCommand('insertHTML', false, '<ol><li><br></li></ol>'); },
    spento: () => { const s = getSelection(); if (s.anchorNode.closest?.('ul')) document.execCommand('insertUnorderedList'); document.execCommand('formatBlock', false, 'P'); },
    spentoNativo: () => { const s = getSelection(); if (s.anchorNode.closest?.('ul')) document.execCommand('insertUnorderedList'); document.execCommand('formatBlock', false, 'P'); document.execCommand('insertOrderedList'); },
  };
  for (const [nome, f] of Object.entries(strade)) {
    console.log('== ' + nome);
    for (const h of casi) {
      await page.evaluate((h) => { const d = document.getElementById('doc'); d.innerHTML = h; d.focus(); const q = document.getElementById('q'); q.removeAttribute('id'); getSelection().collapse(q, 0); }, h);
      await page.evaluate(f);
      await page.keyboard.type('X');
      const dopo = await page.evaluate(() => document.getElementById('doc').innerHTML);
      console.log(`${h}\n   => ${dopo}`);
    }
  }
});

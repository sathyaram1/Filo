// Esplorazione della correzione di #2604: da cancellare prima della consegna.
import { test } from '../../fixtures/electron.mjs';

test('esplora', async ({ openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  const righe = await page.evaluate(() => {
    const d = document.createElement('div');
    d.contentEditable = 'true';
    document.body.appendChild(d);
    const L = '<ul><li><br></li></ul>';
    const sel = getSelection();
    const range = (f) => { const r = document.createRange(); f(r); sel.removeAllRanges(); sel.addRange(r); };
    const p = () => d.querySelector('[data-qui]');
    const x = (c, v) => document.execCommand(c, false, v);
    const modi = {
      attuale: () => { range((r) => r.selectNode(p())); x('insertHTML', L); },
      contenuto: () => { range((r) => r.selectNodeContents(p())); x('insertHTML', L); },
      cursore: () => { sel.collapse(p(), 0); x('insertHTML', L); },
      comando: () => { sel.collapse(p(), 0); x('insertUnorderedList'); },
      finoABr: () => { range((r) => { r.setStartBefore(p()); r.setEnd(p(), 1); }); x('insertHTML', L); },
      finoAlTesto: () => { sel.collapse(p(), 0); x('insertText', 'x'); const t = sel.anchorNode; range((r) => { r.setStartBefore(d.contains(t) ? t.parentNode : p()); r.setEnd(t, 1); }); x('insertHTML', L); },
      conPiuP: () => { range((r) => r.selectNode(p())); x('insertHTML', `${L}<p><br></p>`); },
    };
    const out = [];
    for (const [nome, f] of Object.entries(modi)) {
      for (const sopra of ['<p>s</p>', '', '<ul><li>s</li></ul>']) {
        for (const sotto of ['', '<p>y</p>', '<ul><li>b</li></ul>', '<ol><li>b</li></ol>', '<h2>T</h2>', '<p style="text-align:center">z</p>', '<blockquote>c</blockquote>']) {
          d.innerHTML = `${sopra}<p data-qui="1"><br></p>${sotto}`;
          d.focus();
          f();
          x('insertText', 'X');
          const visto = d.innerHTML;
          const atteso = `${sopra}<ul><li>X</li></ul>${sotto}`;
          out.push(`${visto === atteso ? 'OK ' : 'NO '} ${nome} | ${sopra} | ${sotto} → ${visto === atteso ? '' : visto}`);
        }
      }
    }
    return out;
  });
  console.log(righe.join('\n'));
});

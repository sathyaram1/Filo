// Sonda temporanea della correzione #1883: si cancella prima della consegna.
import { test } from './fixtures/electron.mjs';
import { guardiaAccesa } from './helpers/guardia.mjs';

function sonda() {
  const out = [];
  document.addEventListener('load', (e) => out.push('load ' + e.target.tagName + ' ' + (e.target.parentNode && e.target.parentNode.tagName)), true);
  const opz = () => { const o = document.createElement('option'); o.appendChild(document.createElement('iframe')); return o; };
  const s = document.createElement('select'); document.body.appendChild(s);
  out.push('prima');
  s.options[0] = opz();
  out.push('dopo options0, finestre ' + window.length);
  const d = document.createElement('div'); document.body.appendChild(d);
  d.insertAdjacentHTML('beforeend', '<iframe></iframe>');
  out.push('dopo insertAdjacentHTML');
  const t = document.createElement('div'); document.body.appendChild(t);
  t.appendChild(document.createElement('iframe'));
  out.push('dopo appendChild');
  return out;
}

test('sonda caricamento', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<title>S</title><p>ok</p>');
  await page.waitForFunction(guardiaAccesa, null, { timeout: 8_000 });
  console.log('SONDA ' + JSON.stringify(await page.evaluate(sonda)));
});

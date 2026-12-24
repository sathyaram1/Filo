import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync } from 'node:fs';

const OUT = '/tmp/claude-0/-home-user-Filo/5725d47b-6b4d-574a-9877-25e46f9aa489/scratchpad';
const leggi = (n) => readFileSync(`/tmp/filo-consegna-1801ebd5e609/${n}`, 'utf8');

test('foglio dei fotogrammi', async ({ openTab }) => {
  const p = await openTab('filo://novita/novita.html');
  await p.waitForFunction(() => window.SN_MOTO && window.SN_ICONS);
  const t = leggi('02-feedback.documents.1.text.txt');
  const j = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)).icone;
  const c = leggi('03-feedback.documents.2.text.txt');
  const css = c.slice(c.indexOf('svg *{'), c.lastIndexOf('⟦')).replace(/^svg \*/, '.owner svg *');
  for (const tipo of ['clic', 'stato']) {
    await p.evaluate(async ({ tipo, j, css }) => {
      document.body.innerHTML = '';
      const st = document.createElement('style'); st.textContent = css; document.body.append(st);
      document.body.style.cssText = 'margin:0;background:#222;color:#eee;font:9px sans-serif;display:block;overflow:visible;height:auto';
      const I = SN_ICONS; const U = SN_ICONS_UTIL; const M = SN_MOTO;
      const griglia = document.createElement('div');
      griglia.className = 'griglia';
      griglia.style.cssText = 'display:grid;grid-template-columns:repeat(2,1fr);gap:4px;position:absolute;inset:0;z-index:99999;background:#222;height:max-content';
      document.body.appendChild(griglia);
      const coppie = tipo === 'stato' ? Object.values(U.COPPIE).filter((c) => c.b.length).flatMap((c) => c.a.flatMap((a) => c.b.flatMap((b) => [[a, b], [b, a]]))) : Object.keys(I).filter((k) => U.moto(k)[tipo]).map((k) => [k]);
      const passi = [0, 0.2, 0.4, 0.6, 0.8, 0.99];
      const ferma = (svg, f) => {
        const an = svg.getAnimations({ subtree: true });
        const fine = Math.max(...an.map((a) => { const x = a.effect.getTiming(); return x.delay + x.duration; }));
        an.forEach((a) => { a.pause(); a.currentTime = f * fine; });
      };
      for (const [k, k2] of coppie) {
        const riga = document.createElement('div');
        riga.style.cssText = 'display:flex;align-items:center;gap:4px;border:1px solid #444';
        riga.append(Object.assign(document.createElement('span'), { textContent: k + (k2 ? ' > ' + k2 : ''), style: 'width:80px' }));
        griglia.append(riga);
        for (const f of passi) {
          const b = document.createElement('button');
          b.style.cssText = 'all:unset;width:32px;height:32px;outline:1px dotted #555;flex:none';
          b.innerHTML = I[k](32);
          riga.append(b);
          if (tipo === 'clic') M.conferma(b);
          else { await new Promise((r) => setTimeout(r, 0)); b.innerHTML = I[k2](32); await new Promise((r) => setTimeout(r, 0)); }
          ferma(b.firstChild, f);
        }
        if (tipo === 'clic' && j[k]) {
          riga.append(Object.assign(document.createElement('span'), { textContent: '|' }));
          for (const f of passi) {
            const b = document.createElement('div');
            b.className = 'owner';
            b.style.cssText = 'width:32px;height:32px;outline:1px dotted #855;flex:none';
            b.innerHTML = `<svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${j[k].disegno}</svg>`;
            b.classList.add(...j[k].classe.split(' '), 'va');
            riga.append(b);
            ferma(b.firstChild, f);
          }
        }
      }
    }, { tipo, j, css });
    await p.setViewportSize({ width: 1150, height: 1100 }).catch(() => {});
    await p.locator('.griglia').screenshot({ path: `${OUT}/foglio-${tipo}.png` });
  }
});

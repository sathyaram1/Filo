import { test, expect } from '../../fixtures/electron.mjs';

const OUT = '/tmp/claude-0/-home-user-Filo/5725d47b-6b4d-574a-9877-25e46f9aa489/scratchpad';

test('foglio dei fotogrammi', async ({ openTab }) => {
  const p = await openTab('filo://novita/novita.html');
  await p.waitForFunction(() => window.SN_MOTO && window.SN_ICONS);
  for (const tipo of ['corso', 'clic', 'stato']) {
    const esiti = await p.evaluate(async (tipo) => {
      document.body.innerHTML = '';
      document.body.style.cssText = 'margin:0;background:#222;color:#eee;font:9px sans-serif;display:block;overflow:visible;height:auto';
      const I = SN_ICONS; const U = SN_ICONS_UTIL; const M = SN_MOTO;
      const griglia = document.createElement('div');
      griglia.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:4px;position:absolute;inset:0;z-index:99999;background:#222;height:max-content';
      document.body.appendChild(griglia);
      const esiti = [];
      const coppie = tipo === 'stato' ? Object.values(U.COPPIE).filter((c) => c.b.length).flatMap((c) => c.a.flatMap((a) => c.b.flatMap((b) => [[a, b], [b, a]]))) : Object.keys(I).filter((k) => U.moto(k)[tipo]).map((k) => [k]);
      const passi = [0, 0.2, 0.4, 0.6, 0.8, 0.99];
      for (const [k, k2] of coppie) {
        const riga = document.createElement('div');
        riga.style.cssText = 'display:flex;align-items:center;gap:5px;border:1px solid #444';
        riga.append(Object.assign(document.createElement('span'), { textContent: k + (k2 ? ' > ' + k2 : ''), style: 'width:90px' }));
        griglia.append(riga);
        for (const f of passi) {
          const b = document.createElement('button');
          b.style.cssText = 'all:unset;width:36px;height:36px;outline:1px dotted #555;flex:none';
          b.innerHTML = I[k](36);
          riga.append(b);
          const vecchio = b.firstChild;
          if (tipo === 'corso') M.inCorso(b, true);
          else if (tipo === 'clic') M.conferma(b);
          else { b.innerHTML = I[k2](36); M.passa(vecchio, b.firstChild); }
          if (tipo === 'corso') await new Promise((r) => setTimeout(r, 0));
          const an = b.firstChild.getAnimations({ subtree: true });
          const fine = Math.max(...an.map((a) => { const t = a.effect.getTiming(); return t.delay + t.duration; }));
          an.forEach((a) => { a.pause(); a.currentTime = f * fine; });
          if (f === 0) esiti.push([k, k2, an.length, fine]);
        }
        const ultimo = document.createElement('span');
        ultimo.innerHTML = I[k2 || k](36);
        riga.append(ultimo);
      }
      await new Promise((r) => setTimeout(r, 200));
      return esiti;
    }, tipo);
    console.log(tipo, esiti.length, JSON.stringify(esiti.filter((e) => !e[2])));
    await p.setViewportSize({ width: 1150, height: tipo === 'corso' ? 560 : tipo === 'clic' ? 800 : 560 }).catch(() => {});
    await p.locator('body > div').screenshot({ path: `${OUT}/foglio-${tipo}.png` });
  }
});

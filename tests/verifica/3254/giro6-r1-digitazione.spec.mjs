import { test, expect } from '../../fixtures/electron.mjs';
const mediana = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
const CASI = [['contenteditable', 2000], ['textarea', 2000], ['contenteditable', 100000]];
for (const [tipo, parole] of CASI) {
  test(`tasto in ${tipo} con ${parole} parole`, async ({ openTab, testServer }) => {
    test.setTimeout(120_000);
    const page = await openTab(testServer.html(`<title>Posta</title>${tipo === 'textarea' ? '<textarea id="e" style="width:600px;height:200px"></textarea>' : '<div id="e" contenteditable="true" style="height:200px;overflow:auto;border:1px solid"></div>'}
      <script>window.__t=[];addEventListener('keydown',function(e){__t.push(performance.now()-e.timeStamp)},true);</script>`, { pubblico: true }));
    const len = await page.evaluate((quante) => {
      const e = document.getElementById('e');
      const VOC = 'casa lavoro domani progetto riunione consegna fattura cliente amico viaggio treno albergo prezzo offerta contratto firma scadenza ufficio telefono messaggio'.split(' ');
      let s = '';
      for (let i = 0; i < quante; i++) s += VOC[i % VOC.length].slice(0,3) + i.toString(26).replace(/[0-9]/g, (c) => 'qrstuvwxyz'[c]) + ' ';
      if (e.localName === 'textarea') { e.value = s; e.focus(); e.setSelectionRange(s.length, s.length); return s.length; }
      for (const r of s.match(/.{1,400}/g)) { const p = document.createElement('p'); p.textContent = r; e.appendChild(p); }
      e.focus();
      const r = document.createRange(); r.selectNodeContents(e); r.collapse(false); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
      return s.length;
    }, parole);
    await page.waitForTimeout(3000);
    const t0 = Date.now();
    const n = 12;
    for (let i = 0; i < n; i++) { await page.keyboard.press('a'); await page.waitForTimeout(400); }
    const t = await page.evaluate(() => window.__t);
    console.log(`MISURA ${tipo} ${len} caratteri: mediana ${mediana(t).toFixed(1)} ms, minimo ${Math.min(...t).toFixed(1)}, max ${Math.max(...t).toFixed(1)}, n ${t.length}, in tutto ${((Date.now() - t0) / n).toFixed(0)} ms a tasto`);
    expect(t.length).toBe(n);
  });
}

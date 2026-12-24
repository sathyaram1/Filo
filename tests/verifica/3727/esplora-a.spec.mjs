import { test, expect } from '../../fixtures/electron.mjs';
import { EDITOR, quanti, ricarica, scrive } from '../../helpers/editorDelSito.mjs';

test.describe.configure({ mode: 'parallel' });

const doc = (b, js = '') => `<!doctype html><html><head><meta charset="utf-8"><title>Blog</title></head><body style="margin:0;padding:24px;font-family:sans-serif">${b}
<script>const box = () => document.getElementById('box'); const leggi = () => { const b = box(); return (b.value ?? b.innerText).trim(); };
const metti = (t) => { const b = box(); if ('value' in b) b.value = t; else b.textContent = t; };
const pubblica = (t) => { const li = document.createElement('li'); li.textContent = t; document.getElementById('mandati').append(li); };
const dorme = (ms) => new Promise((ok) => setTimeout(ok, ms));
const spedisci = (t, u = location.pathname + '?api=1') => fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ corpo: t }) });
${js}</script></body></html>`;
const CAMPI = {
  editor: EDITOR('id="box" role="textbox" aria-label="Scrivi un commento"'),
  textarea: '<textarea id="box" name="commento" aria-label="Scrivi un commento" style="width:420px;height:60px"></textarea>',
};
const valore = (page) => page.evaluate(() => { const b = document.getElementById('box'); return b ? (b.value ?? b.innerText).trim() : null; });

// Riquadro che si apre con «Apri i commenti»: `bottoni` accanto al campo, `js` coi gesti.
const riquadro = (campo, bottoni, js) => doc(`<h2>Le torte di mele</h2><ul id="mandati"></ul><button id="apri">Apri i commenti</button><div id="v"></div><p id="stato"></p><p id="fuori" style="height:200px">fondo della pagina</p>`,
  `const v = document.getElementById('v'); const chiudi = () => v.replaceChildren(); const stato = (t) => { document.getElementById('stato').textContent = t; };
   const monta = () => { v.innerHTML = '<div>' + ${JSON.stringify(CAMPI[campo])} + ${JSON.stringify(bottoni)} + '</div>'; box().focus(); gesti(); };
   document.getElementById('apri').onclick = () => { if (!box()) monta(); };
   document.getElementById('fuori').onclick = chiudi;
   function gesti() { ${js} }
   const su = (id, fai) => { const b = document.getElementById(id); if (b) b.onclick = fai; };`);

const T = 'bella ricetta della nonna';
async function apreEscrive({ app, openTab, testServer }, html) {
  const page = await testServer.openReady(openTab, html);
  await page.locator('#apri').click();
  await scrive(page, app, T);
  return page;
}
async function esito(page, app) {
  await page.waitForTimeout(2500);
  const tenuti = await quanti(app);
  await ricarica(page);
  await page.locator('#apri').click();
  await page.waitForTimeout(4500);
  return { campo: await valore(page), tenuti };
}
const PARTITO = { campo: '', tenuti: 0 };
const TENUTO = { campo: T, tenuti: 1 };

for (const campo of ['editor', 'textarea']) {
  test.describe(campo, () => {
    test('S1 «Invia e chiudi», richiesta riuscita, il riquadro si chiude: non ricompare', async ({ app, openTab, testServer }) => {
      const page = await apreEscrive({ app, openTab, testServer }, riquadro(campo, '<button id="p">Invia e chiudi</button>',
        `su('p', async () => { const t = leggi(); await dorme(200); await spedisci(t); pubblica(t); chiudi(); });`));
      await page.locator('#p').click();
      await expect(page.locator('#mandati li')).toHaveText(T);
      expect(await esito(page, app)).toEqual(PARTITO);
    });
    test('S2 «Pubblica» senza rete, il sito dice riprova, clic fuori chiude: resta', async ({ app, openTab, testServer }) => {
      const page = await apreEscrive({ app, openTab, testServer }, riquadro(campo, '<button id="p">Pubblica</button>',
        `su('p', async () => { try { await spedisci(leggi(), 'http://127.0.0.1:45999/x'); } catch (_) { stato('Riprova'); } });`));
      await page.locator('#p').click();
      await expect(page.locator('#stato')).toHaveText('Riprova');
      await page.waitForTimeout(1500);
      await page.locator('#fuori').click();
      expect(await esito(page, app)).toEqual(TENUTO);
    });
    test('S3 «Pubblica» rifiutato dalla pagina (manca il nome), clic fuori chiude: resta', async ({ app, openTab, testServer }) => {
      const page = await apreEscrive({ app, openTab, testServer }, riquadro(campo, '<button id="p">Pubblica</button>', `su('p', () => stato('Prima accedi'));`));
      await page.locator('#p').click();
      await expect(page.locator('#stato')).toHaveText('Prima accedi');
      await page.waitForTimeout(3000);
      await page.locator('#fuori').click();
      expect(await esito(page, app)).toEqual(TENUTO);
    });
    test('S24 «Pubblica» da non connesso porta alla pagina d\'accesso: tornando il testo c\'è', async ({ app, openTab, testServer }) => {
      const page = await apreEscrive({ app, openTab, testServer }, riquadro(campo, '<button id="p">Pubblica</button>', `su('p', () => setTimeout(() => { location.href = location.pathname + '?accedi=1'; }, 300));`));
      const partenza = page.url();
      await page.locator('#p').click();
      await expect.poll(() => page.url(), { timeout: 5000 }).toContain('accedi=1');
      await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
      await page.waitForTimeout(1500);
      const tenuti = await quanti(app);
      await page.goto(partenza);
      await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
      await page.locator('#apri').click();
      await page.waitForTimeout(4500);
      expect({ campo: await valore(page), tenuti }).toEqual(TENUTO);
    });
    test('S24b «Pubblica» il sito chiede prima al server, risponde 401 e porta all\'accesso: tornando il testo c\'è', async ({ app, openTab, testServer }) => {
      const page = await apreEscrive({ app, openTab, testServer }, riquadro(campo, '<button id="p">Pubblica</button>', `su('p', async () => { const r = await spedisci(leggi(), '/nonce'); if (!r.ok) location.href = location.pathname + '?accedi=1'; });`));
      const partenza = page.url();
      await page.locator('#p').click();
      await expect.poll(() => page.url(), { timeout: 5000 }).toContain('accedi=1');
      await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
      await page.waitForTimeout(1500);
      const tenuti = await quanti(app);
      await page.goto(partenza);
      await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
      await page.locator('#apri').click();
      await page.waitForTimeout(4500);
      expect({ campo: await valore(page), tenuti }).toEqual(TENUTO);
    });
    test('S19 «Pubblica», poi la X mentre sta partendo, la richiesta riesce: non ricompare', async ({ app, openTab, testServer }) => {
      const page = await apreEscrive({ app, openTab, testServer }, riquadro(campo, '<button id="p">Pubblica</button><button id="x">✕</button>',
        `su('x', chiudi); su('p', async () => { const t = leggi(); await dorme(1200); await spedisci(t); pubblica(t); });`));
      await page.locator('#p').click();
      await page.waitForTimeout(300);
      await page.locator('#x').click();
      await expect(page.locator('#mandati li')).toHaveText(T);
      expect(await esito(page, app)).toEqual(PARTITO);
    });
    test('S20 «Pubblica» con una risposta dopo 17 s, il riquadro si chiude: non ricompare', async ({ app, openTab, testServer }) => {
      const page = await apreEscrive({ app, openTab, testServer }, riquadro(campo, '<button id="p">Pubblica</button>',
        `su('p', async () => { const t = leggi(); await dorme(17000); await spedisci(t); pubblica(t); chiudi(); });`));
      await page.locator('#p').click();
      await expect(page.locator('#mandati li')).toHaveText(T, { timeout: 25000 });
      expect(await esito(page, app)).toEqual(PARTITO);
    });
    test('S11 «Pubblica» e il sito ricarica nello stesso clic: non ricompare', async ({ app, openTab, testServer }) => {
      const page = await apreEscrive({ app, openTab, testServer }, riquadro(campo, '<button id="p">Pubblica</button>',
        `su('p', () => { navigator.sendBeacon(location.pathname + '?api=1', leggi()); location.reload(); });`));
      await page.locator('#p').click();
      await page.waitForTimeout(1500);
      await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
      expect(await esito(page, app)).toEqual(PARTITO);
    });
    test('S14 svuota subito, il server rifiuta, il sito rimette il testo: ricaricando resta', async ({ app, openTab, testServer }) => {
      const page = await apreEscrive({ app, openTab, testServer }, riquadro(campo, '<button id="p">Pubblica</button>',
        `su('p', async () => { const t = leggi(); metti(''); const r = await spedisci(t, '/nonce'); await dorme(500); if (!r.ok) { metti(t); stato('Riprova'); } });`));
      await page.locator('#p').click();
      await expect(page.locator('#stato')).toHaveText('Riprova');
      await page.waitForTimeout(3000);
      expect(await esito(page, app)).toEqual(TENUTO);
    });
    test('S5 bozza del sito rimessa e mandata con l\'icona accanto, richiesta riuscita, si chiude: non ricompare', async ({ app, openTab, testServer }) => {
      const html = riquadro(campo, '<button id="p">➤</button>', `metti(localStorage.getItem('b') || ''); box().addEventListener('input', () => localStorage.setItem('b', leggi()));
        su('p', async () => { const t = leggi(); localStorage.removeItem('b'); await dorme(200); await spedisci(t); pubblica(t); chiudi(); });`);
      const page = await apreEscrive({ app, openTab, testServer }, html);
      await ricarica(page);
      await page.locator('#apri').click();
      await page.waitForTimeout(2500);
      expect(await valore(page)).toBe(T);
      await page.locator('#p').click();
      await expect(page.locator('#mandati li')).toHaveText(T);
      expect(await esito(page, app)).toEqual(PARTITO);
    });
    test('S4 il sito salva da sé la bozza, «B» grassetto, poi clic fuori chiude: resta', async ({ app, openTab, testServer }) => {
      const page = await apreEscrive({ app, openTab, testServer }, riquadro(campo, '<button id="b">B</button><button>Pubblica</button>', `su('b', async () => { await dorme(300); await spedisci(leggi()); });`));
      await page.locator('#b').click();
      await page.waitForTimeout(2000);
      await page.locator('#fuori').click();
      expect(await esito(page, app)).toEqual(TENUTO);
    });
    test('S10 «Rispondi» sotto lo stesso commento chiude il riquadro: resta', async ({ app, openTab, testServer }) => {
      const page = await testServer.openReady(openTab, doc(`<h2>Le torte</h2><div><p>Luca: burro</p><div id="q"></div><button id="apri">Rispondi</button></div>`,
        `document.getElementById('apri').onclick = () => { const q = document.getElementById('q'); if (box()) q.replaceChildren(); else { q.innerHTML = ${JSON.stringify(CAMPI[campo])}; box().focus(); } };`));
      await page.locator('#apri').click();
      await scrive(page, app, T);
      await page.locator('#apri').click();
      expect(await esito(page, app)).toEqual(TENUTO);
    });
    test('S17 due risposte aperte, si pubblica la seconda e il sito ridisegna tutto: la prima resta', async ({ app, openTab, testServer }) => {
      const riga = (i, t) => `<div><p>${t}</p><button class="r" id="r${i}" data-i="${i}">Rispondi</button><div id="q${i}"></div></div>`;
      const C = campo === 'editor' ? (i) => EDITOR(`id="b${i}" role="textbox" aria-label="Scrivi un commento"`) : (i) => `<textarea id="b${i}" aria-label="Scrivi un commento"></textarea>`;
      const page = await testServer.openReady(openTab, doc(`<ul id="mandati"></ul><div id="l">${riga(1, 'Marta: io ci metto la cannella')}${riga(2, 'Luca: secondo me ci vuole il burro')}</div>`,
        `const L = document.getElementById('l').innerHTML; const C = ${JSON.stringify([C(1), C(2)])};
         function lega() { document.querySelectorAll('.r').forEach((b) => b.onclick = () => { const i = +b.dataset.i; document.getElementById('q' + i).innerHTML = C[i - 1] + '<button id="p' + i + '">Pubblica</button>'; document.getElementById('b' + i).focus();
           document.getElementById('p' + i).onclick = async () => { const x = document.getElementById('b' + i); const t = (x.value ?? x.innerText).trim(); await dorme(200); await spedisci(t); pubblica(t); document.getElementById('l').innerHTML = L; lega(); }; }); } lega();`));
      await page.locator('#r1').click();
      await page.keyboard.type('anche io la cannella');
      await page.locator('#r2').click();
      await page.keyboard.type('il burro ingrassa');
      await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(2);
      await page.locator('#p2').click();
      await expect(page.locator('#mandati li')).toHaveText('il burro ingrassa');
      await page.waitForTimeout(2500);
      expect(await quanti(app)).toBe(1);
      await page.locator('#r1').click();
      const v = () => page.evaluate(() => { const x = document.getElementById('b1'); return (x.value ?? x.innerText).trim(); });
      await expect.poll(v, { timeout: 9000 }).toBe('anche io la cannella');
    });
  });
}

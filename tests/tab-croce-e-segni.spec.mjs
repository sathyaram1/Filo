// La X (o il lucchetto) di una scheda dietro sta sopra la fine del nome, mai sopra i segni che gli stanno dopo:
// permessi, occhio, altoparlante (#1688.1). Un clic su un segno apre la scheda, non la chiude.

import { test, expect } from './fixtures/electron.mjs';

const dueFotogrammi = (shell) => shell.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

// Nove schede in 1280 px: Home, le otto web, l'ultima davanti. `casi` mette sulle web stato e segni, come li lascia il main.
async function fila(app, shell, openTab, testServer, casi) {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs).setSize(1280, 800));
  for (let i = 0; i < 8; i++) await openTab(testServer.html(`<title>Sito numero ${i} con un titolo abbastanza lungo</title><h1>x</h1>`));
  await expect(shell.locator('.tab')).toHaveCount(9, { timeout: 15_000 });
  await expect(shell.locator('.tab .spinner')).toHaveCount(0, { timeout: 15_000 });
  await shell.mouse.move(600, 400);
  const ids = await app.evaluate(({ BrowserWindow }, casi) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const web = w._filoTabs.tabs.filter((x) => /^https?:/.test(x.url || ''));
    casi.forEach(({ stato, usati = [], negati = [] }, i) => {
      const wc = web[i].view.webContents;
      if (usati.length || negati.length) wc._filoSegni = { origine: new URL(wc.getURL()).origin, usati: new Set(usati), negati: new Set(negati) };
      Object.assign(web[i], stato);
    });
    w._filoTabs._broadcast();
    return web.map((t) => t.id);
  }, casi);
  const conSegni = casi.filter((c) => c.usati || c.negati).length;
  await expect(shell.locator('.tab .tab-permessi')).toHaveCount(conSegni, { timeout: 10_000 });
  await dueFotogrammi(shell);
  return ids;
}

// La X, il nome e i segni a schermo; `sulSegno` dice cosa prende un clic al centro di ogni segno.
const leggi = (shell, id) => shell.evaluate((id) => {
  const el = document.querySelector(`.tab[data-id="${id}"]`);
  const posto = (n) => { const r = n.getBoundingClientRect(); return { cls: n.className, left: r.left, right: r.right, y: (r.top + r.bottom) / 2 }; };
  const vede = (n) => getComputedStyle(n).display !== 'none' && n.getBoundingClientRect().width > 0;
  const x = el.querySelector('.close');
  const segni = [...el.querySelectorAll('.tab-permessi .segno, .tab-alert, .proxy-ind')].filter(vede).map(posto);
  return {
    larga: el.getBoundingClientRect().width,
    x: vede(x) ? posto(x) : null,
    nome: vede(el.querySelector('.title')) ? posto(el.querySelector('.title')) : null,
    sfuma: getComputedStyle(el.querySelector('.title')).maskImage !== 'none',
    segni,
    coperti: vede(x) ? segni.filter((s) => { const r = x.getBoundingClientRect(); return s.left < r.right - 0.5 && s.right > r.left + 0.5; }).map((s) => s.cls) : [],
    sulSegno: segni.map((s) => !!document.elementFromPoint((s.left + s.right) / 2, s.y)?.closest('.close')),
  };
}, id);

const RIUNIONE = { stato: { audible: true }, usati: ['audio', 'video'] };
const CHAT = { stato: {}, negati: ['notifiche'] };
const OSSERVATA = { stato: { osservata: 'chat.example', audible: true }, usati: ['audio'] };
const BLOCCATA = { stato: { bloccata: true }, usati: ['posizione'] };

test('al passaggio la X sta sopra la fine del nome e nessun segno le finisce sotto', async ({ app, shell, openTab, testServer }) => {
  const ids = await fila(app, shell, openTab, testServer, [RIUNIONE, CHAT, OSSERVATA, BLOCCATA]);
  for (const [i, nome, quanti] of [[0, 'riunione che suona', 2], [1, 'chat con le notifiche negate', 1], [2, 'osservata che suona', 3], [3, 'bloccata', 1]]) {
    const ico = await shell.locator(`.tab[data-id="${ids[i]}"] .favicon`).boundingBox();
    await shell.mouse.move(ico.x + 4, ico.y + 8);
    const s = await leggi(shell, ids[i]);
    const dove = `${nome}: ${JSON.stringify(s)}`;
    expect(s.segni.length, dove).toBe(quanti);
    expect(s.coperti, dove).toEqual([]);
    expect(s.sulSegno.every((x) => !x), dove).toBe(true);
    // L'osservata che suona ha tre segni: il nome può non bastare più alla X, che allora cede.
    if (i !== 2) {
      expect(s.x, dove).not.toBeNull();
      expect(Math.abs(s.x.right - s.nome.right), dove).toBeLessThanOrEqual(0.5);
      expect(s.sfuma, dove).toBe(true);
      await expect(shell.locator(`.tab[data-id="${ids[i]}"] .close`)).toHaveCSS('opacity', '1');
    }
    if (process.env.FILO_FOTO) await shell.screenshot({ path: `tests/.shots/croce-segni-${i}.png`, clip: { x: 0, y: 0, width: 1280, height: 60 } });
  }
});

test('un clic sul segno del microfono torna alla riunione, che resta aperta; la X la chiude ancora', async ({ app, shell, openTab, testServer }) => {
  const [riunione, chat] = await fila(app, shell, openTab, testServer, [RIUNIONE, CHAT]);
  for (const id of [riunione, chat]) {
    const tab = shell.locator(`.tab[data-id="${id}"]`);
    const segno = await tab.locator('.tab-permessi .segno:visible').first().boundingBox();
    await shell.mouse.move(segno.x + segno.width / 2, segno.y + segno.height / 2);
    await shell.mouse.down();
    await shell.mouse.up();
    await expect(tab).toHaveClass(/active/, { timeout: 5_000 });
    await expect(shell.locator('.tab')).toHaveCount(9);
  }
  // La riunione è di nuovo dietro (davanti c'è la chat).
  await shell.locator(`.tab[data-id="${riunione}"] .close`).click();
  await expect(shell.locator(`.tab[data-id="${riunione}"]`)).toHaveCount(0, { timeout: 5_000 });
  await expect(shell.locator('.tab')).toHaveCount(8);
});

// L'audio non rimisura la fila (#431.2): il ridisegno della sola scheda non deve riportare i segni che la misura aveva ridotto.
test('la riunione che da dietro comincia a suonare, si silenzia, tace o cambia colore tiene nome e X', async ({ app, shell, openTab, testServer }) => {
  const [id] = await fila(app, shell, openTab, testServer, [{ stato: {}, usati: ['audio', 'video'] }]);
  const tab = shell.locator(`.tab[data-id="${id}"]`);
  await expect(tab).toHaveClass(/segni-stretti/);
  const cambi = [
    [{ audible: true }, '.audio-ind', 1],
    [{ muted: true }, '.mute-ind', 1],
    [{ muted: false }, '.audio-ind', 1],
    [{ audible: false }, '.tab-alert', 0],
    [{ audible: true, identityColor: 'rgb(200, 40, 40)' }, '.audio-ind', 1],
  ];
  for (const [stato, segno, quanti] of cambi) {
    await shell.mouse.move(600, 400);
    await app.evaluate(({ BrowserWindow }, { id, stato }) => {
      const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
      Object.assign(t.tabs.find((x) => x.id === id), stato);
      t._broadcast();
    }, { id, stato });
    await expect(tab.locator(segno)).toHaveCount(quanti, { timeout: 5_000 });
    const ico = await tab.locator('.favicon').boundingBox();
    await shell.mouse.move(ico.x + 4, ico.y + 8);
    await dueFotogrammi(shell);
    const s = await leggi(shell, id);
    const dove = `${JSON.stringify(stato)}: ${JSON.stringify(s)}`;
    expect(s.x, dove).not.toBeNull();
    expect(Math.abs(s.x.right - s.nome.right), dove).toBeLessThanOrEqual(0.5);
    expect(s.coperti, dove).toEqual([]);
    await expect(tab.locator('.title'), dove).not.toHaveClass(/illeggibile/);
  }
});

test('a ogni larghezza la X o il lucchetto c\'è solo dove il nome la contiene, e non copre mai un segno', async ({ app, shell, openTab, testServer }) => {
  const paese = { proxy: { country: 'us', tier: null } };
  const casi = [RIUNIONE, CHAT, OSSERVATA, BLOCCATA, { ...CHAT, stato: paese }, { ...RIUNIONE, stato: { audible: true, ...paese } }, { stato: { audible: true } }];
  const ids = await fila(app, shell, openTab, testServer, casi);
  const vista = ids.slice(0, casi.length).map(() => 0);
  for (let w = 40; w <= 220; w += 3) {
    await shell.evaluate((w) => {
      let st = document.getElementById('larghezze-1688');
      if (!st) { st = document.createElement('style'); st.id = 'larghezze-1688'; document.head.appendChild(st); }
      st.textContent = `.tab{flex:0 0 ${w}px!important;min-width:${w}px!important;max-width:${w}px!important}`;
    }, w);
    await dueFotogrammi(shell);
    for (let i = 0; i < casi.length; i++) {
      const s = await leggi(shell, ids[i]);
      const dove = `caso ${i}, larga ${w}: ${JSON.stringify(s)}`;
      expect(s.coperti, dove).toEqual([]);
      const largoNome = s.nome ? s.nome.right - s.nome.left : 0;
      expect(!!s.x, dove).toBe(largoNome >= 17.5);
      if (!s.x) continue;
      vista[i]++;
      expect(s.x.left, dove).toBeGreaterThanOrEqual(s.nome.left - 0.5);
      expect(Math.abs(s.x.right - s.nome.right), dove).toBeLessThanOrEqual(0.5);
    }
  }
  expect(vista.every((n) => n > 20), JSON.stringify(vista)).toBe(true);
});

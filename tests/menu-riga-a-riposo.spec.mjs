// #3069 — il tasto destro a icone: largo quanto le icone, la riga del nome a riposo dice la cosa cliccata, la riga
// «sempre» o «solo al passaggio» senza spostare le icone, il «+» aperto si chiama «Meno», Copia per la cosa e Condividi
// per il suo indirizzo, niente pallino, «Chiedi a Filo» con la f del logo.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { statoDi } from './helpers/riquadri.mjs';
import { tastoDestro, rigaDelNome } from './helpers/menuLinguetta.mjs';
import { barraPage, comandaBarra } from './helpers/barra.mjs';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '.shots');
mkdirSync(SHOTS, { recursive: true });

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVQImWP8z8DwnwEJMDKgAQYGAH8IBAFwbpVFAAAAAElFTkSuQmCC', 'base64');
// Un audio vero di 65 secondi (silenzio, 8 kHz, 8 bit): la durata la legge il lettore.
function wav(secondi) {
  const dati = 8000 * secondi;
  const b = Buffer.alloc(44 + dati, 128);
  b.write('RIFF', 0); b.writeUInt32LE(36 + dati, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24);
  b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(dati, 40);
  return b;
}
const SITO = ({ img, audio, titolo = 'Come si fa il pane' }) => `<!doctype html><html><head><title>${titolo}</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;height:1600px">
  <p id="testo">Un paragrafo di prova da selezionare col mouse.</p>
  <p><a id="vai" href="https://www.esempio.it/blog/articolo">un collegamento</a></p>
  <img id="foto" src="${img}" width="160" height="90" alt="Un gatto">
  <p><a id="scheda" href="https://esempio.it/altra"><img id="copertina" src="${img}" width="160" height="90" alt=""></a></p>
  <label for="cerca">Cerca nel sito</label> <input id="cerca">
  <p><audio id="lezione" title="Lezione di pane" src="${audio}" controls preload="auto"></audio></p>
  <video id="film" width="900" height="500" style="background:#222;display:block"></video>
  <div id="vuoto" style="height:300px"></div>
  </body></html>`;

async function apri(openTab, testServer, opzioni = {}) {
  const img = testServer.asset(PNG, 'image/png');
  const audio = testServer.asset(wav(65), 'audio/wav');
  const page = await testServer.openReady(openTab, SITO({ img, audio, ...opzioni }));
  await page.waitForFunction(() => document.getElementById('lezione').readyState >= 1 && document.getElementById('foto').complete);
  return page;
}

// La riga del nome com'è adesso: testo, titolo (l'intero all'hover), se si vede e se è tagliata.
const riga = (menu) => menu.valuta(() => {
  const r = document.querySelector('.sn-menu:not(.sn-menu-sub) .sn-menu-nome');
  if (!r) return null;
  // A riposo si accorcia il titolo (la testa), non la riga intera.
  const testa = r.querySelector('.sn-menu-nome-testa') || r;
  return { testo: r.textContent, titolo: r.title, visibile: r.getClientRects().length > 0, tagliata: testa.scrollWidth > testa.clientWidth + 1 };
});

async function aRiposo(page, menu, sel, opzioni = {}) {
  await page.locator(sel).click({ button: 'right', ...opzioni });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  // Il puntatore fuori dalle icone: la riga dice quello che dice a riposo.
  const r = await riga(menu);
  await page.keyboard.press('Escape');
  await expect(menu.locator('.sn-menu-griglia')).toHaveCount(0, { timeout: 2000 }).catch(() => page.mouse.click(5, 300));
  return r;
}

test('a riposo la riga dice la cosa cliccata, in ogni contesto', async ({ openTab, testServer }) => {
  const page = await apri(openTab, testServer);
  const menu = menuDi(page);
  expect((await aRiposo(page, menu, '#lezione')).testo).toBe('Lezione di pane · 1:05');
  expect((await aRiposo(page, menu, '#film')).testo).toBe('Come si fa il pane');
  expect((await aRiposo(page, menu, '#vai')).testo).toBe('esempio.it/blog/articolo');
  expect((await aRiposo(page, menu, '#foto')).testo).toBe('Un gatto · 2 × 2');
  expect((await aRiposo(page, menu, '#copertina')).testo).toBe('2 × 2');
  expect((await aRiposo(page, menu, '#cerca')).testo).toBe('Cerca nel sito');
  expect((await aRiposo(page, menu, '#vuoto')).testo).toBe('Come si fa il pane');
  await page.locator('#testo').selectText();
  expect((await aRiposo(page, menu, '#testo')).testo).toBe('«Un paragrafo di prova da selezionare…» · 8 parole');
  // Più tenue di un nome detto da un'icona.
  await page.locator('#vai').click({ button: 'right' });
  await expect(menu.locator('.sn-menu-nome.sn-menu-nome-riposo')).toBeVisible();
  await page.keyboard.press('Escape');
});

test('un titolo lunghissimo si accorcia coi puntini, non allarga il menu, e si legge intero all\'hover', async ({ openTab, testServer }) => {
  const lungo = `${'Un titolo davvero lunghissimo, '.repeat(12)}fine`;
  const page = await apri(openTab, testServer, { titolo: lungo });
  const menu = menuDi(page);
  const largo = async () => {
    await page.locator('#film').click({ button: 'right' });
    await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
    const w = await menu.valuta(() => document.querySelector('.sn-menu:not(.sn-menu-sub)').getBoundingClientRect().width);
    const r = await riga(menu);
    await page.keyboard.press('Escape');
    return { w, r };
  };
  const conLungo = await largo();
  expect(conLungo.r.tagliata).toBe(true);
  expect(conLungo.r.titolo).toBe(lungo);
  expect(conLungo.w).toBeLessThanOrEqual(340);
  await page.evaluate(() => { document.title = 'Breve'; });
  const conBreve = await largo();
  expect(conBreve.r.testo).toBe('Breve');
  expect(Math.abs(conLungo.w - conBreve.w)).toBeLessThan(1);
});

test('il menu a icone è largo quanto le sue icone: margine a destra uguale a quello a sinistra', async ({ openTab, testServer }) => {
  const page = await apri(openTab, testServer);
  const menu = menuDi(page);
  await page.locator('#film').click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  await page.waitForTimeout(250);
  // Il menu dov'è disegnato (lo strato sopra la scheda, o la pagina): prima e dopo si confrontano da qui.
  await menu.principale.screenshot({ path: resolve(SHOTS, 'menu-3069-filmato-menu.png') });
  await menu.locator('.sn-menu-row:not(.sn-menu-altro) .sn-menu-row-overflow').click();
  await menu.principale.screenshot({ path: resolve(SHOTS, 'menu-3069-filmato-meno.png') });
  await menu.locator('.sn-menu-row:not(.sn-menu-altro) .sn-menu-row-overflow').click();
  const m = await menu.valuta(() => {
    const root = document.querySelector('.sn-menu:not(.sn-menu-sub)');
    const r = root.getBoundingClientRect();
    const b = [...root.querySelectorAll('.sn-menu-row:not(.sn-menu-altro) > .sn-menu-row-btn')].filter((x) => x.getClientRects().length)
      .map((x) => x.getBoundingClientRect());
    return { sinistra: Math.min(...b.map((x) => x.left)) - r.left, destra: r.right - Math.max(...b.map((x) => x.right)), colonne: new Set(b.map((x) => x.left)).size };
  });
  expect(m.colonne).toBeGreaterThanOrEqual(3);
  expect(Math.abs(m.sinistra - m.destra)).toBeLessThanOrEqual(1);
  // Ai lati delle icone solo il bordo del riquadro, non una striscia (#3069.1).
  expect(m.sinistra, JSON.stringify(m)).toBeLessThanOrEqual(12);
});

test('un titolo di tutti i giorni si accorcia, la durata e le dimensioni restano visibili', async ({ openTab, testServer }) => {
  const page = await apri(openTab, testServer);
  await page.evaluate(() => {
    document.getElementById('lezione').title = 'Pane fatto in casa senza impastare: la ricetta facile e veloce';
    document.getElementById('foto').alt = 'Un gatto rosso che dorme sul divano del soggiorno di casa';
  });
  const menu = menuDi(page);
  const coda = async (sel) => {
    await page.locator(sel).click({ button: 'right' });
    await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
    const r = await menu.valuta(() => {
      const riga = document.querySelector('.sn-menu:not(.sn-menu-sub) .sn-menu-nome');
      // La coda è il testo dopo il titolo accorciato: si misura dove finisce, dentro la riga.
      const c = riga.lastChild && riga.lastChild.nodeType === 3 ? riga.lastChild : null;
      const range = document.createRange();
      if (c) range.selectNodeContents(c);
      const cb = c ? range.getBoundingClientRect() : null;
      const destra = riga.getBoundingClientRect().left + riga.clientWidth - (parseFloat(getComputedStyle(riga).paddingRight) || 0);
      return { coda: c ? c.textContent : '', dentro: !!cb && cb.width > 0 && cb.right <= destra + 0.5, titolo: riga.title };
    });
    await page.keyboard.press('Escape');
    return r;
  };
  const audio = await coda('#lezione');
  expect(audio.coda).toBe(' · 1:05');
  expect(audio.dentro).toBe(true);
  expect(audio.titolo).toContain('la ricetta facile e veloce · 1:05');
  const foto = await coda('#foto');
  expect(foto.coda).toBe(' · 2 × 2');
  expect(foto.dentro).toBe(true);
});

test('una pagina senza titolo si dice col suo indirizzo, a riposo', async ({ openTab, testServer }) => {
  const page = await apri(openTab, testServer);
  await page.evaluate(() => { document.querySelector('title').remove(); });
  expect(await page.title()).toBe('');
  const menu = menuDi(page);
  const r = await aRiposo(page, menu, '#vuoto');
  expect(r.visibile).toBe(true);
  expect(r.testo).toBe(new URL(page.url()).host + new URL(page.url()).pathname.replace(/\/+$/, ''));
});

// La finestra (linguetta) segue le stesse regole delle pagine: lo stesso nome a riposo e la riga «solo al passaggio».
const nellaFinestra = (app, js) => app.evaluate(({ BrowserWindow }, js) => {
  const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('filo://shell/menu.html'));
  return m ? m.webContents.executeJavaScript(js) : null;
}, js);
const statoFinestra = async (app) => JSON.parse(await nellaFinestra(app, `JSON.stringify((() => {
  const n = document.querySelector('.nome'); const c = document.querySelector('.cella');
  return { nome: n ? n.textContent : null, alta: n ? n.getBoundingClientRect().height : 0, cella: c ? c.getBoundingClientRect().top : null };
})())`) || 'null');

test('linguetta: la scheda si chiama come dentro la pagina, e «solo al passaggio» non sposta le icone', async ({ app, shell, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><title>(3) Notizie del giorno</title><body style="height:900px"><p id="p">x</p></body>');
  const menu = menuDi(page);
  expect((await aRiposo(page, menu, '#p')).testo).toBe('Notizie del giorno');
  const id = await shell.evaluate(() => [...document.querySelectorAll('.tab')].find((t) => /Notizie/.test(t.textContent))?.getAttribute('data-id'));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await expect.poll(async () => (await rigaDelNome(app))?.testo, { timeout: 8000 }).toBe('Notizie del giorno');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith('filo://shell/menu.html') && w.isVisible())?.hide());

  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ menuIcone: { nome: 'passaggio' } }));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await expect.poll(async () => (await statoFinestra(app))?.cella ?? null, { timeout: 8000 }).not.toBeNull();
  await new Promise((r) => setTimeout(r, 300));
  const prima = await statoFinestra(app);
  expect(prima.alta).toBe(0);
  await rigaDelNome(app, 'Duplica');
  const durante = await statoFinestra(app);
  expect(durante.alta).toBeGreaterThan(0);
  expect(durante.nome).toMatch(/^Duplica/);
  expect(Math.abs(durante.cella - prima.cella)).toBeLessThan(0.5);
  // Fuori dalle icone la riga si richiude, e le icone restano dove sono.
  await nellaFinestra(app, `document.body.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); 1`);
  await expect.poll(async () => (await statoFinestra(app)).alta, { timeout: 3000 }).toBe(0);
  expect(Math.abs((await statoFinestra(app)).cella - prima.cella)).toBeLessThan(0.5);
});

test('«Chiedi a Filo» nella barra laterale dice la sua combinazione di tasti', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<!doctype html><title>Sito</title><body style="padding:40px"><h1>Un sito</h1></body>');
  await comandaBarra(app, 'clic');
  const barra = await barraPage(app);
  const icona = barra.locator('#nav .ico[data-id="help"]');
  await expect(icona).toBeAttached({ timeout: 8000 });
  await expect.poll(() => icona.getAttribute('data-sugg'), { timeout: 8000 }).toMatch(/^Chiedi a Filo \(.+\)$/);
});

// La stessa posizione, a meno di un frammento di pixel (la correzione dell'altezza della riga ha i decimali).
function fermo(a, b) {
  expect(Math.abs(a.x - b.x), JSON.stringify({ a, b })).toBeLessThan(0.5);
  expect(Math.abs(a.y - b.y), JSON.stringify({ a, b })).toBeLessThan(0.5);
}

// La prima icona prima e durante il passaggio, e quanto passa dal puntatore sull'icona al nome scritto.
async function passaggio(page, menu, sel) {
  await page.locator(sel).click({ button: 'right' });
  const prima = menu.locator('.sn-menu-row:not(.sn-menu-altro) .sn-menu-row-btn').first();
  await expect(prima).toBeVisible();
  await page.waitForTimeout(250);
  const daPrima = await prima.boundingBox();
  const rigaPrima = await riga(menu);
  await menu.valuta(() => {
    const nome = document.querySelector('.sn-menu:not(.sn-menu-sub) .sn-menu-nome');
    window.__t3069 = { entra: 0, scritto: 0 };
    document.addEventListener('mouseover', () => { if (!window.__t3069.entra) window.__t3069.entra = performance.now(); }, { capture: true, once: true });
    new MutationObserver(() => { if (window.__t3069.entra && !window.__t3069.scritto) window.__t3069.scritto = performance.now(); })
      .observe(nome, { childList: true, characterData: true, subtree: true, attributes: true });
  });
  const m = menu.mouse;
  await m.move(daPrima.x + daPrima.width / 2, daPrima.y + daPrima.height / 2);
  await expect(menu.locator('.sn-menu:not(.sn-menu-sub) .sn-menu-nome:not(.sn-menu-nome-riposo)')).toBeVisible();
  const daDurante = await prima.boundingBox();
  const rigaDurante = await riga(menu);
  const ms = await menu.valuta(() => window.__t3069.scritto - window.__t3069.entra);
  // Fuori dalle icone, dentro la pagina.
  await m.move(5, 5);
  await page.waitForTimeout(300);
  const daDopo = await prima.boundingBox();
  const rigaDopo = await riga(menu);
  await page.keyboard.press('Escape');
  return { daPrima, daDurante, daDopo, rigaPrima, rigaDurante, rigaDopo, ms };
}

test('riga del nome sempre o solo al passaggio: le icone non si spostano, e il nome arriva subito', async ({ app, openTab, testServer }) => {
  const page = await apri(openTab, testServer);
  const menu = menuDi(page);
  const sempre = await passaggio(page, menu, '#film');
  expect(sempre.rigaPrima.visibile).toBe(true);
  expect(sempre.rigaDurante.testo).toMatch(/^Riproduci · il filmato · K/);
  fermo(sempre.daDurante, sempre.daPrima);
  expect(sempre.rigaDopo.testo).toBe('Come si fa il pane');
  expect(sempre.ms).toBeLessThan(50);

  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ menuIcone: { nome: 'passaggio' } }));
  await expect.poll(async () => {
    await page.locator('#film').click({ button: 'right' });
    await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
    const r = await riga(menu);
    await page.keyboard.press('Escape');
    return r.visibile;
  }).toBe(false);
  const solo = await passaggio(page, menu, '#film');
  expect(solo.rigaPrima.visibile).toBe(false);
  expect(solo.rigaDurante.visibile).toBe(true);
  expect(solo.rigaDurante.testo).toMatch(/^Riproduci · il filmato · K/);
  fermo(solo.daDurante, solo.daPrima);
  expect(solo.rigaDopo.visibile).toBe(false);
  fermo(solo.daDopo, solo.daPrima);
  expect(solo.ms).toBeLessThan(50);
  test.info().annotations.push({ type: 'tempo', description: `dal puntatore al nome: sempre ${sempre.ms.toFixed(1)} ms, al passaggio ${solo.ms.toFixed(1)} ms` });

  // In cima alla pagina, sopra non c'è posto per la riga: il menu nasce più in basso quanto basta.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.mouse.click(600, 2, { button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  const prima = menu.locator('.sn-menu-row:not(.sn-menu-altro) .sn-menu-row-btn').first();
  // Finita l'entrata (sale di 2 px in 100 ms): si misura il menu fermo.
  await page.waitForTimeout(250);
  const b = await prima.boundingBox();
  await menu.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await expect(menu.locator('.sn-menu:not(.sn-menu-sub) .sn-menu-nome')).toBeVisible();
  const top = await menu.valuta(() => document.querySelector('.sn-menu:not(.sn-menu-sub)').getBoundingClientRect().top);
  expect(top).toBeGreaterThanOrEqual(0);
  fermo(await prima.boundingBox(), b);
  await menu.principale.screenshot({ path: resolve(SHOTS, 'menu-3069-al-passaggio.png') });
  await page.keyboard.press('Escape');
});

test('Preferenze: la riga del nome si sceglie lì, e la scelta arriva alle impostazioni', async ({ openTab }) => {
  const pref = await openTab('filo://preferences/preferences.html');
  const scelta = pref.locator('#menuIconeNome');
  await expect(scelta).toBeAttached();
  await expect(scelta).toHaveValue('sempre');
  await scelta.evaluate((el) => { el.closest('details')?.setAttribute('open', ''); el.scrollIntoView(); });
  await scelta.selectOption('passaggio');
  await expect.poll(() => pref.evaluate(async () => (await chrome.runtime.sendMessage({ type: 'get_settings' })).settings?.menuIcone?.nome))
    .toBe('passaggio');
});

test('il «+» aperto si chiama «Meno», e nessuna icona porta il pallino', async ({ openTab, testServer }) => {
  const page = await apri(openTab, testServer);
  const menu = menuDi(page);
  await page.locator('#copertina').click({ button: 'right' });
  const piu = menu.locator('.sn-menu-row:not(.sn-menu-altro) .sn-menu-row-overflow');
  await expect(piu).toHaveAttribute('aria-label', 'Altro…');
  await piu.click();
  await expect(piu).toHaveAttribute('aria-label', 'Meno');
  await expect(menu.locator('.sn-menu-nome')).toHaveText('Meno');
  const segni = await menu.valuta(() => [...document.querySelectorAll('.sn-menu-griglia .sn-menu-row-btn')]
    .filter((b) => !['none', 'normal', ''].includes(getComputedStyle(b, '::after').content)).map((b) => b.getAttribute('aria-label')));
  expect(segni).toEqual([]);
  // Le altre azioni restano nel tasto destro dell'icona: sull'immagine in un collegamento, l'indirizzo dell'immagine.
  await menu.locator('.sn-menu-griglia [data-sn-verbo="share"]').click({ button: 'right' });
  await expect(menu.locator('.sn-menu-sub .sn-menu-item', { hasText: 'Condividi l\'indirizzo dell\'immagine' })).toBeVisible();
  await page.keyboard.press('Escape');
});

const verbiDi = (menu) => menu.valuta(() => [...document.querySelectorAll('.sn-menu:not(.sn-menu-sub) .sn-menu-griglia .sn-menu-row-btn[data-sn-verbo]')]
  .map((b) => b.dataset.snVerbo));

test('Copia è la cosa stessa, Condividi il suo indirizzo: filmato, collegamento, immagine', async ({ app, openTab, testServer }) => {
  const page = await apri(openTab, testServer);
  const menu = menuDi(page);
  const appunti = () => app.evaluate(({ clipboard }) => clipboard.readText());
  const avviso = (testo) => expect.poll(async () => (await statoDi(app, page, '.sn-toast'))?.testo || '', { timeout: 8000 }).toContain(testo);

  // Filmato: l'aeroplanino nella fila, nessun foglio. Senza un file con un indirizzo, la pagina dove lo si guarda.
  await page.locator('#film').click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  let v = await verbiDi(menu);
  expect(v).toContain('share');
  expect(v).not.toContain('copy');
  await app.evaluate(({ clipboard }) => clipboard.writeText('prima'));
  await menu.locator('.sn-menu-row:not(.sn-menu-altro) [data-sn-verbo="share"]').click();
  await expect.poll(appunti, { timeout: 8000 }).toBe(page.url());
  await avviso('Copiato negli appunti');

  // Collegamento: solo l'aeroplanino.
  await page.locator('#vai').click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  v = await verbiDi(menu);
  expect(v).toContain('share');
  expect(v).not.toContain('copy');
  await app.evaluate(({ clipboard }) => clipboard.writeText('prima'));
  await menu.locator('.sn-menu-griglia [data-sn-verbo="share"]').click();
  await expect.poll(appunti, { timeout: 8000 }).toBe('https://www.esempio.it/blog/articolo');

  // Immagine: i due fogli copiano l'immagine; il suo indirizzo sta nell'aeroplanino.
  await page.locator('#foto').click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  const fogli = menu.locator('.sn-menu-row:not(.sn-menu-altro) [data-sn-verbo="copy"]');
  await expect(fogli).toHaveAttribute('aria-label', 'Copia immagine');
  expect(await fogli.getAttribute('data-sn-varianti')).toBeNull();
  await menu.locator('.sn-menu-row:not(.sn-menu-altro) .sn-menu-row-overflow').click();
  await app.evaluate(({ clipboard }) => clipboard.writeText('prima'));
  await menu.locator('.sn-menu-altro [data-sn-verbo="share"]').click();
  await expect.poll(appunti, { timeout: 8000 }).toMatch(/^http:\/\/.+/);
  expect(await appunti()).toBe(await page.locator('#foto').evaluate((el) => el.currentSrc || el.src));
});

test('«Chiedi a Filo» ha la f del logo e apre lo stesso Aiuto di prima', async ({ app, openTab, testServer }) => {
  const page = await apri(openTab, testServer);
  const menu = menuDi(page);
  await page.locator('#vuoto').click({ button: 'right' });
  const chiedi = menu.locator('.sn-menu-griglia [data-sn-verbo="help"]');
  await expect(chiedi).toHaveAttribute('aria-label', 'Chiedi a Filo');
  // Il tratto della f del logo (src/shared/icons.js, filoLogo); il fumetto col «?» non c'è.
  expect(await chiedi.locator('svg').innerHTML()).toContain('M14.6 5.4c-1.2-1-3-.6-3.6 1.3');
  expect(await chiedi.locator('svg').innerHTML()).not.toContain('M9.2 9.3a2.8 2.8 0 0 1 5.4 1');
  await chiedi.click();
  await expect.poll(async () => !!(await statoDi(app, page, '.sn-sidebar'))?.visibile, { timeout: 8000 }).toBe(true);
});

test('su un\'immagine «Chiedi a Filo» senza l\'immagine sta nel menu dell\'icona e apre l\'Aiuto', async ({ app, openTab, testServer }) => {
  const page = await apri(openTab, testServer);
  const menu = menuDi(page);
  await page.locator('#foto').click({ button: 'right' });
  const chiedi = menu.locator('.sn-menu-row:not(.sn-menu-altro) [data-sn-verbo="help"]');
  await expect(chiedi).toBeVisible();
  await chiedi.click({ button: 'right' });
  const senza = menu.locator('.sn-menu-sub .sn-menu-item', { hasText: 'Chiedi a Filo senza l\'immagine' });
  await expect(senza).toBeVisible();
  await senza.click();
  await expect.poll(async () => !!(await statoDi(app, page, '.sn-sidebar'))?.visibile, { timeout: 8000 }).toBe(true);
});

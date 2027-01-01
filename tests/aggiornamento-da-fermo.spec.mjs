// #4296 — Filo si chiude per aggiornarsi da solo e si riapre com'era. Due avvii veri con gli stessi dati: il primo passa
// dal motore vero fino alla chiusura (l'installatore è finto), il secondo parte con `--updated`, come lo riapre quello.

import { test, expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { home, modelloFinto, chiedi } from './helpers/chatFinta.mjs';
import { clickConfirm } from './helpers/confirm.mjs';
import { premiNellaBarra } from './helpers/barra.mjs';
import { batti, tastieraAllaPagina } from './helpers/barraIndirizzo.mjs';
import { paginaDellAiuto } from './helpers/riquadri.mjs';
import { unGiornoDopo } from './helpers/unGiornoDopo.mjs';
import { chatAccanto, accantoAperta } from './helpers/chatAccanto.mjs';
import { pdfConModulo } from './helpers/pdfConModulo.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = join(ROOT, 'tests', '.shots');

const lancia = (dati, inPiu = []) => electron.launch({
  args: [...argomentiScala, '.', ...inPiu], cwd: ROOT, env: { ...process.env, FILO_USER_DATA: dati, NODE_ENV: 'test' },
});
const com_e = (app) => app.evaluate(({ BrowserWindow }) => {
  const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
  const t = win._filoTabs;
  const { x, y, width, height } = win.getNormalBounds();
  return { finestra: { x, y, width, height }, schede: t.tabs.map((s) => s.url), mute: t.tabs.filter((s) => s.muted).map((s) => s.url), davanti: t.tabs.find((s) => s.id === t.activeId)?.url };
});
// Cosa fermerebbe Filo adesso, con la scheda da cui viene; fuori lo schermo, la batteria e i modelli di questa macchina.
const impedimento = (app) => app.evaluate(async ({ BrowserWindow }, f) => {
  const M = process.mainModule.require(f);
  const r = await M.impedimento({ ...M.FONTI, schermoIntero: async () => false, batteria: async () => null, modelli: () => false }, { ultimo: true });
  if (!r) return null;
  const t = r.scheda && BrowserWindow.getAllWindows().flatMap((w) => w._filoTabs?.tabs || []).find((s) => s.id === r.scheda.id);
  return t ? `${r.codice} ${t.url}` : r.codice;
}, join(ROOT, 'src', 'main', 'impedimentiAggiornamento.js'));
const chiudi = (app, url) => app.evaluate(({ BrowserWindow }, x) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  t.closeTab(t.tabs.find((s) => s.url === x).id);
}, url);
const attiva = (app, url) => app.evaluate(({ BrowserWindow }, x) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  t.activate(t.tabs.find((s) => s.url === x).id);
}, url);
// Le schede dei siti il cui indirizzo comincia così: una pagina può averlo allungato da sé.
const chiudiDa = (app, inizio) => app.evaluate(({ BrowserWindow }, x) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  for (const s of [...t.tabs]) if (!s.isInternal && s.url.startsWith(x)) t.closeTab(s.id);
}, inizio);
async function pagina(app, url) {
  let p = null;
  await expect.poll(() => { p = app.windows().find((w) => w.url() === url) || null; return !!p; }, { timeout: 20_000 }).toBe(true);
  return p;
}

test('si chiude e si riapre com\'era: schede, silenzio, scheda davanti, scorrimento, finestra; la riga nel filo lo dice', async ({ testServer }) => {
  const dati = cartellaTemporanea('filo-da-fermo-');
  const lunga = testServer.html('<title>Lunga</title><div style="height:120000px">alto</div><p id="fondo">fondo</p>');
  // Qui scorre un riquadro, non la pagina: come nella posta o in una chat.
  const altra = testServer.html('<title>Altra</title><body style="margin:0"><div id="s" style="height:100vh;overflow:auto"><div style="height:9000px">alto</div>fine</div>');
  const terza = testServer.html('<title>Terza</title><p>ciao</p>');
  let app = await lancia(dati);
  try {
    const shell = await primaFinestra(app);
    // L'ordine non è quello in cui sono nate, e davanti non c'è né la prima né l'ultima.
    for (const u of [lunga, altra, terza]) {
      await shell.evaluate((x) => window.filoShell.tabs.open(x), u);
      await pagina(app, u);
    }
    await attiva(app, altra);
    const pa = await pagina(app, altra);
    await pa.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
    await pa.mouse.move(300, 300);
    await pa.mouse.wheel(0, 4000);
    await expect.poll(() => pa.evaluate(() => window.s.scrollTop)).toBe(4000);
    await app.evaluate(({ BrowserWindow }, { lunga, altra, terza }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
      const t = win._filoTabs;
      const id = (u) => t.tabs.find((s) => s.url === u).id;
      t.moveTab(id(terza), 0);
      t.activate(id(lunga));
      t.toggleMute(id(altra));
      win.setBounds({ x: 60, y: 40, width: 1000, height: 700 });
    }, { lunga, altra, terza });
    const pl = await pagina(app, lunga);
    await pl.evaluate(() => window.scrollTo(0, 50_600));
    await expect.poll(() => app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((s) => s.url === u).scrollPct, lunga)).toBeGreaterThan(40);
    const prima = await com_e(app);

    const t0 = Date.now();
    const segnato = await app.evaluate(async (_e, f) => {
      // Fin qui girava la versione di prima.
      await globalThis.SN_STORAGE.setRaw(globalThis.SN_CONST.STORAGE_KEYS.ULTIMO_AGGIORNAMENTO, { versione: '0.0.1' });
      const ok = await process.mainModule.require(f).chiudiBene(process.mainModule.require('electron').app.getVersion());
      return ok;
    }, join(ROOT, 'src', 'main', 'chiusuraPerAggiornare.js'));
    expect(segnato).toBe(true);
    await chiudiApp(app);

    app = await lancia(dati, ['--updated']);
    await primaFinestra(app);
    await expect.poll(async () => (await com_e(app)).davanti, { timeout: 20_000 }).toBe(lunga);
    const dopo = await com_e(app);
    console.log(`chiusura e riapertura, senza l'installazione: ${Date.now() - t0} ms`);
    expect(dopo).toEqual(prima);
    const rl = await pagina(app, lunga);
    const lontano = (p, leggi, da) => expect.poll(async () => Math.abs(await p.evaluate(leggi) - da), { timeout: 15_000, message: 'pixel dal punto di prima' }).toBeLessThan(100);
    await lontano(rl, () => window.scrollY, 50_600);
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.isFocused())), 'ha rubato il fuoco').toBe(false);

    // Il punto delle altre torna quando si riaprono.
    await attiva(app, altra);
    await lontano(await pagina(app, altra), () => window.s?.scrollTop || 0, 4000);

    // Nel filo della home resta detto, con la porta alle novità.
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab('filo://dashboard/dashboard.html'));
    let casa = null;
    await expect.poll(() => { casa = app.windows().filter((w) => w.url().startsWith('filo://dashboard/')).at(-1); return !!casa; }).toBe(true);
    const riga = casa.locator('.dash-aggiornato');
    await expect(riga).toContainText('si è aggiornato', { timeout: 15_000 });
    mkdirSync(SHOTS, { recursive: true });
    await casa.screenshot({ path: join(SHOTS, 'aggiornamento-da-fermo-filo.png') });
  } finally {
    await chiudiApp(app);
  }
});

test('un testo scritto o cambiato e non mandato ferma l\'aggiornamento, anche dove il sito ne aveva già uno; riportato a com\'era no', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const EDITOR = (dentro) => `<div class="x" contenteditable style="width:400px;height:60px">${dentro}</div>`;
  const aggiungi = (testo) => async (p) => { await p.locator('.x').last().click(); await p.keyboard.press('ControlOrMeta+End'); await p.keyboard.type(testo); };
  const grassetto = async (p) => { await p.locator('.x').click(); await p.keyboard.press('ControlOrMeta+a'); await p.keyboard.press('ControlOrMeta+b'); };
  const persi = [];
  for (const [cosa, html, gesto] of [
    ['campo vuoto', '<textarea class="x"></textarea>', aggiungi('una lettera a metà')],
    ['annuncio da correggere', '<form><input class="x" value="Vendo bici"><button>Salva</button></form>', aggiungi(' da corsa')],
    ['articolo da correggere', '<form><textarea class="x">Il testo già pubblicato.</textarea><button>Salva</button></form>', aggiungi(' E una frase.')],
    ['commento da correggere', EDITOR('<p>Il commento di ieri.</p>'), aggiungi(' E una frase.')],
    ['campo riempito dal sito dopo l\'apertura', '<input class="x"><script>setTimeout(()=>{document.querySelector(".x").value="Vendo bici"},300)</script>',
      async (p) => { await expect(p.locator('.x')).toHaveValue('Vendo bici'); await aggiungi(' da corsa')(p); }],
    ['due editor uguali', EDITOR('') + EDITOR(''), aggiungi('solo nel secondo, a mano')],
    ['grassetto su un testo che c\'era', EDITOR('<p>Il commento di ieri.</p>'), grassetto],
  ]) {
    const p = await testServer.openReady(openTab, `<title>Testo</title>${html}`);
    const prima = await impedimento(app);
    await gesto(p);
    await p.waitForTimeout(1500);
    const dopo = await impedimento(app);
    if (prima !== null || dopo !== `testo ${p.url()}`) persi.push(`${cosa}: ${prima}, ${dopo}`);
    await chiudi(app, p.url());
  }
  expect(persi, 'si perdono, aggiornando').toEqual([]);

  const ripensato = await testServer.openReady(openTab, '<title>Ripensato</title><form><input class="x" value="Vendo bici"></form>');
  await aggiungi(' blu')(ripensato);
  await expect.poll(() => impedimento(app)).toBe(`testo ${ripensato.url()}`);
  for (let i = 0; i < 4; i++) await ripensato.keyboard.press('Backspace');
  await expect.poll(() => impedimento(app), { timeout: 10_000 }).toBe(null);
  const modulo = await testServer.openReady(openTab, `<title>Modulo PA</title><form><input id="nome" name="nome"><input id="pin" type="password" name="pin">
    <select id="comune"><option>Scegli</option><option>Roma</option></select><label><input type="radio" name="r" id="r1">Residente</label></form>`);
  await modulo.locator('#nome').fill('Maria');
  await modulo.locator('#comune').selectOption('Roma');
  await modulo.locator('#r1').check();
  await modulo.locator('#pin').fill('12345');
  await expect.poll(() => impedimento(app), { timeout: 10_000 }).toBe(`testo ${modulo.url()}`);
});

// Una cosa per pagina, lasciata a metà coi gesti di chi la usa: riaprendo Filo nessuna tornerebbe.
const MODULO = (campo) => `<title>Modulo</title><form>${campo}<button id="invia">Invia</button></form>`;
const freccia = (quante) => async (p) => { await p.locator('#x').focus(); for (let i = 0; i < quante; i++) await p.keyboard.press('ArrowDown'); };
const clic = (p) => p.locator('#x').click();
const trascina = (dx, dy) => async (p) => {
  const b = await p.locator('#x').boundingBox();
  await p.mouse.move(b.x + 10, b.y + 8);
  await p.mouse.down();
  await p.mouse.move(b.x + 10 + dx, b.y + 8 + dy, { steps: 8 });
  await p.mouse.up();
};
const SCELTE = [
  ['una data', MODULO('<input type="date" id="x">'), async (p) => { await p.locator('#x').focus(); await p.keyboard.type('02031990'); }],
  ['una sola voce di una tendina', MODULO('<select id="x"><option>Scegli<option>Roma</select>'), freccia(1)],
  ['una sola spunta', MODULO('<label id="x"><input type="checkbox" style="display:none">Accetto</label>'), clic],
  ['un pallino fuori da un modulo', '<title>Quiz</title><input type="radio" name="r"><input type="radio" name="r" id="x">', clic],
  ['una risposta disegnata dalla pagina', '<title>Quiz</title><div id="x" role="radio" aria-checked="false" tabindex="0" onclick="this.setAttribute(\'aria-checked\',\'true\')">Roma</div>', clic],
  ['un cursore', MODULO('<input type="range" id="x" value="50">'), freccia(5)],
  ['un file scelto', MODULO('<input type="file" id="x">'), (p) => p.locator('#x').setInputFiles({ name: 'cv.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') })],
  ['la risposta di un passo prima', MODULO('<select id="x"><option>Scegli<option>Roma</select><button type="button" id="poi" onclick="this.form.innerHTML=\'<p>Passo due</p>\'">Avanti</button>'),
    async (p) => { await freccia(1)(p); await p.locator('#poi').click(); }],
  ['un lavoro che la pagina dice non salvato', '<title>Disegno</title><div id="x">Disegna</div><script>x.onclick=()=>{onbeforeunload=()=>"Perderai il disegno"}</script>', clic, 'non-salvato'],
  // Ciò che la pagina tiene per sé, in un comando disegnato da lei.
  ['data presa dal calendario della pagina', MODULO('<input id="d" readonly><b id="x">12</b><script>x.onclick=()=>{d.value="12/03/1990"}</script>'), clic],
  ['quantità cambiata col «+»', MODULO('<input type="number" id="n" value="1"><button type="button" id="x">+</button><script>x.onclick=()=>{n.value=+n.value+1}</script>'), clic],
  ['risposta disegnata come pulsante', '<h1>Quali sintomi hai?</h1><button id="x" aria-pressed="false" onclick="this.setAttribute(\'aria-pressed\',\'true\')">Febbre</button>', clic],
  ['riquadro scelto in un modulo', MODULO('<div id="x" onclick="this.classList.add(\'scelto\')">Pro</div>'), clic],
  ['quiz a passi', '<h1 id="q">Domanda 1</h1><button id="x" onclick="q.textContent=\'Domanda 2\'">Roma</button>', clic],
  ['firma', MODULO('<canvas id="x" width="300" height="100"></canvas>'), trascina(100, 40)],
  ['elenco riordinato trascinando', '<ul id="l"><li id="x">a<li>b</ul><script>x.onpointerdown=()=>{onpointerup=()=>l.append(x)}</script>', trascina(0, 30)],
];

// I pezzi che i siti si costruiscono da sé, e un'immagine o un allegato che non passa da un campo.
const COMPONENTE = (modo, dentro) => `<div id="h"></div><script>h.attachShadow({mode:'${modo}'}).innerHTML='${dentro}'</script>`;
const TENDINA = (scelta) => `<button type="button" id="c" role="combobox" aria-haspopup="listbox" aria-expanded="false">Scegli</button><div id="m"></div>
  <script>c.onclick=()=>{m.innerHTML='<ul role="listbox"><li role="option" id="x">Roma</ul>';m.querySelector('#x').onclick=()=>{c.textContent='Roma';m.innerHTML='';${scelta}}}</script>`;
const scegliRoma = async (p) => { await p.locator('#c').click(); await p.locator('#x').click(); };
const incolla = async (p, app) => {
  await app.evaluate(({ clipboard, ClipboardItem, nativeImage }) => {
    const png = nativeImage.createFromBitmap(Buffer.alloc(40 * 40 * 4, 120), { width: 40, height: 40 }).toPNG();
    return clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);
  });
  await p.locator('#x').click();
  await p.keyboard.press(process.platform === 'darwin' ? 'Meta+v' : 'Control+v');
  await expect(p.locator('img, li')).toHaveCount(1);
};
const premi = (...tasti) => async (p) => { await p.locator('#x').focus(); for (const t of tasti) await p.keyboard.press(t); };
const ELENCO = '<ul id="l"><li>a<li>b</ul>';
const post = (corpo) => `await fetch(location.href,{method:'POST',body:JSON.stringify(${corpo})})`;
const scrivi = async (p) => { await p.locator('#u').click(); await p.keyboard.type('un messaggio abbastanza lungo scritto a mano'); };
const manda = (p) => p.locator('#b').click();
// Il modello finto: «perderebbe qualcosa» solo nella pagina che si chiama Quiz. Tiene ciò che gli è stato chiesto.
const conModello = (app) => app.evaluate(async () => {
  await globalThis.SN_STORAGE.updateSettings({
    useDefaultModels: false, apiKeys: { openrouter: 'test-key', tavily: '' },
    models: { ...globalThis.SN_TEST_MODELS.models }, modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
  });
  globalThis.__chiesto = [];
  globalThis.SN_PROVIDERS.completeWithFallback = async ({ messages }) => {
    const testo = JSON.stringify(messages);
    if (/sta per chiudersi da solo/.test(testo)) globalThis.__chiesto.push(testo);
    return { text: `{"perde": ${/Titolo: Quiz/.test(testo)}}`, provider: 'openrouter', model: 'finto', usage: {} };
  };
});
const chiesto = (app) => app.evaluate(() => globalThis.__chiesto);

test('ferma l\'aggiornamento ciò che l\'utente ha scelto o fatto in una pagina, qualunque sia il comando: senza il modello Filo aspetta', async ({ app, openTab, testServer }) => {
  test.setTimeout(240_000);
  const persi = [];
  for (const [cosa, html, gesto, codice = 'testo'] of [
    ...SCELTE,
    ['tendina in un componente', COMPONENTE('open', '<select id="x"><option>Scegli<option>Roma</select>'), freccia(1)],
    ['spunta in un componente chiuso', COMPONENTE('closed', '<input type="checkbox" style="width:40px;height:40px">'), (p) => p.locator('#h').click({ position: { x: 20, y: 20 } })],
    ['tendina disegnata', `<form>${TENDINA('')}</form>`, scegliRoma],
    ['suggerimento scelto con Invio', `<form><input role="combobox" id="x" name="comune"></form><script>x.oninput=()=>x.setAttribute('aria-activedescendant','o1');
      x.onkeydown=(e)=>{if(e.key==='Enter'){e.preventDefault();x.value='Roma (RM)'}}</script>`, premi('R', 'Enter')],
    ['interruttore disegnato', '<button role="switch" aria-checked="false" id="x" onclick="this.setAttribute(\'aria-checked\',\'true\')">Consenso</button>', clic],
    ['spunta disegnata, con la barra spaziatrice', '<div role="checkbox" aria-checked="false" tabindex="0" id="x" onkeydown="this.setAttribute(\'aria-checked\',\'true\')">Accetto</div>', premi(' ')],
    ['stelle', '<form><input type="hidden" name="voto" id="v"><button type="button" id="x" onclick="v.value=4">★</button></form>', clic],
    ['immagine incollata in un editor', '<div id="x" contenteditable style="width:300px;height:100px"></div>', incolla],
    ['allegato incollato', `<form><div id="x" tabindex="0" style="width:300px;height:100px">Incolla qui</div>${ELENCO.replace(/<li>./g, '')}</form>
      <script>addEventListener('paste',(e)=>{for(const f of e.clipboardData.files)l.innerHTML+='<li>'+f.name})</script>`, incolla],
    ['allegato preso da un campo che si svuota', `<form><input type="file" id="x"><ul id="l"></ul></form><script>x.onchange=()=>{l.innerHTML='<li>cv';x.value=''}</script>`,
      (p) => p.locator('#x').setInputFiles({ name: 'cv.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') })],
    ['scelta in una pagina che manda statistiche', MODULO(`<select id="x"><option>Scegli<option>Roma</select><script>onchange=async()=>{${post('{}')}}</script>`), freccia(1)],
    ['partita giocata con le frecce', '<p id="x">0</p><script>onkeydown=(e)=>{e.preventDefault();x.textContent=+x.textContent+2}</script>', (p) => p.keyboard.press('ArrowDown')],
    ['partita disegnata', '<canvas width="300" height="100"></canvas><script>onkeydown=(e)=>e.preventDefault()</script>', (p) => p.keyboard.press('ArrowDown')],
  ]) {
    const p = await testServer.openReady(openTab, `<title>Modulo</title>${html}`);
    const prima = await impedimento(app);
    await gesto(p, app);
    await p.waitForTimeout(200);
    const dopo = await impedimento(app);
    if (prima !== null || dopo !== `${codice} ${p.url()}`) persi.push(`${cosa}: ${prima}, ${dopo}`);
    await chiudi(app, p.url());
  }
  expect(persi, 'si perdono, aggiornando').toEqual([]);
});

test('su un sito giudica il modello: un comando della pagina (ordine, filtro, tema, lingua, una domanda aperta) non ferma l\'aggiornamento, un quiz sì', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await conModello(app);
  const fermi = [];
  const quiz = '<h1 id="q">Domanda 1</h1><button id="x" onclick="q.textContent=\'Domanda 2\'">Roma</button>';
  const p = await testServer.openReady(openTab, `<title>Quiz</title>${quiz}`, { pubblico: true });
  await p.locator('#x').click();
  await expect.poll(() => impedimento(app)).toBe(`testo ${p.url()}`);
  const domande = await chiesto(app);
  expect(domande.join('\n')).toContain('Roma');
  // Una pagina che manda dati da sola: senza un gesto nuovo la domanda non si ripete, o per ore basterebbe un «no» sbagliato.
  await p.evaluate(async () => { await fetch(location.href, { method: 'POST', body: '{}' }); });
  expect(await impedimento(app)).toBe(`testo ${p.url()}`);
  expect((await chiesto(app)).length, 'stessa domanda, rifatta').toBe(domande.length);
  await chiudi(app, p.url());
  // Una pagina della rete di casa non va al modello: Filo aspetta.
  const casa = await testServer.openReady(openTab, `<title>Router</title>${quiz}`);
  await casa.locator('#x').click();
  await expect.poll(() => impedimento(app)).toBe(`testo ${casa.url()}`);
  expect(await app.evaluate(() => globalThis.__chiesto.some((t) => /Router/.test(t)))).toBe(false);
  await chiudi(app, casa.url());

  for (const [cosa, html, gesto] of [
    ['volume di un lettore', '<input type="range" id="x" value="50">', freccia(1)],
    ['ordina per', `<select id="x"><option>Consigliati<option>Prezzo</select>${ELENCO}<script>x.onchange=()=>{history.replaceState(null,'','?sort=prezzo')}</script>`, freccia(1)],
    ['filtro lento', `<form><input type="checkbox" name="d" id="x"></form>${ELENCO}<script>x.onchange=()=>setTimeout(()=>{l.innerHTML='<li>c'},1000)</script>`, clic],
    ['ordina con una tendina disegnata', `${ELENCO}${TENDINA('l.innerHTML=\'<li>c<li>d\'')}`, scegliRoma],
    ['tema scuro', '<button role="switch" aria-checked="false" id="x" onclick="this.setAttribute(\'aria-checked\',\'true\');document.body.className=\'dark\'">Scuro</button>', clic],
    ['lingua', '<select id="x"><option>Italiano<option>English</select><script>x.onchange=()=>{document.documentElement.lang="en"}</script>', freccia(1)],
    ['domanda frequente', '<style>.r{display:none}#n:checked~.r{display:block}</style><div><input type="checkbox" id="n" style="position:absolute;opacity:0"><label id="x" for="n">Domanda?</label><p class="r">Risposta</div>', clic],
    ['indice di una guida', '<nav><input type="checkbox" id="n" style="position:absolute;opacity:0"><label id="x" for="n">Guida</label></nav>', clic],
    ['filtro lasciato in un\'altra schermata', `<div id="q"><select id="x"><option>Tutti<option>Roma</select><button id="b">Apri</button></div><script>b.onclick=()=>{location.hash='#/altra';q.innerHTML='<p>Altra'}</script>`,
      async (p) => { await freccia(1)(p); await p.locator('#b').click(); }],
    ['messaggio mandato, il modulo resta', `<form id="f"><textarea id="u"></textarea><button id="b">Invia</button></form><p id="o"></p><script>f.onsubmit=async(e)=>{e.preventDefault();${post('[u.value]')};o.textContent='Inviato'}</script>`,
      async (p) => { await scrivi(p); await manda(p); }],
    ['impostazione salvata, il modulo resta', `<form id="f"><select id="x"><option>a<option>b</select><button id="b">Salva</button></form><p id="o"></p><script>f.onsubmit=async(e)=>{e.preventDefault();${post('[x.value]')};o.textContent='Salvato'}</script>`,
      async (p) => { await freccia(1)(p); await manda(p); }],
  ]) {
    const s = await testServer.openReady(openTab, `<title>Sito</title>${html}`, { pubblico: true });
    const url = s.url();
    await gesto(s);
    await s.waitForTimeout(1200);
    const i = await impedimento(app);
    if (i !== null) fermi.push(`${cosa}: ${i}`);
    await chiudiDa(app, url);
  }
  expect(fermi, 'aspettano un comando della pagina').toEqual([]);
  expect((await chiesto(app)).at(-1), 'il modello sa che il salvataggio è arrivato').toContain('invio riuscito');
  expect((await chiesto(app)).join('\n'), 'al modello va ciò che l\'utente ha fatto, non ciò che ha scritto').not.toContain('scritto a mano');
});

test.describe('un riquadro di un altro sito dentro la pagina', () => {
  test.use({ hostInPiu: ['telematici.agenziaentrate.gov.it', 'www.paginaquiz.it'] });
  test('il primo clic conta; il testo di uno delicato non va al modello, e Filo aspetta', async ({ app, openTab, testServer }) => {
    await conModello(app);
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ security: { privacy: { livello: 'delicate' } } }));
    const dentro = new URL(testServer.html('<h1 id="q">Domanda 1</h1><button id="x" onclick="q.textContent=\'Domanda 2\'">Roma</button>'));
    const conRiquadro = async (titolo, host) => {
      const p = await testServer.openReady(openTab, `<title>${titolo}</title><iframe src="http://${host}:${dentro.port}${dentro.pathname}" width="600" height="300"></iframe>`, { pubblico: true });
      const r = p.frameLocator('iframe');
      await expect(r.locator('#x')).toBeVisible();
      expect(await impedimento(app)).toBe(null);
      await r.locator('#x').click();
      await expect(r.locator('#q')).toHaveText('Domanda 2');
      return p;
    };
    const quiz = await conRiquadro('Quiz', 'www.paginaquiz.it');
    await expect.poll(() => impedimento(app)).toBe(`testo ${quiz.url()}`);
    expect((await chiesto(app)).join('\n')).toContain('Domanda 2');
    await chiudi(app, quiz.url());
    const negozio = await conRiquadro('Negozio', 'telematici.agenziaentrate.gov.it');
    await expect.poll(() => impedimento(app)).toBe(`testo ${negozio.url()}`);
    expect((await chiesto(app)).join('\n'), 'è partito il testo di un sito delicato').not.toContain('Negozio');
  });
});

test('ciò che il sito ha già ricevuto non ferma l\'aggiornamento, anche senza il modello', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const fermi = [];
  for (const [cosa, html, gesto] of [
    ['modulo mandato in un riquadro', '<form target="altrove"><input type="checkbox" id="x"><button id="b">Invia</button></form><iframe name="altrove"></iframe>',
      async (p) => { await clic(p); await manda(p); }],
    ['pagina letta con le frecce', '<div style="height:5000px">alto</div>', async (p) => { for (let i = 0; i < 3; i++) await p.keyboard.press('ArrowDown'); }],
    ['ricerca di un volo coi risultati', `<form id="f"><input type="date" id="x"><button id="b">Cerca voli</button></form>${ELENCO}<script>f.onsubmit=(e)=>{e.preventDefault();history.pushState(null,'','?d='+x.value);l.innerHTML='<li>c<li>d'}</script>`,
      async (p) => { await p.locator('#x').focus(); await p.keyboard.type('02032027'); await manda(p); }],
  ]) {
    const p = await testServer.openReady(openTab, `<title>Sito</title>${html}`);
    const url = p.url();
    await gesto(p);
    try { await expect.poll(() => impedimento(app), { timeout: 8_000 }).toBe(null); } catch (_) { fermi.push(cosa); }
    await chiudiDa(app, url);
  }
  expect(fermi, 'aspettano una cosa già arrivata').toEqual([]);
});

test('una pagina che non si riapre dal suo indirizzo ferma l\'aggiornamento: la ricevuta di un invio, un documento fatto dal sito, una stampa', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const sito = createServer((q, r) => {
    r.setHeader('content-type', 'text/html');
    if (q.method === 'POST') { q.resume(); q.on('end', () => r.end('<title>Ricevuta</title><h1>Pratica 12345 ricevuta</h1>')); return; }
    r.end(`<title>Sito</title><form method="post" action="/ricevuta"><input name="a"><button id="invia">Invia</button></form><button id="bolletta">Bolletta</button><button id="stampa">Stampa</button><script>
      bolletta.onclick=()=>open(URL.createObjectURL(new Blob(['<title>Bolletta</title><h1>Bolletta di dicembre</h1>'],{type:'text/html'})));
      stampa.onclick=()=>{const w=open('');w.document.write('<title>Riepilogo</title><h1>Il tuo riepilogo</h1>');w.document.close()}</script>`);
  });
  await new Promise((r) => sito.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${sito.address().port}/`;
  try {
    for (const [tasto, apre] of [['#invia', `${url}ricevuta`], ['#bolletta', 'blob:'], ['#stampa', 'about:blank']]) {
      const p = await openTab(url);
      expect(await impedimento(app)).toBe(null);
      await p.locator(tasto).click();
      await expect.poll(() => impedimento(app), { timeout: 10_000 }).toContain(`irripetibile ${apre}`);
      await chiudiDa(app, '');
    }
  } finally { sito.closeAllConnections(); sito.close(); }
});

test('con «Privacy massima» l\'aggiornamento aspetta se è aperto un sito da cui farebbe uscire', async ({ app, openTab, testServer }) => {
  const cookie = (trustedSites) => app.evaluate((_e, t) => globalThis.__filoHandlers.applySettingsUpdate({ security: { cookies: { mode: 'privacy', trustedSites: t } } }), trustedSites);
  const p = await testServer.openReady(openTab, '<title>Posta</title>', { pubblico: true });
  expect(await impedimento(app)).toBe(null);
  await cookie([]);
  await expect.poll(() => impedimento(app)).toBe(`privacy ${p.url()}`);
  await cookie(['sito-pubblico.test']);
  await expect.poll(() => impedimento(app)).toBe(null);
});

test.describe('un comando di Filo', () => {
  test.skip(process.platform === 'win32', 'i comandi sono di una shell POSIX');
  // Solo i processi nati da questa prova: la durata li distingue.
  const DURATA = { aMano: `7${process.pid}1`, chat: `7${process.pid}2` };
  const quali = (n) => { try { return execFileSync('pgrep', ['-x', '-f', `sleep ${n}`]).toString().trim().split('\n').filter(Boolean).map(Number); } catch (_) { return []; } };
  const ferma = (n) => { for (const id of quali(n)) { try { process.kill(id); } catch (_) {} } };
  test.afterAll(() => Object.values(DURATA).forEach(ferma));

  test('che aspetta il sì, o lasciato acceso in sottofondo, ferma l\'aggiornamento; finito, no', async ({ app }) => {
    const h = await home(app);
    await h.locator('#input').fill(`/sleep ${DURATA.aMano} &`);
    await h.keyboard.press('Enter');
    await expect(h.locator('.sn-confirm-host')).toBeVisible({ timeout: 10_000 });
    expect(await impedimento(app)).toBe('conferma');
    await clickConfirm(h, 'ok');
    await expect.poll(() => quali(DURATA.aMano).length, { timeout: 10_000 }).toBe(1);
    await h.waitForTimeout(3000);
    expect(await impedimento(app)).toBe('comando');
    ferma(DURATA.aMano);
    await expect.poll(() => impedimento(app), { timeout: 10_000 }).toBe(null);
  });

  test('un server avviato dalla chat ferma l\'aggiornamento finché gira', async ({ app }) => {
    const h = await home(app);
    await modelloFinto(app, [{ toolCalls: [{ id: 'a', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: `nohup sleep ${DURATA.chat} > /dev/null 2>&1 &`, spiegazione: 'avvio il server' }) }] }, { text: 'Il server è partito.' }]);
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true, shell: 'bash' } }));
    await chiedi(h, 'avvia il server');
    await h.locator(`text=nohup sleep ${DURATA.chat} >> visible=true`).first().click({ timeout: 10_000 });
    await clickConfirm(h, 'ok', { timeout: 10_000 });
    await expect.poll(() => quali(DURATA.chat).length, { timeout: 10_000 }).toBe(1);
    await h.waitForTimeout(3000);
    await expect.poll(() => impedimento(app)).toBe('comando');
    ferma(DURATA.chat);
    await expect.poll(() => impedimento(app), { timeout: 10_000 }).toBe(null);
  });
});

test('uno scaricamento a metà e un video che va fermano l\'aggiornamento; finiti, no', async ({ app, openTab, testServer }) => {
  let finisci = () => {};
  const sito = createServer((q, r) => {
    r.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="grande.bin"', 'content-length': '200000' });
    r.write(Buffer.alloc(100_000));
    finisci = () => r.end(Buffer.alloc(100_000));
  });
  await new Promise((r) => sito.listen(0, '127.0.0.1', r));
  try {
    const p = await testServer.openReady(openTab, `<title>Sito</title><a id="a" href="http://127.0.0.1:${sito.address().port}/grande.bin">Scarica</a><button id="v">Guarda</button>
      <canvas id="c" width="320" height="200"></canvas><video id="film" width="320" height="200" muted></video>
      <script>v.onclick=()=>{const g=c.getContext('2d');setInterval(()=>{g.fillStyle='hsl('+Date.now()%360+' 50% 50%)';g.fillRect(0,0,320,200)},40);film.srcObject=c.captureStream(25);film.play()}</script>`);
    await p.locator('#a').click();
    await expect.poll(() => impedimento(app), { timeout: 10_000 }).toBe('scaricamento');
    await p.waitForTimeout(1000);
    finisci();
    await expect.poll(() => impedimento(app), { timeout: 10_000 }).not.toBe('scaricamento');
    await p.locator('#v').click();
    await expect.poll(() => impedimento(app), { timeout: 10_000 }).toBe(`suono ${p.url()}`);
    await chiudi(app, p.url());
    await expect.poll(() => impedimento(app), { timeout: 10_000 }).toBe(null);
  } finally { sito.closeAllConnections(); sito.close(); }
});

test('una domanda lasciata a metà nell\'Aiuto ferma l\'aggiornamento; chiuso l\'Aiuto, no', async ({ app, shell, openTab, testServer }) => {
  const p = await testServer.openReady(openTab, '<title>Con Aiuto</title><p>Una pagina</p>');
  await shell.evaluate(async () => window.filoShell.tabs.help((await window.filoShell.tabs.snapshot()).activeId));
  const aiuto = await paginaDellAiuto(app, p);
  expect(await impedimento(app)).toBe(null);
  await aiuto.locator('.sn-sidebar-input textarea').click();
  await aiuto.keyboard.type('una domanda lunga lasciata a metà');
  await expect.poll(() => impedimento(app)).toBe(`aiuto ${p.url()}`);
  await aiuto.locator('.sn-sidebar-close').click();
  await expect.poll(() => impedimento(app)).toBe(null);
});

test('un messaggio per Filo non mandato ferma l\'aggiornamento: un\'immagine nella home, una domanda nella chat accanto', async ({ app, openTab, testServer }) => {
  const h = await home(app);
  await app.evaluate(({ clipboard, ClipboardItem, nativeImage }) => {
    const png = nativeImage.createFromBitmap(Buffer.alloc(40 * 40 * 4, 120), { width: 40, height: 40 }).toPNG();
    return clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);
  });
  await h.locator('#input').click();
  await h.keyboard.press(process.platform === 'darwin' ? 'Meta+v' : 'Control+v');
  await expect.poll(() => impedimento(app)).toBe(`messaggio ${h.url()}`);
  await chiudi(app, h.url());
  await testServer.openReady(openTab, '<title>Sito</title><p>ciao</p>');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.chatAccanto.comanda('apri'));
  const c = await chatAccanto(app);
  expect(await impedimento(app), 'la chat aperta e vuota').toBe(null);
  await c.locator('#input').click();
  await c.keyboard.type('una domanda lunga lasciata a metà');
  await expect.poll(() => impedimento(app)).toBe('messaggio');
});

test('una domanda lasciata nella barra sopra un sito ferma l\'aggiornamento anche da un\'altra scheda', async ({ app, openTab, testServer }) => {
  const accanto = (fa) => app.evaluate(({ BrowserWindow }, x) => {
    const c = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.chatAccanto;
    return x === 'prepara' ? !!c._vista() : c[x] === true;
  }, fa);
  await testServer.openReady(openTab, '<title>Altro</title><p>ciao</p>');
  const altro = (await com_e(app)).davanti;
  await testServer.openReady(openTab, '<title>Articolo</title><p>ciao</p>');
  await accanto('prepara');
  await expect.poll(() => accanto('pronta')).toBe(true);
  await tastieraAllaPagina(app);
  await batti(app, [...'riassumi']);
  const c = await chatAccanto(app);
  await expect(c.locator('#input')).toHaveValue('riassumi');
  await expect.poll(() => impedimento(app)).toBe('messaggio');
  await attiva(app, altro);
  await expect(c.locator('#input'), 'la barra di questa scheda è vuota').toHaveValue('');
  expect(await impedimento(app)).toBe('messaggio');
});

test('un PDF si riapre dove si leggeva, con la chat accanto; compilato, ferma l\'aggiornamento', async () => {
  test.setTimeout(90_000);
  const corpo = pdfConModulo();
  const sito = createServer((_q, r) => { r.writeHead(200, { 'content-type': 'application/pdf', 'content-length': corpo.length }); r.end(corpo); });
  await new Promise((r) => sito.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${sito.address().port}/modulo.pdf`;
  // Il lettore di PDF è un'altra pagina dentro la scheda: lo stato si chiede a lui.
  const lettore = (app, cosa) => app.evaluate(async ({ BrowserWindow }, [u, js]) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.url === u);
    const f = t && t.view.webContents.mainFrame.framesInSubtree.find((x) => x.url.startsWith('chrome-extension:'));
    return f ? f.executeJavaScript(`(()=>{const v=document.querySelector('pdf-viewer');return v&&v.loadProgress_===100?${js}:null})()`) : null;
  }, [url, cosa]);
  const punto = (app) => lettore(app, '{y:Math.round(v.viewport.position.y),z:v.viewport.getZoom()}');
  const dati = cartellaTemporanea('filo-pdf-');
  let app = await lancia(dati);
  try {
    const shell = await primaFinestra(app);
    // Col lettore di Filo acceso il visore di Chromium resta solo nei riquadri: qui si prova a tutta scheda.
    await app.evaluate(() => globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.UPDATE_SETTINGS, settings: { lettorePdf: { attivo: false } } }, { url: 'filo://preferences/' }));
    await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
    await expect.poll(() => punto(app), { timeout: 20_000 }).not.toBe(null);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.chatAccanto.comanda('apri'));
    await chatAccanto(app);
    await lettore(app, '(v.viewport.setZoom(1.4),v.viewport.setPosition({x:0,y:3000}),1)');
    const prima = await punto(app);
    expect(prima.y).toBeGreaterThan(2000);
    expect(await impedimento(app), 'letto soltanto').toBe(null);
    expect(await app.evaluate((_e, f) => process.mainModule.require(f).chiudiBene(process.mainModule.require('electron').app.getVersion()), join(ROOT, 'src', 'main', 'chiusuraPerAggiornare.js'))).toBe(true);
    await chiudiApp(app);

    app = await lancia(dati, ['--updated']);
    await primaFinestra(app);
    await expect.poll(() => punto(app), { timeout: 20_000 }).toEqual(prima);
    await chatAccanto(app);
    expect(await accantoAperta(app)).toBe(true);
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.isFocused())), 'ha rubato il fuoco').toBe(false);

    // Il campo sta in cima alla prima pagina; il testo non è ancora una modifica per il lettore finché il cursore è lì.
    await lettore(app, '(v.viewport.setZoom(1),v.viewport.setPosition({x:0,y:0}),1)');
    const campo = await lettore(app, '(()=>{const r=v.viewport.getPageScreenRect(0);return {x:r.x+r.width/2,y:r.y+r.height*0.15}})()');
    const p = await pagina(app, url);
    await p.mouse.click(campo.x, campo.y + 40);
    await p.keyboard.type('Maria Rossi');
    await expect.poll(() => impedimento(app)).toBe(`testo ${url}`);
  } finally { await chiudiApp(app); sito.closeAllConnections(); sito.close(); }
});

test('nel lettore PDF di Filo: si riapre alla stessa pagina; una domanda a metà, un campo scritto o un PDF dato da un modulo fermano l\'aggiornamento', async () => {
  test.setTimeout(120_000);
  const corpo = pdfConModulo();
  const sito = createServer((q, r) => {
    if (q.url === '/') { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<title>Sportello</title><form method="post" action="/certificato"><button>Certificato</button></form>'); return; }
    if (q.url === '/certificato' && q.method !== 'POST') { r.writeHead(405); r.end('solo dal modulo'); return; }
    r.writeHead(200, { 'content-type': 'application/pdf', 'content-length': corpo.length }); r.end(corpo);
  });
  await new Promise((r) => sito.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${sito.address().port}/`;
  const url = `${base}modulo.pdf`;
  const aperto = async (app) => {
    let p = null;
    await expect.poll(() => { p = app.windows().find((w) => w.url().startsWith('filo://pdf/')) || null; return !!p; }, { timeout: 20_000 }).toBe(true);
    await expect(p.locator('#numero')).toContainText('di 6', { timeout: 20_000 });
    return p;
  };
  const dati = cartellaTemporanea('filo-lettore-');
  let app = await lancia(dati);
  try {
    let shell = await primaFinestra(app);
    await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
    let p = await aperto(app);
    await p.locator('#foglio').evaluate((f) => { f.scrollTop = f.scrollHeight * 0.55; });
    await expect(p.locator('#numero')).toHaveText('4 di 6');
    // Filo si aggiorna dopo minuti di computer fermo: il punto, che si scrive poco dopo lo scorrimento, c'è già.
    await expect.poll(() => { try { return Object.values(JSON.parse(readFileSync(join(dati, 'lettore-pdf.json'), 'utf8')).viste).map((v) => v.p); } catch (_) { return []; } }).toEqual([4]);
    expect(await impedimento(app), 'letto soltanto').toBe(null);
    expect(await app.evaluate((_e, f) => process.mainModule.require(f).chiudiBene(process.mainModule.require('electron').app.getVersion()), join(ROOT, 'src', 'main', 'chiusuraPerAggiornare.js'))).toBe(true);
    await chiudiApp(app);

    app = await lancia(dati, ['--updated']);
    shell = await primaFinestra(app);
    p = await aperto(app);
    await expect(p.locator('#numero')).toHaveText('4 di 6');
    expect((await com_e(app)).schede).toContain(url);

    await p.locator('#domanda').fill('quanto devo pagare?');
    await expect.poll(() => impedimento(app)).toBe(`messaggio ${url}`);
    await p.locator('#domanda').fill('');
    await expect.poll(() => impedimento(app)).toBe(null);

    // Il campo è sulla prima pagina: in fondo al documento il lettore non lo disegna più.
    await p.locator('#foglio').evaluate((f) => { f.scrollTop = 0; });
    await p.locator('.annotationLayer input').click();
    await p.keyboard.type('Maria Rossi');
    await expect.poll(() => impedimento(app)).toBe(`testo ${url}`);
    await p.locator('#foglio').evaluate((f) => { f.scrollTop = f.scrollHeight; });
    await expect(p.locator('#numero')).toHaveText('6 di 6');
    await expect.poll(() => impedimento(app)).toBe(`testo ${url}`);

    await chiudi(app, url);
    await expect.poll(() => impedimento(app)).toBe(null);
    await shell.evaluate((u) => window.filoShell.tabs.open(u), base);
    await (await pagina(app, base)).locator('button').click();
    await aperto(app);
    expect(await impedimento(app)).toBe(`irripetibile ${base}certificato`);
  } finally { await chiudiApp(app); sito.closeAllConnections(); sito.close(); }
});

test.describe('microfono', () => {
  test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream'] });
  test('acceso ferma l\'aggiornamento, anche se resta viva solo una copia; spento dalla pagina non più', async ({ app, openTab, testServer }) => {
    const p = await testServer.openReady(openTab, `<title>Riunione</title><button id="b" style="position:fixed;top:200px;left:200px">Entra</button>
      <script>b.onclick=()=>navigator.mediaDevices.getUserMedia({audio:true}).then((s)=>{window.flusso=s;document.title="In chiamata"})</script>`);
    await p.locator('#b').click();
    await expect.poll(async () => {
      for (const w of app.windows()) {
        const b = w.getByRole('button', { name: 'Consenti', exact: true });
        // Un clic troppo presto sulla domanda non vale: si ripete finché la chiamata comincia.
        if (await b.count().catch(() => 0)) await b.first().click().catch(() => {});
      }
      return p.title();
    }, { timeout: 15_000, intervals: [1000] }).toBe('In chiamata');
    await p.evaluate(() => { window.copia = window.flusso.clone(); window.flusso.getTracks().forEach((t) => t.stop()); });
    await p.waitForTimeout(5000);
    expect(await impedimento(app), 'la chiamata va avanti sulla copia').toBe(`ripresa ${p.url()}`);
    await p.evaluate(() => window.copia.getTracks().forEach((t) => t.stop()));
    await expect.poll(() => impedimento(app), { timeout: 15_000 }).toBe(null);
  });

  test('una registrazione dello schermo ferma l\'aggiornamento', async ({ app }) => {
    await home(app);
    await premiNellaBarra(app, 'registra');
    let r = null;
    await expect.poll(() => { r = app.windows().find((w) => w.url().startsWith('filo://registra/')) || null; return !!r; }, { timeout: 15_000 }).toBe(true);
    await r.locator('#fonti .fonte[data-tipo="schermo"]').first().click({ timeout: 15_000 });
    await expect(r.locator('#pillola')).toBeVisible({ timeout: 15_000 });
    expect(await impedimento(app)).toBe('registrazione');
  });
});

test('un file grande in partenza ferma l\'aggiornamento; arrivato, o chiusa la sua scheda, no', async ({ app, openTab }) => {
  // Il sito tiene fermo l'invio finché la prova non lo lascia passare.
  let passa = () => {};
  const sito = createServer((q, r) => {
    r.setHeader('content-type', 'text/html');
    if (q.method !== 'POST') { r.end('<title>Carica</title><p>carica</p>'); return; }
    q.once('data', () => q.pause());
    passa = () => { q.resume(); q.on('end', () => r.end('ok')); };
  });
  await new Promise((r) => sito.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${sito.address().port}/`;
  const manda = (p) => p.evaluate(() => { fetch('/file', { method: 'POST', body: new Blob([new Uint8Array(30e6)]) }).catch(() => {}); });
  try {
    const p = await openTab(url);
    await manda(p);
    await expect.poll(() => impedimento(app)).toBe('caricamento');
    await p.waitForTimeout(3000);
    expect(await impedimento(app), 'l\'invio è ancora a metà').toBe('caricamento');
    passa();
    await expect.poll(() => impedimento(app), { timeout: 30_000 }).toBe(null);
    await manda(p);
    await expect.poll(() => impedimento(app)).toBe('caricamento');
    await chiudi(app, url);
    await expect.poll(() => impedimento(app), { timeout: 30_000 }).toBe(null);
  } finally { sito.closeAllConnections(); sito.close(); }
});

test('chiusa la scheda del motivo, la carta «aspetta» non lo dice più', async ({ app, openTab, testServer }) => {
  const cartella = cartellaTemporanea('filo-carta-');
  const cache = join(cartella, 'cache', 'pending');
  mkdirSync(cache, { recursive: true });
  const file = join(cache, 'Filo-Setup.exe');
  writeFileSync(file, 'MZ');
  writeFileSync(join(cache, 'update-info.json'), JSON.stringify({ fileName: 'Filo-Setup.exe', sha512: createHash('sha512').update('MZ').digest('base64'), isAdminRightsRequired: false }));
  await app.evaluate((_e, c) => { globalThis.__prova = globalThis.__filoUpdater.perProva({ piattaforma: 'win32', versione: '0.2.233', cartella: c }); }, cartella);
  const casa = await home(app);
  const url = testServer.html('<title>Modulo</title>ciao');
  await openTab(url);
  await app.evaluate((_e, f) => { globalThis.__prova.finto.emit('update-downloaded', { version: '0.2.234', downloadedFile: f }); }, file);
  await app.evaluate(({ BrowserWindow }, x) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const r = globalThis.__prova.registro;
    r.impedimento = { codice: 'testo', frase: 'c\'è qualcosa a metà in una scheda', scheda: { id: t.tabs.find((s) => s.url === x).id, titolo: 'Modulo' } };
    r.fermoDa = 3e6;
    t.activate(t.tabs[0].id);
    return r.giro();
  }, url);
  await unGiornoDopo(app);
  const carta = casa.locator('#accade .dash-carta', { hasText: '0.2.234' });
  await expect(carta).toContainText('qualcosa a metà');
  await chiudi(app, url);
  await expect(carta).toContainText('deve restare fermo', { timeout: 8_000 });
});

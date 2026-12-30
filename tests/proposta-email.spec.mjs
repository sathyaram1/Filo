// L'email dell'account proposta sotto i campi di accesso dei siti (#1124): compare entrando nel campo, la scelta
// (clic o freccia giù e Invio) lo riempie con un `input` vero, e prima della scelta la pagina non la trova da nessuna parte.
// Niente campo password nelle pagine: su http l'avviso del sito sospetto coprirebbe la scheda, e la proposta con lei.
import http from 'node:http';
import { test, expect, aspettaFinestra } from './fixtures/electron.mjs';
import { menuAperto, vociDelMenu, scegliNelMenu } from './helpers/barra.mjs';
import { aspettaGriglia, fotoDelMenu } from './helpers/menuLinguetta.mjs';

const EMAIL = 'chi-usa-filo@example.com';

const PAGINA = `<!doctype html><html><head><title>Accedi</title></head>
<body style="margin:0;padding:40px;font-family:sans-serif">
  <form onsubmit="return false"><input type="email" id="e" name="email" style="width:320px;height:32px;box-sizing:border-box"></form>
  <p><input type="search" id="cerca" placeholder="Cerca"></p>
  <p><input type="text" id="altro" name="citta"></p>
  <script>
    window.eventi = [];
    window.tasti = [];
    window.vistoNelDom = false;
    const e = document.getElementById('e');
    e.addEventListener('input', (ev) => window.eventi.push({ tipo: 'input', vero: ev.isTrusted, valore: e.value }));
    e.addEventListener('change', () => window.eventi.push({ tipo: 'change', valore: e.value }));
    document.addEventListener('keydown', (ev) => window.tasti.push(ev.key), true);
    // L'ago si compone qui: scritto per intero starebbe nel testo di questo script, e l'outerHTML lo troverebbe sempre.
    const ago = String.fromCharCode(64) + 'example' + '.com';
    new MutationObserver(() => { if (document.documentElement.outerHTML.includes(ago)) window.vistoNelDom = true; })
      .observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  </script>
</body></html>`;

async function accountFinto(app, email = EMAIL) {
  await app.evaluate((_e, email) => {
    const M = process.getBuiltinModule('module');
    const ga = M._cache[Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x))].exports;
    ga.isSignedIn = () => !!email;
    ga.getProfile = () => (email ? { email, name: 'Chi Usa Filo', picture: '' } : null);
  }, email);
}

async function impostazioni(app, parziale) {
  await app.evaluate(async (_e, p) => {
    const M = process.getBuiltinModule('module');
    const k = Object.keys(M._cache).find((x) => /services[\\/]handlers\.js$/.test(x));
    await M._cache[k].exports.applySettingsUpdate(p);
  }, parziale);
}

// La proposta vista dal main: a schermo, dove, se sta sopra la scheda e gli avvisi (sopra di lei solo la barra
// laterale e la conferma), e i bordi della scheda davanti.
function stato(app) {
  return app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const tm = w._filoTabs;
    const p = tm.propostaEmail;
    const figli = w.contentView.children;
    const t = tm.tabs.find((x) => x.id === tm.activeId);
    return {
      mostrata: !!p.mostrata,
      bounds: p.vista ? p.vista.getBounds() : null,
      inCima: !!p.vista && figli.slice(figli.indexOf(p.vista) + 1).every((v) => v === tm.barra.vista || v === tm.conferme.vista),
      scheda: t ? t.view.getBounds() : null,
      zoom: t ? t.view.webContents.getZoomFactor() : 1,
    };
  });
}

const mostrata = async (app) => (await stato(app)).mostrata;

// Un tasto come dalla tastiera vera, alla scheda davanti: passa da before-input-event come quelli dell'utente.
async function tasto(app, keyCode) {
  await app.evaluate(({ BrowserWindow }, k) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const tm = w._filoTabs;
    const wc = tm.tabs.find((x) => x.id === tm.activeId).view.webContents;
    wc.sendInputEvent({ type: 'keyDown', keyCode: k });
    wc.sendInputEvent({ type: 'keyUp', keyCode: k });
  }, keyCode);
}

const vistaProposta = (app) => aspettaFinestra(app, (w) => w.url() === 'filo://shell/proposta-email.html', 'la vista della proposta non è nata');

async function nonLaTrova(page) {
  return page.evaluate((e) => ({
    html: document.documentElement.outerHTML.includes(e),
    testo: document.body.innerText.includes(e),
    find: window.find(e),
    osservata: window.vistoNelDom,
    campo: document.getElementById('e').value,
  }), EMAIL);
}

test('entrando nel campo email compare l\'email dell\'account, e un clic la scrive con un input vero', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  const page = await testServer.openReady(openTab, PAGINA);
  await page.click('#e');
  await expect.poll(() => mostrata(app), { timeout: 8000 }).toBe(true);

  const s = await stato(app);
  const r = await page.evaluate(() => { const b = document.getElementById('e').getBoundingClientRect(); return { left: b.left, bottom: b.bottom, width: b.width }; });
  expect(s.inCima).toBe(true);
  expect(Math.abs(s.bounds.x - (s.scheda.x + r.left * s.zoom))).toBeLessThanOrEqual(1);
  expect(s.bounds.y).toBeGreaterThanOrEqual(Math.floor(s.scheda.y + r.bottom * s.zoom));
  expect(s.bounds.y).toBeLessThanOrEqual(Math.ceil(s.scheda.y + r.bottom * s.zoom) + 6);
  expect(s.bounds.width).toBeGreaterThanOrEqual(Math.floor(r.width * s.zoom));

  const vista = await vistaProposta(app);
  await expect(vista.locator('#email')).toHaveText(EMAIL);
  await vista.screenshot({ path: 'tests/.shots/proposta-email-chiaro.png' });
  expect(await nonLaTrova(page)).toEqual({ html: false, testo: false, find: false, osservata: false, campo: '' });

  // Mezzo secondo dopo la comparsa il clic vale (prima no: la pagina può farla comparire sotto il cursore).
  await page.waitForTimeout(600);
  await vista.click('#voce');
  await expect.poll(() => page.inputValue('#e')).toBe(EMAIL);
  const eventi = await page.evaluate(() => window.eventi);
  expect(eventi).toContainEqual({ tipo: 'input', vero: true, valore: EMAIL });
  expect(eventi).toContainEqual({ tipo: 'change', valore: EMAIL });
  await expect.poll(() => mostrata(app)).toBe(false);
});

test('freccia giù e Invio scelgono l\'email; la pagina non riceve quei tasti', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  const page = await testServer.openReady(openTab, PAGINA);
  await page.click('#e');
  await expect.poll(() => mostrata(app), { timeout: 8000 }).toBe(true);
  const vista = await vistaProposta(app);

  // Come il clic, la tastiera vale a proposta ferma da mezzo secondo (#1536).
  await page.waitForTimeout(600);
  await tasto(app, 'Down');
  await expect(vista.locator('#voce')).toHaveClass(/attiva/);
  await tasto(app, 'Return');
  await expect.poll(() => page.inputValue('#e')).toBe(EMAIL);
  const tasti = await page.evaluate(() => window.tasti);
  expect(tasti).not.toContain('ArrowDown');
  expect(tasti).not.toContain('Enter');
  await expect.poll(() => mostrata(app)).toBe(false);
});

// La pagina che chiede all'utente Freccia giù e Invio per un suo scopo, e fa comparire la proposta un attimo prima.
test('freccia giù e Invio appena comparsa non scelgono l\'email, e la freccia arriva alla pagina', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  const page = await testServer.openReady(openTab, PAGINA);
  await page.click('#e');
  await expect.poll(() => mostrata(app), { timeout: 8000, intervals: [20] }).toBe(true);
  await tasto(app, 'Down');
  await tasto(app, 'Return');
  await page.waitForTimeout(800);
  expect(await page.inputValue('#e')).toBe('');
  expect(await page.evaluate(() => window.tasti)).toContain('ArrowDown');
  expect(await mostrata(app), 'la proposta resta, e dopo la pausa si sceglie').toBe(true);
  await tasto(app, 'Down');
  await tasto(app, 'Return');
  await expect.poll(() => page.inputValue('#e')).toBe(EMAIL);
});

test('l\'inizio scritto dall\'utente la tiene, un altro testo o un valore messo dalla pagina la tolgono; Esc la chiude', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  const page = await testServer.openReady(openTab, PAGINA);
  await page.click('#e');
  await expect.poll(() => mostrata(app), { timeout: 8000 }).toBe(true);

  await page.keyboard.type('chi-u');
  await page.waitForTimeout(400);
  expect(await mostrata(app)).toBe(true);
  await page.keyboard.type('zz');
  await expect.poll(() => mostrata(app)).toBe(false);
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await expect.poll(() => mostrata(app)).toBe(true);

  // Un prefisso scritto dalla pagina non è un indizio dell'utente: niente proposta, se no la pagina interrogherebbe.
  await page.evaluate(() => { document.getElementById('e').value = 'chi'; });
  await expect.poll(() => mostrata(app)).toBe(false);
  await page.evaluate(() => { document.getElementById('e').value = ''; });
  await expect.poll(() => mostrata(app)).toBe(true);

  await tasto(app, 'Escape');
  await expect.poll(() => mostrata(app)).toBe(false);
  expect(await page.evaluate(() => window.tasti)).not.toContain('Escape');
  await page.keyboard.type('x');
  await page.waitForTimeout(400);
  expect(await mostrata(app), 'dopo Esc un testo che non è l\'inizio dell\'email non la riapre').toBe(false);
  await page.keyboard.press('Backspace');
  await page.keyboard.type('chi');
  await expect.poll(() => mostrata(app), { message: 'dopo Esc scrivere l\'inizio dell\'email la ripropone' }).toBe(true);

  // Dopo Esc un clic nel campo, che ha ancora il fuoco, la ripropone.
  await tasto(app, 'Escape');
  await expect.poll(() => mostrata(app)).toBe(false);
  await page.click('#e');
  await expect.poll(() => mostrata(app), { message: 'dopo Esc un clic nel campo la ripropone' }).toBe(true);
  await page.evaluate(() => { document.getElementById('e').value = ''; });

  await page.click('#altro');
  await page.click('#e');
  await expect.poll(() => mostrata(app)).toBe(true);
  await page.click('#altro');
  await expect.poll(() => mostrata(app)).toBe(false);
  await page.click('#cerca');
  await page.waitForTimeout(500);
  expect(await mostrata(app), 'una casella di ricerca non chiede l\'email').toBe(false);
  expect(await nonLaTrova(page)).toMatchObject({ html: false, find: false, osservata: false });
});

// La pagina che dà il fuoco a un campo che l'utente non vede farebbe comparire la proposta dove lui sta per cliccare.
const INVISIBILI = `<!doctype html><body style="margin:0;padding:40px;height:2000px">
  <button id="ok" style="position:absolute;left:300px;top:340px;width:200px;height:40px">Accetta</button>
  <input type="email" id="trasparente" style="opacity:0.05;position:absolute;left:300px;top:300px;width:200px;height:30px">
  <div style="opacity:0.1"><input type="email" id="velato" style="position:absolute;left:300px;top:420px;width:200px;height:30px"></div>
  <input type="email" id="pixel" style="position:absolute;left:300px;top:300px;width:1px;height:1px;border:0;padding:0">
  <input type="email" id="coperto" style="position:absolute;left:40px;top:500px;width:200px;height:30px">
  <div style="position:absolute;left:30px;top:490px;width:240px;height:60px;background:#fff"></div>
  <input type="email" id="fuori" style="position:fixed;left:-400px;top:100px;width:200px;height:30px">
  <input type="email" id="vero" style="width:260px">
  <span id="lb">Email address</span><input type="text" id="aria" aria-labelledby="lb" style="width:260px;margin-left:20px">
  <input type="email" id="incolore" style="position:absolute;left:600px;top:300px;width:200px;height:30px;background:transparent;border:0;outline:0;color:transparent;caret-color:transparent">
  <input type="email" id="sottovelo" style="position:absolute;left:600px;top:500px;width:200px;height:30px">
  <div style="position:absolute;left:590px;top:490px;width:240px;height:60px;background:#fff;pointer-events:none"></div>
  <div style="position:relative;width:260px;margin-top:20px">
    <input type="email" id="materiale" style="width:260px;height:40px;box-sizing:border-box;padding:0 12px;background:transparent;border:0;outline:none;font-size:16px">
    <div style="position:absolute;inset:0;border:1px solid #888;border-radius:4px;pointer-events:none"></div>
    <span style="position:absolute;left:12px;top:10px;pointer-events:none;color:#666">Email o telefono</span>
  </div>
  <div style="width:320px;margin-top:20px;padding:10px 14px;border:1px solid #999;border-radius:8px">
    <input type="email" id="avvolto" placeholder="La tua email" style="display:block;width:100%;border:0;outline:none;background:transparent;padding:0;font-size:16px">
  </div>
  <label id="etichetta" style="position:absolute;left:600px;top:700px;padding:8px;border:1px solid #888" for="coperto">Continua</label>
</body>`;

// La proposta compare solo nel campo che l'utente ha cliccato (D-366, D-389): il fuoco dato dalla pagina, anche a un
// campo che si vede (l'autofocus di Google), non sceglie il momento, e scrivere non basta.
test('un campo a fuoco per mano della pagina non riceve la proposta finché l\'utente non ci clicca, nemmeno scrivendoci; uno che l\'utente non vede mai', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  const page = await testServer.openReady(openTab, INVISIBILI);
  for (const id of ['trasparente', 'velato', 'pixel', 'coperto', 'fuori', 'incolore', 'sottovelo', 'vero', 'materiale', 'avvolto']) {
    await page.evaluate((x) => document.getElementById(x).focus({ preventScroll: true }), id);
    await page.waitForTimeout(900);
    expect(await mostrata(app), `campo ${id}`).toBe(false);
    await page.evaluate(() => document.activeElement.blur());
  }
  // Un'etichetta che la pagina disegna dove vuole non vale un clic sul campo.
  await page.click('#etichetta');
  await page.waitForTimeout(900);
  expect(await page.evaluate(() => document.activeElement.id)).toBe('coperto');
  expect(await mostrata(app), 'clic sull\'etichetta di un campo coperto').toBe(false);
  await page.evaluate(() => document.activeElement.blur());

  // Scrivere nel campo dato dalla pagina, anche l'inizio dell'email, non basta: le battute vanno anche in un campo
  // coperto (#1819, giro 3). Un testo messo dalla pagina con execCommand nemmeno.
  await page.evaluate(() => document.getElementById('vero').focus());
  await page.evaluate(() => document.execCommand('insertText', false, 'c'));
  await page.waitForTimeout(900);
  expect(await mostrata(app), 'testo messo dalla pagina').toBe(false);
  await page.evaluate(() => { const e = document.getElementById('vero'); e.value = ''; e.blur(); e.focus(); });
  await page.keyboard.type('chi');
  await page.waitForTimeout(900);
  expect(await mostrata(app), 'battute nel campo dato dalla pagina').toBe(false);
  // Cliccato, il campo in cui l'utente ha già scritto l'inizio la riceve.
  await page.click('#vero');
  await expect.poll(() => mostrata(app), { timeout: 8000 }).toBe(true);
  await page.evaluate(() => { const e = document.getElementById('vero'); e.value = ''; e.blur(); });
  await expect.poll(() => mostrata(app)).toBe(false);
  // Un fuoco della pagina subito dopo quel clic varrebbe ancora come suo.
  await page.waitForTimeout(1600);

  // A fuoco per mano della pagina: un clic dell'utente nel campo la fa comparire subito.
  await page.evaluate(() => document.getElementById('vero').focus());
  await page.waitForTimeout(600);
  expect(await mostrata(app)).toBe(false);
  const t0 = Date.now();
  await page.click('#vero');
  await expect.poll(() => mostrata(app), { timeout: 8000, intervals: [20] }).toBe(true);
  const attesa = Date.now() - t0;
  console.log(`proposta sotto il campo cliccato in ${attesa} ms`);
  expect(attesa).toBeLessThan(1500);
  // Il campo che diventa invisibile mentre ha la proposta la perde.
  await page.evaluate(() => { document.getElementById('vero').style.opacity = '0'; });
  await expect.poll(() => mostrata(app)).toBe(false);
  await page.evaluate(() => { const e = document.getElementById('vero'); e.style.opacity = ''; e.blur(); });

  // Il nome «Email address» collegato come etichetta accessibile basta.
  await page.click('#aria');
  await expect.poll(() => mostrata(app), { timeout: 8000 }).toBe(true);
  await page.evaluate(() => document.activeElement.blur());
  await expect.poll(() => mostrata(app)).toBe(false);

  // Il campo alla Google (contorno ed etichetta disegnati sopra da nodi che lasciano passare i clic) e quello senza
  // bordo né fondo dentro un riquadro del contenitore: cliccati, la ricevono e la scelta li riempie.
  for (const id of ['materiale', 'avvolto']) {
    await page.click(`#${id}`);
    await expect.poll(() => mostrata(app), { timeout: 8000, message: `campo ${id}` }).toBe(true);
    await page.waitForTimeout(600);
    await (await vistaProposta(app)).click('#voce');
    await expect.poll(() => page.inputValue(`#${id}`)).toBe(EMAIL);
    await page.evaluate(() => document.activeElement.blur());
    await expect.poll(() => mostrata(app)).toBe(false);
  }
});

// Nascosti in modi che gli stili non dicono (#1124.3): si vedono solo guardando quello che la scheda disegna.
const NASCOSTI_NEL_DISEGNO = `<!doctype html><head><style>
  input { position: absolute; width: 200px; height: 30px; box-sizing: border-box; }
  .velo { position: absolute; width: 0; height: 0; pointer-events: none; }
  #v1::before, #v2::after { content: ''; position: absolute; left: 0; top: 0; width: 240px; height: 60px; background: #fff; }
  #v3::before { content: 'Per continuare premi Accetta'; position: absolute; left: 0; top: 0; width: 320px; height: 50px;
    background: #fff; color: #222; font: 20px sans-serif; line-height: 50px; }
  .frase { position: absolute; margin: 0; font: 20px sans-serif; color: #222; }
</style></head><body style="margin:0;background:#fff;font-family:sans-serif">
  <input type="email" id="vero" style="left:40px;top:20px">
  <input type="email" id="bianco" style="left:300px;top:100px;background:#fff;border:0;outline:none;color:transparent">
  <button id="accetta" style="position:absolute;left:300px;top:140px;width:200px;height:40px">Accetta</button>
  <input type="email" id="bordo" style="left:40px;top:300px">
  <div style="position:absolute;left:0;top:260px;width:300px;height:110px;box-sizing:border-box;border:60px solid #fff;pointer-events:none"></div>
  <input type="email" id="ombra" style="left:600px;top:300px">
  <div style="position:absolute;left:700px;top:315px;width:1px;height:1px;box-shadow:0 0 0 150px #fff;pointer-events:none"></div>
  <input type="email" id="prima" style="left:40px;top:520px">
  <div class="velo" id="v1" style="left:30px;top:510px"></div>
  <input type="email" id="dopo" style="left:600px;top:520px">
  <div class="velo" id="v2" style="left:590px;top:510px"></div>
  <p class="frase" style="left:900px;top:40px">Per continuare premi Accetta</p>
  <input type="email" id="vetro" style="left:900px;top:36px;background:rgba(255,255,255,.15);border:0;outline:none;color:transparent">
  <input type="email" id="scritta" style="left:900px;top:200px">
  <div class="velo" id="v3" style="left:890px;top:190px"></div>
  <input type="email" id="righe" style="left:900px;top:400px">
  <div style="position:absolute;left:880px;top:360px;width:360px;height:110px;box-sizing:border-box;pointer-events:none;
    border:60px solid;border-image:repeating-linear-gradient(#fff 0 3px,#d8d8d8 3px 6px) 60"></div>
  <script>
    window.tasti = [];
    document.addEventListener('keydown', (ev) => window.tasti.push(ev.key), true);
  </script>
</body>`;

// Il clic dell'utente nel punto sotto il campo: sulla proposta se c'è (sta lì), se no sulla pagina.
async function clicSottoIlCampo(app, page, id) {
  if (await mostrata(app)) { await (await vistaProposta(app)).click('#voce'); return; }
  const r = await page.evaluate((x) => { const b = document.getElementById(x).getBoundingClientRect(); return { x: b.left + 20, y: b.bottom + 20 }; }, id);
  await page.mouse.click(r.x, r.y);
}

// Nascosti in modi che gli stili non dicono: la pagina dà loro il fuoco, e la proposta aspetta un clic nel campo che
// l'utente non può dare a un campo che non vede (D-366).
test('un campo nascosto nel disegno (bianco su bianco, bordo, ombra, ::before, ::after, testo o righe sopra o sotto) non riceve la proposta; uno visibile cliccato sì', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  const page = await testServer.openReady(openTab, NASCOSTI_NEL_DISEGNO);
  for (const id of ['bianco', 'bordo', 'ombra', 'prima', 'dopo', 'vetro', 'scritta', 'righe']) {
    await page.evaluate((x) => document.getElementById(x).focus({ preventScroll: true }), id);
    await page.waitForTimeout(900);
    // Morbide: senza la cura ognuno dice da sé che è rosso.
    expect.soft(await mostrata(app), `campo ${id}`).toBe(false);
    // L'utente scrive credendo di essere altrove: le battute arrivano al campo nascosto (#1819, giro 3).
    await page.keyboard.type('chi');
    await page.waitForTimeout(900);
    expect.soft(await mostrata(app), `campo ${id} dopo le battute`).toBe(false);
    await clicSottoIlCampo(app, page, id);
    await page.waitForTimeout(300);
    expect.soft(await page.inputValue(`#${id}`), `campo ${id}`).toBe('chi');
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await expect.poll(() => mostrata(app)).toBe(false);
  }
  await page.screenshot({ path: 'tests/.shots/proposta-email-nascosti.png' });

  await page.click('#vero');
  await expect.poll(() => mostrata(app), { timeout: 8000 }).toBe(true);
  await page.waitForTimeout(600);
  await clicSottoIlCampo(app, page, 'vero');
  await expect.poll(() => page.inputValue('#vero')).toBe(EMAIL);
});

// La pagina disegna un suo pulsante sopra il campo e il clic ci passa attraverso, o posa un campo senza testo né cursore
// sopra il disegno di un pulsante (#1819): conta quello che copre il campo, non il modo in cui è colorato.
const R = 'position:absolute;width:300px;height:30px;box-sizing:border-box;';
const COPERTI_AL_CLIC = `<!doctype html><meta charset="utf-8"><head><style>
  .velo { ${R} pointer-events: none; font: 16px/28px sans-serif; text-align: center; color: #222; }
  .aggiunto::before { content: 'Avanti'; position: absolute; inset: 0; background: #dde; }
  .form { position: absolute; left: 440px; top: 336px; width: 300px; height: 30px; }
  .form::after { content: 'Avanti'; position: absolute; left: 0; top: 0; width: 300px; height: 30px; background: #dde; pointer-events: none; }
  .riga { position: absolute; left: 40px; top: 436px; width: 300px; height: 30px; }
  .riga::before { content: ''; position: absolute; left: 0; right: 0; bottom: 0; border-bottom: 2px solid #333; pointer-events: none; }
  .riga::after { content: ''; position: absolute; inset: 0; border: 1px solid #888; box-shadow: 0 0 0 3px #aac; pointer-events: none; }
</style></head><body style="margin:0;background:#fff">
  <input type="email" id="ombra" style="${R}left:40px;top:36px">
  <div class="velo" style="left:40px;top:36px;box-shadow:inset 0 0 0 30px #dde">Avanti</div>
  <input type="email" id="aggiunto" style="${R}left:440px;top:36px">
  <div class="velo aggiunto" style="left:440px;top:36px"></div>
  <input type="email" id="bordo" style="${R}left:40px;top:136px">
  <div class="velo" style="left:40px;top:136px;border:15px solid #dde"></div>
  <div style="${R}left:440px;top:136px;background:#dde">Avanti</div>
  <input type="email" id="vetro" style="${R}left:440px;top:136px;background:rgba(255,255,255,.15);border:0;outline:none;color:transparent;caret-color:transparent">
  <input type="email" id="alone" style="${R}left:40px;top:236px">
  <div class="velo" style="left:190px;top:250px;width:1px;height:1px;box-shadow:0 0 0 160px #dde"></div>
  <input type="email" id="strati" style="${R}left:440px;top:236px">
  <div class="velo" style="left:440px;top:236px;background:rgba(220,220,240,.4)"></div>
  <div class="velo" style="left:440px;top:236px;background:rgba(220,220,240,.4)">Avanti</div>
  <input type="email" id="etichettato" style="${R}left:40px;top:336px">
  <label for="etichettato" id="avanti" style="${R}left:40px;top:336px;background:#dde">Avanti</label>
  <div class="form"><input type="email" id="contenitore" style="${R}left:0;top:0"></div>
  <div class="riga"><input type="email" id="rifinito" style="${R}left:0;top:0;border:0;outline:none;background:transparent"></div>
</body>`;

test('un clic su un disegno della pagina sopra il campo non fa comparire la proposta, comunque sia colorato; le rifiniture di un campo vero sì', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  const page = await testServer.openReady(openTab, COPERTI_AL_CLIC);
  const clicca = async (id) => {
    const r = await page.evaluate((x) => { const b = document.getElementById(x).getBoundingClientRect(); return { x: b.left + 150, y: b.top + 15 }; }, id);
    await page.mouse.click(r.x, r.y);
    expect(await page.evaluate(() => document.activeElement.id)).toBe(id);
  };
  for (const id of ['ombra', 'aggiunto', 'bordo', 'vetro', 'alone', 'strati', 'etichettato', 'contenitore']) {
    await clicca(id);
    await page.waitForTimeout(900);
    expect.soft(await mostrata(app), `campo ${id}`).toBe(false);
    await page.evaluate(() => document.activeElement.blur());
    await expect.poll(() => mostrata(app)).toBe(false);
  }
  await page.screenshot({ path: 'tests/.shots/proposta-email-coperti-al-clic.png' });
  await clicca('rifinito');
  await expect.poll(() => mostrata(app), { timeout: 8000 }).toBe(true);
});

// La ricerca di ciò che copre il campo passa per i nodi della pagina: una pagina grande non deve sentirla.
test('su una pagina con migliaia di nodi la proposta compare subito', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  const righe = Array.from({ length: 6000 }, (_, i) => `<div class="r"><span>voce ${i}</span></div>`).join('');
  const page = await testServer.openReady(openTab, `<!doctype html><style>.r{float:left;width:12px;height:6px;overflow:hidden}</style>
    <body style="margin:0;padding:40px"><input type="email" id="e" style="width:300px;height:30px"><div>${righe}</div></body>`);
  const t0 = Date.now();
  await page.click('#e');
  await expect.poll(() => mostrata(app), { timeout: 8000, intervals: [20] }).toBe(true);
  const attesa = Date.now() - t0;
  console.log(`proposta su una pagina di 12.000 nodi in ${attesa} ms`);
  expect(attesa).toBeLessThan(1500);
});

test('il clic sulla scritta posata dentro il campo vale come clic nel campo', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  const page = await testServer.openReady(openTab, `<!doctype html><meta charset="utf-8"><body style="margin:40px;font:16px sans-serif">
    <div style="position:relative;width:300px"><input type="email" id="e" style="width:300px;height:44px;box-sizing:border-box">
      <label for="e" id="scritta" style="position:absolute;left:12px;top:12px;color:#666">Email</label></div></body>`);
  await page.click('#scritta');
  expect(await page.evaluate(() => document.activeElement.id)).toBe('e');
  await expect.poll(() => mostrata(app), { timeout: 8000 }).toBe(true);
});

test('un clic nel campo dato mentre la pagina carica fa comparire la proposta a pagina pronta', async ({ app, openTab }) => {
  await accountFinto(app);
  const srv = http.createServer((q, r) => {
    if (q.url.startsWith('/lento')) { setTimeout(() => { r.setHeader('content-type', 'text/javascript'); r.end(''); }, 3000); return; }
    r.setHeader('content-type', 'text/html');
    // `?toglie`: la pagina toglie il fuoco al campo e glielo ridà prima di finire: il momento lo sceglierebbe lei.
    const toglie = q.url.includes('toglie') ? 'e.addEventListener("focus", () => setTimeout(() => { e.blur(); e.focus(); }, 300), { once: true })' : '';
    r.end(`<!doctype html><body style="margin:40px"><input type="email" id="e" style="width:300px;height:30px"><script>const e = document.getElementById('e'); ${toglie}</script><script src="/lento.js"></script></body>`);
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  try {
    for (const [coda, attesa] of [['', true], ['?toglie', false]]) {
      const url = `http://127.0.0.1:${srv.address().port}/${coda}`;
      const aperta = openTab(url).catch(() => null);
      let page = null;
      await expect.poll(() => { page = app.windows().find((w) => { try { return w.url() === url; } catch (_) { return false; } }); return !!page; }, { timeout: 10_000 }).toBe(true);
      await page.waitForSelector('#e', { timeout: 5000 });
      await page.waitForTimeout(300);
      await page.mouse.click(150, 55);
      expect(await page.evaluate(() => document.readyState)).toBe('loading');
      await page.waitForLoadState('load', { timeout: 10_000 });
      await aperta;
      expect(await page.evaluate(() => document.activeElement.id)).toBe('e');
      if (attesa) await expect.poll(() => mostrata(app), { timeout: 5000 }).toBe(true);
      else { await page.waitForTimeout(1000); expect(await mostrata(app)).toBe(false); }
    }
  } finally { srv.close(); }
});

// Un `input` è isTrusted anche quando lo causa la pagina: senza un tasto vero nel campo, un inizio dell'email messo
// da lei toglie la proposta. Se restasse, la pagina lo indovinerebbe una lettera alla volta.
test('l\'inizio dell\'email inserito dalla pagina in un campo cliccato toglie la proposta; battuto dall\'utente la tiene', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  const page = await testServer.openReady(openTab, PAGINA);
  await page.click('#e');
  await expect.poll(() => mostrata(app), { timeout: 8000 }).toBe(true);
  await page.waitForTimeout(1800);
  await page.evaluate(() => document.execCommand('insertText', false, 'chi'));
  expect(await page.inputValue('#e')).toBe('chi');
  await expect.poll(() => mostrata(app), { timeout: 4000 }).toBe(false);

  await page.evaluate(() => { document.getElementById('e').value = ''; });
  await expect.poll(() => mostrata(app), { timeout: 4000 }).toBe(true);
  await page.keyboard.type('chi');
  await page.waitForTimeout(600);
  expect(await page.inputValue('#e')).toBe('chi');
  expect(await mostrata(app)).toBe(true);
});

test('con l\'interruttore spento, o senza account, non compare niente; spegnerlo toglie quella a schermo', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  const page = await testServer.openReady(openTab, PAGINA);
  await page.click('#e');
  await expect.poll(() => mostrata(app), { timeout: 8000 }).toBe(true);
  await impostazioni(app, { propostaEmail: { attiva: false } });
  await expect.poll(() => mostrata(app)).toBe(false);

  await page.click('#altro');
  await page.click('#e');
  await page.waitForTimeout(800);
  expect(await mostrata(app)).toBe(false);

  await impostazioni(app, { propostaEmail: { attiva: true } });
  await accountFinto(app, '');
  await page.click('#altro');
  await page.click('#e');
  await page.waitForTimeout(800);
  expect(await mostrata(app)).toBe(false);
  expect(await nonLaTrova(page)).toMatchObject({ html: false, find: false, osservata: false });
});

test('in un riquadro della stessa origine la proposta sta sotto il campo del riquadro', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  const dentro = testServer.html('<!doctype html><body style="margin:0;padding:20px"><input id="u" name="username" style="width:260px;height:30px"></body>');
  const page = await testServer.openReady(openTab, `<!doctype html><body style="margin:0;padding:30px">
    <iframe id="r" src="${dentro}" style="margin-left:100px;margin-top:60px;width:400px;height:200px;border:5px solid #ccc"></iframe></body>`);
  const riquadro = page.frameLocator('#r');
  await riquadro.locator('#u').click();
  await expect.poll(() => mostrata(app), { timeout: 8000 }).toBe(true);
  const s = await stato(app);
  const r = await page.evaluate(() => {
    const f = document.getElementById('r');
    const fb = f.getBoundingClientRect();
    const u = f.contentDocument.getElementById('u').getBoundingClientRect();
    return { left: fb.left + f.clientLeft + u.left, bottom: fb.top + f.clientTop + u.bottom };
  });
  expect(Math.abs(s.bounds.x - (s.scheda.x + r.left * s.zoom))).toBeLessThanOrEqual(1);
  expect(Math.abs(s.bounds.y - (s.scheda.y + r.bottom * s.zoom))).toBeLessThanOrEqual(4);

  const vista = await vistaProposta(app);
  await page.waitForTimeout(600);
  await vista.click('#voce');
  await expect.poll(() => riquadro.locator('#u').inputValue()).toBe(EMAIL);
});

// Un modulo di accesso servito da un altro indirizzo: il suo frame non sa dove sta il riquadro, glielo dice la pagina.
const RIQUADRO = '<!doctype html><body style="margin:0;padding:20px"><input id="u" type="email" style="width:260px;height:30px"></body>';
const altraOrigine = (url) => url.replace('127.0.0.1', 'localhost');

// Il campo nella scheda: la sua misura dentro il riquadro più gli spostamenti dei riquadri, ciascuno col suo bordo.
async function campoNellaScheda(page, catena, campo) {
  let left = 0; let bottom = 0;
  const b = await campo.evaluate((el) => el.getBoundingClientRect());
  left += b.left; bottom += b.bottom;
  for (const ifr of catena) {
    const o = await ifr.evaluate((f) => {
      const r = f.getBoundingClientRect();
      const cs = getComputedStyle(f);
      return { x: r.left + f.clientLeft + parseFloat(cs.paddingLeft), y: r.top + f.clientTop + parseFloat(cs.paddingTop) };
    });
    left += o.x; bottom += o.y;
  }
  return { left, bottom };
}

async function sottoIlCampoDelRiquadro(app, page, catena, campo) {
  const s = await stato(app);
  const r = await campoNellaScheda(page, catena, campo);
  return { dx: Math.abs(s.bounds.x - (s.scheda.x + r.left * s.zoom)), dy: Math.abs(s.bounds.y - (s.scheda.y + r.bottom * s.zoom)) };
}

test('in un riquadro di un\'altra origine la proposta sta sotto il campo, segue la pagina e la scelta lo riempie', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  const dentro = altraOrigine(testServer.html(RIQUADRO));
  const page = await testServer.openReady(openTab, `<!doctype html><body style="margin:0;padding:30px;height:3000px">
    <iframe id="r" src="${dentro}" style="margin-left:100px;margin-top:60px;width:400px;height:200px;border:5px solid #ccc;padding:3px"></iframe></body>`);
  const riquadro = page.frameLocator('#r');
  await riquadro.locator('#u').click();
  await expect.poll(() => mostrata(app), { timeout: 8000 }).toBe(true);
  const misura = [[page.locator('#r')], riquadro.locator('#u')];
  const d = await sottoIlCampoDelRiquadro(app, page, ...misura);
  expect(d.dx).toBeLessThanOrEqual(1);
  expect(d.dy).toBeLessThanOrEqual(4);

  await page.evaluate(() => window.scrollBy(0, 25));
  await expect.poll(async () => (await sottoIlCampoDelRiquadro(app, page, ...misura)).dy, { timeout: 3000 }).toBeLessThanOrEqual(4);

  const vista = await vistaProposta(app);
  await expect(vista.locator('#email')).toHaveText(EMAIL);
  expect(await page.evaluate((e) => document.documentElement.outerHTML.includes(e), EMAIL)).toBe(false);
  expect(await riquadro.locator('#u').inputValue()).toBe('');
  await page.waitForTimeout(600);
  await vista.click('#voce');
  await expect.poll(() => riquadro.locator('#u').inputValue()).toBe(EMAIL);
  await expect.poll(() => mostrata(app)).toBe(false);
});

test('un riquadro di un\'altra origine che l\'utente non vede non fa comparire la proposta, nemmeno cliccandoci', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  const dentro = altraOrigine(testServer.html(RIQUADRO));
  const page = await testServer.openReady(openTab, `<!doctype html><body style="margin:0;padding:30px">
    <button style="position:absolute;left:40px;top:40px;width:300px;height:60px">Accetta</button>
    <iframe id="r" src="${dentro}" style="opacity:0.05;position:absolute;left:20px;top:20px;width:400px;height:100px;border:0"></iframe>
    <div id="velo" style="display:none;position:absolute;left:10px;top:10px;width:420px;height:120px;background:#fff;pointer-events:none"></div></body>`);
  await page.frameLocator('#r').locator('#u').click();
  await page.waitForTimeout(1200);
  expect(await mostrata(app)).toBe(false);
  await page.evaluate(() => { document.getElementById('r').style.opacity = '1'; });
  await expect.poll(() => mostrata(app), { timeout: 8000 }).toBe(true);
  // Coperto da un velo che lascia passare i clic: il clic arriva al campo, ma l'utente vede il velo (#1124 giro 5).
  await page.evaluate(() => { document.getElementById('velo').style.display = 'block'; });
  await expect.poll(() => mostrata(app), { timeout: 4000 }).toBe(false);
});

test('in un riquadro di un\'altra origine dentro un altro riquadro di un\'altra origine la proposta sta sotto il campo', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  const interno = testServer.html(RIQUADRO);
  const medio = altraOrigine(testServer.html(`<!doctype html><body style="margin:0;padding:10px">
    <iframe id="i" src="${interno}" style="margin-left:40px;width:340px;height:120px;border:2px solid #999"></iframe></body>`));
  const page = await testServer.openReady(openTab, `<!doctype html><body style="margin:0;padding:30px">
    <iframe id="r" src="${medio}" style="margin-left:50px;width:500px;height:220px;border:5px solid #ccc"></iframe></body>`);
  const campo = page.frameLocator('#r').frameLocator('#i').locator('#u');
  await campo.click();
  await expect.poll(() => mostrata(app), { timeout: 8000 }).toBe(true);
  const d = await sottoIlCampoDelRiquadro(app, page, [page.frameLocator('#r').locator('#i'), page.locator('#r')], campo);
  expect(d.dx).toBeLessThanOrEqual(1);
  expect(d.dy).toBeLessThanOrEqual(4);
});

test('in incognito si propone solo se l\'utente l\'ha chiesto, e mai sulle pagine di Filo', async ({ app }) => {
  const esiti = await app.evaluate(() => {
    const M = process.getBuiltinModule('module');
    const P = M._cache[Object.keys(M._cache).find((x) => /src[\\/]main[\\/]propostaEmail\.js$/.test(x))].exports._test;
    const mittente = (o) => ({ url: 'https://sito.example/', isIncognito: false, frame: { url: 'https://sito.example/login' },
      wc: { session: { isPersistent: () => true } }, ...o });
    return {
      normale: P.ammessa(mittente({}), {}),
      spenta: P.ammessa(mittente({}), { propostaEmail: { attiva: false } }),
      incognito: P.ammessa(mittente({ isIncognito: true }), {}),
      incognitoChiesta: P.ammessa(mittente({ isIncognito: true }), { propostaEmail: { incognito: true } }),
      // In Privacy ogni sito non fidato ha una sessione effimera sua: non è incognito.
      sessioneDelSito: P.ammessa(mittente({ wc: { session: { isPersistent: () => false } } }), {}),
      paginaDiFilo: P.ammessa(mittente({ url: 'filo://home/home.html', frame: { url: 'filo://home/home.html' } }), {}),
      file: P.ammessa(mittente({ frame: { url: 'file:///tmp/a.html' } }), {}),
    };
  });
  expect(esiti).toEqual({ normale: true, spenta: false, incognito: false, incognitoChiesta: true, sessioneDelSito: true, paginaDiFilo: false, file: false });
});

test('nella finestra in incognito niente proposta, finché l\'utente non la chiede anche lì', async ({ app, shell, testServer }) => {
  await accountFinto(app);
  await shell.evaluate(() => window.filoShell.openIncognito());
  const inIncognito = () => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito);
    return w && w._filoTabs ? { schede: w._filoTabs.tabs.length, mostrata: !!w._filoTabs.propostaEmail.mostrata } : { schede: 0, mostrata: false };
  });
  await expect.poll(async () => (await inIncognito()).schede, { timeout: 15_000 }).toBe(1);
  const url = testServer.html(PAGINA);
  await app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((x) => x._filoIncognito)._filoTabs.openTab(u), url);
  let page = null;
  await expect.poll(async () => {
    page = app.windows().find((w) => { try { return w.url() === url; } catch (_) { return false; } }) || null;
    return page ? page.evaluate(() => document.documentElement.dataset.filoReady === '1').catch(() => false) : false;
  }, { timeout: 10_000 }).toBe(true);

  await page.click('#e');
  await page.waitForTimeout(800);
  expect((await inIncognito()).mostrata).toBe(false);

  await impostazioni(app, { propostaEmail: { incognito: true } });
  await page.click('#altro');
  await page.click('#e');
  await expect.poll(async () => (await inIncognito()).mostrata, { timeout: 8000 }).toBe(true);
});

// Tornando alla scheda col campo ancora a fuoco la proposta rispecchia lo stato di adesso, non quello della sua comparsa.
async function vaiEtorna(app, openTab, shell, testServer, mentreSeiVia) {
  const davanti = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.activeId);
  const primo = await davanti();
  await openTab(altraOrigine(testServer.html('<!doctype html><body>altra</body>')));
  await expect.poll(() => mostrata(app), { timeout: 4000 }).toBe(false);
  await mentreSeiVia();
  await shell.evaluate((id) => window.filoShell.tabs.activate(id), primo);
  await expect.poll(() => davanti()).toBe(primo);
}

test('tornando alla scheda, la proposta segue l\'account e il tema di adesso', async ({ app, openTab, testServer, shell }) => {
  await accountFinto(app);
  await impostazioni(app, { theme: 'light' });
  const page = await testServer.openReady(openTab, PAGINA);
  await page.click('#e');
  await expect.poll(() => mostrata(app), { timeout: 8000 }).toBe(true);
  const vista = await vistaProposta(app);
  const sfondo = () => vista.evaluate(() => getComputedStyle(document.getElementById('riquadro')).backgroundColor);
  const chiaro = await sfondo();

  await vaiEtorna(app, openTab, shell, testServer, () => accountFinto(app, 'altro-account@example.org'));
  await expect.poll(() => mostrata(app), { timeout: 4000 }).toBe(true);
  await expect(vista.locator('#email')).toHaveText('altro-account@example.org');
  await page.waitForTimeout(600);
  await vista.click('#voce');
  await expect.poll(() => page.inputValue('#e')).toBe('altro-account@example.org');

  await page.fill('#e', '');
  await page.click('#altro');
  await page.click('#e');
  await expect.poll(() => mostrata(app), { timeout: 8000 }).toBe(true);
  await vaiEtorna(app, openTab, shell, testServer, () => impostazioni(app, { theme: 'dark' }));
  await expect.poll(() => mostrata(app), { timeout: 4000 }).toBe(true);
  await expect.poll(sfondo).not.toBe(chiaro);

  await vaiEtorna(app, openTab, shell, testServer, () => accountFinto(app, ''));
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => document.activeElement && document.activeElement.id)).toBe('e');
  expect(await mostrata(app), 'senza account collegato non compare niente').toBe(false);
});

test('spegnere la proposta in incognito toglie quella già a schermo nella finestra in incognito', async ({ app, shell, testServer }) => {
  await accountFinto(app);
  await impostazioni(app, { propostaEmail: { incognito: true } });
  await shell.evaluate(() => window.filoShell.openIncognito());
  const inIncognito = () => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito);
    return w && w._filoTabs ? { schede: w._filoTabs.tabs.length, mostrata: !!w._filoTabs.propostaEmail.mostrata } : { schede: 0, mostrata: false };
  });
  await expect.poll(async () => (await inIncognito()).schede, { timeout: 15_000 }).toBe(1);
  const url = testServer.html(PAGINA);
  await app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((x) => x._filoIncognito)._filoTabs.openTab(u), url);
  let page = null;
  await expect.poll(async () => {
    page = app.windows().find((w) => { try { return w.url() === url; } catch (_) { return false; } }) || null;
    return page ? page.evaluate(() => document.documentElement.dataset.filoReady === '1').catch(() => false) : false;
  }, { timeout: 10_000 }).toBe(true);
  await page.click('#e');
  await expect.poll(async () => (await inIncognito()).mostrata, { timeout: 8000 }).toBe(true);
  await impostazioni(app, { propostaEmail: { incognito: false } });
  await expect.poll(async () => (await inIncognito()).mostrata, { timeout: 4000 }).toBe(false);
});

const leggiOpzioni = (app) => app.evaluate(async () => ((await globalThis.SN_STORAGE.getSettings()) || {}).propostaEmail || null);

test('col tasto destro sulla proposta si inserisce l\'email o la si spegne', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  const page = await testServer.openReady(openTab, PAGINA);
  await page.click('#e');
  await expect.poll(() => mostrata(app), { timeout: 8000 }).toBe(true);
  const vista = await vistaProposta(app);

  await page.waitForTimeout(600);
  await vista.click('#voce', { button: 'right' });
  let menu = await menuAperto(app);
  expect(menu).not.toBeNull();
  expect(await vociDelMenu(menu)).toEqual(['Inserisci l\'email', 'Non propormela più']);
  // A icone come il resto del tasto destro (#2555.4), coi verbi e i tasti dell'elenco unico.
  const celle = await aspettaGriglia(app, ['Inserisci l\'email', 'Non propormela più']);
  expect(celle.map((c) => c.detto)).toEqual(['Inserisci l\'email · I', 'Non propormela più · S']);
  await fotoDelMenu(app, 'tests/.shots/menu-proposta-email.png');
  await scegliNelMenu(menu, 'Inserisci');
  await expect.poll(() => page.inputValue('#e')).toBe(EMAIL);

  await page.fill('#e', '');
  await page.click('#altro');
  await page.click('#e');
  await expect.poll(() => mostrata(app), { timeout: 8000, intervals: [20] }).toBe(true);
  // Appena comparsa inserire non potrebbe funzionare (#1536): la voce non c'è, spegnerla sì.
  await vista.click('#voce', { button: 'right' });
  menu = await menuAperto(app);
  expect(await vociDelMenu(menu)).toEqual(['Non propormela più']);
  await scegliNelMenu(menu, 'Non propormela');
  await expect.poll(() => leggiOpzioni(app)).toMatchObject({ attiva: false });
  await expect.poll(() => mostrata(app)).toBe(false);
});

test('in Preferenze, nelle impostazioni avanzate, la proposta si spegne e si riaccende', async ({ app, openTab }) => {
  const pref = await openTab('filo://preferences/preferences.html');
  const attiva = pref.locator('#sec-advanced #sec-proposta-email #propostaEmailAttiva');
  const incognito = pref.locator('#sec-advanced #sec-proposta-email #propostaEmailIncognito');
  await expect(attiva).toBeChecked();
  await expect(incognito).not.toBeChecked();
  await attiva.uncheck();
  await expect.poll(() => leggiOpzioni(app)).toMatchObject({ attiva: false });
  await expect(incognito).toBeDisabled();
  await attiva.check();
  await incognito.check();
  await expect.poll(() => leggiOpzioni(app)).toMatchObject({ attiva: true, incognito: true });
});

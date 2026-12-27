// #3493 — il lettore dei file di testo e di codice: aprire e guardare non tocca il file, un cambio tocca solo il suo
// pezzo, l'originale torna, e le password non arrivano al modello. Si asserisce sul file su disco e su ciò che è partito.

import { test, expect, aspettaFinestra } from './fixtures/electron.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { davanti, menuDi } from './helpers/menuContestuale.mjs';
import { writeFileSync, readFileSync, appendFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const leggi = (p) => readFileSync(p, 'utf8');
const scatta = (page, nome) => page.screenshot({ path: `tests/.shots/lettore-${nome}.png` }).catch(() => {});

const PHP = `<?php\r
/** Impostazioni del sito */\r
define( 'DB_NAME', 'ceramiche_wp' );\r
define( 'DB_PASSWORD', 'vecchiaPass!2024' );\r
define( 'DB_HOST', 'localhost' );\r
ini_set( 'upload_max_filesize', '8M' );\r
`;
const MD = '# Le misure\n\nLeggi **prima** [lo script](analisi.py).\n\n- [ ] scarica i dati\n- [x] leggi le istruzioni\n';
const CSV = 'campione;peso;data\nA;12,5;2026-01-02\nB;9,1;2026-01-03\nC;;2026-01-04\nD;30,2;2026-01-05\n';
const JSON_ = '{\n  "nome": "Filo",\n  "porta": 8080,\n  "opzioni": { "tema": "scuro" }\n}\n';
const riga = (i) => `2026-12-26 02:${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')} ${i === 40 ? 'ERROR copia fallita' : `INFO copiato ${i}`}\n`;
const LOG = Array.from({ length: 300 }, (_, i) => riga(i)).join('');

const viste = new Set();
async function apri(app, file) {
  await app.evaluate(async (_e, p) => {
    const rq = process.mainModule.require;
    const win = rq('electron').BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    await rq(rq('node:path').join(process.cwd(), 'src/main/services/fileCodice.js')).apriInSchede([p], win);
  }, file);
  const page = await aspettaFinestra(app, (w) => /codice\.html\?f=/.test(w.url()) && !viste.has(w), `la scheda di ${file} non è nata`);
  viste.add(page);
  await page.waitForFunction(() => window.__filoCodice && window.__filoCodice.vista());
  await expect(page.locator('.sn-sidebar-casella .sn-sidebar-input textarea')).toBeVisible({ timeout: 10_000 });
  return page;
}
const forma = (page) => page.evaluate(() => window.__filoCodice.mostrata() || 'testo');
const bottoneForma = (page) => page.locator('#colonna [data-elemento="forma"]');
const casella = (page) => page.locator('.sn-sidebar-casella .sn-sidebar-input textarea');

// Un modello finto che risponde sempre `testo`, e tiene ciò che ha ricevuto dopo il cancello di Filo.
const modello = (app, testo) => app.evaluate(async (_e, text) => {
  const models = Object.fromEntries(Object.values(globalThis.SN_CONST.ACTIONS).map((k) => [k, 'deepseek-flash']));
  await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models, modelRegistry: globalThis.SN_TEST_MODELS.registry });
  globalThis.__visti = [];
  const finto = async ({ attempts, messages }) => {
    globalThis.__visti.push(JSON.stringify(messages));
    return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text };
  };
  globalThis.SN_PROVIDERS.completeWithFallback = finto;
  globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
}, testo);
const partito = async (app) => (await app.evaluate(() => globalThis.__visti)).join('\n');
const nomiDelMenu = async (page, dove) => {
  await dove.click({ button: 'right' });
  const menu = menuDi(page);
  await menu.locator('.sn-menu').first().waitFor();
  const nomi = await menu.valuta(() => [...document.querySelectorAll('.sn-menu .sn-menu-row-btn, .sn-menu .sn-menu-item')].filter((x) => !x.hidden).map((x) => x.getAttribute('aria-label') || x.textContent.trim()));
  return { menu, nomi };
};

test('ogni file si apre nella sua forma, e guardarlo, ordinarlo o battere un tasto per sbaglio non lo tocca', async ({ app }) => {
  const dir = cartellaTemporanea('filo-lettore-');
  const casi = [['config.php', PHP, 'testo'], ['LEGGIMI.md', MD, 'markdown'], ['misure.csv', CSV, 'tabella'], ['dati.json', JSON_, 'voci'], ['backup.log', LOG, 'log']];
  for (const [nome, testo, attesa] of casi) {
    const file = join(dir, nome);
    writeFileSync(file, testo);
    const t0 = Date.now();
    const page = await apri(app, file);
    console.log(`[misura] ${nome} aperto in ${Date.now() - t0} ms`);
    expect(await forma(page), nome).toBe(attesa);
    await page.keyboard.type('ciao');
    await expect(page.locator('.sn-sidebar-casella .sn-sidebar-input textarea')).toHaveValue('ciao');
    if (attesa === 'tabella') {
      await page.locator('.lf-t-col', { hasText: 'peso' }).click();
      await expect(page.locator('.lf-t-riga').first()).toContainText('9,1');
    }
    if (attesa !== 'testo') {
      await bottoneForma(page).click();
      await expect.poll(() => forma(page)).toBe('testo');
      await bottoneForma(page).click();
      await expect.poll(() => forma(page)).toBe(attesa);
    }
    await page.waitForTimeout(900);
    expect(leggi(file), `${nome} è rimasto com'era`).toBe(testo);
  }
});

test('un valore cambiato nella sua forma cambia solo quello nel file, e «Torna com\'era» rimette l\'originale', async ({ app }) => {
  const dir = cartellaTemporanea('filo-lettore-');
  const csv = join(dir, 'misure.csv');
  writeFileSync(csv, CSV);
  let page = await apri(app, csv);
  await page.locator('.lf-t-riga', { hasText: '9,1' }).locator('.lf-t-cella').nth(1).dblclick();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('10;5');
  await page.keyboard.press('Enter');
  await expect.poll(() => leggi(csv)).toBe(CSV.replace('9,1', '"10;5"'));
  // Col cursore fuori dal testo Ctrl+Z disfa il file, non torna alla pagina di prima.
  await page.keyboard.press('Control+z');
  await expect.poll(() => leggi(csv)).toBe(CSV);
  await page.keyboard.press('Control+y');
  await expect.poll(() => leggi(csv)).toBe(CSV.replace('9,1', '"10;5"'));
  await page.locator('#colonna [data-elemento="cambi"]').click();
  await expect(page.locator('#fianco')).toContainText('Il resto è identico');
  await scatta(page, 'cambi');
  await page.locator('#fianco').getByText('Torna com\'era').click();
  await expect.poll(() => leggi(csv)).toBe(CSV);

  const md = join(dir, 'LEGGIMI.md');
  writeFileSync(md, MD);
  page = await apri(app, md);
  await page.locator('.lf-md input[type="checkbox"]').first().click();
  await expect.poll(() => leggi(md)).toBe(MD.replace('- [ ]', '- [x]'));
  await page.keyboard.press('Control+z');
  await expect.poll(() => leggi(md)).toBe(MD);

  const json = join(dir, 'dati.json');
  writeFileSync(json, JSON_);
  page = await apri(app, json);
  await page.locator('.lf-v-riga', { hasText: 'porta' }).locator('.lf-v-valore').dblclick();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('9090');
  await page.keyboard.press('Enter');
  await expect.poll(() => leggi(json)).toBe(JSON_.replace('8080', '9090'));
  await page.keyboard.press('Control+z');
  await expect.poll(() => leggi(json)).toBe(JSON_);
});

test('chiesto a Filo: la password nuova finisce nel file, né lei né la vecchia arrivano al modello, il resto è identico', async ({ app }) => {
  const file = join(cartellaTemporanea('filo-lettore-'), 'config.php');
  writeFileSync(file, PHP);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.HELP]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__visti = [];
    const finto = async ({ attempts, messages }) => {
      globalThis.__visti.push(JSON.stringify(messages));
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: JSON.stringify({
        text: 'Fatto.', status: 'done',
        formatta: [
          { op: 'sostituisci', cerca: '\'DB_PASSWORD\', \'[dato riservato]\'', con: '\'DB_PASSWORD\', \'[dato riservato]\'' },
          { op: 'sostituisci', cerca: '\'8M\'', con: '\'64M\'' },
        ],
      }) };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  });
  const page = await apri(app, file);
  await expect(page.locator('.cd-colori')).not.toContainText('vecchiaPass');
  const campo = page.locator('.sn-sidebar-casella .sn-sidebar-input textarea');
  await campo.fill('cambia la password del database in Nuov4Chiave!88 e porta il limite di caricamento a 64 MB');
  await campo.press('Enter');
  const atteso = PHP.replace('vecchiaPass!2024', 'Nuov4Chiave!88').replace('8M', '64M');
  await expect.poll(() => leggi(file), { timeout: 10_000 }).toBe(atteso);
  const partito = (await app.evaluate(() => globalThis.__visti)).join('\n');
  expect(partito).toContain('upload_max_filesize');
  expect(partito).not.toContain('vecchiaPass');
  expect(partito).not.toContain('Nuov4Chiave');
  await scatta(page, 'password');
  await page.locator('.ed-toast .ed-toast-action').first().click();
  await expect.poll(() => leggi(file)).toBe(PHP);
});

test('una password scritta in un modo comune è coperta, non parte nemmeno a pezzi, e la sua riga si fa cambiare a Filo', async ({ app }) => {
  const dir = cartellaTemporanea('filo-lettore-');
  const righe = {
    'zqxa efgh ijkl mnop': 'MAIL_PASSWORD=zqxa efgh ijkl mnop', zqxb12: 'DB_PASSWORD_PROD=zqxb12', zqxc12: 'CONN="Server=a;User Id=b;Password=zqxc12;"',
    zqxd12: 'URL=https://h.example/d?user=a&password=zqxd12', zqxe12: 'password: zqxe12 (nuova)', zqxf12: 'chiave_api = zqxf12',
  };
  // L'ultima riga la toglie solo il cancello di Filo: sullo schermo si legge, e si deve poter cambiare lo stesso.
  const testo = `APP=x\n${Object.values(righe).join('\n')}\nPORT=3000\nIl codice del cancello è 4829\n`;
  const file = join(dir, 'config.txt');
  writeFileSync(file, testo);
  await modello(app, JSON.stringify({ text: 'Fatto.', status: 'done', formatta: [
    { op: 'sostituisci', cerca: 'DB_PASSWORD_PROD=[dato riservato]', con: '# database\nDB_PASSWORD_PROD=[dato riservato]' },
    { op: 'sostituisci', cerca: 'Il codice del cancello è [dato riservato]', con: 'Cancello: [dato riservato]' },
  ] }));
  let page = await apri(app, file);
  const visibile = await page.locator('.cd-colori').innerText();
  expect(visibile).toContain('DB_PASSWORD_PROD=••••••');
  await casella(page).fill('metti un commento sopra la password del database e accorcia la riga del cancello');
  await casella(page).press('Enter');
  await expect.poll(() => leggi(file)).toBe(testo.replace('DB_PASSWORD_PROD', '# database\nDB_PASSWORD_PROD').replace('Il codice del cancello è', 'Cancello:'));
  const visti = await partito(app);
  expect(visti).toContain('PORT=3000');
  for (const v of [...Object.keys(righe), 'ijkl', '4829']) {
    if (v !== '4829') expect(visibile, `${v} sullo schermo`).not.toContain(v);
    expect(visti, `${v} verso il modello`).not.toContain(v);
  }

  const md = join(dir, 'accessi.md');
  writeFileSync(md, '# Accessi\n\nPassword del router: zqxg12\n');
  page = await apri(app, md);
  await expect(page.locator('.lf-md')).toContainText('Password del router');
  await expect(page.locator('.lf-md')).not.toContainText('zqxg12');
  await page.locator('.lf-md .lf-coperto').click();
  await expect(page.locator('.lf-md')).toContainText('zqxg12');
});

test('«Spiega» non manda le password; da sola parte solo col livello «Tutto in anticipo», mai per tabelle e log né in incognito', async ({ app, shell }) => {
  const dir = cartellaTemporanea('filo-lettore-');
  const scrivi = (nome, testo) => { writeFileSync(join(dir, nome), testo); return join(dir, nome); };
  await modello(app, 'Impostazioni di un sito.');
  const livello = (l) => app.evaluate((_e, x) => globalThis.SN_STORAGE.updateSettings({ security: { privacy: { livello: x } } }), l);
  await livello('anticipo');
  let page = await apri(app, scrivi('uno.php', PHP));
  await expect(page.locator('.cd-cosa')).toHaveText('Impostazioni di un sito.');
  let visti = await partito(app);
  expect(visti).toContain('DB_PASSWORD');
  expect(visti).not.toContain('vecchiaPass');

  await apri(app, scrivi('misure.csv', CSV));
  page = await apri(app, scrivi('backup.log', LOG));
  await expect(page.locator('.cd-cosa')).toContainText('1 errore');
  await livello('delicate');
  page = await apri(app, scrivi('due.php', PHP.replace('ceramiche_wp', 'negozio_wp')));
  await expect(page.locator('.cd-cosa')).toHaveText('Spiega');
  await page.waitForTimeout(500);
  visti = await partito(app);
  for (const x of ['2026-01-03', 'copia fallita', 'negozio_wp']) expect(visti).not.toContain(x);
  await page.locator('.cd-cosa').getByText('Spiega').click();
  await expect(page.locator('.cd-cosa')).toHaveText('Impostazioni di un sito.');
  visti = await partito(app);
  expect(visti).toContain('negozio_wp');
  expect(visti).not.toContain('vecchiaPass');

  await livello('anticipo');
  await shell.evaluate(() => window.filoShell.openIncognito());
  await aspettaFinestra(app, (w) => w.url().includes('incognito=1'), 'la finestra in incognito non è nata');
  const privato = scrivi('tre.php', PHP.replace('ceramiche_wp', 'segreto_wp'));
  await app.evaluate(async (_e, p) => {
    const rq = process.mainModule.require;
    const win = rq('electron').BrowserWindow.getAllWindows().find((w) => w._filoTabs && w._filoTabs.incognito);
    await rq(rq('node:path').join(process.cwd(), 'src/main/services/fileCodice.js')).apriInSchede([p], win);
  }, privato);
  page = await aspettaFinestra(app, (w) => /codice\.html\?f=/.test(w.url()) && !viste.has(w), 'il file in incognito non si è aperto');
  viste.add(page);
  await expect(page.locator('.cd-cosa')).toHaveText('Spiega', { timeout: 10_000 });
  await page.waitForTimeout(500);
  expect(await partito(app)).not.toContain('segreto_wp');
});

test('una riga trascinata nella casella resta nel file', async ({ app }) => {
  const file = join(cartellaTemporanea('filo-lettore-'), 'nota.txt');
  writeFileSync(file, 'Prima riga importante\nSeconda riga\n');
  const page = await apri(app, file);
  await davanti(app, page);
  const t = await page.evaluate(() => {
    const v = window.__filoCodice.vista();
    v.textarea.focus();
    v.seleziona(0, 21);
    const b = v.textarea.getBoundingClientRect();
    const s = getComputedStyle(v.textarea);
    return { x: b.x + parseFloat(s.paddingLeft) + 60, y: b.y + parseFloat(s.paddingTop) + 10 };
  });
  const c = await casella(page).boundingBox();
  await page.mouse.move(t.x, t.y);
  await page.mouse.down();
  await page.mouse.move(t.x + 20, t.y + 40, { steps: 5 });
  await page.mouse.move(c.x + 60, c.y + 10, { steps: 12 });
  await page.mouse.up();
  await expect(casella(page)).toHaveValue(/Prima riga importante/);
  await page.waitForTimeout(900);
  expect(leggi(file)).toBe('Prima riga importante\nSeconda riga\n');
});

test('il tasto destro tiene tutte le sue voci: i separatori, le versioni di prima, il file di un link', async ({ app }) => {
  const dir = cartellaTemporanea('filo-lettore-');
  const csv = join(dir, 'misure.csv');
  writeFileSync(csv, CSV);
  // Quattro sedute a un'ora l'una dall'altra: ognuna tiene la versione di prima.
  await app.evaluate(async (_e, [f, base]) => {
    const rq = process.mainModule.require;
    const O = rq(rq('node:path').join(process.cwd(), 'src/main/services/originaliFile.js'));
    for (let i = 0; i < 4; i++) {
      const b = Buffer.from(`${base}E${i};1;2026-01-06\n`);
      await O.primaDiScrivere(f, b, { adesso: Date.now() - (6 - i) * 3600_000 });
      rq('node:fs').writeFileSync(f, b);
    }
  }, [csv, CSV]);
  let page = await apri(app, csv);
  await davanti(app, page);
  let m = await nomiDelMenu(page, bottoneForma(page));
  for (const x of ['virgola', 'tabulazione', 'barra verticale']) expect(m.nomi).toContainEqual(expect.stringContaining(x));
  await m.menu.locator('.sn-menu').first().screenshot({ path: 'tests/.shots/lettore-menu-separatori.png' }).catch(() => {});
  await page.keyboard.press('Escape');
  m = await nomiDelMenu(page, page.locator('#colonna [data-elemento="cambi"]'));
  expect(m.nomi.filter((x) => x.startsWith('Torna alla versione'))).toHaveLength(3);

  writeFileSync(join(dir, 'dati.json'), JSON_);
  page = await apri(app, join(dir, 'dati.json'));
  await davanti(app, page);
  m = await nomiDelMenu(page, page.locator('.lf-v-riga', { hasText: 'porta' }));
  expect(m.nomi).toContainEqual(expect.stringMatching(/percorso della voce/i));

  writeFileSync(join(dir, 'LEGGIMI.md'), MD);
  writeFileSync(join(dir, 'analisi.py'), 'print(1)\n');
  page = await apri(app, join(dir, 'LEGGIMI.md'));
  await davanti(app, page);
  m = await nomiDelMenu(page, page.locator('.lf-md a', { hasText: 'lo script' }));
  await m.menu.locator(`[aria-label="${m.nomi.find((x) => /^Apri/.test(x))}"]`).first().click();
  await aspettaFinestra(app, async (w) => /codice\.html\?f=/.test(w.url()) && !viste.has(w), 'il file del link non si è aperto');
});

test('centomila righe: la tabella si apre e una cella cambiata è sul disco in pochi secondi', async ({ app }) => {
  test.setTimeout(180_000);
  const file = join(cartellaTemporanea('filo-lettore-'), 'misure.csv');
  const testo = `id;nome;valore\n${Array.from({ length: 100_000 }, (_, i) => `${i};nome ${i};luogo di raccolta numero ${i}`).join('\n')}\n`;
  writeFileSync(file, testo);
  const da = Date.now();
  const page = await apri(app, file);
  await expect(page.locator('.lf-t-riga').first()).toContainText('nome 0');
  const aperta = Date.now() - da;
  await page.locator('.lf-t-riga').first().locator('.lf-t-cella').nth(1).dblclick();
  await page.keyboard.type('77');
  const cambiata = Date.now();
  await page.keyboard.press('Enter');
  await expect.poll(() => leggi(file) === testo.replace('0;nome 0;', '0;77;'), { timeout: 60_000, intervals: [100] }).toBe(true);
  const salvata = Date.now() - cambiata;
  console.log(`[misura] 100.000 righe: aperte in ${aperta} ms, una cella salvata in ${salvata} ms`);
  // Prima erano 29 e 15 secondi: il margine è per una macchina carica.
  expect(aperta).toBeLessThan(10_000);
  expect(salvata).toBeLessThan(6000);
});

test('un apice tolto per sbaglio: la proposta lo rimette, e Ctrl+Z toglie la proposta', async ({ app }) => {
  const file = join(cartellaTemporanea('filo-lettore-'), 'config.php');
  writeFileSync(file, PHP);
  const page = await apri(app, file);
  await page.evaluate(() => { const v = window.__filoCodice.vista(); const i = v.valore().indexOf('\'localhost\''); v.seleziona(i + 10, i + 11); v.textarea.focus(); });
  await page.keyboard.press('Backspace');
  const rotto = PHP.replace('\'localhost\'', '\'localhost');
  await expect.poll(() => leggi(file)).toBe(rotto);
  const proposta = page.locator('.cd-proposta');
  await expect(proposta).toHaveText('Rimetti l\'apice alla riga 5', { timeout: 5000 });
  await scatta(page, 'guasto');
  await proposta.click();
  await expect.poll(() => leggi(file)).toBe(PHP);
  await expect(proposta).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect.poll(() => leggi(file)).toBe(rotto);
});

test('un log parte dal fondo e segue ciò che un altro programma ci scrive, senza scriverci sopra', async ({ app }) => {
  const file = join(cartellaTemporanea('filo-lettore-'), 'backup.log');
  writeFileSync(file, LOG);
  const page = await apri(app, file);
  const inFondo = () => page.evaluate(() => window.__filoCodice.vista().inFondo());
  await expect.poll(inFondo).toBe(true);
  appendFileSync(file, riga(300));
  await expect(page.locator('.cd-colori')).toContainText('copiato 300', { timeout: 8000 });
  await expect.poll(inFondo).toBe(true);
  await page.locator('.cd-cosa').getByText('1 errore').click();
  await expect(page.locator('.cd-colori')).toContainText('ERROR copia fallita');
  await expect(page.locator('#inFondo')).toBeHidden();
  appendFileSync(file, riga(301));
  // Chi è risalito a leggere resta dov'è, e un tasto lo riporta in fondo.
  await expect(page.locator('#inFondo')).toBeVisible({ timeout: 8000 });
  await expect(page.locator('.cd-colori')).toContainText('ERROR copia fallita');
  await scatta(page, 'log-risalito');
  await page.locator('#inFondo').click();
  await expect(page.locator('.cd-colori')).toContainText('copiato 301');
  await page.keyboard.type('x');
  expect(leggi(file)).toBe(LOG + riga(300) + riga(301));
});

test('un file lasciato sulla fila delle schede in incognito si apre e si cambia, e nei dati di Filo non ne resta il nome', async ({ app, shell }) => {
  const file = join(cartellaTemporanea('filo-lettore-'), 'referto-privato.txt');
  writeFileSync(file, 'uno\ndue\n');
  await shell.evaluate(() => window.filoShell.openIncognito());
  const barra = await aspettaFinestra(app, (w) => w.url().includes('incognito=1'), 'la finestra in incognito non è nata');
  await barra.waitForFunction(() => window.SN_RILASCIO_VISTA && document.documentElement.dataset.incognito === '1');
  const s = await barra.context().newCDPSession(barra);
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x: 600, y: 15, data: { items: [], files: [file], dragOperationsMask: 1 } });
  const page = await aspettaFinestra(app, (w) => /codice\.html\?f=/.test(w.url()), 'il file lasciato sulla fila non si è aperto');
  await page.waitForFunction(() => window.__filoCodice && window.__filoCodice.vista());
  await page.evaluate(() => { const v = window.__filoCodice.vista(); v.textarea.focus(); v.seleziona(3, 3); });
  await page.keyboard.type('!');
  await expect.poll(() => leggi(file)).toBe('uno!\ndue\n');
  await expect(page.locator('#colonna [data-elemento="cambi"]')).toBeVisible();
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  const conIlNome = readdirSync(dati, { recursive: true, withFileTypes: true }).filter((x) => x.isFile())
    .map((x) => join(x.parentPath, x.name)).filter((p) => { try { return readFileSync(p).includes('referto-privato'); } catch { return false; } });
  expect(conIlNome).toEqual([]);
});

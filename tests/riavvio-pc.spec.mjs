// #4308 — il riavvio che Windows aspetta, dall'app vera con un Windows finto: il comando che riavvia è un contatore, e il
// PC che si spegne è il processo ucciso. Le condizioni del riavvio automatico stanno in tests/unit/riavvioPcGiro.test.mjs.

import { test, expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { accantoAperta } from './helpers/chatAccanto.mjs';
import { home } from './helpers/chatFinta.mjs';
import { homeIntera } from './helpers/tastiHome.mjs';
import { davanti, menuDi } from './helpers/menuContestuale.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';

const SHOTS = 'tests/.shots';
mkdirSync(SHOTS, { recursive: true });
const ICONA = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

// Excel con un documento non salvato e Premiere che lavora. `__pc.finestre` è ciò che Windows vede aperto.
const windowsFinto = (app) => app.evaluate((_e, icona) => {
  const f = (nome, p, titolo) => ({ h: `h${p}`, p, exe: `C:\\Programmi\\${nome}.exe`, app: '', titolo, nome, appesa: false, chiede: false });
  const pc = globalThis.__pc = { finestre: [f('Excel', 11, 'Conti.xlsx - Excel'), f('Premiere', 12, 'Nozze - Premiere')], chiuse: [], riaperti: [], davanti: [], riavvii: 0, letture: 0, avviato: 0, fermoS: 5, pausa: 120, suChiudi: null };
  globalThis.SN_RIAVVIO_PC_MAIN.imposta({
    adatto: () => true, aspetta: async () => ({ aspetta: true, quali: ['kb1'] }),
    stato: async () => {
      pc.letture += 1;
      return { aspetta: true, quali: ['kb1'], installa: false, scade: null, finestre: pc.finestre, copia: false, utenti: false, stampa: false, ascolta: false, corrente: true, password: true,
        misura: { ora: pc.letture * 60000, rete: 0, processi: [{ p: 12, a: 1, e: 'C:\\Programmi\\Premiere.exe', c: pc.finestre.length ? pc.letture * 50 : 0, b: 0 }] } };
    },
    finestre: async () => ({ finestre: pc.finestre, copia: false }), ritorno: async () => ({ cartelle: [], recenti: ['C:\\Lavoro\\Conti.xlsx'], vicino: [] }), esito: async () => ({ aspetta: false, male: 0 }), suona: async () => false,
    chiudi: async (w) => {
      pc.chiuse.push(...w.map((x) => x.nome));
      pc.finestre = pc.finestre.filter((x) => x.nome === 'Excel').map((x) => ({ ...x, chiede: true }));
      return Object.fromEntries(w.map((x) => [`${x.h}:${x.p}`, 'chiesto']));
    },
    davanti: async (w) => { pc.davanti.push(w.nome); }, riavvia: async () => { pc.riavvii += 1; return true; }, riapriUnaVolta: async () => true,
    riapri: async (g) => { pc.riaperti.push([g.nome, g.documenti]); pc.finestre = [...pc.finestre, f(g.nome, 20 + pc.riaperti.length, g.nome)]; return true; },
    apriCartella: async () => true, vicino: () => [], icona: async () => icona, bios: async () => false, fermoS: () => pc.fermoS, avviato: () => pc.avviato, notifica: () => {},
    pausa: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, pc.pausa))),
  });
}, ICONA);
const pc = (app, k) => app.evaluate((_e, k2) => globalThis.__pc[k2], k);
const giro = (app) => app.evaluate(() => globalThis.SN_RIAVVIO_PC_MAIN.giro());
const carta = (page) => page.locator('#accade .dash-carta', { hasText: 'Windows' });
async function dueTemi(page, nome) {
  for (const [t, coda] of [['dark', '-scuro'], ['light', '']]) {
    await page.evaluate((theme) => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme } }), t);
    await expect(page.locator('html')).toHaveAttribute('data-sn-theme', t);
    await page.screenshot({ path: `${SHOTS}/riavvio-${nome}${coda}.png` });
  }
}

const PAGINA = '<!doctype html><html><head><title>Lettera</title></head><body><form method="post"><textarea name="messaggio" id="messaggio"></textarea></form></body></html>';

test('«Riavvia adesso» dice cosa si chiude, si ferma alla domanda di Excel, e dopo il riavvio schede, testi e programmi sono al loro posto', async ({ testServer }) => {
  test.setTimeout(150_000);
  const userData = cartellaTemporanea('filo-riavvio-');
  const lancia = (...prima) => electron.launch({ args: [...prima, ...argomentiScala, '.'], env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' } });
  const url = testServer.html(PAGINA);
  let app = await lancia();
  try {
    let casa = await home(app);
    await homeIntera(app);
    await windowsFinto(app);
    // Un testo a metà in un sito, in una scheda sua.
    const shell = await primaFinestra(app);
    await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
    let sito;
    await expect.poll(() => { sito = app.windows().find((w) => w.url() === url); return !!sito; }, { timeout: 15_000 }).toBe(true);
    await sito.locator('#messaggio').click();
    await sito.keyboard.type('cara zia, ti scrivo');
    await expect.poll(() => app.evaluate(async () => { const rq = process.mainModule.require; return (await rq(rq('node:path').join(process.cwd(), 'src/main/services/testoDeiCampi.js')).stato()).campi; }), { timeout: 8000 }).toBe(1);
    // Un capitolo nell'Editor e una frase a metà nella home: Filo li conserva, quindi non sono fra ciò che si perde.
    await shell.evaluate(() => window.filoShell.tabs.open('filo://editor/editor.html'));
    const editor = async () => { let ed; await expect.poll(() => { ed = app.windows().find((w) => w.url().startsWith('filo://editor')); return !!ed; }, { timeout: 15_000 }).toBe(true); return ed; };
    await (await editor()).locator('#doc').click();
    await (await editor()).keyboard.type('Nacqui a Cuneo.');
    // Chat pura e Ricorrenti tengono la loro casella nella memoria del browser.
    const pagina = async (nome) => { let p; await expect.poll(() => { p = app.windows().find((w) => w.url().startsWith(`filo://${nome}/`)); return !!p; }, { timeout: 20_000 }).toBe(true); return p; };
    for (const nome of ['chatpura', 'ricorrenti']) await shell.evaluate((n) => window.filoShell.tabs.open(`filo://${n}/${n}.html`), nome);
    await (await pagina('chatpura')).locator('#domanda').fill('quale modello costa meno');
    // La scheda silenziata e la chat accanto alla pagina tornano com'erano.
    await app.evaluate(({ BrowserWindow }, u) => {
      const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      t.toggleMute(t.tabs.find((s) => s.url === u).id);
      t.activate(t.tabs.find((s) => s.url === u).id);
      t.chatAccanto.comanda('apri');
    }, url);
    await expect.poll(() => accantoAperta(app)).toBe(true);
    await davanti(app, casa);
    await casa.locator('#input').click();
    await casa.keyboard.type('domani ricordami di');
    await casa.waitForTimeout(2000); // l'Editor e la casella salvano da soli poco dopo l'ultimo tasto

    await giro(app);
    const c = carta(casa);
    await expect(c).toContainText('Windows vuole riavviarsi per finire un aggiornamento');
    await expect(c.locator('.dash-carta-stato')).toHaveAttribute('title', /perché sono aperti Excel e Premiere/);
    await expect(c.locator('.dash-carta-az')).toHaveText(['Riavvia adesso', 'Più tardi']);
    await dueTemi(casa, 'carta');
    await c.click({ button: 'right', position: { x: 10, y: 10 } });
    await expect(menuDi(casa).principale).toBeVisible();
    expect(await menuDi(casa).vociScritte()).toEqual(expect.arrayContaining(['Ricordamelo stasera', 'Apri Windows Update', 'Non riavviare più da solo', 'Apri nel filo']));
    await menuDi(casa).tastiera.press('Escape');

    const tasto = c.getByRole('button', { name: 'Riavvia adesso' });
    const prima = await tasto.boundingBox();
    await tasto.click();
    const conferma = c.getByRole('button', { name: 'Chiudi e riavvia' });
    await expect(conferma).toBeVisible();
    expect(Math.round((await conferma.boundingBox()).y), 'il tasto resta dov’era').toBe(Math.round(prima.y));
    await expect(c.locator('.dash-carta-voce')).toHaveText([/Premiere sta lavorando: chiudendolo si interrompe/, /Excel.*Conti\.xlsx/]);
    await expect(c).toContainText('Dopo il riavvio il PC chiede la password');
    await dueTemi(casa, 'elenco');
    await c.locator('.dash-carta-voce', { hasText: 'Excel' }).click();
    await expect.poll(() => pc(app, 'davanti')).toEqual(['Excel']);
    await c.locator('.dash-carta-voce', { hasText: 'Premiere' }).click({ button: 'right' });
    await menuDi(casa).scegli('Non riaprirlo dopo');
    await expect(c.locator('.dash-carta-voce', { hasText: 'Premiere' })).toContainText('non lo riapro');

    await conferma.click();
    await expect(c).toContainText('Excel ti chiede se salvare. Rispondi lì, poi continuo io.');
    await dueTemi(casa, 'attende');
    expect(await pc(app, 'riavvii'), 'con la domanda aperta non riavvia').toBe(0);
    // Il nome di un programma lo sceglie chi l'ha fatto: «Apri nel filo» lo porta in chat come testo di altri.
    await c.click({ button: 'right', position: { x: 10, y: 10 } });
    await menuDi(casa).scegli('Apri nel filo');
    await expect.poll(() => app.evaluate(async () => (await globalThis.SN_FILO_CHATS.list()).flatMap((x) => x.messages || []).filter((m) => /Excel ti chiede/.test(m.text)).map((m) => m.esterno))).toEqual(['dal nome di un programma del computer']);
    await (await pagina('ricorrenti')).locator('#detto').fill('ogni lunedì guarda le strade chiuse');
    // L'utente salva, e Excel si chiude.
    await app.evaluate(() => { globalThis.__pc.finestre = []; });
    await expect.poll(() => pc(app, 'riavvii'), { timeout: 20_000 }).toBe(1);

    // Il PC si spegne: il processo muore senza le sue uscite.
    process.kill(app.process().pid, 'SIGKILL');
    await chiudiApp(app, { tetto: 1000 });
    app = await lancia('-r', fileURLToPath(new URL('helpers/dopoIlRiavvio.cjs', import.meta.url)));
    casa = await home(app);
    await expect.poll(() => { sito = app.windows().find((w) => w.url() === url); return !!sito; }, { timeout: 20_000 }).toBe(true);
    await expect(sito.locator('#messaggio')).toHaveValue('cara zia, ti scrivo', { timeout: 15_000 });
    await expect((await editor()).locator('#doc')).toHaveText('Nacqui a Cuneo.', { timeout: 15_000 });
    await expect(casa.locator('#input')).toHaveValue('domani ricordami di', { timeout: 15_000 });
    await expect((await pagina('chatpura')).locator('#domanda')).toHaveValue('quale modello costa meno', { timeout: 15_000 });
    await expect((await pagina('ricorrenti')).locator('#detto')).toHaveValue('ogni lunedì guarda le strade chiuse', { timeout: 15_000 });
    expect(await app.evaluate(({ BrowserWindow }, u) => {
      const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      return [t.tabs.find((s) => s.url === u).muted, t.chatAccanto.aperta];
    }, url), 'silenziata, e la chat accanto').toEqual([true, true]);
    await davanti(app, casa);
    await windowsFinto(app);
    await app.evaluate(async () => {
      globalThis.__pc.finestre = [];
      globalThis.__pc.avviato = Date.now();
      const R = globalThis.SN_RIAVVIO_PC_MAIN;
      await R.allAvvio();
      await R.dopoIlRiavvio();
    });
    expect(await pc(app, 'riaperti')).toEqual([['Excel', ['C:\\Lavoro\\Conti.xlsx']]]);
    const riga = carta(casa);
    await expect(riga).toContainText(/Il PC si è riavviato alle \d\d:\d\d per un aggiornamento di Windows\. È tutto come prima\./);
    await riga.click({ position: { x: 10, y: 10 } });
    await expect(riga.locator('.dash-carta-voce')).toContainText(['schede di Filo', 'Excel']);
    await dueTemi(casa, 'riga');
  } finally { await chiudiApp(app); }
});

// Le altre cose che si perdono in Filo le prova, una per una, tests/aggiornamento-da-fermo.spec.mjs: l'elenco è lo stesso.
test('un questionario a metà si perde anche se il testo accanto torna, e un disegno non salvato: stanno tutti e due nell’elenco prima del sì, e da solo il PC non si riavvia', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  await homeIntera(app);
  const casa = await home(app);
  await windowsFinto(app);
  const gruppi = [1, 2, 3, 4].map((g) => `<label><input type="radio" name="d${g}" value="a" id="a${g}">a${g}</label><label><input type="radio" name="d${g}" value="b">b${g}</label>`).join('<br>');
  const url = testServer.html(`<!doctype html><html><head><title>Sondaggio</title></head><body><form method="post"><textarea name="note" id="note"></textarea>${gruppi}<button>Invia</button></form></body></html>`);
  const apri = async (u) => {
    await (await primaFinestra(app)).evaluate((x) => window.filoShell.tabs.open(x), u);
    let p;
    await expect.poll(() => { p = app.windows().find((w) => w.url() === u); return !!p; }, { timeout: 15_000 }).toBe(true);
    await p.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
    return p;
  };
  const disegno = await apri(testServer.html('<!doctype html><title>Disegno</title><div id="x">Disegna</div><script>x.onclick=()=>{onbeforeunload=()=>"Perderai il disegno"}</script>'));
  await disegno.locator('#x').click();
  const sito = await apri(url);
  await sito.locator('#note').click();
  await sito.keyboard.type('una nota a metà');
  for (const g of [1, 2, 3]) await sito.locator(`#a${g}`).click();
  await sito.waitForTimeout(1500);
  await davanti(app, casa);
  await giro(app);
  await carta(casa).getByRole('button', { name: 'Riavvia adesso' }).click();
  await expect(carta(casa)).toContainText('Ciò che hai scritto o fatto in «Sondaggio» non torna');
  await expect(carta(casa)).toContainText('Il lavoro non salvato in «Disegno» non torna');
  await carta(casa).getByRole('button', { name: 'Lascia stare' }).click();
  // Nessun programma aperto, nessuno al PC.
  await app.evaluate(async ({ powerMonitor }) => {
    powerMonitor.getSystemIdleTime = () => 7200;
    const g = Object.assign(globalThis.__pc, { finestre: [], fermoS: 7200 });
    const R = globalThis.SN_RIAVVIO_PC_MAIN;
    R.imposta({ adesso: () => Date.now() + g.letture * 300_000, avviso: async () => ({ intatto: true, toccato: () => false, chiudi() {} }) });
    for (let i = 0; i < 4; i++) await R.giro();
  });
  expect(await pc(app, 'riavvii')).toBe(0);
});

test('l’elenco compare subito e il sì aspetta di sapere chi lavora; dopo «stanotte non riavviare» le Preferenze dicono fino a quando, e «Riprendi» lo toglie', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await homeIntera(app);
  const casa = await home(app);
  await windowsFinto(app);
  await app.evaluate(() => { globalThis.__pc.pausa = 6000; globalThis.SN_RIAVVIO_PC_MAIN.chiedi(); });
  const c = carta(casa);
  const si = c.getByRole('button', { name: 'Chiudi e riavvia' });
  await expect(c).toContainText('Guardo chi sta lavorando…');
  await expect(si).toBeDisabled();
  await expect(c.locator('.dash-carta-voce')).toHaveText([/^Excel/, /^Premiere/]);
  await expect(c.locator('.dash-carta-voce', { hasText: 'Excel' })).toHaveAttribute('title', 'Excel\nC:\\Lavoro\\Conti.xlsx');
  const prima = await si.boundingBox();
  await dueTemi(casa, 'guardo');
  await expect(si).toBeEnabled({ timeout: 10_000 });
  await expect(c.locator('.dash-carta-voce').first()).toContainText('Premiere sta lavorando: chiudendolo si interrompe');
  expect(Math.round((await si.boundingBox()).y), 'il tasto resta dov’era').toBe(Math.round(prima.y));
  await app.evaluate(() => globalThis.SN_RIAVVIO_PC_MAIN.disdici());
  await expect(si).toHaveCount(0);

  // Un browser perde le finestre in incognito: l'avviso che le riguarda si legge intero, nella riga o all'hover.
  await app.evaluate(() => {
    const b = (nome, exe, p) => ({ h: `h${p}`, p, exe: `C:\\Programmi\\${exe}.exe`, app: '', titolo: `Posta - ${nome}`, nome, appesa: false, chiede: false });
    Object.assign(globalThis.__pc, { pausa: 100, finestre: [b('Google Chrome', 'chrome', 14), b('Microsoft Edge', 'msedge', 15), b('Brave', 'brave', 16)] });
    globalThis.SN_RIAVVIO_PC_MAIN.chiedi();
  });
  await expect(si).toBeEnabled({ timeout: 10_000 });
  await expect(c.locator('.dash-carta-voce')).toHaveCount(3);
  for (const v of await c.locator('.dash-carta-voce').all()) await expect(v).toHaveAttribute('title', /l’incognito non torna/);
  expect(await c.locator('.dash-carta-voce-coda').evaluateAll((l) => l.filter((x) => x.scrollWidth > x.clientWidth).map((x) => x.textContent)), 'code tagliate').toEqual([]);
  await dueTemi(casa, 'browser');
  // «Lascia stare» chiude l'elenco e basta: Filo non deve leggere che l'utente ha fermato il riavvio.
  await c.getByRole('button', { name: 'Lascia stare' }).click();
  await expect(si).toHaveCount(0);
  await app.evaluate(() => globalThis.SN_RIAVVIO_PC_MAIN.disdici());

  const pref = await openTab('filo://preferences/preferences.html');
  const ferma = pref.locator('#riavvioFermo');
  await expect(ferma.locator('#riavvioFermoTesto')).toHaveText(/^Fermo fino a.*0?8:00$/);
  await pref.evaluate(() => { document.getElementById('riavvioPcBlocco').hidden = false; });
  await ferma.scrollIntoViewIfNeeded();
  await dueTemi(pref, 'preferenze');
  await ferma.getByRole('button', { name: 'Riprendi' }).click();
  await expect(ferma).toBeHidden();
  expect((await app.evaluate(() => globalThis.SN_RIAVVIO_PC_MAIN.fermo())).fino).toBe(null);
  // Fermato mentre la pagina è aperta, la riga compare.
  await app.evaluate(() => globalThis.SN_RIAVVIO_PC_MAIN.disdici());
  await expect(ferma).toBeVisible();
});

test('l’avviso dell’ultimo minuto: un gesto annulla, e il PC non si riavvia', async ({ app }) => {
  test.setTimeout(90_000);
  await homeIntera(app);
  await windowsFinto(app);
  await app.evaluate(async ({ powerMonitor }) => {
    // Mentre Filo si apre lo schermo virtuale azzera da sé il conto di chi non tocca niente.
    powerMonitor.getSystemIdleTime = () => 7200;
    const g = globalThis.__pc;
    g.finestre = [];
    g.fermoS = 7200;
    const R = globalThis.SN_RIAVVIO_PC_MAIN;
    R.imposta({ adesso: () => Date.now() + g.letture * 300_000 });
    for (let i = 0; i < 4; i++) { const p = R.giro(); await Promise.race([p, new Promise((r) => setTimeout(r, 400))]); }
  });
  let avviso;
  await expect.poll(() => { avviso = app.windows().find((w) => w.url().includes('riquadri/riavvio.html')); return !!avviso; }, { timeout: 15_000 }).toBe(true);
  await expect(avviso.locator('#frase')).toHaveText(/Il PC si riavvia fra \d+ secondi per finire un aggiornamento\. Ritrovi tutto com’è\./);
  await avviso.screenshot({ path: `${SHOTS}/riavvio-avviso.png` });
  await avviso.keyboard.press('a');
  await expect(avviso.locator('#frase')).toHaveText('Annullato');
  await expect.poll(() => app.evaluate(() => globalThis.SN_RIAVVIO_PC_MAIN.vista().fase)).toBe('');
  expect(await pc(app, 'riavvii')).toBe(0);
});

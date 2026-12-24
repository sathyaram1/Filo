import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, ripristina, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { clickConfirm } from '../../helpers/confirm.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SHOTS = join('tests', '.shots');
const RADICE = process.cwd();
const RESTO = { rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 25, muto: false }, wifi: { acceso: true } };

async function finto(app, { livello = 62, programmi = [], schede = [], consiglio = '{"scelta": 0}', luce = 70, vero = false, chiudiMs = 0, esito = null, modMs = 0, erroreMod = null } = {}) {
  await app.evaluate(async (_, a) => {
    const MIN = 60_000;
    const ora = Date.now();
    globalThis.__pc = { ...a.resto, batteria: { livello: a.livello, inCarica: false, collegata: false } };
    globalThis.__b = { chiusi: [], consigli: [], mod: [], sospese: [], programmi: a.programmi };
    const punti = [];
    for (let m = 0; m <= 240; m += 3) punti.push([ora - (240 - m) * MIN, Math.round(96 + ((a.livello - 96) * m) / 240), 'b']);
    let giro = 0;
    let modo = 'bilanciata';
    let l = a.luce;
    const M = globalThis.SN_BATTERIA_MAIN;
    if (a.vero) {
      const S = process.mainModule.require(`${a.radice}/src/main/services/batteriaSistema.js`);
      const c = S.computer(null, 'linux');
      const cp = process.mainModule.require('node:child_process');
      globalThis.__figlio = cp.spawn('sh', ['-c', 'yes > /dev/null'], { stdio: 'ignore' });
      M._perProve.usaComputer({ ...c, misura: async () => { await new Promise((r) => setTimeout(r, 700)); return c.misura(); }, davanti: async () => null });
    } else {
      M._perProve.usaComputer({
        nuclei: 4,
        adesso: () => Date.now(),
        davanti: async () => null,
        async luminosita(n) { l = n; return { ok: true, luminosita: n }; },
        async misura() {
          giro += 1;
          return { ora: 1000 + giro * 10_000, gpu: false, luminosita: l, processi: globalThis.__b.programmi.map((p, i) => ({ pid: 100 + i, padre: 0, nome: p.nome, cpuS: giro * (p.cpu || 1), gpuS: 0, memoriaMB: 300, nato: ora - (p.min || 200) * MIN, app: p.sistema ? null : { chiave: p.nome, nome: p.titolo || p.nome, chiudi: p.nome }, icona: null, finestre: null })) };
        },
        filo: () => ({ ora: 1000 + giro * 10_000, processi: [{ pid: 3, cpuS: giro * 0.5, memoriaMB: 260 }], schede: a.schede.map((s, i) => ({ id: `s${i}`, nome: s.nome, url: s.url, pid: [900 + i], usata: ora - 90 * MIN, motivo: s.motivo || null, davanti: false })) }),
        sospendi: (id) => { globalThis.__b.sospese.push(id); return { ok: true }; },
        async modalita(m = null) { if (m) { if (a.modMs) await new Promise((r) => setTimeout(r, a.modMs)); if (a.erroreMod) return { ok: false, errore: a.erroreMod }; modo = m; globalThis.__b.mod.push(m); } return { ok: true, attuale: modo, disponibili: ['risparmio', 'bilanciata', 'prestazioni'], comandabile: true }; },
        async salute() { return { piena: 41, progetto: 50, cicli: 312 }; },
        async chiudi(n) { if (a.chiudiMs) await new Promise((r) => setTimeout(r, a.chiudiMs)); globalThis.__b.chiusi.push(n); if (a.esito) return a.esito; globalThis.__b.programmi = globalThis.__b.programmi.filter((p) => p.nome !== n); return { ok: true, chiuso: true }; },
      });
    }
    M._perProve.storia(punti);
    M._perProve.usaModelloFinto(async (m) => { globalThis.__b.consigli.push(m); return a.consiglio; });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
    await globalThis.SN_SISTEMA_MAIN._perProve.leggiOra();
  }, { resto: RESTO, livello, programmi, schede, consiglio, luce, vero, chiudiMs, esito, modMs, erroreMod, radice: RADICE });
}
const voce = (page) => page.locator('#altro .dash-sis-voce[data-voce="batteria"]');
const appBat = (page) => page.locator('#batteriaApp');
const apri = async (page) => { await expect(voce(page)).toBeVisible({ timeout: 8000 }); await voce(page).click(); await expect(appBat(page)).toBeVisible(); await page.mouse.move(5, 5); };
const righe = (page) => appBat(page).locator('.dash-bat-riga').evaluateAll((l) => l.map((r) => `${r.innerText.replace(/\n/g, ' | ')} :: ${r.title.replace(/\n/g, ' / ')}`));

test.afterEach(async ({ app }) => {
  await app.evaluate(() => { globalThis.SN_BATTERIA_MAIN._perProve.usaComputer(null); globalThis.SN_BATTERIA_MAIN._perProve.ripristina(); globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null); }).catch(() => {});
  await ripristina(app).catch(() => {});
});

test('A computer vero di Linux', async ({ app }) => {
  const figlio = spawn('node', ['-e', 'const f=Date.now()+40000;while(Date.now()<f);'], { stdio: 'ignore' });
  await finto(app, { vero: true });
  const page = await home(app);
  await apri(page);
  await expect(appBat(page).locator('.dash-bat-riga').first()).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(500);
  console.log('A', JSON.stringify(await righe(page), null, 1));
  await page.screenshot({ path: join(SHOTS, 'v-a-vero.png') });
  console.log(await appBat(page).locator('.dash-bat-modalita').innerText().catch(() => 'nascosta'));
  figlio.kill();
});

test('B nomi strani, tanti programmi, temi e finestra stretta', async ({ app }) => {
  await finto(app, {
    programmi: [
      { nome: 'a', titolo: '<img src=x onerror=alert(1)><b>Programma</b> dal nome lunghissimo che non finisce mai davvero 🔋🔋', cpu: 9 },
      { nome: 'teams', titolo: 'Microsoft Teams', cpu: 7 }, { nome: 'chrome', titolo: 'Google Chrome', cpu: 5 },
      { nome: 'code', titolo: 'Visual Studio Code', cpu: 4 }, { nome: 'spotify', titolo: 'Spotify', cpu: 3 }, { nome: 'x', titolo: 'X', cpu: 3 }, { nome: 'audiodg', sistema: true, cpu: 2 },
    ],
    schede: [{ nome: 'YouTube - un video lunghissimo con titolo', url: 'https://www.youtube.com/watch?v=1' }],
    consiglio: '{"scelta": 1, "frase": "Un programma <b>pesa</b> tanto e lavora senza che tu lo stia guardando da parecchio tempo ormai."}',
  });
  const page = await home(app);
  await apri(page);
  await expect(appBat(page).locator('.dash-bat-consiglio')).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(500);
  console.log('B', JSON.stringify(await righe(page), null, 1));
  console.log('B msg', await app.evaluate(() => JSON.stringify(globalThis.__b.consigli[0], null, 1)));
  console.log('B misure', await appBat(page).evaluate((h) => { const o = []; for (const n of h.querySelectorAll('*')) if (n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflow !== 'visible') o.push(n.className); return JSON.stringify([h.getBoundingClientRect(), h.scrollHeight, h.clientHeight, o]); }));
  await page.screenshot({ path: join(SHOTS, 'v-b-chiaro.png') });
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(SHOTS, 'v-b-scuro.png') });
  await appBat(page).locator('.dash-bat-riga').nth(2).click({ button: 'right' });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, 'v-b-menu.png') });
  await page.keyboard.press('Escape');
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs).setSize(900, 600); });
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(SHOTS, 'v-b-stretto.png') });
});

test('C tastiera: frecce, Invio sulla riga, Esc nel menu non chiude l’app', async ({ app }) => {
  await finto(app, { programmi: [{ nome: 'teams', titolo: 'Microsoft Teams', cpu: 9 }] });
  const page = await home(app);
  await apri(page);
  await expect(appBat(page).locator('.dash-bat-riga').first()).toBeVisible({ timeout: 15000 });
  const f = () => page.evaluate(() => { const a = document.activeElement; return `${a.className}|${(a.title || a.innerText || '').slice(0, 40)}`; });
  const visti = [await f()];
  for (let i = 0; i < 9; i += 1) { await page.keyboard.press('Tab'); visti.push(await f()); }
  console.log('C tab', JSON.stringify(visti, null, 1));
  await page.keyboard.press('ArrowDown'); console.log('C giu', await f());
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, 'v-c-menu.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  console.log('C dopo esc aperta?', await appBat(page).isVisible(), await f());
});

test('D chiusura lenta: chiudi e riapri durante, doppi clic, errori', async ({ app }) => {
  await finto(app, { programmi: [{ nome: 'teams', titolo: 'Microsoft Teams', cpu: 9 }, { nome: 'spotify', titolo: 'Spotify', cpu: 5 }], chiudiMs: 1500, esito: { ok: true, chiuso: false }, modMs: 900, erroreMod: 'non-cambiata' });
  const page = await home(app);
  await apri(page);
  const teams = appBat(page).locator('.dash-bat-riga', { hasText: 'Microsoft Teams' });
  await expect(teams).toBeVisible({ timeout: 15000 });
  await teams.click({ button: 'right' });
  await menuDi(page).voce('Chiudi').first().click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(SHOTS, 'v-d-conferma.png') });
  await clickConfirm(page, 'ok');
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(SHOTS, 'v-d-attesa.png') });
  await page.waitForTimeout(2000);
  await page.screenshot({ path: join(SHOTS, 'v-d-aperto.png') });
  await appBat(page).locator('.dash-bat-modo[data-modalita="risparmio"]').click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(SHOTS, 'v-d-mod-attesa.png') });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(SHOTS, 'v-d-mod-errore.png') });
  console.log('D chiusi', await app.evaluate(() => JSON.stringify(globalThis.__b)));
});

test('F una scheda sospesa tiene Indietro, posizione, audio muto; e si vede nella barra', async ({ app, openTab, testServer, shell }) => {
  const uno = testServer.html('<title>Uno</title><h1>uno</h1>');
  const due = testServer.html('<title>Due</title><h1>due</h1><div style="height:5000px"></div><p id=f>fondo</p>');
  const p = await openTab(uno);
  await p.goto(due);
  await p.evaluate(() => { sessionStorage.setItem('x', '1'); window.scrollTo(0, 2500); });
  await p.waitForTimeout(1500);
  const T = (fn, arg) => app.evaluate(new Function('e', 'a', `const w=e.BrowserWindow.getAllWindows().find((w)=>w._filoTabs); const tm=w._filoTabs; const t=tm.tabs.find((x)=>x.url===a.url)||tm.tabs.find((x)=>x.id===a.id); return (${fn})(tm,t,a);`), arg);
  const id = await T('(tm,t)=>t&&t.id', { url: due });
  await T("(tm)=>{const h=tm.tabs.find((t)=>String(t.url).startsWith('filo://newtab')); if(h) tm.activate(h.id); else tm.openTab('filo://newtab/',{activate:true});}", { url: due });
  console.log('F sospesa', JSON.stringify(await T('(tm,t)=>tm.sospendiScheda(t.id)', { url: due })));
  await shell.waitForTimeout(500);
  await shell.screenshot({ path: join(SHOTS, 'v-f-barra.png') }).catch(() => {});
  console.log('F di nuovo', JSON.stringify(await T('(tm,t)=>tm.sospendiScheda(t.id)', { url: due })));
  await T('(tm,t)=>tm.activate(t.id)', { url: due, id });
  await shell.waitForTimeout(3000);
  console.log('F tornata', JSON.stringify(await T("async (tm,t)=>({u:t.url,ti:t.title,r:!!t._rinviata,s:await t.view.webContents.executeJavaScript('[scrollY,document.title,sessionStorage.getItem(\"x\")]'),b:tm.tabs.length,puo:!!t.canGoBack})", { url: due, id })));
  await T('(tm,t)=>tm.goBack(t.id)', { url: due, id });
  await shell.waitForTimeout(2500);
  console.log('F indietro', JSON.stringify(await T('(tm,t)=>t&&({u:t.url,ti:t.title})', { url: uno, id })), uno);
});

test('E chat: frasi e azioni', async ({ app }) => {
  await finto(app, { programmi: [{ nome: 'teams', titolo: 'Microsoft Teams', cpu: 9 }, { nome: 'spotify', titolo: 'Spotify', cpu: 5 }], schede: [{ nome: 'Il gioco', url: 'https://giochi.example/' }] });
  const page = await home(app);
  const e = async (a, o = {}) => JSON.stringify(await app.evaluate((_x, q) => globalThis.SN_EXECUTE_FILO_ACTION(q.a, q.o), { a: { type: 'BATTERIA', ...a }, o }));
  for (const a of [{}, { modalita: 'turbo' }, { modalita: 'Risparmio energetico' }, { luminosita: 'più' }, { luminosita: '0' }, { luminosita: '150' }, { luminosita: 'abbassa' }, { chiudi: 'filo' }, { chiudi: 'pippo' }, { chiudi: '' }, { sospendi: 'gioco' }, { chiudi: 'spotify' }]) console.log('E', JSON.stringify(a), (await e(a)).slice(0, 700));
  await modelloFinto(app, [{ toolCalls: [{ id: 'c1', name: 'BATTERIA', arguments: '{"chiudi":"teams"}' }] }, { text: 'Fatto.' }]);
  await chiedi(page, 'chiudi teams');
  await page.waitForTimeout(3000);
  await page.screenshot({ path: join(SHOTS, 'v-e-chat.png') });
  console.log('E chiusi', await app.evaluate(() => JSON.stringify(globalThis.__b.chiusi)));
});

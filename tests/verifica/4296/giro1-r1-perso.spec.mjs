// #4296 giro 1: ciò che non tornerebbe ferma l'aggiornamento da solo, oppure torna alla riapertura.
import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { paginaDellAiuto } from '../../helpers/riquadri.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const IMP = join(ROOT, 'src', 'main', 'impedimentiAggiornamento.js');
const CHIUSURA = join(ROOT, 'src', 'main', 'chiusuraPerAggiornare.js');
const CASELLA = '.sn-sidebar-input textarea';

const lancia = (dati, inPiu = []) => electron.launch({
  args: [...argomentiScala, '.', ...inPiu], cwd: ROOT, env: { ...process.env, FILO_USER_DATA: dati, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
});
const siFerma = (app) => app.evaluate(async (_e, f) => {
  const M = process.mainModule.require(f);
  return !!await M.impedimento({ ...M.FONTI, schermoIntero: async () => false, batteria: async () => null, modelli: () => false });
}, IMP);
const chiudiBene = (app) => app.evaluate(async (_e, f) => {
  await globalThis.SN_STORAGE.setRaw(globalThis.SN_CONST.STORAGE_KEYS.ULTIMO_AGGIORNAMENTO, { versione: '0.0.1' });
  return process.mainModule.require(f).chiudiBene(process.mainModule.require('electron').app.getVersion());
}, CHIUSURA);
async function pagina(app, url) {
  let p = null;
  await expect.poll(() => { p = app.windows().find((w) => w.url() === url) || null; return !!p; }, { timeout: 20_000 }).toBe(true);
  await p.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  return p;
}
test.setTimeout(150_000);

// Il gesto dell'utente, poi: o Filo aspetta, o dopo la riapertura ciò che ha fatto è ancora lì.
async function prova(testServer, html, gesto, leggi, atteso) {
  const dati = cartellaTemporanea('filo-4296-');
  const url = testServer.html(html);
  let app = await lancia(dati);
  try {
    const shell = await primaFinestra(app);
    await shell.evaluate((x) => window.filoShell.tabs.open(x), url);
    const p = await pagina(app, url);
    await p.waitForTimeout(400);
    await gesto(p, app, shell);
    await p.waitForTimeout(2000);
    expect(await leggi(p, app, shell), 'il gesto è arrivato').toEqual(atteso);
    if (await siFerma(app)) return;
    expect(await chiudiBene(app)).toBe(true);
    await chiudiApp(app);
    app = await lancia(dati, ['--updated']);
    const shell2 = await primaFinestra(app);
    const q = await pagina(app, url);
    await q.waitForTimeout(3000);
    expect(await leggi(q, app, shell2), 'Filo si è aggiornato: ciò che era nella pagina è tornato').toEqual(atteso);
  } finally { await chiudiApp(app); }
}

test('r1: un modulo con testo, data, provincia e file scelti', async ({ testServer }) => {
  await prova(testServer,
    '<title>Candidatura</title><form><p>Nome <input id="nome"></p><p>Nato il <input type="date" id="nato"></p><p>Provincia <select id="prov"><option>Scegli</option><option>Roma</option><option>Milano</option></select></p><p>CV <input type="file" id="cv"></p><button>Invia</button></form>',
    async (p) => {
      await p.locator('#nome').click(); await p.keyboard.type('Maria Bianchi');
      await p.locator('#nato').focus(); await p.keyboard.type('02031990');
      await p.locator('#prov').focus(); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown');
      await p.locator('#cv').setInputFiles({ name: 'cv.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
    },
    (p) => p.evaluate(() => ['nome', 'nato', 'prov', 'cv'].map((i) => { const x = document.getElementById(i); return x.files ? x.files.length : !!x.value && x.value !== 'Scegli'; })),
    [true, true, true, 1]);
});

test('r1: una casella spuntata', async ({ testServer }) => {
  await prova(testServer, '<title>Consenso</title><form><label><input type="checkbox" id="x">Accetto</label><button>Invia</button></form>',
    (p) => p.locator('#x').click(), (p) => p.locator('#x').isChecked(), true);
});

test('r1: un cursore spostato', async ({ testServer }) => {
  await prova(testServer, '<title>Voto</title><form><input type="range" id="x" value="10"><button>Invia</button></form>',
    async (p) => { await p.locator('#x').focus(); for (let i = 0; i < 9; i++) await p.keyboard.press('ArrowRight'); },
    (p) => p.locator('#x').inputValue(), '19');
});

test('r1: una pagina che avvisa di un lavoro non salvato', async ({ testServer }) => {
  await prova(testServer,
    '<title>Disegno</title><canvas id="c" width="300" height="200"></canvas><script>let s=false;c.onclick=()=>{s=true;document.title="Disegno non salvato"};addEventListener("beforeunload",(e)=>{if(s){e.preventDefault();e.returnValue="x"}})</script>',
    (p) => p.locator('#c').click(), (p) => p.title(), 'Disegno non salvato');
});

test('r1: una domanda a metà nella casella dell\'Aiuto', async ({ testServer }) => {
  const bozza = 'una domanda lunga lasciata a metà';
  const casella = async (p, app, shell) => {
    const trovata = async () => { for (const w of app.windows()) { const c = w.locator(CASELLA); if (await c.count().catch(() => 0)) return c.first(); } return null; };
    if (!await trovata()) {
      await shell.evaluate(async () => window.filoShell.tabs.help((await window.filoShell.tabs.snapshot()).activeId));
      await expect.poll(async () => !!await trovata(), { timeout: 10_000 }).toBe(true);
    }
    return trovata();
  };
  await prova(testServer, '<title>Con Aiuto</title><p>Una pagina</p>',
    async (p, app, shell) => {
      await shell.evaluate(async () => window.filoShell.tabs.help((await window.filoShell.tabs.snapshot()).activeId));
      const aiuto = await paginaDellAiuto(app, p);
      await aiuto.locator(CASELLA).click();
      await aiuto.keyboard.type(bozza);
    },
    async (p, app, shell) => (await casella(p, app, shell)).inputValue(), bozza);
});

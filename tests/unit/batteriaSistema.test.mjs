// #2407 — le letture della batteria per piattaforma, dalle uscite vere degli script e da un /proc finto. Che gli script
// funzionino su un Windows o un Mac vero non lo prova nessuno.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cartellaTemporanea, collegaFile, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const SERVIZI = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'main', 'services');
const B = require(join(SERVIZI, 'batteriaSistema.js'));
const { SCRIPT } = require(join(SERVIZI, 'comandiSistema.js'));
const { leggiUscita } = require(join(SERVIZI, 'uscitaScript.js'));

const righe = (...r) => leggiUscita(r.join('\n'));
const ORA = 1_760_000_000_000;

test('Windows: processi, grafica, luminosità; Esplora file non è un programma da chiudere', () => {
  const l = B.daWindows(righe(
    `FILO:ora=${ORA}`, 'FILO:gpu=1', 'FILO:luminosita=70',
    `FILO:processi=${JSON.stringify([
      { p: 10, g: 1, n: 'ms-teams.exe', c: 120.5, m: 400, a: ORA - 3 * 3600e3, x: 2.5, f: 1, d: 'Microsoft Teams' },
      { p: 11, g: 1, n: 'explorer.exe', c: 3, m: 90, a: ORA - 9e6, f: 1, d: 'Esplora risorse' },
      { p: 12, g: 10, n: 'msedgewebview2.exe', c: 40, m: 300, a: ORA - 9e6 },
    ])}`,
  ));
  assert.equal(l.luminosita, 70);
  assert.equal(l.gpu, true);
  assert.deepEqual(l.processi[0].app, { chiave: 'ms-teams', nome: 'Microsoft Teams', chiudi: 'ms-teams' });
  assert.equal(l.processi[1].app, null);
  assert.equal(l.processi[2].app, null);
});

test('Windows: un\'uscita vuota o rotta non è una lettura', () => {
  assert.equal(B.daWindows(righe('')), null);
  assert.equal(B.daWindows(righe('FILO:errore=eccezione')), null);
  assert.equal(B.daWindows(righe(`FILO:ora=${ORA}`, 'FILO:processi={rotto')), null);
});

test('Mac: ps e ioreg, coi programmi delle Applicazioni riconosciuti anche con lo spazio nel nome', () => {
  const l = B.daMac(righe(
    'FILO:blocco=processi',
    '|   501     1 204800    03:00:00   1:02.50 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '|   502   501 102400 2-01:00:00   0:10.00 /Applications/Google Chrome.app/Contents/Frameworks/X.framework/Helpers/Google Chrome Helper.app/Contents/MacOS/Google Chrome Helper',
    '|   120     1  51200    05:00 100:00.00 /System/Library/PrivateFrameworks/SkyLight.framework/Resources/WindowServer',
    'FILO:blocco=schermo',
    '|   | "IODisplayParameters" = {"brightness"={"max"=65536,"min"=0,"value"=32768}}',
  ), ORA);
  assert.equal(l.processi.length, 3);
  assert.equal(l.processi[0].app.nome, 'Google Chrome');
  assert.equal(l.processi[0].app.chiudi, '/Applications/Google Chrome.app');
  assert.equal(l.processi[1].app.chiave, l.processi[0].app.chiave, 'l\'aiutante è del programma che lo contiene');
  assert.equal(l.processi[0].cpuS, 62.5);
  assert.equal(l.processi[0].nato, ORA - 3 * 3600e3);
  assert.equal(l.processi[2].app, null);
  assert.equal(l.luminosita, 50);
});

test('i tempi di ps, coi giorni e senza', () => {
  assert.equal(B.secondiDaPs('01:05'), 65);
  assert.equal(B.secondiDaPs('2-01:00:00'), 2 * 86400 + 3600);
  assert.equal(B.secondiDaPs('0:10.25'), 10.25);
  assert.equal(B.secondiDaPs('boh'), 0);
});

const processo = (pid, padre, nome, cpuS, altro = {}) => ({ pid, padre, nome, cpuS, gpuS: 0, memoriaMB: 100, nato: ORA - 1e6, app: null, ...altro });
const teams = { chiave: 'teams', nome: 'Teams', chiudi: 'ms-teams' };

test('dai processi ai programmi: i figli contano col padre, Filo resta fuori, la parte è di tutta la macchina', () => {
  const prima = { ora: ORA, processi: [processo(1, 0, 'ms-teams', 10, { app: teams }), processo(2, 1, 'webview', 20), processo(3, 0, 'filo', 5, { gpuS: 1 }), processo(4, 0, 'svchost', 1)] };
  const dopo = { ora: ORA + 10_000, processi: [processo(1, 0, 'ms-teams', 14, { app: teams }), processo(2, 1, 'webview', 36), processo(3, 0, 'filo', 9, { gpuS: 6 }), processo(4, 0, 'svchost', 1)] };
  const r = B.programmi(prima, dopo, { nuclei: 4, escludi: new Set([3]) });
  const t = r.programmi.find((x) => x.chiave === 'teams');
  // 20 secondi di processore in 10 secondi, su quattro nuclei: metà macchina.
  assert.equal(Math.round(t.cpu), 50);
  assert.equal(t.processi, 2);
  assert.equal(t.chiudi, 'ms-teams');
  assert.equal(r.programmi.some((x) => x.nome === 'filo'), false);
  assert.equal(Math.round(r.filo.gpu), 50);
  assert.equal(r.programmi.find((x) => x.nome === 'Servizi di Windows').chiudi, null);
});

test('chi lavora per Filo consuma per Filo: mai una seconda riga «Filo» col suo Chiudi', () => {
  const filo = { chiave: 'filo', nome: 'Filo', chiudi: 'Filo' };
  const foto = (s) => ({ ora: ORA + s * 1000, processi: [
    processo(3, 0, 'Filo', 5, { app: filo }),
    processo(20, 3, 'powershell', s * 0.8), processo(21, 20, 'node', s * 1.2),
    processo(30, 0, 'Filo', s * 0.4, { app: filo }),
    processo(40, 3, 'gimp', s * 2, { app: { chiave: 'app:gimp', nome: 'GIMP', chiudi: 'GIMP' } }),
    // Il numero di Filo ripreso da un altro: un figlio nato prima del padre non è suo.
    processo(50, 3, 'vecchio', s * 0.4, { nato: ORA - 9e6 }),
  ] });
  const r = B.programmi(foto(0), foto(10), { nuclei: 4, escludi: new Set([3]) });
  assert.deepEqual(r.programmi.filter((x) => x.chiudi).map((x) => x.nome), ['GIMP'], 'un programma vero aperto da Filo resta un programma');
  assert.equal(r.programmi.some((x) => /filo/i.test(x.nome)), false);
  assert.equal(Math.round(r.filo.cpu), 60, 'lettore, terminale e la sua altra copia');
  assert.equal(r.filo.memoriaMB, 300);
  assert.equal(r.programmi.some((x) => x.nome === 'vecchio'), true);
});

test('chi si nasconde accanto all\'orologio resta il programma che era', () => {
  const ricorda = B.conRicordo(new Map());
  ricorda({ processi: [processo(1, 0, 'ms-teams', 1, { app: { ...teams, chiave: 'ms-teams' }, icona: 'C:\\t.exe' })] });
  const l = ricorda({ processi: [processo(1, 0, 'ms-teams', 2), processo(2, 0, 'altro', 2)] });
  assert.deepEqual([l.processi[0].app.nome, l.processi[0].icona, l.processi[1].app], ['Teams', 'C:\\t.exe', null]);
  assert.equal(ricorda(null), null);
});

test('un numero di processo ripreso da un altro non dà un picco, uno nato adesso conta intero', () => {
  const prima = { ora: ORA, processi: [processo(7, 0, 'vecchio', 1)] };
  const dopo = { ora: ORA + 10_000, processi: [processo(7, 0, 'nuovo', 900), processo(8, 0, 'appena', 5, { nato: ORA + 2000 })] };
  const r = B.programmi(prima, dopo, { nuclei: 1 }).programmi;
  assert.equal(r.find((x) => x.nome === 'nuovo').cpu, 0);
  assert.equal(Math.round(r.find((x) => x.nome === 'appena').cpu), 50);
  assert.equal(B.programmi(prima, { ...dopo, ora: ORA }, {}), null, 'due letture nello stesso istante non dicono niente');
});

test('Linux: /proc, voci del menu, luminosità e salute da una radice finta', { skip: process.platform === 'win32' && 'usa i collegamenti e i proprietari di Linux' }, () => {
  const radice = cartellaTemporanea('filo-batteria-');
  try {
    const scrivi = (p, t) => { mkdirSync(join(radice, dirname(p)), { recursive: true }); writeFileSync(join(radice, p), t); };
    scrivi('proc/uptime', '10000.00 5000.00\n');
    const stat = (pid, nome, padre, u, s) => `${pid} (${nome}) S ${padre} 1 1 0 -1 0 0 0 0 0 ${u} ${s} 0 0 20 0 1 0 100000 1000000 25600 0`;
    scrivi('proc/50/stat', stat(50, 'spotify (x) y', 1, 3000, 1000));
    scrivi('proc/50/fdinfo/9', 'drm-client-id:\t7\ndrm-pdev:\t0000:00:02.0\ndrm-engine-render:\t2000000000 ns\n');
    scrivi('proc/50/fdinfo/10', 'drm-client-id:\t7\ndrm-pdev:\t0000:00:02.0\ndrm-engine-render:\t2000000000 ns\n');
    scrivi('opt/spotify/spotify', '');
    collegaFile(join(radice, 'opt/spotify/spotify'), join(radice, 'proc/50/exe'));
    scrivi('usr/share/applications/spotify.desktop', `[Desktop Entry]\nType=Application\nName=Spotify\nExec=env X=1 "${join(radice, 'opt/spotify/spotify')}" %U\n`);
    scrivi('usr/share/applications/nascosto.desktop', '[Desktop Entry]\nType=Application\nName=Nascosto\nNoDisplay=true\nExec=nascosto\n');
    scrivi('sys/class/backlight/intel/brightness', '300\n');
    scrivi('sys/class/backlight/intel/max_brightness', '1000\n');
    scrivi('sys/class/power_supply/BAT0/type', 'Battery\n');
    scrivi('sys/class/power_supply/BAT0/energy_full', '41000000\n');
    scrivi('sys/class/power_supply/BAT0/energy_full_design', '50000000\n');
    scrivi('sys/class/power_supply/BAT0/cycle_count', '312\n');

    const voci = B.vociDesktop(radice, join(radice, 'casa'));
    assert.equal(voci.perNome.get('spotify'), 'Spotify');
    assert.equal(voci.perNome.has('nascosto'), false);
    const l = B.daLinux({ radice, voci, uid: process.getuid() });
    assert.equal(l.luminosita, 30);
    assert.equal(l.processi.length, 1);
    assert.equal(l.processi[0].cpuS, 40);
    assert.equal(l.processi[0].gpuS, 2, 'lo stesso cliente in due descrittori si conta una volta');
    assert.equal(l.processi[0].app.nome, 'Spotify');
    assert.equal(Math.round((l.ora - l.processi[0].nato) / 1000), 9000);
    assert.deepEqual(B.saluteLinux(radice), { piena: 41000000, progetto: 50000000, cicli: 312 });
  } finally { togliCartella(radice); }
});

test('Linux: un\'app web, un gioco o un documento nel menu non danno il loro nome al programma che li apre', () => {
  const casa = cartellaTemporanea('filo-menu-');
  try {
    const voce = (dove, f, ...righeVoce) => { mkdirSync(join(casa, dove), { recursive: true }); writeFileSync(join(casa, dove, f), `[Desktop Entry]\nType=Application\n${righeVoce.join('\n')}\n`); };
    const sistema = 'radice/usr/share/applications';
    const mie = 'utente/.local/share/applications';
    voce(sistema, 'google-chrome.desktop', 'Name=Google Chrome', 'Icon=google-chrome', 'Exec=/opt/google/chrome/google-chrome %U');
    voce(sistema, 'steam.desktop', 'Name=Steam', 'Exec=/usr/bin/steam %U');
    voce(sistema, 'code.desktop', 'Name=Editor', 'Exec=/usr/share/code/code --unity-launch %F');
    voce(sistema, 'code-url.desktop', 'Name=Editor per gli indirizzi', 'Exec=/usr/share/code/code --open-url --reuse %U');
    voce(sistema, 'gimp.desktop', 'Name=GIMP', 'Exec=/usr/bin/flatpak run --branch=stable --command=gimp-2.10 org.gimp.GIMP');
    voce(sistema, 'gioco.desktop', 'Name=Gioco', 'Exec=python3 /opt/gioco/gioco.py');
    voce(mie, 'a-musica.desktop', 'Name=YouTube Music', 'Exec=/opt/google/chrome/google-chrome --profile-directory=Default --app-id=cinhim');
    voce(mie, 'a-sito.desktop', 'Name=Posta', 'Exec=/opt/google/chrome/google-chrome https://posta.it');
    voce(mie, 'Dota 2.desktop', 'Name=Dota 2', 'Exec=steam steam://rungameid/570');
    voce(mie, 'progetto.desktop', 'Name=Il mio progetto', 'Exec=/usr/share/code/code /casa/progetto');
    const v = B.vociDesktop(join(casa, 'radice'), join(casa, 'utente'));
    assert.deepEqual(Object.fromEntries(v.perNome), { 'google-chrome': 'Google Chrome', steam: 'Steam', code: 'Editor', 'gimp-2.10': 'GIMP' });
    assert.equal(v.icone.get('Google Chrome'), 'google-chrome');
  } finally { togliCartella(casa); }
});

test('Linux: livello e salute partono dalle stesse batterie, senza accessori né vani vuoti', () => {
  const radice = cartellaTemporanea('filo-batterie-');
  try {
    const metti = (d, campi) => { const q = join(radice, 'sys/class/power_supply', d); mkdirSync(q, { recursive: true }); for (const [k, v] of Object.entries(campi)) writeFileSync(join(q, k), `${v}\n`); };
    metti('AC', { type: 'Mains', online: 1 });
    metti('BAT0', { type: 'Battery', present: 1, capacity: 60, energy_full: 40, energy_full_design: 50, energy_now: 24 });
    metti('BAT1', { type: 'Battery', capacity: 20, energy_full: 20, energy_full_design: 20, energy_now: 4 });
    metti('BAT2', { type: 'Battery', present: 0, energy_full: 90, energy_full_design: 90 });
    metti('hidpp_battery_0', { type: 'Battery', scope: 'Device', capacity: 5, energy_full: 7, energy_full_design: 9 });
    assert.deepEqual(B.batterieLinux(radice).map((v) => v('energy_full')), ['40', '20']);
    assert.deepEqual(B.saluteLinux(radice), { piena: 60, progetto: 70, cicli: 0 });
  } finally { togliCartella(radice); }
});

test('Linux: la luminosità passa dalla sessione dell\'utente, e senza schermo regolabile lo dice', async () => {
  const radice = cartellaTemporanea('filo-luce-');
  try {
    assert.equal((await B.mettiLuceLinux(40, { radice, esegui: async () => { throw new Error('non deve chiamare niente'); } })).errore, 'luce-non-comandabile');
    const d = join(radice, 'sys/class/backlight/intel');
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, 'brightness'), '800\n');
    writeFileSync(join(d, 'max_brightness'), '1000\n');
    let detto = null;
    const esegui = async (f, a) => { detto = [f, ...a.slice(-3)]; writeFileSync(join(d, 'brightness'), `${a.at(-1)}\n`); return { ok: true, uscita: '' }; };
    assert.deepEqual(await B.mettiLuceLinux(40, { radice, esegui }), { ok: true, luminosita: 40 });
    assert.deepEqual(detto, ['busctl', 'backlight', 'intel', '400']);
    assert.equal((await B.mettiLuceLinux(40, { radice, esegui: async () => ({ ok: false, uscita: '' }) })).errore, 'luce-non-comandabile');
  } finally { togliCartella(radice); }
});

test('le finestre dalla prima davanti: X11 dal gestore, Wayland non si sa, Mac coi nomi dei programmi', async () => {
  const esegui = async (_f, a) => ({ ok: true, uscita: a[0] === '-root' ? '_NET_CLIENT_LIST_STACKING(WINDOW): window id # 0x1a, 0x2b, 0x3c' : a[1] === '0x2b' ? '_NET_WM_PID:  not found.' : `_NET_WM_PID(CARDINAL) = ${a[1] === '0x3c' ? 77 : 12}` });
  assert.deepEqual(await B.finestreLinux({ esegui, si: true }), ['0x3c', '0x2b', '0x1a']);
  assert.deepEqual([...await B.finestrePerPid({ esegui, si: true })], [[77, ['0x3c']], [12, ['0x1a']]]);
  assert.equal(await B.finestreLinux({ esegui, si: false }), null);
  assert.equal(await B.finestreLinux({ esegui: async () => ({ ok: false, uscita: '' }), si: true }), null);
  assert.deepEqual(B.davantiMac(['ASN:0x0-0x1e01e-"Google_Chrome": ASN:0x0-0x1d01d-"Finder": ']), ['google chrome', 'finder']);
  assert.equal(B.davantiMac(['']), null);
});

test('le finestre di ogni processo entrano nella misura di Windows, e un lettore che non le sa dice null', () => {
  const p = `FILO:processi=${JSON.stringify([{ p: 10, g: 1, n: 'ms-teams.exe', c: 1, m: 4, a: 5, f: 1, d: 'Teams', e: 'C:\\t.exe' }, { p: 11, g: 1, n: 'x.exe', c: 1, m: 4, a: 5 }])}`;
  const con = B.daWindows(righe(`FILO:ora=${ORA}`, p, 'FILO:finestre=100:10 101:10 200:99'));
  assert.deepEqual(con.processi.map((x) => x.finestre), [['100', '101'], []]);
  assert.equal(con.processi[0].icona, 'C:\\t.exe');
  assert.deepEqual(B.daWindows(righe(`FILO:ora=${ORA}`, p)).processi.map((x) => x.finestre), [null, null]);
});

test('Linux: powerprofilesctl cambia davvero solo se dopo il sistema lo conferma', async () => {
  let attuale = 'balanced';
  const elenco = () => ['performance', 'balanced', 'power-saver'].map((p) => `${p === attuale ? '*' : ' '} ${p}:\n    Driver: x\n`).join('\n');
  const esegui = async (_f, a) => {
    if (a[0] === 'set') { attuale = a[1]; return { ok: true, uscita: '' }; }
    return { ok: true, uscita: a[0] === 'get' ? `${attuale}\n` : elenco() };
  };
  assert.deepEqual(await B.modalitaLinux(null, { esegui }), { ok: true, attuale: 'bilanciata', disponibili: ['risparmio', 'bilanciata', 'prestazioni'], comandabile: true });
  assert.equal((await B.modalitaLinux('risparmio', { esegui })).attuale, 'risparmio');
  const testardo = async (_f, a) => ({ ok: true, uscita: a[0] === 'get' ? 'balanced\n' : elenco() });
  assert.deepEqual(await B.modalitaLinux('prestazioni', { esegui: testardo }), { ok: false, errore: 'non-cambiata' });
  const manca = async () => ({ ok: false, manca: true, uscita: '' });
  assert.equal((await B.modalitaLinux('risparmio', { esegui: manca })).errore, 'manca-powerprofilesctl');
});

test('Windows e Mac: modalità e salute; su Mac si legge soltanto', async () => {
  assert.deepEqual(B.modalitaWindows(righe('FILO:modalita=risparmio'), 'risparmio'), { ok: true, attuale: 'risparmio', disponibili: ['risparmio', 'bilanciata', 'prestazioni'], comandabile: true });
  assert.equal(B.modalitaWindows(righe('FILO:modalita=bilanciata'), 'risparmio').errore, 'non-cambiata');
  assert.deepEqual(B.modalitaMac(righe('FILO:blocco=pmset', '|  lowpowermode         1')), { ok: true, attuale: 'risparmio', disponibili: ['risparmio'], comandabile: false });
  assert.equal((await B.computer(async () => righe(''), 'darwin').modalita('risparmio')).errore, 'admin-modalita');
  assert.deepEqual(B.saluteMac(righe('FILO:blocco=batteria', '|   "MaxCapacity" = 100', '|   "AppleRawMaxCapacity" = 4000', '|   "DesignCapacity" = 5000', '|   "CycleCount" = 88')), { piena: 4000, progetto: 5000, cicli: 88 });
  assert.deepEqual(B.saluteWindows(righe('FILO:piena=41000', 'FILO:progetto=50000', 'FILO:cicli=0')), { piena: 41000, progetto: 50000, cicli: 0 });
});

test('chiudere un programma è chiederglielo: mai forzato, su nessun sistema', async () => {
  // Le due uccisioni per nome con una classe di una lettera: scritte intere, proveNonUccidonoFuori le prende per comandi.
  for (const s of [SCRIPT.win32['bat-chiudi'], SCRIPT.darwin['bat-chiudi']]) assert.doesNotMatch(s, /Stop-Process|taskkill|\.Kill\(|kill -9|kill[a]ll|p[k]ill/i);
  // La X di tutte le finestre, e il programma si guarda dai suoi processi: nascosto accanto all'orologio non è chiuso.
  assert.doesNotMatch(SCRIPT.win32['bat-chiudi'], /CloseMainWindow/);
  assert.match(B.CS_FINESTRE, /foreach \(IntPtr h in f\) PostMessage\(h, 0x10,/);
  assert.deepEqual(B.interpretaChiudi(righe('FILO:sfondo=1', 'FILO:chiuso=0')), { ok: true, chiuso: false, sfondo: true });
  assert.deepEqual(B.interpretaChiudi(righe('FILO:chiuso=0', '| execution error: Not authorized to send Apple events (-1743)')), { ok: false, errore: 'permesso-automazione' });
  assert.deepEqual(B.interpretaChiudi(righe('FILO:chiuso=1')), { ok: true, chiuso: true });

  const app = { chiave: 'app:gimp', nome: 'GIMP', chiudi: 'GIMP' };
  let vivi = [processo(900001, 1, 'gimp', 1, { app }), processo(900002, 900001, 'script-fu', 1, { app }), processo(900003, 1, 'altro', 1)];
  const chiesti = [];
  const r = await B.chiudiLinux('GIMP', { leggi: () => ({ processi: vivi }), uccidi: (p) => { chiesti.push(p); vivi = vivi.filter((x) => x.pid === 900003); }, passoMs: 1 });
  assert.deepEqual(r, { ok: true, chiuso: true });
  assert.deepEqual(chiesti, [900001], 'al programma, non ai suoi figli né agli altri');
  const resiste = await B.chiudiLinux('GIMP', { leggi: () => ({ processi: [processo(900001, 1, 'gimp', 1, { app })] }), uccidi: () => {}, attesaMs: 10, passoMs: 1 });
  assert.deepEqual(resiste, { ok: true, chiuso: false });
});

test('i parametri degli script passano da un elenco chiuso', () => {
  const valido = (n) => (!n ? 'vuoto' : /[\r\n]/.test(n) ? 'non valido' : null);
  assert.deepEqual(B.parametri('bat-modalita', { modalita: 'risparmio' }, 'win32', valido), { MODALITA: 'risparmio' });
  assert.throws(() => B.parametri('bat-modalita', { modalita: 'turbo; rm' }, 'win32', valido));
  assert.deepEqual(B.parametri('bat-luminosita', { luminosita: 40 }, 'win32', valido), { LUMINOSITA: '40' });
  for (const l of ['40; rm', 101, -1, 3.5, null]) assert.throws(() => B.parametri('bat-luminosita', { luminosita: l }, 'win32', valido));
  assert.deepEqual(B.interpretaLuce(righe('FILO:luminosita=40')), { ok: true, luminosita: 40 });
  assert.equal(B.interpretaLuce(righe('')).errore, 'luce-non-comandabile');
  assert.throws(() => B.parametri('bat-chiudi', { nome: '' }, 'win32', valido));
  assert.throws(() => B.parametri('bat-chiudi', { nome: 'Finder' }, 'darwin', valido));
  assert.deepEqual(B.parametri('bat-chiudi', { nome: '/Applications/TextEdit.app' }, 'darwin', valido), { APP: '/Applications/TextEdit.app' });
});

// Filo in «Apri con» per ogni tipo che apre (#2871, #4487), con l'elenco di src/shared/tipiDiFile.js. Su Windows una
// classe per famiglia, le Capabilities e RegisteredApplications, sotto HKCU; su Linux una voce .desktop; sul Mac li
// dichiara il pacchetto. È solo un'offerta: il programma del doppio clic resta quello di prima (services/doppioClic.js).
'use strict';

const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
require('../shared/linguaggiCodice.js');
require('../shared/tipiDiFile.js');
const Codice = require('./associazioniCodice');

// La classe di prima delle famiglie: chi aveva scelto Filo per i PDF o gli HTML ha la scelta legata a questa.
const PROGID_VECCHIO = 'Filo.Pagina';
const NOME = 'Filo';
const CHIAVE = 'sn_apertura_dal_sistema';
const CLASSI = 'HKEY_CURRENT_USER\\Software\\Classes';
const CLIENTE = `HKEY_CURRENT_USER\\Software\\Clients\\StartMenuInternet\\${NOME}`;
const CAPACITA = `Software\\Clients\\StartMenuInternet\\${NOME}\\Capabilities`;
// Dove Windows ricorda il primo nome letto di un programma, e non lo rilegge più.
const NOMI_RICORDATI = `${CLASSI}\\Local Settings\\Software\\Microsoft\\Windows\\Shell\\MuiCache`;
// La pagina di Filo nelle App predefinite: il nome è quello scritto in RegisteredApplications (Windows 10 apre l'elenco).
const PAGINA_PREDEFINITE = `ms-settings:defaultapps?registeredAppUser=${NOME}`;

const T = globalThis.SN_TIPI_DI_FILE;

// Le icone dei tipi le legge Windows, che dentro il pacchetto di Filo non guarda: nel programma installato stanno fuori.
const cartellaIcone = (impacchettato) => (impacchettato ? path.join(process.resourcesPath || '', 'icone-tipi') : path.join(__dirname, '..', '..', 'assets', 'icons', 'tipi'));

// Solo aggiunte: il programma predefinito di ogni tipo (il valore di .ext e la scelta dell'utente) resta quello di prima.
// `conVecchia`: le estensioni dove l'utente ha scelto Filo con la classe di prima.
function regWindows({ eseguibile, argomenti = [], impacchettato = false, icone = '', conVecchia = [] }) {
  const s = Codice.regStringa;
  const cmd = [eseguibile, ...argomenti].map((a) => `"${a}"`).join(' ');
  const diFilo = s(`"${eseguibile}",0`);
  const righe = ['Windows Registry Editor Version 5.00', ''];
  const classe = (progid, tipo, icona) => {
    righe.push(`[${CLASSI}\\${progid}]`, `@=${s(tipo)}`, '');
    righe.push(`[${CLASSI}\\${progid}\\DefaultIcon]`, `@=${icona}`, '');
    righe.push(`[${CLASSI}\\${progid}\\Application]`, `${s('ApplicationName')}=${s(NOME)}`, `${s('ApplicationIcon')}=${diFilo}`, '');
    righe.push(`[${CLASSI}\\${progid}\\shell\\open]`, `${s('FriendlyAppName')}=${s(NOME)}`, '');
    righe.push(`[${CLASSI}\\${progid}\\shell\\open\\command]`, `@=${s(`${cmd} "%1"`)}`, '');
  };
  classe(PROGID_VECCHIO, 'Documento aperto con Filo', diFilo);
  for (const f of T.FAMIGLIE) classe(f.progid, f.tipo, icone ? s(path.win32.join(icone, `${f.id}.ico`)) : diFilo);
  for (const f of T.FAMIGLIE) {
    for (const e of Object.keys(f.ext)) {
      // Con due classi Filo comparirebbe due volte.
      righe.push(`[${CLASSI}\\.${e}\\OpenWithProgids]`, `${s(f.progid)}=hex(0):`, ...(conVecchia.includes(e) ? [] : [`${s(PROGID_VECCHIO)}=-`]), '');
    }
  }
  // In sviluppo l'eseguibile è Electron: il suo nome non si tocca.
  if (impacchettato) {
    const app = `${CLASSI}\\Applications\\${path.win32.basename(eseguibile)}`;
    righe.push(`[${app}]`, `${s('FriendlyAppName')}=${s(NOME)}`, '');
    righe.push(`[${app}\\shell\\open]`, `${s('FriendlyAppName')}=${s(NOME)}`, '');
    righe.push(`[${app}\\shell\\open\\command]`, `@=${s(`${cmd} "%1"`)}`, '');
    righe.push(`[${NOMI_RICORDATI}]`, `${s(`${eseguibile}.FriendlyAppName`)}=${s(NOME)}`, '');
  }
  righe.push(`[${CLIENTE}]`, `@=${s(NOME)}`, '');
  righe.push(`[${CLIENTE}\\DefaultIcon]`, `@=${diFilo}`, '');
  righe.push(`[${CLIENTE}\\shell\\open\\command]`, `@=${s(cmd)}`, '');
  righe.push(`[${CLIENTE}\\Capabilities]`, `${s('ApplicationName')}=${s(NOME)}`,
    `${s('ApplicationDescription')}=${s('Apre foto, PDF, video, audio, pagine, documenti, fogli di calcolo, archivi e testi del computer.')}`,
    `${s('ApplicationIcon')}=${diFilo}`, '');
  righe.push(`[${CLIENTE}\\Capabilities\\FileAssociations]`, ...T.FAMIGLIE.flatMap((f) => Object.keys(f.ext).map((e) => `${s(`.${e}`)}=${s(f.progid)}`)), '');
  righe.push(`[${CLIENTE}\\Capabilities\\StartMenu]`, `${s('StartMenuInternet')}=${s(NOME)}`, '');
  righe.push('[HKEY_CURRENT_USER\\Software\\RegisteredApplications]', `${s(NOME)}=${s(CAPACITA)}`, '');
  return righe.join('\r\n');
}

let coda = Promise.resolve();
// Nelle prove il sistema non si tocca: il contenuto che si sarebbe scritto finisce qui.
const registro = [];

const inFila = (lavoro) => {
  const giro = coda.then(lavoro);
  coda = giro.catch(() => ({}));
  return giro;
};
const impronta = (testo) => createHash('sha256').update(testo).digest('hex');
const salvata = async () => (((await require('./shim/storage').get([CHIAVE]))[CHIAVE]) || {}).firma;
const salva = (firma) => require('./shim/storage').set({ [CHIAVE]: { firma } });

// Scrive la registrazione se manca o se è cambiata (Filo spostato, tipi nuovi). `forza`: la riscrive comunque.
function sincronizza({ piattaforma = process.platform, forza = false } = {}) {
  if (piattaforma === 'linux') return inFila(() => suLinux({ forza }));
  return inFila(async () => {
    if (piattaforma !== 'win32') return { ok: false, motivo: 'piattaforma' };
    const prova = process.env.NODE_ENV === 'test';
    const l = Codice.lanciatore();
    const Windows = require('./services/programmiWindows');
    const scelte = prova ? {} : await Windows.scelte();
    const conVecchia = Object.keys(scelte).filter((e) => scelte[e] === PROGID_VECCHIO);
    const contenuto = regWindows({ ...l, icone: cartellaIcone(l.impacchettato), conVecchia });
    if (prova) { registro.push({ contenuto, forza }); return { ok: true, fatto: true }; }
    const firma = impronta(contenuto);
    // La disinstallazione toglie le voci ma lascia i dati di Filo, e questa firma con loro.
    const scritta = async () => (await Codice.esegui('reg.exe', ['query', `${CLASSI}\\${T.FAMIGLIE[0].progid}`])).ok;
    if (!forza && (await salvata()) === firma && (await scritta())) return { ok: true, fatto: false };
    const file = path.join(os.tmpdir(), 'filo-apertura-dal-sistema.reg');
    try {
      await fs.promises.writeFile(file, Buffer.from(`\uFEFF${contenuto}`, 'utf16le'));
      const r = await Codice.esegui('reg.exe', ['import', file]);
      if (!r.ok) return { ok: false, motivo: 'comando', errore: `reg: ${r.errore}` };
    } catch (e) {
      return { ok: false, motivo: 'file', errore: String((e && e.message) || e).slice(0, 300) };
    } finally {
      fs.promises.rm(file, { force: true }).catch(() => {});
    }
    // Senza, Esplora file tiene i nomi e le icone di prima fino al riavvio.
    await Windows.avvisa();
    await salva(firma);
    return { ok: true, fatto: true };
  });
}

// ── Linux ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const { cartellaVoci } = Codice;

// Chi aveva il doppio clic prima che arrivasse la voce integrata: dove nessuno ha scelto Filo, il primo degli altri.
async function primaDellaVoce(mime) {
  const Doppio = require('./services/doppioClic');
  const scelti = new Set();
  for (const d of [process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), cartellaVoci()]) {
    const liste = await fs.promises.readdir(d).catch(() => []);
    for (const f of liste.filter((x) => /(^|-)mimeapps\.list$/.test(x))) {
      const predefiniti = (await fs.promises.readFile(path.join(d, f), 'utf8').catch(() => '')).split(/^(?=\[)/m).filter((s) => s.startsWith('[Default Applications]')).join('\n');
      for (const [, m, chi] of predefiniti.matchAll(/^([^=#[\n]+)=(.*)$/gm)) if (chi.split(';').some((x) => Doppio.eFilo(x.trim(), 'linux'))) scelti.add(m.trim());
    }
  }
  return Doppio.altriLinux(mime.filter((m) => !scelti.has(m))).then((a) => Object.fromEntries(Object.entries(a).map(([m, v]) => [m, v[0]])));
}

// Il programma è un file solo, e nessuno lo installa: la voce che il gestore dei file legge la scrive Filo, all'avvio o
// (`forza`) quando l'utente lo sceglie per un tipo. Se ce n'è già una integrata resta quella.
async function suLinux({ forza = false } = {}) {
  const l = Codice.lanciatore();
  if (!forza && !process.env.APPIMAGE) return { ok: true, fatto: false };
  const codice = ((await require('./shim/storage').get([Codice.CHIAVE]))[Codice.CHIAVE]) || {};
  const altrove = (codice.acceso && codice.tipi && codice.tipi.mime) || [];
  const mime = T.perLinux().filter((m) => !altrove.includes(m));
  const contenuto = Codice.desktopLinux({ ...l, mime });
  if (process.env.NODE_ENV === 'test') { registro.push({ contenuto, forza }); return { ok: true, fatto: true }; }
  const voce = path.join(cartellaVoci(), Codice.DESKTOP_APRI);
  const integrata = Codice.voceIntegrata();
  const firma = impronta(integrata ? `${integrata}\n${T.perLinux()}` : contenuto);
  if ((integrata || fs.existsSync(voce)) && (await salvata()) === firma) return { ok: true, fatto: false };
  const Doppio = require('./services/doppioClic');
  const prima = integrata ? await primaDellaVoce(mime) : await Doppio.predefinitiLinux(mime);
  if (!integrata) try {
    await fs.promises.mkdir(cartellaVoci(), { recursive: true });
    await fs.promises.mkdir(path.dirname(Codice.iconaLinux()), { recursive: true });
    await fs.promises.writeFile(Codice.iconaLinux(), await fs.promises.readFile(path.join(__dirname, '..', '..', 'assets', 'icons', 'icon-256.png')));
    await fs.promises.writeFile(voce, contenuto);
  } catch (e) {
    return { ok: false, motivo: 'file', errore: String((e && e.message) || e).slice(0, 300) };
  }
  if (!integrata) await Codice.esegui('update-desktop-database', [cartellaVoci()]);
  // Dove l'utente non ha mai scelto, alcuni sistemi prendono l'ultimo arrivato: chi apriva quel tipo lo riprende.
  const dopo = prima ? await Doppio.predefinitiLinux(mime) : null;
  const rubati = {};
  for (const m of dopo ? mime : []) {
    if (prima[m] && !Doppio.eFilo(prima[m], 'linux') && Doppio.eFilo(dopo[m], 'linux')) (rubati[prima[m]] = rubati[prima[m]] || []).push(m);
  }
  for (const [programma, mm] of Object.entries(rubati)) await Codice.esegui('xdg-mime', ['default', programma, ...mm]);
  await salva(firma);
  return { ok: true, fatto: true };
}
const scriviVoceLinux = async () => (await sincronizza({ piattaforma: 'linux', forza: true })).ok;

// ── La pagina di Windows dove si sceglie ─────────────────────────────────────────────────────────────────────────────

const FRASI = {
  registrazione: 'Non sono riuscito a mettere Filo fra i programmi di Windows che aprono i file. Riprova fra poco.',
  pagina: 'Non sono riuscito ad aprire le impostazioni di Windows. Le trovi in Impostazioni, App, App predefinite, Filo.',
  scegli: (accanto) => `Ho aperto le App predefinite di Windows sulla pagina di Filo: scegli Filo accanto a ${accanto}. Windows non lascia che sia un programma a sceglierlo da solo.`,
  togli: (accanto, altro) => `Ho aperto le App predefinite di Windows sulla pagina di Filo: accanto a ${accanto} scegli ${altro || 'il programma che vuoi'} al posto di Filo.`,
};

async function portaAllaScelta({ accanto, togli = false, altro = '' }) {
  const r = await sincronizza({ piattaforma: 'win32', forza: true });
  if (!r.ok) {
    console.warn('[Filo] registrazione dei tipi di file non riuscita:', r.errore || r.motivo);
    return { ok: false, motivo: 'registrazione', frase: FRASI.registrazione };
  }
  try {
    await require('electron').shell.openExternal(PAGINA_PREDEFINITE);
  } catch (e) {
    console.warn('[Filo] App predefinite non aperte:', (e && e.message) || e);
    return { ok: false, motivo: 'pagina', frase: FRASI.pagina };
  }
  return { ok: true, frase: togli ? FRASI.togli(accanto, altro) : FRASI.scegli(accanto) };
}

// All'avvio, dopo la finestra: come il protocollo `filo://`, le prove non cambiano il sistema di chi le lancia.
function avvia() {
  setTimeout(() => {
    sincronizza().then((r) => { if (r && r.ok === false && r.motivo !== 'piattaforma') console.warn('[Filo] registrazione dei tipi di file:', r.errore || r.motivo); }, () => {});
  }, 5000).unref?.();
}

module.exports = { PROGID_VECCHIO, NOME, CHIAVE, PAGINA_PREDEFINITE, FRASI, regWindows, sincronizza, scriviVoceLinux, portaAllaScelta, avvia, registro };

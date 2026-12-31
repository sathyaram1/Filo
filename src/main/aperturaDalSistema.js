// Filo fra i programmi che aprono pagine HTML, PDF, immagini, audio, video e fogli (#2871): su Windows ProgID, voce di StartMenuInternet
// con le Capabilities e RegisteredApplications, sotto HKCU. Non sceglie il predefinito: Windows lo lascia solo
// all'utente, e la chat lo porta alla pagina giusta. I tipi: OFFERTI_AL_SISTEMA in services/fileDelComputer.js.
'use strict';

const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const Codice = require('./associazioniCodice');

const PROGID = 'Filo.Pagina';
const NOME = 'Filo';
const CHIAVE = 'sn_apertura_dal_sistema';
const CLASSI = 'HKEY_CURRENT_USER\\Software\\Classes';
const CLIENTE = `HKEY_CURRENT_USER\\Software\\Clients\\StartMenuInternet\\${NOME}`;
const CAPACITA = `Software\\Clients\\StartMenuInternet\\${NOME}\\Capabilities`;
// La pagina di Filo nelle App predefinite: il nome è quello scritto in RegisteredApplications (Windows 10 apre l'elenco).
const PAGINA_PREDEFINITE = `ms-settings:defaultapps?registeredAppUser=${NOME}`;

const tipi = () => [...require('./services/fileDelComputer').OFFERTI_AL_SISTEMA];

// Solo aggiunte: il programma predefinito di ogni tipo (il valore di .ext e la scelta dell'utente) resta quello di prima.
function regWindows({ eseguibile, argomenti = [], ext }) {
  const s = Codice.regStringa;
  const cmd = [eseguibile, ...argomenti].map((a) => `"${a}"`).join(' ');
  const icona = s(`"${eseguibile}",0`);
  const righe = ['Windows Registry Editor Version 5.00', ''];
  righe.push(`[${CLASSI}\\${PROGID}]`, `@=${s('Pagina aperta con Filo')}`, '');
  righe.push(`[${CLASSI}\\${PROGID}\\DefaultIcon]`, `@=${icona}`, '');
  righe.push(`[${CLASSI}\\${PROGID}\\shell\\open\\command]`, `@=${s(`${cmd} "%1"`)}`, '');
  for (const e of ext) righe.push(`[${CLASSI}\\.${e}\\OpenWithProgids]`, `${s(PROGID)}=hex(0):`, '');
  righe.push(`[${CLIENTE}]`, `@=${s(NOME)}`, '');
  righe.push(`[${CLIENTE}\\DefaultIcon]`, `@=${icona}`, '');
  righe.push(`[${CLIENTE}\\shell\\open\\command]`, `@=${s(cmd)}`, '');
  righe.push(`[${CLIENTE}\\Capabilities]`, `${s('ApplicationName')}=${s(NOME)}`,
    `${s('ApplicationDescription')}=${s('Apre pagine HTML, PDF, immagini, audio, video, fogli di calcolo e archivi del computer in una scheda di Filo.')}`,
    `${s('ApplicationIcon')}=${icona}`, '');
  righe.push(`[${CLIENTE}\\Capabilities\\FileAssociations]`, ...ext.map((e) => `${s(`.${e}`)}=${s(PROGID)}`), '');
  righe.push(`[${CLIENTE}\\Capabilities\\StartMenu]`, `${s('StartMenuInternet')}=${s(NOME)}`, '');
  righe.push('[HKEY_CURRENT_USER\\Software\\RegisteredApplications]', `${s(NOME)}=${s(CAPACITA)}`, '');
  return righe.join('\r\n');
}

let coda = Promise.resolve();
// Nelle prove il registro non si tocca: il contenuto che si sarebbe importato finisce qui.
const registro = [];

// Scrive la registrazione se manca o se è cambiata (Filo spostato, tipi nuovi). `forza`: la riscrive comunque.
function sincronizza({ piattaforma = process.platform, forza = false } = {}) {
  const giro = coda.then(async () => {
    // Su Mac e Linux non c'è un registro di capacità da scrivere: i tipi li dichiara il pacchetto.
    if (piattaforma !== 'win32') return { ok: false, motivo: 'piattaforma' };
    const contenuto = regWindows({ ...Codice.lanciatore(), ext: tipi() });
    if (process.env.NODE_ENV === 'test') { registro.push({ contenuto, forza }); return { ok: true, fatto: true }; }
    const storage = require('./shim/storage');
    const firma = createHash('sha256').update(contenuto).digest('hex');
    const salvato = ((await storage.get([CHIAVE]))[CHIAVE]) || {};
    if (!forza && salvato.firma === firma) return { ok: true, fatto: false };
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
    await storage.set({ [CHIAVE]: { firma } });
    return { ok: true, fatto: true };
  });
  coda = giro.catch(() => ({}));
  return giro;
}

const FRASI = {
  win32: 'Ho aperto le App predefinite di Windows sulla pagina di Filo: accanto a .html, .htm e agli altri tipi che vuoi, scegli Filo. Windows non lascia che sia un programma a sceglierlo da solo.',
  registrazione: 'Non sono riuscito a mettere Filo fra i programmi di Windows che aprono le pagine. Riprova fra poco.',
  pagina: 'Non sono riuscito ad aprire le impostazioni di Windows. Le trovi in Impostazioni, App, App predefinite, Filo.',
  darwin: 'Su Mac lo scegli dal Finder: tasto destro su un file .html, «Apri con», «Altro…», in «Abilita» scegli «Tutte le applicazioni», poi Filo con «Apri sempre con».',
  linux: 'Su Linux lo scegli dal gestore dei file: tasto destro su un file .html, «Apri con un\'altra applicazione», poi Filo.',
};

// Le prove della chat su un sistema diverso da quello che le corre: il registro resta comunque intatto (vedi sopra).
let piattaformaDiProva = null;

// La richiesta in chat («apri gli html con Filo»): la registrazione rifatta e la pagina di Windows dove si sceglie.
async function portaAllaScelta({ piattaforma = piattaformaDiProva || process.platform } = {}) {
  if (piattaforma !== 'win32') return { ok: false, motivo: 'piattaforma', frase: FRASI[piattaforma] || FRASI.linux };
  const r = await sincronizza({ piattaforma, forza: true });
  if (!r.ok) {
    console.warn('[Filo] registrazione per le pagine non riuscita:', r.errore || r.motivo);
    return { ok: false, motivo: 'registrazione', frase: FRASI.registrazione };
  }
  try {
    await require('electron').shell.openExternal(PAGINA_PREDEFINITE);
  } catch (e) {
    console.warn('[Filo] App predefinite non aperte:', (e && e.message) || e);
    return { ok: false, motivo: 'pagina', frase: FRASI.pagina };
  }
  return { ok: true, frase: FRASI.win32 };
}

// All'avvio, dopo la finestra: come il protocollo `filo://`, le prove non cambiano il sistema di chi le lancia.
function avvia() {
  setTimeout(() => {
    sincronizza().then((r) => { if (r && r.ok === false && r.motivo !== 'piattaforma') console.warn('[Filo] registrazione per le pagine:', r.errore || r.motivo); }, () => {});
  }, 5000).unref?.();
}

const _perProve = {
  usaPiattaforma(p) { if (process.env.NODE_ENV === 'test') piattaformaDiProva = p || null; },
};

module.exports = { PROGID, NOME, CHIAVE, PAGINA_PREDEFINITE, FRASI, regWindows, sincronizza, portaAllaScelta, avvia, registro, _perProve };

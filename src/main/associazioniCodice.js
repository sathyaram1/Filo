// Filo come programma predefinito per i file di codice (#1435), solo se l'utente lo accende (Preferenze o a parole), e
// spegnendolo tornano i programmi di prima. In «Apri con» Filo c'è comunque (aperturaDalSistema.js). Tre rami, uno per
// sistema; i tipi stanno in src/shared/linguaggiCodice.js. Regole: patterns/mac-e-linux-si-rompono-in-silenzio.md.
'use strict';

const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { execFile } = require('node:child_process');
const { programmaIntero } = require('./services/programmaIntero');
require('../shared/linguaggiCodice.js');
require('../shared/tipiDiFile.js');

const PROGID = 'Filo.Codice';
const DESKTOP = 'filo-codice.desktop';
// La voce con cui Filo si offre per tutti gli altri tipi (aperturaDalSistema.js).
const DESKTOP_APRI = 'filo-apri.desktop';
const BUNDLE = 'ai.filo.desktop';
const CHIAVE = 'sn_associazioni_codice';
// Il ruolo «tutti» di LaunchServices (kLSRolesAll).
const RUOLI_TUTTI = 0xFFFFFFFF;

const tipi = (scelti) => globalThis.SN_LINGUAGGI_CODICE.associazioni(scelti);

// ── Windows: un .reg solo, importato con reg.exe, sotto HKCU (niente permessi d'amministratore) ──────────────────
const regStringa = (s) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
const CLASSI = 'HKEY_CURRENT_USER\\Software\\Classes';

function regWindows(acceso, { eseguibile, argomenti = [], ext, precedenti = {} }) {
  const righe = ['Windows Registry Editor Version 5.00', ''];
  if (acceso) {
    const cmd = [eseguibile, ...argomenti].map((a) => `"${a}"`).join(' ');
    // Nome e icona del tipo li scrive aperturaDalSistema.js, con quelli delle altre famiglie.
    righe.push(`[${CLASSI}\\${PROGID}\\shell\\open\\command]`, `@=${regStringa(`${cmd} "%1"`)}`, '');
    for (const e of ext) righe.push(`[${CLASSI}\\.${e}]`, `@=${regStringa(PROGID)}`, '');
  } else {
    // La classe resta: è l'offerta di aperturaDalSistema.js, che vale anche con la scelta spenta.
    for (const e of ext) {
      const prima = precedenti[e];
      righe.push(`[${CLASSI}\\.${e}]`, prima ? `@=${regStringa(prima)}` : '@=-', '');
    }
  }
  // In «Apri con» una classe per tipo: un CSV ci sta già come foglio (aperturaDalSistema.js), e Filo comparirebbe due volte.
  for (const e of ext) {
    const f = globalThis.SN_TIPI_DI_FILE.famigliaDi(`.${e}`);
    const altrove = !!f && f.progid !== PROGID;
    if (acceso || altrove) righe.push(`[${CLASSI}\\.${e}\\OpenWithProgids]`, `${regStringa(PROGID)}=${altrove ? '-' : 'hex(0):'}`, '');
  }
  return righe.join('\r\n');
}

// Il valore predefinito di HKCU\…\.ext come lo stampa `reg query /ve` (la parola «(Predefinito)» cambia con la lingua).
function leggiRegQuery(stdout) {
  const m = /REG_(?:EXPAND_)?SZ\s+(.*)$/m.exec(String(stdout || ''));
  const v = m ? m[1].trim() : '';
  return v && v !== PROGID ? v : null;
}

// ── Linux: una voce .desktop nascosta e xdg-mime ────────────────────────────────────────────────────────────────
const cartellaVoci = () => path.join(datiLinux(), 'applications');
// La voce del pacchetto, scritta da chi integra i programmi a file solo (AppImageLauncher): ha già tutti i tipi, e
// un'altra accanto mostrerebbe Filo due volte in «Apri con».
const voceIntegrata = () => { try { return fs.readdirSync(cartellaVoci()).find((f) => /^(appimagekit_.*-)?filo\.desktop$/i.test(f)) || ''; } catch (_) { return ''; } };

// Desktop Entry: un argomento con spazi va fra virgolette, dentro si proteggono " ` $ \ e il % si raddoppia.
const desktopArg = (a) => `"${String(a).replace(/([\\"`$])/g, '\\$1').replace(/%/g, '%%')}"`;

const datiLinux = (casa = os.homedir()) => (path.isAbsolute(process.env.XDG_DATA_HOME || '') ? process.env.XDG_DATA_HOME : path.join(casa, '.local', 'share'));
// Il programma è un file solo: la sua icona sta fuori da lui, o il sistema non la trova.
const iconaLinux = () => path.join(datiLinux(), 'icons', 'filo.png');

function desktopLinux({ eseguibile, argomenti = [], mime }) {
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Name=Filo',
    'Comment=Apre i file in Filo',
    `Icon=${iconaLinux()}`,
    // Cancellato il programma, la voce non compare più.
    `TryExec=${eseguibile}`,
    `Exec=${[eseguibile, ...argomenti].map(desktopArg).join(' ')} %F`,
    'Terminal=false',
    'NoDisplay=true',
    'StartupWMClass=Filo',
    `MimeType=${mime.join(';')};`,
    '',
  ].join('\n');
}

// Toglie una voce di Filo da mimeapps.list, per tutti i tipi o solo per `mime`: le righe che restano vuote se ne vanno,
// quelle degli altri programmi restano.
function pulisciMimeapps(testo, { voce = DESKTOP, mime = null } = {}) {
  return String(testo || '').split('\n').map((riga) => {
    const m = /^([^=#[]+)=(.*)$/.exec(riga);
    if (!m || !m[2].includes(voce) || (mime && !mime.includes(m[1].trim()))) return riga;
    const resto = m[2].split(';').filter((x) => x && x !== voce);
    return resto.length ? `${m[1]}=${resto.join(';')};` : null;
  }).filter((r) => r !== null).join('\n');
}

// ── Mac: LaunchServices da JavaScript for Automation ─────────────────────────────────────────────────────────────
function jxaMac(acceso, { uti, precedenti = {} }) {
  const lavoro = acceso
    ? uti.map((u) => ({ u, a: BUNDLE }))
    : uti.map((u) => ({ u, a: precedenti[u] || 'com.apple.TextEdit' }));
  return [
    "ObjC.import('CoreServices');",
    `const lavoro = ${JSON.stringify(lavoro)};`,
    'const prima = {};',
    'for (const { u, a } of lavoro) {',
    `  const p = $.LSCopyDefaultRoleHandlerForContentType($(u), ${RUOLI_TUTTI});`,
    '  prima[u] = p ? ObjC.unwrap(ObjC.castRefToObject(p)) : null;',
    `  $.LSSetDefaultRoleHandlerForContentType($(u), ${RUOLI_TUTTI}, $(a));`,
    '}',
    'JSON.stringify(prima);',
  ].join('\n');
}

// Il piano di un sistema, senza eseguirlo: { passi: [{ tipo: 'scrivi'|'togli'|'esegui', … }] }. Puro.
function piano(piattaforma, acceso, ctx) {
  const t = ctx.tipi || tipi();
  if (piattaforma === 'win32') {
    const file = path.join(ctx.temp, 'filo-associazioni-codice.reg');
    return {
      passi: [
        { tipo: 'scrivi', percorso: file, contenuto: regWindows(acceso, { ...ctx, ext: t.ext }), codifica: 'utf16le' },
        { tipo: 'esegui', file: 'reg.exe', args: ['import', file] },
        { tipo: 'togli', percorso: file },
      ],
    };
  }
  if (piattaforma === 'darwin') {
    return { passi: [{ tipo: 'esegui', file: 'osascript', args: ['-l', 'JavaScript', '-e', jxaMac(acceso, { uti: t.uti, precedenti: ctx.precedenti })], precedenti: true }] };
  }
  if (piattaforma === 'linux') {
    const cartella = path.join(ctx.casa, '.local', 'share', 'applications');
    const voce = path.join(cartella, DESKTOP);
    const integrata = ctx.integrata || '';
    if (acceso) {
      return {
        passi: [
          ...(integrata ? [] : [{ tipo: 'scrivi', percorso: voce, contenuto: desktopLinux({ ...ctx, mime: t.mime }) }]),
          { tipo: 'esegui', file: 'xdg-mime', args: ['default', integrata || DESKTOP, ...t.mime] },
          { tipo: 'esegui', file: 'update-desktop-database', args: [cartella], facoltativo: true },
        ],
      };
    }
    const perProgramma = {};
    for (const m of t.mime) {
      const p = ctx.precedenti && ctx.precedenti[m];
      if (p && ![DESKTOP, DESKTOP_APRI, integrata].includes(p)) (perProgramma[p] = perProgramma[p] || []).push(m);
    }
    return {
      passi: [
        ...Object.entries(perProgramma).map(([p, mm]) => ({ tipo: 'esegui', file: 'xdg-mime', args: ['default', p, ...mm] })),
        { tipo: 'pulisci', percorso: path.join(ctx.configurazione || path.join(ctx.casa, '.config'), 'mimeapps.list'), voci: [{ voce: DESKTOP }, ...(integrata ? [{ voce: integrata, mime: t.mime }] : [])] },
        { tipo: 'togli', percorso: voce },
        { tipo: 'esegui', file: 'update-desktop-database', args: [cartella], facoltativo: true },
      ],
    };
  }
  return { passi: [] };
}

// Filo aperto col doppio clic su un file lavora nella cartella di quel file: su Windows nessun programma si avvia per nome.
function esegui(nome, args) {
  const file = programmaIntero(nome);
  if (!file) return Promise.resolve({ ok: false, stdout: '', errore: `${nome} non trovato` });
  return new Promise((risolvi) => {
    try {
      execFile(file, args, { timeout: 15000, windowsHide: true, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
        risolvi({ ok: !err, stdout: String(stdout || ''), errore: err ? String(stderr || err.message || '').slice(0, 400) : '' });
      });
    } catch (e) { risolvi({ ok: false, stdout: '', errore: String(e && e.message || e) }); }
  });
}

// Chi apre i tipi adesso, per rimetterlo allo spegnimento. Su Mac lo dice lo stesso script che registra.
async function leggiPrecedenti(piattaforma, t) {
  const out = {};
  if (piattaforma === 'win32') {
    await Promise.all(t.ext.map(async (e) => {
      const r = await esegui('reg.exe', ['query', `HKCU\\Software\\Classes\\.${e}`, '/ve']);
      out[e] = r.ok ? leggiRegQuery(r.stdout) : null;
    }));
  } else if (piattaforma === 'linux') {
    const mie = ['', DESKTOP, DESKTOP_APRI, voceIntegrata()];
    await Promise.all(t.mime.map(async (m) => {
      const r = await esegui('xdg-mime', ['query', 'default', m]);
      const v = r.ok ? r.stdout.trim() : '';
      out[m] = mie.includes(v) ? null : v;
    }));
  }
  return out;
}

// Come il sistema deve lanciare Filo: l'AppImage da cui gira su Linux, in sviluppo Electron più la cartella di Filo.
function lanciatore({ env = process.env, piattaforma = process.platform } = {}) {
  const { app } = require('electron');
  const eseguibile = (piattaforma === 'linux' && env.APPIMAGE) || process.execPath;
  const argomenti = process.defaultApp && process.argv.length >= 2 ? [path.resolve(process.argv[1])] : [];
  return { eseguibile, argomenti, impacchettato: !!(app && app.isPackaged) };
}

let coda = Promise.resolve();
const registro = [];

async function applica(acceso, { prima = {}, t = tipi() } = {}) {
  const piattaforma = process.platform;
  const l = lanciatore();
  if (piattaforma === 'darwin' && !l.impacchettato && acceso) return { ok: false, motivo: 'sviluppo' };
  // Le prove non cambiano il sistema di chi le lancia, e non lo leggono: il piano si scrive e basta.
  const prova = process.env.NODE_ENV === 'test';
  const precedenti = acceso && !prova ? await leggiPrecedenti(piattaforma, t) : (prima.precedenti || {});
  const p = piano(piattaforma, acceso, { ...l, tipi: t, precedenti, temp: os.tmpdir(), casa: os.homedir(), configurazione: process.env.XDG_CONFIG_HOME || '', integrata: !prova && piattaforma === 'linux' ? voceIntegrata() : '' });
  if (prova) {
    registro.push({ acceso, piattaforma, passi: p.passi.map((x) => ({ tipo: x.tipo, file: x.file, args: x.args && x.args.slice(0, 3), percorso: x.percorso })) });
    return { ok: true, precedenti };
  }
  let macPrima = null;
  for (const passo of p.passi) {
    try {
      if (passo.tipo === 'scrivi') {
        await fs.promises.mkdir(path.dirname(passo.percorso), { recursive: true });
        await fs.promises.writeFile(passo.percorso, passo.codifica === 'utf16le' ? Buffer.from(`\uFEFF${passo.contenuto}`, 'utf16le') : passo.contenuto);
      } else if (passo.tipo === 'togli') {
        await fs.promises.rm(passo.percorso, { force: true });
      } else if (passo.tipo === 'pulisci') {
        const prima = await fs.promises.readFile(passo.percorso, 'utf8').catch(() => null);
        const dopo = prima === null ? null : passo.voci.reduce((t, v) => pulisciMimeapps(t, v), prima);
        if (dopo !== prima) await fs.promises.writeFile(passo.percorso, dopo);
      } else if (passo.tipo === 'esegui') {
        const r = await esegui(passo.file, passo.args);
        if (!r.ok && !passo.facoltativo) return { ok: false, motivo: 'comando', errore: `${passo.file}: ${r.errore}` };
        if (passo.precedenti && acceso) { try { macPrima = JSON.parse(r.stdout.trim() || '{}'); } catch (_) { macPrima = {}; } }
      }
    } catch (e) {
      return { ok: false, motivo: 'file', errore: String(e && e.message || e).slice(0, 300) };
    }
  }
  return { ok: true, precedenti: macPrima ? Object.fromEntries(Object.entries(macPrima).filter(([, v]) => v && v !== BUNDLE)) : precedenti };
}

function avvisa(testo) {
  try { require('./services/avvisoFinestra').avvisoNellaFinestra(testo, { chiave: 'associazioni-codice', errore: 'comando_sistema_non_riuscito' }); } catch (_) {}
}

// Allinea il sistema alla scelta. Spenta e mai accesa: niente da fare, il sistema non si tocca.
function sincronizza(settings) {
  const voluto = !!(settings && settings.editorCodice && settings.editorCodice.predefinito === true);
  const giro = coda.then(async () => {
    const storage = require('./shim/storage');
    const salvato = ((await storage.get([CHIAVE]))[CHIAVE]) || {};
    const chi = lanciatore();
    const firma = [chi.eseguibile, ...chi.argomenti].join('\u0000');
    const e = (settings && settings.editorCodice) || {};
    const t = tipi({ md: e.md, json: e.json, csv: e.csv, log: e.log, txt: e.txt });
    // Chi l'aveva acceso prima dei tipi a scelta non li ha salvati: aveva quelli di serie.
    const presi = salvato.tipi || tipi();
    const stessi = JSON.stringify(presi) === JSON.stringify(t);
    if (voluto && salvato.acceso && salvato.firma === firma && stessi) return { ok: true, fatto: false };
    if (!voluto && !salvato.acceso) return { ok: true, fatto: false };
    let r = { ok: true };
    // Cambiati i tipi si rimettono prima tutti i programmi di prima: un tipo tolto deve tornare al suo.
    if (salvato.acceso && (!voluto || !stessi)) {
      r = await applica(false, { prima: salvato, t: presi });
      if (r.ok && voluto) { await storage.set({ [CHIAVE]: { acceso: false } }); salvato.acceso = false; }
    }
    if (r.ok && voluto) r = await applica(true, { prima: salvato, t });
    if (!r.ok) {
      if (r.motivo !== 'sviluppo') {
        avvisa(voluto
          ? 'Non sono riuscito a rendere Filo il programma per i file di codice. Riprova dalle Preferenze, in «Apri i file con Filo».'
          : 'Non sono riuscito a rimettere i programmi di prima per i file di codice. Riprova dalle Preferenze, in «Apri i file con Filo».');
      }
      return r;
    }
    await storage.set({ [CHIAVE]: voluto ? { acceso: true, firma, tipi: t, precedenti: salvato.acceso ? salvato.precedenti || {} : r.precedenti || {} } : { acceso: false } });
    require('./services/doppioClic').cambiato();
    // I tipi passati a questa voce escono dall'altra, e tornano: Filo in «Apri con» si legge una volta sola. Si aspetta:
    // un secondo cambio nel mezzo sembrerebbe un doppio clic rubato, e tornerebbe indietro.
    if (process.platform === 'linux') await require('./aperturaDalSistema').sincronizza().catch(() => {});
    return { ok: true, fatto: true };
  });
  coda = giro.catch(() => {});
  return giro;
}

let seguito = false;
function avvia() {
  if (seguito) return;
  seguito = true;
  try { globalThis.SN_STORAGE.getSettings().then(sincronizza, () => {}); } catch (_) {}
  require('./shim/storage').onChanged((cambi) => {
    if (!cambi || !cambi.settings) return;
    const prima = cambi.settings.oldValue && cambi.settings.oldValue.editorCodice;
    const dopo = cambi.settings.newValue && cambi.settings.newValue.editorCodice;
    if (JSON.stringify(prima || null) !== JSON.stringify(dopo || null)) sincronizza(cambi.settings.newValue);
  });
}

module.exports = { PROGID, DESKTOP, DESKTOP_APRI, BUNDLE, CHIAVE, RUOLI_TUTTI, cartellaVoci, voceIntegrata, datiLinux, iconaLinux, piano, lanciatore, esegui, regStringa, regWindows, desktopLinux, pulisciMimeapps, jxaMac, leggiRegQuery, sincronizza, avvia, registro };

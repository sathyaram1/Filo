// L'avviso di Windows al 10% di batteria (#4306): Filo lo spegne finché avvisa lui, e rimette il valore di prima. Solo
// BATFLAGSLOW: l'avviso e l'azione critica del 5% non si toccano. Il valore di prima sta sul disco PRIMA del cambio, per
// piano energetico, così si rimette anche dopo un blocco (qui, alla riapertura) e alla disinstallazione (build/installer.nsh,
// che legge lo stesso file). Prove: tests/unit/avvisoBatteriaWindows.test.mjs.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile, execFileSync } = require('node:child_process');

const NOME_FILE = 'avviso-batteria-windows.ini';
const VOCE = ['SUB_BATTERY', 'BATFLAGSLOW'];
const GUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i;

let cartella = () => require('electron').app.getPath('userData');
let prova = null;

function programma() {
  const radice = process.env.SystemRoot || process.env.windir;
  return radice ? path.join(radice, 'System32', 'powercfg.exe') : 'powercfg.exe';
}
function esegui(args) {
  if (prova) return Promise.resolve(prova(args));
  return new Promise((ok, no) => execFile(programma(), args, { windowsHide: true, timeout: 5000, encoding: 'utf8' }, (e, uscita) => (e ? no(e) : ok(String(uscita)))));
}
// All'uscita non c'è tempo di aspettare: il processo di Filo sta finendo.
const eseguiSubito = (args) => (prova ? prova(args) : String(execFileSync(programma(), args, { windowsHide: true, timeout: 5000, encoding: 'utf8' })));

// ── Il file: una sezione INI, che l'installatore sa leggere ──

function leggiFile() {
  const piani = {};
  try {
    const righe = Object.fromEntries(fs.readFileSync(path.join(cartella(), NOME_FILE), 'utf8').split(/\r?\n/)
      .map((r) => /^(\w+)=(.*)$/.exec(r)).filter(Boolean).map((m) => [m[1], m[2].trim()]));
    for (let i = 1; i <= Number(righe.quanti || 0); i++) {
      const ac = Number(righe[`ac${i}`]);
      const dc = Number(righe[`dc${i}`]);
      if (GUID.test(righe[`piano${i}`] || '') && Number.isInteger(ac) && Number.isInteger(dc)) piani[righe[`piano${i}`].toLowerCase()] = { ac, dc };
    }
  } catch (_) {}
  return piani;
}
function scriviFile(piani) {
  const dove = path.join(cartella(), NOME_FILE);
  const tutti = Object.entries(piani);
  if (!tutti.length) { fs.rmSync(dove, { force: true }); return; }
  const righe = ['[avviso]', `quanti=${tutti.length}`];
  tutti.forEach(([g, v], i) => righe.push(`piano${i + 1}=${g}`, `ac${i + 1}=${v.ac}`, `dc${i + 1}=${v.dc}`));
  fs.writeFileSync(dove, `${righe.join('\r\n')}\r\n`);
}

// ── powercfg ──

// Le etichette sono nella lingua di Windows: contano gli ultimi due numeri, il valore alla corrente e quello a batteria.
function valoriDa(uscita) {
  const n = String(uscita || '').match(/0x[0-9a-f]+/gi) || [];
  return n.length >= 2 ? { ac: parseInt(n[n.length - 2], 16), dc: parseInt(n[n.length - 1], 16) } : null;
}
const guidDa = (uscita) => { const m = GUID.exec(String(uscita || '')); return m ? m[0].toLowerCase() : null; };
const LEGGI = (g) => ['/qh', g, ...VOCE];
const METTI = (quale, g, v) => [quale === 'ac' ? '/setacvalueindex' : '/setdcvalueindex', g, ...VOCE, String(v)];

// Le mosse che rimettono un piano: solo dove vale ancora lo zero di Filo. Un valore cambiato dall'utente resta suo.
function mosseRitorno(g, prima, adesso, attivo) {
  const m = ['ac', 'dc'].filter((q) => adesso && adesso[q] === 0 && prima[q] !== 0).map((q) => METTI(q, g, prima[q]));
  return m.length && g === attivo ? [...m, ['/setactive', g]] : m;
}

async function rimetti(piani, g, attivo) {
  for (const a of mosseRitorno(g, piani[g], valoriDa(await esegui(LEGGI(g))), attivo)) await esegui(a);
  delete piani[g];
  scriviFile(piani);
}

// Porta Windows dove deve stare. → { tace, spento, riacceso }: `spento` l'ha appena spento Filo, `riacceso` l'utente l'ha
// riacceso da sé mentre Filo lo teneva spento, e si rispetta.
async function allineaOra(taci) {
  const piani = leggiFile();
  if (!taci && !Object.keys(piani).length) return { tace: false };
  const attivo = guidDa(await esegui(['/getactivescheme']));
  if (!attivo) return { tace: false };
  // Il piano lasciato, o tutti quando avvisa di nuovo Windows.
  for (const g of Object.keys(piani)) if (!taci || g !== attivo) await rimetti(piani, g, attivo).catch((e) => avverti(e));
  if (!taci) return { tace: false };
  const adesso = valoriDa(await esegui(LEGGI(attivo)));
  if (!adesso) return { tace: false };
  const suo = piani[attivo];
  if (suo) {
    if (adesso.ac === 0 && adesso.dc === 0) return { tace: true };
    await rimetti(piani, attivo, attivo);
    return { tace: false, riacceso: true };
  }
  // Già spento dall'utente: non c'è niente da cambiare, e niente da rimettere.
  if (adesso.ac === 0 && adesso.dc === 0) return { tace: true };
  piani[attivo] = adesso;
  scriviFile(piani);
  try {
    await esegui(METTI('ac', attivo, 0));
    await esegui(METTI('dc', attivo, 0));
    await esegui(['/setactive', attivo]);
    const dopo = valoriDa(await esegui(LEGGI(attivo)));
    if (dopo && dopo.ac === 0 && dopo.dc === 0) return { tace: true, spento: true };
  } catch (e) { avverti(e); }
  await rimetti(piani, attivo, attivo).catch((e) => avverti(e));
  return { tace: false };
}
const avverti = (e) => console.warn('[Filo] avviso di batteria di Windows:', e && e.message ? e.message : e);

let coda = Promise.resolve();
let chiuso = false;
function allinea(taci) {
  const p = coda.then(() => (chiuso ? { tace: false } : allineaOra(taci))).catch((e) => { avverti(e); return { tace: false }; });
  coda = p;
  return p;
}

// Chiudendo Filo, o la sessione di Windows: torna tutto com'era, prima che il processo finisca.
function rimettiSubito() {
  chiuso = true;
  const piani = leggiFile();
  if (!Object.keys(piani).length) return;
  try {
    const attivo = guidDa(eseguiSubito(['/getactivescheme']));
    for (const g of Object.keys(piani)) {
      for (const a of mosseRitorno(g, piani[g], valoriDa(eseguiSubito(LEGGI(g))), attivo)) eseguiSubito(a);
      delete piani[g];
    }
  } catch (e) { avverti(e); }
  // Ciò che non si è riusciti a rimettere resta scritto: lo rifà la prossima apertura.
  try { scriviFile(piani); } catch (_) {}
}

const _perProve = {
  usa({ powercfg, dove } = {}) { prova = powercfg || null; if (dove) cartella = () => dove; chiuso = false; coda = Promise.resolve(); },
};

module.exports = { allinea, rimettiSubito, valoriDa, leggiFile, NOME_FILE, _perProve };

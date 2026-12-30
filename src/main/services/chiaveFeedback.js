// La chiave privata dei feedback cifrati (S1.3): dove la si trova sul computer dell'owner. Non esce mai dal main, e
// sul disco sta solo cifrata col portachiavi di sistema, mai in chiaro (#1042). La leggono il triage (handlers/gestione/)
// e i segreti custoditi (#1507). Prove: tests/unit/chiaveFeedback.test.mjs, tests/manage-accesso-chiave.spec.mjs.
'use strict';

const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');

const NOME_FILE = 'chiave-feedback.bin';
// Dove un Filo vecchio la cercava: chi ce l'ha la ritrova nel file cifrato, e il campo se ne va.
const CAMPO_VECCHIO = 'feedbackPrivateKey';
// Largo: la chiave è di circa 200 caratteri, un .env con altre righe qualche KB. Oltre è un altro file.
const MAX_BYTE_FILE = 256 * 1024;

const ERRORI = {
  portachiavi: 'Su questo computer non c’è un portachiavi di sistema dove custodire la chiave: senza, Filo non la salva.',
  vuoto: 'Il file è vuoto.',
  grande: 'Il file è troppo grande per essere una chiave: scegli quello che contiene la chiave privata dei feedback.',
  formato: 'In questo file non c’è una chiave privata dei feedback: scegli il file che la contiene.',
  altra: 'Questa chiave non apre i feedback di Filo: è un’altra chiave.',
  disco: 'Non sono riuscito a salvare la chiave sul disco: riprova.',
};

// Su Windows e Mac il portachiavi c'è sempre (DPAPI, Portachiavi): manca solo se il sistema lo nega, e non c'è un
// passo da suggerire. Su Linux manca quando non gira un servizio dei segreti, e lo si dice.
function motivoPortachiavi(platform = process.platform) {
  if (platform === 'linux') return `${ERRORI.portachiavi} Serve un portachiavi acceso, come GNOME Keyring o KWallet: avvialo e riapri Filo.`;
  return ERRORI.portachiavi;
}

/** PURA. Il testo di un file → la chiave in base64 (PKCS#8 DER), o null. Accetta la chiave sola, un PEM o una
 *  riga `FILO_FEEDBACK_PRIVKEY=` di un .env. */
function chiaveDaTesto(testo) {
  const t = String(testo == null ? '' : testo).replace(/^﻿/, '');
  const riga = t.match(/^\s*(?:export\s+)?FILO_FEEDBACK_PRIVKEY\s*=\s*(.+)$/m);
  let corpo = riga ? riga[1].trim().replace(/^["']|["']$/g, '') : t;
  const pem = corpo.match(/-----BEGIN PRIVATE KEY-----([\s\S]+?)-----END PRIVATE KEY-----/);
  if (pem) corpo = pem[1];
  corpo = corpo.replace(/\s+/g, '');
  if (!corpo || !/^[A-Za-z0-9+/_-]+=*$/.test(corpo)) return null;
  const der = Buffer.from(corpo.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  try {
    const k = crypto.createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
    if (k.asymmetricKeyType !== 'ec' || k.asymmetricKeyDetails?.namedCurve !== 'prime256v1') return null;
  } catch (_) { return null; }
  return der.toString('base64');
}

/** PURA. La pubblica (base64url, punto non compresso) che corrisponde alla privata. */
function pubblicaDi(privB64) {
  const jwk = crypto.createPublicKey(crypto.createPrivateKey({ key: Buffer.from(privB64, 'base64'), format: 'der', type: 'pkcs8' }))
    .export({ format: 'jwk' });
  return Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64url');
}

// Fuori da Electron (unit test che non passano un deposito) non c'è né portachiavi né storage.json.
const FUORI_DA_ELECTRON = !process.versions.electron;

function depositoDiSistema() {
  if (FUORI_DA_ELECTRON) return { cifra: () => false, leggi: () => null, scrivi() { throw new Error('fuori da Electron'); } };
  const electron = require('electron');
  const Disco = require('./scritturaAtomica');
  const { portachiaviVero } = require('./segretiLetti');
  const file = () => path.join(electron.app.getPath('userData'), NOME_FILE);
  return {
    // Senza un portachiavi vero (Linux con `basic_text`) la cifratura vale quanto il chiaro: niente ripiego, su ogni sistema.
    cifra: () => portachiaviVero(electron.safeStorage),
    leggi() {
      const raw = Disco.leggiSync(file());
      return raw ? electron.safeStorage.decryptString(raw) : null;
    },
    scrivi(chiave) { Disco.scriviSync(file(), electron.safeStorage.encryptString(chiave), { mode: 0o600 }); },
  };
}

function storageDiSistema() {
  if (FUORI_DA_ELECTRON) return { leggi: async () => undefined, togli: async () => {} };
  const S = require('../shim/storage');
  return {
    async leggi() { return (await S.get(CAMPO_VECCHIO))[CAMPO_VECCHIO]; },
    async togli() { await S.remove(CAMPO_VECCHIO); },
  };
}

// La chiave dello sviluppo: tests/agent/.env del checkout, che nel pacchetto installato non c'è.
function envDiSviluppo(file = path.join(__dirname, '..', '..', '..', 'tests', 'agent', '.env')) {
  try {
    if (!fs.existsSync(file)) return null;
    const m = fs.readFileSync(file, 'utf8').match(/^FILO_FEEDBACK_PRIVKEY\s*=\s*(.+)$/m);
    return m ? m[1].trim().replace(/^["']|["']$/g, '') : null;
  } catch (_) { return null; }
}

/** `deposito` { cifra(), leggi(), scrivi(chiave) }, `storage` { leggi(), togli() }, `env`, `sviluppo()`,
 *  `pubblica()`: quelli veri fuori dai test. */
function crea({ deposito, storage, env = process.env, sviluppo = envDiSviluppo, pubblica = () => globalThis.SN_FEEDBACK_PUBKEY || '',
  platform = process.platform } = {}) {
  let dep = deposito || null;
  const depo = () => (dep = dep || depositoDiSistema());
  let sto = storage || null;
  const stor = () => (sto = sto || storageDiSistema());
  let inMemoria; // undefined: il file non è ancora stato letto
  let migrata = null;

  function daFile() {
    if (inMemoria !== undefined) return inMemoria;
    inMemoria = null;
    try {
      if (!depo().cifra()) return inMemoria;
      inMemoria = chiaveDaTesto(depo().leggi());
    } catch (_) { /* cifrata con un'altra chiave del sistema: come assente, si ricarica */ }
    return inMemoria;
  }

  function salva(chiave) {
    depo().scrivi(chiave);
    inMemoria = chiave;
  }

  // Una volta per avvio: il campo in chiaro di storage.json passa nel file cifrato se si può, e comunque se ne va.
  function migra() {
    if (!migrata) {
      migrata = (async () => {
        let v;
        try { v = await stor().leggi(); } catch (_) { return; }
        if (v === undefined) return;
        const chiave = chiaveDaTesto(v);
        try { if (chiave && !daFile() && depo().cifra()) salva(chiave); } catch (_) {}
        try { await stor().togli(); } catch (_) {}
      })();
    }
    return migrata;
  }

  function fonte() {
    if (env.FILO_FEEDBACK_PRIVKEY) return { chiave: String(env.FILO_FEEDBACK_PRIVKEY).trim(), fonte: 'ambiente' };
    const dev = sviluppo();
    if (dev) return { chiave: dev, fonte: 'sviluppo' };
    const f = daFile();
    return f ? { chiave: f, fonte: 'file' } : { chiave: null, fonte: null };
  }

  // Si rilegge l'ambiente a ogni chiamata, così un cambio a runtime vale subito.
  async function getPrivateKey() {
    await migra();
    return fonte().chiave;
  }

  /** Quello che la pagina può sapere: mai la chiave. */
  async function stato() {
    await migra();
    let salvabile = false;
    try { salvabile = !!depo().cifra(); } catch (_) {}
    const f = fonte();
    return { presente: !!f.chiave, fonte: f.fonte, salvabile, motivo: salvabile ? '' : motivoPortachiavi(platform) };
  }

  /** Il testo di un file scelto dall'owner → { ok, fonte } | { ok:false, error }. */
  function carica(testo) {
    let cifra = false;
    try { cifra = !!depo().cifra(); } catch (_) {}
    if (!cifra) return { ok: false, error: motivoPortachiavi(platform) };
    if (!String(testo || '').trim()) return { ok: false, error: ERRORI.vuoto };
    const chiave = chiaveDaTesto(testo);
    if (!chiave) return { ok: false, error: ERRORI.formato };
    const pub = String(pubblica() || '');
    if (pub && pubblicaDi(chiave) !== pub) return { ok: false, error: ERRORI.altra };
    try { salva(chiave); } catch (e) {
      console.warn('[chiaveFeedback] salvataggio non riuscito:', e?.message || e);
      return { ok: false, error: ERRORI.disco };
    }
    // L'ambiente o il .env dello sviluppo vincono sul file: lo si dice, invece di far credere che valga questa.
    return { ok: true, fonte: fonte().fonte };
  }

  return { getPrivateKey, stato, carica, migra };
}

let predefinita = null;
const io = () => (predefinita = predefinita || crea());

module.exports = {
  getPrivateKey: () => io().getPrivateKey(),
  stato: () => io().stato(),
  carica: (testo) => io().carica(testo),
  motivoPortachiavi: () => motivoPortachiavi(),
  crea, chiaveDaTesto, pubblicaDi, MAX_BYTE_FILE, ERRORI, NOME_FILE, CAMPO_VECCHIO,
};

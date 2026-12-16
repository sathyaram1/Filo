// Apre le buste FENC1 con le funzioni sincrone di node:crypto (0,6 ms contro 1,3 di WebCrypto, #3129), per il thread
// della Gestione. Il formato lo decide shared/feedbackCrypto.js: qui non si cifra e non si cambia niente.
// Prove: tests/unit/chiaroGestione.test.mjs (stesso chiaro di feedbackCrypto.decrypt).
'use strict';

const crypto = require('node:crypto');

const PREFISSO = 'FENC1:';
const VERSIONE = 1;
const EPH = 65;
const IV = 12;
const TAG = 16;

function scalareDi(privB64) {
  const k = crypto.createPrivateKey({ key: Buffer.from(String(privB64), 'base64'), format: 'der', type: 'pkcs8' });
  return Buffer.from(k.export({ format: 'jwk' }).d, 'base64url');
}

/** privata pkcs8 in base64 → (stringa FENC1) → chiaro. Lancia come feedbackCrypto.decrypt su una busta rotta. */
function apritore(privB64) {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.setPrivateKey(scalareDi(privB64));
  return (valore) => {
    const s = String(valore);
    if (!s.startsWith(PREFISSO)) throw new Error('stringa non cifrata o formato sconosciuto');
    const b = Buffer.from(s.slice(PREFISSO.length).replace(/\s+/g, ''), 'base64url');
    if (b.length < 1 + EPH + IV + TAG || b[0] !== VERSIONE) throw new Error('ciphertext non valido o versione non supportata');
    const eph = b.subarray(1, 1 + EPH);
    const iv = b.subarray(1 + EPH, 1 + EPH + IV);
    const corpo = b.subarray(1 + EPH + IV);
    const chiave = Buffer.from(crypto.hkdfSync('sha256', ecdh.computeSecret(eph), Buffer.alloc(0), eph, 32));
    const d = crypto.createDecipheriv('aes-256-gcm', chiave, iv);
    d.setAuthTag(corpo.subarray(corpo.length - TAG));
    const testo = Buffer.concat([d.update(corpo.subarray(0, corpo.length - TAG)), d.final()]).toString('utf8');
    // TextDecoder, che usa feedbackCrypto, toglie il BOM iniziale: lo stesso chiaro anche qui.
    return testo.charCodeAt(0) === 0xFEFF ? testo.slice(1) : testo;
  };
}

module.exports = { apritore };

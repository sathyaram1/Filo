// Chiavi e buste FENC1 vere, cifrate con node:crypto sincrono: migliaia di campi in un attimo, dove WebCrypto costa
// secondi. Stessa busta di shared/feedbackCrypto.js (lo controlla tests/unit/chiaroGestione.test.mjs).
import crypto from 'node:crypto';

export function chiavi() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = publicKey.export({ format: 'jwk' });
  const raw = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);
  return { pub: raw.toString('base64url'), priv: privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64') };
}

/** pubblica (base64url) → (testo) → stringa FENC1 */
export function sigillatore(pubB64url) {
  const pub = Buffer.from(pubB64url, 'base64url');
  return (testo) => {
    const eph = crypto.createECDH('prime256v1');
    const ephRaw = eph.generateKeys();
    const k = Buffer.from(crypto.hkdfSync('sha256', eph.computeSecret(pub), Buffer.alloc(0), ephRaw, 32));
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', k, iv);
    const ct = Buffer.concat([c.update(Buffer.from(String(testo), 'utf8')), c.final(), c.getAuthTag()]);
    return 'FENC1:' + Buffer.concat([Buffer.from([1]), ephRaw, iv, ct]).toString('base64url');
  };
}

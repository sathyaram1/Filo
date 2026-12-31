// Il token dell'owner già scambiato, riusato fra i comandi finché vale (#3290): uno scambio costa un secondo a comando.
// Sta nella cartella temporanea del sistema, fuori dal repo e dai backup, cifrato con una chiave che nasce dal refresh
// token: chi legge solo il file non ha niente. Ogni guasto vale «non c'è»: si conia di nuovo.

import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const chiave = (refresh) => Buffer.from(hkdfSync('sha256', refresh, 'filo', 'token-su-disco', 32));

export function percorso(refresh, cartella = tmpdir()) {
  return join(cartella, `filo-sessione-${createHash('sha256').update(`filo-token:${refresh}`).digest('hex').slice(0, 24)}`);
}

/** { token, coniatoIl } se ce n'è uno ancora buono per questo refresh token, altrimenti null. */
export function leggiToken(refresh, { nowMs, durataMs, cartella } = {}) {
  try {
    const b = readFileSync(percorso(refresh, cartella));
    const d = createDecipheriv('aes-256-gcm', chiave(refresh), b.subarray(0, 12), { authTagLength: 16 });
    d.setAuthTag(b.subarray(12, 28));
    const v = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
    const eta = nowMs - Number(v.coniatoIl);
    return typeof v.token === 'string' && v.token && eta >= 0 && eta < durataMs ? { token: v.token, coniatoIl: v.coniatoIl } : null;
  } catch (_) {
    return null;
  }
}

export function scriviToken(refresh, { token, coniatoIl }, { cartella } = {}) {
  const file = percorso(refresh, cartella);
  const provvisorio = `${file}.${process.pid}.${randomBytes(4).toString('hex')}`;
  try {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', chiave(refresh), iv, { authTagLength: 16 });
    const testo = Buffer.concat([c.update(JSON.stringify({ token, coniatoIl }), 'utf8'), c.final()]);
    // Nuovo e poi rinominato: chi legge non lo trova a metà, e un collegamento messo lì da altri non viene seguito.
    writeFileSync(provvisorio, Buffer.concat([iv, c.getAuthTag(), testo]), { mode: 0o600, flag: 'wx' });
    renameSync(provvisorio, file);
  } catch (_) {
    try { rmSync(provvisorio, { force: true }); } catch (_e) { /* cartella non scrivibile: niente da togliere */ }
  }
}

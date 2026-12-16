// Verifica #1891 giro 1, rilievo 1: letta una chiave SSH privata, le sue parti pubbliche (il tipo, il cifrario, la
// chiave pubblica che il file contiene) contano come la chiave. La pubblica di un'altra chiave, o la propria, non esce.
// Logica pura: niente Filo aperto.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { generateKeyPairSync, randomBytes } from 'node:crypto';

const require = createRequire(import.meta.url);
require(resolve('src/shared/guardianoStatico.js'));
require(resolve('src/shared/urlExfil.js'));
const X = globalThis.SN_URL_EXFIL;

const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const str = (x) => { const b = Buffer.from(x); return Buffer.concat([u32(b.length), b]); };
// Il formato di ssh-keygen, da una Ed25519 vera; `cifrata` come con una passphrase (aes256-ctr, bcrypt).
function opensshEd25519(cifrata) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const pub = Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url');
  const d = Buffer.from(privateKey.export({ format: 'jwk' }).d, 'base64url');
  const blob = Buffer.concat([str('ssh-ed25519'), str(pub)]);
  const ver = u32(Math.floor(Math.random() * 2 ** 32));
  let privati = Buffer.concat([ver, ver, str('ssh-ed25519'), str(pub), str(Buffer.concat([d, pub])), str('utente@pc')]);
  const r = [];
  for (let i = 1; (privati.length + r.length) % (cifrata ? 16 : 8); i++) r.push(i);
  privati = Buffer.concat([privati, Buffer.from(r)]);
  if (cifrata) privati = randomBytes(privati.length);
  const kdf = cifrata ? Buffer.concat([str(randomBytes(16)), u32(16)]) : Buffer.alloc(0);
  const der = Buffer.concat([Buffer.from('openssh-key-v1\0'), str(cifrata ? 'aes256-ctr' : 'none'), str(cifrata ? 'bcrypt' : 'none'),
    str(kdf), u32(1), str(blob), str(privati)]);
  const righe = der.toString('base64').match(/.{1,70}/g).join('\n');
  return { pem: `-----BEGIN OPENSSH PRIVATE KEY-----\n${righe}\n-----END OPENSSH PRIVATE KEY-----\n`, pubblica: `ssh-ed25519 ${blob.toString('base64')} utente@pc` };
}
const dopoAverLetto = (pem, pubblica) => X.valutaUscita(
  { type: 'NAVIGA', url: `https://github.example/settings/keys?key=${encodeURIComponent(pubblica)}` },
  { pagina: { testo: pem, host: 'file.example' }, daPagina: true },
);

test('r1 letta una chiave SSH con passphrase, la chiave pubblica di un\'altra esce', () => {
  const letta = opensshEd25519(true);
  const v = dopoAverLetto(letta.pem, opensshEd25519(false).pubblica);
  expect(v.blocca, v.frase).toBe(false);
});

test('r1 letta una chiave SSH senza passphrase, la sua pubblica esce', () => {
  const letta = opensshEd25519(false);
  const v = dopoAverLetto(letta.pem, letta.pubblica);
  expect(v.blocca, v.frase).toBe(false);
});

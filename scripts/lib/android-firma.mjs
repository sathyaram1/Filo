// La firma dell'app Android: una chiave e il suo certificato in un testo solo (PEM), quello che sta nel segreto di GitHub.
// Si crea con Node e basta: sul PC dell'owner Java non c'è, e keytool sta lì dentro.
// Regole: patterns/android-esce-in-una-release-sua.md; prove: tests/unit/androidFirma.test.mjs.

import { X509Certificate, createHash, createPrivateKey, generateKeyPairSync, randomBytes, sign } from 'node:crypto';

export const SEGRETO = 'FILO_ANDROID_FIRMA';
export const AMBIENTE = 'rilascio';

/** Un elemento DER: tipo, lunghezza, contenuto. */
function der(tipo, ...pezzi) {
  const corpo = Buffer.concat(pezzi);
  if (corpo.length < 128) return Buffer.concat([Buffer.from([tipo, corpo.length]), corpo]);
  const lunga = Buffer.from(corpo.length.toString(16).padStart(corpo.length > 0xffff ? 6 : corpo.length > 0xff ? 4 : 2, '0'), 'hex');
  return Buffer.concat([Buffer.from([tipo, 0x80 | lunga.length]), lunga, corpo]);
}
const sequenza = (...p) => der(0x30, ...p);
const SHA256_RSA = sequenza(Buffer.from('06092a864886f70d01010b0500', 'hex'));
const nomeComune = (testo) => sequenza(der(0x31, sequenza(Buffer.from('0603550403', 'hex'), der(0x0c, Buffer.from(testo, 'utf8')))));
// Dal 2050 X.509 vuole l'anno a quattro cifre, prima a due.
function istante(data) {
  const cifre = `${data.toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z`;
  return data.getUTCFullYear() < 2050 ? der(0x17, Buffer.from(cifre.slice(2))) : der(0x18, Buffer.from(cifre));
}

/**
 * Una firma nuova. Android non guarda chi ha emesso il certificato né la scadenza di un aggiornamento: conta solo che
 * resti lo stesso. Scade nel 2100 perché una firma non si rinnova senza disinstallare.
 */
export function creaFirma({ bit = 4096, adesso = new Date() } = {}) {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: bit });
  const seriale = randomBytes(16);
  seriale[0] = (seriale[0] & 0x7f) | 0x40; // positivo, e senza zeri davanti
  const corpo = sequenza(
    der(0xa0, Buffer.from('020102', 'hex')),
    der(0x02, seriale),
    SHA256_RSA,
    nomeComune('Filo'),
    sequenza(istante(new Date(adesso.getTime() - 86_400_000)), istante(new Date(Date.UTC(2100, 0, 1)))),
    nomeComune('Filo'),
    publicKey.export({ type: 'spki', format: 'der' }),
  );
  const certificato = sequenza(corpo, SHA256_RSA, der(0x03, Buffer.from([0]), sign('sha256', corpo, privateKey)));
  const righe = certificato.toString('base64').match(/.{1,64}/g).join('\n');
  return `${privateKey.export({ type: 'pkcs8', format: 'pem' })}-----BEGIN CERTIFICATE-----\n${righe}\n-----END CERTIFICATE-----\n`;
}

/**
 * Il testo del segreto o della copia → chiave (DER, come la vuole apksigner), certificato e la sua impronta.
 * Lancia se manca un pezzo o se i due non vanno insieme: un file sbagliato si scopre qui, non a pubblicazione fatta.
 */
export function leggiFirma(testo) {
  const pezzo = (nome) => new RegExp(`-----BEGIN ${nome}-----[\\s\\S]+?-----END ${nome}-----`).exec(String(testo || '').replace(/\r/g, ''))?.[0];
  const pemChiave = pezzo('PRIVATE KEY');
  const pemCertificato = pezzo('CERTIFICATE');
  if (!pemChiave || !pemCertificato) throw new Error('non è una firma di Filo per Android: mancano la chiave o il certificato.');
  let chiave; let certificato;
  try {
    chiave = createPrivateKey(pemChiave);
    certificato = new X509Certificate(pemCertificato);
  } catch { throw new Error('la firma di Filo per Android è rovinata: non si legge.'); }
  if (!certificato.checkPrivateKey(chiave)) throw new Error('la chiave e il certificato di questa firma non vanno insieme.');
  return {
    chiaveDer: chiave.export({ type: 'pkcs8', format: 'der' }),
    certificatoPem: `${pemCertificato}\n`,
    impronta: createHash('sha256').update(certificato.raw).digest('hex'),
  };
}

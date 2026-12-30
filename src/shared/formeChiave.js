// Le forme di una chiave di accesso o privata: l'unico posto. Le usano le porte delle uscite, il pavimento e, prima di
// spedire sul repo pubblico, il salvataggio delle sessioni (scripts/lib/segreti-nel-lavoro.mjs).
// Non carica altri moduli: ciò che gira sul PC dell'owner il server lo protegge con tutto quello che carica (#3154).

(function (global) {
  'use strict';

  // L'inizio fisso del corpo base64 di una chiave privata, con o senza intestazione: pkcs8 (EC P-256 con e senza la
  // pubblica, P-384, P-521, secp256k1, RSA, Ed25519, la chiave dei feedback), RSA tradizionale da 1024 bit in su, EC
  // tradizionale (P-256, secp256k1, P-384, P-521) e OpenSSH, cifrata o no (#1507). Prove con chiavi generate:
  // guardianoStatico.test.mjs.
  const INIZI_CHIAVE = [
    // L'ultimo carattere di un inizio porta già due bit della chiave: per questo le classi in coda.
    'MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQg',
    'MEECAQAwEwYHKoZIzj0CAQYIKoZIzj0DAQcEJzAlAgEBBC[A-D]',
    'MIG2AgEAMBAGByqGSM49AgEGBSuBBAAiBIGeMIGbAgEBBD[A-D]',
    'MIHuAgEAMBAGByqGSM49AgEGBSuBBAAjBIHWMIHTAgEBBE[I-L]',
    'MIGEAgEAMBAGByqGSM49AgEGBSuBBAAKBG0wawIBAQQg',
    'MII[A-Za-z0-9+/]{3}IBADANBgkqhkiG9w0BAQEFAASC[A-Za-z0-9+/]{3}wg[A-Za-z0-9+/]{3}AgEAAo[GI]',
    'MC4CAQAwBQYDK2VwBCIEI',
    'MII[A-Za-z0-9+/]{2}[AQgw]IBAAK[BC]',
    'MH[cQ]CAQEEI', 'MIGkAgEBBD[A-D]', 'MIHcAgEBBE[I-L]',
    'b3BlbnNzaC1rZXktdjEA',
  ];

  // Le chiavi si riconoscono dal prefisso che il loro emittente ci mette
  // apposta: cercare «stringa lunga e casuale» prenderebbe mezzo web.
  // Una chiave vera sta in poche centinaia di caratteri: il corpo si legge fino a MAX_TOKEN, e il gruppo dopo dice
  // che il token prosegue. Lì il testo è costruito apposta e chi controlla un'uscita lo tratta da saturo.
  const MAX_TOKEN = 1024;
  // Il corpo di una chiave privata, a capo compresi: una RSA da 16384 bit ne ha circa 12.600 (#1505).
  const MAX_CHIAVE = 16384;
  const CORPO_CHIAVE = '[A-Za-z0-9+/]|\\r?\\n(?=[A-Za-z0-9+/])';
  const FORME_CHIAVE = [
    ['\\bsk-', '[A-Za-z0-9_-]', 16],
    ['\\b(?:sk|pk|rk)_(?:live|test)_', '[A-Za-z0-9]', 10],
    ['\\bgh[pousr]_', '[A-Za-z0-9]', 20],
    ['\\bgithub_pat_', '[A-Za-z0-9_]', 20],
    ['\\bxox[baprs]-', '[A-Za-z0-9-]', 10],
    ['\\bAIza', '[A-Za-z0-9_-]', 20],
    ['\\bAKIA', '[A-Z0-9]', 12],
    ['\\bglpat-', '[A-Za-z0-9_-]', 20],
    ['\\btvly-', '[A-Za-z0-9_-]', 16],
    // JWT: intestazione e dichiarazioni possono superare MAX_TOKEN (i token aziendali con molti gruppi), la firma no.
    ['\\beyJ[A-Za-z0-9_-]{10,8192}\\.eyJ[A-Za-z0-9_-]{10,8192}\\.', '[A-Za-z0-9_-]', 10],
  ].map(([testa, corpo, min]) => new RegExp(`${testa}${corpo}{${min},${MAX_TOKEN}}(${corpo})?`))
    .concat([
      /-----BEGIN [A-Z ]{0,64}PRIVATE KEY-----/,
      // Le righe di un PEM vanno a capo ogni 64 caratteri: la chiave resta una.
      new RegExp(`\\b(?:${INIZI_CHIAVE.join('|')})(?:${CORPO_CHIAVE}){20,${MAX_CHIAVE}}(${CORPO_CHIAVE})?`),
    ]);

  // Il pezzo che ogni chiave dello stesso tipo ha uguale: dice di che tipo è, non quale. Di un JWT lo sono intestazione e
  // dichiarazioni (l'emittente e la chiave di firma sono quelli di tutti): il segreto è la firma.
  const PREFISSO_FISSO = new RegExp(`^(?:-----BEGIN [A-Z ]*PRIVATE KEY-----\\s*)?(?:${[
    'sk-(?:or-v1-|ant-api\\d\\d-|proj-)?', '(?:sk|pk|rk)_(?:live|test)_', 'gh[pousr]_', 'github_pat_', 'xox[baprs]-', 'AIza', 'AKIA',
    // Di una OpenSSH in chiaro sono fissi anche cifrario, derivazione e numero di chiavi.
    'glpat-', 'tvly-(?:dev-)?', 'b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAAB', ...INIZI_CHIAVE, 'eyJ[\\w-]*\\.eyJ[\\w-]*\\.',
  ].join('|')})?`);
  const CODA_FISSA = /\s*-----END [A-Z ]*PRIVATE KEY-----\s*$/;

  // Una chiave privata ha intestazione e coda fisse: si toglie il corpo che segue l'intestazione, qualunque sia il formato
  // (OpenSSH, RSA, EC, cifrata, PGP), anche coi ritorni a capo scritti come «\n» dentro un JSON. PuTTY non ha
  // intestazione: la parte privata è il blocco dopo «Private-Lines:».
  const CORPO_PUTTY = /\bPrivate-Lines:[ \t]*\d{1,3}((?:(?:\r?\n|(?:\\r)?\\n)[A-Za-z0-9+/=]{4,})+)/g;
  const CORPO_PEM = /-----BEGIN (?:[A-Z0-9]+ ){0,4}PRIVATE KEY(?: BLOCK)?-----((?:(?:\r?\n|(?:\\r)?\\n)[A-Za-z-]{1,20}:[^\n\\]{0,200}){0,4}(?:(?:\r?\n|(?:\\r)?\\n|[ \t]){1,8}[A-Za-z0-9+/=]{4,})+)/g;
  // Il token di un bot Telegram ha la sua forma: l'id del bot, i due punti, «AA» e una trentina di caratteri.
  const TOKEN_TELEGRAM = /(?<![\w-])\d{8,10}:AA[A-Za-z0-9_-]{30,40}(?![\w-])/g;

  global.SN_FORME_CHIAVE = { FORME_CHIAVE, PREFISSO_FISSO, CODA_FISSA, MAX_TOKEN, CORPO_PEM, CORPO_PUTTY, TOKEN_TELEGRAM };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_FORME_CHIAVE;
})(typeof globalThis !== 'undefined' ? globalThis : this);

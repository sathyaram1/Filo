// Dal nome di un campo (una chiave di configurazione, un parametro, l'intestazione di una colonna) se il suo valore è una
// password, un altro segreto o niente dei due, e le forme di password e chiavi dentro comandi e file. Non cerca valori:
// li cercano pavimento.js, il correttore e segretiFile.js. Prove: tests/unit/pavimentoECorrettore.test.mjs.

(function (global) {
  'use strict';

  if (!global.SN_GUARDIANO_STATICO && typeof require === 'function') require('./guardianoStatico.js');
  const PROPRIETA_PASSWORD = global.SN_GUARDIANO_STATICO.PROPRIETA_PASSWORD;
  const PAROLA_CHIAVE = /^(?:password|passwd|pwd|pass|passphrase|passcode)$/i;
  const QUALIFICA_CHIAVE = /^(?:api|secret|private|access|auth|client|app|master|signing|encryption|license|licence|account|service|subscription|webhook|session)$/;
  const QUALIFICA_IT = /^(?:api|segret[ae]|privat[ae]|accesso|licenza)$/;
  // Dopo la parola password il nome dice di quale si tratta («password_login», «PASSWORD_DB», «password2»), a meno che
  // una parola ne descriva una proprietà o un'impostazione («password_min_length», «password_encryption», #2695.15).
  const DESCRIVE_PASSWORD = new RegExp(`^(?:${PROPRIETA_PASSWORD}|label|rules?|policies|score|complexity|requirements?|length|len`
    + '|min|max|minimum|maximum|chars|characters|expir\\w*|age|lifetime|ttl|timeouts?|interval|rotation|history|changed'
    + '|updated|created|last|attempts|retries|lock\\w*|hash\\w*|salt|algorithm|algo|rounds|cost|iterations|encoder'
    + '|validat\\w*|check|regexp?|pattern|format|field|input|column|selector|id|placeholder|text|title|prompt|message|msg'
    + '|help|tooltip|description|desc|errors?|invalid|mismatch|required|enabled|disabled|visible|hidden|show|hide|toggle'
    + '|protected|file|path|env|var|url|uri|link|page|form|button|icon|style|mode|type|authentication'
    + '|encryption|encoding|storage|backend|scheme|method|strategy|digest|store|provider|source|sync|autocomplete|autofill'
    + '|reveal|reuse|forgot|forgotten|reminder|settings|options|config|plugin|kdf|crypt|cipher|ciphers)$');
  // «pass» è anche altro («pass_rate», «pass_count»): dopo di lui solo una conferma o un indice dicono la password.
  const DOPO_PASS = /^(?:\d+|confirm\w*|again|repeat|new|old|current|plain\w*|clear|raw|value)$/;
  // «pwd» è anche una sigla di statistica («pwd_rate»): con una di queste parole dopo non è la password.
  const NON_DI_PWD = /^(?:rate|ratio|count|counts|total|pct|percent\w*|share|num|number|avg|mean|stats?|population|pop)$/;
  // Il CVV e il PIN in un nome composto («card_cvv», «cardCvv», «pin_code»): accanto solo parole che dicono di quale carta o
  // di quale codice, perché «pin_count» o «cvv_required» non portano il codice.
  const NOMI_DEI_CODICI = [[/^(?:cvv2?|cvc2?|csc)$/, 'cvv'], [/^(?:pin|pins|otp|totp|pincode)$/, 'codice']];
  const ACCANTO_AL_CODICE = /^(?:card|carta|credit|debit|cc|code|codes|codice|number|numero|num|no|nr|value|sim|bank|atm|phone|sms|login|user|security|access|verification|new|old|current|\d+)$/;

  const parti = (nome) => String(nome).split(/[_.:\s-]+|(?<=[a-z0-9])(?=[A-Z])/).filter(Boolean).map((p) => p.toLowerCase());

  const dovePassword = (p) => p.findIndex((x) => PAROLA_CHIAVE.test(x.replace(/\d+$/, '')) || /(?:password|passwd|passphrase)\d*$/.test(x));
  // Una parola dopo il nome della password ne descrive una proprietà («Password length», «password_hint»).
  function descrive(nome) {
    const p = parti(nome);
    const pw = dovePassword(p);
    return pw >= 0 && p.slice(pw + 1).some((x) => DESCRIVE_PASSWORD.test(x));
  }

  function tipoDiNome(nome) {
    const p = parti(nome);
    const pw = dovePassword(p);
    const dopo = p.slice(pw + 1);
    const password = pw >= 0 && (/^pass\d*$/.test(p[pw]) ? dopo.every((x) => DOPO_PASS.test(x))
      : !descrive(nome) && !(/^pwd\d*$/.test(p[pw]) && dopo.some((x) => NON_DI_PWD.test(x))));
    if (password) return 'password';
    for (const [re, tipo] of NOMI_DEI_CODICI) {
      if (p.some((x) => re.test(x)) && p.every((x) => re.test(x) || ACCANTO_AL_CODICE.test(x))) return tipo;
    }
    if (p.some((x, i) => /^(?:secrets?|tokens?|credentials?)$/.test(x) || /(?:secret|token|apikey)$/.test(x)
      || (/^keys?$/.test(x) && i > 0 && QUALIFICA_CHIAVE.test(p[i - 1]))
      || (/^chiav[ei]$/.test(x) && QUALIFICA_IT.test(p[i + 1] === 'di' ? p[i + 2] : p[i + 1])))) return 'segreto';
    return '';
  }

  // Un nome di campo scritto come nel codice o nelle esportazioni, di più parole attaccate («password_login», «pwdLogin»):
  // in testa a una colonna vale come nella chiave di un file di configurazione.
  const composto = (nome) => /^[A-Za-z_][\w.-]{0,60}$/.test(nome) && parti(nome).length > 1;

  // In una riga di comando la password sta nella coppia dell'utente («-u mario:x», «-U mario%x») o dopo l'opzione della
  // password quando la riga nomina un utente («docker login -u mario -p x», «sqlcmd -U sa -P x»): «-p 8080:80» resta.
  const RIGA_DI_COMANDO = /\bsshpass\s+-p\s*(?:'([^'\n]+)'|"([^"\n]+)"|(\S+))|\b(?:mysql|mysqldump|mysqladmin|mariadb)\b[^\n]*?\s-p(?:'([^'\n]+)'|"([^"\n]+)"|([^\s'"]+))/gi;
  const COPPIA_UTENTE = /(?:^|\s)(?:-u|-U|--user(?:name)?)(?:\s+|=)['"]?[^\s:%'"]{1,64}[:%]([^\s'"]{3,128})/g;
  const CON_UTENTE = /(?:^|\s)(?:-u|-U|-l|--user(?:name)?|login)(?:\s|=)/;
  const OPZIONE_PASSWORD = /(?:^|\s)(?:-p|-P|-a|-pw|--pass(?:word)?|--passwd)(?:\s+|=)(['"]?)([^\s'"-][^\s'"]{2,127})\1/g;
  const SOLO_REDIS = /\bredis-cli\b[^\n]*?\s-a\s+(['"]?)([^\s'"]{3,128})\1/g;
  // Una chiave privata ha intestazione e coda fisse: si toglie il corpo che segue l'intestazione, qualunque sia il formato
  // (OpenSSH, RSA, EC, cifrata, PGP), anche coi ritorni a capo scritti come «\n» dentro un JSON. PuTTY non ha
  // intestazione: la parte privata è il blocco dopo «Private-Lines:».
  const CORPO_PUTTY = /\bPrivate-Lines:[ \t]*\d{1,3}((?:(?:\r?\n|(?:\\r)?\\n)[A-Za-z0-9+/=]{4,})+)/g;
  const CORPO_PEM = /-----BEGIN (?:[A-Z0-9]+ ){0,4}PRIVATE KEY(?: BLOCK)?-----((?:(?:\r?\n|(?:\\r)?\\n)[A-Za-z-]{1,20}:[^\n\\]{0,200}){0,4}(?:(?:\r?\n|(?:\\r)?\\n|[ \t]){1,8}[A-Za-z0-9+/=]{4,})+)/g;
  // Il token di un bot Telegram ha la sua forma: l'id del bot, i due punti, «AA» e una trentina di caratteri.
  const TOKEN_TELEGRAM = /(?<![\w-])\d{8,10}:AA[A-Za-z0-9_-]{30,40}(?![\w-])/g;

  global.SN_NOMI_DI_CHIAVE = {
    PAROLA_CHIAVE, tipoDiNome, composto, descrive,
    RIGA_DI_COMANDO, COPPIA_UTENTE, CON_UTENTE, OPZIONE_PASSWORD, SOLO_REDIS, CORPO_PEM, CORPO_PUTTY, TOKEN_TELEGRAM,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_NOMI_DI_CHIAVE;
})(typeof globalThis !== 'undefined' ? globalThis : this);

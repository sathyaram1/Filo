// I nomi con cui un testo o un campo chiama una password e un CVV, in tutte le lingue: il testo delle regole, per il
// pavimento (pavimento.js) e per i campi delle pagine (etichette() di campiSegreti.js). Sta fuori dal pavimento perché
// ogni pagina aperta lo legge, e il pavimento intero costa 40-70 ms a pagina. Prova: tests/unit/nomiDeiSegreti.test.mjs.

(function (global) {
  'use strict';

  if (!global.SN_GUARDIANO_STATICO && typeof require === 'function') require('./guardianoStatico.js');
  // Il confine di una parola anche fuori dall'ASCII, dove \b non vede le lettere: «Код безопасности».
  const LETTERE = 'A-Za-z0-9\\u00C0-\\u024F\\u0400-\\u052F';
  // CVV_ALTRE_LINGUE (#2681.1) e NOMI_CVV (#1403.61) vanno ai campi dei moduli (da etichette() di campiSegreti.js);
  // CVV_ALTRE_LINGUE anche agli indizi di pagamento (copia autonoma in safebrowseHints.js, uguale per
  // tests/unit/cvvAltreLingue.test.mjs), coi separatori dei nomi di campo («codigo_de_seguridad»). Nel testo vale
  // NOME_CVV, dove «Prüfnummer» da sola non è il CVV.
  const CVV_ALTRE_LINGUE = 'cryptogramme|code[\\s_-]*(?:de[\\s_-]*)?s[ée]curit[ée]|c[óo]digo[\\s_-]*(?:de[\\s_-]*)?(?:seguridad|seguran[çc]a)|(?:karten)?pr(?:ü|ue|u)f(?:nummer|ziffer)|sicherheits[\\s_-]*code|beveiligings[\\s_-]*code|kod[\\s_-]*bezpiecze[ńn]stwa';
  const NOMI_CVV = '(?:(?:card\\s+)?security\\s+code|card\\s+verification\\s+(?:code|value|number)'
    + '|codice\\s+(?:di\\s+)?sicurezza|cryptogrammes?(?:\\s+visuels?)?|code\\s+(?:de\\s+)?s[ée]curit[ée]'
    + '|c[óo]digos?\\s+(?:de\\s+)?segur(?:idad|an[çc]a)|(?:karten-?)?pr(?:ü|ue?)f(?:nummer|ziffern?|zahl|code)'
    + '|(?:karten)?sicherheits-?(?:code|nummer)|(?:beveiligings|veiligheids)code|kaartverificatiecode'
    + '|kod\\s+(?:zabezpieczaj[ąa]cy|bezpiecze[ńn]stwa)|код\\s+(?:безопасности|проверки))';
  // Le etichette: anche la password del wifi del router, il codice di accesso e le altre lingue, che porta urlExfil.js
  // (PRESENTA) col loro confine; quelle non latine vengono da campiSegreti.js (ETICHETTE_NON_LATINE). ETICHETTA_NUDA
  // vale anche attaccata a un prefisso («login_password»); riconosce anche i campi dei moduli (#1403.19).
  if (!global.SN_URL_EXFIL && typeof require === 'function') require('./urlExfil.js');
  const ALTRE_LINGUE = global.SN_URL_EXFIL && global.SN_URL_EXFIL.PRESENTA ? `|${global.SN_URL_EXFIL.PRESENTA.altreLingue}` : '';
  const NOMI = '(?:password|passwd|passcode|passphrase|parola\\s+d[\'’]ordine|pwd|pswd?'
    + '|chiave\\s+(?:di\\s+)?(?:rete|sicurezza(?:\\s+di\\s+rete)?|wi-?fi|wpa2?|wlan)|(?:wpa[23]?(?:-psk)?|wi-?fi|wlan|network|security)\\s+key'
    + '|codice\\s+(?:di\\s+)?(?:accesso|segreto))\\b';
  // La chiave del wifi come la chiamano i router nelle altre lingue (#1403.19): «Ключ сети», «暗号化キー». Il confine
  // come in urlExfil.js: \b non vede le lettere fuori dall'ASCII.
  const FUORI = `(?![${LETTERE}])`;
  const CHIAVI_DI_RETE = `|(?<![${LETTERE}])(?:`
    + '(?:ключ(?:а|ом|у)?|klucz(?:a|em|u)?)\\s+(?:сети|безопасности(?:\\s+сети)?|шифрования|sieci(?:\\s+bezprzewodowej)?|zabezpiecze[ńn]|wi-?fi|wlan|wpa[23]?(?:-psk)?)'
    + '|сетевой\\s+ключ|(?:netwerk|beveiligings|wpa[23]?(?:-psk)?-?|wi-?fi-?|wlan-?)sleutel'
    + `)${FUORI}|密[钥鑰]|暗号化キー|セキュリティ\\s*キー|ネットワーク\\s*キー|事前共有キー|(?:네트워크\\s*)?보안\\s*키|(?:네트워크|무선|wpa[23]?(?:-psk)?|wi-?fi)\\s*키`;
  // Le parole che dopo «password» ne dicono una proprietà, non il valore: nel testo e nei nomi delle chiavi (tipoDiNome).
  const PROPRIETA_PASSWORD = global.SN_GUARDIANO_STATICO.PROPRIETA_PASSWORD;
  const NON_ETICHETTA = `(?!\\s*(?:(?:${PROPRIETA_PASSWORD})\\b|マネージャ|管理|관리))`;
  const ETICHETTA = `(?:\\b${NOMI}${ALTRE_LINGUE}${CHIAVI_DI_RETE})${NON_ETICHETTA}`;
  const ETICHETTA_NUDA = `(?:${NOMI}${ALTRE_LINGUE}${CHIAVI_DI_RETE})${NON_ETICHETTA}`;

  global.SN_NOMI_DEI_SEGRETI = { LETTERE, CVV_ALTRE_LINGUE, NOMI_CVV, NOMI, ALTRE_LINGUE, ETICHETTA, ETICHETTA_NUDA };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_NOMI_DEI_SEGRETI;
})(typeof globalThis !== 'undefined' ? globalThis : self);

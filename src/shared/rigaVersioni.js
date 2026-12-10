// La riga delle versioni in testa alla diagnosi di un feedback (#2117): la scrive solo l'app, nessun sito. Al manutentore
// e a chi scrive le schede arriva solo lei, e una prima riga d'altra forma non passa. Fonte unica: il server la incorpora
// al deploy (filo-security tools/bake-shared.js). Prove: tests/unit/diagnosiFeedback.test.mjs.

(function (global) {
  'use strict';

  const NOMI_SISTEMA = Object.freeze({ win32: 'Windows', darwin: 'macOS', linux: 'Linux' });
  const FORMA = /^Filo (?:\d[\w.+-]{0,39}|-) · Electron (?:\d[\w.+-]{0,39}|-)(?: \(Chromium \d[\w.+-]{0,39}\))? · \w{1,30} \d[\w.+-]{0,59} \w{1,20}$/;

  /** La riga da versioni note; un campo che manca diventa un trattino. PURA. */
  function componi({ filo = '', electron = '', chromium = '', sistema = '', versioneSistema = '', arch = '' } = {}) {
    return [
      `Filo ${filo || '-'}`,
      `Electron ${electron || '-'}${chromium ? ` (Chromium ${chromium})` : ''}`,
      `${sistema} ${versioneSistema} ${arch}`,
    ].join(' · ');
  }

  /** La prima riga della diagnosi se ha la forma di componi(), altrimenti ''. PURA. */
  function leggi(diagnosi) {
    const prima = String(diagnosi == null ? '' : diagnosi).split('\n')[0].trim();
    return FORMA.test(prima) ? prima : '';
  }

  global.SN_RIGA_VERSIONI = Object.freeze({ componi, leggi, NOMI_SISTEMA, FORMA });
})(typeof globalThis !== 'undefined' ? globalThis : this);

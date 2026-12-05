// #731: un campo che chiede un codice OTP o di verifica conta come credenziale per il giudizio dei siti, in più lingue
// e anche dal sorgente che il main esegue nei riquadri; «Email», «Nome» e le parole che contengono «otp» no.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { pageHints, PAGE_HINTS_JS } = require('../../src/content/safebrowseHints.js');

function documento(campi) {
  return {
    querySelector: () => null,
    querySelectorAll: () => campi.map((attr) => ({ getAttribute: (k) => (k in attr ? attr[k] : null), labels: [] })),
    getElementById: () => null,
  };
}
const etichetta = (t) => ({ 'aria-label': t });

const CODICI = ['Codice OTP ricevuto via SMS', 'OTP', 'Inserisci l\'OTP', 'Codice di verifica', 'Codice SMS', 'Codice monouso',
  'Codice ricevuto per SMS', 'Codice dell\'app di autenticazione', 'One-time code', 'One time password', 'Verification code',
  'Authentication code', 'SMS code', '2FA code', 'Two-factor code', 'Código de verificación', 'Código SMS',
  'Código de un solo uso', 'Código de verificação', 'Código de confirmação', 'Code de vérification', 'Code à usage unique',
  'Code SMS', 'Bestätigungscode', 'Verifizierungscode', 'Einmalcode', 'Einmalpasswort', 'mTAN', 'pushTAN'];
const NOMI_DI_CAMPO = [{ name: 'otp' }, { name: 'otp_code' }, { name: 'mfaCode' }, { autocomplete: 'one-time-code' },
  { placeholder: 'verification_code' }, { name: 'codice-verifica' }];
const QUALUNQUE = ['Email', 'Nome', 'Cognome', 'Telefono', 'Hotpot preferito', 'Lotpro', 'Codice fiscale', 'Codice postale',
  'Code postal', 'Código postal', 'Postleitzahl', 'Promo code', 'Codice sconto', 'Tanto per sapere', 'Stanza', 'Indirizzo'];

const daSorgente = new Function(`return ${PAGE_HINTS_JS}`)();

test('un campo che chiede un codice OTP o di verifica conta come credenziale, in ogni lingua e dal sorgente', () => {
  for (const t of CODICI) {
    assert.equal(pageHints(documento([etichetta('Email'), etichetta(t)])).hasPassword, true, t);
    assert.equal(pageHints(documento([etichetta(t)])).shownPassword, true, `mostrato: ${t}`);
    assert.equal(daSorgente(documento([etichetta(t)])).hasPassword, true, `dal sorgente: ${t}`);
  }
  for (const attr of NOMI_DI_CAMPO) assert.equal(pageHints(documento([attr])).hasPassword, true, JSON.stringify(attr));
});

test('le domande qualunque di un modulo non sono credenziali, nemmeno con «otp» o «tan» dentro una parola', () => {
  for (const t of QUALUNQUE) {
    const h = pageHints(documento([etichetta(t)]));
    assert.equal(h.hasPassword, false, t);
    assert.equal(h.hasPayment, false, t);
  }
  assert.equal(pageHints(documento(QUALUNQUE.map(etichetta))).hasPassword, false);
});

test('il codice di sicurezza della carta resta un dato di pagamento, non diventa una password', () => {
  const h = pageHints(documento([etichetta('Codice di sicurezza'), etichetta('Security code')]));
  assert.equal(h.hasPayment, true);
  assert.equal(h.hasPassword, false);
});

// #2673.30 — un'emoji o un simbolo fra l'etichetta e la password («Password: 🔑 Nyckel!2024») non la fa arrivare ai
// modelli né al correttore. Dopo il valore e nelle liste spuntate il segno resta quello che è.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { costoInUnita } from '../helpers/tempoRelativo.mjs';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
const P = require('../../src/shared/pavimento.js');
const R = require('../../src/main/services/correttoreRiservati.js');

const N = 'Nyckel!2024';
const strade = [['pavimento', (t) => P.oscura(t)], ['correttore', (t) => R.oscura(t)]];
const coperto = (t, segreto) => {
  for (const [nome, oscura] of strade) assert.ok(!oscura(t).includes(segreto), `${nome}, ${JSON.stringify(t)}: è partito in ${JSON.stringify(oscura(t))}`);
};

test('un\'emoji, una freccia o un pallino fra l\'etichetta e la password', () => {
  for (const t of [`Password: 🔑 ${N}`, `Password: 👉 ${N}`, `**Password:** 🔒 \`${N}\``, `Password: 🔑${N}`, `Password: 🔑🔒 ${N}`, `Password: 👨‍👩‍👧 ${N}`,
    `Password: 🇮🇹 ${N}`, `Password: 1️⃣ ${N}`, `Password: ➡️ ${N}`, `Password: → ${N}`, `Password: -> ${N}`, `Password: » ${N}`, `Password: ★ ${N}`,
    `Password: • ${N}`, `Password: - ${N}`, `Password = 🔑 ${N}`, `Password 🔑: ${N}`, `Password 🔑 ${N}`, `Password del wifi: 📶 ${N}`, `La password è 🔑 ${N}`,
    `<b>Password:</b> 🔑 ${N}`, `Пароль: 🔑 ${N}`, `パスワード：🔑${N}`]) coperto(t, N);
  coperto('Password: 🔑 gattonero', 'gattonero');
  coperto('Password: 🔑 casa mia al mare 2019', 'casa mia al mare');
});

test('anche sulla riga sotto l\'etichetta', () => {
  for (const t of [`Password:\n🔑 ${N}`, `Password:\n\n- 🔑 ${N}`, `Password: 🔑\n${N}`]) coperto(t, N);
  coperto('Password:\n🔑 gattonero', 'gattonero');
});

test('PIN, CVV e chiavi come la password', () => {
  for (const [t, s] of [['PIN: 🔢 4821', '4821'], ['Il pin è 🔢 4821', '4821'], ['Codice di verifica: 🔐 482913', '482913'], ['Chiave API: 🔑 abcd1234efgh5678', 'abcd1234efgh5678']]) coperto(t, s);
  // Il correttore tiene i numeri corti: il CVV lo toglie il pavimento.
  assert.ok(!P.oscura('CVV: 💳 123').includes('123'));
});

test('il segno resta nel testo, e una lista spuntata o di passi non si tocca', () => {
  assert.equal(P.oscura(`Password: 🔑 ${N} e poi 🎉 festa`), `Password: 🔑 ${P.SEGNAPOSTO} e poi 🎉 festa`);
  for (const t of ['Password: ✅ attiva', 'Password ✅\nTelefono ✅', 'Password: ✅\nTelefono: ❌', 'Password:\n✅ Almeno 8 caratteri\n✅ Una maiuscola',
    'Cambia la password:\n👉 Apri le impostazioni\n👉 Premi Sicurezza']) {
    for (const [nome, oscura] of strade) assert.equal(oscura(t), t, nome);
  }
});

test('un testo lungo pieno di emoji o di spazi dopo un\'emoji non ferma il filtro', () => {
  P.oscura('Password: 🔑 x');
  for (const t of [`Password: 🔑${' '.repeat(40000)}x`, 'Password: 🔑 x\n'.repeat(1000),'🔑 '.repeat(15000), `Password:${' - '.repeat(12000)}`]) {
    const c = costoInUnita(() => P.oscura(t), { tetto: 40 });
    assert.ok(c.entro, `${JSON.stringify(t.slice(0, 20))}…: ${c.come}`);
  }
});

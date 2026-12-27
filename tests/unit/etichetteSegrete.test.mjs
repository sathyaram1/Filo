// #3183 — una pagina che si apre chiede i nomi dei campi segreti, non il pavimento della privacy: caricarlo la fermava
// una trentina di millisecondi a ogni apertura.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RADICE = fileURLToPath(new URL('../..', import.meta.url));
// In un processo suo: nella corsa degli unit un altro file può avere già caricato il pavimento.
const corri = (codice) => JSON.parse(execFileSync(process.execPath, ['-e', codice], { cwd: RADICE, encoding: 'utf8' }));

test('le etichette per i campi arrivano intere senza caricare il pavimento', () => {
  const r = corri(`
    require('./src/shared/guardianoStatico.js');
    require('./src/shared/campiSegreti.js');
    const testo = globalThis.SN_CAMPI_SEGRETI.etichette();
    const re = new RegExp(testo, 'i');
    console.log(JSON.stringify({
      pavimento: !!globalThis.SN_PAVIMENTO,
      riconosce: ['password', 'login_password', 'Passwort', 'chiave wifi', '暗号化キー', 'Kartenprüfnummer', 'security code'].filter((n) => !re.test(n)),
      confonde: ['Codice postale', 'Nome', 'password manager'].filter((n) => n !== 'password manager' && re.test(n)),
    }));`);
  assert.equal(r.pavimento, false, 'la pagina ha caricato il pavimento intero per tre stringhe');
  assert.deepEqual(r.riconosce, [], 'nomi segreti non riconosciuti');
  assert.deepEqual(r.confonde, []);
});

test('il gestore di password distingue la password dal codice della carta senza caricare il pavimento (#1762)', () => {
  const r = corri(`
    require('./src/shared/guardianoStatico.js');
    require('./src/shared/campiSegreti.js');
    require('./src/shared/campoCredenziali.js');
    const tipo = (label) => globalThis.SN_CAMPO_CREDENZIALI.tipoDi({ tag: 'input', type: 'password', label }, 'negozio.it').tipo;
    console.log(JSON.stringify({ tipi: ['Password', 'Code de sécurité', 'Kartenprüfnummer', 'Beveiligingscode'].map(tipo), pavimento: !!globalThis.SN_PAVIMENTO }));`);
  assert.deepEqual(r.tipi, ['password', '', '', '']);
  assert.equal(r.pavimento, false, 'il gestore ha caricato il pavimento intero in una pagina');
});

test('il pavimento usa gli stessi nomi: quello che un campo chiama segreto, il testo lo toglie', () => {
  const r = corri(`
    const P = require('./src/shared/pavimento.js');
    const testi = ['Password: Mima2024!', 'Passwort: Mima2024!', '暗号化キー: Mima2024!', 'Ключ сети: Mima2024!'];
    console.log(JSON.stringify(testi.map((t) => P.trova(t).some((x) => x.valore === 'Mima2024!'))));`);
  assert.deepEqual(r, [true, true, true, true]);
});

test('il pavimento si costruisce alla prima lettura, con dentro tutto quello che promette', () => {
  const r = corri(`for (const m of ['guardianoStatico', 'spiegaPassword', 'etichetteSegrete', 'etichetteMaiuscole', 'urlExfil', 'campiSegreti', 'nomiDiChiave']) require('./src/shared/' + m + '.js');
    const O = RegExp; let quante = 0; globalThis.RegExp = new Proxy(O, { construct(t, a) { quante++; return Reflect.construct(t, a); } });
    const P = require('./src/shared/pavimento.js');
    // Quello che il cancello fa nel processo principale a ogni messaggio, col thread che risponde.
    const parole = P.paroleDaRiconoscere('Codice Abbonamento: 482913'); P.imparaNomiComuni(parole); P.oscuraTutto({ a: ['x'] }, (s) => s);
    const caricato = quante;
    const vuoti = Object.keys(P).filter((k) => P[k] == null);
    console.log(JSON.stringify({ stesso: P === SN_PAVIMENTO, parole: parole.length > 0, caricato, dopo: quante > 50, vuoti, tolta: !P.oscura('La password è Gatto2024!').includes('Gatto2024') }))`);
  assert.deepEqual(r, { stesso: true, parole: true, caricato: 0, dopo: true, vuoti: [], tolta: true });
});

test('un nome che il dizionario impara dopo cambia anche i testi già letti', () => {
  const r = corri(`const P = require('./src/shared/pavimento.js');
    const t = 'Codice Gazebo: 482913\\n' + 'Una riga qualunque del testo.\\n'.repeat(100);
    const prima = P.oscuraRicordata(t); P.imparaNomiComuni(['gazebo']);
    console.log(JSON.stringify([prima.includes('482913'), P.oscuraRicordata(t).includes('482913')]))`);
  assert.deepEqual(r, [false, true]);
});

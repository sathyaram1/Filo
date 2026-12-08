// #892.6 — cosa chiede un comando nel terminale è scritto una volta sola (SN_AUTONOMIA.FRASI_TERMINALE) e dice quello
// che fa la tabella: se cambia la tabella o il costo dei comandi, questa prova chiede di riscrivere le frasi.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
for (const f of ['constants.js', 'contenutoEsterno.js', 'capabilities.js', 'themeTokens.js', 'cmdClassify.js',
  'zoomPagina.js', 'urlNav.js', 'autonomia.js', 'preferences.js', 'actionLevels.js']) require(join(ROOT, 'src', 'shared', f));
const AL = globalThis.SN_ACTION_LEVELS;
const A = globalThis.SN_AUTONOMIA;
const F = A.FRASI_TERMINALE;

const PERIMETRO = { home: '/home/u', cwd: '/home/u', shell: 'bash', piattaforma: 'linux' };
const esito = (comando, stato) => {
  const ing = AL.ingressi({ type: 'ESEGUI_COMANDO', comando, _perimetro: PERIMETRO }, { richiesta: comando });
  const d = A.decideDettaglio({ ...ing, livello: 'default', stato });
  return d.risposta === 'conferma' ? 'parola' : d.risposta === 'chiede' ? 'ok' : d.risposta;
};

test('con Normale le frasi dicono quello che Filo chiede davvero', () => {
  for (const cmd of ['mkdir /home/u/nuova', 'cp a.txt b.txt', 'mv a.txt b.txt']) {
    assert.equal(esito(cmd, 'pulito'), 'ok', cmd);
    assert.equal(esito(cmd, 'contaminato'), 'ok', `${cmd}: cambiare qualcosa vuole un OK anche dopo una lettura`);
  }
  assert.match(F.normale, /prima di cambiare qualcosa ti chiede un OK;/);
  assert.doesNotMatch(F.normale, /cambiare qualcosa[^;]*«conferma»/, 'per cambiare qualcosa non promette la parola');

  assert.equal(esito('frobnicate --x', 'pulito'), 'ok');
  assert.equal(esito('frobnicate --x', 'contaminato'), 'parola');
  assert.match(F.normale, /comando che non riconosce un OK, e la parola «conferma» se nella conversazione ha letto/);

  assert.equal(esito('rm -rf nuova', 'pulito'), 'parola');
  assert.equal(esito('rm -rf nuova', 'contaminato'), 'no', 'dopo una lettura la cancellazione senza cestino non parte');
  assert.match(F.cancella, /vuole la parola «conferma», e dopo aver letto cose scritte da altri Filo non lo lancia/);
  assert.match(F.home, /incollato o trascinato conta come scritto da altri, ma un comando che cancella senza cestino chiede la parola «conferma»/);
});

test('Preferenze, manifesto e riquadro dell\'impostazione mostrano le stesse frasi, e non più quelle sbagliate', () => {
  const html = readFileSync(join(ROOT, 'src', 'pages', 'preferences', 'preferences.html'), 'utf8');
  const sez = html.slice(html.indexOf('<section id="sec-terminal">'), html.indexOf('</p>', html.indexOf('<section id="sec-terminal">')));
  for (const n of ['normale', 'cancella', 'home']) assert.match(sez, new RegExp(`data-frase-terminale="${n}"`), n);
  const js = readFileSync(join(ROOT, 'src', 'pages', 'preferences', 'preferences.js'), 'utf8');
  assert.match(js, /querySelectorAll\('\[data-frase-terminale\]'\)/);

  const term = globalThis.SN_CAPABILITIES.get('terminal-mode');
  for (const n of ['normale', 'cancella', 'home']) assert.ok(term.desc.includes(F[n]), `manifesto: manca la frase ${n}`);
  assert.ok(globalThis.SN_CAPABILITIES.get('delete-files').doesNot.includes(F.cancella));

  const risk = globalThis.SN_PREFERENCES_DSL
    ? null : null;
  void risk;
  const pref = readFileSync(join(ROOT, 'src', 'shared', 'preferences.js'), 'utf8');
  assert.match(pref, /F\.normale, F\.cancella/, 'il riquadro dell\'impostazione usa le stesse frasi');

  for (const testo of [term.desc, globalThis.SN_CAPABILITIES.get('delete-files').doesNot, ...Object.values(F)]) {
    assert.doesNotMatch(testo, /\{terminale:/, 'nessun segnaposto rimasto');
    assert.doesNotMatch(testo, /senza (passare dal )?cestino vuole sempre la parola/, 'la parola non è «sempre»: dopo una lettura è un no');
    assert.doesNotMatch(testo, /[.»;][A-ZÀ-Ý]/, 'manca uno spazio dopo la fine di una frase');
  }
});

// #1007 — il confine per applicazione: tre stati più «chiede la prima volta», cosa lascia fare ciascuno, e il costo di
// cambiarlo dalla chat (stringere 1, allargare una «mai» 4 con la parola scritta, il resto un OK).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src/shared/constants.js'));
require(join(ROOT, 'src/shared/appPermesse.js'));
require(join(ROOT, 'src/shared/preferences.js'));
require(join(ROOT, 'src/shared/actionLevels.js'));
const P = globalThis.SN_APP_PERMESSE;
const Pref = globalThis.SN_PREF;
const L = globalThis.SN_ACTION_LEVELS;

const con = (applicazioni) => ({ altreApp: { enabled: true, applicazioni } });

test('di serie ogni applicazione chiede la prima volta, per guardare e per usare', () => {
  assert.equal(P.statoDi({}, 'Microsoft Excel'), 'chiede');
  assert.equal(P.statoDi(null, 'Blocco note'), 'chiede');
  assert.equal(P.consente('chiede', 'leggi'), 'chiede');
  assert.equal(P.consente('chiede', 'clic'), 'chiede');
});

test('le tre opzioni: usa lascia tutto, guarda solo leggere, mai niente', () => {
  assert.deepEqual(['leggi', 'clic', 'scrivi', 'tasto'].map((g) => P.consente('usa', g)), ['si', 'si', 'si', 'si']);
  assert.deepEqual(['leggi', 'clic', 'scrivi', 'scorri'].map((g) => P.consente('guarda', g)), ['si', 'no', 'no', 'no']);
  assert.deepEqual(['leggi', 'clic', 'scrivi'].map((g) => P.consente('mai', g)), ['no', 'no', 'no']);
});

test('il nome detto a voce trova l\'applicazione per parole, e fra più voci vince la più stretta', () => {
  const s = con({ Excel: 'usa', Banca: 'mai', 'Microsoft Office': 'guarda' });
  assert.equal(P.statoDi(s, 'Microsoft Excel'), 'usa');
  assert.equal(P.statoDi(s, 'EXCEL.EXE'), 'usa');
  assert.equal(P.statoDi(s, 'Banca Sella'), 'mai');
  assert.equal(P.statoDi(s, 'Bancarella'), 'chiede', 'le parole contano intere');
  assert.equal(P.statoDi(con({ Excel: 'usa', 'Microsoft Excel': 'mai' }), 'Microsoft Excel'), 'mai');
  assert.equal(P.statoDi(con({ Excel: 'chiede' }), 'Excel'), 'chiede', '«chiede» è una voce tolta');
});

test('costo dei cambi: stringere 1, allargare una «mai» 4, gli altri allargamenti 2', () => {
  for (const [da, a] of [['usa', 'guarda'], ['usa', 'mai'], ['guarda', 'mai'], ['chiede', 'mai'], ['usa', 'usa']]) {
    assert.equal(P.costoCambio(da, a), 1, `${da} → ${a}`);
  }
  for (const a of ['usa', 'guarda', 'chiede']) assert.equal(P.costoCambio('mai', a), 4, `mai → ${a}`);
  assert.equal(P.costoCambio('guarda', 'usa'), 2);
  assert.equal(P.costoCambio('chiede', 'usa'), 2);
  assert.equal(P.costoCambio('chiede', 'guarda'), 2, 'guardare senza chiedere allarga');
  assert.equal(P.costoCambio(null, 'usa'), 4, 'senza sapere com\'era vale come da «mai»');
});

test('a voce: «non toccare mai la banca» stringe con un clic, permettere una «mai» vuole la parola scritta', () => {
  const b = (v, at) => Pref.buildPreferencePartial('applicazioni_permesse', v, { attuali: at });
  const mai = b('Banca: non toccare mai', con({}));
  assert.equal(mai.costo, 1);
  assert.deepEqual(mai.partial, { altreApp: { applicazioni: { Banca: 'mai' } } });
  const apri = b('Banca: usa', con({ Banca: 'mai' }));
  assert.equal(apri.costo, 4);
  assert.equal(apri.allenta, true, 'è un freno tolto: parola scritta');
  assert.match(apri.dove, /Preferenze|impostazioni/);
  assert.equal(b('Excel: usa', con({ Excel: 'guarda' })).costo, 2);
  assert.equal(b('Excel: puoi usarla', con({})).costo, 2);
  assert.equal(b('Excel: solo guardare; Banca: mai', con({ Banca: 'usa' })).costo, 2, 'il cambio più caro decide');
  // Un nome già scritto in altra forma si aggiorna al suo posto: una voce rimasta «mai» annullerebbe il permesso.
  assert.deepEqual(b('Excel: usa', con({ 'Microsoft Excel': 'mai' })).partial, { altreApp: { applicazioni: { 'Microsoft Excel': 'usa' } } });
  assert.match(b('Excel', con({})).rifiuto, /manca lo stato/);
  assert.match(b('Excel: forse', con({})).rifiuto, /non è uno stato/);
  assert.match(b('Filo: usa', con({})).rifiuto, /Filo/);
  assert.match(b(`${'x'.repeat(90)}: usa`, con({})).rifiuto, /più lungo di 80/);
  assert.deepEqual(b({ applicazione: 'Word', stato: 'guarda' }, con({})).partial, { altreApp: { applicazioni: { Word: 'guarda' } } });
});

test('il gate dei livelli: un\'applicazione mai vista chiede anche per un gesto di livello 1', () => {
  const az = (altra) => ({ type: 'USA_COMPUTER', gesto: 'scorri', finestra: 'x', _altraApp: { gesto: 'scorri', livello: 1, motivo: 'inerte', applicazione: 'Blocco note', finestra: 'x', ...altra } });
  const prima = L.ingressi(az({ primaVolta: true }), { richiesta: 'scorri', impostazioni: {} });
  assert.equal(prima.dentroPerimetro, false);
  assert.match(prima.perchePerimetro, /non ha ancora usato/);
  assert.equal(L.ingressi(az({}), { richiesta: 'scorri', impostazioni: {} }).dentroPerimetro, true);
  assert.match(L.describe(az({ primaVolta: true })), /Col tuo sì Filo potrà usare questa applicazione anche le prossime volte/);
  assert.doesNotMatch(L.describe(az({})), /Col tuo sì/);
});

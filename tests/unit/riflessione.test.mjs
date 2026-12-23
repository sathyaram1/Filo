// #3450 — la riflessione: quando parte, la ripresa, il filtro delle azioni per argomento, il tetto di spesa, la riga.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require('../../src/shared/riflessione.js');
const R = globalThis.SN_RIFLESSIONE;

const alle = (h, m = 0, g = 10) => new Date(2026, 10, g, h, m).getTime();
const base = { cfg: {}, fermoS: 16 * 60, batteria: null, incognito: false, fatti: [], ultimoUso: null };

test('parte alla prima pausa lunga dopo l’ora scelta', () => {
  assert.deepEqual(R.decidi({ ...base, ora: alle(22, 20) }), { parte: true, giorno: '2026-11-10' });
  assert.equal(R.decidi({ ...base, ora: alle(21, 59) }).perche, 'presto');
  assert.equal(R.decidi({ ...base, ora: alle(22, 20), fermoS: 14 * 60 }).perche, 'in uso');
  assert.deepEqual(R.decidi({ ...base, ora: alle(1, 30, 11) }), { parte: true, giorno: '2026-11-10' }, 'fino alle cinque è ancora la stessa giornata');
  assert.equal(R.decidi({ ...base, ora: alle(20), cfg: { ora: '19:30' } }).parte, true);
  assert.equal(R.decidi({ ...base, ora: alle(23), cfg: { ora: '01:00' } }).perche, 'presto');
  assert.equal(R.decidi({ ...base, ora: alle(1, 10, 11), cfg: { ora: '01:00' } }).giorno, '2026-11-10');
});

test('la giornata finita senza pausa si riprende alla prima pausa del giorno dopo, a qualunque ora', () => {
  assert.deepEqual(R.decidi({ ...base, ora: alle(10, 0, 11), ultimoUso: '2026-11-10' }), { parte: true, giorno: '2026-11-10' });
  assert.equal(R.decidi({ ...base, ora: alle(10, 0, 11), ultimoUso: '2026-11-10', fatti: ['2026-11-10'] }).perche, 'presto');
  assert.deepEqual(R.decidi({ ...base, ora: alle(10, 0, 16), ultimoUso: '2026-11-13' }).giorno, '2026-11-13', 'dopo un fine settimana spento');
});

test('mai due volte per lo stesso giorno, a batteria bassa, in incognito, da spenta', () => {
  const s = { ...base, ora: alle(22, 20) };
  assert.equal(R.decidi({ ...s, fatti: ['2026-11-10'] }).perche, 'già fatta');
  assert.equal(R.decidi({ ...s, batteria: { livello: 39, inCarica: false } }).perche, 'batteria');
  assert.equal(R.decidi({ ...s, batteria: { livello: 40, inCarica: false } }).parte, true);
  assert.equal(R.decidi({ ...s, batteria: { livello: 5, inCarica: true } }).parte, true);
  assert.equal(R.decidi({ ...s, batteria: { livello: 5, collegata: true } }).parte, true);
  assert.equal(R.decidi({ ...s, incognito: true }).perche, 'incognito');
  assert.equal(R.decidi({ ...s, cfg: { acceso: false } }).perche, 'spenta');
});

test('interrotta e ripresa: la stessa finestra, il già fatto non si rifà, l’interrotto sì', () => {
  const args = ['a', 'b', 'c'].map((id) => ({ id }));
  const f = R.finestra('2026-11-10', { adesso: alle(22, 20) });
  const s = R.statoPer(null, '2026-11-10', f);
  s.argomenti.a = { esito: 'niente', tentativi: 1 };
  s.argomenti.b = { tentativi: 1 };
  s.speso = 0.2;
  const dopo = R.statoPer(JSON.parse(JSON.stringify(s)), '2026-11-10', R.finestra('2026-11-10', { adesso: alle(23, 50) }));
  assert.equal(dopo.a, f.a);
  assert.equal(dopo.speso, 0.2, 'la spesa di prima resta contata');
  assert.deepEqual(R.daFare(dopo, args, {}).map((x) => x.id), ['b', 'c']);
  assert.deepEqual(R.daFare(dopo, args, { argomenti: { c: false } }).map((x) => x.id), ['b']);
  dopo.argomenti.b = { tentativi: R.TENTATIVI };
  assert.deepEqual(R.daFare(dopo, args, {}).map((x) => x.id), ['c'], 'un argomento che non riesce mai non gira per sempre');
  const chiuso = R.chiudiGiorno(dopo);
  assert.ok(chiuso.fatti.includes('2026-11-10'));
  const domani = R.finestra('2026-11-11', { finePrima: chiuso.finePrima, adesso: alle(22, 20, 11) });
  assert.equal(domani.da, f.a, 'quello successo dopo la riflessione lo legge quella dopo');
});

const testo = (azioni, resto = '') => `titolo: Prova\nfonti: barra, giornata\nazioni: ${azioni}\n${resto}---\nGuarda.`;
test('un argomento fa solo le azioni del suo elenco, e una preferenza solo per la voce scritta', () => {
  const a = R.leggiArgomento('prova', testo('IMPOSTA_PREFERENZA(paroleBarra), SALVA_APPUNTO'));
  assert.equal(a.errore, undefined);
  assert.ok(R.permessa(a, 'SALVA_APPUNTO'));
  assert.ok(R.permessa(a, 'IMPOSTA_PREFERENZA', ['paroleBarra']));
  assert.ok(!R.permessa(a, 'IMPOSTA_PREFERENZA', ['autonomia.livello']));
  assert.ok(!R.permessa(a, 'IMPOSTA_PREFERENZA', ['paroleBarra', 'theme']));
  assert.ok(!R.permessa(a, 'IMPOSTA_PREFERENZA', []), 'una voce che non si riconosce');
  assert.ok(!R.permessa(a, 'ESEGUI_COMANDO'));
  assert.ok(!R.permessa(a, 'INVIA_FEEDBACK'));
});

test('un argomento scritto male non parte, invece di partire senza limiti', () => {
  assert.ok(R.leggiArgomento('p', testo('IMPOSTA_PREFERENZA')).errore);
  assert.ok(R.leggiArgomento('p', testo('rm -rf')).errore);
  assert.ok(R.leggiArgomento('p', testo('NAVIGA').replace('barra, giornata', 'barra, password')).errore);
  assert.ok(R.leggiArgomento('p', testo('NAVIGA', 'serve: correzioni\n')).errore);
  assert.ok(R.leggiArgomento('p', 'titolo: x').errore);
  assert.ok(R.leggiArgomento('../p', testo('NAVIGA')).errore);
});

test('gli argomenti del repo sono scritti bene', () => {
  const dir = join(ROOT, 'src', 'argomenti');
  const file = readdirSync(dir).filter((f) => f.endsWith('.txt'));
  assert.ok(file.length >= 1);
  for (const f of file) assert.equal(R.leggiArgomento(f.replace(/\.txt$/, ''), readFileSync(join(dir, f), 'utf8')).errore, undefined, f);
});

test('il tetto si guarda prima della chiamata', () => {
  const cfg = { spesaMax: 0.5 };
  assert.ok(R.entroIlTetto(cfg, 0, 0.2));
  assert.ok(!R.entroIlTetto(cfg, 0.4, 0.2));
  assert.ok(!R.entroIlTetto(cfg, 0.5, 0));
  assert.equal(R.normalizza({ spesaMax: 'tanto' }).spesaMax, R.DI_SERIE.spesaMax);
});

test('l’ora detta a parole', () => {
  for (const [v, a] of [['22', '22:00'], ['alle 21:30', '21:30'], ['le 10 di sera', '22:00'], ['mezzanotte', '00:00'], ['11 di notte', '23:00'], ['le 2 di notte', '02:00']]) {
    assert.equal(R.oraDaTesto(v), a, v);
  }
  for (const v of ['', '25', '22:75', 'tardi']) assert.equal(R.oraDaTesto(v), null, v);
});

test('la riga del mattino: niente da dire, niente riga', () => {
  const ts = new Date(alle(22, 20)).toISOString();
  const frasi = { a: 'imparato una parola|imparato # parole' };
  const v = (o) => ({ k: 'fatta', argomento: 'a', ...o });
  assert.equal(R.titoloRiga({ ts, voci: [] }, frasi), '');
  assert.equal(R.titoloRiga({ ts, voci: [v()] }, frasi), 'Stanotte Filo ha imparato una parola');
  assert.equal(R.titoloRiga({ ts, voci: [v(), v(), v({ k: 'proposta', stato: 'attesa' })] }, frasi), 'Stanotte Filo ha imparato 2 parole e preparato una proposta');
  assert.equal(R.titoloRiga({ ts: new Date(alle(11)).toISOString(), voci: [v()] }, frasi), 'Mentre non c’eri Filo ha imparato una parola');
  assert.equal(R.titoloRiga({ ts, voci: [v({ k: 'proposta', stato: 'no' })] }, frasi), 'Stanotte Filo ha preparato una proposta', 'rifiutata resta nella riga, barrata: il no si ritrova');
  assert.match(R.titoloRiga({ ts, voci: [], crediti: true }, frasi), /crediti/);
});

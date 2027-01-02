// #3131 — le regole pure della prova alla cieca delle icone (scripts/lib/iconeAllaCieca.mjs): argomenti, nomi attesi,
// menu da provare, tavole senza nomi, lettura delle risposte del modello, prezzi e stima, elenco finale.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';
import * as C from '../../scripts/lib/iconeAllaCieca.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.self = globalThis;
for (const m of ['i18n', 'icons', 'disposizioneIcone']) require(join(ROOT, 'src', 'shared', `${m}.js`));
const D = globalThis.SN_DISPOSIZIONE_ICONE;
const ICONS = globalThis.SN_ICONS;

test('gli argomenti: il modello è un\'impostazione, con haiku di partenza; i valori sbagliati si rifiutano col motivo', () => {
  assert.deepEqual(C.leggiArgomenti([]).opzioni, { icone: [], giro: 'tutti', modello: 'haiku', paralleli: 6, out: '', soloStima: false, primaDopo: '', proposte: '' });
  const o = C.leggiArgomenti(['--icone', 'cut, readAloud', '--modello', 'sonnet', '--giro', 'icone', '--paralleli', '2']).opzioni;
  assert.deepEqual([o.icone, o.modello, o.giro, o.paralleli], [['cut', 'readAloud'], 'sonnet', 'icone', 2]);
  assert.match(C.leggiArgomenti(['--giro', 'qualcosa']).errore, /icone, menu o tutti/);
  assert.match(C.leggiArgomenti(['--paralleli', '0']).errore, /fra 1 e 16/);
  assert.match(C.leggiArgomenti(['--modello', 'a b']).errore, /non valido/);
  assert.match(C.leggiArgomenti(['--icone']).errore, /vuole un valore/);
});

test('i nomi attesi vengono dai verbi del tasto destro, dalle voci della barra e dal registro di ICONS.md', () => {
  const concetti = C.concettiDalRegistro(readFileSync(join(ROOT, 'src', 'styles', 'ICONS.md'), 'utf8'));
  assert.match(concetti.get('archive'), /archivio/);
  assert.ok(concetti.has('dispCuffie'), 'una riga con più nomi vale per tutti');
  const chiavi = Object.keys(ICONS);
  const attesi = C.nomiAttesi({ chiavi, verbi: D.VERBI, iconeBarra: D.ICONE, etichetta: (k) => globalThis.SN_I18N.t(k), concetti });
  assert.deepEqual(attesi.get('readAloud').nomi, ['Leggi (leggere ad alta voce)']);
  assert.ok(attesi.get('archive').nomi.includes('Archivia (archiviare)'));
  assert.ok(attesi.get('colorPicker').nomi.includes('Contagocce'));
  assert.match(C.attesa(attesi.get('palette'), 'palette'), /concetto: Rullo/);
  assert.equal(C.attesa({}, 'nessuna'), 'nessuna');
});

test('i menu del secondo giro: fila e «+» di ogni contesto, la barra e il suo «Altro…», icone senza doppioni', () => {
  const menu = C.menuDaProvare({ contesti: D.CONTESTI, verbi: D.VERBI, iconeBarra: D.ICONE, predefinita: D.DEFAULT });
  const per = Object.fromEntries(menu.map((m) => [m.id, m]));
  assert.ok(per.testo.icone.includes('readAloud') && per.testo.icone.includes('stopReading'));
  assert.ok(per['media+'].icone.includes('pip'));
  assert.ok(per.barra.icone.includes('filoLogo') && per.barra.icone.includes('options'));
  assert.ok(per['barra+'].icone.includes('colorPicker') && per['barra+'].icone.includes('incognito'));
  for (const m of menu) assert.equal(new Set(m.icone).size, m.icone.length, `${m.id}: icona ripetuta`);
});

test('le tavole non scrivono il nome dell\'icona: il modello vede solo il disegno', () => {
  const svg = ICONS.readAloud(20);
  const t = C.tavolaIcona(svg);
  assert.equal((t.html.match(/<svg /g) || []).length, 4);
  assert.ok(t.html.includes('width="20"') && t.html.includes('width="48"'));
  assert.ok(!/readAloud|Leggi/.test(t.html));
  const m = C.tavolaMenu([ICONS.cut(20), ICONS.copy(20), ICONS.clipboard(20)]);
  assert.ok(/>1<\/span>/.test(m.html) && />3<\/span>/.test(m.html) && !/cut|copy|Taglia/.test(m.html));
  const pd = C.tavolaPrimaDopo([{ titolo: 'a <b>', prima: '', dopo: svg }]);
  assert.ok(pd.html.includes('a &lt;b&gt;'), 'il titolo si mostra come testo');
});

test('le proposte sono solo forme di disegno, e il confronto le mette in una sezione sua', () => {
  const p = C.leggiProposte('{"pip": "<rect x=\\"3\\" y=\\"5\\" width=\\"18\\" height=\\"14\\"/><path d=\\"M7 9l4 4\\"/>"}');
  assert.deepEqual([...p.keys()], ['pip']);
  for (const male of ['{"a": "<script>x</script>"}', '{"a": "<path onload=\\"x\\"/>"}', '{"a": "<image href=\\"x\\"/>"}',
    '{"a b": "<path/>"}', '{"a": ""}', '[]', 'non json']) assert.throws(() => C.leggiProposte(male), undefined, male);
  const t = C.tavolaPrimaDopo([{ intestazione: 'Proposte', prima: 'Oggi', dopo: 'Proposta' }, { titolo: 'pip', prima: '', dopo: ICONS.pip(20) }]);
  assert.equal(t.altezza, 32 + 72);
  assert.ok(t.html.includes('>Proposta<'));
});

test('le risposte del modello si leggono anche dentro altro testo; quelle senza i campi sono un errore detto', () => {
  assert.deepEqual(C.leggiCieca('Ecco: {"azione": "leggere ad alta voce", "oggetto": "una A", "alternative": ["volume", 3]}'),
    { ok: true, azione: 'leggere ad alta voce', oggetto: 'una A', alternative: ['volume'] });
  assert.equal(C.leggiCieca('non lo so').ok, false);
  const g = C.leggiGiudizio('{"giudizi":[{"id":"cut","coincide":"sì","perche":"forbici"},{"id":"x","coincide":"forse"}]}');
  assert.deepEqual([...g.keys()], ['cut']);
  assert.equal(g.get('cut').coincide, 'si');
  const c = C.leggiCoppie('{"coppie":[{"a":1,"b":3,"rischio":"alto","perche":"simili"},{"a":2,"b":2},{"a":9,"b":1}]}', ['cut', 'copy', 'clipboard']);
  assert.deepEqual(c.coppie, [{ a: 'cut', b: 'clipboard', rischio: 'alto', perche: 'simili' }]);
  assert.equal(C.leggiCoppie('{}', []).ok, false);
});

test('il prezzo si legge da OpenRouter per il modello che ha risposto davvero, e la stima è uso per prezzo per chiamate', () => {
  assert.equal(C.idOpenRouter('claude-haiku-4-5-20251001'), 'anthropic/claude-haiku-4.5');
  assert.equal(C.idOpenRouter('claude-opus-4-1'), 'anthropic/claude-opus-4.1');
  const lista = { data: [{ id: 'anthropic/claude-haiku-4.5', pricing: { prompt: '0.000001', completion: '0.000005', input_cache_read: '0.0000001' } }] };
  const p = C.prezziDa(lista, 'anthropic/claude-haiku-4.5');
  assert.deepEqual([p.ingresso, p.uscita, p.cacheLettura].map((x) => Math.round(x * 1e6) / 1e6), [1, 5, 0.1]);
  assert.equal(C.prezziDa(lista, 'anthropic/altro'), null);
  const s = C.stimaCosto({ uso: { inputTokens: 1000, outputTokens: 100, cacheReadInputTokens: 2000 }, prezzi: { ingresso: 1, uscita: 5, cacheLettura: 0.1 }, chiamate: 10 });
  assert.ok(Math.abs(s.una - 0.0017) < 1e-9 && Math.abs(s.totale - 0.017) < 1e-9);
  assert.equal(C.stimaCosto({ uso: null, prezzi: {}, chiamate: 1 }), null);
});

test('l\'elenco finale mette prima le bocciate e conta gli esiti', () => {
  const t = C.elenco({
    icone: [
      { id: 'cut', atteso: 'Taglia', azione: 'tagliare', alternative: [], coincide: 'si' },
      { id: 'palette', atteso: 'Estetica', azione: 'dipingere', alternative: ['colori'], coincide: 'no', perche: 'pensa al muro' },
      { id: 'x', atteso: 'X', errore: 'nessuna risposta' },
    ],
    menu: [{ titolo: 'tasto destro sul testo', coppie: [{ a: 'cut', b: 'copy', rischio: 'medio', perche: 'p' }] }],
  });
  assert.ok(t.indexOf('`palette`') < t.indexOf('`cut`'));
  assert.match(t, /Coincidono 1, in parte 0, no 1, senza giudizio 1/);
  assert.match(t, /\(errore: nessuna risposta\)/);
  assert.match(t, /`cut` e `copy` \(medio: p\)/);
});

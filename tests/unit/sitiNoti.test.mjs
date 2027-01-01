// #4023 — il sito inteso dalle prime lettere o da un nome scritto male; una frase non diventa mai un sito, e il titolo di
// una pagina non può spacciarsi per un sito noto.
import test from 'node:test';
import assert from 'node:assert/strict';
import '../../src/shared/sitiComuni.js';
import '../../src/shared/sitiNoti.js';

const { elenco, cerca } = globalThis.SN_SITI_NOTI;
const comuni = globalThis.SN_SITI_COMUNI.SITI;
const ora = Date.now();
const siti = elenco({
  app: [{ nome: 'Il mio conto', url: 'https://banca.example/login' }],
  pagine: [
    // I titoli nella forma che i siti scrivono davvero.
    { url: 'https://www.milomb.camcom.it/', titolo: 'Home | Camera di commercio di Milano Monza Brianza Lodi', ts: ora },
    { url: 'https://www.polimi.it/', titolo: 'Home - Politecnico di Milano', ts: ora },
    { url: 'https://www.ilpost.it/', titolo: 'Il Post: Home', ts: ora },
    { url: 'https://finto.example/', titolo: 'Amazon', ts: ora },
    { url: 'https://finto2.example/', titolo: 'Home | Il Amazon', ts: ora },
  ],
  comuni, ora,
});
const primo = (t) => (cerca(t, siti)[0] || {}).url || '';

test('prime lettere e nomi scritti male trovano il sito', () => {
  const attesi = {
    cla: 'https://claude.ai/', 'cluade': 'https://claude.ai/', youtueb: 'https://www.youtube.com/', yuotube: 'https://www.youtube.com/',
    amazzon: 'https://www.amazon.it/', 'camra comercio': 'https://www.milomb.camcom.it/', 'il mio conto': 'https://banca.example/login',
    politecnico: 'https://www.polimi.it/', post: 'https://www.ilpost.it/', home: '',
  };
  for (const [t, url] of Object.entries(attesi)) assert.equal(primo(t), url, t);
  assert.equal(cerca('politecnico', siti)[0].nome, 'Politecnico di Milano');
});

test('una frase o una parola qualunque non è un sito', () => {
  for (const t of ['', ' ', 'c', 'come', 'meteeo castelnuvo', 'quanto dura la garanzia di una lavatrice', '🙂', '<b>', 'x'.repeat(5000)]) {
    assert.deepEqual(cerca(t, siti), [], t.slice(0, 40));
  }
});

test('una pagina che si intitola come un sito noto non ne prende il posto', () => {
  assert.equal(primo('amazon'), 'https://www.amazon.it/');
});

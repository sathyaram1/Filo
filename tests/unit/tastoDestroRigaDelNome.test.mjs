// #3069 — il tasto destro a icone: la riga del nome a riposo dice la cosa cliccata, la sua impostazione «sempre» o
// «solo al passaggio», e «Chiedi a Filo» con la f del logo (il fumetto resta solo ai feedback).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.self = globalThis;
for (const m of ['i18n', 'icons', 'constants', 'disposizioneIcone']) require(join(ROOT, 'src', 'shared', `${m}.js`));
const D = globalThis.SN_DISPOSIZIONE_ICONE;
const C = globalThis.SN_CONST;

test('a riposo: filmato e audio dicono titolo e durata', () => {
  assert.equal(D.dettoARiposo({ tipo: 'media', titolo: 'Come si fa il pane', durata: 222.4 }), 'Come si fa il pane · 3:42');
  assert.equal(D.dettoARiposo({ tipo: 'media', titolo: 'Concerto', durata: 3725 }), 'Concerto · 1:02:05');
  assert.equal(D.dettoARiposo({ tipo: 'media', titolo: 'Diretta', durata: Infinity }), 'Diretta · in diretta');
  // Il nome del sito in coda al titolo della pagina e il contatore davanti non dicono niente del filmato.
  assert.equal(D.dettoARiposo({ tipo: 'media', titolo: '(3) Come si fa il pane - YouTube', durata: NaN, host: 'www.youtube.com' }), 'Come si fa il pane');
  assert.equal(D.dettoARiposo({ tipo: 'media', titolo: 'Uno - Due', host: 'esempio.it' }), 'Uno - Due');
  // Senza titolo vale la frase dell'oggetto, con la durata.
  assert.equal(D.dettoARiposo({ tipo: 'media', titolo: '', durata: 65, frase: 'l\'audio' }), 'l\'audio · 1:05');
});

test('a riposo: collegamento, immagine, selezione, campo, pagina', () => {
  assert.equal(D.dettoARiposo({ tipo: 'link', url: 'https://www.esempio.it/blog/articolo-lungo/?x=1#a' }), 'esempio.it/blog/articolo-lungo');
  assert.equal(D.dettoARiposo({ tipo: 'link', url: 'https://it.wikipedia.org/wiki/Citt%C3%A0' }), 'it.wikipedia.org/wiki/Città');
  assert.equal(D.dettoARiposo({ tipo: 'link', url: 'mailto:ciao@esempio.it' }), 'ciao@esempio.it');
  assert.equal(D.dettoARiposo({ tipo: 'link', url: 'javascript:alert(1)' }), '', 'un indirizzo che non porta da nessuna parte lascia la frase');
  assert.equal(D.dettoARiposo({ tipo: 'immagine', alt: 'Un gatto', larghezza: 1200, altezza: 800 }), 'Un gatto · 1200 × 800');
  assert.equal(D.dettoARiposo({ tipo: 'immagine', alt: '', larghezza: 64, altezza: 64 }), '64 × 64');
  assert.equal(D.dettoARiposo({ tipo: 'immagine', alt: '', larghezza: 0, altezza: 0 }), '');
  assert.equal(D.dettoARiposo({ tipo: 'selezione', testo: 'ciao' }), '«ciao» · 1 parola');
  assert.equal(D.dettoARiposo({ tipo: 'selezione', testo: 'uno due tre quattro cinque sei sette otto' }), '«uno due tre quattro cinque sei…» · 8 parole');
  assert.equal(D.dettoARiposo({ tipo: 'selezione', testo: '   \n ' }), '');
  assert.equal(D.dettoARiposo({ tipo: 'campo', nome: 'Cerca nel sito' }), 'Cerca nel sito');
  assert.equal(D.dettoARiposo({ tipo: 'pagina', titolo: 'Notizie | Il Giornale', host: 'ilgiornale.it' }), 'Notizie');
  assert.equal(D.dettoARiposo({ tipo: 'boh' }), '');
  assert.equal(D.dettoARiposo(null), '');
});

test('a riposo: il testo della pagina resta una riga, senza caratteri di controllo', () => {
  const t = D.dettoARiposo({ tipo: 'media', titolo: 'a\u0000b\nc\td' });
  assert.equal(t, 'ab c d');
  assert.equal(D.dettoARiposo({ tipo: 'campo', nome: '<b>Nome</b>' }), '<b>Nome</b>', 'la forma non toglie niente: chi mostra scrive testo');
});

test('la riga del nome: «sempre» di partenza, «passaggio» l\'altra, il resto torna alla partenza', () => {
  assert.equal(C.DEFAULT_SETTINGS.menuIcone.nome, 'sempre');
  assert.equal(C.opzioniMenuIcone({}).nome, 'sempre');
  assert.equal(C.opzioniMenuIcone({ nome: 'passaggio' }).nome, 'passaggio');
  assert.equal(C.opzioniMenuIcone({ nome: '__proto__' }).nome, 'sempre');
  assert.equal(C.opzioniMenuIcone({ nome: 'passaggio', icona: 24 }).icona, 24);
});

test('a parole: «riga del nome solo al passaggio» e ritorno', () => {
  for (const m of ['contenutoEsterno', 'timeFormat', 'storage', 'themeTokens', 'tabColor', 'nomiSito', 'tasti', 'ttsVoices',
    'filoMemory', 'autonomia', 'preferences']) require(join(ROOT, 'src', 'shared', `${m}.js`));
  const P = globalThis.SN_PREF;
  const s = P.setterDi('menuIcone.nome');
  assert.ok(s, 'una chiave della chat scrive la riga del nome');
  assert.deepEqual(s.build('solo al passaggio').partial, { menuIcone: { nome: 'passaggio' } });
  assert.deepEqual(s.build('sempre').partial, { menuIcone: { nome: 'sempre' } });
  assert.deepEqual(s.build('no').partial, { menuIcone: { nome: 'passaggio' } });
  assert.equal(s.build('boh'), null);
});

// Il fumetto col «?» non c'è più: «Chiedi a Filo» prende la f, «Nuova scheda» il «+», il fumetto resta ai feedback.
const FUMETTI = new Set(['help', 'feedback', 'discuss']);
test('nessun menu ha due icone col fumetto', () => {
  for (const [ctx, c] of Object.entries(D.CONTESTI)) {
    const fumetti = [...c.fila, ...c.altro].filter((a) => FUMETTI.has(D.VERBI[a].icona));
    assert.ok(fumetti.length <= 1, `${ctx}: ${fumetti.join(', ')}`);
  }
  const barra = Object.entries(D.ICONE).filter(([, d]) => FUMETTI.has(d.icona)).map(([id]) => id);
  assert.deepEqual(barra, ['feedbackApp'], 'nella barra il fumetto è solo del feedback');
  assert.ok(!Object.values(D.VERBI).some((v) => v.icona === 'help'), 'nessun verbo disegna il fumetto col «?»');
  assert.equal(D.VERBI.help.icona, 'filoLogo');
  assert.equal(D.VERBI.help.nome, 'Chiedi a Filo');
  assert.equal(D.ICONE.help.icona, 'filoLogo');
  // Il «+» nudo nella barra è l'elenco di tutte le voci (#4318): «Nuova scheda» ha il suo disegno.
  assert.equal(D.ICONE.newTab.icona, 'nuovaScheda');
  assert.equal(globalThis.SN_I18N.t('menu_help'), 'Chiedi a Filo');
  assert.equal(D.voceScritta({ label: 'Chiedi a Filo di questo sito' }).icona, 'filoLogo');
});

// La stessa azione ha lo stesso nome dove ha il suo tasto, e Filo non descrive di sé l'icona e la voce di prima.
test('«Chiedi a Filo» si chiama così anche nelle scorciatoie, nel doppio Ctrl e in quello che Filo dice di sé', () => {
  for (const m of ['tasti', 'doppioCtrl', 'capabilities']) require(join(ROOT, 'src', 'shared', `${m}.js`));
  assert.equal(globalThis.SN_TASTI.AZIONI_FILO.find((a) => a.id === 'open-help-sidebar').nome, 'Chiedi a Filo');
  assert.equal(globalThis.SN_DOPPIO_CTRL.AZIONI.find((a) => a.id === 'aiuto').titolo, 'Chiedi a Filo');
  const testo = JSON.stringify(globalThis.SN_CAPABILITIES);
  assert.ok(testo.length > 1000);
  assert.doesNotMatch(testo, /punto di domanda ad Aiuto chiuso|voce «Aiuto» del tasto destro/);
});

test('a riposo: la pagina senza titolo si dice col suo indirizzo; la coda resta quando il titolo si accorcia', () => {
  assert.equal(D.dettoARiposo({ tipo: 'pagina', titolo: '', host: 'esempio.it', url: 'https://www.esempio.it/ricette/pane/' }), 'esempio.it/ricette/pane');
  assert.equal(D.dettoARiposo({ tipo: 'pagina', titolo: '(3) Notizie - Esempio', host: 'www.esempio.it', url: 'https://www.esempio.it/' }), 'Notizie');
  assert.deepEqual(D.partiDelRiposo('Un titolo · 1:05'), { testa: 'Un titolo', coda: ' · 1:05' });
  assert.deepEqual(D.partiDelRiposo('esempio.it/blog'), { testa: 'esempio.it/blog', coda: '' });
});

test('un nome che non ci sta perde prima l\'oggetto, poi il tasto', () => {
  assert.deepEqual(D.formeDelNome({ nome: 'Copia', oggetto: 'l\'immagine', tasto: 'c' }), ['Copia · l\'immagine · C', 'Copia · C', 'Copia']);
  assert.deepEqual(D.formeDelNome({ nome: 'Meno' }), ['Meno']);
});

test('«Copia l’indirizzo» con l\'apostrofo tipografico è Condividi, come con quello dritto', () => {
  for (const e of ['Copia l\'indirizzo', 'Copia l’indirizzo', 'Copia l’indirizzo del sito']) assert.equal(D.verboDellEtichetta(e).verbo, 'share', e);
  assert.equal(D.verboDellEtichetta('Copia la citazione').verbo, 'copy');
});

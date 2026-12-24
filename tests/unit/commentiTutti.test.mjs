// #3063 — cosa arriva al modello quando l'utente chiede tutti i commenti: tutti se ci stanno, un riassunto coi più votati
// o solo i più votati, sempre coi conti di Filo e con quello che manca detto. Rete, copia della pagina e modello finti.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { youtubeCoiCommenti, tantiCommenti } from '../helpers/youtubeCommenti.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const f of ['contenutoEsterno.js', 'capabilities.js', 'constants.js', 'commentiPagina.js', 'commentiRaccolta.js']) require(join(ROOT, 'src', 'shared', f));
const T = require(join(ROOT, 'src', 'main', 'services', 'commentiTutti.js'));

globalThis.SN_SAFEBROWSE = globalThis.SN_SAFEBROWSE || { checkSync: () => null };

const VIDEO ='https://www.youtube.com/shorts/shortVideo1';
const BLOG = 'https://blog.esempio.test/ricetta';
const LUNGO = (i) => `Commento numero ${i} ${'sul pane fatto in casa '.repeat(6)}`;
let stato;

beforeEach(() => {
  T._cache.clear();
  stato = { modo: 'riassunto', accessi: 'senza', sito: null, copia: null, aperte: [], richieste: [], rete: 0, modello: async () => ({ text: '- TEMI: la biga (circa 40)' }) };
  Object.assign(T._dip, {
    impostazioni: async () => ({ commentiTutti: { modo: stato.modo } }),
    accessi: async () => stato.accessi,
    scarica: async (url, o = {}) => {
      stato.rete++;
      if (!stato.sito) return new Response('', { status: 403 });
      if (o.method !== 'POST') return new Response(stato.sito.html);
      return new Response(JSON.stringify(stato.sito.rispondi(JSON.parse(o.body))));
    },
    rendi: async (url, o) => { stato.aperte.push({ url, senzaAccessi: o.senzaAccessi }); return stato.copia(url); },
    chiedi: async (o) => { stato.richieste.push(o); return stato.modello(o); },
  });
});
const copia = (esito) => (url) => ({ ok: true, url, esito: { commenti: [], totale: '', titolo: 'Ricetta', testo: '', riquadri: [], motivo: '', ...esito } });
const generici = (n, testo = LUNGO) => Array.from({ length: n }, (_, i) => ({ autore: `p${i}`, testo: testo(i), voti: String(i), quando: '', risposta: false }));

test('pochi commenti arrivano tutti, senza pagare un modello', async () => {
  stato.sito = youtubeCoiCommenti(tantiCommenti(50));
  const r = await T.leggiCommenti(VIDEO, { domanda: 'cosa obiettano?' });
  assert.equal(r.ok, true);
  assert.deepEqual({ ...r.commenti, nota: '' }, { raccolti: 60, dichiarati: 60, completo: true, modo: 'tutti', nota: '' });
  assert.match(r.commenti.nota, /Commenti raccolti, risposte comprese: 60 \(il sito ne dichiara 60\)\. La pagina non ne dava altri\. Qui sotto ci sono tutti/);
  assert.equal(r.testo.split('\n').length, 60);
  assert.equal(r.titolo, 'Il pane in un minuto');
  assert.equal(stato.richieste.length, 0);
});

test('uno Short da 1.731 commenti: il modello li legge tutti a pezzi, poi vengono i più votati parola per parola', async () => {
  stato.sito = youtubeCoiCommenti(tantiCommenti(1443, LUNGO));
  const arrivi = [];
  const r = await T.leggiCommenti(VIDEO, { domanda: 'cosa obiettano?', avanzamento: (...a) => arrivi.push(a) });
  assert.equal(r.commenti.raccolti, 1732);
  assert.equal(r.commenti.modo, 'riassunto');
  assert.ok(r.testo.length <= T.TETTO_TESTO + 500, `${r.testo.length} caratteri`);
  assert.ok(stato.richieste.length >= 4, 'più pezzi insieme');
  const letto = stato.richieste.map((o) => o.payload.messages[1].content).join('\n');
  for (const i of [0, 700, 1442]) assert.ok(letto.includes(`Commento numero ${i} `), `il ${i} l'ha letto il modello`);
  for (const o of stato.richieste) {
    assert.equal(o.action, 'commenti_riassunto');
    assert.match(o.payload.messages[1].content, /cosa obiettano\?/);
  }
  assert.match(r.testo, /— Riassunto, parte 1 di \d+ —\n- TEMI: la biga/);
  assert.match(r.testo, /— Commenti parola per parola —\n[\s\S]*99 mi piace/);
  assert.match(r.commenti.nota, /un riassunto fatto da un modello/);
  assert.match(r.commenti.nota, /i più votati/);
  assert.match(r.testoIntero, /Commento numero 1 /, 'le citazioni si controllano sui commenti veri');
  assert.ok(!Object.keys(r).includes('testoIntero'));
  assert.ok(arrivi.some(([n, t]) => n > 100 && t === 1732), 'l\'attesa conta i commenti');
  assert.equal(arrivi.at(-1)[2], 'riassunto');

  // La domanda dopo non riscarica niente.
  const prima = stato.rete;
  await T.leggiCommenti('https://www.youtube.com/shorts/shortVideo1', { domanda: 'e i più simpatici?' });
  assert.equal(stato.rete, prima);
});

test('«solo i più votati» non chiama modelli e dice quanti ne ha letti; «mai» non esce nemmeno', async () => {
  stato.modo = 'votati';
  stato.copia = copia({ commenti: generici(1000) });
  const r = await T.leggiCommenti(BLOG);
  assert.equal(stato.richieste.length, 0);
  assert.equal(r.commenti.modo, 'votati');
  assert.ok(r.testo.length <= T.TETTO_TESTO);
  assert.match(r.testo, /p999 · 999 mi piace/);
  assert.match(r.commenti.nota, /ci sono solo \d+ commenti, i più votati: se la domanda riguarda tutti, di' che gli altri non li hai letti/);

  stato.modo = 'spento';
  stato.aperte.length = 0;
  T._cache.clear();
  const s = await T.leggiCommenti(BLOG);
  assert.equal(s.ok, false);
  assert.equal(s.errore, 'spento');
  assert.equal(stato.aperte.length, 0);
});

test('se il modello non risponde restano i più votati, e se ne salta un pezzo lo si dice', async () => {
  stato.copia = copia({ commenti: generici(1500) });
  stato.modello = async () => { throw new Error('giù'); };
  const giu = await T.leggiCommenti(BLOG);
  assert.equal(giu.ok, true);
  assert.equal(giu.commenti.modo, 'votati');
  assert.match(giu.commenti.nota, /Il riassunto non è riuscito/);

  let n = 0;
  stato.modello = async () => { if (!n++) throw new Error('giù'); return { text: '- TEMI: x' }; };
  const meta = await T.leggiCommenti(BLOG);
  assert.equal(meta.commenti.modo, 'riassunto');
  assert.match(meta.commenti.nota, /Di \d+ parti ne sono state riassunte \d+: le altre mancano, dillo all'utente/);
});

test('chiesti due volte nello stesso turno si raccolgono e si riassumono una volta', async () => {
  stato.copia = copia({ commenti: generici(1500) });
  const segnale = new AbortController().signal;
  const opz = { domanda: 'cosa obiettano?', segnale };
  const [a, b] = await Promise.all([T.leggiCommenti(BLOG, opz), T.leggiCommenti(`${BLOG}#commenti`, opz)]);
  assert.equal(a.commenti.raccolti, 1500);
  assert.equal(b.testo, a.testo);
  assert.equal(stato.aperte.length, 1);
  const uno = stato.richieste.length;
  await T.leggiCommenti(BLOG, opz);
  assert.equal(stato.richieste.length, uno * 2, 'finita la prima, una domanda nuova rilegge');
});

test('una raccolta fermata a metà lo dice, e la copia senza accessi anche', async () => {
  stato.copia = copia({ commenti: generici(10), motivo: 'il tempo per raccoglierli è finito' });
  const r = await T.leggiCommenti(BLOG);
  assert.equal(r.commenti.completo, false);
  assert.match(r.commenti.nota, /Non sono tutti: il tempo per raccoglierli è finito\. Dillo all'utente/);
  assert.match(r.commenti.nota, /senza gli accessi dell'utente/);
});

test('in incognito la copia non usa mai gli accessi e niente resta in memoria', async () => {
  stato.accessi = 'con';
  stato.copia = copia({ commenti: generici(3) });
  await T.leggiCommenti(BLOG, { incognito: true });
  assert.equal(stato.aperte[0].senzaAccessi, true);
  assert.equal(T._cache.size, 0);
  await T.leggiCommenti(BLOG);
  assert.equal(stato.aperte[1].senzaAccessi, false);
  assert.equal(T._cache.size, 1);
});

test('i commenti nel riquadro di un servizio (Disqus) si leggono aprendo quello', async () => {
  const disqus = 'https://disqus.com/embed/comments/?base=default&f=blog';
  stato.copia = (url) => (url === disqus ? copia({ commenti: generici(4), titolo: 'Disqus' })(url) : copia({ testo: 'La ricetta', riquadri: [disqus] })(url));
  const r = await T.leggiCommenti(BLOG);
  assert.equal(r.commenti.raccolti, 4);
  assert.equal(r.titolo, 'Ricetta');
  assert.deepEqual(stato.aperte.map((a) => a.url), [BLOG, disqus]);
});

test('una pagina che non si apre, senza commenti o pericolosa torna col suo perché', async () => {
  stato.copia = () => ({ ok: false, errore: 'http', stato: 403 });
  const no = await T.leggiCommenti(BLOG);
  assert.equal(no.ok, false);
  assert.match(no.dettaglio, /403/);
  stato.copia = copia({});
  assert.equal((await T.leggiCommenti(BLOG)).dettaglio, 'nella pagina non ci sono commenti');
  stato.aperte.length = 0;
  const p = await T.leggiCommenti(BLOG, { analizza: () => ({ level: 'pericoloso', message: 'truffa' }) });
  assert.equal(p.errore, 'pericoloso');
  assert.equal(stato.aperte.length, 0);
  assert.equal((await T.leggiCommenti('filo://preferences/')).errore, 'schema');
  stato.copia = copia({ commenti: generici(2) });
  const dubbio = await T.leggiCommenti(BLOG, { analizza: () => ({ level: 'sospetto', message: 'dominio appena nato' }) });
  assert.equal(dubbio.ok, true);
  assert.equal(dubbio.sospetto, 'dominio appena nato');
});

test('se la copia non si apre valgono i commenti della scheda, lo si dice, e chi richiede riprova davvero', async () => {
  const wc = { isDestroyed: () => false, executeJavaScriptInIsolatedWorld: async () => ({ commenti: generici(3), titolo: 'Ricetta' }) };
  stato.copia = () => ({ ok: false, errore: 'http', stato: 503 });
  const r = await T.leggiCommenti(BLOG, { wc });
  assert.equal(r.commenti.raccolti, 3);
  assert.match(r.commenti.nota, /Non sono tutti: .*503.*ho solo quelli già caricati nella scheda/);
  stato.copia = copia({ commenti: generici(8) });
  assert.equal((await T.leggiCommenti(BLOG, { wc })).commenti.raccolti, 8);
});

test('dove i commenti non si riconoscono arriva il testo scorso, detto per quello che è', async () => {
  stato.copia = copia({ testo: 'Post di anna\nRisposta di bruno: non è vero' });
  const r = await T.leggiCommenti(BLOG);
  assert.match(r.commenti.nota, /non ha riconosciuto commenti scritti come tali/);
  assert.match(r.testo, /Risposta di bruno/);
});

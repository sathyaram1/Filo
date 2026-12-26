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
    tempoScheda: 10000, attesaStop: 1000,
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

// Gli indirizzi dei riquadri, delle altre pagine e dei rimandi li decide la pagina letta: coi login dell'utente farebbero
// leggere la sua posta al posto dei commenti.
test('coi miei accessi: la pagina e le sue altre pagine sì, un riquadro di un altro sito mai, e la nota lo dice', async () => {
  stato.accessi = 'con';
  const altrove = 'https://disqus.com/embed/comments/?f=blog';
  const suo = 'https://blog.esempio.test/riquadro-commenti';
  const seconda = `${BLOG}/comment-page-1/`;
  const testi = { [altrove]: 'parere del riquadro', [suo]: 'parere del riquadro suo', [seconda]: 'parere vecchio' };
  stato.copia = (u) => copia({
    commenti: [{ autore: 'a', testo: testi[u] || 'parere della pagina', voti: '', quando: '', risposta: false }],
    ...(u === BLOG ? { riquadri: [altrove, suo], pagine: [seconda] } : {}),
  })(u);
  const r = await T.leggiCommenti(BLOG);
  assert.equal(r.commenti.raccolti, 4);
  assert.deepEqual(Object.fromEntries(stato.aperte.map((a) => [a.url, a.senzaAccessi])), { [BLOG]: false, [altrove]: true, [suo]: false, [seconda]: false });
  assert.match(r.commenti.nota, /La parte dei commenti che sta su un altro sito è stata letta senza gli accessi dell'utente/);
  assert.doesNotMatch(r.commenti.nota, /La copia della pagina è stata letta senza/);
});

test('coi miei accessi: chi rimanda a un altro sito si riapre senza, dalla pagina, da un riquadro e da un\'altra pagina', async () => {
  const POSTA = 'https://posta.esempio.test/';
  const privata = 'Posta di Anna: il codice della banca è 4711, non dirlo a nessuno';
  const riquadro = 'https://blog.esempio.test/riquadro';
  const seconda = `${BLOG}/comment-page-1/`;
  for (const [rimanda, quante] of [[BLOG, 1], [riquadro, 3], [seconda, 3]]) {
    T._cache.clear();
    Object.assign(stato, { accessi: 'con', aperte: [], richieste: [] });
    stato.copia = (u) => {
      const senza = stato.aperte.at(-1).senzaAccessi;
      if (u === rimanda) return copia({ testo: senza ? 'Accedi per leggere la tua posta, poi torna qui' : privata, dove: POSTA })(u);
      return copia({ testo: `testo di ${u}`, ...(u === BLOG ? { riquadri: [riquadro], pagine: [seconda] } : {}) })(u);
    };
    const r = await T.leggiCommenti(BLOG);
    assert.doesNotMatch(r.testo + r.testoIntero, /4711/, rimanda);
    assert.match(r.testo, /Accedi per leggere la tua posta/, rimanda);
    assert.deepEqual(stato.aperte.filter((a) => a.url === rimanda).map((a) => a.senzaAccessi), [false, true]);
    assert.equal(new Set(stato.aperte.map((a) => a.url)).size, quante);
    assert.match(r.commenti.nota, /senza gli accessi dell'utente/, rimanda);
  }
});

test('coi miei accessi: un rimando al www o a https è lo stesso posto, un sottodominio no', async () => {
  stato.accessi = 'con';
  for (const [da, a, riaperta] of [
    ['http://esempio.test/post', 'https://www.esempio.test/post', false],
    ['https://siti.esempio.test/post', 'https://posta.esempio.test/', true],
    ['http://esempio.test:8080/post', 'http://esempio.test:9090/', true],
  ]) {
    stato.aperte = [];
    stato.copia = () => copia({ commenti: generici(2) })(a);
    await T.leggiCommenti(da);
    assert.equal(stato.aperte.length, riaperta ? 2 : 1, `${da} → ${a}`);
  }
});

test('se intanto la scheda è andata su un altro sito, quello che mostra adesso non passa per i commenti della pagina', async () => {
  const wc = (dove) => ({ isDestroyed: () => false, executeJavaScriptInIsolatedWorld: async () => ({ commenti: [], pagina: { testo: 'Saldo riservato 4711' }, titolo: 'Banca', dove }) });
  stato.copia = copia({ testo: 'testo della pagina' });
  assert.doesNotMatch((await T.leggiCommenti(BLOG, { wc: wc('https://banca.esempio.test/') })).testo, /4711/);
  T._cache.clear();
  // Una scheda aperta da un collegamento accorciato sta altrove, e lo si sa da prima.
  const corto = await T.leggiCommenti('https://corto.test/x', { wc: wc(`${BLOG}#c`), indirizzoScheda: BLOG });
  assert.match(corto.testo, /4711/);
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
  const wc = { isDestroyed: () => false, executeJavaScriptInIsolatedWorld: async () => ({ commenti: generici(3), titolo: 'Ricetta', dove: BLOG }) };
  stato.copia = () => ({ ok: false, errore: 'http', stato: 503 });
  const r = await T.leggiCommenti(BLOG, { wc });
  assert.equal(r.commenti.raccolti, 3);
  assert.match(r.commenti.nota, /Non sono tutti: .*503.*ho solo quelli già caricati nella scheda/);
  stato.copia = copia({ commenti: generici(8) });
  assert.equal((await T.leggiCommenti(BLOG, { wc })).commenti.raccolti, 8);
});

// Oltre la misura del riassunto il modello non può leggerli tutti: se la frase che lo dice si perde, un riassunto di una
// parte passa per il riassunto di tutti.
test('più commenti di quanti ne stanno nel riassunto: legge i più votati e dice quanti restano fuori', async () => {
  stato.copia = copia({ commenti: generici(6000) });
  const r = await T.leggiCommenti(BLOG);
  assert.equal(r.commenti.raccolti, 6000);
  assert.equal(r.commenti.modo, 'riassunto');
  const letto = stato.richieste.map((o) => o.payload.messages[1].content).join('\n');
  assert.ok(letto.includes('Commento numero 5999 '), 'il più votato c\'è');
  assert.ok(!letto.includes('Commento numero 0 '), 'il meno votato no');
  const m = /Il riassunto copre (\d+) commenti, i più votati: gli altri (\d+) non li ha letti nessuno/.exec(r.commenti.nota);
  assert.ok(m, r.commenti.nota);
  assert.equal(Number(m[1]) + Number(m[2]), 6000);
  assert.equal(letto.match(/Commento numero \d+ /g).length, Number(m[1]), 'il numero detto è quello letto davvero');
});

test('un testo non riconosciuto più lungo del riassunto, o di un turno, dice dove si ferma', async () => {
  const riga = (i) => `riga ${i} ${'parola '.repeat(20)}`;
  const testo = Array.from({ length: 6000 }, (_, i) => riga(i)).join('\n');
  stato.copia = copia({ testo });
  const r = await T.leggiCommenti(BLOG);
  assert.match(r.commenti.nota, /Il riassunto copre i primi 720000 caratteri su \d+/);
  const letto = stato.richieste.map((o) => o.payload.messages[1].content).join('\n');
  assert.ok(letto.includes('riga 0 ') && !letto.includes('riga 5999 '));

  stato.modo = 'votati';
  const v = await T.leggiCommenti(BLOG);
  assert.equal(v.testo.length, T.TETTO_TESTO);
  assert.match(v.commenti.nota, new RegExp(`Qui sotto ci sono i primi ${T.TETTO_TESTO} caratteri su \\d+: dillo all'utente`));
});

// La scheda aperta sul video: `pagina(corpo)` risponde alle richieste fatte da lì, `caricati` sono i commenti a vista.
const schedaYoutube = ({ pagina, caricati = [] }) => ({
  isDestroyed: () => false, getURL: () => VIDEO,
  executeJavaScriptInIsolatedWorld: async (_mondo, [{ code }]) => (code.includes('SN_COMMENTI_PAGINA')
    ? { commenti: caricati, titolo: 'Il pane', totale: '60 commenti', dove: VIDEO } : pagina()),
});

test('se le richieste dalla pagina di YouTube falliscono si riprova senza gli accessi', async () => {
  stato.sito = youtubeCoiCommenti(tantiCommenti(50));
  let dallaPagina = 0;
  const r = await T.leggiCommenti(VIDEO, { wc: schedaYoutube({ pagina: () => { dallaPagina++; return { ok: false, stato: 403, testo: '' }; }, caricati: generici(3) }) });
  assert.ok(dallaPagina > 0, 'prima dalla pagina');
  assert.ok(stato.rete > 0, 'poi dalla rete');
  assert.equal(r.commenti.raccolti, 60);
  assert.equal(r.commenti.completo, true);
});

test('se YouTube rifiuta anche senza accessi restano i commenti già caricati, detti per quello che sono', async () => {
  const wc = schedaYoutube({ pagina: () => ({ ok: false, stato: 403, testo: '' }), caricati: generici(3) });
  const r = await T.leggiCommenti(VIDEO, { wc });
  assert.equal(r.ok, true);
  assert.equal(r.commenti.raccolti, 3);
  assert.equal(r.commenti.completo, false);
  assert.match(r.commenti.nota, /Non sono tutti: .*ho solo quelli già caricati nella scheda/);
  stato.sito = youtubeCoiCommenti(tantiCommenti(50));
  assert.equal((await T.leggiCommenti(VIDEO, { wc })).commenti.raccolti, 60, 'chi richiede riprova davvero');
});

test('un indirizzo che rimanda a un sito pericoloso, o che lo diventa a pagina aperta, non arriva al modello', async () => {
  const TRUFFA = 'https://truffa.esempio.test/';
  const giudica = (u) => (u.startsWith(TRUFFA) ? { level: 'pericoloso', message: 'truffa' } : null);
  stato.copia = () => copia({ commenti: generici(1500) })(TRUFFA);
  const rimando = await T.leggiCommenti(BLOG, { analizza: giudica });
  assert.deepEqual([rimando.ok, rimando.errore, rimando.motivo, rimando.testo], [false, 'pericoloso', 'truffa', '']);
  assert.equal(stato.richieste.length, 0, 'nemmeno al modello che riassume');

  // Un sito alla prima visita: il verdetto di rete arriva mentre la pagina si carica.
  let arrivato = false;
  const tardi = () => (arrivato ? { level: 'pericoloso', message: 'truffa' } : { level: 'sospetto', message: 'appena nato' });
  stato.copia = (u) => { arrivato = true; return copia({ commenti: generici(3) })(u); };
  const aperto = await T.leggiCommenti(BLOG, { analizza: tardi });
  assert.equal(aperto.errore, 'pericoloso');
  assert.equal(T._cache.size, 0);

  // Il verdetto arrivato dopo vale anche per quello che era da parte.
  arrivato = false;
  stato.copia = copia({ commenti: generici(3) });
  assert.equal((await T.leggiCommenti(BLOG, { analizza: tardi })).sospetto, 'appena nato');
  arrivato = true;
  assert.equal((await T.leggiCommenti(BLOG, { analizza: tardi })).errore, 'pericoloso');
  assert.equal(T._cache.size, 0);

  // Il sospetto si guarda dove si è arrivati, non solo dove si era chiesto.
  stato.copia = () => copia({ commenti: generici(3) })(TRUFFA);
  const dubbio = await T.leggiCommenti(BLOG, { analizza: (u) => (u.startsWith(TRUFFA) ? { level: 'sospetto', message: 'strano' } : null) });
  assert.equal(dubbio.sospetto, 'strano');
});

test('una scheda che non risponde non tiene ferma la raccolta, e «Ferma» chiude anche una copia che tace', async () => {
  const wc = { isDestroyed: () => false, executeJavaScriptInIsolatedWorld: () => new Promise(() => {}) };
  Object.assign(T._dip, { tempoScheda: 50, attesaStop: 30 });
  stato.copia = copia({ commenti: generici(4) });
  const inizio = Date.now();
  const r = await T.leggiCommenti(BLOG, { wc });
  assert.ok(Date.now() - inizio < 2000);
  assert.equal(r.commenti.raccolti, 4);
  assert.match(r.commenti.nota, /La scheda aperta su questa pagina non ha risposto/);

  T._cache.clear();
  stato.copia = () => new Promise(() => {});
  const ferma = new AbortController();
  setTimeout(() => ferma.abort(), 20);
  const f = await T.leggiCommenti(BLOG, { segnale: ferma.signal });
  assert.equal(f.errore, 'fermato');
  assert.match(f.dettaglio, /interrotta/);
  assert.equal(T._cache.size, 0);
});

test('il numero scritto dal sito fuori da YouTube: se ne mancano lo si dice, per poco no', async () => {
  stato.copia = copia({ commenti: generici(20), totale: '40 commenti' });
  const r = await T.leggiCommenti(BLOG);
  assert.equal(r.commenti.completo, false);
  assert.match(r.commenti.nota, /20 \(il sito ne dichiara 40\)\. Non sono tutti: ne mancano 20/);
  assert.doesNotMatch(r.commenti.nota, /ci sono tutti|non ne dava altri/);
  T._cache.clear();
  stato.copia = copia({ commenti: generici(100), totale: '102 commenti' });
  assert.equal((await T.leggiCommenti(BLOG)).commenti.completo, true, 'due cancellati che il sito conta ancora');
});

test('le altre pagine di commenti: solo dello stesso sito, una volta ognuna, e quelle non lette si dicono', async () => {
  const pag = (n) => `https://blog.esempio.test/ricetta/comment-page-${n}/`;
  const di = { [BLOG]: 1, [pag(2)]: 2, [pag(3)]: 3 };
  stato.copia = (u) => copia({
    commenti: [{ autore: 'a', testo: `parere della pagina ${di[u]}`, voti: '', quando: '', risposta: false }],
    pagine: [BLOG, pag(2), pag(3), 'https://altro.esempio.test/commenti', 'javascript:void(0)'],
  })(u);
  const r = await T.leggiCommenti(BLOG);
  assert.deepEqual(stato.aperte.map((a) => a.url).sort(), [BLOG, pag(2), pag(3)].sort());
  assert.equal(r.commenti.raccolti, 3);
  assert.equal(r.commenti.completo, true);

  T._cache.clear();
  const buona = stato.copia;
  stato.copia = (u) => (u === pag(3) ? { ok: false, errore: 'http', stato: 500 } : buona(u));
  assert.match((await T.leggiCommenti(BLOG)).commenti.nota, /Non sono tutti: 1 pagina di commenti non è stata letta/);
});

test('dove i commenti non si riconoscono la scheda aperta viene prima della copia senza accessi', async () => {
  const wc = { isDestroyed: () => false, executeJavaScriptInIsolatedWorld: async () => ({ commenti: [], pagina: { testo: 'Post\nio dico di no', lunghezza: 20 }, titolo: 'Post', dove: BLOG }) };
  stato.copia = copia({ testo: 'Accedi per continuare' });
  const r = await T.leggiCommenti(BLOG, { wc });
  assert.equal(r.testo, 'Post\nio dico di no\nAccedi per continuare');
  assert.equal(r.fonte, 'scheda');
  assert.match(r.commenti.nota, /la scheda dell'utente aveva già caricato/);
  T._cache.clear();
  stato.copia = () => ({ ok: false, errore: 'http', stato: 403 });
  const sola = await T.leggiCommenti(BLOG, { wc });
  assert.equal(sola.testo, 'Post\nio dico di no');
  assert.match(sola.commenti.nota, /403.*già caricato nella scheda/);
});

test('dove i commenti non si riconoscono arriva il testo scorso, detto per quello che è', async () => {
  stato.copia = copia({ testo: 'Post di anna\nRisposta di bruno: non è vero' });
  const r = await T.leggiCommenti(BLOG);
  assert.match(r.commenti.nota, /non ha riconosciuto commenti scritti come tali/);
  assert.match(r.testo, /Risposta di bruno/);
});

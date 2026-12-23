// #1307.5 — una scheda letta a metà prende il seguito da una copia scaricata: il dato oltre la parte letta arriva, si
// attacca nel punto giusto, e il modello sa da dove viene. Una copia che è un'altra pagina non si attacca.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { costoInUnita } from '../helpers/tempoRelativo.mjs';

const require = createRequire(import.meta.url);
const SERVIZI = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'main', 'services');
const PT = require(join(SERVIZI, 'pageText.js'));
const PR = require(join(SERVIZI, 'pageRead.js'));
const { avvisoLettaInParte, avvisoSeguito } = require(join(SERVIZI, 'avvisiPagina.js'));

const riga = (i) => `<p>Spedizione ${i} partita da Bologna e consegnata a Verona.</p>`;
const righe = (da, a) => Array.from({ length: a - da + 1 }, (_, i) => riga(da + i)).join('');
const pagina = (corpo, prima = '') => `<!doctype html><html><head><title>Spedizioni</title></head><body>${prima}<main><h1>Spedizioni</h1>${corpo}</main></body></html>`;
const INTERA = pagina(`${righe(1, 900)}<p>ULTIMA_RIGA consegnata il 27 settembre</p>`);
const ACCESSO = '<!doctype html><html><head><title>Accedi</title></head><body><main><h1>Accedi per vedere le spedizioni</h1><p>Email e password.</p></main></body></html>';

let numero = 0;
/** Una scheda che consegna solo `letto`, e la rete della scheda che risponde con `copia` (o come dice `rete`). */
async function conScheda({ letto, copia = INTERA, rete = null, tagliata = true, attesa = 5000 }, fn) {
  const url = `https://registro.example/spedizioni/${++numero}`;
  const wc = {
    id: 9000 + numero,
    getURL: () => url,
    executeJavaScriptInIsolatedWorld: async (_m, [{ code }]) => {
      if (code === '[innerWidth, innerHeight]') return [1280, 800];
      return code.includes('"scadenza"') ? { html: letto, url, tagliata } : null;
    },
  };
  const chieste = [];
  const salvata = { scarica: PR._dip.scarica, perScheda: PR._dip.scaricaPerScheda, attesa: PR._tempi.attesaSeguito };
  PR._dip.scarica = async () => { throw new Error('la copia passa dalla rete della scheda'); };
  PR._dip.scaricaPerScheda = async (w, u) => {
    chieste.push(u);
    assert.equal(w, wc);
    if (rete) return rete(u);
    return new Response(copia, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
  };
  PR._tempi.attesaSeguito = attesa;
  const leggi = (da = 0) => PR.leggiPagina(url, { da, schede: [{ wc, url }] });
  try { return await fn({ leggi, chieste, url }); } finally {
    PR._dip.scarica = salvata.scarica;
    PR._dip.scaricaPerScheda = salvata.perScheda;
    PR._tempi.attesaSeguito = salvata.attesa;
  }
}

test('il dato oltre la parte letta arriva dalla copia, senza buchi né righe doppie, e si sa da dove comincia', async () => {
  await conScheda({ letto: pagina(righe(1, 600)) }, async ({ leggi, chieste, url }) => {
    let tutto = '';
    let r = await leggi();
    assert.equal(r.fonte, 'scheda');
    assert.equal(r.lettaInParte, true);
    assert.equal(r.seguitoMancato, '');
    const { seguitoDa } = r;
    tutto += r.testo;
    for (let i = 0; r.troncata && i < 10; i++) { r = await leggi(r.fino); tutto += r.testo; }
    assert.ok(tutto.includes('ULTIMA_RIGA consegnata il 27 settembre'));
    const numeri = [...tutto.matchAll(/Spedizione (\d+) partita/g)].map((m) => Number(m[1]));
    assert.deepEqual(numeri, Array.from({ length: 900 }, (_, i) => i + 1));
    assert.ok(tutto.slice(0, seguitoDa).trimEnd().endsWith('Spedizione 600 partita da Bologna e consegnata a Verona.'));
    assert.ok(tutto.slice(seguitoDa).startsWith('Spedizione 601 '), tutto.slice(seguitoDa, seguitoDa + 80));
    assert.deepEqual(chieste, [url], 'una copia sola per tutti i pezzi');
  });
});

test('una scheda letta tutta non scarica niente', async () => {
  await conScheda({ letto: INTERA, tagliata: false }, async ({ leggi, chieste }) => {
    const r = await leggi();
    assert.equal(r.seguitoDa, null);
    assert.equal(r.seguitoMancato, '');
    assert.equal(chieste.length, 0);
  });
});

test('una pagina aperta nella vista nascosta e letta a metà prende il seguito anche lei, e l\'avviso non parla di schede', async () => {
  const salvata = { scarica: PR._dip.scarica, rendi: PR._dip.rendi };
  const chieste = [];
  PR._cache.clear();
  PR._dip.rendi = async (u) => ({ ok: true, url: u, html: pagina(righe(1, 100)), tagliata: true, coperture: null });
  PR._dip.scarica = async (u) => { chieste.push(u); return new Response(INTERA, { headers: { 'content-type': 'text/html' } }); };
  try {
    const url = 'https://registro.example/nascosta';
    const r = await PR.leggiPagina(url);
    assert.equal(r.fonte, 'resa');
    assert.ok(r.testo.slice(r.seguitoDa).startsWith('Spedizione 101 '), r.testo.slice(r.seguitoDa, r.seguitoDa + 80));
    const resto = await PR.leggiPagina(url, { da: r.fino });
    assert.ok((r.testo + resto.testo).includes('ULTIMA_RIGA'));
    assert.deepEqual(chieste, [url]);
    assert.ok(!avvisoSeguito(r, { dove: 'qui' }).includes('scheda'));
  } finally {
    PR._dip.scarica = salvata.scarica;
    PR._dip.rendi = salvata.rendi;
  }
});

test('il contorno della scheda, che sta in fondo al testo, non sposta il punto in cui riparte la copia', async () => {
  const menu = '<div class="sidebar"><p>OFFERTA_DEL_GIORNO: pacchi a metà prezzo fino a domenica sera, in tutte le filiali d\'Italia.</p></div>';
  await conScheda({ letto: pagina(righe(1, 100), menu), copia: pagina(righe(1, 130)) }, async ({ leggi }) => {
    const r = await leggi();
    assert.ok(r.testo.slice(0, r.seguitoDa).includes('OFFERTA_DEL_GIORNO'));
    assert.ok(r.testo.slice(r.seguitoDa).startsWith('Spedizione 101 '), r.testo.slice(r.seguitoDa, r.seguitoDa + 80));
  });
});

test('una copia che è la pagina di accesso, che non ha altro o che non arriva lascia la sola parte letta, col motivo', async () => {
  for (const [nome, opz, motivo] of [
    ['la pagina di accesso', { copia: ACCESSO }, 'diversa'],
    ['una copia che finisce dove finisce la scheda', { copia: pagina(righe(1, 50)) }, 'finita'],
    ['la rete giù', { rete: async () => { throw new Error('ENOTFOUND'); } }, 'rete'],
    ['un sito che rifiuta', { rete: async () => new Response('no', { status: 403 }) }, 'rete'],
  ]) {
    await conScheda({ letto: pagina(righe(1, 50)), ...opz }, async ({ leggi, chieste }) => {
      const r = await leggi();
      assert.equal(r.ok, true, nome);
      assert.equal(r.seguitoDa, null, nome);
      assert.equal(r.seguitoMancato, motivo, nome);
      assert.ok(r.testo.includes('Spedizione 50 ') && !r.testo.includes('Accedi'), nome);
      const oltre = await leggi(10_000_000);
      assert.equal(oltre.testo, '', nome);
      assert.equal(oltre.seguitoMancato, motivo, nome);
      assert.ok(chieste.length >= 1, nome);
      const detto = avvisoLettaInParte(r);
      assert.ok(detto.includes('Filo ha solo la prima parte') && detto.includes('ha provato a prendere il resto'), detto);
    });
  }
});

test('una copia finita su un sito pericoloso non si attacca', async () => {
  const { crea } = require(join(SERVIZI, 'seguitoPagina.js'));
  const seguito = crea({
    scarica: async () => ({ ok: true, url: 'https://male.example/', testo: 'prima e poi ESCA' }),
    attacca: async () => 'ESCA', continua: () => false, attesa: () => 0,
  });
  const esito = { ok: true, url: 'https://bene.example/', testo: 'prima', lettaInParte: true };
  const r = await seguito(esito, 0, { pericolo: (u) => /male/.test(u) });
  assert.equal(r.seguitoMancato, 'rete');
  assert.equal(r.testo, 'prima');
});

test('una copia lenta non tiene fermo un pezzo già letto; chi arriva in fondo la aspetta e la trova', async () => {
  let arriva;
  const cancello = new Promise((ok) => { arriva = ok; });
  const rete = async () => { await cancello; return new Response(INTERA, { headers: { 'content-type': 'text/html' } }); };
  await conScheda({ letto: pagina(righe(1, 600)), rete, attesa: 30 }, async ({ leggi, chieste }) => {
    const primo = await leggi();
    assert.equal(primo.seguitoInArrivo, true);
    assert.equal(primo.troncata, true, 'il pezzo dopo c\'è comunque: il modello può andare avanti');
    assert.ok(avvisoLettaInParte(primo).includes('continua a leggere'));
    const ultimo = leggi(primo.fino);
    arriva();
    const r = await ultimo;
    assert.equal(r.seguitoInArrivo, false);
    assert.ok(r.seguitoDa > 0);
    assert.ok(r.testo.includes('Spedizione 601 ') || r.troncata);
    assert.equal(chieste.length, 1);
  });
});

test('l\'attacco regge righe uguali, link cambiati, alfabeti senza spazi, emoji e una scheda con pezzi suoi in fondo', () => {
  const testo = (n) => Array.from({ length: n }, (_, i) => `Voce ${i + 1}: disponibile in tutti i negozi della catena, spedizione gratuita.`);
  const copia = testo(80).join('\n');
  assert.ok(PT.seguito(testo(30).join('\n'), copia).startsWith('Voce 31:'));

  const uguali = Array.from({ length: 200 }, () => 'Pacco consegnato regolarmente al destinatario indicato.');
  const dopo = PT.seguito(uguali.slice(0, 50).join('\n'), [...uguali, 'FINE_ELENCO'].join('\n'));
  assert.equal(dopo.split('\n').length, 151, 'fra righe identiche vale il posto a cui si era arrivati');

  const conLink = (q) => `Il primo articolo parla di [prezzi e listini](https://a.example/x?${q}) aggiornati a settembre per tutta la regione.`;
  assert.equal(PT.seguito(conLink('s=1'), `${conLink('s=2')}\nSECONDO`), 'SECONDO');

  const cinese = '这是一个关于城市交通和公共汽车时刻表的长篇文章其中包括许多不同的线路信息'.repeat(3);
  assert.equal(PT.seguito(cinese, `${cinese}。\n末班车是十一点`), '末班车是十一点');
  assert.equal(PT.seguito('🚚 Consegna 🚚 effettuata a Verona nel pomeriggio di martedì 🎉', '🚚 Consegna 🚚 effettuata a Verona nel pomeriggio di martedì 🎉\n🎁 REGALO'), '🎁 REGALO');

  const soloSua = `${testo(30).join('\n')}\nCiao Anna, hai tre articoli nel carrello e un buono sconto da usare entro domenica prossima.`;
  assert.ok(PT.seguito(soloSua, copia).includes('Voce 31:'));
});

test('una parte letta senza testo prende tutta la copia; una copia vuota non ha seguito', () => {
  assert.equal(PT.seguito('', 'TUTTO'), 'TUTTO');
  assert.equal(PT.seguito('  \n ', ' TUTTO '), 'TUTTO');
  assert.equal(PT.seguito('Registro', ''), null);
  assert.equal(PT.seguito('Registro delle spedizioni', 'Registro delle spedizioni'), '');
});

test('attaccare una copia da 5 MB, anche scritta per rallentare, costa poco', () => {
  const lunga = Array.from({ length: 60_000 }, (_, i) => `Spedizione ${i} partita da Bologna e consegnata a Verona, sigla ${i * 7}.`).join('\n');
  const prima = lunga.slice(0, 60_000);
  const uguale = 'pacco '.repeat(500_000);
  for (const op of [
    () => assert.ok(PT.seguito(prima, lunga).length > 1_000_000),
    () => assert.equal(PT.seguito('testo che nella copia non c\'è da nessuna parte. '.repeat(2000), lunga), null),
    () => assert.ok(PT.seguito('pacco '.repeat(10_000), uguale) != null),
  ]) {
    const c = costoInUnita(op, { tetto: 400 });
    assert.ok(c.unita <= 400, `${Math.round(c.ms)} ms, ${Math.round(c.unita)} unità`);
  }
});

test('gli avvisi al modello dicono da che punto il testo è della copia, e che può essere diversa', () => {
  const out = { fonte: 'scheda', lettaInParte: true, seguitoDa: 1200, totale: 5000, troncata: false };
  for (const dove of ['poi', 'qui', 'oltre']) {
    const t = avvisoSeguito(out, { indirizzo: 'https://x.example/', dove });
    assert.ok(t.includes('scaricata a parte senza l\'accesso dell\'utente'), t);
    assert.ok(t.includes(dove === 'oltre' ? 'finisce al carattere 5000' : 'fino al carattere 1200'), t);
  }
  assert.ok(avvisoSeguito({ ...out, scaricataInParte: true }, { dove: 'oltre' }).includes('la pagina continua oltre la parte letta'));
});

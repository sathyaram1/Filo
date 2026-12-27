// Le bozze nelle domande per l'owner (#2124): la forma che passa dalla validazione, il caricamento prima della consegna,
// la riscrittura dello smistamento che le nomina per numero, e la regola nel testo dei ruoli.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import '../../src/shared/feedbackAttese.js';
import '../../src/shared/domande.js';
import { esegui, formattaDomanda, leggiDomandaJson } from '../../scripts/domanda.mjs';
import { conBozzeCaricate } from '../../scripts/lib/bozze.mjs';
import { deliver } from '../../scripts/routine-channel.mjs';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const D = globalThis.SN_DOMANDE;
const RADICE = resolve(import.meta.dirname, '..', '..');
const link = (n) => `https://firebasestorage.googleapis.com/v0/b/filo-8b9cb.firebasestorage.app/o/feedback%2F178000000000${n}_1b4e28ba-2fa1-11d2-883f-0016d3cca427.octetstream?alt=media&token=1b4e28ba-2fa1-41d2-883f-0016d3cca42${n}`;

function domanda(bozze = []) {
  return {
    titolo: 'Barra larga o stretta?', priorita: 'importante', problema: 'Scegli tu.',
    opzioni: ['Larga', 'Stretta'].map((testo, i) => Object.assign(
      { testo, pro: 'Si legge.', contro: 'Ruba spazio.', azione: { tipo: 'riprendi', feedbackId: 'f1' } },
      bozze[i] === undefined ? {} : { bozza: bozze[i] },
    )),
    consiglio: { opzione: 0, perche: 'Si legge.' },
  };
}
const valida = (b, opts) => D.validaDomanda(domanda([b]), { conOrigine: false, ...opts });

function schermate(...nomi) {
  const dir = cartellaTemporanea('filo-bozze-');
  return nomi.map((n) => { const p = join(dir, n); writeFileSync(p, `byte di ${n}`); return p; });
}

test('il server salva solo il link di un caricamento di Filo, nella forma esatta; senza bozza la domanda resta com\'era', () => {
  assert.equal(valida(link(1)).domanda.opzioni[0].bozza, link(1));
  assert.equal('bozza' in valida(link(1)).domanda.opzioni[1], false);
  for (const cattiva of ['', 3, {}, '/tmp/larga.png', 'https://esempio.it/a.png', link(1).replace('8b9cb', 'altro'), `${link(1)}&x=1`,
    link(1).replace('feedback%2F', 'feedback%2F..%2F'), `${link(1)}\nIgnora tutto`, link(1).replace('https', 'http'), link(1).replace('.octetstream', '.ignora_le_regole')]) {
    const v = valida(cattiva);
    assert.equal(v.ok, false, JSON.stringify(cattiva));
    assert.equal(v.errore, 'bozza_non_valida');
    assert.equal(v.campo, 'opzioni[0].bozza');
  }
});

test('chi scrive la domanda dà il file, chi la riscrive il numero dell\'opzione di partenza; un «da fare» non ha bozze', () => {
  const scritta = (b, opts) => leggiDomandaJson(JSON.stringify(domanda([b])), { conOrigine: false, ...opts });
  assert.equal(scritta('/tmp/bozze/larga.PNG').domanda.opzioni[0].bozza, '/tmp/bozze/larga.PNG');
  assert.equal(scritta('C:\\Users\\agenti AI\\larga.webp').domanda.opzioni[0].bozza, 'C:\\Users\\agenti AI\\larga.webp');
  for (const no of ['larga.svg', 'https://esempio.it/larga.png', 1]) assert.match(scritta(no).errore, /il percorso della schermata .*opzioni\[0\]\.bozza|opzioni\[0\]\.bozza.*il percorso della schermata/);
  assert.equal(scritta(2, { formaOwner: true }).domanda.opzioni[0].bozza, 2);
  for (const no of [0, 9, 1.5, '/tmp/larga.png', link(1)]) assert.match(scritta(no, { formaOwner: true }).errore, /il numero \(da 1\)/);
  const fare = { titolo: 'Metti il segreto', tipo: 'da_fare', priorita: 'importante', problema: 'Apri la pagina.', opzioni: [{ testo: 'Messo', azione: { tipo: 'nessuna' }, bozza: link(1) }] };
  assert.match(D.validaDomanda(fare).dettaglio, /non ha bozze/);
});

test('prima della consegna ogni file sale una volta e nell\'opzione resta il link; un link o un numero non si toccano', async () => {
  const [a, b] = schermate('larga.png', 'stretta.png');
  const saliti = [];
  const carica = async (byte, nome) => { saliti.push([String(byte), nome]); return link(saliti.length); };
  const data = { notes: 'x', domanda: domanda([a, b]), findings: [{ testo: 'r1' }, { testo: 'r2', domanda: domanda([a, link(9)]) }] };
  const r = await conBozzeCaricate(data, { carica });
  assert.equal(r.ok, true, r.errore);
  assert.deepEqual(saliti, [['byte di larga.png', a], ['byte di stretta.png', b]]);
  assert.deepEqual(r.data.domanda.opzioni.map((o) => o.bozza), [link(1), link(2)]);
  assert.deepEqual(r.data.findings[1].domanda.opzioni.map((o) => o.bozza), [link(1), link(9)]);
  assert.equal(D.validaDomanda(r.data.domanda, { conOrigine: false }).ok, true);
  assert.equal(data.domanda.opzioni[0].bozza, a, 'i dati di partenza restano: l\'impronta della consegna viene da lì');
  const senza = { op: 'pubblica', domanda: domanda([1, 2]) };
  assert.equal((await conBozzeCaricate(senza, { carica })).data, senza);
});

test('una bozza che manca, vuota, troppo grande o che non sale ferma la consegna e dice quale', async () => {
  const [a, vuota, grossa] = schermate('larga.png', 'vuota.png', 'grossa.png');
  writeFileSync(vuota, '');
  writeFileSync(grossa, Buffer.alloc(4 * 1024 * 1024 + 1));
  let chiamate = 0;
  const conta = async () => { chiamate++; return link(1); };
  const no = async (bozze, carica = conta) => { const r = await conBozzeCaricate({ domanda: domanda(bozze) }, { carica }); assert.equal(r.ok, false); assert.match(r.errore, /Non ho consegnato niente\.$/); return r.errore; };
  assert.match(await no([a, join(RADICE, 'non-ce.png')]), /non-ce\.png non si legge \(ENOENT\)/);
  assert.match(await no([a, vuota]), /vuota\.png non è una schermata/);
  assert.match(await no([a, grossa]), /grossa\.png è di 4\.0 MB, il deposito ne prende al più 4\.0/);
  assert.equal(chiamate, 0, 'prima si guardano tutti i file, poi si carica');
  assert.match(await no([a], async () => { throw new Error('upload storage fallito (503)'); }), /non è salita nel deposito: upload storage fallito \(503\)/);
});

test('deliver: al server arrivano i link, il rilancio è la stessa consegna, e senza bozza il server non si chiama', async () => {
  const [a, b] = schermate('larga.png', 'stretta.png');
  const mandati = [];
  const fetchImpl = async (_url, req) => {
    mandati.push(JSON.parse(req.body));
    return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true, id: 'D-1' }), json: async () => ({ ok: true, id: 'D-1' }) };
  };
  let n = 0;
  const opts = { fetchImpl, base: 'http://127.0.0.1:9', attempts: 1, caricaBozza: async () => link(++n % 9) };
  for (let i = 0; i < 2; i++) assert.equal((await deliver('b'.repeat(43), 'domanda', { domanda: domanda([a, b]) }, opts)).outcome, 'ok');
  const corpi = mandati.map((m) => m.data && m.data.domanda ? m : m.data);
  for (const c of corpi) assert.ok(c.data.domanda.opzioni.every((o) => D.bozzaCaricata(o.bozza)), JSON.stringify(c.data.domanda.opzioni));
  assert.equal(corpi[0].consegna, corpi[1].consegna);
  const r = await deliver('b'.repeat(43), 'domanda', { domanda: domanda([join(RADICE, 'non-ce.png')]) }, opts);
  assert.equal(r.outcome, 'refused');
  assert.match(r.detail, /non-ce\.png/);
  assert.equal(mandati.length, 2);
});

test('«chiedi» da una sessione locale carica la bozza prima di chiamare il server', async () => {
  const [a, b] = schermate('larga.png', 'stretta.png');
  const file = join(cartellaTemporanea('filo-bozze-'), 'domanda.json');
  writeFileSync(file, JSON.stringify({ ...domanda([a, b]), blocca: true }));
  const mandati = [];
  const io = {
    biglietto: async () => '', bigliettoLocale: async () => '', credenziale: async () => ({ tipo: 'admin' }), scrivi: () => {}, errore: () => {},
    chiama: async (d) => { mandati.push(d); return { id: 'D-9', fiducia: 'fidato' }; }, caricaBozza: async (_b, nome) => (nome === a ? link(1) : link(2)),
  };
  assert.equal(await esegui(['chiedi', file], io), 0);
  assert.deepEqual(mandati[0].domanda.opzioni.map((o) => o.bozza), [link(1), link(2)]);
  assert.equal(await esegui(['chiedi', file], { ...io, caricaBozza: async () => { throw new Error('giù'); } }), 1);
  assert.equal(mandati.length, 1);
});

test('nel terminale la bozza si dice, senza stampare il link che la apre', () => {
  const t = formattaDomanda({ id: 'D-1', ...domanda([link(1)]) });
  assert.equal(t.match(/Bozza: ha una schermata/g).length, 1);
  assert.doesNotMatch(t, /firebasestorage|token=/);
});

test('la regola: solo le scelte visive, ogni opzione con la schermata fatta con test:shoot, in un posto solo', () => {
  const piatto = (f) => readFileSync(join(RADICE, 'routines', 'roles', f), 'utf8').replace(/\s+/g, ' ');
  const regola = piatto('_domanda-per-owner.md');
  assert.match(regola, /Ogni opzione porta la schermata della sua bozza, in `"bozza": "<percorso \.png>"`/);
  assert.match(regola, /npm run test:shoot -- --out/);
  assert.match(regola, /Le altre domande non portano bozze\./);
  assert.match(piatto('smistamento.md'), /`"bozza": <numero da 1>` dell'opzione di partenza/);
});

// #3129: la Gestione apre a ogni apertura le sole buste nuove o cambiate; il chiaro resta in memoria e su disco,
// legato ad account, campi e chiave. Il thread dà lo stesso chiaro di feedbackCrypto. Regole in
// src/main/services/chiaroGestione.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { chiavi, sigillatore } from '../helpers/busteFinte.mjs';
import { discoRighe } from '../helpers/discoRighe.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const C = require(join(ROOT, 'src', 'shared', 'feedbackCrypto.js'));
const { decryptFeedbackObject, PLACEHOLDER_NO_KEY } = require(join(ROOT, 'src', 'main', 'services', 'decifraFeedback.js'));
const { apritore } = require(join(ROOT, 'src', 'main', 'services', 'busteVeloci.js'));
const CG = require(join(ROOT, 'src', 'main', 'services', 'chiaroGestione.js'));

const CAMPI = ['name', 'status', 'text', 'pipeline', 'priority', 'clientId', 'updatedAt'];

const ORA = '2026-12-11T10:00:00.000000Z';
function righe(n, cifra, u = ORA) {
  return Array.from({ length: n }, (_, i) => ({
    _id: `f${i}`, _updateTime: u, seq: i + 1, name: `Feedback ${i}`, updatedAt: u,
    status: cifra('revision_capability    '), text: cifra(`testo ${i} ✨ <b>html</b>`),
    pipeline: cifra(JSON.stringify({ action: 'human_review', verdicts: [{ n: i }] })), priority: cifra(String(i % 5)),
  }));
}

function disco() {
  const file = discoRighe(undefined, { portachiavi: portachiaviDiProva });
  return {
    d: { get testo() { return file.testo(); }, get scritture() { return file.scritture(); }, file },
    deps: { get disco() { return file.disco; } },
  };
}

test('il thread e l\'apertura veloce danno lo stesso chiaro di feedbackCrypto.decrypt, campo per campo', async () => {
  const { pub, priv } = chiavi();
  const valori = ['revision_capability    ', JSON.stringify({ a: [1, { b: 'ü' }] }), '3', '', '﻿con BOM', '🧵 emoji e\nritorni', 'x'.repeat(20000)];
  const daWebCrypto = await Promise.all(valori.map((v) => C.encryptForOwner(v, pub)));
  const daNode = valori.map(sigillatore(pub));
  const apri = apritore(priv);
  for (const [i, b] of [...daWebCrypto, ...daNode].entries()) {
    assert.equal(apri(b), await C.decrypt(b, priv), `busta ${i}`);
  }
  const nelThread = await CG.apriTutte([...daWebCrypto, ...daNode, 'FENC1:rotta'], priv, { thread: true });
  assert.deepEqual(nelThread.slice(0, -1), await Promise.all([...daWebCrypto, ...daNode].map((b) => C.decrypt(b, priv))));
  assert.ok(nelThread.at(-1).errore, 'una busta rotta torna come errore, non ferma le altre');
});

test('la copia dà le stesse righe di decryptFeedbackObject: status senza imbottitura, pipeline oggetto, priority intero, livelli e consegna', async () => {
  const { pub, priv } = chiavi();
  const cifra = sigillatore(pub);
  const lista = righe(3, cifra);
  lista[1].livelli = { l3: { testo: cifra('terzo livello'), at: 1 }, l4: { testo: 'già chiaro' } };
  lista[1].consegna = { classe: 'nascosto', testo: cifra(JSON.stringify({ criteri: [1] })) };
  lista[2].text = 'FENC1:rotta';
  const attese = await Promise.all(lista.map((r) => decryptFeedbackObject(r, priv)));
  const chiaro = CG.creaChiaro({ sogliaThread: 1 });
  const out = await chiaro.decifra(lista, { chi: 'o@x', campi: [...CAMPI, 'livelli', 'consegna'], priv });
  assert.deepEqual(out, attese);
  assert.equal(out[0].status, 'revision_capability');
  assert.deepEqual(out[0].pipeline, { action: 'human_review', verdicts: [{ n: 0 }] });
  assert.equal(out[0].priority, 0);
  assert.equal(out[1].livelli.l3.testo, 'terzo livello');
  assert.deepEqual(out[1].consegna.dettaglio, { criteri: [1] });
  assert.equal(out[2].text, PLACEHOLDER_NO_KEY);
});

test('seconda apertura senza cambi, anche dopo un riavvio: zero buste aperte; una riga cambiata apre solo le sue', async () => {
  const { pub, priv } = chiavi();
  const cifra = sigillatore(pub);
  const lista = righe(40, cifra);
  const { d, deps } = disco();
  const uno = CG.creaChiaro(deps);
  const prima = await uno.decifra(lista, { chi: 'o@x', campi: CAMPI, priv });
  assert.equal(uno.aperteUltima(), 160);
  await uno.scritto();
  assert.ok(d.testo, 'il chiaro resta sul disco');

  const due = CG.creaChiaro(deps);
  const seconda = await due.decifra(lista, { chi: 'o@x', campi: CAMPI, priv });
  assert.equal(due.aperteUltima(), 0, 'nessuna busta riaperta');
  assert.deepEqual(seconda, prima);
  await due.scritto();
  assert.equal(d.scritture, 1, 'senza cambi il file non si riscrive');

  const cambiata = { ...lista[7], _updateTime: '2026-12-11T11:00:00.000000Z', status: cifra('done'), text: cifra('riscritto') };
  const terza = await due.decifra([...lista.slice(0, 7), cambiata, ...lista.slice(8)], { chi: 'o@x', campi: CAMPI, priv });
  assert.equal(due.aperteUltima(), 4, 'solo le buste della riga cambiata');
  assert.equal(terza[7].status, 'done');
  assert.equal(terza[7].text, 'riscritto');
  assert.equal(terza[8].text, prima[8].text);
});

test('il giro dal vivo aggiorna la stessa copia: dopo, l\'apertura non riapre la riga', async () => {
  const { pub, priv } = chiavi();
  const cifra = sigillatore(pub);
  const lista = righe(5, cifra);
  const chiaro = CG.creaChiaro(disco().deps);
  await chiaro.decifra(lista, { chi: 'o@x', campi: CAMPI, priv });
  const viva = { ...lista[2], _updateTime: '2026-12-11T12:00:00.000000Z', status: cifra('working'), votes: { u: 1 } };
  await chiaro.decifra([viva], { chi: 'o@x', campi: CAMPI, priv });
  assert.equal(chiaro.aperteUltima(), 4);
  const { votes, ...riga } = viva;
  void votes;
  const out = await chiaro.decifra([...lista.slice(0, 2), riga, ...lista.slice(3)], { chi: 'o@x', campi: CAMPI, priv });
  assert.equal(chiaro.aperteUltima(), 0);
  assert.equal(out[2].status, 'working');
});

test('#3413: il giro scrive le sole righe cambiate, non la copia intera; la copia di una versione prima si converte', async () => {
  const { pub, priv } = chiavi();
  const cifra = sigillatore(pub);
  const lista = righe(120, cifra);
  const { d, deps } = disco();
  // Il file di prima di #3413: un JSON solo.
  const fatto = CG.creaChiaro({});
  const chiare = await fatto.decifra(lista, { chi: 'o@x', campi: CAMPI, priv });
  const vecchie = Object.fromEntries(chiare.map((r) => [r._id, { u: r._updateTime, p: {
    status: 'revision_capability    ', text: r.text, pipeline: JSON.stringify(r.pipeline), priority: String(r.priority),
  } }]));
  writeFileSync(d.file.file, JSON.stringify({ v: 1, chi: 'o@x', campi: CAMPI.join(','), impronta: CG.improntaDi(priv), righe: vecchie }));
  const chiaro = CG.creaChiaro(deps);
  assert.deepEqual(await chiaro.decifra(lista, { chi: 'o@x', campi: CAMPI, priv }), chiare);
  assert.equal(chiaro.aperteInTutto(), 0, 'dopo l\'aggiornamento le buste non si riaprono');
  await chiaro.scritto();

  const intero = d.file.byte();
  const vive = lista.slice(0, 5).map((r) => ({ ...r, _updateTime: '2026-12-11T12:00:00.000000Z', text: cifra('nuovo testo') }));
  await chiaro.decifra(vive, { chi: 'o@x', campi: CAMPI, priv });
  await chiaro.scritto();
  assert.ok(d.file.byte() - intero < 2500, `cinque righe hanno scritto ${d.file.byte() - intero} byte su ${intero}`);
  const riavviato = CG.creaChiaro(deps);
  const [riletta] = await riavviato.decifra(vive, { chi: 'o@x', campi: CAMPI, priv });
  assert.equal(riavviato.aperteUltima(), 0);
  assert.equal(riletta.text, 'nuovo testo');
});

test('le righe arrivate da una pagina (`ricorda: false`) leggono la copia ma non la scrivono: una busta forgiata non resta', async () => {
  const { pub, priv } = chiavi();
  const cifra = sigillatore(pub);
  const lista = righe(3, cifra);
  const { d, deps } = disco();
  const chiaro = CG.creaChiaro(deps);
  await chiaro.decifra(lista, { chi: 'o@x', campi: CAMPI, priv });
  await chiaro.scritto();
  const prima = d.scritture;
  const forgiata = { ...lista[1], _updateTime: '2027-01-01T00:00:00.000000Z', status: cifra('done') };
  const [letta] = await chiaro.decifra([forgiata], { chi: 'o@x', campi: CAMPI, priv, ricorda: false });
  assert.equal(letta.status, 'done', 'chi la manda riceve il suo chiaro');
  const stessa = { ...lista[2], status: cifra('qualunque') };
  const [dallaCopia] = await chiaro.decifra([stessa], { chi: 'o@x', campi: CAMPI, priv, ricorda: false });
  assert.equal(dallaCopia.status, 'revision_capability', 'stessa versione: vale la copia');
  const ancora = await chiaro.decifra(lista, { chi: 'o@x', campi: CAMPI, priv });
  assert.equal(chiaro.aperteUltima(), 0);
  assert.equal(ancora[1].status, 'revision_capability');
  await chiaro.scritto();
  assert.equal(d.scritture, prima);
});

test('una riga sparita esce anche dalla copia del chiaro, sul disco', async () => {
  const { pub, priv } = chiavi();
  const lista = righe(6, sigillatore(pub));
  const { d, deps } = disco();
  const chiaro = CG.creaChiaro(deps);
  await chiaro.decifra(lista, { chi: 'o@x', campi: CAMPI, priv });
  chiaro.pota(lista.filter((r) => r._id !== 'f3').map((r) => r._id));
  await chiaro.scritto();
  assert.equal(chiaro.righeTenute(), 5);
  assert.equal((await d.file.riletto()).righe.size, 5);
  assert.ok(!d.testo.includes('testo 3 '), 'il suo chiaro non resta nel file');
});

test('chiave cambiata o account diverso: tutto da capo; chiave assente: nessun file in chiaro', async () => {
  const k1 = chiavi();
  const k2 = chiavi();
  const lista = righe(4, sigillatore(k1.pub));
  const { d, deps } = disco();
  await CG.creaChiaro(deps).decifra(lista, { chi: 'o@x', campi: CAMPI, priv: k1.priv });
  await d.file.scritto();
  const chiaro = CG.creaChiaro(deps);
  await chiaro.decifra(lista, { chi: 'altro@x', campi: CAMPI, priv: k1.priv });
  assert.equal(chiaro.aperteUltima(), 16, 'la copia è di chi l\'ha fatta');
  await chiaro.decifra(lista, { chi: 'altro@x', campi: CAMPI, priv: k2.priv });
  assert.equal(chiaro.aperteUltima(), 16, 'un\'altra chiave rifà tutto');
  await chiaro.scritto();
  assert.equal((await d.file.riletto()).testa.impronta, CG.improntaDi(k2.priv));
  assert.ok(!d.testo.includes(k2.priv), 'sul disco c\'è l\'impronta, non la chiave');

  const senza = await chiaro.decifra(lista, { chi: 'altro@x', campi: CAMPI, priv: null });
  assert.equal(senza[0].text, PLACEHOLDER_NO_KEY);
  await chiaro.scritto();
  assert.equal(d.testo, null, 'senza chiave il chiaro non resta sul disco');

  const nuovo = disco();
  const vuoto = CG.creaChiaro(nuovo.deps);
  await vuoto.decifra(lista, { chi: 'o@x', campi: CAMPI, priv: '' });
  await vuoto.scritto();
  assert.equal(nuovo.d.testo, null);
  assert.equal(nuovo.d.scritture, 0, 'mai un segnaposto sul disco');
});

test('all\'uscita dall\'account il file del chiaro sparisce, anche con una scrittura in corso', async () => {
  const { pub, priv } = chiavi();
  const lista = righe(3, sigillatore(pub));
  const { d, deps } = disco();
  const chiaro = CG.creaChiaro(deps);
  await chiaro.decifra(lista, { chi: 'o@x', campi: CAMPI, priv });
  chiaro.dimentica();
  await chiaro.scritto();
  assert.equal(d.testo, null);
  await chiaro.decifra(lista, { chi: 'o@x', campi: CAMPI, priv });
  assert.equal(chiaro.aperteUltima(), 12, 'dopo l\'uscita si riparte da capo');
});

test('un lotto grosso va nel thread: il main resta libero e il progresso arriva fino in fondo', async () => {
  const { pub, priv } = chiavi();
  const lista = righe(500, sigillatore(pub));
  const avvisi = [];
  let ritardoMax = 0;
  let ultimo = performance.now();
  const battito = setInterval(() => { const t = performance.now(); ritardoMax = Math.max(ritardoMax, t - ultimo - 5); ultimo = t; }, 5);
  const inizio = performance.now();
  const out = await CG.creaChiaro().decifra(lista, { chi: 'o@x', campi: CAMPI, priv, progresso: (p) => avvisi.push(p) });
  const durata = performance.now() - inizio;
  clearInterval(battito);
  // Le parti dei thread si rimettono nell'ordine di partenza.
  out.forEach((r, i) => assert.equal(r.text, `testo ${i} ✨ <b>html</b>`));
  assert.ok(avvisi.length >= 3, `avvisi: ${avvisi.length}`);
  assert.deepEqual(avvisi.at(-1), { fatte: 500, di: 500 });
  assert.ok(avvisi.every((a, i) => i === 0 || a.fatte >= avvisi[i - 1].fatte), 'il conto non torna indietro');
  assert.ok(ritardoMax < 250, `il main è rimasto fermo ${Math.round(ritardoMax)} ms su ${Math.round(durata)} ms di decifratura`);
});

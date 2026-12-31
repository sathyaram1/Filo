// #2406 — l'elenco dell'app Volume e i nomi detti a parole (src/main/services/audioElenco.js).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const E = createRequire(import.meta.url)('../../src/main/services/audioElenco.js');

const sessione = (id, extra = {}) => ({ pid: 10, id, nome: '', volume: 70, muto: false, attivo: true, uscita: 'u1', fissata: null, flussi: [], ...extra });
const scheda = (id, nome, extra = {}) => ({ id: `scheda:${id}`, nome, sito: 'youtube', volume: 100, muto: false, attivo: true, regolabile: true, uscita: null, portabile: true, ...extra });
const nomi = (righe) => righe.map((r) => r.nome);

test('programmi e schede insieme: chi suona sopra, chi è in pausa sotto, le sessioni di Filo mai come programma', () => {
  const r = E.costruisci({
    lettura: { porta: true, sessioni: [sessione('vlc', { attivo: false, nome: 'VLC media player' }), sessione('spotify', { pid: 11, nome: 'Spotify' }), sessione('filo', { pid: 99 })] },
    schede: [scheda('a', 'Lofi radio'), scheda('b', 'Intervista', { attivo: false })], propri: new Set([99]),
  });
  assert.deepEqual(nomi(r.programmi), ['Spotify', 'Lofi radio', 'VLC media player', 'Intervista']);
  assert.deepEqual(r.programmi.map((p) => p.tipo), ['programma', 'scheda', 'programma', 'scheda']);
  assert.equal(r.programmi[0].portabile, true);
});

test('chi suona non cambia posto a ogni lettura, e uno nuovo entra in fondo agli attivi', () => {
  const arrivi = new Map();
  const leggi = (...ids) => nomi(E.costruisci({ arrivi, lettura: { sessioni: ids.map((id) => sessione(id)) } }).programmi);
  assert.deepEqual(leggi('spotify', 'vlc'), ['Spotify', 'Vlc']);
  assert.deepEqual(leggi('chrome', 'vlc', 'spotify'), ['Spotify', 'Vlc', 'Chrome']);
  assert.deepEqual(leggi('chrome', 'spotify'), ['Spotify', 'Chrome']);
  assert.deepEqual(leggi('vlc', 'chrome', 'spotify'), ['Spotify', 'Chrome', 'Vlc'], 'chi se ne va perde il posto');
});

test('più sessioni di un programma sono una riga: il volume di quella che suona, muta solo se lo sono tutte', () => {
  const [p, ...altri] = E.costruisci({ lettura: { sessioni: [sessione('chrome', { attivo: false, volume: 10, muto: true, flussi: [1] }), sessione('chrome', { volume: 60, flussi: [2] })] } }).programmi;
  assert.equal(altri.length, 0);
  assert.deepEqual([p.volume, p.muto, p.attivo, p.flussi], [60, false, true, [1, 2]]);
});

test('i suoni di Windows hanno un nome leggibile e non si spostano; senza volume letto la riga non si regola', () => {
  const r = E.costruisci({ lettura: { porta: true, sessioni: [sessione('#sistema'), sessione('x', { volume: null })] } }).programmi;
  assert.deepEqual([r[0].nome, r[0].portabile], ['Suoni di sistema', false]);
  assert.deepEqual([r[1].volume, r[1].regolabile], [null, false]);
});

const USCITE = [
  { id: 'u1', nome: 'Altoparlanti (Realtek)', breve: 'Altoparlanti', icona: 'casse', attuale: true },
  { id: 'u2', nome: 'Cuffie (WH-1000XM4 Stereo)', breve: 'Cuffie', icona: 'cuffie', bluetooth: true, indirizzo: 'acbf71001122' },
  { id: 'u3', nome: 'Cuffie (WH-1000XM4 Hands-Free AG Audio)', breve: 'Cuffie', icona: 'cuffie', bluetooth: true, indirizzo: 'acbf71001122' },
  { id: 'u4', nome: 'LG HDR 4K (NVIDIA)', breve: 'LG HDR 4K', icona: 'schermo' },
];
const VICINI = [{ indirizzo: 'AC:BF:71:00:11:22', nome: 'WH-1000XM4', mostrato: 'Cuffie di Marta', icona: 'cuffie', collegato: true }];

test('un\'uscita Bluetooth ha il nome e l\'icona che ha nell\'app Bluetooth; due uguali si distinguono', () => {
  const { uscite } = E.costruisci({ lettura: { uscite: USCITE }, vicini: VICINI });
  assert.deepEqual(uscite.map((u) => [u.nome, u.icona, u.attuale]), [
    ['Altoparlanti', 'casse', true], ['Cuffie di Marta', 'cuffie', false], ['Cuffie di Marta (vivavoce)', 'cuffie', false], ['LG HDR 4K', 'schermo', false]]);
  const due = E.costruisci({ lettura: { uscite: [{ id: 'a', nome: 'Altoparlanti (Realtek)', breve: 'Altoparlanti' }, { id: 'b', nome: 'Altoparlanti (USB)', breve: 'Altoparlanti' }] } }).uscite;
  assert.deepEqual(nomi(due), ['Altoparlanti (Realtek)', 'Altoparlanti (USB)']);
  const gemelle = E.costruisci({ lettura: { uscite: [{ id: 'a', nome: 'USB Audio' }, { id: 'b', nome: 'USB Audio' }] } }).uscite;
  assert.deepEqual(nomi(gemelle), ['USB Audio', 'USB Audio (2)']);
});

test('«le cuffie», «il monitor», un nome a metà o con un errore trovano l\'uscita giusta', () => {
  const { uscite } = E.costruisci({ lettura: { uscite: USCITE }, vicini: VICINI });
  const id = (detto) => (E.trovaUscita(detto, uscite).d || {}).id;
  assert.equal(id('le cuffie'), 'u2', 'il vivavoce no, se nessuno lo chiede');
  assert.equal(id('cuffie di marta'), 'u2');
  assert.equal(id('cuffie di Marta (vivavoce)'), 'u3');
  assert.equal(id('monitor'), 'u4');
  assert.equal(id('casse'), 'u1');
  assert.equal(id('WH-1000XM4 Stereo'), 'u2');
  assert.deepEqual(E.trovaUscita('il frullatore', uscite), {});
});

test('«bluetooth» fra le uscite è un dispositivo Bluetooth, e «cassa bluetooth» mai gli altoparlanti del computer', () => {
  const trova = (detto, lettura, vicini = VICINI) => {
    const r = E.trovaUscita(detto, E.costruisci({ lettura: { uscite: lettura }, vicini }).uscite);
    return r.d ? r.d.id : r.candidati || null;
  };
  for (const detto of ['bluetooth', 'il bluetooth', 'dispositivo bluetooth', 'cuffie bluetooth', 'headset']) assert.equal(trova(detto, USCITE), detto === 'dispositivo bluetooth' ? null : 'u2', detto);
  assert.equal(trova('vivavoce', USCITE), 'u3');
  assert.equal(trova('cassa bluetooth', USCITE), null, 'senza una cassa Bluetooth non se ne sceglie un\'altra');
  const jbl = { id: 'u5', nome: 'JBL Flip 5', breve: 'JBL Flip 5', icona: 'casse', bluetooth: true };
  assert.equal(trova('la cassa bluetooth', [...USCITE, jbl]), 'u5');
  assert.deepEqual(trova('bluetooth', [...USCITE, jbl]), ['Cuffie di Marta', 'JBL Flip 5'], 'fra due si chiede quale');
  assert.equal(trova('bluetooth', [USCITE[0]]), null);
});

test('il vivavoce lo dice il driver, anche quando il nome non porta quelle parole', () => {
  const senzaParole = USCITE.map((u) => (u.id === 'u3' ? { ...u, nome: 'Cuffie (WH-1000XM4)', vivavoce: true } : u));
  const { uscite } = E.costruisci({ lettura: { uscite: senzaParole }, vicini: VICINI });
  assert.deepEqual(nomi(uscite), ['Altoparlanti', 'Cuffie di Marta', 'Cuffie di Marta (vivavoce)', 'LG HDR 4K']);
  assert.equal(E.trovaUscita('cuffie di marta', uscite).d.id, 'u2', 'non c\'è da chiedere quale delle due');
});

test('«il microfono delle cuffie» è quello delle cuffie Bluetooth, che è sempre un vivavoce; «del computer» quello del computer', () => {
  const interno = { id: 'm1', nome: 'Microfono (Realtek Audio)', breve: 'Microfono', attuale: true };
  const cuffie = { id: 'm2', nome: 'Cuffie (WH-1000XM4 Hands-Free AG Audio)', breve: 'Cuffie', icona: 'cuffie', bluetooth: true, indirizzo: 'acbf71001122', vivavoce: true };
  const webcam = { id: 'm3', nome: 'Microfono (HD Webcam C920)', breve: 'Microfono webcam' };
  const id = (detto, ingressi, vicini = VICINI) => {
    const r = E.trovaMicrofono(detto, E.costruisci({ lettura: { ingressi }, vicini }).ingressi);
    return r.d ? r.d.id : r.candidati || null;
  };
  for (const detto of ['microfono delle cuffie', 'il microfono delle cuffie', 'cuffie', 'le cuffie', 'WH-1000XM4', 'microfono WH-1000XM4', 'cuffie di marta', 'microfono bluetooth', 'headset microphone']) {
    assert.equal(id(detto, [interno, cuffie, webcam]), 'm2', detto);
    assert.equal(id(detto, [interno, cuffie], []), 'm2', `${detto}, senza il nome dato in Filo`);
  }
  for (const detto of ['microfono', 'il microfono del computer', 'microfono del pc', 'realtek']) assert.equal(id(detto, [interno, cuffie, webcam]), 'm1', detto);
  for (const detto of ['webcam', 'microfono della webcam', 'micrófono webcam']) assert.equal(id(detto, [interno, cuffie, webcam]), 'm3', detto);
  assert.equal(id('microfono delle cuffie', [interno, webcam]), null, 'senza cuffie non se ne sceglie un altro');
  assert.equal(id('microfono da tavolo', [interno, webcam]), null);
  assert.equal(id('microfno usb', [{ id: 'u', nome: 'Microfono USB' }, interno]), 'u');
  assert.equal(id('microfono del computer', [{ id: 'a', nome: 'MacBook Pro Microphone' }, { id: 'b', nome: 'USB Audio' }]), 'a');
  assert.deepEqual(id('microfono del computer', [{ id: 'a', nome: 'Yeti' }, { id: 'b', nome: 'USB Audio' }]), ['Yeti', 'USB Audio']);
});

test('un programma si trova per nome, per sito o per file; fra due uguali quello che suona, se no si chiede quale', () => {
  const lista = E.costruisci({
    lettura: { sessioni: [sessione('spotify', { nome: 'Spotify Premium' })] },
    schede: [scheda('a', 'Lofi radio'), scheda('b', 'Intervista', { attivo: false }), scheda('c', 'Ascolta: jazz', { sito: 'raiplaysound' })],
  }).programmi;
  assert.equal(E.trovaProgramma('spotify', lista).d.id, 'spotify');
  assert.equal(E.trovaProgramma('youtube', lista).d.id, 'scheda:a');
  assert.equal(E.trovaProgramma('intervista', lista).d.id, 'scheda:b');
  assert.deepEqual(E.trovaProgramma('netflix', lista), {});
  const due = E.costruisci({ schede: [scheda('a', 'Uno'), scheda('b', 'Due')] }).programmi;
  assert.deepEqual(E.trovaProgramma('youtube', due), { candidati: ['Uno', 'Due'] });
});

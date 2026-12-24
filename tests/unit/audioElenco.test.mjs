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
  const id = (detto) => (E.trovaDispositivo(detto, uscite).d || {}).id;
  assert.equal(id('le cuffie'), 'u2', 'il vivavoce no, se nessuno lo chiede');
  assert.equal(id('cuffie di marta'), 'u2');
  assert.equal(id('cuffie di Marta (vivavoce)'), 'u3');
  assert.equal(id('monitor'), 'u4');
  assert.equal(id('casse'), 'u1');
  assert.equal(id('WH-1000XM4 Stereo'), 'u2');
  assert.deepEqual(E.trovaDispositivo('il frullatore', uscite), {});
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

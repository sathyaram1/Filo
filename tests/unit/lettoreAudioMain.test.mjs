// Ciò che il lettore audio tiene per l'utente (#3492): segni e testo seguono il file, una trascrizione interrotta non si
// ripaga e non riscrive le correzioni, «Non mandare ai modelli» vale ovunque, l'incognito non lascia niente.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readdirSync, readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';
import { musica, parlato, scriviAudio } from '../helpers/audioDiProva.mjs';

const require = createRequire(import.meta.url);
for (const f of ['constants', 'messages', 'chatErrors', 'nomiFile']) require(`../../src/shared/${f}.js`);
const Lettore = require('../../src/main/services/lettoreAudio.js');
const Testo = require('../../src/main/services/lettoreAudioTesto.js');
const Ascolto = require('../../src/main/services/lettoreAudioAscolto.js');
const Etichette = require('../../src/main/services/etichetteAudio.js');
const Media = require('../../src/main/services/trascriviMedia.js');
// La scelta del modello qui non conta, e il suo modulo vuole mezza app attorno.
const chiamate = require.resolve('../../src/main/services/chiamateModello.js');
require.cache[chiamate] = { id: chiamate, filename: chiamate, loaded: true, exports: { controllaTrascrizione: async () => ({ model: 'finto' }) } };

// Uno scarico passa da un file temporaneo nella cartella che dà Electron, che qui non gira.
const elettrone = require.resolve('electron');
require.cache[elettrone] = { id: elettrone, filename: elettrone, loaded: true, exports: { app: { getPath: () => cartellaTemporanea('filo-lettore-tmp-') } } };

let dati;
beforeEach(() => { dati = cartellaTemporanea('filo-lettore-dati-'); Lettore._perProve.usaCartella(dati); });
const file = (nome = 'Vocale.wav', byte = parlato(4)) => scriviAudio(join(cartellaTemporanea('filo-lettore-file-'), nome), byte);

test('rinominato o spostato da fuori, il file ritrova i suoi segni; riaperto Filo anche', async () => {
  const uno = file();
  const v = Lettore.daPercorso(uno);
  Lettore.salva(v.id, { segni: { metti: [{ t: 2, nome: 'muro' }] }, punto: 3 });
  const altrove = join(cartellaTemporanea('filo-lettore-altrove-'), 'Cantiere.wav');
  renameSync(uno, altrove);
  await Lettore._perProve.finito();
  Lettore._perProve.usaCartella(dati);
  const w = Lettore.daPercorso(altrove);
  assert.equal(w.id, v.id);
  assert.deepEqual(Lettore.stato(w.id).segni, [{ t: 2, nome: 'muro' }]);
  assert.equal(Lettore.stato(w.id).punto, 3);
});

test('una trascrizione interrotta riprende dai pezzi mancanti e non tocca la frase corretta', async (t) => {
  const v = Lettore.daPercorso(file());
  const chiesti = [];
  let siRompe = true;
  t.mock.method(Media, 'conDecodificatore', async (_b, lavoro) => lavoro({ secondi: 90, pezzi: 3, inizi: [0, 30, 60], pezzo: async (i) => i }));
  t.mock.method(Media, 'trascriviPezzi', async ({ totale, pezzo, onTesto }) => {
    for (let k = 0; k < totale; k++) {
      const i = await pezzo(k);
      if (siRompe && i === 1) throw new Error('la rete è caduta');
      chiesti.push(i);
      onTesto(`Frase del pezzo ${i}.`, k);
    }
  });
  const r = await Testo.trascrivi(v.id);
  assert.equal(r.ok, false);
  assert.match(r.error, /rete/);
  Lettore.salva(v.id, { frase: { da: 0, testo: 'Corretta da me.', corretta: true } });
  siRompe = false;
  assert.equal((await Testo.trascrivi(v.id)).ok, true);
  assert.deepEqual(chiesti, [0, 1, 2], 'il primo pezzo si è pagato due volte');
  assert.deepEqual(Lettore.stato(v.id).testo.frasi.map((f) => f.testo), ['Corretta da me.', 'Frase del pezzo 1.', 'Frase del pezzo 2.']);
  assert.equal(Lettore.stato(v.id).testo.completo, true);
});

test('«Non mandare ai modelli» ferma la trascrizione di quel contenuto da ogni strada', async (t) => {
  const byte = parlato(4);
  const v = Lettore.daPercorso(file('Intervista.wav', byte));
  const chiamata = t.mock.method(Media, 'conDecodificatore', async () => {});
  Lettore.salva(v.id, { nonMandare: true });
  assert.equal((await Testo.trascrivi(v.id)).code, 'VIETATO');
  assert.equal(chiamata.mock.callCount(), 0);
  assert.equal(Lettore.vietato(byte), true, 'lo stesso audio dentro una pagina');
  assert.equal(Lettore.vietato(parlato(4, { seme: 9 })), false);
  Lettore.salva(v.id, { nonMandare: false });
  assert.equal(Lettore.vietato(byte), false);
});

test('un audio vietato non si trascrive dal tasto destro di un sito né dalla chat, nemmeno col testo già ricordato', async (t) => {
  const byte = parlato(4);
  Lettore.salva(Lettore.daPercorso(file('Intervista.wav', byte)).id, { nonMandare: true });
  Media._media.set('menu', { byte, scade: Date.now() + 60000 });
  await assert.rejects(Media.inStreaming({ payload: { mediaId: 'menu' } }), { code: 'VIETATO' });

  // Una pagina che contiene lo stesso audio: la chat ne sa solo l'indirizzo.
  t.mock.method(Media._dip, 'scarica', async (u) => (String(u).endsWith('.wav')
    ? new Response(byte, { headers: { 'content-type': 'audio/wav' } })
    : new Response('<audio src="/v.wav"></audio>', { headers: { 'content-type': 'text/html' } })));
  const chat = () => Media.perLaChat({ url: 'https://vocali.example/pagina' });
  assert.equal((await chat()).output.errore, 'VIETATO');
  Media._ricordate.set('normale|0|https://vocali.example/pagina', { testo: 'il segreto', impronta: Lettore.improntaDeiByte(byte) });
  assert.ok(!JSON.stringify(await chat()).includes('il segreto'));
});

const perLaPagina = (v) => new Request(`https://filo.example/?k=${Lettore.perLaPagina(v.id).chiave}`);

test('i byte di un audio aperto li ha solo la pagina del lettore: chi ne sa l\'indirizzo riceve un rifiuto', async () => {
  const byte = parlato(4);
  const v = Lettore.daByte(byte, { nome: 'vocale.wav', incognito: true });
  assert.equal((await (await Lettore.risposta(perLaPagina(v), v.id)).arrayBuffer()).byteLength, byte.length);
  for (const q of ['', '?k=', `?k=${v.id}`]) assert.equal((await Lettore.risposta(new Request(`https://filo.example/${q}`), v.id)).status, 403);
});

test('con due copie uguali nella cartella, rinominare quella aperta non tocca l\'altra, che ne conosce già il testo', async () => {
  const byte = musica(2);
  const a = file('A brano.wav', byte);
  const b = scriviAudio(join(a, '..', 'B copia.wav'), byte);
  const aperto = Lettore.daPercorso(a);
  Lettore.salva(aperto.id, { segni: { metti: [{ t: 1, nome: 'ritornello' }] } });
  const dopo = Lettore.vicino(aperto.id, 'B copia.wav');
  assert.deepEqual(Lettore.stato(dopo.id).segni, [{ t: 1, nome: 'ritornello' }]);
  assert.equal((await Lettore.rinomina(aperto.id, 'Nuovo')).ok, true);
  assert.deepEqual(readdirSync(join(a, '..')).sort(), ['B copia.wav', 'Nuovo.wav']);
  assert.equal(Lettore.voce(dopo.id).percorso, b);
});

test('lo stesso audio in due schede: il segno messo in una non cancella quello dell\'altra', () => {
  const v = Lettore.daPercorso(file());
  Lettore.salva(v.id, { segni: { metti: [{ t: 3, nome: 'dalla prima' }] } });
  Lettore.salva(v.id, { segni: { metti: [{ t: 1, nome: 'dalla seconda' }] } });
  Lettore.salva(v.id, { segni: { togli: [{ t: 3, nome: 'dalla prima' }], metti: [{ t: 3, nome: 'muro' }] } });
  assert.deepEqual(Lettore.stato(v.id).segni, [{ t: 1, nome: 'dalla seconda' }, { t: 3, nome: 'muro' }]);
});

test('riaperto Filo, un audio aperto da un altro paese non si chiede mai dalla connessione vera', async (t) => {
  const ProxyTab = require('../../src/main/services/proxyTab.js');
  const Uscita = require('../../src/main/services/uscitaRifacimento.js');
  const Cookies = require('../../src/main/services/cookies.js');
  const francese = { fetch: async () => new Response('byte') };
  let chiestoDaCasa = 0;
  t.mock.method(ProxyTab, 'paeseDellaSessione', (s) => (s === francese ? { country: 'fr', tier: 'datacenter' } : null));
  t.mock.method(Cookies, 'sessioneDelleSchede', () => ({ fetch: async () => { chiestoDaCasa++; return new Response('byte'); } }));
  const v = Lettore.daUrl('https://vocali.example/v.wav', { sessione: francese });
  await Lettore._perProve.finito();
  Lettore._perProve.usaCartella(dati);

  let uscita = { rifiuto: true };
  const chiesta = t.mock.method(Uscita, 'sessionePerRifare', async () => uscita);
  assert.equal((await Lettore.risposta(perLaPagina(v), v.id)).status, 451);
  assert.deepEqual(chiesta.mock.calls[0].arguments[0].paese, { country: 'fr', tier: 'datacenter' });
  uscita = { ses: francese };
  assert.equal(await (await Lettore.risposta(perLaPagina(v), v.id)).text(), 'byte');
  assert.equal(chiestoDaCasa, 0);
});

test('un sito non sceglie il tipo servito sotto l\'indirizzo di Filo: una pagina spacciata per audio resta un audio', async () => {
  const servito = async (tipo) => {
    const v = Lettore.daUrl(`https://vocali.example/${encodeURIComponent(tipo)}.mp3`, { sessione: { fetch: async () => new Response('<script>1</script>', { headers: { 'content-type': tipo } }) } });
    const r = await Lettore.risposta(perLaPagina(v), v.id);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    return r.headers.get('content-type');
  };
  assert.equal(await servito('text/html; charset=utf-8'), 'audio/mpeg');
  assert.equal(await servito('audio/ogg; codecs=opus'), 'audio/ogg; codecs=opus');
});

test('vietato un audio aperto da un collegamento, la copia salvata sul computer resta vietata; tolto da una, è tolto a tutte', async (t) => {
  const byte = parlato(4);
  const copia = file('Copia.wav', byte);
  const sessione = { fetch: async () => new Response(byte) };
  const v = Lettore.daUrl('https://vocali.example/v.wav', { sessione });
  Lettore.salva(v.id, { nonMandare: true });
  await t.waitFor(() => assert.equal(Lettore.vietato(byte), true));
  const c = Lettore.daPercorso(copia);
  assert.equal(Lettore.stato(c.id).nonMandare, true);
  const inIncognito = Lettore.daPercorso(copia, { incognito: true });
  Lettore.salva(inIncognito.id, { nonMandare: false });
  assert.equal(Lettore.vietato(byte, 'https://vocali.example/v.wav'), false);
});

test('«Dimentica» toglie testo, segni e punto dal disco, e «Annulla» li rimette', async () => {
  const v = Lettore.daPercorso(file());
  Lettore.salva(v.id, { segni: { metti: [{ t: 1, nome: 'segreto' }] }, punto: 2 });
  assert.equal(Lettore.dimenticaConAnnulla(v.id).ok, true);
  await Lettore._perProve.finito();
  assert.ok(!readFileSync(join(dati, `${v.id}.json`), 'utf8').includes('segreto'));
  assert.deepEqual(Lettore.rimetti(v.id).stato.segni, [{ t: 1, nome: 'segreto' }]);
});

test('in incognito niente arriva sul disco, e una finestra normale non trova quella voce', async () => {
  const uno = file('Riservato.wav');
  const v = Lettore.daPercorso(uno, { incognito: true });
  Lettore.salva(v.id, { segni: { metti: [{ t: 1, nome: 'segreto' }] } });
  await Lettore._perProve.finito();
  assert.equal(existsSync(dati) ? readdirSync(dati).length : 0, 0);
  assert.notEqual(Lettore.daPercorso(uno).id, v.id);
});

test('la coda accetta solo un audio della stessa cartella: un percorso scritto dalla pagina non passa', () => {
  const uno = file('01.wav', musica(2));
  const v = Lettore.daPercorso(uno);
  scriviAudio(join(uno, '..', '02.wav'), musica(2, { nota: 330 }));
  scriviAudio(join(uno, '..', 'conti.txt'), Buffer.from('no'));
  assert.equal(Lettore.vicino(v.id, '02.wav').nome, '02.wav');
  for (const n of ['../02.wav', 'conti.txt', '/etc/hosts', '', null]) assert.equal(Lettore.vicino(v.id, n), null, String(n));
});

test('chiusa la scheda mentre suona, il punto si salva dove il suono era arrivato', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 0, 5, 12) });
  const v = Lettore.daPercorso(file('01.wav', musica(2)));
  const tab = { id: 't1', url: Lettore.indirizzo(v), view: null };
  const tm = { tabs: [tab], incognito: false, _broadcast() {} };
  Ascolto._perProve.usaFinestre(() => [{ isDestroyed: () => false, _filoTabs: tm }]);
  Ascolto.stato(tab, tm, { id: v.id, suona: true, tipo: 'musica', titolo: '01', t: 10, durata: 60, velocita: 2 });
  t.mock.timers.tick(5000);
  Ascolto.schedaVia(tab);
  assert.equal(Lettore.stato(v.id).punto, 20);
  const a = Ascolto.ascolto();
  assert.equal(a.suona, false);
  assert.equal(a.t, 20);
});

test('titolo, artista e copertina si leggono dal file; uno rovinato non dà errore', () => {
  const quadro = (id, dato) => { const h = Buffer.alloc(10); h.write(id, 0); h.writeUInt32BE(dato.length, 4); return Buffer.concat([h, dato]); };
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)]);
  const corpo = Buffer.concat([
    quadro('TIT2', Buffer.from('\u0003Perché no', 'utf8')),
    quadro('TPE1', Buffer.concat([Buffer.from([1, 0xff, 0xfe]), Buffer.from('Mina', 'utf16le')])),
    quadro('APIC', Buffer.concat([Buffer.from('\u0000image/png\u0000\u0003\u0000', 'latin1'), png])),
  ]);
  const testa = Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, corpo.length >> 7, corpo.length & 127]);
  const mp3 = Buffer.concat([testa, corpo, Buffer.alloc(40)]);
  const e = Etichette.leggi(file('a.mp3', mp3));
  assert.equal(e.titolo, 'Perché no');
  assert.equal(e.artista, 'Mina');
  assert.match(e.copertina, /^data:image\/png;base64,/);
  assert.deepEqual(Etichette.leggi(file('b.mp3', Buffer.from('ID3\u0003\u0000'))), {});
  assert.deepEqual(Etichette.leggi(join(dati, 'non-esiste.mp3')), {});
});

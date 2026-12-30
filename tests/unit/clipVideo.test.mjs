// #3076 — le clip di un video: i momenti chiesti diventano file nei Download, verticali 9:16 o come l'originale, con
// yt-dlp finto (tests/helpers/ytdlpFinto.mjs) che consegna un video vero e ffmpeg vero che lo taglia.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { ffmpegDiProva, videoDiProva, comeE } from '../helpers/ffmpegDiProva.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'i18n.js'));
require(join(ROOT, 'src', 'shared', 'eseguibili.js'));
// Come nell'app: è lui a dire se un indirizzo è un file di questo computer.
require(join(ROOT, 'src', 'shared', 'urlNav.js'));
const DL = require(join(ROOT, 'src', 'main', 'services', 'downloads.js'));
const C = require(join(ROOT, 'src', 'main', 'services', 'clipVideo.js'));

const URL_SEGNALATO = 'https://www.youtube.com/watch?v=Ytv8CmYK12c';
const base = cartellaTemporanea('filo-clip-');
const scaricati = join(base, 'Download');
const caso = join(base, 'caso.json');
const registro = join(base, 'registro.jsonl');
mkdirSync(scaricati, { recursive: true });
process.env.FILO_YTDLP_FINTO_REGISTRO = registro;
process.env.FILO_DOWNLOAD_DIR = scaricati;
process.env.FILO_YTDLP_COMANDO = JSON.stringify([process.execPath, join(ROOT, 'tests', 'helpers', 'ytdlpFinto.mjs')]);
process.env.FILO_YTDLP_FINTO_CASO = caso;
process.on('exit', () => { try { togliCartella(base); } catch (_) {} });

const ffmpeg = await ffmpegDiProva();
process.env.FILO_FFMPEG = ffmpeg;
const sorgente = videoDiProva(ffmpeg, join(base, 'sorgente.mp4'), { secondi: 12 });
const ilCaso = (c) => writeFileSync(caso, JSON.stringify(c));
const voci = (n) => DL.list().filter((r) => r.url === URL_SEGNALATO).sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt))).slice(-n);
const lavoriRimasti = () => readdirSync(scaricati).filter((x) => x.startsWith('.filo-video-'));

test('i tempi si leggono come li scrive la trascrizione, e un momento sbagliato si dice prima di scaricare', () => {
  assert.equal(C.secondi('1:20'), 80);
  assert.equal(C.secondi('[1:02:03]'), 3723);
  assert.equal(C.secondi('95.5'), 95.5);
  assert.equal(C.secondi(42), 42);
  assert.ok(Number.isNaN(C.secondi('1:75')));
  assert.ok(Number.isNaN(C.secondi('domani')));
  assert.deepEqual(C.normalizza([{ da: '0:05', a: '0:35', titolo: '  Il  momento ' }]).pezzi, [{ da: 5, a: 35, titolo: 'Il momento' }]);
  // Come le chiede lo strumento della chat: una riga per momento, «da-a titolo».
  assert.deepEqual(C.normalizza(['1:20-2:05 La battuta', '[3:00] – [3:30]: Il finale', '45-60']).pezzi, [
    { da: 80, a: 125, titolo: 'La battuta' }, { da: 180, a: 210, titolo: 'Il finale' }, { da: 45, a: 60, titolo: '' },
  ]);
  assert.equal(C.normalizza('0:10-0:20 uno; 0:30-0:40 due').pezzi.length, 2);
  // #3076.1 — i due punti o la virgola subito dopo la fine stanno prima del titolo, non dentro il tempo.
  assert.deepEqual(C.normalizza(['1:20-2:05: Il momento clou', '0:45 - 1:10: Battuta', '1:20-2:05, titolo', '[1:20]–[2:05]: 🎉 Festa', '80s-95s: In secondi']).pezzi, [
    { da: 80, a: 125, titolo: 'Il momento clou' }, { da: 45, a: 70, titolo: 'Battuta' }, { da: 80, a: 125, titolo: 'titolo' },
    { da: 80, a: 125, titolo: '🎉 Festa' }, { da: 80, a: 95, titolo: 'In secondi' },
  ]);
  assert.deepEqual(C.normalizza([{ da: '1:20,', a: '2:05:' }]).pezzi, [{ da: 80, a: 125, titolo: '' }]);
  assert.match(C.normalizza(['1:20-2:75: troppi secondi']).frase, /non è un tempo/);
  assert.match(C.normalizza(['dall\'inizio alla fine']).frase, /non è un tempo/);
  assert.match(C.normalizza([]).frase, /Mancano i momenti/);
  assert.match(C.normalizza([{ da: '2:00', a: '1:00' }]).frase, /finisce prima di cominciare/);
  assert.match(C.normalizza([{ da: '0:00', a: '25:00' }]).frase, /20:00/);
  assert.equal(C.normalizza([{ da: '0:00', a: '25:00' }], { durataMax: Infinity }).pezzi.length, 1, 'il pezzo segnato dall’utente dura quanto vuole lui (#3491)');
  assert.match(C.normalizza(Array.from({ length: 31 }, () => ({ da: 0, a: 1 }))).frase, /31 clip.*30/);
  assert.equal(C.formatoDi(undefined), 'verticale');
  assert.equal(C.formatoDi('originale'), 'originale');
});

// #3076.1 — la virgola dopo la fine separa il titolo; se dopo c'è un altro intervallo, quello è un momento in più.
test('due momenti nella stessa riga con la virgola sono due clip, non una col secondo come titolo', () => {
  assert.deepEqual(C.normalizza(['0:01-0:03, 0:05-0:08']).pezzi, [{ da: 1, a: 3, titolo: '' }, { da: 5, a: 8, titolo: '' }]);
  assert.deepEqual(C.normalizza(['0:01-0:03, 0:05-0:08: Secondo']).pezzi.map((p) => p.titolo), ['', 'Secondo']);
  assert.deepEqual(C.normalizza(['1:20-2:05 2:10-2:20']).pezzi.map((p) => p.da), [80, 130]);
  // Un titolo coi numeri resta un titolo, e il tetto conta i momenti veri.
  assert.deepEqual(C.normalizza(['1:20-2:05: 3-4 cose']).pezzi, [{ da: 80, a: 125, titolo: '3-4 cose' }]);
  assert.deepEqual(C.normalizza(['1:20-2:05, 2:10 recap']).pezzi, [{ da: 80, a: 125, titolo: '2:10 recap' }]);
  assert.match(C.normalizza([Array(40).fill('0:01-0:02').join(', ')]).frase, /Sono 40 clip/);
});

// #3076.1 — della voce scaricata la chat vede solo il nome: il nome porta al file, il più recente; il resto no.
test('il solo nome di un video arrivato nei Download porta al suo file', () => {
  const voci = [
    { filename: 'Gita.mp4', savePath: '/d/Gita.mp4', state: 'completed', endedAt: '2026-01-02' },
    { filename: 'Gita.mp4', savePath: '/d/Gita (1).mp4', state: 'completed', endedAt: '2026-01-03' },
    { filename: 'Rotto.mp4', savePath: '/d/Rotto.mp4', state: 'interrupted' },
    { filename: 'Sparito.mp4', savePath: '/d/Sparito.mp4', state: 'completed', missing: true },
    { filename: 'Nota.pdf', savePath: '/d/Nota.pdf', state: 'completed' },
  ];
  const D = { list: (scope) => (scope === '' ? voci : []) };
  assert.equal(C.videoScaricato('Gita.mp4', '', D), '/d/Gita (1).mp4');
  assert.equal(C.videoScaricato('«gita»', '', D), '/d/Gita (1).mp4');
  for (const no of ['Rotto.mp4', 'Sparito.mp4', 'Nota.pdf', 'Altro.mp4', '/d/Gita.mp4', 'https://x.test/Gita.mp4', '']) {
    assert.equal(C.videoScaricato(no, '', D), '', no);
  }
  assert.equal(C.videoScaricato('Gita.mp4', 'incognito', D), '', 'un altro ambito non vede i Download di questo');
});

test('un tempo della trascrizione torna identico nell\'esito della clip, anche coi decimi', () => {
  const Yt = require(join(ROOT, 'src', 'main', 'services', 'trascrizioneYoutube.js'));
  for (const s of [0, 59.6, 80.5, 3725.9]) {
    const scritto = Yt.tempo(s * 1000);
    assert.equal(C.tempo(s), scritto, `${s} secondi`);
    assert.equal(C.tempo(C.secondi(`[${scritto}]`)), scritto);
  }
});

test('due momenti diventano due clip verticali nei Download, col loro titolo, e la cartella di lavoro se ne va', async () => {
  ilCaso({ titolo: 'Video lungo', pausaMs: 5, contenuto: sorgente });
  const r = await C.perLaChat({
    url: URL_SEGNALATO,
    pezzi: ['0:01-0:04 L\'inizio', '0:06-0:09 Il colpo di scena'],
  });
  assert.equal(r.executed, true, JSON.stringify(r.output));
  assert.equal(r.output.formato, 'verticale');
  assert.equal(r.output.durataVideo, '0:12');
  assert.deepEqual(r.output.clip.map((c) => [c.file, c.da, c.a]), [['L\'inizio.mp4', '0:01', '0:04'], ['Il colpo di scena.mp4', '0:06', '0:09']]);
  for (const c of r.output.clip) {
    const v = comeE(ffmpeg, join(scaricati, c.file));
    assert.equal(v.larghezza, 1080, c.file);
    assert.equal(v.altezza, 1920, c.file);
    assert.ok(Math.abs(v.secondi - 3) < 0.3, `${c.file} dura ${v.secondi} s`);
    assert.ok(v.audio, `${c.file} ha l'audio`);
  }
  const [a, b] = voci(2);
  assert.deepEqual([a.state, b.state], ['completed', 'completed']);
  assert.deepEqual([a.filename, b.filename], ['L\'inizio.mp4', 'Il colpo di scena.mp4']);
  assert.deepEqual(lavoriRimasti(), []);
});

test('nel formato originale la clip tiene la sua inquadratura; un momento oltre la fine lo dice e gli altri arrivano', async () => {
  ilCaso({ titolo: 'Video lungo', pausaMs: 5, contenuto: sorgente });
  const r = await C.perLaChat({
    url: URL_SEGNALATO, formato: 'originale',
    pezzi: [{ da: '0:02', a: '0:30', titolo: 'Fino in fondo' }, { da: '0:40', a: '0:50', titolo: 'Dopo la fine' }],
  });
  assert.equal(r.executed, true, JSON.stringify(r.output));
  assert.equal(r.output.clip.length, 1);
  assert.equal(r.output.clip[0].a, '0:12');
  assert.match(r.output.clip[0].nota, /finisce a 0:12/);
  const v = comeE(ffmpeg, join(scaricati, 'Fino in fondo.mp4'));
  assert.deepEqual([v.larghezza, v.altezza], [1280, 720]);
  assert.match(r.output.errori[0].frase, /comincia a 0:40, ma il video dura 0:12/);
  const [, fuori] = voci(2);
  assert.equal(fuori.state, 'interrupted');
  assert.match(fuori.nota, /dura 0:12/);
  assert.equal(fuori.via, 'clip');
});

test('«Riprova» su una clip la ritaglia coi suoi tempi nella stessa riga, invece di scaricare la pagina del sito', async () => {
  ilCaso({ errore: 'Video unavailable' });
  await C.perLaChat({ url: URL_SEGNALATO, formato: 'originale', pezzi: [{ da: '0:03', a: '0:05', titolo: 'Da rifare' }] });
  const [fallita] = voci(1);
  assert.equal(fallita.state, 'interrupted');
  const chiamate = [];
  DL.quandoRiprovaClip((x) => chiamate.push(x));
  try {
    assert.equal(DL.riprova(fallita.id).ok, true);
    assert.equal(chiamate.length, 1);
    assert.deepEqual([chiamate[0].id, chiamate[0].url, chiamate[0].clip], [fallita.id, URL_SEGNALATO, { da: 3, a: 5, formato: 'originale', titolo: 'Da rifare' }]);
    ilCaso({ titolo: 'Video lungo', pausaMs: 5, contenuto: sorgente });
    const { clip } = chiamate[0];
    const r = await C.perLaChat({ url: chiamate[0].url, pezzi: [{ da: clip.da, a: clip.a, titolo: clip.titolo }], formato: clip.formato, riusa: chiamate[0].id });
    assert.equal(r.executed, true, JSON.stringify(r.output));
    assert.equal(DL.list().find((x) => x.id === fallita.id).state, 'completed', 'la stessa riga, ora riuscita');
    assert.deepEqual(comeE(ffmpeg, join(scaricati, 'Da rifare.mp4')).larghezza, 1280);
  } finally {
    DL.quandoRiprovaClip(null);
  }
});

test('un nome già nei Download non si sovrascrive', async () => {
  ilCaso({ titolo: 'Video lungo', pausaMs: 5, contenuto: sorgente });
  writeFileSync(join(scaricati, 'Doppione.mp4'), 'di prima');
  const r = await C.perLaChat({ url: URL_SEGNALATO, pezzi: [{ da: 0, a: 2, titolo: 'Doppione' }] });
  assert.equal(r.executed, true);
  assert.notEqual(r.output.clip[0].file, 'Doppione.mp4');
  assert.ok(existsSync(join(scaricati, r.output.clip[0].file)));
});

test('un video che non arriva dice perché, sulle righe e al modello, senza file a metà', async () => {
  ilCaso({ errore: 'Video unavailable' });
  const r = await C.perLaChat({ url: URL_SEGNALATO, pezzi: [{ da: 0, a: 2, titolo: 'Mai' }] });
  assert.equal(r.executed, false);
  assert.match(r.output.frase, /non è disponibile/);
  const [v] = voci(1);
  assert.equal(v.state, 'interrupted');
  assert.match(v.nota, /non è disponibile/);
  assert.ok(!existsSync(join(scaricati, 'Mai.mp4')));
  assert.deepEqual(lavoriRimasti(), []);
  rmSync(caso, { force: true });
});

test('«Annulla» su tutte le clip mentre il video scende ferma lo scarico e non lascia file', async () => {
  ilCaso({ titolo: 'Video lungo', pausaMs: 150, passi: 200, contenuto: sorgente });
  const corsa = C.perLaChat({ url: URL_SEGNALATO, pezzi: ['0:01-0:03 Annullata uno', '0:04-0:06 Annullata due'] });
  let righe = [];
  for (let i = 0; i < 200; i++) {
    await new Promise((r) => setTimeout(r, 25));
    righe = voci(2);
    if (righe.length === 2 && righe.every((v) => v.filename.startsWith('Annullata') && v.receivedBytes > 0)) break;
  }
  assert.ok(righe.every((v) => v.receivedBytes > 0), 'lo scarico è partito');
  const annullato = Date.now();
  for (const v of righe) DL.cancel(v.id);
  const r = await corsa;
  assert.ok(Date.now() - annullato < 10_000, `lo scarico è andato avanti ${Date.now() - annullato} ms dopo «Annulla»`);
  assert.equal(r.executed, false);
  assert.equal(r.output.annullato, true);
  assert.deepEqual(righe.map((v) => DL.list().find((x) => x.id === v.id).state), ['cancelled', 'cancelled']);
  assert.ok(!existsSync(join(scaricati, 'Annullata uno.mp4')));
  assert.deepEqual(lavoriRimasti(), []);
});

test('un indirizzo che non è un video o dei momenti sbagliati non fanno partire niente', async () => {
  const prima = DL.list().length;
  writeFileSync(join(base, 'appunti.txt'), 'non un video');
  mkdirSync(join(base, 'Cartella.mp4'), { recursive: true });
  assert.match((await C.perLaChat({ url: 'ftp://esempio.test/v.mp4', pezzi: [{ da: 0, a: 1 }] })).output.frase, /non è l'indirizzo di un video/);
  assert.match((await C.perLaChat({ url: join(base, 'appunti.txt'), pezzi: [{ da: 0, a: 1 }] })).output.frase, /«appunti\.txt» non è un video/);
  assert.match((await C.perLaChat({ url: pathToFileURL(join(base, 'Manca.mp4')).href, pezzi: [{ da: 0, a: 1 }] })).output.frase, /non c'è «Manca\.mp4»/);
  assert.match((await C.perLaChat({ url: join(base, 'Cartella.mp4'), pezzi: [{ da: 0, a: 1 }] })).output.frase, /è una cartella/);
  assert.match((await C.perLaChat({ url: URL_SEGNALATO, pezzi: [{ da: 'x', a: 1 }] })).output.frase, /non è un tempo/);
  assert.equal(DL.list().length, prima, 'nessuna riga nei Download');
});

// #3076.1 — un video del computer (salvato con «Salva video come…», o di chi l'ha girato) si taglia dov'è.
const delComputer = () => DL.list().filter((r) => r.via === 'clip' && /^file:/.test(r.url));

test('un video del computer si taglia senza scaricare niente, dal percorso o dal file://, e «Riprova» lo ritaglia', async () => {
  ilCaso({ errore: 'Video unavailable' });
  const video = join(base, 'Il mio video.mp4');
  copyFileSync(sorgente, video);
  for (const [url, titolo] of [[video, 'Dal percorso'], [pathToFileURL(video).href, 'Dal file']]) {
    const r = await C.perLaChat({ url, pezzi: [`0:01-0:04: ${titolo}`] });
    assert.equal(r.executed, true, JSON.stringify(r.output));
    assert.equal(r.output.video, pathToFileURL(video).href);
    assert.equal(r.output.durataVideo, '0:12');
    const v = comeE(ffmpeg, join(scaricati, `${titolo}.mp4`));
    assert.deepEqual([v.larghezza, v.altezza], [1080, 1920]);
    assert.ok(Math.abs(v.secondi - 3) < 0.3, `dura ${v.secondi} s`);
  }
  assert.ok(existsSync(video), 'il video di partenza resta dov\'era');
  assert.deepEqual(lavoriRimasti(), []);

  // Una clip oltre la fine fallisce; «Riprova» passa dallo stesso video del computer, nella stessa riga.
  await C.perLaChat({ url: video, pezzi: [{ da: '0:30', a: '0:40', titolo: 'Oltre' }] });
  const fallita = delComputer().find((r) => r.filename === 'Oltre.mp4');
  assert.equal(fallita.state, 'interrupted');
  const chiamate = [];
  DL.quandoRiprovaClip((x) => chiamate.push(x));
  try {
    assert.equal(DL.riprova(fallita.id).ok, true);
    assert.equal(chiamate[0].url, pathToFileURL(video).href);
    const r = await C.riprova({ ...chiamate[0], clip: { ...chiamate[0].clip, da: 2, a: 4 } });
    assert.equal(r.executed, true, JSON.stringify(r.output));
    assert.equal(DL.list().find((x) => x.id === fallita.id).state, 'completed');
  } finally {
    DL.quandoRiprovaClip(null);
  }
});

// #3076.1 — la scheda passava da un proxy di un altro paese: «Riprova» su una clip esce dallo stesso, non dalla rete vera.
const ProxyTab = require(join(ROOT, 'src', 'main', 'services', 'proxyTab.js'));
const proxyDelProgramma = () => JSON.parse(readFileSync(registro, 'utf8').trim().split('\n')[0]).proxy;

test('«Riprova» su una clip partita da una scheda con un proxy esce dallo stesso paese, anche a scheda chiusa', async () => {
  const ses = {};
  const wc = { session: ses, isDestroyed: () => false, getURL: () => URL_SEGNALATO };
  const fornitore = { proxy: { datacenter: 'http://utente-{country}:segreto@p.test:8080' } };
  await ProxyTab.registraRete('proxy:t-clip', ses, ProxyTab.resolve('fr', { settings: fornitore }));
  const prima = globalThis.SN_STORAGE;
  globalThis.SN_STORAGE = { getSettings: async () => fornitore };
  const atteso = 'http://utente-fr:segreto@p.test:8080';
  try {
    ilCaso({ errore: 'Unable to download webpage: timed out' });
    rmSync(registro, { force: true });
    const r = await C.perLaChat({ url: URL_SEGNALATO, webContents: wc, pezzi: ['0:01-0:03 Dal proxy'] });
    assert.equal(r.executed, false);
    assert.equal(proxyDelProgramma().ALL_PROXY, atteso);
    const [fallita] = voci(1);
    assert.deepEqual(fallita.paese, { country: 'fr', tier: 'datacenter' });

    ProxyTab.clearPartitionAuth('proxy:t-clip');
    const chiamate = [];
    DL.quandoRiprovaClip((x) => chiamate.push(x));
    assert.equal(DL.riprova(fallita.id).ok, true);
    ilCaso({ titolo: 'Video lungo', pausaMs: 5, contenuto: sorgente });
    rmSync(registro, { force: true });
    const ok = await C.riprova(chiamate[0]);
    assert.equal(ok.executed, true, JSON.stringify(ok.output));
    assert.equal(proxyDelProgramma().ALL_PROXY, atteso, 'la seconda volta il sito vede lo stesso paese');
    assert.equal(DL.list().find((x) => x.id === fallita.id).state, 'completed');
  } finally {
    ProxyTab.clearPartitionAuth('proxy:t-clip');
    DL.quandoRiprovaClip(null);
    globalThis.SN_STORAGE = prima;
  }
});

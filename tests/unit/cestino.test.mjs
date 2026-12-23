// #1909.2 — ciò che Filo mette nel cestino torna dov'era: lo stesso file, senza coprirne un altro, anche dopo un riavvio.
// Il cestino di Linux è vero (cartelle freedesktop in una cartella temporanea), quello di Windows ha le sue schede finte.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { basename, dirname, join } from 'node:path';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src');
for (const f of ['contenutoEsterno.js', 'nomiFile.js', 'cmdClassify.js', 'actionLevels.js', 'esitoAzione.js', 'righeAttivita.js']) require(join(SRC, 'shared', f));
const MODULO = join(SRC, 'main', 'services', 'cestino.js');
const nuovo = () => { delete require.cache[require.resolve(MODULO)]; return require(MODULO); };
const soloLinux = { skip: process.platform === 'linux' ? false : 'il cestino freedesktop è di Linux' };

function ambiente() {
  const base = cartellaTemporanea('filo-cestino-unit-');
  const casa = join(base, 'casa');
  const dati = join(base, 'dati');
  mkdirSync(casa, { recursive: true });
  const cestino = join(dati, 'Trash');
  for (const d of ['files', 'info']) mkdirSync(join(cestino, d), { recursive: true });
  process.env.XDG_DATA_HOME = dati;
  let secondi = 0;
  // Come lo scrive il sistema: il file preso, un numero in coda se il nome c'è già, la scheda con percorso e data.
  const trashItem = async (p) => {
    let nome = basename(p);
    for (let n = 2; existsSync(join(cestino, 'files', nome)); n++) nome = `${basename(p)}.${n}`;
    const d = new Date(Date.now() + secondi * 1000);
    const due = (x) => String(x).padStart(2, '0');
    const data = `${d.getFullYear()}-${due(d.getMonth() + 1)}-${due(d.getDate())}T${due(d.getHours())}:${due(d.getMinutes())}:${due(d.getSeconds())}`;
    writeFileSync(join(cestino, 'info', `${nome}.trashinfo`), `[Trash Info]\nPath=${p.split('/').map(encodeURIComponent).join('/')}\nDeletionDate=${data}\n`);
    renameSync(p, join(cestino, 'files', nome));
  };
  return { casa, cestino, trashItem, avanti: (s) => { secondi += s; }, schede: () => readdirSync(join(cestino, 'info')) };
}
const scrivi = (p, testo) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, testo); return p; };

test('un file torna dov\'era col suo contenuto, e nel cestino non ne resta la scheda', soloLinux, async () => {
  const { casa, trashItem, schede } = ambiente();
  const C = nuovo();
  const p = scrivi(join(casa, 'Scaricati', 'bolletta è di «marzo» 100%.pdf'), 'bolletta');
  const voce = await C.cestina(p, { trashItem });
  assert.equal(existsSync(p), false);
  const [r] = await C.rimetti([{ percorso: voce.percorso, ino: voce.ino, quando: voce.quando }]);
  assert.deepEqual(r, { ok: true, percorso: p, nome: basename(p) });
  assert.equal(readFileSync(p, 'utf8'), 'bolletta');
  assert.deepEqual(schede(), []);
  assert.deepEqual(await C.rimetti([voce]), [{ ok: true, gia: true, percorso: p, nome: basename(p) }], 'un secondo clic non dice che manca');
});

test('se il posto è di un altro file, quello resta com\'è e il file torna col primo nome libero', soloLinux, async () => {
  const { casa, trashItem } = ambiente();
  const C = nuovo();
  const p = scrivi(join(casa, 'tesi.txt'), 'la mia');
  const voce = await C.cestina(p, { trashItem });
  scrivi(p, 'un\'altra');
  const [r] = await C.rimetti([voce]);
  assert.deepEqual(r, { ok: true, percorso: join(casa, 'tesi (2).txt'), nome: 'tesi (2).txt', cambiato: 'tesi.txt' });
  assert.equal(readFileSync(p, 'utf8'), 'un\'altra');
  assert.equal(readFileSync(join(casa, 'tesi (2).txt'), 'utf8'), 'la mia');
});

test('una cartella torna intera, anche se quella che la conteneva non c\'è più, e il numero va dopo tutto il suo nome', soloLinux, async () => {
  const { casa, trashItem } = ambiente();
  const C = nuovo();
  const dir = join(casa, 'foto', 'v1.0 mare');
  scrivi(join(dir, 'sotto', 'a.jpg'), 'a');
  const voce = await C.cestina(dir, { trashItem });
  assert.equal(voce.cartella, true);
  rmSync(join(casa, 'foto'), { recursive: true });
  assert.equal((await C.rimetti([voce]))[0].percorso, dir);
  assert.equal(readFileSync(join(dir, 'sotto', 'a.jpg'), 'utf8'), 'a');

  const altra = await C.cestina(dir, { trashItem });
  mkdirSync(dir, { recursive: true });
  assert.equal((await C.rimetti([altra]))[0].nome, 'v1.0 mare (2)');
});

test('lo stesso percorso tolto due volte: ogni «Rimetti» riporta il suo file, e senza dire quale torna l\'ultimo', soloLinux, async () => {
  const { casa, trashItem, avanti } = ambiente();
  const C = nuovo();
  const p = scrivi(join(casa, 'nota.txt'), 'prima');
  const uno = await C.cestina(p, { trashItem });
  avanti(60);
  scrivi(p, 'seconda');
  await C.cestina(p, { trashItem });
  await C.rimetti([uno]);
  assert.equal(readFileSync(p, 'utf8'), 'prima');
  rmSync(p);
  const { file, altri } = await C.cerca([p]);
  assert.deepEqual(altri, []);
  await C.rimetti(file);
  assert.equal(readFileSync(p, 'utf8'), 'seconda');
});

test('svuotato il cestino, il file non torna e lo dice; quello di un altro con lo stesso nome non si prende', soloLinux, async () => {
  const { casa, cestino, trashItem, avanti } = ambiente();
  const C = nuovo();
  const p = scrivi(join(casa, 'nota.txt'), 'mia');
  const voce = await C.cestina(p, { trashItem });
  for (const d of ['files', 'info']) for (const n of readdirSync(join(cestino, d))) rmSync(join(cestino, d, n));
  avanti(3600);
  // L'orologio del disco va a scatti di qualche millisecondo: il file nuovo deve nascere dopo lo spostamento.
  await new Promise((r) => setTimeout(r, 30));
  scrivi(p, 'di dopo');
  // Il disco ridà spesso al file nuovo il numero di quello cancellato: qui si forza, perché non sia un caso.
  const conIlSuoNumero = { ...voce, ino: String(statSync(p, { bigint: true }).ino) };
  const manca = [{ ok: false, nome: 'nota.txt', perche: C.PERCHE.manca }];
  assert.deepEqual(await C.rimetti([conIlSuoNumero]), manca, 'il file nuovo al suo posto non è quello tolto');
  await trashItem(p);
  assert.deepEqual(await C.rimetti([conIlSuoNumero]), manca, 'nemmeno quando è nel cestino');
  assert.equal(existsSync(p), false);
});

test('a parole: senza nomi torna tutta l\'ultima cancellazione, e un secondo «rimettilo» non risale a una più vecchia', soloLinux, async () => {
  const { casa, trashItem } = ambiente();
  const C = nuovo();
  const vecchio = scrivi(join(casa, 'vecchio.txt'), 'v');
  await C.cestina(vecchio, { trashItem });
  const lotto = C.nuovoLotto();
  const due = ['a.txt', 'b.txt'].map((n) => scrivi(join(casa, n), n));
  for (const p of due) await C.cestina(p, { lotto, trashItem });
  C.nuovoLotto(); // una cancellazione cominciata e fallita non cambia qual è l'ultima
  const { file } = await C.cerca([]);
  assert.deepEqual(file.map((f) => f.percorso), due);
  assert.ok((await C.rimetti(file)).every((r) => r.ok));
  assert.deepEqual((await C.cerca([])).file, []);
  assert.equal(existsSync(vecchio), false);
});

test('a parole, dopo un riavvio: il nome intero, senza estensione o senza accenti lo ritrova nel cestino', soloLinux, async () => {
  const { casa, trashItem } = ambiente();
  const p = scrivi(join(casa, 'Documenti', 'Bolletta caffè.pdf'), 'x');
  await nuovo().cestina(p, { trashItem });
  for (const chiesto of [p, 'Bolletta caffè.pdf', 'bolletta caffe', join(casa, 'altrove', 'Bolletta caffè.pdf')]) {
    const C = nuovo();
    assert.deepEqual((await C.cerca([chiesto])).file.map((f) => f.percorso), [p], chiesto);
    assert.deepEqual((await C.cerca([])).file, [], 'riavviato, «l\'ultima cosa» non si sa');
  }
  const C = nuovo();
  assert.deepEqual((await C.cerca(['bolletta'])).mancanti, ['bolletta'], 'un pezzo di nome vale solo per ciò che ha tolto Filo');
  assert.ok((await C.rimetti((await C.cerca(['bolletta caffe'])).file))[0].ok);
  assert.equal(existsSync(p), true);
});

test('a parole, più file con quel nome: torna l\'ultimo tolto, e lo si sa', soloLinux, async () => {
  const { casa, trashItem, avanti } = ambiente();
  const C = nuovo();
  const uno = scrivi(join(casa, 'uno', 'nota.txt'), '1');
  const due = scrivi(join(casa, 'due', 'nota.txt'), '2');
  await C.cestina(uno, { trashItem });
  avanti(60);
  await C.cestina(due, { trashItem });
  const r = await C.cerca(['nota.txt']);
  assert.deepEqual([r.file.map((f) => f.percorso), r.altri], [[due], ['nota.txt']]);
});

// Le due versioni della scheda `$I`: Windows 7 (percorso a misura fissa) e Windows 10.
function schedaWindows(versione, percorso, quando) {
  const testa = Buffer.alloc(versione === 2 ? 28 : 24);
  testa.writeBigUInt64LE(BigInt(versione), 0);
  testa.writeBigUInt64LE(BigInt(quando + 11644473600000) * 10000n, 16);
  if (versione === 2) testa.writeUInt32LE(percorso.length + 1, 24);
  const nome = Buffer.alloc(versione === 2 ? (percorso.length + 1) * 2 : 520);
  nome.write(percorso, 'utf16le');
  return Buffer.concat([testa, nome]);
}
test('il cestino di Windows: la scheda dice percorso e data, e il file accanto torna al suo posto', async () => {
  const C = nuovo();
  const quando = Date.UTC(2026, 11, 23, 10, 30, 5);
  const percorso = 'C:\\Users\\agenti AI\\Download\\bolletta è.pdf';
  for (const v of [1, 2]) assert.deepEqual(C.daSchedaWindows(schedaWindows(v, percorso, quando)), { originale: percorso, quando }, `versione ${v}`);
  assert.equal(C.daSchedaWindows(Buffer.alloc(8)), null);
  assert.equal(C.daSchedaWindows(Buffer.alloc(600)), null);

  const base = cartellaTemporanea('filo-cestino-win-');
  const mio = join(base, 'casa', 'bolletta.pdf');
  mkdirSync(join(base, 'casa'));
  const persona = join(base, '$Recycle.Bin', 'S-1-5-21-1');
  mkdirSync(persona, { recursive: true });
  writeFileSync(join(persona, '$RAB12CD.pdf'), 'bolletta');
  writeFileSync(join(persona, '$IAB12CD.pdf'), schedaWindows(2, mio, quando));
  writeFileSync(join(persona, 'desktop.ini'), '');
  const voci = await C.vociWindows([join(base, '$Recycle.Bin'), join(base, 'non-c-e')]);
  assert.equal(voci.length, 1);
  const { file } = await C.cerca(['bolletta'], { voci });
  assert.equal((await C.rimetti(file, { voci }))[0].percorso, mio);
  assert.equal(readFileSync(mio, 'utf8'), 'bolletta');
  assert.deepEqual(readdirSync(persona), ['desktop.ini']);
});

test('nel cestino del Mac vale il nome con l\'ora di quello spostamento, poi il nome esatto', () => {
  const { scegliSulMac } = nuovo();
  const quando = new Date(2026, 11, 23, 15, 4, 9).getTime();
  const nomi = ['foto.jpg', 'foto 3.04.09 PM.jpg', 'foto 11.20.00.jpg', 'altro.txt'];
  assert.equal(scegliSulMac(nomi, { nome: 'foto.jpg', quando }), 'foto 3.04.09 PM.jpg');
  assert.equal(scegliSulMac(['foto.jpg', 'foto 15.04.09.jpg'], { nome: 'foto.jpg', quando }), 'foto 15.04.09.jpg');
  assert.equal(scegliSulMac(nomi, { nome: 'foto.jpg', quando: quando + 600000 }), 'foto.jpg');
  assert.equal(scegliSulMac(['caffe\u0300.txt'], { nome: 'caff\u00e8.txt' }), 'caffe\u0300.txt');
  assert.equal(scegliSulMac(['foto di mare.jpg'], { nome: 'foto.jpg', quando }), '');
});

test('riaperta la chat, «Rimetti» ha ancora il file di allora: anche duecento, e non un percorso di rete', () => {
  const E = globalThis.SN_ESITO;
  const RA = globalThis.SN_RIGHE_ATTIVITA;
  const salva = (a) => E.azioneRiaperta(E.voceArchivio(JSON.parse(JSON.stringify(E.voceArchivio(a)))));
  const lungo = `/home/persona/${'cartella con un nome lungo/'.repeat(6)}`;
  const cestinati = Array.from({ length: 200 }, (_, i) => ({ percorso: `${lungo}file ${i}.txt`, nome: `file ${i}.txt`, ino: String(10 ** 15 + i), quando: 1766480000000 }));
  const a = { type: 'ELIMINA_FILE', percorsi: cestinati.map((c) => c.percorso), _executed: true, _output: { eliminati: cestinati.map((c) => c.nome), falliti: [], perSempre: false, cestinati } };
  assert.ok(RA.bottoneSotto(a));
  const r = salva(a);
  assert.ok(r && RA.bottoneSotto(r));
  assert.deepEqual(r._output.cestinati, cestinati.map(({ percorso, ino, quando }) => ({ percorso, ino, quando })));
  assert.equal(salva({ ...a, _output: { ...a._output, rimessi: true } })._output.rimessi, true, 'usato, non torna da premere');

  const uno = (percorso) => ({ ...a, percorsi: [percorso], _output: { eliminati: ['x'], falliti: [], cestinati: [{ percorso, ino: 'abc', quando: 'ieri' }] } });
  assert.deepEqual(salva(uno('C:\\Users\\a\\x.txt'))._output.cestinati, [{ percorso: 'C:\\Users\\a\\x.txt', ino: '', quando: 0 }]);
  for (const p of ['\\\\host\\x.txt', '//host/x.txt', 'x.txt']) assert.ok(!RA.bottoneSotto(salva(uno(p)) || {}), p);
  assert.ok(!RA.bottoneSotto({ type: 'ELIMINA_FILE', _executed: true, _output: { eliminati: ['x'], falliti: [], perSempre: true } }), 'per sempre non si rimette');
});

test('la riga del diario dice il file, il nome nuovo e quanti non sono tornati; il turno riparte solo se c\'è da spiegare', () => {
  const RA = globalThis.SN_RIGHE_ATTIVITA;
  const L = globalThis.SN_ACTION_LEVELS;
  const riga = (output) => RA.riga({ type: 'RIMETTI_FILE', _executed: true, _output: output }).text;
  assert.equal(riga({ rimessi: [{ nome: 'a.txt' }], falliti: [] }), 'Rimesso al suo posto «a.txt»');
  assert.equal(riga({ rimessi: [{ nome: 'a (2).txt', cambiato: 'a.txt' }], falliti: [] }), 'Rimesso al suo posto «a.txt» col nome «a (2).txt»');
  assert.equal(riga({ rimessi: [{ nome: 'a' }, { nome: 'b' }], falliti: [{ nome: 'c' }] }), 'Rimessi al loro posto 2 elementi · 1 non riusciti');
  const secca = (output, executed = true) => L.parlaDaSe('RIMETTI_FILE', { executed, output });
  assert.equal(secca({ rimessi: [{ nome: 'a' }], falliti: [] }), true);
  for (const o of [{ rimessi: [{ nome: 'a', cambiato: 'b' }], falliti: [] }, { rimessi: [{ nome: 'a' }], falliti: [{ nome: 'c' }] }, { rimessi: [{ nome: 'a' }], falliti: [], altri: ['a'] }]) assert.equal(secca(o), false);
  assert.equal(secca({ rimessi: [], falliti: [] }, false), false);
  assert.equal(L.costoFor({ type: 'RIMETTI_FILE' }), 1);
  assert.match(L.describe({ type: 'RIMETTI_FILE', percorsi: ['a.txt'] }), /Rimettere al suo posto dal cestino:\n.*a\.txt/);
});

// Chi sposta nel cestino passa di qui, o «rimettilo» non sa di quel file.
test('sentinella: nel cestino del sistema si entra solo da cestino.js', () => {
  const trovati = [];
  const giro = (dir) => {
    for (const v of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, v.name);
      if (v.isDirectory()) giro(p);
      else if (p.endsWith('.js') && /shell\.trashItem|\.trashItem\(/.test(readFileSync(p, 'utf8'))) trovati.push(basename(p));
    }
  };
  giro(SRC);
  assert.deepEqual(trovati, ['cestino.js']);
});

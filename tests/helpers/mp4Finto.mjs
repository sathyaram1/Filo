// Un MP4 vero con una traccia AAC di silenzio lunga quanto si vuole e `peso` byte di «video» in mezzo: la durata e il
// peso si scelgono senza tenere un file nel repo né un programma che lo faccia.

const RATE = 16000;
const PER_FOTOGRAMMA = 1024;
// Un fotogramma AAC-LC mono di silenzio.
const SILENZIO = Buffer.from([0x00, 0xc8, 0x00, 0x80, 0x23, 0x80]);

const u32 = (...n) => { const b = Buffer.alloc(4 * n.length); n.forEach((x, i) => b.writeUInt32BE(x, i * 4)); return b; };
const scatola = (tipo, ...parti) => { const c = Buffer.concat(parti); return Buffer.concat([u32(8 + c.length), Buffer.from(tipo, 'latin1'), c]); };

export function mp4DiSilenzio(secondi, peso = 0) {
  const n = Math.ceil((secondi * RATE) / PER_FOTOGRAMMA);
  const durata = n * PER_FOTOGRAMMA;
  const matrice = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
  const esds = scatola('esds', u32(0), Buffer.from([
    3, 25, 0, 0, 0, 4, 17, 0x40, 0x15, 0, 0, 0, 0, 0, 0x3e, 0x80, 0, 0, 0x3e, 0x80, 5, 2, 0x14, 0x08, 6, 1, 2]));
  const mp4a = scatola('mp4a', Buffer.from([0, 0, 0, 0, 0, 0, 0, 1]), u32(0, 0), Buffer.from([0, 1, 0, 16]), u32(0, (RATE << 16) >>> 0), esds);
  const moov = (audioDa) => scatola('moov',
    scatola('mvhd', u32(0, 0, 0, RATE, durata, 0x10000, 0x01000000, 0, 0), matrice, u32(0, 0, 0, 0, 0, 0, 2)),
    scatola('trak',
      scatola('tkhd', u32(7, 0, 0, 1, 0, durata, 0, 0, 0, 0x01000000), matrice, u32(0, 0)),
      scatola('mdia',
        scatola('mdhd', u32(0, 0, 0, RATE, durata, 0x55c40000)),
        scatola('hdlr', u32(0, 0), Buffer.from('soun'), u32(0, 0, 0), Buffer.from([0])),
        scatola('minf',
          scatola('smhd', u32(0, 0)),
          scatola('dinf', scatola('dref', u32(0, 1), scatola('url ', u32(1)))),
          scatola('stbl',
            scatola('stsd', u32(0, 1), mp4a),
            scatola('stts', u32(0, 1, n, PER_FOTOGRAMMA)),
            scatola('stsc', u32(0, 1, 1, n, 1)),
            scatola('stsz', u32(0, SILENZIO.length, n)),
            scatola('stco', u32(0, 1, audioDa)))))));
  const ftyp = scatola('ftyp', Buffer.from('isom'), u32(0x200), Buffer.from('isommp42'));
  const primaDellAudio = ftyp.length + moov(0).length + 8 + peso;
  const audio = Buffer.alloc(n * SILENZIO.length);
  for (let i = 0; i < n; i++) SILENZIO.copy(audio, i * SILENZIO.length);
  return Buffer.concat([ftyp, moov(primaDellAudio), u32(8 + peso + audio.length), Buffer.from('mdat'), Buffer.alloc(peso, 0x5a), audio]);
}

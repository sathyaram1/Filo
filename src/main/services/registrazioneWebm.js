// Riscrive un WebM di MediaRecorder (#2373): toglie la traccia audio o video che l'utente non tiene e scrive la durata,
// che MediaRecorder lascia fuori. Legge e scrive a pezzi, mai il file intero in memoria; un file troncato (Filo chiuso a
// metà) si salva fino all'ultimo pezzo intero. Prove: tests/unit/registrazioneWebm.test.mjs.

const fs = require('node:fs');

const ID = Object.freeze({
  EBML: 0x1a45dfa3, SEGMENTO: 0x18538067, INFO: 0x1549a966, TRACCE: 0x1654ae6b, VOCE: 0xae, NUMERO: 0xd7, TIPO: 0x83,
  CLUSTER: 0x1f43b675, TEMPO: 0xe7, BLOCCO_SEMPLICE: 0xa3, GRUPPO: 0xa0, BLOCCO: 0xa1, SCALA: 0x2ad7b1, DURATA: 0x4489,
  SEEKHEAD: 0x114d9b74, CUES: 0x1c53bb6b,
});
// Un cluster di misura ignota finisce dove comincia un fratello del livello del segmento.
const DEL_SEGMENTO = new Set([ID.CLUSTER, ID.CUES, ID.SEEKHEAD, ID.INFO, ID.TRACCE, 0x1254c367, 0x1941a469, 0x1043a770]);
const TIPO_VIDEO = 1;
const TIPO_AUDIO = 2;
const FINESTRA = 4 * 1024 * 1024;

class Lettore {
  constructor(fh, size) { this.fh = fh; this.size = size; this.da = 0; this.buf = Buffer.alloc(0); }
  async prendi(pos, n) {
    const quanti = Math.max(0, Math.min(n, this.size - pos));
    if (pos >= this.da && pos + quanti <= this.da + this.buf.length) return this.buf.subarray(pos - this.da, pos - this.da + quanti);
    const lungo = Math.max(quanti, FINESTRA);
    const b = Buffer.alloc(Math.min(lungo, this.size - pos));
    const { bytesRead } = await this.fh.read(b, 0, b.length, pos);
    this.da = pos;
    this.buf = b.subarray(0, bytesRead);
    return this.buf.subarray(0, Math.min(quanti, bytesRead));
  }
}

class Scrittore {
  constructor(fh) { this.fh = fh; this.pos = 0; this.coda = []; this.inCoda = 0; this.scritto = 0; }
  aggiungi(b) { this.coda.push(b); this.inCoda += b.length; this.pos += b.length; return this.inCoda >= FINESTRA ? this.svuota() : null; }
  async svuota() {
    if (!this.coda.length) return;
    const b = Buffer.concat(this.coda);
    this.coda = []; this.inCoda = 0;
    await this.fh.write(b, 0, b.length, this.scritto);
    this.scritto += b.length;
  }
}

// Un numero a lunghezza variabile: `conMarca` per gli ID (la marca resta nel valore), senza per le misure.
function vint(b, o, conMarca) {
  if (o >= b.length) return null;
  const primo = b[o];
  let len = 1;
  while (len <= 8 && !(primo & (0x80 >> (len - 1)))) len++;
  if (len > 8 || o + len > b.length) return null;
  let v = conMarca ? primo : primo & (0xff >> len);
  let tuttiUno = v === (0xff >> len);
  for (let i = 1; i < len; i++) { v = v * 256 + b[o + i]; if (b[o + i] !== 0xff) tuttiUno = false; }
  return { v, len, ignota: !conMarca && tuttiUno };
}

async function testa(L, pos) {
  const b = await L.prendi(pos, 12);
  const id = vint(b, 0, true);
  const mis = id && vint(b, id.len, false);
  if (!id || !mis) return null;
  const dati = pos + id.len + mis.len;
  return { id: id.v, inizio: pos, dati, fine: mis.ignota ? null : dati + mis.v };
}

const misura8 = (n) => { const b = Buffer.alloc(8); b[0] = 0x01; b.writeUIntBE(Math.floor(n / 2 ** 24), 1, 3); b.writeUIntBE(n % 2 ** 24, 4, 4); return b; };
const idBuf = (id) => { const b = []; let x = id; while (x > 0) { b.unshift(x & 0xff); x = Math.floor(x / 256); } return Buffer.from(b); };
const elemento = (id, parti) => { const dati = Buffer.concat(parti); return Buffer.concat([idBuf(id), misura8(dati.length), dati]); };
const uint = (b) => { let v = 0; for (const x of b) v = v * 256 + x; return v; };

// I figli di un elemento noto, già letto in `b` (dati soltanto): [{ id, dati: Buffer, tutto: Buffer }].
function figli(b) {
  const out = [];
  let o = 0;
  while (o < b.length) {
    const id = vint(b, o, true);
    const mis = id && vint(b, o + id.len, false);
    if (!id || !mis || mis.ignota) break;
    const d = o + id.len + mis.len;
    if (d + mis.v > b.length) break;
    out.push({ id: id.v, dati: b.subarray(d, d + mis.v), tutto: b.subarray(o, d + mis.v) });
    o = d + mis.v;
  }
  return out;
}

// Il numero di traccia e il tempo relativo di un Block/SimpleBlock.
function delBlocco(dati) {
  const t = vint(dati, 0, false);
  if (!t || dati.length < t.len + 2) return null;
  return { traccia: t.v, tempo: dati.readInt16BE(t.len) };
}

// La sola lettura del file, per riscrivi() e haBlocchi(): ciò che il riquadro offre è ciò che il salvataggio scrive
// (#2972: due letture diverse davano il video per assente quando il primo cluster aveva solo audio).
// Dà in ordine: { tipo: 'testa', tutto }, poi { tipo: 'elemento', id, tutto, dati } per ogni elemento intero del segmento,
// e per ogni cluster 'apri', un { tipo: 'figlio', id, tutto, dati, blocco } per figlio intero, 'chiudi'. Si ferma al troncamento.
async function* pezzi(L, size) {
  const h = await testa(L, 0);
  if (!h || h.id !== ID.EBML || h.fine === null || h.fine > size) throw new Error('non è un WebM');
  const seg = await testa(L, h.fine);
  yield { tipo: 'testa', tutto: Buffer.from(await L.prendi(0, h.fine)) };
  if (!seg || seg.id !== ID.SEGMENTO) throw new Error('WebM senza segmento');
  const fineSeg = seg.fine === null ? size : Math.min(size, seg.fine);
  let p = seg.dati;
  while (p < fineSeg) {
    const e = await testa(L, p);
    if (!e) return;
    if (e.id === ID.CLUSTER) {
      yield { tipo: 'apri' };
      let q = e.dati;
      const limite = e.fine === null ? fineSeg : Math.min(e.fine, fineSeg);
      let troncato = false;
      while (q < limite) {
        const c = await testa(L, q);
        if (!c || c.fine === null) { troncato = !c; break; }
        if (e.fine === null && DEL_SEGMENTO.has(c.id)) break;
        if (c.fine > size) { troncato = true; break; }
        const tutto = Buffer.from(await L.prendi(c.inizio, c.fine - c.inizio));
        const dati = tutto.subarray(c.dati - c.inizio);
        let blocco = null;
        if (c.id === ID.BLOCCO_SEMPLICE) blocco = delBlocco(dati);
        else if (c.id === ID.GRUPPO) { const b = figli(dati).find((f) => f.id === ID.BLOCCO); blocco = b ? delBlocco(b.dati) : null; }
        yield { tipo: 'figlio', id: c.id, tutto, dati, blocco };
        q = c.fine;
      }
      yield { tipo: 'chiudi' };
      if (troncato) return;
      p = q;
      continue;
    }
    if (e.fine === null || e.fine > size) return;
    const tutto = Buffer.from(await L.prendi(e.inizio, e.fine - e.inizio));
    yield { tipo: 'elemento', id: e.id, tutto, dati: tutto.subarray(e.dati - e.inizio) };
    p = e.fine;
  }
}

// { numero di traccia: TIPO_VIDEO | TIPO_AUDIO } dalle voci di Tracks. → [{ voce, num, tipo }]
function voci(dati) {
  return figli(dati).map((f) => {
    if (f.id !== ID.VOCE) return { voce: f, num: null, tipo: 0 };
    const campi = figli(f.dati);
    const num = campi.find((x) => x.id === ID.NUMERO);
    return { voce: f, num: num ? uint(num.dati) : null, tipo: uint((campi.find((x) => x.id === ID.TIPO) || { dati: Buffer.alloc(0) }).dati) };
  });
}

// `tieni`: { video, audio } (di serie tutte e due). → { durataMs, video, audio, byte }
async function riscrivi(sorgente, destinazione, { video = true, audio = true } = {}) {
  const fin = await fs.promises.open(sorgente, 'r');
  let fout = null;
  try {
    const L = new Lettore(fin, (await fin.stat()).size);
    let S = null;
    const tolte = new Set();
    const tenute = { video: false, audio: false };
    let scala = 1_000_000;
    let posDurata = -1;
    let tempoMax = 0;
    let parti = [];
    let tempoCluster = 0;
    let blocchi = 0;
    for await (const x of pezzi(L, L.size)) {
      if (x.tipo === 'testa') {
        fout = await fs.promises.open(destinazione, 'w');
        S = new Scrittore(fout);
        await S.aggiungi(x.tutto);
        // Il segmento resta di misura ignota, come lo scrive MediaRecorder: la sua coda si può ancora troncare.
        await S.aggiungi(Buffer.concat([idBuf(ID.SEGMENTO), Buffer.from([0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff])]));
      } else if (x.tipo === 'apri') {
        parti = []; tempoCluster = 0; blocchi = 0;
      } else if (x.tipo === 'figlio') {
        if (x.id === ID.TEMPO) tempoCluster = uint(x.dati);
        if (x.blocco) {
          if (tolte.has(x.blocco.traccia)) continue;
          tempoMax = Math.max(tempoMax, tempoCluster + x.blocco.tempo);
          blocchi++;
        }
        parti.push(x.tutto);
      } else if (x.tipo === 'chiudi') {
        if (blocchi) await S.aggiungi(elemento(ID.CLUSTER, parti));
      } else if (x.id === ID.TRACCE) {
        const tenuteQui = voci(x.dati).filter(({ num, tipo }) => {
          const via = (tipo === TIPO_VIDEO && !video) || (tipo === TIPO_AUDIO && !audio);
          if (via && num !== null) tolte.add(num);
          else if (tipo === TIPO_VIDEO) tenute.video = true;
          else if (tipo === TIPO_AUDIO) tenute.audio = true;
          return !via;
        });
        await S.aggiungi(elemento(ID.TRACCE, tenuteQui.map((v) => v.voce.tutto)));
      } else if (x.id === ID.INFO) {
        const campi = figli(x.dati).filter((f) => f.id !== ID.DURATA);
        const s = campi.find((f) => f.id === ID.SCALA);
        if (s) scala = uint(s.dati) || scala;
        const durata = Buffer.concat([idBuf(ID.DURATA), Buffer.from([0x88]), Buffer.alloc(8)]);
        const info = elemento(ID.INFO, [...campi.map((f) => f.tutto), durata]);
        posDurata = S.pos + info.length - 8;
        await S.aggiungi(info);
      } else if (x.id !== ID.SEEKHEAD && x.id !== ID.CUES) {
        // Indice e posizioni puntano ai byte di prima: senza, il lettore cerca da sé.
        await S.aggiungi(x.tutto);
      }
    }
    await S.svuota();
    if (posDurata >= 0) {
      const d = Buffer.alloc(8);
      d.writeDoubleBE(tempoMax);
      await fout.write(d, 0, 8, posDurata);
    }
    return { durataMs: Math.round((tempoMax * scala) / 1e6), ...tenute, byte: S.scritto };
  } finally {
    await fin.close().catch(() => {});
    if (fout) await fout.close().catch(() => {});
  }
}

// C'è almeno un blocco intero di quel tipo ('video' | 'audio')? MediaRecorder può consegnare per primo un pezzo di un
// byte solo: un file così ha byte ma niente da salvare, e riscrivi() lo rifiuta. Si ferma al primo blocco trovato.
async function haBlocchi(sorgente, tipo) {
  const voluto = tipo === 'audio' ? TIPO_AUDIO : TIPO_VIDEO;
  let fin = null;
  try {
    fin = await fs.promises.open(sorgente, 'r');
    const size = (await fin.stat()).size;
    const L = new Lettore(fin, size);
    const h = await testa(L, 0);
    if (!h || h.id !== ID.EBML || h.fine === null || h.fine > size) return false;
    const seg = await testa(L, h.fine);
    if (!seg || seg.id !== ID.SEGMENTO) return false;
    const fineSeg = seg.fine === null ? size : Math.min(size, seg.fine);
    const giuste = new Set();
    let p = seg.dati;
    while (p < fineSeg) {
      const e = await testa(L, p);
      if (!e) return false;
      if (e.id === ID.CLUSTER) {
        const limite = e.fine === null ? fineSeg : Math.min(e.fine, fineSeg);
        let q = e.dati;
        while (q < limite) {
          const c = await testa(L, q);
          if (!c || c.fine === null || c.fine > size) return false;
          if (e.fine === null && DEL_SEGMENTO.has(c.id)) break;
          let blocco = null;
          if (c.id === ID.BLOCCO_SEMPLICE) blocco = delBlocco(Buffer.from(await L.prendi(c.dati, c.fine - c.dati)));
          else if (c.id === ID.GRUPPO) {
            const b = figli(Buffer.from(await L.prendi(c.dati, c.fine - c.dati))).find((f) => f.id === ID.BLOCCO);
            blocco = b ? delBlocco(b.dati) : null;
          }
          if (blocco && giuste.has(blocco.traccia)) return true;
          q = c.fine;
        }
        p = q;
        continue;
      }
      if (e.fine === null || e.fine > size) return false;
      if (e.id === ID.TRACCE) {
        for (const f of figli(Buffer.from(await L.prendi(e.dati, e.fine - e.dati)))) {
          if (f.id !== ID.VOCE) continue;
          const campi = figli(f.dati);
          const num = campi.find((x) => x.id === ID.NUMERO);
          const t = uint((campi.find((x) => x.id === ID.TIPO) || { dati: Buffer.alloc(0) }).dati);
          if (num && t === voluto) giuste.add(uint(num.dati));
        }
      }
      p = e.fine;
    }
    return false;
  } catch (_) {
    return false;
  } finally {
    if (fin) await fin.close().catch(() => {});
  }
}

module.exports = { riscrivi, haBlocchi, ID, _interni: { vint, figli, delBlocco } };

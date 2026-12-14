// Deposito a sole aggiunte: record con `id`, una riga JSON ciascuno, in un file per mese dentro una cartella propria.
// Aggiungere e aggiornare accodano una riga senza riscrivere niente; togliere riscrive solo i mesi toccati, così il dato sparisce davvero dal disco.
// Regole: patterns/un-archivio-che-cresce-sta-in-file-suoi-a-sole-aggiunte.md (prove: tests/unit/depositoAggiunte.test.mjs).

'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { perRiga } = require('./leggiARighe');
const Atomica = require('./scritturaAtomica');

const MESE = /^\d{4}-\d{2}$/;
const EST = '.jsonl';

const meseCorrente = () => new Date().toISOString().slice(0, 7);

// Una riga per record: { s: ordine, r: record } alla nascita, { u: id, p: modifica } dopo.
// L'ordine `s` cresce a ogni aggiunta; chi arriva «in coda» (migrazione, importazione) scende sotto il più vecchio.
// Con `leggero(r)` in memoria resta solo quella forma (#1259) più gli ultimi `recenti` interi; l'intero si rilegge
// dalla sua riga con `ricomponi(leggero, dalDisco)`, e le riscritture vanno dal disco a pezzi (`...APezzi`).
// Le modifiche (`aggiorna`) non devono toccare i campi che `leggero` accorcia.
function creaDeposito({ cartella, meseDi, leggero = null, ricomponi = null, recenti = 0 }) {
  const record = new Map(); // id → { r, seq, mese } (+ pos, len della riga intera col modo leggero)
  const mesi = new Map();   // mese → { righe, vivi }
  const interi = new Map(); // id → record intero, i più recenti (modo leggero)
  let maxSeq = 0;
  let minSeq = 1;
  let elenco = null;

  const fileDi = (mese) => path.join(cartella, mese + EST);

  function meseDelRecord(r) {
    let m = null;
    try { m = meseDi(r); } catch (_) { m = null; }
    return typeof m === 'string' && MESE.test(m) ? m : meseCorrente();
  }

  function accoda(mese, testo) {
    try {
      fs.appendFileSync(fileDi(mese), testo, 'utf8');
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      fs.mkdirSync(cartella, { recursive: true });
      fs.appendFileSync(fileDi(mese), testo, 'utf8');
    }
    statoDi(mese).righe += testo.split('\n').length - 1;
  }

  function statoDi(mese) {
    let s = mesi.get(mese);
    if (!s) { s = { righe: 0, vivi: 0 }; mesi.set(mese, s); }
    return s;
  }

  function viviDel(mese) {
    const out = [];
    for (const [id, v] of record) if (v.mese === mese) out.push([id, v]);
    return out.sort((a, b) => a[1].seq - b[1].seq);
  }

  // Riscrive un mese coi soli record che `scegli` tiene (null = via). Prima il disco, poi la memoria.
  function riscriviMese(mese, scegli) {
    if (leggero) throw new Error('deposito leggero: la memoria non ha i record interi, si riscrive a pezzi dal disco');
    const tenuti = [];
    const via = [];
    for (const [id, v] of viviDel(mese)) {
      const r = scegli(id, v);
      if (r) tenuti.push([v, r]); else via.push(id);
    }
    const file = fileDi(mese);
    if (!tenuti.length) {
      try { fs.unlinkSync(file); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      mesi.delete(mese);
    } else {
      const testo = tenuti.map(([v, r]) => JSON.stringify({ s: v.seq, r })).join('\n') + '\n';
      Atomica.scriviSync(file, testo);
      mesi.set(mese, { righe: tenuti.length, vivi: tenuti.length });
    }
    for (const id of via) record.delete(id);
    for (const [v, r] of tenuti) v.r = r;
    elenco = null;
  }

  // Gli aggiornamenti accodano righe: quando un mese ne ha il doppio dei suoi record lo si ricompatta.
  function compattaSeServe(mese) {
    const s = mesi.get(mese);
    if (!s || s.righe <= 2 * s.vivi + 64) return;
    if (leggero) { compattaAPezzi(mese); return; }
    try { riscriviMese(mese, (id, v) => v.r); } catch (e) {
      console.warn('[Filo deposito] compattazione fallita:', e.message || e);
    }
  }

  // `pos`: dove comincia la riga nel file, in byte (BOM compreso), per rileggerla senza scorrere il mese.
  function leggiRiga(mese, s, riga, pos) {
    if (!riga.trim()) return;
    s.righe++;
    let o;
    try { o = JSON.parse(riga); } catch (_) { return; }
    if (!o || typeof o !== 'object') return;
    if (o.r && typeof o.r === 'object' && typeof o.r.id === 'string' && o.r.id) {
      const seq = Number.isFinite(o.s) ? o.s : maxSeq + 1;
      const prima = record.get(o.r.id);
      if (prima) statoDi(prima.mese).vivi--;
      record.set(o.r.id, leggero ? { r: leggero(o.r), seq, mese, pos, len: Buffer.byteLength(riga) } : { r: o.r, seq, mese });
      s.vivi++;
      if (seq > maxSeq) maxSeq = seq;
      if (seq < minSeq) minSeq = seq;
    } else if (typeof o.u === 'string' && o.p && typeof o.p === 'object') {
      const v = record.get(o.u);
      if (v && v.mese === mese) v.r = { ...v.r, ...o.p };
    }
  }

  // Un mese si legge a righe: intero in una stringa, oltre una certa misura non si leggerebbe pi\u00F9 (#1525).
  async function leggiMese(mese) {
    const s = statoDi(mese);
    let pos = 0;
    return perRiga(fileDi(mese), (riga, i) => {
      const qui = pos;
      if (leggero) pos += Buffer.byteLength(riga) + 1;
      const t = i === 0 ? riga.replace(/^\uFEFF/, '') : riga;
      leggiRiga(mese, s, t, qui + (t.length < riga.length ? 3 : 0));
    });
  }

  async function carica() {
    let nomi;
    try { nomi = await fsp.readdir(cartella); } catch (e) {
      if (e.code === 'ENOENT') return;
      throw e;
    }
    for (const nome of nomi.sort()) {
      // Un .tmp è una riscrittura interrotta prima del rename: fa fede il file intero accanto.
      if (nome.endsWith(EST + '.tmp')) {
        try { fs.unlinkSync(path.join(cartella, nome)); } catch (_) {}
        continue;
      }
      if (!nome.endsWith(EST)) continue;
      const mese = nome.slice(0, -EST.length);
      if (!MESE.test(mese)) continue;
      const { aCapo } = await leggiMese(mese);
      // Una riga troncata da un arresto non deve incollarsi alla prossima aggiunta.
      if (!aCapo) fs.appendFileSync(fileDi(mese), '\n', 'utf8');
    }
    for (const mese of [...mesi.keys()]) compattaSeServe(mese);
    elenco = null;
  }

  function tutti() {
    if (!elenco) elenco = [...record.values()].sort((a, b) => b.seq - a.seq).map((v) => v.r);
    return elenco.slice();
  }

  function prendi(id) {
    const v = record.get(id);
    return v ? v.r : null;
  }

  // Ritorna i record davvero aggiunti: un id già presente non si duplica.
  function aggiungiMolti(lista, { inCoda = false } = {}) {
    const perMese = new Map();
    const visti = new Set();
    for (const r of Array.isArray(lista) ? lista : []) {
      if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !r.id) continue;
      if (record.has(r.id) || visti.has(r.id)) continue;
      visti.add(r.id);
      const seq = inCoda ? --minSeq : ++maxSeq;
      const mese = meseDelRecord(r);
      if (!perMese.has(mese)) perMese.set(mese, []);
      perMese.get(mese).push({ r, seq });
    }
    const aggiunti = [];
    for (const [mese, voci] of perMese) {
      const righe = voci.map((x) => JSON.stringify({ s: x.seq, r: x.r }));
      let pos = leggero ? misura(fileDi(mese)) : 0;
      accoda(mese, righe.join('\n') + '\n');
      voci.forEach((x, i) => {
        if (leggero) {
          const len = Buffer.byteLength(righe[i]);
          record.set(x.r.id, { r: leggero(x.r), seq: x.seq, mese, pos, len });
          pos += len + 1;
          if (!inCoda) ricorda(x.r.id, x.r);
        } else record.set(x.r.id, { r: x.r, seq: x.seq, mese });
        aggiunti.push(x.r);
      });
      statoDi(mese).vivi += voci.length;
      elenco = null;
    }
    return aggiunti;
  }

  function aggiungi(r, opzioni) {
    return aggiungiMolti([r], opzioni)[0] || null;
  }

  function aggiorna(id, patch) {
    const v = record.get(id);
    if (!v || !patch || typeof patch !== 'object') return null;
    // undefined non sopravvive a JSON: diventa null, così memoria e disco dicono la stessa cosa.
    const p = {};
    for (const k of Object.keys(patch)) if (k !== 'id') p[k] = patch[k] === undefined ? null : patch[k];
    if (!Object.keys(p).length) return v.r;
    accoda(v.mese, JSON.stringify({ u: id, p }) + '\n');
    v.r = { ...v.r, ...p };
    if (interi.has(id)) interi.set(id, { ...interi.get(id), ...p });
    elenco = null;
    compattaSeServe(v.mese);
    return v.r;
  }

  // `ripulisci(record)` può restituire una copia corretta dei record che restano: i loro mesi si riscrivono insieme.
  function togli(ids, ripulisci) {
    const via = new Set((Array.isArray(ids) ? ids : []).filter((id) => record.has(id)));
    if (!via.size) return 0;
    sostituisci(via, ripulisci);
    return via.size;
  }

  // Una correzione che deve cancellare un testo dal disco non può accodare una riga: il mese si riscrive.
  function riscrivi(ripulisci) {
    return sostituisci(new Set(), ripulisci);
  }

  function sostituisci(via, ripulisci) {
    const toccati = new Set([...via].map((id) => record.get(id).mese));
    const sostituti = new Map();
    if (typeof ripulisci === 'function') {
      for (const [id, v] of record) {
        if (via.has(id)) continue;
        const nuovo = ripulisci(v.r);
        if (nuovo && nuovo !== v.r) { sostituti.set(id, { ...nuovo, id }); toccati.add(v.mese); }
      }
    }
    for (const mese of toccati) {
      riscriviMese(mese, (id, v) => (via.has(id) ? null : (sostituti.get(id) || v.r)));
    }
    return sostituti.size;
  }

  function svuota() {
    let nomi = [];
    try { nomi = fs.readdirSync(cartella); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    for (const nome of nomi) {
      if (!nome.endsWith(EST) && !nome.endsWith(EST + '.tmp')) continue;
      fs.unlinkSync(path.join(cartella, nome));
      const mese = nome.slice(0, nome.indexOf(EST));
      for (const [id, v] of record) if (v.mese === mese) record.delete(id);
      mesi.delete(mese);
      elenco = null;
    }
    record.clear();
    mesi.clear();
    elenco = null;
  }

  return {
    carica, tutti, prendi, aggiungi, aggiungiMolti, aggiorna, togli, riscrivi, svuota,
    numero: () => record.size,
    cartella: () => cartella,
  };
}

module.exports = { creaDeposito };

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
  // Una stringa accorciata con slice tiene viva quella intera (V8): la forma corta si ricopia, così resta solo lei.
  const corto = (r) => JSON.parse(JSON.stringify(leggero(r)));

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
      record.set(o.r.id, leggero ? { r: corto(o.r), seq, mese, pos, len: Buffer.byteLength(riga) } : { r: o.r, seq, mese });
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
          record.set(x.r.id, { r: corto(x.r), seq: x.seq, mese, pos, len });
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
    interi.clear();
    svuotato++;
    elenco = null;
  }
  // Una riscrittura a pezzi in corso quando si svuota non deve rimettere il mese con la sua rinomina.
  let svuotato = 0;

  // ── Modo leggero: l'intero sta sul disco ─────────────────────────────────

  function misura(file) {
    try { return fs.statSync(file).size; } catch (e) { if (e.code === 'ENOENT') return 0; throw e; }
  }

  function ricorda(id, r) {
    if (!(recenti > 0)) return;
    interi.delete(id);
    interi.set(id, r);
    while (interi.size > recenti) interi.delete(interi.keys().next().value);
  }

  const senzaBom = (s) => (s.charCodeAt(0) === 0xFEFF ? s.slice(1) : s);
  const leggiJson = (t) => { try { const o = JSON.parse(t); return o && typeof o === 'object' ? o : null; } catch (_) { return null; } };

  // Il record intero: dalla sua riga (posizione in memoria), o scorrendo il mese se il file è cambiato sotto.
  async function intero(id) {
    const v = record.get(id);
    if (!v) return null;
    if (!leggero) return v.r;
    if (interi.has(id)) return interi.get(id);
    const { mese, pos, len } = v;
    let r = null;
    try {
      const fh = await fsp.open(fileDi(mese), 'r');
      try {
        const buf = Buffer.alloc(len);
        const { bytesRead } = await fh.read(buf, 0, len, pos);
        const o = bytesRead === len ? leggiJson(buf.toString('utf8')) : null;
        if (o && o.r && o.r.id === id) r = o.r;
      } finally { await fh.close(); }
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (!r) {
      await perRiga(fileDi(mese), (riga) => {
        if (!riga.includes(JSON.stringify(id))) return;
        const o = leggiJson(senzaBom(riga));
        if (o && o.r && o.r.id === id) r = o.r;
      }).catch((e) => { if (e.code !== 'ENOENT') throw e; });
    }
    const ora = record.get(id);
    return r && ora ? ricomponi(ora.r, r) : null;
  }

  // Tutti i record interi, dal disco, nell'ordine di `tutti()`: per chi porta fuori l'archivio (esportazione).
  async function tuttiInteri() {
    if (!leggero) return tutti();
    const trovati = new Map();
    for (const mese of [...mesi.keys()].sort()) {
      await perRiga(fileDi(mese), (riga) => {
        const o = leggiJson(senzaBom(riga));
        if (!o) return;
        if (o.r && typeof o.r.id === 'string') {
          const v = record.get(o.r.id);
          if (v && v.mese === mese) trovati.set(o.r.id, o.r);
        } else if (typeof o.u === 'string' && o.p && typeof o.p === 'object' && trovati.has(o.u)) {
          const v = record.get(o.u);
          if (v && v.mese === mese) trovati.set(o.u, { ...trovati.get(o.u), ...o.p });
        }
      }).catch((e) => { if (e.code !== 'ENOENT') throw e; });
    }
    return [...record.entries()].sort((a, b) => b[1].seq - a[1].seq)
      .map(([id, v]) => (trovati.has(id) ? ricomponi(v.r, trovati.get(id)) : v.r));
  }

  // Una riscrittura alla volta: le posizioni in memoria valgono per il file che c'è.
  let coda = Promise.resolve();
  function inFila(fn) {
    const p = coda.then(fn);
    coda = p.catch(() => {});
    return p;
  }

  // Cede il ciclo degli eventi ogni pochi millisecondi: schede, menu e chat rispondono mentre il mese si rilegge.
  let dalCedere = Date.now();
  function cedi() {
    if (Date.now() - dalCedere < 8) return null;
    return new Promise((ok) => setImmediate(() => { dalCedere = Date.now(); ok(); }));
  }

  // Riscrive un mese leggendolo a righe dal disco. `decidi(riga, pos)` → undefined resta, null via, testo la sostituisce.
  // Prima un giro che decide soltanto; se qualcosa cambia, un secondo che scrive accanto e rinomina. Le righe accodate
  // nel frattempo si copiano in fondo prima della rinomina. Ritorna quante righe sono cambiate.
  // Un mese svuotato mentre lo si rileggeva non è un errore: non c'è più niente da riscrivere.
  async function riscriviDalDisco(mese, decidi) {
    const giro = svuotato;
    try {
      return await riscriviMeseDalDisco(mese, decidi, giro);
    } catch (e) {
      if (e && e.code === 'ENOENT' && giro !== svuotato) { try { fs.unlinkSync(fileDi(mese) + '.tmp'); } catch (_) {} return 0; }
      throw e;
    }
  }

  async function riscriviMeseDalDisco(mese, decidi, giro) {
    const file = fileDi(mese);
    const nuove = new Map();
    let pos = 0;
    await perRiga(file, (riga, i) => {
      const qui = pos;
      pos += Buffer.byteLength(riga) + 1;
      const t = i === 0 ? senzaBom(riga) : riga;
      if (t.trim()) {
        const d = decidi(t, qui + (t.length < riga.length ? 3 : 0));
        if (d !== undefined) nuove.set(i, d);
      }
      return cedi();
    }, { fino: misura(file) });
    if (!nuove.size || giro !== svuotato) return 0;

    const fino = misura(file);
    const tmp = file + '.tmp';
    const ws = fs.createWriteStream(tmp, { encoding: 'utf8' });
    const errore = new Promise((_, ko) => ws.on('error', ko));
    errore.catch(() => {});
    const dove = new Map(); // posizione vecchia → [nuova, lunghezza]
    let scritti = 0;
    let righe = 0;
    pos = 0;
    await perRiga(file, async (riga, i) => {
      const qui = pos;
      pos += Buffer.byteLength(riga) + 1;
      let t = i === 0 ? senzaBom(riga) : riga;
      const vecchia = qui + (t.length < riga.length ? 3 : 0);
      if (nuove.has(i)) t = nuove.get(i);
      if (t === null || !t.trim()) return cedi();
      const len = Buffer.byteLength(t);
      dove.set(vecchia, [scritti, len]);
      scritti += len + 1;
      righe++;
      if (!ws.write(t + '\n')) await Promise.race([new Promise((ok) => ws.once('drain', ok)), errore]);
      return cedi();
    }, { fino });
    await Promise.race([new Promise((ok) => ws.end(ok)), errore]);

    // Da qui alla rinomina niente cede: un'aggiunta non può cadere fra la copia della coda e il file nuovo.
    if (giro !== svuotato) { try { fs.unlinkSync(tmp); } catch (_) {} return 0; }
    const ora = misura(file);
    if (ora > fino) {
      const coda = Buffer.alloc(ora - fino);
      const fd = fs.openSync(file, 'r');
      try { fs.readSync(fd, coda, 0, coda.length, fino); } finally { fs.closeSync(fd); }
      fs.appendFileSync(tmp, coda);
      righe += coda.toString('utf8').split('\n').length - 1;
    }
    if (!righe) {
      fs.unlinkSync(tmp);
      try { fs.unlinkSync(file); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      mesi.delete(mese);
    } else {
      fs.renameSync(tmp, file);
      statoDi(mese).righe = righe;
    }
    for (const v of record.values()) {
      if (v.mese !== mese) continue;
      if (v.pos >= fino) v.pos += scritti - fino;
      else if (dove.has(v.pos)) [v.pos, v.len] = dove.get(v.pos);
    }
    return nuove.size;
  }

  // Toglie i record dalla memoria subito, e dal disco a pezzi: il loro testo non resta in nessuna riga.
  function togliAPezzi(ids) {
    const via = new Set((Array.isArray(ids) ? ids : []).filter((id) => record.has(id)));
    if (!via.size) return Promise.resolve(0);
    const toccati = new Set();
    for (const id of via) {
      const v = record.get(id);
      toccati.add(v.mese);
      statoDi(v.mese).vivi--;
      record.delete(id);
      interi.delete(id);
    }
    elenco = null;
    const chiavi = [...via].map((id) => JSON.stringify(id));
    return inFila(async () => {
      for (const mese of toccati) {
        await riscriviDalDisco(mese, (t) => {
          if (!chiavi.some((k) => t.includes(k))) return undefined;
          const o = leggiJson(t);
          return o && ((o.r && via.has(o.r.id)) || via.has(o.u)) ? null : undefined;
        });
      }
      return via.size;
    });
  }

  // Come `riscrivi`, ma dal disco e a pezzi. `grezza(riga)` falso: la riga non può riguardare `ripulisci` e non si
  // legge nemmeno; `dalMese`: i mesi prima si saltano. `ripulisci` riceve anche le modifiche (`{ ...p }`) come record.
  function riscriviAPezzi(ripulisci, { grezza = null, dalMese = null } = {}) {
    return inFila(async () => {
      const cambiati = new Set();
      for (const mese of [...mesi.keys()].sort()) {
        if (dalMese && mese < dalMese) continue;
        const nuovi = new Map(); // id → campi cambiati
        await riscriviDalDisco(mese, (t) => {
          if (grezza && !grezza(t)) return undefined;
          const o = leggiJson(t);
          if (!o) return undefined;
          const id = o.r && typeof o.r.id === 'string' ? o.r.id : (typeof o.u === 'string' ? o.u : null);
          const prima = o.r || o.p;
          if (!id || !prima || typeof prima !== 'object') return undefined;
          const dopo = ripulisci(prima);
          if (!dopo || dopo === prima) return undefined;
          const campi = nuovi.get(id) || {};
          for (const k of new Set([...Object.keys(prima), ...Object.keys(dopo)])) if (k !== 'id' && dopo[k] !== prima[k]) campi[k] = dopo[k];
          nuovi.set(id, campi);
          return JSON.stringify(o.r ? { s: o.s, r: { ...dopo, id } } : { u: id, p: dopo });
        });
        for (const [id, campi] of nuovi) {
          const v = record.get(id);
          if (!v || v.mese !== mese) continue;
          const pieno = interi.get(id);
          if (pieno) interi.set(id, togliVuoti({ ...pieno, ...campi }));
          v.r = corto(togliVuoti({ ...v.r, ...campi }));
          cambiati.add(id);
        }
        if (nuovi.size) elenco = null;
      }
      return cambiati.size;
    });
  }

  // Un campo che la ripulitura toglie arriva come undefined: sparisce anche dalla memoria.
  function togliVuoti(r) {
    for (const k of Object.keys(r)) if (r[k] === undefined) delete r[k];
    return r;
  }

  // Le righe di modifica si fondono nel loro record e quelle superate spariscono.
  function compattaAPezzi(mese) {
    const s = mesi.get(mese);
    if (!s || s.compattando) return;
    s.compattando = true;
    // La riga viva si riconosce dall'id e dall'ordine, non dalla posizione: dopo una riga troncata dentro una lettera
    // accentata le posizioni contate sul testo letto e quelle contate sul file non coincidono più.
    const tenuti = new Set();
    inFila(() => riscriviDalDisco(mese, (t) => {
      const o = leggiJson(t);
      if (!o) return null;
      if (o.r && typeof o.r.id === 'string') {
        const v = record.get(o.r.id);
        if (!v || v.mese !== mese || (Number.isFinite(o.s) && o.s !== v.seq) || tenuti.has(o.r.id)) return null;
        tenuti.add(o.r.id);
        return JSON.stringify({ s: v.seq, r: ricomponi(v.r, o.r) });
      }
      return null;
    })).catch((e) => console.warn('[Filo deposito] compattazione fallita:', e.message || e))
      .finally(() => { const ora = mesi.get(mese); if (ora) ora.compattando = false; });
  }

  return {
    carica, tutti, prendi, aggiungi, aggiungiMolti, aggiorna, togli, riscrivi, svuota,
    intero, tuttiInteri, togliAPezzi, riscriviAPezzi,
    inAttesa: () => coda,
    numero: () => record.size,
    cartella: () => cartella,
  };
}

module.exports = { creaDeposito };

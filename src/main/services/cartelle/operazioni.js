// Le operazioni dell'app File (#4486): sposta, copia, crea, rinomina, cestina, ruota, e il loro annullo. Niente si
// sovrascrive, ogni gesto è un cambio del filo che si annulla anche il giorno dopo. Le chiamano la pagina
// (handlers/cartelle.js) e la chat (azioni/cartelle.js). Prove: tests/unit/cartelleOperazioni.test.mjs.

'use strict';

const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const Posti = require('./posti');
const Elenco = require('./elenco');
const T = require('./trasferisci');
const { dentro } = require('../dentroCartella');
const { stessoPercorso } = require('../stessoPercorso');

const N = () => globalThis.SN_NOMI_FILE;
const F = () => globalThis.SN_FILE_APP;
// Un disco FAT arrotonda le date a due secondi: di meno, un file mai toccato sembrerebbe cambiato.
const TOLLERANZA_MS = 2500;

const MOTIVI = {
  rete: 'sta su un altro computer', filo: 'è di Filo, con le tue chiavi', sistema: 'è del sistema', posto: 'è una cartella principale del computer',
};
function perche(e) {
  const c = e && e.code;
  if (c === 'ENOSPC' || c === 'EDQUOT') return 'è finito lo spazio sul disco';
  if (c === 'EROFS') return 'quel disco si può solo leggere';
  if (c === 'ENAMETOOLONG') return 'il nome è troppo lungo';
  if (c === 'EFBIG') return 'è troppo grande per quel disco';
  if (c === 'EIO' || c === 'ENODEV' || c === 'ENXIO') return 'il disco non risponde, o è stato staccato';
  return require('../porteUscita').motivoNonEliminato(e);
}
const quanti = (voci, uno, molti) => {
  const n = voci.length;
  const file = voci.every((v) => !v.cartella);
  return n === 1 ? `${uno[voci[0].cartella ? 1 : 0]} «${voci[0].nome}»` : `${molti[file ? 0 : voci.every((v) => v.cartella) ? 1 : 0]} ${n} ${file ? 'file' : voci.every((v) => v.cartella) ? 'cartelle' : 'elementi'}`;
};
const DETTI = {
  sposta: [['Spostato', 'Spostata'], ['Spostati', 'Spostate']], copia: [['Copiato', 'Copiata'], ['Copiati', 'Copiate']],
  cestino: [['Nel cestino', 'Nel cestino'], ['Nel cestino', 'Nel cestino']], perSempre: [['Cancellato', 'Cancellata'], ['Cancellati', 'Cancellate']],
};
const nomeDi = async (dir) => (await Elenco.pezzi(dir)).pop();

// ── I passi: cosa è successo davvero, in forma corta ──

/** I passi uguali fra le stesse due cartelle stanno insieme: novecento file sono una riga sola. */
function accorpa(passi) {
  const out = [];
  for (const p of passi) {
    const u = out[out.length - 1];
    if (u && u.t === p.t && u.da === p.da && u.a === p.a && p.f) u.f.push(...p.f);
    else out.push({ ...p, ...(p.f ? { f: [...p.f] } : {}) });
  }
  return out;
}
const mosso = (da, r) => ({ t: 'mosso', da: path.dirname(da), a: path.dirname(r.a), f: [[path.basename(da), r.nome, r.s, r.m]] });
const copiato = (r) => ({ t: 'copiato', a: path.dirname(r.a), f: [['', r.nome, r.s, r.m]] });

function registra(passi, detto) {
  if (!passi.length) return '';
  const c = { chiave: `file:${crypto.randomUUID().slice(0, 8)}`, prima: { passi: accorpa(passi), pc: os.hostname() }, dopo: detto };
  try { const e = require('../registroCambi').registra({ tipo: 'file', cambi: [c] }); return (e && e.id) || ''; } catch (e) { console.warn('[Filo] file, registro:', e && e.message); return ''; }
}

// ── Cosa si può toccare ──

async function buoni(percorsi, { copia = false } = {}) {
  const ok = []; const falliti = []; const visti = [];
  for (const x of Array.isArray(percorsi) ? percorsi : []) {
    const p = Elenco.risolvi(x);
    const nome = path.basename(String(x || ''));
    if (!p) { falliti.push({ nome, perche: p === null ? MOTIVI.rete : 'non c\'è più' }); continue; }
    if (visti.some((q) => stessoPercorso(q, p))) continue;
    visti.push(p);
    let no = copia ? Posti.chiusa(p) : Posti.intoccabile(p);
    if (copia && !no && require('../datiFilo').relazione(p) === 'antenato') no = 'filo';
    if (no) { falliti.push({ nome, perche: MOTIVI[no] }); continue; }
    try { const st = await fsp.lstat(p); ok.push({ p, nome, cartella: st.isDirectory() }); } catch (e) { falliti.push({ nome, perche: perche(e) }); }
  }
  // Di una cartella e di un file che ci sta dentro basta la cartella.
  return { ok: ok.filter((v) => !ok.some((w) => w !== v && w.cartella && dentro(w.p, v.p, { stretto: true }))), falliti };
}
async function destinazione(v) {
  const p = Elenco.risolvi(v);
  const no = !p ? (p === null ? 'rete' : 'assente') : Posti.intoccabile(p, { contenuto: true });
  if (no) return { no: no === 'assente' ? Elenco.FRASI.assente : `Lì non si può: ${no === 'sistema' ? 'è una cartella del sistema' : no === 'filo' ? 'ci sono i file interni di Filo' : 'sta su un altro computer'}.` };
  try {
    const vero = await fsp.realpath(p);
    if (!(await fsp.stat(p)).isDirectory()) return { no: Elenco.FRASI['non-cartella'] };
    if (Posti.intoccabile(vero, { contenuto: true })) return { no: 'Lì non si può: porta in una cartella del sistema.' };
    return { p };
  } catch (_) { return { no: Elenco.FRASI.assente }; }
}

// ── Le copie che durano ──

const lavori = new Map();
function ferma(id) { const l = lavori.get(String(id || '')); if (l) l.abort(); return !!l; }
/** Le copie in corso su un disco: toglierlo adesso perderebbe file. */
const inCorsoSu = (disco) => [...lavori.values()].filter((l) => l.dove && (dentro(disco, l.dove) || l.da.some((p) => dentro(disco, p))));

const dopo = () => { try { require('./nomi').invecchia(); } catch (_) {} };

/**
 * Porta i file in una cartella. `modo`: 'sposta', 'copia', o '' (stesso disco sposta, altro disco copia).
 * → { ok, frase, dove: { n, p }, arrivati: [percorsi], annulla, falliti, omonimi: [{ nuovo, vecchio, identico }], fermato? }
 */
async function metti(percorsi, dove, { modo = '', avanza = () => {} } = {}) {
  const d = await destinazione(dove);
  if (d.no) return { ok: false, frase: d.no };
  const scelti = await buoni(percorsi, { copia: true });
  const falliti = scelti.falliti;
  const daFare = []; let fermi = 0;
  for (const v of scelti.ok) {
    if (v.cartella && Elenco.eDentroOUguale(v.p, d.p)) { falliti.push({ nome: v.nome, perche: 'una cartella non può entrare in sé stessa' }); continue; }
    let copia = modo === 'copia';
    if (!modo) { try { copia = !(await T.stessoDisco(v.p, d.p)); } catch (e) { falliti.push({ nome: v.nome, perche: perche(e) }); continue; } }
    if (!copia && stessoPercorso(path.dirname(v.p), d.p)) { fermi += 1; continue; }
    const suo = copia ? '' : Posti.intoccabile(v.p);
    if (suo) { falliti.push({ nome: v.nome, perche: MOTIVI[suo] }); continue; }
    daFare.push({ ...v, copia });
  }
  if (!daFare.length) {
    return fermi && !falliti.length ? { ok: true, niente: true, arrivati: scelti.ok.map((v) => v.p), falliti: [] } : { ok: false, falliti, frase: fraseFalliti(falliti) || 'Non c\'è niente da mettere qui.' };
  }
  const id = crypto.randomUUID(); const taglio = new AbortController();
  taglio.dove = d.p; taglio.da = daFare.map((v) => v.p);
  lavori.set(id, taglio);
  const conto = { id, fatti: 0, totali: daFare.length, byte: 0, pesoTotale: 0 };
  const passi = []; const fatti = []; const omonimi = []; let fermato = false; let ultimo = Date.now() + 300;
  const dillo = () => { const t = Date.now(); if (t - ultimo < 150) return; ultimo = t; avanza({ ...conto }); };
  try {
    const lunghi = [];
    for (const v of daFare) if (v.copia || !(await T.stessoDisco(v.p, d.p).catch(() => false))) lunghi.push(v);
    if (lunghi.length) {
      let totali = daFare.length - lunghi.length;
      for (const v of lunghi) { const m = await T.misura(v.p, taglio.signal).catch((e) => { if (e.code === 'FERMATA') throw e; return { file: 1, byte: 0 }; }); totali += m.file; conto.pesoTotale += m.byte; }
      conto.totali = totali;
      const s = await fsp.statfs(d.p).catch(() => null);
      if (s && conto.pesoTotale > s.bavail * s.bsize) {
        return { ok: false, falliti, frase: `Non ci sta: servono ${F().peso(conto.pesoTotale)} e su quel disco ne restano ${F().peso(s.bavail * s.bsize)}.` };
      }
    }
    for (const v of daFare) {
      try {
        const r = await T.porta(v.p, d.p, v.nome, { copia: v.copia, segnale: taglio.signal, avanza: (b) => { conto.byte += b; dillo(); }, unFile: () => { conto.fatti += 1; dillo(); } });
        passi.push(v.copia ? copiato(r) : mosso(v.p, r));
        fatti.push({ ...v, a: r.a, nuovo: r.nome });
        if (!v.copia && !v.cartella) require('../nomiFile').haCambiatoPosto(v.p, r.a);
        if (r.rimasto) falliti.push({ nome: v.nome, perche: 'è stato copiato, ma l\'originale non si lascia togliere' });
        if (r.doppio && !(v.copia && stessoPercorso(path.dirname(v.p), d.p))) omonimi.push({ nuovo: r.a, vecchio: r.doppio.voluto, identico: r.doppio.identico });
      } catch (e) {
        if (e.code === 'FERMATA') { fermato = true; break; }
        falliti.push({ nome: v.nome, perche: perche(e) });
        // Un disco pieno o staccato non migliora col file dopo: gli altri restano dove sono, e lo si dice.
        if (['ENOSPC', 'EDQUOT', 'EROFS', 'EIO', 'ENODEV', 'ENXIO'].includes(e.code)) { for (const w of daFare.slice(daFare.indexOf(v) + 1)) falliti.push({ nome: w.nome, perche: perche(e) }); break; }
      }
    }
  } catch (e) {
    if (e.code !== 'FERMATA') throw e;
    fermato = true;
  } finally { lavori.delete(id); avanza({ ...conto, finito: true }); }
  dopo();
  const qui = await nomeDi(d.p);
  const copie = fatti.filter((v) => v.copia).length;
  const verbo = copie ? 'copia' : 'sposta';
  const detto = { verbo, n: fatti.length, nome: fatti.length === 1 ? fatti[0].nuovo : '', dove: qui.n, misto: copie > 0 && copie < fatti.length };
  const annulla = registra(passi, detto);
  const inizio = !fatti.length ? 'Non è arrivato nessun file' : detto.misto ? `Portati ${fatti.length} elementi` : quanti(fatti, ...DETTI[verbo]);
  const resto = fermato ? ` Fermato: ${daFare.length - fatti.length} su ${daFare.length} non sono arrivati.` : falliti.length ? ` ${fraseFalliti(falliti)}` : '';
  return { ok: fatti.length > 0, frase: inizio, dove: qui, resto: resto.trim(), arrivati: fatti.map((v) => v.a), annulla, falliti, omonimi, fermato, copie };
}
function fraseFalliti(falliti) {
  if (!falliti.length) return '';
  const p = falliti[0].perche; const tutti = falliti.every((f) => f.perche === p);
  if (falliti.length === 1) return `«${falliti[0].nome}» no: ${p}.`;
  return tutti ? `${falliti.length} no: ${p}.` : `${falliti.length} no, per esempio «${falliti[0].nome}»: ${p}.`;
}

/** Il nome scritto da una persona: si toglie solo ciò che un disco non accetta. */
function nomeScritto(v, { ext = '' } = {}) {
  let s = String(v == null ? '' : v).normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  // Lo stesso nome deve valere su una chiavetta che va da un Mac a un PC.
  s = s.replace(/[\\/:*?"<>|]/g, '-').replace(/[. ]+$/, '').trim();
  if (!s || /^\.+$/.test(s)) return '';
  if (ext && !/\.[A-Za-z0-9]{1,10}$/.test(s)) s += ext;
  return N().nonRiservato(s);
}

async function crea(dove, nome = '') {
  const d = await destinazione(dove);
  if (d.no) return { ok: false, frase: d.no };
  const voluto = nomeScritto(nome) || 'Nuova cartella';
  for (let n = 1; n < 1000; n++) {
    const a = path.join(d.p, n === 1 ? voluto : `${voluto} (${n})`);
    try { await fsp.mkdir(a); } catch (e) { if (e.code === 'EEXIST') continue; return { ok: false, frase: `La cartella non si è creata: ${perche(e)}.` }; }
    dopo();
    const qui = await nomeDi(d.p);
    const annulla = registra([{ t: 'creata', a }], { verbo: 'crea', n: 1, nome: path.basename(a), dove: qui.n });
    return { ok: true, a, nome: path.basename(a), frase: `Creata la cartella «${path.basename(a)}»`, dove: qui, annulla, arrivati: [a] };
  }
  return { ok: false, frase: 'La cartella non si è creata.' };
}

async function rinomina(v, nome) {
  const { ok, falliti } = await buoni([v]);
  if (!ok.length) return { ok: false, frase: fraseFalliti(falliti) };
  const { p, cartella, nome: vecchio } = ok[0];
  const ext = cartella ? '' : N().scomponi(vecchio).ext;
  const voluto = nomeScritto(nome, { ext });
  if (!voluto) return { ok: false, frase: 'Scrivi un nome.' };
  if (voluto === vecchio) return { ok: true, niente: true, a: p, nome: vecchio };
  const r = await require('../nomiFile').spostaLibero(p, path.dirname(p), voluto, { cartella });
  if (!r.ok) return { ok: false, frase: `Il nome non è cambiato: ${perche(r.causa)}.` };
  if (!cartella) require('../nomiFile').haCambiatoPosto(p, r.a);
  dopo();
  const st = await fsp.lstat(r.a);
  const annulla = registra([mosso(p, { a: r.a, nome: r.nome, s: cartella ? null : st.size, m: Math.round(st.mtimeMs) })], { verbo: 'rinomina', n: 1, prima: vecchio, nome: r.nome });
  return { ok: true, a: r.a, nome: r.nome, annulla, arrivati: [r.a], frase: r.nome === voluto ? `Adesso si chiama «${r.nome}»` : `C'era già «${voluto}»: questo si chiama «${r.nome}»` };
}

// ── Il cestino ──

// I file che il cestino ha appena rifiutato: solo questi si cancellano per sempre, e solo dopo il sì.
const senzaCestino = new Map();
async function suDiscoEsterno(p) { return (await Posti.dischi({ spazio: false })).some((d) => d.rimovibile && dentro(d.p, p)); }

async function cestina(percorsi, { trashItem = null } = {}) {
  const { ok, falliti } = await buoni(percorsi);
  const C = require('../cestino'); const lotto = C.nuovoLotto();
  const passi = []; const fatti = []; const senza = [];
  for (const v of ok) {
    try {
      const r = await C.cestina(v.p, { lotto, ...(trashItem ? { trashItem } : {}) });
      passi.push({ t: 'cestinato', p: v.p, ino: r.ino, q: r.quando });
      fatti.push(v);
    } catch (e) {
      if (await fsp.lstat(v.p).then(() => true, () => false) && await suDiscoEsterno(v.p)) { senza.push(v.p); senzaCestino.set(v.p, Date.now()); } else falliti.push({ nome: v.nome, perche: perche(e) });
    }
  }
  dopo();
  const annulla = registra(passi, { verbo: 'cestino', n: fatti.length, nome: fatti.length === 1 ? fatti[0].nome : '' });
  return { ok: fatti.length > 0 || senza.length > 0, frase: fatti.length ? quanti(fatti, ...DETTI.cestino) : fraseFalliti(falliti), resto: fatti.length ? fraseFalliti(falliti) : '', annulla, falliti,
    ...(senza.length ? { senzaCestino: senza, conferma: `Su questa chiavetta si cancella per sempre: ${senza.length === 1 ? `«${path.basename(senza[0])}»` : `${senza.length} elementi`}.` } : {}) };
}
async function perSempre(percorsi) {
  const fatti = []; const falliti = [];
  for (const x of Array.isArray(percorsi) ? percorsi : []) {
    const p = Elenco.risolvi(x);
    if (!p || !(Date.now() - senzaCestino.get(p) < 10 * 60_000) || Posti.intoccabile(p)) { falliti.push({ nome: path.basename(String(x || '')), perche: 'non è stato confermato' }); continue; }
    senzaCestino.delete(p);
    try { const st = await fsp.lstat(p); await fsp.rm(p, { recursive: true }); fatti.push({ nome: path.basename(p), cartella: st.isDirectory() }); } catch (e) { falliti.push({ nome: path.basename(p), perche: perche(e) }); }
  }
  dopo();
  return { ok: fatti.length > 0, frase: fatti.length ? `${quanti(fatti, ...DETTI.perSempre)} per sempre` : fraseFalliti(falliti), falliti };
}

/** «Sostituisci» dopo un nome già preso: quello di prima nel cestino, il nuovo prende il suo nome. */
async function sostituisci(coppie, opz = {}) {
  const C = require('../cestino'); const passi = []; const fatti = []; const falliti = []; const arrivati = [];
  for (const c of Array.isArray(coppie) ? coppie : []) {
    const { ok, falliti: no } = await buoni([c && c.nuovo, c && c.vecchio]);
    if (ok.length !== 2) { falliti.push(...no); continue; }
    const [nuovo, vecchio] = ok;
    try {
      const r = await C.cestina(vecchio.p, { ...(opz.trashItem ? { trashItem: opz.trashItem } : {}) });
      passi.push({ t: 'cestinato', p: vecchio.p, ino: r.ino, q: r.quando });
      const s = await T.porta(nuovo.p, path.dirname(vecchio.p), vecchio.nome);
      passi.push(mosso(nuovo.p, s)); fatti.push({ nome: s.nome, cartella: s.cartella }); arrivati.push(s.a);
    } catch (e) { falliti.push({ nome: vecchio.nome, perche: perche(e) }); }
  }
  dopo();
  const annulla = registra(passi, { verbo: 'sostituisci', n: fatti.length, nome: fatti.length === 1 ? fatti[0].nome : '' });
  return { ok: fatti.length > 0, annulla, arrivati, falliti, frase: fatti.length ? `${fatti.length === 1 ? `Sostituito «${fatti[0].nome}»` : `Sostituiti ${fatti.length} file`}: quelli di prima nel cestino` : fraseFalliti(falliti) };
}

async function giraUno(p, giri) {
  const b = await fsp.readFile(p); const st = await fsp.stat(p);
  const r = require('./ruota').ruota(b, giri);
  if (!r) throw Object.assign(new Error('ruota'), { code: 'NON_SI_GIRA' });
  const t = path.join(path.dirname(p), T.PROVVISORIO + crypto.randomBytes(6).toString('hex'));
  try {
    await fsp.writeFile(t, r, { flag: 'wx', mode: st.mode });
    // La data resta quella dello scatto, così la foto non salta di posto; un niente in più dice a chi guarda che è nuova.
    await fsp.utimes(t, st.atime, new Date(st.mtimeMs + 10));
    await fsp.rename(t, p);
  } catch (e) { await fsp.rm(t, { force: true }).catch(() => {}); throw e; }
  const d = await fsp.stat(p);
  return { s: d.size, m: Math.round(d.mtimeMs) };
}
async function ruota(percorsi, giri = 1) {
  const { ok, falliti } = await buoni(percorsi); const passi = []; const fatti = [];
  for (const v of ok) {
    try { const r = await giraUno(v.p, giri); passi.push({ t: 'ruotata', p: v.p, g: giri, ...r }); fatti.push(v); } catch (e) {
      falliti.push({ nome: v.nome, perche: e.code === 'NON_SI_GIRA' ? 'questo tipo di foto non si gira senza rovinarla' : perche(e) });
    }
  }
  const annulla = registra(passi, { verbo: 'ruota', n: fatti.length, nome: fatti.length === 1 ? fatti[0].nome : '' });
  return { ok: fatti.length > 0, annulla, falliti, arrivati: fatti.map((v) => v.p), frase: fatti.length ? (fatti.length === 1 ? `Ruotata «${fatti[0].nome}»` : `Ruotate ${fatti.length} foto`) : fraseFalliti(falliti), resto: fatti.length ? fraseFalliti(falliti) : '' };
}

// ── Annullare ──

async function intatto(p, s, m) {
  const st = await fsp.lstat(p);
  return s == null || (st.size === s && Math.abs(st.mtimeMs - m) <= TOLLERANZA_MS);
}
/** Rimette com'era, dall'ultimo passo al primo. Il rovescio si registra: annullare l'annullo rifà. */
async function annullaPassi(cambio, { trashItem = null } = {}) {
  const { passi = [], pc } = (cambio && cambio.prima) || {};
  if (pc && pc !== os.hostname()) return { ok: false, motivo: 'quei file sono su un altro computer' };
  const rovescio = []; const saltati = []; let fatti = 0; let ragione = 'perché nel frattempo sono cambiati';
  const salta = (nome, r) => { saltati.push(nome); if (r) ragione = `perché ${r}`; };
  const C = require('../cestino');
  for (const x of passi.slice().reverse()) {
    if (x.t === 'cestinato') continue;
    for (const [da, nome, s, m] of (x.f || [['', '', 0, 0]]).slice().reverse()) {
      const a = x.t === 'creata' ? x.a : x.t === 'ruotata' ? x.p : path.join(x.a, nome);
      if (Posti.intoccabile(a)) { salta(path.basename(a)); continue; }
      try {
        if (x.t === 'creata') {
          try { await fsp.rmdir(a); } catch (e) { salta(path.basename(a), e.code === 'ENOTEMPTY' ? 'adesso dentro c\'è qualcosa' : ''); continue; }
          rovescio.unshift({ t: 'tolta', a });
        } else if (x.t === 'tolta') {
          await fsp.mkdir(a); rovescio.unshift({ t: 'creata', a });
        } else if (x.t === 'ruotata') {
          if (!await intatto(a, x.s, x.m)) { salta(path.basename(a)); continue; }
          const r = await giraUno(a, -x.g); rovescio.unshift({ t: 'ruotata', p: a, g: -x.g, ...r });
        } else if (!await intatto(a, s, m)) { salta(nome); continue; } else if (x.t === 'copiato') {
          const r = await C.cestina(a, trashItem ? { trashItem } : {}); rovescio.unshift({ t: 'cestinato', p: a, ino: r.ino, q: r.quando });
        } else {
          await fsp.mkdir(x.da, { recursive: true });
          const r = await T.porta(a, x.da, da);
          if (!r.cartella) require('../nomiFile').haCambiatoPosto(a, r.a);
          rovescio.unshift(mosso(a, r));
        }
        fatti += 1;
      } catch (e) { salta(path.basename(a), perche(e)); }
    }
  }
  // Il cestino per ultimo: chi ha preso il posto di quei file se n'è appena andato.
  const giu = passi.filter((x) => x.t === 'cestinato' && !Posti.intoccabile(x.p));
  if (giu.length) {
    const esiti = await C.rimetti(giu.map((x) => ({ percorso: x.p, ino: x.ino, quando: x.q })));
    for (const r of esiti) {
      if (!r.ok) { salta(r.nome, r.perche); continue; }
      const st = await fsp.lstat(r.percorso).catch(() => null);
      fatti += 1;
      // Rifare dopo vuol dire ributtarlo: lo stesso passo di una copia annullata.
      rovescio.unshift({ t: 'copiato', a: path.dirname(r.percorso), f: [['', path.basename(r.percorso), st && !st.isDirectory() ? st.size : null, st ? Math.round(st.mtimeMs) : 0]] });
    }
  }
  dopo();
  if (!fatti) return { ok: false, motivo: saltati.length === 1 ? `«${saltati[0]}» non si rimette, ${ragione}` : ragione.replace(/^perché /, '') };
  registra(rovescio, { ...(cambio.dopo || {}), indietro: !(cambio.dopo && cambio.dopo.indietro) });
  return { ok: true, saltati, perche: ragione };
}

module.exports = { metti, crea, rinomina, cestina, perSempre, sostituisci, ruota, annullaPassi, ferma, inCorsoSu, nomeScritto, fraseFalliti };

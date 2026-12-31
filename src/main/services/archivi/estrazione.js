// Estrarre da un archivio (#3496): prima i conti (spazio, dimensione dichiarata, programmi), poi in una cartella di
// appoggio accanto alla destinazione, e solo alla fine al suo posto con un nome libero. Niente si sovrascrive, niente
// esce dalla cartella scelta, e una volta fatta si annulla. Prove: tests/unit/archivi.test.mjs, tests/archivi.spec.mjs.
'use strict';

const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const R = require('./registro');
const Lavori = require('./lavori');
const D = require('./destinazione');

const MB = 1024 * 1024;
// Lo spazio che resta libero dopo: un disco pieno fino all'ultimo byte ferma il computer.
const RISERVA = 200 * MB;
// Un testo si comprime anche cento volte; mille è il massimo di uno zip e lo raggiunge solo chi vuole riempire un disco.
const VOLTE_SOSPETTE = 200;
const SOSPETTO_DA = 1024 * MB;

const NomiFile = () => require('../nomiFile');
const misura = (byte) => (globalThis.SN_NUMERI || (require('../../../shared/numeri'), globalThis.SN_NUMERI)).byte(byte);

// Le voci chieste, con ciò che sta dentro le cartelle nominate.
function scelte(voci, nomi) {
  if (!nomi) return voci;
  const presi = new Set(nomi);
  return voci.filter((x) => {
    if (presi.has(x.nome)) return true;
    for (let i = x.nome.lastIndexOf('/'); i > 0; i = x.nome.lastIndexOf('/', i - 1)) if (presi.has(x.nome.slice(0, i))) return true;
    return false;
  });
}

async function libero(dir) {
  try { const s = await fsp.statfs(dir); return Number(s.bavail) * Number(s.bsize); } catch (_) { return Infinity; }
}

/** I conti prima di cominciare: null, o perché no coi numeri. `perAprire`: si guarda un file, non si estrae. */
async function controlla(v, voci, dove, { confermato = false, perAprire = false } = {}) {
  const somma = voci.reduce((n, x) => n + (x.byte || 0), 0);
  const spazio = await libero(dove);
  if (somma + RISERVA > spazio) {
    return { ok: false, motivo: 'spazio', frase: `Non c'è abbastanza spazio: servono ${misura(somma)} e sul disco ce ne sono ${misura(spazio)} liberi.` };
  }
  if (!require('./contenuto').haDettoSi(confermato, 'grande') && somma > SOSPETTO_DA && somma > (v.byte || 1) * VOLTE_SOSPETTE) {
    return {
      ok: false, chiede: 'grande', titolo: perAprire ? 'Aprirlo lo stesso?' : 'Estrarre lo stesso?', okLabel: perAprire ? 'Apri lo stesso' : 'Estrai lo stesso',
      testo: `L'archivio pesa ${misura(v.byte)} e dice di contenere ${perAprire ? `qui ${misura(somma)}` : misura(somma)}. È una sproporzione strana: alcuni archivi sono fatti così apposta per riempire il disco.`,
    };
  }
  return null;
}

/**
 * Estrae `nomi` (null: tutto) dentro `dove`, una cartella che esiste. `togli`: cartella dell'archivio da saltare.
 * → { ok, posti: Map(nome → percorso), cambiati, collegamenti, mancano } o { ok: false, motivo, frase }.
 */
async function estraiIn(v, e, { nomi, dove, togli = '' }) {
  const voci = scelte(e.voci, nomi);
  const collegamenti = scelte(e.collegamenti || [], nomi).map((x) => x.nome);
  const file = voci.filter((x) => !x.cartella);
  const somma = file.reduce((n, x) => n + (x.byte || 0), 0);
  const ignoti = file.some((x) => x.byte == null);
  const deposito = path.join(dove, `.filo-${randomUUID()}`);
  await fsp.mkdir(deposito, { recursive: true });
  const c = new AbortController();
  const lavoro = { fatti: 0, totale: ignoti ? null : somma, ferma: () => c.abort() };
  v.lavoro = lavoro;
  try {
    const nonDetto = Math.max(0, Math.min((await libero(dove)) - RISERVA, (v.byte || 0) * VOLTE_SOSPETTE + SOSPETTO_DA));
    const r = await Lavori.estrai(v.percorso, {
      nomi: nomi ? file.map((x) => x.vero || x.nome) : null, deposito, password: v.password || '',
      // Un file che scrive più di quanto dichiara si ferma qui, prima di riempire il disco.
      limite: ignoti ? nonDetto : somma + MB,
    }, { segnale: c.signal, avanza: (n) => { lavoro.fatti = n; } });
    if (!r.ok) return { ...r, frase: r.motivo === 'fermato' ? 'Estrazione fermata.' : require('./contenuto').frase(r) };
    const usciti = new Map(r.file.map((f) => [f.nome.replace(/^(\.?\/)+/, ''), f]));
    const piano = D.piano(voci, { togli });
    for (const c2 of piano.cartelle) await fsp.mkdir(path.join(dove, c2), { recursive: true });
    const posti = new Map();
    const mancano = [];
    for (const x of file) {
      const f = usciti.get(x.nome);
      if (!f || (x.byte != null && f.byte !== x.byte)) { mancano.push(x.nome); continue; }
      const a = path.join(dove, piano.file.get(x.nome));
      await fsp.rename(path.join(deposito, String(f.pezzo)), a);
      await fsp.chmod(a, 0o644).catch(() => {});
      const quando = x.quando || f.quando;
      if (quando > 0) await fsp.utimes(a, new Date(), new Date(quando)).catch(() => {});
      posti.set(x.nome, a);
    }
    await require('../marcaOrigine').propagaMarca(R.radice(v).percorso, [...posti.values()]);
    return { ok: true, posti, cambiati: piano.cambiati, collegamenti, mancano };
  } catch (err) {
    const motivo = err && err.code === 'ENOSPC' ? 'spazio' : /^E(ACCES|PERM|ROFS)$/.test((err && err.code) || '') ? 'permessi' : 'altro';
    return { ok: false, motivo, frase: motivo === 'spazio' ? 'Il disco si è riempito: ho tolto quello che avevo estratto.' : 'Il computer non lascia scrivere in questa cartella. Scegline un\'altra.' };
  } finally {
    if (v.lavoro === lavoro) v.lavoro = null;
    await fsp.rm(deposito, { recursive: true, force: true }).catch(() => {});
  }
}

// Ciò che si trascina o si estrae non porta con sé le cartelle in cui stava: «A/B/relazione.pdf» esce «relazione.pdf».
function sopraDi(nomi) {
  const pezzi = nomi.map((n) => n.split('/').slice(0, -1));
  const comune = [];
  for (let i = 0; pezzi.every((p) => p[i] !== undefined && p[i] === pezzi[0][i]); i++) comune.push(pezzi[0][i]);
  return comune.join('/');
}

/**
 * «Estrai»: accanto all'archivio, o in `dove`. Più cose vanno in una cartella sola col nome dell'archivio, una sola va
 * così com'è. `confermato`: contenuto.js, haDettoSi.
 * → { ok, percorso, nome, file, gettone, rinominato, cambiati, collegamenti, mancano } | { chiede } | { ok: false, frase }.
 */
async function estrai(v, { nomi = null, dove = null, confermato = false } = {}) {
  const C = require('./contenuto');
  const e = await C.elencoDi(v);
  if (!e.ok) return { ...e, frase: e.frase || C.frase(e) };
  const voci = scelte(e.voci, nomi);
  const file = voci.filter((x) => !x.cartella);
  if (!voci.length) return { ok: false, motivo: 'vuoto', frase: (e.collegamenti || []).length ? 'Non c\'è niente da estrarre: dentro ci sono solo collegamenti ad altri file.' : 'Non c\'è niente da estrarre.' };
  const arrivo = dove || path.dirname(R.radice(v).percorso);
  const no = await controlla(v, file, arrivo, { confermato });
  if (no) return no;
  if (!C.haDettoSi(confermato, 'programmi')) {
    const d = C.domandaProgrammi(v, file.map((x) => x.nome));
    if (d) {
      const uno = d.programmi.length === 1;
      const altri = uno ? '' : ` e altri ${d.programmi.length - 1}`;
      const da = globalThis.SN_ESEGUIBILI.provenienza(d.sito, d.incerto, d.servito, d.nome);
      const coda = `${uno ? 'è un programma' : `${altri} sono programmi`}${da ? `, ${uno ? 'arrivato' : 'arrivati'} ${da}` : ''}. ${uno ? 'Aperto, può cambiare il computer. Estrarlo non lo apre.' : 'Aperti, possono cambiare il computer. Estrarli non li apre.'}`;
      return { ok: false, chiede: 'programmi', titolo: uno ? 'Estrarre un programma?' : 'Estrarre dei programmi?', okLabel: 'Estrai', testo: `«${d.nome}»${uno ? ' ' : ''}${coda}`, parti: ['Nell\'archivio', { citazione: d.nome }, coda] };
    }
  }
  let appoggio;
  try { appoggio = await fsp.mkdtemp(path.join(arrivo, '.filo-estrai-')); await fsp.chmod(appoggio, 0o755).catch(() => {}); } catch (err) {
    return { ok: false, motivo: 'permessi', frase: 'Il computer non lascia scrivere nella cartella dell\'archivio. Scegli tu dove con «Estrai in…».', estraiIn: true };
  }
  try {
    const togli = nomi ? sopraDi(nomi) : D.radiceUnica(e.voci);
    const r = await estraiIn(v, e, { nomi, dove: appoggio, togli });
    if (!r.ok) return r;
    if (!r.posti.size && file.length) return { ok: false, motivo: 'rovinato', frase: 'I file sono rovinati dentro l\'archivio: Filo non riesce a leggerli.' };
    const cima = await fsp.readdir(appoggio);
    const sola = cima.length === 1 && (nomi || file.length === 1) ? cima[0] : '';
    const cartella = !sola || (await fsp.stat(path.join(appoggio, sola))).isDirectory();
    const voluto = sola || D.nomeCartella(path.basename(v.da ? v.da.nome : v.percorso));
    const m = await NomiFile().spostaLibero(sola ? path.join(appoggio, sola) : appoggio, arrivo, voluto, { cartella });
    if (!m.ok) return { ok: false, motivo: 'altro', frase: 'Non sono riuscito a mettere i file al loro posto. Riprova.' };
    v.ultima = { gettone: randomUUID(), radice: m.a, cartella, file: await impronte(m.a) };
    R.salva();
    return {
      ok: true, percorso: m.a, nome: m.nome, cartella, file: r.posti.size, gettone: v.ultima.gettone,
      rinominato: m.nome !== voluto, cambiati: r.cambiati, collegamenti: r.collegamenti, mancano: r.mancano,
    };
  } finally { await fsp.rm(appoggio, { recursive: true, force: true }).catch(() => {}); }
}

/** Una copia di un file accanto a lui (o al suo archivio) col nome voluto o il primo libero. */
async function copiaAccanto(percorso, voluto, dir = path.dirname(percorso)) {
  const appoggio = await fsp.mkdtemp(path.join(dir, '.filo-copia-'));
  try {
    const nome = D.pezzoSicuro(voluto);
    const qui = path.join(appoggio, nome);
    await fsp.copyFile(percorso, qui, fs.constants.COPYFILE_FICLONE);
    const m = await NomiFile().spostaLibero(qui, dir, nome);
    if (!m.ok) throw m.causa || new Error('copia non riuscita');
    return m;
  } finally { await fsp.rm(appoggio, { recursive: true, force: true }).catch(() => {}); }
}

async function impronte(radice) {
  const out = [];
  async function scendi(p, rel) {
    const st = await fsp.lstat(p);
    if (!st.isDirectory()) { out.push([rel, st.size, Math.round(st.mtimeMs)]); return; }
    for (const n of await fsp.readdir(p)) await scendi(path.join(p, n), rel ? `${rel}/${n}` : n);
  }
  await scendi(radice, '');
  return out;
}

/** Mette nel cestino ciò che l'ultima estrazione ha scritto; un file cambiato o aggiunto dopo resta dov'è. */
async function annulla(v, gettone, { trashItem = null } = {}) {
  const u = v.ultima;
  if (!u || u.gettone !== gettone) return { ok: false, frase: 'Questa estrazione è già stata annullata.' };
  let adesso;
  try { adesso = await impronte(u.radice); } catch (_) {
    v.ultima = null;
    R.salva();
    return { ok: false, frase: 'Quello che avevo estratto non è più lì: forse l\'hai spostato.' };
  }
  const prima = new Map(u.file.map(([rel, b, t]) => [rel, `${b}:${t}`]));
  const uguali = adesso.filter(([rel, b, t]) => prima.get(rel) === `${b}:${t}`);
  const Cestino = require('../cestino');
  try {
    if (uguali.length === adesso.length) await Cestino.cestina(u.radice, { trashItem });
    else {
      const lotto = Cestino.nuovoLotto();
      for (const [rel] of uguali) await Cestino.cestina(rel ? path.join(u.radice, rel) : u.radice, { lotto, trashItem });
    }
  } catch (_) { return { ok: false, frase: 'Non sono riuscito a spostare i file nel cestino: sono ancora dove li ho estratti.' }; }
  v.ultima = null;
  R.salva();
  return { ok: true, tolti: uguali.length, rimasti: adesso.length - uguali.length };
}

module.exports = { estrai, estraiIn, controlla, copiaAccanto, annulla, scelte, sopraDi };

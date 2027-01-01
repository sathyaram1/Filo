// I passi che chiedono l'amministratore (#4269), uno alla volta: il permesso, il punto di ripristino, cosa si salta e cosa
// si crede di ciò che torna. Chi li esegue è poteri.js, cosa ci può stare lo decide src/shared/saluteSistema.js.
// Regole: patterns/i-poteri-di-amministratore-hanno-un-elenco-chiuso.md. Prove: tests/unit/saluteGiro.test.mjs.
'use strict';

const SS = () => globalThis.SN_SALUTE_SISTEMA;

// Il copione si ferma da sé al suo massimo; questo vale se non risponde più.
const GIOCO_MS = 2 * 60 * 1000;
const no = (causa, altro) => ({ ok: false, causa, ...altro });

/** Una promessa col suo tempo massimo: allo scadere si va avanti, e ciò che arriva dopo non conta. */
function conTempo(promessa, ms) {
  let t;
  const scade = new Promise((ok) => { t = setTimeout(() => ok(no('tempo')), ms); if (t.unref) t.unref(); });
  return Promise.race([promessa, scade]).finally(() => clearTimeout(t));
}

/**
 * Dalla lettura ai passi possibili, coi programmi guardati uno per uno. `scelte`: gli interruttori di `salute`; `decisi`,
 * `tornati`: i programmi e i driver su cui l'utente ha già deciso.
 */
async function prepara(l, { dip, scelte, aggressivi = [], nominati = [], decisi = [], tornati = [] }) {
  const tutti = l.installati || [];
  // Chi nomina un programma parla solo di quello.
  const candidati = nominati.length ? tutti.filter((p) => nominati.includes(p.id)) : scelte.daTogliere === false ? [] : tutti.filter((p) => SS().candidato(p, aggressivi));
  const programmi = candidati.length ? await dip.dettagli(candidati) : [];
  return Object.assign(l, SS().prepara({ offerte: l.offerte, programmi, uso: l.uso, nominati, scelte, decisi, tornati }));
}

/**
 * Il giro di un lavoro. Il permesso si chiede subito, mentre si libera lo spazio: chi ha detto sì è ancora davanti.
 * → { fai(voce), chiudi() }. `aspetta(sì/no)`: la finestra di Windows è aperta e si aspetta lei.
 */
function giro(voci, { dip, aspetta = async () => {} }) {
  const conPoteri = voci.filter((v) => SS().serveAdmin(v) || v.tipo === 'indietro');
  const suoi = voci.filter((v) => v.tipo === 'programma' && !SS().serveAdmin(v));
  const apri = (v, o) => Promise.resolve(dip.poteri(v, o)).catch((e) => { console.warn('[Filo] salute, poteri:', e?.message || e); return no('poteri'); });
  let risposto = false;
  const admin = conPoteri.length ? apri(conPoteri, {}).then((s) => { risposto = true; return s; }) : null;
  let miei = null;
  let ripristino = null;
  let occupato = false;

  async function passo(s, v, fai = 'passo', ms = SS().massimo(v)) {
    const r = await s.passo({ fai, id: v.id }, ms + GIOCO_MS);
    if (r.causa === 'occupato') occupato = true;
    if (r.dettaglio || r.codice) console.warn(`[Filo] salute, ${v.tipo}:`, r.codice || '', r.dettaglio || '');
    return r;
  }
  async function fai(v) {
    // Chi è rimasto a installare tiene occupato Windows: un secondo installatore farebbe danni a tutti e due.
    if (occupato) return no('occupato');
    if (suoi.includes(v)) {
      miei = miei || apri(suoi, { mio: true });
      const s = await miei;
      return s.ok ? SS().esito(v, await passo(s, v)) : s;
    }
    if (!risposto) await aspetta(true);
    const s = await admin;
    await aspetta(false);
    if (!s.ok) return s;
    if (v.tipo === 'windows') {
      const d = await dip.disco();
      const manca = d ? SS().spazioManca(v, d.liberi) : 0;
      if (manca) return no('spazio', { manca });
    }
    // Un punto solo, prima della prima modifica. Windows si tiene da sé il modo di tornare indietro, gli altri no.
    if (v.tipo !== 'bios' && v.tipo !== 'indietro') {
      ripristino = ripristino || await passo(s, { id: '', tipo: 'ripristino' }, 'ripristino');
      if (!ripristino.ok && v.tipo !== 'windows') return no('ripristino');
    }
    if (v.fonte === 'nvidia') {
      const r = await passo(s, v, 'prepara');
      if (!r.ok || r.gia) return SS().esito(v, r);
      if (!SS().firmaValida(r.firma, v.fonte)) return no('firma');
    }
    return SS().esito(v, await passo(s, v));
  }
  const chiudi = () => { for (const s of [admin, miei]) if (s) s.then((x) => { if (x.ok) x.chiudi(); }); };
  return { fai, chiudi };
}

/**
 * Dopo il riavvio si rilegge: ciò che Windows propone ancora non è andato, il resto sì. Torna false se Windows Update non
 * ha risposto: il resoconto resta com'è e si riprova.
 */
function dopoRiavvio(p, offerte) {
  if (!offerte || !offerte.windows || !offerte.driver) return false;
  const ancora = new Set([...offerte.windows, ...offerte.driver].map((v) => v.uid));
  const resta = [];
  for (const v of p.fatte) {
    if (!v.riavvio) { resta.push(v); continue; }
    if (SS().scoperto(v)) { resta.push({ ...v, riavvio: false, difesa: !!offerte.antivirus && offerte.antivirus.difesa === true }); continue; }
    const letta = v.tipo === 'bios' && v.prima && offerte.bios && offerte.bios.versione;
    // `ora` era letto prima del riavvio: il driver di allora.
    if (letta ? letta !== v.prima : !ancora.has(v.uid)) resta.push({ ...v, riavvio: false, ora: null });
    else p.saltate.push({ id: v.id, tipo: v.tipo, nome: v.nome, causa: 'uguale' });
  }
  p.fatte = resta;
  return true;
}

/** Le offerte dopo un giro: senza ciò che ha installato, e dei driver niente di quel genere, letto prima del cambio. */
function offerteDopo(o, fatte) {
  if (!o || !o.windows || !o.driver) return o;
  const uid = new Set(fatte.map((v) => v.uid).filter(Boolean));
  const classi = new Set(fatte.filter((v) => v.tipo === 'driver').map((v) => v.classe || ''));
  return {
    ...o, windows: o.windows.filter((v) => !uid.has(v.uid)), driver: o.driver.filter((v) => !uid.has(v.uid) && !classi.has(v.classe || '')),
    nvidia: fatte.some(SS().eVideo) ? null : o.nvidia,
  };
}

module.exports = { conTempo, prepara, giro, dopoRiavvio, offerteDopo };

// Una mappa chiave → voce tenuta in memoria e su un file a righe JSON, per chi cambia poche voci di un insieme grande
// (la cache delle risposte, #1258): un cambio accoda una riga, il file si riscrive intero solo quando le righe morte lo
// porterebbero oltre `tetto` o quando un dato deve sparire davvero. Niente electron. Prove: tests/unit/mappaSuDisco.test.mjs.
'use strict';

const fsp = require('node:fs/promises');
const fs = require('node:fs');
const Righe = require('./righeSuDisco');

const { riga } = Righe;
const byte = (s) => Buffer.byteLength(s, 'utf8');

/**
 * Righe: `{k, v}` mette, `{x: [k…]}` toglie, `{u: {k: campi}}` aggiorna dei campi (l'ultimo uso). `file: null` tiene
 * tutto in memoria (l'incognito). Un file che c'è ma non si lascia leggere non si sovrascrive mai.
 */
function crea({ file = null, tetto = Infinity, modo = 0o600 } = {}) {
  const voci = new Map();
  const pesi = new Map();
  let vivi = 0;
  let pesoFile = 0;
  let scrivibile = !!file;
  // Il file ha righe da rifare: una troncata da un arresto, o un'aggiunta fallita a metà.
  let sporco = false;
  let attesa = '';
  const toccate = new Map();
  const fila = Righe.creaFila();
  let caricamento = null;

  function mettiInMemoria(k, v, peso) {
    vivi += peso - (pesi.get(k) || 0);
    voci.set(k, v);
    pesi.set(k, peso);
  }
  function togliDaMemoria(k) {
    if (!voci.has(k)) return false;
    vivi -= pesi.get(k) || 0;
    voci.delete(k);
    pesi.delete(k);
    toccate.delete(k);
    return true;
  }

  function applica(o) {
    if (!o || typeof o !== 'object') return false;
    if (typeof o.k === 'string' && o.v && typeof o.v === 'object') { mettiInMemoria(o.k, o.v, byte(riga({ k: o.k, v: o.v }))); return true; }
    if (Array.isArray(o.x)) { for (const k of o.x) togliDaMemoria(String(k)); return true; }
    if (o.u && typeof o.u === 'object') {
      for (const [k, campi] of Object.entries(o.u)) { const v = voci.get(k); if (v && campi && typeof campi === 'object') Object.assign(v, campi); }
      return true;
    }
    return false;
  }

  function carica() {
    if (!caricamento) {
      caricamento = (async () => {
        if (!file) return;
        try {
          const letto = await Righe.leggi(file, applica);
          if (!letto) return;
          pesoFile = letto.byte;
          if (letto.guasto) sporco = true;
        } catch (e) {
          scrivibile = false;
          console.warn('[mappa su disco] non letta, resta in memoria:', e?.message || e);
        }
      })();
    }
    return caricamento;
  }

  async function rifai() {
    if (!scrivibile) return false;
    let totale = 0;
    // Fra una fetta e l'altra le voci possono cambiare: il peso si corregge voce per voce, e la riga del cambio è già in attesa.
    function* vive() {
      for (const [k, v] of voci) {
        const r = riga({ k, v });
        const p = byte(r);
        vivi += p - (pesi.get(k) || 0);
        pesi.set(k, p);
        totale += p;
        yield r;
      }
    }
    try {
      await Righe.riscrivi(file, vive(), { mode: modo });
      pesoFile = totale;
      sporco = false;
      return true;
    } catch (e) {
      sporco = true;
      console.warn('[mappa su disco] non riscritta:', e?.message || e);
      return false;
    }
  }

  function prendiAttesa() {
    let testo = attesa;
    attesa = '';
    if (toccate.size) {
      const u = Object.fromEntries(toccate);
      toccate.clear();
      testo = riga({ u }) + testo;
    }
    return testo;
  }

  async function svuotaAttesa() {
    const testo = prendiAttesa();
    if (!testo || !scrivibile) return true;
    const n = byte(testo);
    if (sporco || pesoFile + n > tetto) return rifai();
    try {
      await Righe.accoda(file, [testo], { mode: modo });
      pesoFile += n;
      return true;
    } catch (e) {
      sporco = true;
      console.warn('[mappa su disco] riga non aggiunta:', e?.message || e);
      return false;
    }
  }

  let programmata = false;
  function programma() {
    if (programmata) return;
    programmata = true;
    fila.metti(() => { programmata = false; return svuotaAttesa(); });
  }

  /** In memoria subito; sul disco le righe partono insieme, in fila. */
  function cambia({ metti = [], togli = [] } = {}) {
    const tolte = togli.filter((k) => togliDaMemoria(k));
    if (tolte.length) attesa += riga({ x: tolte });
    for (const [k, v] of metti) {
      const r = riga({ k, v });
      mettiInMemoria(k, v, byte(r));
      attesa += r;
    }
    if (attesa && file) programma();
    else if (!file) attesa = '';
  }

  /** Cambia dei campi di una voce (l'ultimo uso): la riga parte col prossimo cambio, una lettura non scrive. */
  function tocca(k, campi) {
    const v = voci.get(k);
    if (!v) return;
    Object.assign(v, campi);
    if (file) toccate.set(k, { ...(toccate.get(k) || {}), ...campi });
  }

  /** Il file intero, solo con le voci vive: quello che è stato tolto sparisce davvero dal disco. Torna se è riuscito. */
  function riscrivi() {
    attesa = '';
    toccate.clear();
    if (!file) return Promise.resolve(true);
    return fila.metti(rifai);
  }

  function svuota() {
    voci.clear();
    pesi.clear();
    toccate.clear();
    attesa = '';
    vivi = 0;
    if (!file || !scrivibile) return Promise.resolve();
    return fila.metti(async () => {
      await fsp.rm(file, { force: true });
      pesoFile = 0;
      sporco = false;
    });
  }

  // Alla chiusura, dove non si aspetta: le righe in attesa, se nessuna scrittura è in volo e il file è sano.
  function chiudiSync() {
    if (!file || !scrivibile || sporco || fila.occupata()) return;
    const testo = prendiAttesa();
    if (!testo || pesoFile + byte(testo) > tetto) return;
    try { fs.appendFileSync(file, testo, { mode: modo }); pesoFile += byte(testo); } catch (_) {}
  }

  return {
    carica,
    cambia,
    tocca,
    riscrivi,
    svuota,
    chiudiSync,
    get: (k) => voci.get(k),
    voci: () => voci.entries(),
    peso: (k) => pesi.get(k) || 0,
    pesoVivo: () => vivi,
    pesoFile: () => pesoFile,
    /** Quando le scritture chieste fin qui sono finite: true se il file è allineato alla memoria. */
    scritto: () => fila.metti(async () => !file || (scrivibile && !sporco)),
  };
}

module.exports = { crea };

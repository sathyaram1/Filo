// Il file che Chrome esporta (#4261): dove nasce, come lo si riconosce e come sparisce. Dentro ci sono le password in
// chiaro: si elimina davvero, non nel cestino, e quello che un arresto lascia indietro lo toglie l'avvio dopo.
'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');
require('../../../shared/csvPassword.js');

const CSV = globalThis.SN_CSV_PASSWORD;
const PASSO_MS = 300;
// Un arresto a metà: il file può nascere anche poco dopo, perché Chrome aspettava la conferma.
const CODA_MS = 15 * 60 * 1000;
// L'orologio di un disco può contare a passi di due secondi.
const SCARTO_MS = 2000;
const attesa = (ms) => new Promise((r) => { setTimeout(r, ms); });
const ESTENSIONE = /\.csv$/i;

/** `cartella()`: la cartella privata di Filo. `cartelle()`: dove l'utente può averlo salvato. */
function crea({ cartella, cartelle = () => [], ora = () => Date.now(), elimina = (f) => fsp.rm(f, { force: true }), passoMs = PASSO_MS }) {
  const segno = () => path.join(cartella(), 'in-corso.json');

  async function leggiSegno() {
    try { return JSON.parse(await fsp.readFile(segno(), 'utf8')); } catch (_) { return null; }
  }
  async function scriviSegno(s) {
    await fsp.mkdir(cartella(), { recursive: true, mode: 0o700 });
    await fsp.writeFile(segno(), JSON.stringify(s), { mode: 0o600 });
  }

  // Su Windows un antivirus può tenere il file per un attimo: si insiste, e si dice «eliminato» solo se non c'è più.
  async function togli(file) {
    for (let i = 0; i < 6; i++) {
      try { await elimina(file); } catch (_) {}
      try { await fsp.access(file); } catch (e) { if (e && e.code === 'ENOENT') return true; }
      await attesa(150 * (i + 1));
    }
    return false;
  }

  async function csvDi(dir) {
    let nomi = [];
    try { nomi = await fsp.readdir(dir); } catch (_) { return []; }
    const out = [];
    for (const n of nomi) {
      if (!ESTENSIONE.test(n)) continue;
      const file = path.join(dir, n);
      try { const s = await fsp.lstat(file); if (s.isFile()) out.push({ file, peso: s.size, quando: Math.max(s.mtimeMs, s.birthtimeMs || 0) }); } catch (_) {}
    }
    return out;
  }

  async function eEsportazione(f) {
    if (!f.peso || CSV.troppoPesante(f.peso)) return '';
    try { const t = await fsp.readFile(f.file, 'utf8'); return CSV.esportazione(t) ? t : ''; } catch (_) { return ''; }
  }

  async function dove(altre) {
    return [...new Set([cartella(), ...cartelle(), ...altre].filter(Boolean).map((d) => path.resolve(d)))];
  }

  /** Comincia un giro: la cartella privata, il segno per l'avvio dopo e i file che c'erano già, che non si toccano. */
  async function apri({ altre = [] } = {}) {
    const dirs = await dove(altre);
    const dal = ora() - SCARTO_MS;
    await scriviSegno({ dal, dirs, daTogliere: ((await leggiSegno()) || {}).daTogliere || [] });
    const prima = new Map();
    for (const d of dirs) for (const f of await csvDi(d)) prima.set(f.file, `${f.peso} ${f.quando}`);
    const nuovi = async () => {
      const out = [];
      for (const d of dirs) for (const f of await csvDi(d)) if (f.quando >= dal && prima.get(f.file) !== `${f.peso} ${f.quando}`) out.push(f);
      return out;
    };

    return {
      privato: path.join(cartella(), `password-${dal}.csv`),
      /** Nato dopo il sì, ovunque sia: solo un file così Filo lo elimina. Uno di prima è dell'utente. */
      async nato(file) {
        const qui = path.resolve(file);
        const f = (await csvDi(path.dirname(qui))).find((x) => path.resolve(x.file) === qui);
        return !!f && f.quando >= dal && prima.get(f.file) !== `${f.peso} ${f.quando}`;
      },
      /** Il primo file nuovo con la forma dell'esportazione, finito di scrivere: { file, testo }, o null se `segnale` ferma. */
      async aspetta(segnale) {
        const pesi = new Map();
        while (!segnale.aborted) {
          for (const f of await nuovi()) {
            const fermo = pesi.get(f.file) === `${f.peso} ${f.quando}`;
            pesi.set(f.file, `${f.peso} ${f.quando}`);
            const testo = fermo ? await eEsportazione(f) : '';
            if (testo && !segnale.aborted) return { file: f.file, testo };
          }
          await attesa(passoMs);
        }
        return null;
      },
      /** Via tutto quello che il giro ha fatto nascere. → i percorsi che non si sono lasciati eliminare. */
      async spazza(anche = []) {
        const via = new Set(anche);
        for (const f of await nuovi()) if (path.dirname(f.file) === path.resolve(cartella()) || await eEsportazione(f)) via.add(f.file);
        const restati = [];
        for (const f of via) if (!await togli(f)) restati.push(f);
        return restati;
      },
      /** Il giro è finito: da qui un file salvato altrove è dell'utente, e Filo svuota solo la sua cartella. */
      async chiudi({ restati = [] } = {}) {
        if (restati.length) await scriviSegno({ dal, dirs: [], daTogliere: restati });
        else await fsp.rm(segno(), { force: true }).catch(() => {});
      },
    };
  }

  /** La cartella di Filo: ciò che ci arriva viene solo dall'esportazione chiesta da lui. */
  async function svuota() {
    for (const f of await csvDi(cartella())) await togli(f.file);
  }

  /** All'avvio: i resti di un giro interrotto. Solo file nati dopo quel sì, con la forma dell'esportazione.
   *  → i file eliminati fuori dalla cartella di Filo, da dire all'utente. */
  async function ripulisci() {
    const s = await leggiSegno();
    await svuota();
    if (!s) return { tolti: [], restati: [] };
    const via = new Set();
    for (const f of Array.isArray(s.daTogliere) ? s.daTogliere : []) {
      if (typeof f === 'string' && ESTENSIONE.test(f) && await fsp.access(f).then(() => true, () => false)) via.add(f);
    }
    const fino = (Number(s.dal) || 0) + CODA_MS;
    for (const d of Array.isArray(s.dirs) ? s.dirs : []) {
      for (const f of await csvDi(d)) if (f.quando >= s.dal && f.quando <= fino && await eEsportazione(f)) via.add(f.file);
    }
    const restati = [];
    for (const f of via) if (!await togli(f)) restati.push(f);
    if (restati.length) await scriviSegno({ ...s, dirs: [], daTogliere: restati });
    else await fsp.rm(segno(), { force: true }).catch(() => {});
    return { tolti: [...via].filter((f) => !restati.includes(f)), restati };
  }

  /** Il file indicato dall'utente → { testo } o { no } col motivo, '' se non è un'esportazione. */
  async function leggiScelto(file) {
    try {
      const s = await fsp.stat(file);
      const troppo = CSV.troppoPesante(s.size);
      if (!s.isFile() || troppo) return { no: troppo };
      const testo = await fsp.readFile(file, 'utf8');
      return CSV.esportazione(testo) ? { testo } : { no: '' };
    } catch (_) { return { no: '' }; }
  }

  return { apri, svuota, ripulisci, togli, leggiScelto };
}

module.exports = { crea, CODA_MS };

// L'originale di un file modificato nel lettore, e le versioni di mezzo (#3493): la copia nasce un attimo prima della prima
// scrittura, fra i dati di Filo e mai accanto al file. In incognito vive solo in memoria. Aprire un file non copia niente.
// Sentinella: tests/unit/originaliFile.test.mjs.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

// Una versione di mezzo per seduta di lavoro: dopo questa pausa, la scrittura dopo tiene com'era.
const PAUSA_MS = 10 * 60 * 1000;
const VERSIONI_MAX = 20;
// Tutte insieme: oltre, escono per prime le copie dei file toccati da più tempo.
const TETTO_BYTE = 1024 * 1024 * 1024;

const inMemoria = new Map();
let coda = Promise.resolve();
const inFila = (fa) => { const g = coda.then(fa); coda = g.catch(() => {}); return g; };

const base = () => path.join(require('electron').app.getPath('userData'), 'originali-file');
function chiaveDi(percorso) {
  const p = path.resolve(String(percorso));
  const uguale = process.platform === 'win32' || process.platform === 'darwin' ? p.toLowerCase() : p;
  return createHash('sha256').update(uguale).digest('hex').slice(0, 32);
}

const vuoto = (percorso) => ({ percorso, originale: null, versioni: [], scrittoAlle: 0, prossima: 1 });

async function leggiIndice(percorso, cartella) {
  try {
    const x = JSON.parse(await fs.promises.readFile(path.join(cartella, 'indice.json'), 'utf8'));
    if (x && Array.isArray(x.versioni)) return { ...vuoto(percorso), ...x };
  } catch (_) {}
  return vuoto(percorso);
}

function deposito(percorso, incognito) {
  const k = chiaveDi(percorso);
  if (incognito) {
    const m = inMemoria.get(k) || { indice: vuoto(percorso), byte: new Map() };
    inMemoria.set(k, m);
    return {
      indice: async () => m.indice,
      metti: async (nome, buf) => { m.byte.set(nome, buf); },
      prendi: async (nome) => m.byte.get(nome) || null,
      via: async (nome) => { m.byte.delete(nome); },
      salva: async (i) => { m.indice = i; },
      svuota: async () => { inMemoria.delete(k); },
    };
  }
  const cartella = path.join(base(), k);
  return {
    indice: () => leggiIndice(percorso, cartella),
    metti: async (nome, buf) => { await fs.promises.mkdir(cartella, { recursive: true }); await fs.promises.writeFile(path.join(cartella, nome), buf); },
    prendi: async (nome) => { try { return await fs.promises.readFile(path.join(cartella, nome)); } catch (_) { return null; } },
    via: async (nome) => { await fs.promises.rm(path.join(cartella, nome), { force: true }); },
    salva: async (i) => { await fs.promises.writeFile(path.join(cartella, 'indice.json'), JSON.stringify(i)); },
    svuota: async () => { await fs.promises.rm(cartella, { recursive: true, force: true }); },
  };
}

// Prima di riscrivere `percorso`: tiene l'originale la prima volta, poi una versione per seduta; se il disco è cambiato
// da quando la pagina l'ha letto (`mtimeNoto`), tiene anche quella e lo dice. Se la copia non riesce, la scrittura non parte.
function primaDiScrivere(percorso, nuovo, { incognito = false, mtimeNoto = 0, adesso = Date.now() } = {}) {
  return inFila(async () => {
    let buf;
    let st;
    try { st = await fs.promises.stat(percorso); buf = await fs.promises.readFile(percorso); } catch (e) {
      if (e && e.code === 'ENOENT') return { fuori: null };
      throw e;
    }
    if (buf.equals(nuovo)) return { fuori: null };
    const d = deposito(percorso, incognito);
    const x = await d.indice();
    const fuori = !!mtimeNoto && st.mtimeMs !== mtimeNoto;
    let tenuta = null;
    if (!x.originale) {
      x.originale = { file: 'originale', quando: adesso, byte: buf.length };
      await d.metti('originale', buf);
    }
    if (fuori || (x.scrittoAlle && adesso - x.scrittoAlle > PAUSA_MS)) {
      tenuta = { id: x.prossima++, quando: fuori ? Math.round(st.mtimeMs) : x.scrittoAlle, byte: buf.length, come: fuori ? 'fuori' : 'prima' };
      await d.metti(`v${tenuta.id}`, buf);
      x.versioni.push(tenuta);
      while (x.versioni.length > VERSIONI_MAX) await d.via(`v${x.versioni.shift().id}`);
    }
    x.scrittoAlle = adesso;
    await d.salva(x);
    if (!incognito && tenuta) sfoltisci().catch(() => {});
    return { fuori: fuori && tenuta ? tenuta.id : null };
  });
}

// { originale: { quando, byte, buffer } | null, versioni: [{ id, quando, byte, come }] }: le versioni dalla più recente.
function leggi(percorso, { incognito = false } = {}) {
  return inFila(async () => {
    const d = deposito(percorso, incognito);
    const x = await d.indice();
    const buffer = x.originale ? await d.prendi('originale') : null;
    return { originale: buffer ? { quando: x.originale.quando, byte: x.originale.byte, buffer } : null, versioni: x.versioni.slice().reverse() };
  });
}

function versione(percorso, id, { incognito = false } = {}) {
  return inFila(async () => {
    const d = deposito(percorso, incognito);
    const x = await d.indice();
    return x.versioni.some((v) => v.id === Number(id)) ? d.prendi(`v${Number(id)}`) : null;
  });
}

const dimentica = (percorso, { incognito = false } = {}) => inFila(() => deposito(percorso, incognito).svuota());

async function sfoltisci(tetto = TETTO_BYTE) {
  let nomi = [];
  try { nomi = await fs.promises.readdir(base()); } catch (_) { return; }
  const tutti = [];
  for (const n of nomi) {
    const x = await leggiIndice('', path.join(base(), n));
    tutti.push({ n, quando: x.scrittoAlle, byte: [x.originale, ...x.versioni].reduce((s, v) => s + ((v && v.byte) || 0), 0) });
  }
  let somma = tutti.reduce((s, x) => s + x.byte, 0);
  for (const x of tutti.sort((a, b) => a.quando - b.quando).slice(0, -1)) {
    if (somma <= tetto) return;
    await fs.promises.rm(path.join(base(), x.n), { recursive: true, force: true });
    somma -= x.byte;
  }
}

// Chiusa l'ultima finestra in incognito, le sue copie se ne vanno.
const dimenticaIncognito = () => inMemoria.clear();

module.exports = { primaDiScrivere, leggi, versione, dimentica, dimenticaIncognito, sfoltisci, chiaveDi };

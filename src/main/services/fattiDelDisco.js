// I fatti del riquadro di conferma che si leggono dal disco (#1908): date, dimensione, quanti file dentro, altre copie,
// cosa c'è adesso in un file che un comando riscrive. Non decide niente: chi chiede e quanto costa sta altrove.
// Le frasi le compone SN_RIQUADRO; prove in tests/unit/fattiDelDisco.test.mjs.

const fsp = require('node:fs/promises');
const nodePath = require('node:path');

const TETTO_CONTEGGIO = 10000;
// Il riquadro non deve aspettare: le copie si cercano per pochi file, solo fra quelli della stessa dimensione.
const COPIE_PER_POCHI = 3;
const COPIE_TETTO_BYTE = 200 * 1024 * 1024;
const COPIE_TETTO_VOCI = 2000;
const VOCI_MAX = 2000;
// Cosa c'è dentro si conta per le prime cartelle: contarle tutte farebbe aspettare il riquadro.
const CONTATE_MAX = 200;
const RIGHE_TETTO_BYTE = 1024 * 1024;

const stato = async (p) => { try { return await fsp.lstat(p); } catch (_) { return null; } };

// Date e dimensione di un file o di una cartella: un orario che il sistema non sa resta fuori.
function vocedi(percorso, st) {
  const cartella = st.isDirectory();
  return {
    percorso, nome: nodePath.basename(percorso), cartella: nodePath.dirname(percorso), tipo: cartella ? 'cartella' : 'file',
    ...(st.birthtimeMs > 0 ? { creato: Math.round(st.birthtimeMs) } : {}), ...(st.mtimeMs > 0 ? { modificato: Math.round(st.mtimeMs) } : {}),
    ...(!cartella && st.isFile() ? { byte: st.size } : {}),
  };
}

// Quanti file ci sono dentro e quanto pesano; oltre il tetto il peso non si sa, e non si dice.
async function contaDentro(dir) {
  let viste = 0;
  let dentro = 0;
  let byte = 0;
  const coda = [dir];
  while (coda.length && viste < TETTO_CONTEGGIO) {
    const cur = coda.shift();
    let voci = [];
    try { voci = await fsp.readdir(cur, { withFileTypes: true }); } catch (_) { voci = []; }
    for (const v of voci) {
      if (viste >= TETTO_CONTEGGIO) break;
      viste += 1;
      const p = nodePath.join(cur, v.name);
      if (v.isDirectory()) { coda.push(p); continue; }
      dentro += 1;
      const st = v.isFile() ? await stato(p) : null;
      if (st) byte += st.size;
    }
  }
  const oltre = viste >= TETTO_CONTEGGIO;
  return { dentro, oltre, ...(oltre ? {} : { byte }) };
}

// Dove l'utente tiene i file: Scrivania, Documenti e Download.
function cartelleDellUtente() {
  try {
    const { app } = require('electron');
    return ['desktop', 'documents', 'downloads'].map((k) => { try { return app.getPath(k); } catch (_) { return ''; } }).filter(Boolean);
  } catch (_) { return []; }
}

// Le altre copie di un file da cancellare: stesso contenuto, accanto e nelle cartelle dell'utente, al primo livello.
async function copieUguali(f, dellUtente) {
  if (!Number.isFinite(f.byte) || f.byte <= 0 || f.byte > COPIE_TETTO_BYTE) return [];
  const cartelle = [...new Set([f.cartella, ...dellUtente])];
  const impronta = async (p) => {
    try { return require('node:crypto').createHash('sha256').update(await fsp.readFile(p)).digest('hex'); } catch (_) { return ''; }
  };
  let mia = null;
  const out = [];
  for (const dir of cartelle) {
    let voci = [];
    try { voci = (await fsp.readdir(dir, { withFileTypes: true })).slice(0, COPIE_TETTO_VOCI); } catch (_) { voci = []; }
    for (const v of voci) {
      if (!v.isFile()) continue;
      const p = nodePath.join(dir, v.name);
      if (p === f.percorso) continue;
      const st = await stato(p);
      if (!st || st.size !== f.byte) continue;
      if (mia === null) mia = await impronta(f.percorso);
      if (mia && (await impronta(p)) === mia) out.push(p);
    }
  }
  return out;
}

// Quello che costa di più leggere: cosa c'è nelle cartelle, e le copie quando i file sono pochi.
async function completa(voci, { dellUtente = cartelleDellUtente() } = {}) {
  for (const f of voci) if (f.tipo === 'cartella') Object.assign(f, await contaDentro(f.percorso));
  if (voci.length > COPIE_PER_POCHI) return voci;
  for (const f of voci) {
    if (f.tipo !== 'file') continue;
    const copie = await copieUguali(f, dellUtente);
    if (copie.length) f.copie = copie;
  }
  return voci;
}

async function righeDi(percorso, st) {
  if (!st.isFile() || st.size > RIGHE_TETTO_BYTE) return null;
  try {
    const t = await fsp.readFile(percorso, 'utf8');
    return t.includes('\u0000') ? null : t.split('\n').filter((r) => r.trim()).length;
  } catch (_) { return null; }
}

// I file che un jolly prende adesso (`rm foto/*.jpg`), come li prende la shell; null se la cartella non si legge.
async function delJolly({ cartella, modello, cosa, maiuscole, nascosti }) {
  let voci = [];
  try { voci = await fsp.readdir(cartella, { withFileTypes: true }); } catch (_) { return null; }
  const m = nascosti && modello === '*.*' ? '*' : modello;
  const re = new RegExp(`^${m.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[\\s\\S]*').replace(/\?/g, '[\\s\\S]')}$`, maiuscole ? 'i' : '');
  return voci.filter((v) => re.test(v.name) && (nascosti || modello.startsWith('.') || !v.name.startsWith('.')) && (cosa === 'tutto' || !v.isDirectory()))
    .map((v) => ({ nome: v.name, percorso: nodePath.join(cartella, v.name) })).sort((a, b) => a.nome.localeCompare(b.nome, 'it'));
}

// Un comando che cancella per sempre ha gli stessi fatti di una cancellazione chiesta in chat; uno che scrive dove si
// decide chi entra dice cosa c'è adesso. I bersagli li trova il classificatore, che scarta già gli altri computer.
async function fattiDelComando(action) {
  const C = globalThis.SN_CMD_CLASSIFY;
  const cmd = String((action && (action.comando ?? action.command ?? action.cmd)) || '').trim();
  if (!C || !cmd) return;
  delete action._cancella;
  delete action._ingressi;
  try {
    if (C.cancellaPerSempre(cmd, action._perimetro)) {
      const detti = C.bersagliCancellati(cmd, action._perimetro);
      const bersagli = [];
      const visti = new Set();
      for (const b of detti.bersagli) {
        // Un jolly che non prende niente, o in una cartella che non si legge, resta col suo nome e la cartella.
        const presi = b.jolly ? await delJolly(b.jolly) : null;
        for (const x of presi && presi.length ? presi : [b]) {
          if (x.percorso && visti.has(x.percorso)) continue;
          visti.add(x.percorso);
          bersagli.push(x);
        }
      }
      const voci = [];
      for (const b of bersagli.slice(0, VOCI_MAX)) {
        const st = b.percorso ? await stato(b.percorso) : null;
        voci.push(st ? { ...vocedi(b.percorso, st), nome: b.nome } : { nome: b.nome, ...(b.jolly ? { cartella: b.jolly.cartella, jolly: true } : {}) });
      }
      await completa(voci.filter((v) => v.percorso).slice(0, CONTATE_MAX));
      action._cancella = { voci, altri: Math.max(0, bersagli.length - VOCI_MAX), completo: detti.completo };
      return;
    }
    const { ingressi } = C.costoDettaglio(cmd, action._perimetro);
    if (!ingressi.length) return;
    action._ingressi = [];
    for (const i of ingressi) {
      const st = nodePath.isAbsolute(i.percorso) ? await stato(i.percorso) : null;
      const righe = st ? await righeDi(i.percorso, st) : null;
      action._ingressi.push({
        ...i, ...(nodePath.isAbsolute(i.percorso) ? { esiste: !!st } : {}), ...(st && st.isDirectory() ? { tipo: 'cartella' } : {}),
        ...(righe !== null ? { righe } : {}), ...(st && st.mtimeMs > 0 ? { modificato: Math.round(st.mtimeMs) } : {}),
      });
    }
  } catch (_) { /* senza fatti il riquadro resta col titolo e le parole */ }
}

module.exports = { vocedi, contaDentro, completa, stato, fattiDelComando };

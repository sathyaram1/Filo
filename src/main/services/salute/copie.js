// Le copie di troppo in custodia (#4270): molte in una scheda sola, ognuna legata alla copia che resta. Di ogni insieme
// uno resta sempre: si guarda prima di togliere, e prima di eliminare se ne rilegge tutto il contenuto.
// Niente electron. Prove: tests/unit/saluteLunga.test.mjs.
'use strict';

const crypto = require('node:crypto');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { impronta } = require('./disco');

const stat = (p) => fsp.lstat(p).catch(() => null);
const uguale = (s, d, m) => !!s && s.isFile() && s.size === d && s.mtimeMs === m;

// `insiemi`: [{ d: misura, h: impronta, resta: { p, m }, via: [{ p, m }] }]. → { id, peso, lasciati } o null se non c'è niente.
async function custodisci({ insiemi, scade, adesso }, { dir, inGit }) {
  const id = crypto.randomUUID();
  const qui = path.join(dir, id);
  const casse = path.join(qui, 'pezzi');
  const pezzi = [];
  let lasciati = 0;
  const git = new Map();
  for (const s of insiemi) {
    const resta = await stat(s.resta.p);
    for (const v of s.via) {
      const x = await stat(v.p);
      const d = path.dirname(v.p);
      if (!git.has(d)) git.set(d, await inGit(v.p));
      if (uguale(resta, s.d, s.resta.m) && uguale(x, s.d, v.m) && x.ino !== resta.ino && !git.get(d)) {
        pezzi.push({ percorso: v.p, file: path.join(casse, String(pezzi.length), path.basename(v.p)), tenuta: s.resta.p, h: s.h, d: s.d });
      } else lasciati += 1;
    }
  }
  if (!pezzi.length) return null;
  await fsp.mkdir(casse, { recursive: true });
  const scheda = { id, tipo: 'doppi', nome: '', percorso: pezzi[0].percorso, peso: 0, ts: adesso, scade, file: casse, pezzi };
  const scrivi = () => require('../scritturaAtomica').scrivi(path.join(qui, 'scheda.json'), JSON.stringify(scheda));
  // La scheda prima dei gesti: se Filo si chiude a metà, ciò che è già qui si sa da dove viene.
  await scrivi();
  const presi = [];
  let causa = null;
  for (const p of pezzi) {
    try {
      await fsp.mkdir(path.dirname(p.file), { recursive: true });
      await fsp.rename(p.percorso, p.file);
      presi.push(p);
    } catch (e) { causa = e; lasciati += 1; }
  }
  if (!presi.length) { await fsp.rm(qui, { recursive: true, force: true }); throw causa; }
  scheda.pezzi = presi;
  scheda.peso = presi.reduce((t, p) => t + p.d, 0);
  scheda.nome = presi.length === 1 ? 'Una copia di troppo' : `${presi.length} copie di troppo`;
  await scrivi();
  return { id, peso: scheda.peso, lasciati, quante: presi.length };
}

const spostaLibero = (...a) => require('../nomiFile').spostaLibero(...a);
async function rimettiUno(p) {
  if (!await stat(p.file)) return true;
  await fsp.mkdir(path.dirname(p.percorso), { recursive: true }).catch(() => {});
  return (await spostaLibero(p.file, path.dirname(p.percorso), path.basename(p.percorso))).ok;
}
// → true se non resta niente in custodia.
async function rimetti(scheda) {
  let tutte = true;
  for (const p of scheda.pezzi) if (!await rimettiUno(p)) tutte = false;
  return tutte;
}
/** Elimina per davvero, e rimette quelle la cui altra copia intanto è sparita o cambiata. → { tornate, finita } */
async function elimina(scheda) {
  const buone = new Map();
  let tornate = 0;
  let finita = true;
  for (const p of scheda.pezzi) {
    if (!await stat(p.file)) continue;
    const k = `${p.tenuta}\n${p.h}`;
    if (!buone.has(k)) buone.set(k, await impronta(p.tenuta) === p.h);
    try {
      if (buone.get(k)) await fsp.rm(p.file);
      else if (await rimettiUno(p)) tornate += 1;
      else finita = false;
    } catch (_) { finita = false; }
  }
  return { tornate, finita };
}

module.exports = { custodisci, rimetti, elimina };

// Dall'indirizzo di uno script registrato durante una prova ai file di src/ da cui nasce (#2502): le pagine filo://, i file
// del main, e il preload dei siti, che gira impacchettato in un file solo scritto fra i dati della prova. Lo usa
// mappaProve.mjs, per chi costruisce la mappa.

import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Si chiedono solo a chi costruisce la mappa: finish:check gira anche da copie degli script senza src/main.
const delMain = (nome) => createRequire(import.meta.url)(`../../src/main/${nome}`);

const PACCHETTO = /[\\/](?:preload-pacchetto|generato)[\\/]([\w-]+\.js)$/;
// Ciò che Electron mette davanti a un modulo che il preload di una pagina di Filo chiede con require (Module.wrapper, in
// lib/renderer/init.ts): gli offset registrati lo contano, e una funzione risultava qualche riga più giù. Un preload in
// sandbox gira senza: sono tutti gli altri *-preload.js, che da lì non possono chiedere file.
const IN_SANDBOX = /\/(?!internal-)[\w-]+-preload\.js$/;
const INVOLUCRO = '(function (exports, require, module, __filename, __dirname, process, global, Buffer) { return function (exports, require, module, __filename, __dirname) { '.length;

/** Gli inizi di riga di un testo, per passare da un offset alla riga (da 1). */
export function iniziDiRiga(testo) {
  const out = [0];
  const t = String(testo || '');
  for (let i = 0; i < t.length; i += 1) if (t.charCodeAt(i) === 10) out.push(i + 1);
  return out;
}

export function rigaDi(inizi, offset) {
  let lo = 0;
  let hi = inizi.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (inizi[mid] <= offset) lo = mid; else hi = mid - 1;
  }
  return lo + 1;
}

/** Il file del repo (a barre normali, sotto src/) di un indirizzo di script, o null. `root` è il repo assoluto. */
function percorsoDaIndirizzo(indirizzo, root) {
  const u = String(indirizzo || '');
  let rel = null;
  if (u.startsWith('filo://')) {
    try {
      const url = new URL(u);
      rel = delMain('percorsoFilo.js').percorsoFilo(url.hostname, decodeURIComponent(url.pathname.replace(/^\/+/, '')));
    } catch (_) { return null; }
  } else {
    let assoluto = u;
    if (u.startsWith('file://')) { try { assoluto = fileURLToPath(u); } catch (_) { return null; } }
    const r = String(root || '').replace(/\\/g, '/').replace(/\/+$/, '');
    const a = assoluto.replace(/\\/g, '/');
    if (!r || !a.toLowerCase().startsWith(`${r.toLowerCase()}/`)) return null;
    rel = a.slice(r.length + 1);
  }
  rel = rel.replace(/\\/g, '/');
  return rel.startsWith('src/') && !rel.split('/').includes('..') ? rel : null;
}

/** Il pacchetto `nome` ricomposto dai sorgenti di `root`: dove sta ogni modulo, e i testi che porta. Null se non è suo. */
function leggiPacchetto(nome, root) {
  const { PACCHETTI, componi } = delMain('preloadPacchetto.js');
  const ingresso = Object.keys(PACCHETTI).find((i) => i.endsWith(`/${nome}`));
  if (!ingresso) return null;
  const { codice, righe, testi } = componi({ radice: root, ingresso });
  const moduli = [...righe].filter(([rel]) => rel.endsWith('.js'))
    .map(([rel, testa]) => ({ rel, testa, inizi: iniziDiRiga(readFileSync(join(root, rel), 'utf8')) }));
  return { inizi: iniziDiRiga(codice), moduli, testi };
}

/**
 * Traduce un indirizzo registrato e i suoi intervalli di offset in coppie `[file, intervalli]` del repo. Nel pacchetto
 * dei siti la riga N di un modulo resta la sua riga N, e cambiano gli offset: si passa dalle righe.
 */
export function traduttore(root) {
  const pacchetti = new Map();
  return (indirizzo, intervalli) => {
    const nome = String(indirizzo || '').match(PACCHETTO)?.[1];
    if (!nome) {
      const rel = percorsoDaIndirizzo(indirizzo, root);
      // Il main registra `file://`, le pagine `filo://`: un percorso semplice è un modulo chiesto dal preload.
      const davanti = /^[a-z]+:\/\//.test(indirizzo) || IN_SANDBOX.test(rel) ? 0 : INVOLUCRO;
      return rel ? [[rel, (intervalli || []).map(([da, a]) => [Math.max(0, da - davanti), a - davanti])]] : [];
    }
    if (!pacchetti.has(nome)) pacchetti.set(nome, leggiPacchetto(nome, root));
    const p = pacchetti.get(nome);
    if (!p) return [];
    const teste = p.moduli.map((m) => m.testa);
    const perFile = new Map();
    for (const [da, a] of intervalli || []) {
      const prima = rigaDi(p.inizi, da);
      if (prima < teste[0]) continue;
      const m = p.moduli[rigaDi(teste, prima) - 1];
      const { inizi } = m;
      // Dopo i moduli c'è il codice del pacchetto, che non viene da nessun file.
      if (prima - m.testa > inizi.length) continue;
      const riga = (r) => Math.min(Math.max(r - m.testa, 1), inizi.length);
      const ultima = riga(rigaDi(p.inizi, Math.max(da, a - 1)));
      if (!perFile.has(m.rel)) perFile.set(m.rel, []);
      perFile.get(m.rel).push([inizi[riga(prima) - 1], ultima < inizi.length ? inizi[ultima] : inizi[ultima - 1] + 1]);
    }
    return [...perFile, ...p.testi.map((t) => [t, []])];
  };
}

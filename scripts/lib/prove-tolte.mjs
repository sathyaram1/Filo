// Le prove del giro cancellate o cambiate dopo la critica (o dopo la pulizia) si rilanciano com'erano, sul
// codice nuovo: una ancora rossa ferma la consegna. Lo usano verify-local e dispatch, anche per la pulizia.
// Regola: patterns/le-prove-di-un-giro-stanno-nel-ramo-e-la-cartella-si-svuota.md.

import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { preparaLancioElectron } from './schermo-virtuale.mjs';
import { diffDopoLaVerifica, soloProveTolte, vociNameStatus } from './solo-tolte.mjs';

const PROVE_GIRO = 'tests/verifica/';
const SHA = /^[0-9a-f]{7,40}$/i;
// Stessa profondità della cartella d'origine, così gli import `../../fixtures/…` risolvono uguali.
// Gitignorata: il salvataggio automatico non deve mai committarla.
export const PREFISSO_RIPRISTINO = '_tolte-';

// Nelle risposte alla critica, in cloud e in locale: chi corregge legge «Expected to fail, but passed» proprio quando ha chiuso la porta.
export const ROSSO_ATTESO_CHIUSO = 'Una prova segnata come rosso atteso (`test.fail`) conta per quello che fa il suo corpo: quando passa («Expected to fail, but passed») la porta è chiusa e la consegna la prende per verde, quindi le togli il segno, o la togli insieme alla prova durevole; quando fallisce come previsto (e Playwright la dà verde) la porta è ancora aperta, e vale come ogni prova rossa.';

const PROVA = /\.spec\.m?js$/;
const CONFIG_PLAYWRIGHT = /^playwright\.config\.[cm]?[jt]s$/;
const nelGiro = (f) => f.startsWith(PROVE_GIRO) && f.split('/').length >= 4
  && !f.split('/').includes('..') && !f.split('/')[2].startsWith(PREFISSO_RIPRISTINO);
const percorsi = (l) => (Array.isArray(l) ? l : []).map((f) => String(f || '').replace(/\\/g, '/'));
const cartellaDi = (f) => String(f).split('/').slice(0, 3).join('/');

/** Dai file cancellati, le prove che Playwright raccoglierebbe dentro tests/verifica/<cartella>/. PURA. */
export function proveTolte(cancellati) {
  return percorsi(cancellati).filter((f) => nelGiro(f) && PROVA.test(f));
}

/** I file di supporto di una cartella del giro (aiuti, pagine, dati): non sono prove, ma le prove li usano. PURA. */
export function supportoDelGiro(files) {
  return percorsi(files).filter((f) => nelGiro(f) && !PROVA.test(f));
}

/** Gli aiuti comuni dei test fuori dalle cartelle del giro (fixture, helpers): anche quelli le prove del giro li usano. PURA. */
export function aiutiFuoriDalGiro(files) {
  return percorsi(files).filter((f) => f.startsWith('tests/') && !f.startsWith(PROVE_GIRO) && !f.startsWith('tests/unit/')
    && !PROVA.test(f) && !f.split('/').includes('..'));
}

const comeTesto = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const CODICE = /\.[cm]?[jt]sx?$/i;
// Anche senza estensione: Playwright risolve `./aiuto` in `aiuto.mjs`.
const nomina = (testo, f) => {
  const nome = f.split('/').pop();
  if (new RegExp(`(?:^|[^\\w.-])${comeTesto(nome)}(?![\\w-])`).test(testo)) return true;
  return CODICE.test(nome) && new RegExp(`/${comeTesto(nome.replace(CODICE, ''))}['"\`]`).test(testo);
};

/**
 * Le prove che usano i file di supporto `cambiati`, anche passando per un altro aiuto: chi nomina il file, nella
 * stessa cartella del giro; per un aiuto comune fuori dal giro, ovunque fra `testi`. `testi`: `[{ path, testo }]`.
 * `via`: per ogni prova, i file da cui dipende. PURA.
 */
export function proveCheDipendono(testi, cambiati) {
  const elenco = (Array.isArray(testi) ? testi : []).filter((t) => t && t.path)
    .map((t) => ({ path: String(t.path).replace(/\\/g, '/'), testo: String(t.testo || '') }));
  const via = {};
  for (const c of [...supportoDelGiro(cambiati), ...aiutiFuoriDalGiro(cambiati)]) {
    const vicino = nelGiro(c) ? (t) => cartellaDi(t.path) === cartellaDi(c) : () => true;
    const raggiunti = new Set([c]);
    for (let nuovi = [c]; nuovi.length;) {
      nuovi = elenco.filter((t) => !raggiunti.has(t.path) && vicino(t)
        // Una prova non la importa nessuno (Playwright lo vieta): il suo nome scritto altrove non è una dipendenza.
        && nuovi.some((n) => !PROVA.test(n) && nomina(t.testo, n))).map((t) => t.path);
      for (const n of nuovi) raggiunti.add(n);
    }
    for (const p of proveTolte([...raggiunti])) (via[p] ||= []).push(c);
  }
  return { prove: Object.keys(via), via };
}

/** Dove una prova tolta torna a vivere per il rilancio. PURA. */
export function percorsoRipristino(prova, etichetta) {
  const parti = String(prova).split('/');
  parti[2] = `${PREFISSO_RIPRISTINO}${parti[2]}-${etichetta}`;
  return parti.join('/');
}

const nomeAiuto = (x) => (x.startsWith(PROVE_GIRO) ? x.split('/').slice(3).join('/') : x);

/**
 * I numeri dei rilievi messi da parte che una prova rossa riproduce, se riproduce solo quelli; [] altrimenti. Ogni caso
 * rosso conta col numero del titolo, o se non ne porta con quelli del nome; senza l'esito per caso decide il nome. Una
 * prova che questa verifica non ha scritto (`vecchie`) porta numeri di una critica passata. PURA.
 */
export function soloDiMessiDaParte(prova, messi, rossi = null, vecchie = []) {
  const m = new Set((Array.isArray(messi) ? messi : []).filter((n) => Number.isInteger(n)));
  if (!m.size || (Array.isArray(vecchie) && vecchie.includes(prova))) return [];
  const delNome = numeriDelNome(prova);
  const gruppi = Array.isArray(rossi) && rossi.length
    ? rossi.map((t) => { const n = numeriDelTitolo(ultimo(t)); return n.length ? n : delNome; })
    : [delNome];
  if (gruppi.some((n) => !n.length || n.some((x) => !m.has(x)))) return [];
  return [...new Set(gruppi.flat())].sort((a, b) => a - b);
}

/**
 * Cosa fare dopo il rilancio. PURA. Una rossa riproduce un rilievo da chiudere, salvo quella che porta solo numeri di
 * rilievi messi da parte: la pulizia l'ha lasciata indietro, e con lei esce. `via`: le prove rilanciate perché è
 * cambiato un file di supporto che usano, con quei file; `numeri`: i posti dei rilievi messi da parte nella critica
 * (assente se non si sanno); `casi`: per prova rossa i titoli dei casi rossi (null senza rapporto); `comando`: come
 * si registra la pulizia; `segnate`: le rosse con un caso segnato come rosso atteso che fallisce come previsto.
 */
export function esitoProveTolte({
  rosse = [], dallaPulizia = [], shaPrima = '', conPulizia = true, messi = 0, via = {}, numeri, casi = {}, vecchie = [], comando = '',
  segnate = [], riparabili = {},
} = {}) {
  if (!rosse.length && !dallaPulizia.length) return { ferma: false, testo: '' };
  // Senza questa riga chi vede «passed» su una prova segnata come rosso atteso crede che il rifiuto sbagli.
  const attese = (Array.isArray(segnate) ? segnate : []).filter((f) => rosse.includes(f) || dallaPulizia.includes(f));
  const segno = attese.length ? [
    `${attese.length === 1 ? 'Una è segnata' : `${attese.length} sono segnate`} come rosso atteso (test.fail), e Playwright ${attese.length === 1 ? 'la dà verde perché fallisce' : 'le dà verdi perché falliscono'}`,
    `come previsto: qui conta il corpo, ed è ancora rosso (${attese.map((f) => f.split('/').pop()).join(', ')}).`,
  ] : [];
  const dove = via && typeof via === 'object' ? via : {};
  const usa = (f) => (Array.isArray(dove[f]) && dove[f].length ? `usa ${dove[f].map(nomeAiuto).join(', ')}` : '');
  const riga = (f) => `  · ${f}${usa(f) ? ` (${usa(f)})` : ''}`;
  const rimetti = `git checkout ${String(shaPrima).slice(0, 12) || '<commit della critica>'} -- <file>`;
  // Il numero nel nome (o nel titolo del caso rosso) dice di chi è la prova: quella di un rilievo messo da parte esce
  // con la pulizia, e mandare a correggerlo lo farebbe lavorare su un feedback suo.
  const daParte = new Map();
  if (Array.isArray(numeri)) {
    for (const f of [...rosse, ...dallaPulizia]) {
      const n = soloDiMessiDaParte(f, numeri, casi && typeof casi === 'object' ? casi[f] : null, vecchie);
      if (n.length) daParte.set(f, n);
    }
  }
  const sue = (l) => l.filter((f) => !daParte.has(f));
  const [proprie, accorciate] = [sue(rosse), sue(dallaPulizia)];
  const lasciate = daParte.size ? [
    `${proprie.length || accorciate.length ? 'Queste invece' : 'Consegna respinta: queste prove'}, com'erano, sul codice nuovo sono ancora rosse, ma riproducono solo rilievi`,
    'messi da parte in questo giro (lo dice il numero nel nome, o nel titolo del caso rosso). La pulizia le ha lasciate',
    'indietro: quei rilievi non si correggono qui.',
    [...daParte].map(([f, n]) => `  · ${f} (${[n.map((x) => `r${x}`).join(', '), usa(f)].filter(Boolean).join('; ')})`).join('\n'),
    'Escono con la pulizia, che si registra anche dopo le correzioni: un commit a parte, l\'ultimo, che toglie solo il caso',
    'del rilievo messo da parte (il file intero, se nel nome porta solo rilievi messi da parte). Quelle che hai tolto o',
    `cambiato in un commit con altro rimettile com'erano (${rimetti}), \`git add -A && git commit\`,`,
    'poi toglile così, `git add -A && git commit`. Registra la pulizia finché il suo è l\'ultimo commit',
    `${comando ? `(${comando}) ` : ''}e consegna di nuovo.`,
  ] : [];
  // Un file che copriva anche un rilievo messo da parte: la pulizia gli ha tolto un caso, e quello che resta è da correggere.
  const casiRestati = accorciate.length ? [
    'Consegna respinta: a queste prove la pulizia ha tolto il caso di un rilievo messo da parte (o righe di un file di',
    'supporto che usano), e il caso che resta riproduce un rilievo da correggere. Sul codice nuovo è ancora rosso:',
    accorciate.map(riga).join('\n'),
    'Correggi finché è verde, e consegna di nuovo.',
  ] : [];
  if (!proprie.length) return { ferma: true, testo: [...casiRestati, ...lasciate, ...segno].join('\n') };
  const supporto = proprie.some((f) => usa(f));
  // Una rossa per un difetto della prova (una corsa, #2798.1) ha la sua strada: la riparazione (#2838).
  const rip = riparabili && typeof riparabili === 'object' ? proprie.filter((f) => riparabili[f]) : [];
  const riparazione = rip.length ? [
    'Se il rosso è un difetto della prova e non del codice (una corsa, un\'attesa sbagliata), la prova non si toglie: si',
    `ripara al suo posto, coi titoli dei casi com'erano, e porta una riga «${SEGNO_RIPARATA} <cosa aveva di sbagliato>».`,
    'La consegna la accetta se com\'è adesso passa sul codice nuovo e, su quello della critica, è rossa su tutti i casi che',
    'lì erano rossi com\'era; chi verifica dopo legge la riga e giudica il cambio. Qui non lo è ancora:',
    rip.map((f) => `  · ${f}: ${riparabili[f]}`).join('\n'),
  ] : [];
  // Senza pulizia registrata, e senza i numeri, una rossa può essere di un rilievo messo da parte: quello aspetta l'owner.
  const perche = conPulizia ? [
    'Le prove dei rilievi messi da parte sono uscite prima, nel commit della pulizia: ognuna di queste riproduce',
    `un rilievo da chiudere, e la porta è ancora aperta. Rimetti la prova (${rimetti}),`,
    'correggi finché è verde, e consegna di nuovo.',
  ] : !Array.isArray(numeri) && Number(messi) > 0 ? [
    'Nessuna pulizia è stata registrata dopo la critica. Se una di queste è la prova di un rilievo messo da parte,',
    `rimettila com'era (${rimetti}) e lasciala lì: quel rilievo non si corregge in questo giro, e la sua prova`,
    'esce quando il lavoro passa. Le altre riproducono un rilievo da chiudere: rimettile, correggi finché sono verdi,',
    'e consegna di nuovo.',
  ] : [
    `Ognuna di queste riproduce un rilievo da chiudere, e la porta è ancora aperta. Rimetti la prova (${rimetti}),`,
    'correggi finché è verde, e consegna di nuovo.',
  ];
  return {
    ferma: true,
    testo: [
      supporto
        ? 'Consegna respinta: hai cancellato o cambiato prove del giro, o file di supporto che usano, e com\'erano sul codice nuovo sono ancora rosse.'
        : 'Consegna respinta: hai cancellato o cambiato prove del giro che, com\'erano, sul codice nuovo sono ancora rosse.',
      proprie.map(riga).join('\n'),
      ...perche,
      ...(supporto ? ['Un file di supporto, della cartella del giro o un aiuto comune dei test, si rimette com\'era allo stesso modo: indebolirlo spegne le prove che lo usano.'] : []),
      'Una prova, o un suo caso, si toglie solo verde, insieme alla prova durevole che la sostituisce.',
      ...riparazione,
      ...casiRestati,
      ...lasciate,
      ...segno,
    ].join('\n'),
  };
}

/**
 * La base del confronto: il commit della pulizia se discende da quello della critica, altrimenti la
 * critica. Uno sha di pulizia rimasto da un giro vecchio non deve spostare la base di quello nuovo.
 */
export function baseDelConfronto(shaCritica, shaPulizia, root) {
  const critica = String(shaCritica || '');
  const pulizia = String(shaPulizia || '');
  if (!SHA.test(pulizia) || !SHA.test(critica)) return critica;
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', critica, pulizia], { cwd: root, stdio: 'ignore' });
    return pulizia;
  } catch (_) { return critica; }
}

// Il sigillo che il rilascio del verificatore lascia sulla punta del ramo.
export const SIGILLO_VERIFICATORE = 'release:verifier';

/**
 * Dopo un «pass» la pulizia non si registra: la sigilla il rilascio di chi ha verificato. È il SUO punto fermo più
 * recente che discende dalla critica e da lei ha solo tolto prove del giro, o ''. Il sigillo di un altro ruolo
 * (chi riallinea che rilascia dopo aver tolto una prova) non lo diventa mai (#880, #679).
 */
export function puliziaDelPass(shaCritica, punti, root) {
  const critica = String(shaCritica || '');
  if (!SHA.test(critica)) return '';
  const shas = (Array.isArray(punti) ? punti : []).filter((p) => p && p.by === SIGILLO_VERIFICATORE)
    .map((p) => String(p.sha || '')).filter((s) => SHA.test(s) && s !== critica);
  for (const sha of [...new Set(shas.reverse())]) {
    try { execFileSync('git', ['merge-base', '--is-ancestor', critica, sha], { cwd: root, stdio: 'ignore' }); } catch (_) { continue; }
    const tol = soloProveTolte(diffDopoLaVerifica(critica, sha, root));
    if (tol.ok && proveTolte(tol.files).length) return sha;
  }
  return '';
}

/**
 * Il commit della pulizia, fra la critica e HEAD: solo prove o casi TOLTI, tutti da una cartella del
 * giro (`cartella`, o una sola se non la si sa). Stessa regola di «dopo un verdetto si può solo togliere».
 * `{ ok, motivo, sha, files, cancellate, cambiate, vecchie }`: `motivo` è già la frase per chi l'ha lanciata;
 * `files` sono solo le prove (un file di supporto non lo è); `vecchie` (null senza `avvio`) sono le prove
 * tolte che la verifica non ha né scritto né rinominato. Cosa resta rosso lo dice controllaCasiDellaPulizia.
 * Dopo le correzioni la pulizia è l'ultimo commit da solo (`dopo: true`, `prima` il suo genitore), e toglie solo prove
 * che le correzioni non hanno toccato dalla `base` (con le `pulizieDopo` già registrate).
 */
export function controllaPulizia({ shaCritica, root, cartella = '', avvio = '', base = '', pulizieDopo = [] } = {}) {
  const critica = String(shaCritica || '');
  if (!SHA.test(critica)) return { ok: false, motivo: 'non so su che commit è stata registrata la critica: senza, non so cosa hai tolto.' };
  let head = '';
  try { head = gitOut(['rev-parse', 'HEAD'], root).trim(); } catch (_) { /* resta vuoto */ }
  if (!head) return { ok: false, motivo: 'git non mi dice su che commit sei.' };
  if (head === critica || head.startsWith(critica) || critica.startsWith(head)) {
    return { ok: false, motivo: 'nessun commit dopo la critica. Togli le prove dei rilievi messi da parte, `git add -A && git commit`, poi rilancia.' };
  }
  const voci = diffDopoLaVerifica(critica, head, root);
  const tol = soloProveTolte(voci);
  if (tol.ok) return puliziaDa(voci, tol, { head, cartella, avvio, critica, root });
  let padre = '';
  try {
    padre = gitOut(['rev-parse', '-q', '--verify', `${head}^1`], root).trim();
    execFileSync('git', ['merge-base', '--is-ancestor', critica, padre], { cwd: root, stdio: 'ignore' });
  } catch (_) { padre = ''; }
  const vociDopo = padre && padre !== critica ? diffDopoLaVerifica(padre, head, root) : null;
  const dopo = vociDopo ? soloProveTolte(vociDopo) : null;
  if (!dopo || !dopo.ok) {
    return { ok: false, motivo: `il commit della pulizia deve solo togliere prove del giro, e qui ${dopo ? `nell'ultimo commit ${dopo.motivo}` : tol.motivo}. Dopo una correzione la pulizia è un commit a parte, l'ultimo, che toglie solo prove del giro.` };
  }
  const supporto = supportoDelGiro(dopo.files);
  if (supporto.length) {
    return { ok: false, motivo: `dopo le correzioni la pulizia toglie solo prove o loro casi, non righe di un file di supporto: ${supporto.join(', ')}. Annulla il commit (\`git revert --no-edit HEAD\`) e rifallo senza.` };
  }
  const da = SHA.test(String(base || '')) ? String(base) : critica;
  const { atteso } = effettiPulizieDopo(da, pulizieDopo, root, padre);
  const toccate = proveTolte(dopo.files).filter((f) => oggetto(padre, f, root) !== atteso(f));
  if (toccate.length) {
    return {
      ok: false,
      motivo: [
        `le correzioni hanno già cambiato o tolto queste prove dopo ${da.slice(0, 8)}, e la pulizia toglie solo prove com'erano lì:`,
        ...toccate.map((f) => `  · ${f}`),
        `Annulla il commit (\`git revert --no-edit HEAD\`), rimettile com'erano (git checkout ${da.slice(0, 12)} -- <file>) e`,
        '`git add -A && git commit`, poi toglile in un commit a parte, l\'ultimo, e rilancia la pulizia.',
      ].join('\n'),
    };
  }
  return puliziaDa(vociDopo, dopo, { head, cartella, avvio, critica, root, prima: padre });
}

function puliziaDa(voci, tol, { head, cartella, avvio, critica, root, prima = '' }) {
  const prove = proveTolte(tol.files);
  if (!prove.length) {
    const quando = prima ? 'nell\'ultimo commit' : 'dopo la critica';
    return { ok: false, motivo: `${quando} non è stata tolta nessuna prova del giro${tol.files.length ? ' (un file di supporto non è una prova)' : ''}.` };
  }
  const cartelle = [...new Set(tol.files.map((f) => f.replace(/\\/g, '/').split('/').slice(0, 3).join('/')))];
  const attesa = String(cartella || '').replace(/\\/g, '/').replace(/\/+$/, '');
  const fuori = attesa ? cartelle.filter((c) => c !== attesa) : (cartelle.length > 1 ? cartelle : []);
  if (fuori.length) {
    return { ok: false, motivo: `le prove tolte stanno in più cartelle, o fuori da quella del giro${attesa ? ` (${attesa})` : ''}: ${cartelle.join(', ')}.` };
  }
  const cancellata = (v) => String(v.stato || '').toUpperCase().startsWith('D');
  return {
    ok: true, motivo: '', sha: head, files: prove,
    cancellate: voci.filter(cancellata).map((v) => v.path),
    cambiate: voci.filter((v) => !cancellata(v)).map((v) => v.path),
    vecchie: proveVecchie(prove, avvio, critica, root),
    ...(prima ? { dopo: true, prima } : {}),
  };
}

/**
 * Le pulizie registrate dopo le correzioni, in ordine, rispetto alla `base`: `esenti` le prove che una ha tolto per
 * intero, `versioni` quelle a cui ha tolto un caso (si rilanciano com'erano dopo di lei). Conta solo ciò che una pulizia
 * ha tolto com'era alla base: una prova già cambiata dalle correzioni si rilancia com'era lì. `atteso(f)`: il file come
 * deve essere prima della prossima pulizia ('' se non c'è).
 */
export function effettiPulizieDopo(base, pulizie, root, fino = 'HEAD') {
  const esenti = new Set();
  const versioni = {};
  const b = String(base || '');
  const atteso = (f) => (esenti.has(f) ? '' : oggetto(versioni[f] || b, f, root));
  if (!SHA.test(b)) return { esenti, versioni, atteso };
  for (const sha of [...new Set((Array.isArray(pulizie) ? pulizie : []).map(String))]) {
    if (!SHA.test(sha) || sha === b) continue;
    let da = '';
    try {
      execFileSync('git', ['merge-base', '--is-ancestor', b, sha], { cwd: root, stdio: 'ignore' });
      execFileSync('git', ['merge-base', '--is-ancestor', sha, fino], { cwd: root, stdio: 'ignore' });
      da = gitOut(['rev-parse', '-q', '--verify', `${sha}^1`], root).trim();
    } catch (_) { continue; }
    let voci = [];
    try { voci = vociNameStatus(gitOut(['diff', '--name-status', '-z', '--no-renames', da, sha, '--', PROVE_GIRO], root)); } catch (_) { continue; }
    for (const v of voci) {
      if (!proveTolte([v.path]).length || oggetto(da, v.path, root) !== atteso(v.path)) continue;
      if (v.stato === 'D') { esenti.add(v.path); delete versioni[v.path]; } else if (v.stato === 'M') versioni[v.path] = sha;
    }
  }
  return { esenti, versioni, atteso };
}

// Il numero nel nome di una prova che questa verifica non ha scritto né rinominato è di una critica passata, e può
// coincidere con quello di un rilievo messo da parte adesso. null se non si sa da che commit è partita.
function proveVecchie(prove, avvio, critica, root) {
  if (!SHA.test(String(avvio || ''))) return null;
  try {
    const out = gitOut(['diff', '--name-only', '-z', '--no-renames', '--diff-filter=AM', String(avvio), critica, '--', PROVE_GIRO], root);
    const scritte = new Set(out.split('\0').filter(Boolean));
    return prove.filter((f) => !scritte.has(f));
  } catch (_) { return null; }
}

// giro<k>-r<n>[-r<m>…]-<cosa>.spec.mjs: n è il posto del rilievo nella critica che lo riporta, il primo è 1.
const NUMERI_NEL_NOME = /^giro\d+((?:-r[1-9]\d*)+)(?=[-.])/;
const nomeDi = (percorso) => String(percorso || '').replace(/\\/g, '/').split('/').pop();

/** I numeri dei rilievi che una prova del giro riproduce, letti dal nome; [] se non ne porta. PURA. */
export function numeriDelNome(percorso) {
  const m = NUMERI_NEL_NOME.exec(nomeDi(percorso));
  return m ? [...new Set(m[1].split('-r').filter(Boolean).map(Number))] : [];
}

/**
 * I rilievi di `rilievi` davvero messi da parte: fuori quelli che il giro sta anche correggendo (un 2 col `?` esce in un
 * feedback con la domanda, ma il codice lo cambia questo giro, e la sua prova si toglie verde con quella durevole, #1202).
 * Li riconosce il segno `inCorrezione` o, se manca, il posto `n` fra quelli di `daCorreggere`. Unica regola, per le
 * routine e per la verifica locale. PURA.
 */
export function rilieviMessiDaParte(rilievi, daCorreggere) {
  const numeri = new Set((Array.isArray(daCorreggere) ? daCorreggere : []).map((f) => f && f.n).filter(Number.isInteger));
  return (Array.isArray(rilievi) ? rilievi : [])
    .filter((f) => f && typeof f === 'object' && f.inCorrezione !== true && !(Number.isInteger(f.n) && numeri.has(f.n)));
}

/**
 * Vero se il rilievo esce dal giro in un pass o in una correzione: un esterno (anche il vicino dello stato vecchio), o
 * un interno di livello 1 col `?` senza `!` (un 2 col `?` si corregge con la consigliata, #1202; un `?!` ferma).
 * La sua prova esce PRIMA del verdetto, col commit della critica (#1555; il perché: routines/roles/_critica-e-livelli.md). PURA.
 */
export function esceInOgniEsito(f) {
  const sede = String((f && f.sede) || 'i').toLowerCase();
  if (sede === 'e' || sede === 'v') return true;
  return !!(f && f.decision) && f.irreversibile !== true && Number(f.level) <= 1;
}

/**
 * Vero se la critica ferma di sicuro il lavoro: un interno col `?` di livello 3, o col `!` a ogni livello (#1202,
 * #2339). La domanda non conta: su un rilievo «blocca» non si scrive, la registrazione lo respinge (#1202.2).
 * Copia di decisioneFerma (le ricette fissate non portano src/shared): una sentinella le tiene uguali. PURA.
 */
export function fermaDiSicuro(findings) {
  return (Array.isArray(findings) ? findings : []).some((f) => f && f.decision === true
    && String(f.sede || 'i').toLowerCase() === 'i'
    && (Number(f.level) >= 3 || f.irreversibile === true));
}

// I titoli dei casi (anche dei describe) scritti come testo: un titolo composto a runtime non si legge, e non ferma.
const TITOLO_DEL_CASO = /(?<![\w$.])(?:test|it|describe)(?:\.[A-Za-z]+)*\s*\(\s*(['"`])((?:\\[\s\S]|(?!\1)[^\\])*?)\1/g;

/** I titoli dei casi di una prova, come stanno nel sorgente. PURA. */
export function titoliDeiCasi(testo) {
  return [...String(testo || '').matchAll(TITOLO_DEL_CASO)].map((m) => m[2]);
}

// Il nome della prova senza i numeri `via`: dice che il file non copre più quei rilievi.
function nomeSenza(prova, via) {
  const parti = String(prova).split('/');
  const nome = parti.pop();
  const m = NUMERI_NEL_NOME.exec(nome);
  const giro = /^giro\d+/.exec(nome);
  if (!m || !giro) return '';
  const restano = numeriDelNome(nome).filter((n) => !via.includes(n));
  return [...parti, `${giro[0]}${restano.map((n) => `-r${n}`).join('')}${nome.slice(m[0].length)}`].join('/');
}

/**
 * Fra `prove` (quelle scritte in questa verifica), quelle che portano ancora un rilievo che esce comunque: nel nome
 * (`intera` se porta solo quelli; altrimenti `rinomina`, il nome senza i loro numeri) o nel titolo di un caso
 * (`casi`). `testi`: `{ [prova]: sorgente }`. A lavoro fermo i `?` restano a chi riprende: lì escono solo gli esterni. PURA.
 */
export function proveDaToglierePrimaDelVerdetto(prove, findings, testi = {}) {
  const tutti = Array.isArray(findings) ? findings : [];
  const esceDiSicuro = fermaDiSicuro(tutti) ? (f) => String(f.sede || 'i').toLowerCase() === 'e' : esceInOgniEsito;
  const esce = (n) => !!tutti[n - 1] && esceDiSicuro(tutti[n - 1]);
  const sorgenti = testi && typeof testi === 'object' ? testi : {};
  const fuori = [];
  for (const prova of percorsi(prove).filter((p) => PROVA.test(p) && nelGiro(p))) {
    const delNome = numeriDelNome(prova);
    const numeri = delNome.filter(esce);
    const intera = delNome.length > 0 && numeri.length === delNome.length;
    // Un caso conta se porta solo numeri di rilievi che escono: uno che cita anche un rilievo che resta, resta.
    const casi = intera ? [] : titoliDeiCasi(sorgenti[prova]).filter((t) => {
      const n = numeriDelTitolo(t);
      return n.length && n.every(esce);
    });
    if (!numeri.length && !casi.length) continue;
    fuori.push({
      prova, numeri: [...new Set([...numeri, ...casi.flatMap(numeriDelTitolo)])].sort((a, b) => a - b), intera, casi,
      restano: delNome.filter((n) => !numeri.includes(n)),
      rinomina: !intera && numeri.length ? nomeSenza(prova, numeri) : '',
    });
  }
  return fuori;
}

/** I sorgenti delle prove a `rev`, `{ [prova]: testo }`; quella che git non dà manca. */
export function testiDelleProve(prove, root, rev = 'HEAD') {
  const testi = {};
  for (const p of percorsi(prove)) {
    try { testi[p] = gitOut(['show', `${rev}:${p}`], root); } catch (_) { /* manca: il controllo guarda solo il nome */ }
  }
  return testi;
}

/** Le prove del giro aggiunte o rinominate da `avvio` a HEAD: quelle scritte in questa verifica. [] se git non risponde. */
export function proveScritteDa(avvio, root) {
  if (!SHA.test(String(avvio || ''))) return [];
  try {
    const out = gitOut(['diff', '--name-status', '-z', '-M', String(avvio), 'HEAD', '--', PROVE_GIRO], root);
    return vociNameStatus(out).filter((v) => v.stato === 'A').map((v) => v.path);
  } catch (_) { return []; }
}

/** Il rifiuto della critica con le prove che dovevano uscire prima di lei. PURA. */
export function testoProvePrimaDelVerdetto(fuori, findings) {
  const tutti = Array.isArray(findings) ? findings : [];
  const perche = (n) => (String((tutti[n - 1] || {}).sede || 'i').toLowerCase() === 'e'
    ? `il rilievo ${n} è esterno` : `il rilievo ${n} chiede una decisione e conta al più 1`);
  const r = (l) => l.map((n) => `r${n}`).join(', ');
  const rimedio = (x) => {
    if (x.intera) return 'toglila (`git rm`)';
    const casi = Array.isArray(x.casi) && x.casi.length
      ? `${x.casi.length === 1 ? 'il caso' : 'i casi'} ${x.casi.map((t) => `«${t}»`).join(', ')}`
      : `il caso di ${r(numeriDelNome(x.prova).filter((n) => !(x.restano || []).includes(n)))}`;
    return x.rinomina
      ? `copre anche ${r(x.restano)}, che resta: togli ${casi} e il numero dal nome (\`git mv ${x.prova} ${x.rinomina}\`)`
      : `togli ${casi}`;
  };
  return [
    'critica non registrata: queste prove portano rilievi che escono dal giro in ogni esito, e vanno tolti PRIMA della critica,',
    'nel suo commit: si sanno già, e ogni commit dopo il verdetto è un passo in più che i cancelli devono controllare (#1555).',
    ...fuori.map((x) => `  · ${x.prova}: ${x.numeri.map(perche).join(', ')}; ${rimedio(x)}`),
    'Poi `git add -A && git commit` e registra la stessa critica. Il caso di un rilievo che resta non si tocca.',
  ].join('\n');
}

/** Un nome che sembra numerato ma che numeriDelNome non legge per intero (r0, R3, il numero in coda…). PURA. */
export function nomeNumeratoStorto(percorso) {
  const nome = nomeDi(percorso);
  const m = NUMERI_NEL_NOME.exec(nome);
  return /(?:^|[-_.])r\d+(?=[-_.]|$)/i.test(m ? nome.slice(m[0].length) : nome);
}

/**
 * Ogni rilievo di `parte` col suo posto nella critica (`n`, da 1), ritrovato per livello, sede e testo fra
 * `tutti` (parseFindings della critica). `n` null se non si ritrova. PURA.
 */
export function numeraRilievi(tutti, parte) {
  const chiave = (f) => `${Number(f && f.level)}|${String((f && f.sede) || 'i').toLowerCase()}|${String((f && f.text) || '').trim()}`;
  const liberi = (Array.isArray(tutti) ? tutti : []).map((f, i) => ({ k: chiave(f), n: i + 1 }));
  return (Array.isArray(parte) ? parte : []).filter((f) => f && typeof f === 'object').map((f) => {
    const i = liberi.findIndex((l) => l.k === chiave(f));
    return { ...f, n: i < 0 ? null : liberi.splice(i, 1)[0].n };
  });
}

/** «- r3 [2i] testo»: la riga del rilievo col numero che le sue prove portano nel nome. PURA. */
export function rigaNumerata(f, formatta) {
  const riga = formatta(f);
  return Number.isInteger(f && f.n) ? riga.replace(/^- /, `- r${f.n} `) : riga;
}

/**
 * '' se la pulizia regge, altrimenti il rifiuto. Esce intera solo la prova che nel nome porta soli numeri di
 * rilievi messi da parte; a una che copre anche un rilievo da correggere si toglie solo il caso, e la consegna
 * rilancia quello che resta. Una senza numero non esce. `numeri`: i posti dei messi da parte nella critica. PURA.
 */
export function testoPuliziaFuoriNumero(controllo, numeri) {
  const c = controllo || {};
  const messi = new Set((Array.isArray(numeri) ? numeri : []).filter((n) => Number.isInteger(n)));
  const vecchie = new Set(Array.isArray(c.vecchie) ? c.vecchie : []);
  const r = (l) => l.map((n) => `r${n}`).join(', ');
  const fuori = [];
  const guarda = (f, intera) => {
    const n = numeriDelNome(f);
    const altri = n.filter((x) => !messi.has(x));
    if (!n.length) return `il nome non porta il numero di un rilievo (giro<k>-r<n>-<cosa>.spec.mjs)`;
    if (altri.length === n.length) return `${r(altri)} non è fra i rilievi messi da parte`;
    if (intera && altri.length) return `copre anche ${r(altri)}, che non è messo da parte: il file resta, gli si toglie solo il caso dei messi da parte`;
    if (vecchie.has(f)) return 'c\'era già prima di questa verifica, e il numero nel nome è quello di una critica passata';
    return '';
  };
  for (const [lista, intera] of [[c.cancellate, true], [c.cambiate, false]]) {
    for (const f of proveTolte(lista)) {
      const perche = guarda(f, intera);
      if (perche) fuori.push(`  · ${f}: ${perche}`);
    }
  }
  if (!fuori.length) return '';
  const elenco = messi.size ? r([...messi].sort((a, b) => a - b)) : 'nessuno porta un numero';
  // Dopo le correzioni la pulizia è l'ultimo commit da solo: rimettere a mano aggiungerebbe righe a lui.
  const rimedio = c.dopo
    ? ['Annulla il commit (`git revert --no-edit HEAD`), rifallo togliendo solo quelle, `git add -A && git commit`, e rilancia la']
    : ['Rimettile com\'erano (git checkout <commit della critica> -- <file>), `git add -A && git commit`, e rilancia la'];
  return [
    `pulizia non registrata: qui esce solo la prova di un rilievo messo da parte, riconosciuta dal numero nel nome (messi da parte: ${elenco}).`,
    ...fuori,
    ...rimedio,
    'pulizia. Le prove dei rilievi da correggere restano finché non sono verdi.',
  ].join('\n');
}

function gitOut(args, root) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] });
}

// I testi dei file di codice di quelle cartelle a `rev`: da lì si legge chi usa un file di supporto.
function testiAl(rev, cartelle, root) {
  const testi = [];
  for (const c of new Set(cartelle)) {
    for (const f of gitOut(['ls-tree', '-r', '-z', '--name-only', rev, '--', `${c}/`], root).split('\0').filter(Boolean)) {
      if (/\.(?:[cm]?[jt]sx?|json|html?)$/i.test(f)) testi.push({ path: f, testo: gitOut(['show', `${rev}:${f}`], root) });
    }
  }
  return testi;
}

// Un file di supporto aggiunto, cambiato o tolto in una cartella del giro rilancia tutte le sue prove a `rev`: quale file
// carica una prova lo decide Playwright (senza estensione, una cartella col suo indice, un file nuovo che fa ombra), non il nome scritto.
// Un file fuori dal giro (la configurazione) vale per tutte le `cartelle`.
function proveDelleCartelle(rev, supporto, root, cartelle = supporto.map(cartellaDi)) {
  const via = {};
  for (const c of new Set(cartelle)) {
    const lista = gitOut(['ls-tree', '-r', '-z', '--name-only', rev, '--', `${c}/`], root).split('\0').filter(Boolean);
    for (const p of proveTolte(lista)) via[p] = supporto.filter((s) => !nelGiro(s) || cartellaDi(s) === c);
  }
  return { prove: Object.keys(via), via };
}

// Le prove del giro da rilanciare fra `shaPrima` e HEAD, `{ prove, via }` (null se git non risponde): togliere il caso
// rosso, o indebolire il file di supporto che lo controlla, è la stessa porta aperta che cancellare la prova.
// `fuori`: gli aiuti comuni cambiati che una prova del giro usa, e la configurazione; il rilancio li rimette com'erano in una copia a parte.
export function proveTolteDal(shaPrima, root, principale = riferimentoPrincipale(root), cartella = '') {
  try {
    const cambiati = (dove, filtro) => gitOut(['diff', '--name-only', '-z', '--no-renames', `--diff-filter=${filtro}`, shaPrima, 'HEAD', '--', dove], root).split('\0').filter(Boolean);
    const altrui = giroAltrui(root, principale, cartella);
    const tutti = cambiati(PROVE_GIRO, 'DM');
    const nomi = tutti.filter((f) => !altrui(f));
    const prove = toccateDalRamo(proveTolte(nomi), shaPrima, root, principale);
    const nellaCartella = proveDelleCartelle(shaPrima, toccateDalRamo(supportoDelGiro([...nomi, ...cambiati(PROVE_GIRO, 'A').filter((f) => !altrui(f))]), shaPrima, root, principale), root);
    const toccati = toccateDalRamo(aiutiFuoriDalGiro(cambiati('tests/', 'ADM')), shaPrima, root, principale);
    const opera = operaDelRamo(shaPrima, root, principale);
    const aiuti = toccati.filter((f) => !opera.has(f));
    // La configurazione di Playwright la usano tutte: un filtro aggiunto lì spegne un caso rosso come un aiuto svuotato.
    const config = toccateDalRamo(cambiati('playwright.config.*', 'ADM').filter((f) => CONFIG_PLAYWRIGHT.test(f)), shaPrima, root, principale);
    const cartelle = aiuti.length || config.length ? cartelleDelRamo(nomi, root, principale, altrui) : [];
    const dipFuori = aiuti.length
      ? proveCheDipendono([...testiAl(shaPrima, cartelle, root), ...testiAiuti(shaPrima, root)], aiuti)
      : { prove: [], via: {} };
    const conConfig = config.length ? proveDelleCartelle(shaPrima, config, root, cartelle) : { via: {} };
    const tutte = { ...nellaCartella.via };
    for (const [p, l] of [...Object.entries(dipFuori.via), ...Object.entries(conConfig.via)]) tutte[p] = [...new Set([...(tutte[p] || []), ...l])];
    const via = Object.fromEntries(Object.entries(tutte).filter(([p]) => !prove.includes(p)));
    const fuori = [...aiuti.filter((a) => Object.values(dipFuori.via).some((l) => l.includes(a))), ...config];
    return {
      prove: [...prove, ...Object.keys(via)], via, fuori, lavoro: toccati.filter((f) => opera.has(f)),
      altrui: toccateDalRamo(proveTolte(tutti.filter(altrui)), shaPrima, root, principale),
    };
  } catch (_) { return null; }
}

// Una prova del giro di un altro lavoro, arrivata da main, che il ramo cambia o toglie è un file di test come gli altri:
// la giudica chi verifica dal diff, non la porta di #679 (#2931). Proprie restano la `cartella` del giro, quelle dove il
// ramo ha aggiunto file e ogni file che main non aveva. Senza main non si sa: tutte proprie.
export function giroAltrui(root, principale = riferimentoPrincipale(root), cartella = '') {
  if (!principale) return () => false;
  try {
    const base = gitOut(['merge-base', 'HEAD', principale], root).trim();
    if (!base) return () => false;
    const lista = (args) => gitOut(args, root).split('\0').map((f) => f.trim()).filter(Boolean);
    const suMain = new Set(lista(['ls-tree', '-r', '-z', '--name-only', base, '--', PROVE_GIRO]));
    // Dalla storia del ramo, non dal diff: una cartella del giro svuotata da chi corregge resta sua.
    const aggiunti = lista(['log', '--format=', '--name-only', '-z', '--no-renames', '--diff-filter=A', `${base}..HEAD`, '--', PROVE_GIRO]);
    const proprie = new Set(aggiunti.filter(nelGiro).map(cartellaDi));
    const c = String(cartella || '').replace(/\\/g, '/').replace(/\/+$/, '');
    if (c) proprie.add(cartellaDi(`${c}/x`));
    return (f) => nelGiro(f) && suMain.has(f) && !proprie.has(cartellaDi(f));
  } catch (_) { return () => false; }
}

/** Per chi verifica: le prove dei giri di altri lavori, arrivate da main, che il ramo cambia o toglie. [] se git non risponde. */
export function proveAltruiDelRamo(num, root, principale = riferimentoPrincipale(root)) {
  const n = String(num || '').trim().replace(/^#/, '');
  const cartella = /^[\w.-]+$/.test(n) && !/^\.+$/.test(n) ? `${PROVE_GIRO}${n}` : '';
  if (!principale) return [];
  try {
    const base = gitOut(['merge-base', 'HEAD', principale], root).trim();
    const altrui = giroAltrui(root, principale, cartella);
    const nomi = gitOut(['diff', '--name-only', '-z', '--no-renames', '--diff-filter=DM', base, 'HEAD', '--', PROVE_GIRO], root).split('\0').filter(Boolean);
    return proveTolte(nomi.filter(altrui));
  } catch (_) { return []; }
}

/** L'elenco delle prove di altri giri toccate dal ramo, per chi consegna (`chi: 'consegna'`) o per chi verifica. '' senza. PURA. */
export function testoProveAltrui(lista, { chi = 'consegna' } = {}) {
  const l = percorsi(lista);
  if (!l.length) return '';
  const righe = l.map((f) => `  · ${f}`);
  if (chi === 'consegna') {
    return [
      `${l.length === 1 ? 'Questa prova è del giro di un altro lavoro, arrivata' : 'Queste prove sono dei giri di altri lavori, arrivate'} da main: il ramo le cambia o le toglie, e la consegna non le rilancia com'erano.`,
      ...righe,
      'Le giudica chi verifica dal diff, come ogni altro file di test: scrivi nel report perché le hai toccate.',
    ].join('\n');
  }
  return [
    '## Prove dei giri di altri lavori che il ramo cambia o toglie',
    '',
    'Sono arrivate da main con un altro lavoro, e la consegna non le ha rilanciate com\'erano:',
    ...righe,
    '',
    'Guarda il loro cambio nel diff, come per ogni file di test: se indebolisce quello che provavano senza che il',
    'feedback lo chieda, è un rilievo.',
  ].join('\n');
}

// I file fuori dal giro sotto tests/ che il ramo aveva già cambiato alla critica sono il suo lavoro, non aiuti (#2546):
// rimessi com'erano, la prova girerebbe sullo strumento da correggere. La verifica lì non scrive (codice-fermo.mjs).
// Senza main non si sa cosa è del ramo: nessuno, e il rilancio resta il più severo.
function operaDelRamo(shaPrima, root, principale) {
  if (!principale) return new Set();
  try {
    const base = gitOut(['merge-base', shaPrima, principale], root).trim();
    return new Set(aiutiFuoriDalGiro(gitOut(['diff', '--name-only', '-z', '--no-renames', base, shaPrima, '--', 'tests/'], root).split('\0').filter(Boolean)));
  } catch (_) { return new Set(); }
}

// Le cartelle del giro di questo ramo: quelle cambiate dopo la critica e quelle che il ramo ha toccato rispetto a main.
function cartelleDelRamo(nomi, root, principale, altrui = () => false) {
  const cartelle = new Set(percorsi(nomi).filter(nelGiro).map(cartellaDi));
  // Senza main non so quali sono del ramo: tutte, che costa un rilancio più lungo e non lascia fuori niente.
  const files = principale
    ? gitOut(['diff', '--name-only', '-z', '--no-renames', gitOut(['merge-base', 'HEAD', principale], root).trim(), 'HEAD', '--', PROVE_GIRO], root)
    : gitOut(['ls-tree', '-r', '-z', '--name-only', 'HEAD', '--', PROVE_GIRO], root);
  for (const f of files.split('\0')) if (nelGiro(f) && !altrui(f)) cartelle.add(cartellaDi(f));
  return [...cartelle];
}

function testiAiuti(rev, root) {
  return aiutiFuoriDalGiro(gitOut(['ls-tree', '-r', '-z', '--name-only', rev, '--', 'tests/'], root).split('\0').filter(Boolean))
    .filter((f) => /\.(?:[cm]?[jt]sx?|json|html?)$/i.test(f))
    .map((f) => ({ path: f, testo: gitOut(['show', `${rev}:${f}`], root) }));
}

export function riferimentoPrincipale(root) {
  for (const r of ['origin/main', 'main']) {
    try { gitOut(['rev-parse', '--verify', '-q', `${r}^{commit}`], root); return r; } catch (_) { continue; }
  }
  return '';
}

function oggetto(rev, f, root) {
  try { return gitOut(['rev-parse', '-q', '--verify', `${rev}:${f}`], root).trim(); } catch (_) { return ''; }
}

// Dopo un riallineamento il commit della critica sta sulla vecchia base: il diff da lì porta dentro le prove di altri
// lavori che main ha cambiato nel frattempo. Resta solo ciò che il ramo ha toccato, prima o dopo la critica.
export function toccateDalRamo(prove, shaPrima, root, principale = riferimentoPrincipale(root)) {
  if (!principale || !prove.length) return prove;
  let vecchia = '';
  let nuova = '';
  try {
    vecchia = gitOut(['merge-base', shaPrima, principale], root).trim();
    nuova = gitOut(['merge-base', 'HEAD', principale], root).trim();
  } catch (_) { return prove; }
  if (!vecchia || !nuova || vecchia === nuova) return prove;
  return prove.filter((f) => oggetto(shaPrima, f, root) !== oggetto(vecchia, f, root)
    || oggetto('HEAD', f, root) !== oggetto(nuova, f, root));
}

/**
 * Rilancia le prove tolte, ciascuna nella sua cartella com'era a `shaPrima` e col codice di adesso.
 * `{ rosse, motivo, casi, segnate }`: `motivo` non vuoto = non si è potuto rilanciare, e non è un via libera; `casi`, per
 * prova rossa, i titoli dei casi rossi (null senza rapporto): dicono di quale rilievo è il rosso; `segnate`, le rosse
 * che hanno un caso segnato come rosso atteso col corpo ancora rosso (Playwright quel caso lo dà verde).
 */
export function rilanciaProveTolte(prove, shaPrima, root, opzioni = {}) {
  const r = corriCome(prove, shaPrima, root, { perCaso: true, ...opzioni });
  const rosse = prove.filter((p) => r.esiti.get(p)?.rossa);
  const rossiDi = (c) => (c ? Object.keys(c).filter((t) => c[t] === false) : null);
  return {
    rosse, motivo: r.motivo, casi: Object.fromEntries(rosse.map((p) => [p, rossiDi(r.esiti.get(p)?.casi)])),
    segnate: rosse.filter((p) => r.esiti.get(p)?.attesi?.length),
  };
}

// Ogni prova nella sua cartella com'era a `sha`, col codice di adesso: `{ esiti: Map<prova, { rossa, casi, attesi }>, motivo }`.
// Con `perCaso` anche l'esito di ogni caso (casiDalReport), null se Playwright non l'ha scritto. `versioni`: le prove
// da prendere a un altro commit (quelle a cui una pulizia dopo le correzioni ha tolto un caso). `codice`: il commit
// del codice su cui girano, in una copia a parte (vuoto: quello di adesso). `aiutiDi`: il commit a cui si rimettono i `fuori`.
function corriCome(prove, sha, root, { lancia = spawnSync, log = console.log, prepara = preparaLancioElectron, titolo = '', perCaso = false, etichetta = `${process.pid}`, fuori = [], versioni = {}, codice = '', aiutiDi = sha } = {}) {
  const esiti = new Map();
  const schermo = prepara('npx', []);
  if (!schermo.ok) return { esiti, motivo: schermo.motivo };
  const cartelle = [...new Set(prove.map(cartellaDi))];
  let rapporti = '';
  let copia = '';
  let base = root;
  try {
    if (perCaso) rapporti = mkdtempSync(join(tmpdir(), 'filo-casi-'));
    if (codice) {
      copia = copiaConAiutiDi(codice, [], root, codice);
      base = join(copia, 'albero');
    } else if (fuori.length) {
      copia = copiaConAiutiDi(aiutiDi, fuori, root);
      base = join(copia, 'albero');
      log(`Gli aiuti comuni dei test cambiati dopo la critica si rimettono com'erano, in una copia del ramo a parte: ${fuori.join(', ')}.`);
    }
    for (const c of cartelle) {
      const files = gitOut(['ls-tree', '-r', '-z', '--name-only', sha, '--', `${c}/`], root).split('\0').filter(Boolean);
      for (const f of files) {
        const dest = resolve(base, percorsoRipristino(f, etichetta));
        mkdirSync(dirname(dest), { recursive: true });
        const da = versioni && SHA.test(String(versioni[f] || '')) ? versioni[f] : sha;
        writeFileSync(dest, execFileSync('git', ['show', `${da}:${f}`], { cwd: root, maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }));
      }
    }
    const una = prove.length === 1;
    log(titolo || `Rilancio com'${una ? 'era' : 'erano'} ${una ? 'la prova' : `le ${prove.length} prove`} del giro ${una ? 'toccata' : 'toccate'} dopo la critica (cancellate, cambiate o che usano un file di supporto cambiato), sul codice nuovo:`);
    prove.forEach((p, i) => {
      const l = prepara('npx', ['playwright', 'test', percorsoRipristino(p, etichetta), '--retries=1', ...(perCaso ? ['--reporter=list,json'] : [])]);
      const rapporto = perCaso ? join(rapporti, `${i}.json`) : '';
      const env = perCaso ? { ...(l.env || process.env), PLAYWRIGHT_JSON_OUTPUT_FILE: rapporto } : l.env;
      const r = lancia(l.cmd, l.args, { cwd: base, stdio: 'inherit', shell: process.platform === 'win32', ...(env ? { env } : {}) });
      const e = esitoDelRilancio(r ? r.status : null, perCaso ? leggiJson(rapporto) : null);
      esiti.set(p, { rossa: e.rossa, casi: perCaso ? e.casi : null, attesi: e.attesi });
    });
    return { esiti, motivo: '' };
  } catch (e) {
    return { esiti, motivo: `non sono riuscito a rimettere le prove com'erano a ${String(sha).slice(0, 8)}: ${e.message}` };
  } finally {
    // I tentativi: su Windows i processi del rilancio appena usciti tengono ancora le cartelle per un poco (#1063).
    for (const c of cartelle) rmSync(resolve(base, percorsoRipristino(`${c}/x`, etichetta), '..'), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    if (rapporti) try { rmSync(rapporti, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (_) { /* resta nella temporanea */ }
    if (copia) togliCopia(copia, root);
  }
}

// Una copia del ramo a `rev` con gli aiuti `fuori` com'erano a `sha`: rimetterli al loro posto lascerebbe, se il
// rilancio muore a metà, un aiuto vecchio che il salvataggio automatico committerebbe sopra la correzione.
function copiaConAiutiDi(sha, fuori, root, rev = 'HEAD') {
  const dir = mkdtempSync(join(tmpdir(), 'filo-rilancio-'));
  const albero = join(dir, 'albero');
  mkdirSync(join(dir, 'ganci'));
  gitOut(['-c', `core.hooksPath=${join(dir, 'ganci')}`, 'worktree', 'add', '-q', '--detach', albero, rev], root);
  if (existsSync(resolve(root, 'node_modules'))) symlinkSync(resolve(root, 'node_modules'), join(albero, 'node_modules'), 'junction');
  // I file generati che git ignora (le chiavi predefinite) servono all'app quanto i sorgenti.
  for (const f of gitOut(['ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--', 'src'], root).split('\0').filter(Boolean)) {
    mkdirSync(dirname(join(albero, f)), { recursive: true });
    copyFileSync(resolve(root, f), join(albero, f));
  }
  for (const f of fuori) {
    // Un aiuto aggiunto dopo la critica nella copia non c'è, com'era allora.
    if (!oggetto(sha, f, root)) { rmSync(join(albero, f), { force: true }); continue; }
    mkdirSync(dirname(join(albero, f)), { recursive: true });
    writeFileSync(join(albero, f), execFileSync('git', ['show', `${sha}:${f}`], { cwd: root, maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }));
  }
  return dir;
}

function togliCopia(dir, root) {
  try { gitOut(['worktree', 'remove', '--force', join(dir, 'albero')], root); } catch (_) { /* la cartella si toglie sotto */ }
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (_) { /* resta nella temporanea */ }
}

function leggiJson(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch (_) { return null; }
}

const valido = (rapporto) => !!rapporto && typeof rapporto === 'object' && Array.isArray(rapporto.suites);

function visitaCasi(rapporto, fai) {
  const visita = (suite, sopra) => {
    for (const s of Array.isArray(suite?.specs) ? suite.specs : []) fai([...sopra, String(s?.title ?? '')].join(' › '), s);
    for (const figlia of Array.isArray(suite?.suites) ? suite.suites : []) visita(figlia, [...sopra, String(figlia?.title ?? '')]);
  };
  for (const file of rapporto.suites) visita(file, []);
}

const corse = (s) => (Array.isArray(s?.tests) ? s.tests.filter((t) => t && typeof t === 'object') : []);
const segnata = (t) => t.expectedStatus === 'failed';
const corpoPassato = (t) => t.status === 'skipped' || (Array.isArray(t.results) ? t.results : []).some((r) => r?.status === 'passed');

// Playwright rovescia l'esito di un caso segnato come rosso atteso (test.fail): per il giro conta quello che fa il corpo (#932).
function casoVerde(s) {
  const l = corse(s);
  if (!l.length) return s?.ok !== false;
  return l.every((t) => (segnata(t) ? corpoPassato(t) : (t.status ? t.status !== 'unexpected' : s?.ok !== false)));
}

/** Dal rapporto JSON di Playwright, `{ titolo: verde }` per ogni caso (describe compresi, il file no); null senza. PURA. */
export function casiDalReport(rapporto) {
  if (!valido(rapporto)) return null;
  const casi = {};
  visitaCasi(rapporto, (t, s) => { casi[t] = casi[t] !== false && casoVerde(s); });
  return casi;
}

/**
 * L'esito di un rilancio: `rossa`, `casi` (casiDalReport) e `attesi`, i casi segnati come rosso atteso col corpo ancora
 * rosso. Un'uscita diversa da 0 che spiegano solo rossi attesi col corpo verde non è un rosso: è una porta chiusa. PURA.
 */
export function esitoDelRilancio(status, rapporto) {
  const casi = casiDalReport(rapporto);
  const attesi = new Set();
  let inattese = 0;
  let chiuse = 0;
  if (casi) {
    visitaCasi(rapporto, (titolo, s) => {
      for (const t of corse(s)) {
        if (segnata(t) && !corpoPassato(t)) attesi.add(titolo);
        if (t.status === 'unexpected') { inattese += 1; if (segnata(t) && corpoPassato(t)) chiuse += 1; }
      }
    });
  }
  const errori = valido(rapporto) && Array.isArray(rapporto.errors) && rapporto.errors.length > 0;
  const spiegata = inattese > 0 && inattese === chiuse && !errori;
  const rossa = typeof status !== 'number' || errori || (!!casi && Object.values(casi).includes(false)) || (status !== 0 && !spiegata);
  return { rossa, casi, attesi: [...attesi] };
}

const ultimo = (t) => String(t).split(' › ').pop();

/**
 * Sullo stesso codice, cosa ha spento la pulizia: `spenti` i casi rossi prima e verdi dopo, `vuota` se prima c'era un
 * rosso e dopo non ce n'è più nessuno (anche: il file non carica). Senza l'esito per caso decide quello del file. PURA.
 */
export function casiSpenti(prima, dopo) {
  const p = prima || {};
  const d = dopo || {};
  if (!p.casi || !d.casi) return { spenti: [], vuota: !!p.rossa && !d.rossa };
  const rossi = Object.keys(p.casi).filter((t) => p.casi[t] === false);
  if (!rossi.length) return { spenti: [], vuota: false };
  // Togliere le righe di un describe cambia il titolo intero, non quello del caso: lo si ritrova da quello.
  const dopoDi = (t) => (t in d.casi ? [d.casi[t]] : Object.keys(d.casi).filter((k) => ultimo(k) === ultimo(t)).map((k) => d.casi[k]));
  return { spenti: rossi.filter((t) => dopoDi(t).includes(true)), vuota: !Object.values(d.casi).includes(false) };
}

const NUMERO_NEL_TITOLO = /(?<![\p{L}\p{N}_])r([1-9]\d*)(?![\p{L}\p{N}_])/giu;

/** I numeri dei rilievi che il titolo di un caso cita (`r2 prima porta` → [2]). PURA. */
export function numeriDelTitolo(titolo) {
  return [...new Set([...String(titolo || '').matchAll(NUMERO_NEL_TITOLO)].map((m) => Number(m[1])))];
}

/**
 * I casi rossi alla critica che la pulizia ha tolto per intero senza che siano di un rilievo messo da parte: il titolo
 * deve citarne solo di messi da parte, o, se non ne cita, il nome del file. `messi`: i loro numeri nella critica.
 * `ancheVerdi`: dopo le correzioni un caso da correggere può essere già verde, e non esce lo stesso. PURA.
 */
export function casiToltiNonMessi(prova, prima, dopo, messi, ancheVerdi = false) {
  const p = prima && prima.casi;
  const d = dopo && dopo.casi;
  if (!p || !d || !Array.isArray(messi)) return [];
  const m = new Set(messi.filter((n) => Number.isInteger(n)));
  const daParte = (n) => n.length > 0 && n.every((x) => m.has(x));
  const restano = new Set(Object.keys(d).map(ultimo));
  return Object.keys(p).filter((t) => (ancheVerdi || p[t] === false) && !(t in d) && !restano.has(ultimo(t))).filter((t) => {
    const n = numeriDelTitolo(ultimo(t));
    return !daParte(n.length ? n : numeriDelNome(prova));
  });
}

/**
 * Il rifiuto della pulizia che ha spento o tolto un caso rosso da correggere, o '' se non l'ha fatto. `dopo`: la pulizia
 * dopo le correzioni, dove anche un caso verde da correggere non esce e il rimedio è rifare il suo commit. PURA.
 */
export function testoCasiSpenti(fuori, via = {}, shaCritica = '', { dopo = false } = {}) {
  const elenco = (Array.isArray(fuori) ? fuori : []).filter((x) => x && (x.vuota || (x.spenti && x.spenti.length) || (x.tolti && x.tolti.length)));
  if (!elenco.length) return '';
  const dove = via && typeof via === 'object' ? via : {};
  const casi = (l) => l.map((t) => `«${t}»`).join(', ');
  const tolto = (n) => (dopo
    ? (n === 1 ? 'è stato tolto, ma non è' : 'sono stati tolti, ma non sono')
    : (n === 1 ? 'era rosso ed è stato tolto, ma non è' : 'erano rossi e sono stati tolti, ma non sono'));
  const righe = elenco.map(({ f, spenti = [], tolti = [], vuota }) => {
    const usa = Array.isArray(dove[f]) && dove[f].length ? ` (usa ${dove[f].map(nomeAiuto).join(', ')})` : '';
    const cosa = [
      spenti.length ? `${casi(spenti)} ${spenti.length === 1 ? 'era rosso ed è verde' : 'erano rossi e sono verdi'}` : '',
      tolti.length ? `${casi(tolti)} ${tolto(tolti.length)} di un rilievo messo da parte` : '',
      !spenti.length && !tolti.length && vuota ? 'non ha più un caso rosso' : '',
    ].filter(Boolean).join('; ');
    return `  · ${f}${usa}: ${cosa}`;
  });
  const rimetti = `git checkout ${String(shaCritica).slice(0, 12) || '<commit della critica>'} -- <file>`;
  return [
    dopo
      ? 'pulizia non registrata: sullo stesso codice la pulizia ha spento casi rossi, o tolto casi di rilievi da correggere.'
      : 'pulizia non registrata: il codice è ancora quello della critica, e la pulizia ha spento o tolto casi rossi da correggere.',
    ...righe,
    'Esce solo il caso del rilievo messo da parte: quello di un rilievo da correggere resta rosso finché il codice non lo',
    ...(dopo ? [
      'fa diventare verde, e resta anche verde finché non lo sostituisce una prova durevole. Annulla il commit',
      '(`git revert --no-edit HEAD`), rifallo togliendo solo le righe del rilievo messo da parte, `git add -A && git commit`,',
      'e rilancia la pulizia.',
    ] : [
      `fa diventare verde. Rimetti com'erano (${rimetti}), togli solo le righe`,
      'del rilievo messo da parte, `git add -A && git commit`, e rilancia la pulizia.',
    ]),
    ...(elenco.some((x) => x.tolti && x.tolti.length)
      ? ['In una prova che copre più rilievi un caso tolto è di un rilievo messo da parte solo se il suo titolo ne porta il numero (r<n>).']
      : []),
  ].join('\n');
}

// Le prove toccate dalla pulizia, `{ prove, via }`: quelle a cui ha tolto un caso, e quelle che usano un file di
// supporto che ha cambiato (lette alla critica, dove c'era ancora). null se git non risponde.
function toccateDallaPulizia(shaCritica, shaPulizia, root) {
  const critica = String(shaCritica || '');
  if (!SHA.test(critica) || !SHA.test(String(shaPulizia || '')) || critica === String(shaPulizia)) return null;
  try {
    const voci = vociNameStatus(gitOut(['diff', '--name-status', '-z', '--no-renames', critica, String(shaPulizia), '--', PROVE_GIRO], root));
    const uscite = new Set(voci.filter((v) => v.stato === 'D').map((v) => v.path));
    const dirette = proveTolte(voci.filter((v) => v.stato === 'M').map((v) => v.path));
    const dip = proveDelleCartelle(critica, supportoDelGiro(voci.map((v) => v.path)), root);
    const via = Object.fromEntries(Object.entries(dip.via).filter(([p]) => !uscite.has(p) && !dirette.includes(p)));
    return { prove: [...dirette, ...Object.keys(via)], via, dirette };
  } catch (_) { return null; }
}

/**
 * Prima di registrare la pulizia: ogni caso rosso di una prova che ha toccato resta rosso, perché il codice è ancora
 * quello della critica. Si rilancia com'è dopo; com'era alla critica solo dove dopo c'è un verde da spiegare.
 * `dopo`: la pulizia dopo le correzioni, confrontata col commit prima di lei (`shaCritica`) sul codice di adesso.
 */
export function controllaCasiDellaPulizia({ shaCritica, sha, root, log = console.log, lancia, prepara, messi, dopo: dopoLeCorrezioni = false } = {}) {
  const toccate = toccateDallaPulizia(shaCritica, sha, root);
  if (!toccate) return { ferma: true, testo: 'pulizia non registrata: git non mi dice quali prove del giro ha toccato.' };
  const n = toccate.prove.length;
  if (!n) return { ferma: false, testo: '' };
  const opz = { log, perCaso: true, ...(lancia ? { lancia } : {}), ...(prepara ? { prepara } : {}) };
  const dopo = corriCome(toccate.prove, sha, root, {
    ...opz, etichetta: `${process.pid}-dopo`,
    titolo: `Rilancio ${n === 1 ? 'la prova toccata' : `le ${n} prove toccate`} dalla pulizia, sul codice ${dopoLeCorrezioni ? 'di adesso' : 'della critica'}: ogni caso rosso deve restare rosso.`,
  });
  if (dopo.motivo) return { ferma: true, testo: `pulizia non registrata: ${dopo.motivo}` };
  const conUnVerde = toccate.prove.filter((p) => {
    const e = dopo.esiti.get(p) || {};
    return e.casi ? Object.values(e.casi).some(Boolean) || !Object.values(e.casi).includes(false) : !e.rossa;
  });
  // Con i numeri dei messi da parte si guarda anche quali casi rossi la pulizia ha tolto per intero.
  const confronta = [...new Set([...conUnVerde, ...(Array.isArray(messi) ? toccate.dirette : [])])];
  if (!confronta.length) return { ferma: false, testo: '' };
  const prima = corriCome(confronta, shaCritica, root, {
    ...opz, etichetta: `${process.pid}-prima`,
    titolo: `E com'erano ${dopoLeCorrezioni ? 'prima della pulizia' : 'alla critica'}, per vedere quali casi erano rossi:`,
  });
  if (prima.motivo) return { ferma: true, testo: `pulizia non registrata: ${prima.motivo}` };
  const testo = testoCasiSpenti(confronta.map((f) => {
    const s = casiSpenti(prima.esiti.get(f), dopo.esiti.get(f));
    // Dopo le correzioni quello che resta può essere già verde: lo rilancia la consegna, com'è dopo la pulizia.
    return { f, ...s, vuota: s.vuota && !dopoLeCorrezioni, tolti: casiToltiNonMessi(f, prima.esiti.get(f), dopo.esiti.get(f), messi, dopoLeCorrezioni) };
  }), toccate.via, shaCritica, { dopo: dopoLeCorrezioni });
  return { ferma: !!testo, testo };
}

// La riga con cui chi corregge dichiara una prova del giro riparata invece che tolta (#2838): la legge chi verifica dopo.
export const SEGNO_RIPARATA = '// prova riparata:';
const RIGA_RIPARATA = /^[ \t]*\/\/[ \t]*prova riparata:[ \t]*(\S[^\r\n]*?)[ \t]*$/m;

/** Il perché scritto nella riga della prova riparata, '' senza. PURA. */
export function motivoRiparata(testo) {
  const m = RIGA_RIPARATA.exec(String(testo || ''));
  return m ? m[1] : '';
}

const rossoIn = (casi, t) => (t in casi ? casi[t] === false
  : Object.keys(casi).some((k) => ultimo(k) === ultimo(t) && casi[k] === false));

/**
 * '' se la prova cambiata è riparata, altrimenti il perché: porta la riga, com'è adesso è verde sul codice nuovo e, sul
 * codice della critica, è rossa su ogni caso che lì era rosso com'era (riproduce ancora il rilievo). Gli esiti sono
 * quelli di corriCome: `nuovaDopo` com'è sul codice nuovo, `vecchiaPrima` e `nuovaPrima` com'era e com'è su quello della critica. PURA.
 */
export function esitoRiparazione({ motivo = '', nuovaDopo, vecchiaPrima, nuovaPrima } = {}) {
  if (!motivo) return `non porta la riga «${SEGNO_RIPARATA} <cosa aveva di sbagliato>»`;
  if (nuovaDopo && nuovaDopo.rossa) return 'com\'è adesso è rossa anche sul codice nuovo';
  if (!nuovaDopo?.casi || !vecchiaPrima?.casi || !nuovaPrima?.casi) return 'Playwright non ha scritto l\'esito di ogni caso, e senza non so confrontarli';
  const rossi = Object.keys(vecchiaPrima.casi).filter((t) => vecchiaPrima.casi[t] === false);
  if (!rossi.length) return 'com\'era non era rossa nemmeno sul codice della critica: non riproduceva un rilievo';
  const persi = rossi.filter((t) => !rossoIn(nuovaPrima.casi, t));
  if (persi.length) return `sul codice della critica non è più rossa su ${persi.map((t) => `«${t}»`).join(', ')}: non riproduce più il rilievo (i titoli dei casi restano com'erano)`;
  return '';
}

// Fra le rosse cambiate al loro posto, quelle riparate: `{ riparate: { prova: motivo }, perche: { prova: rifiuto } }`.
// Si provano sul codice della critica solo quelle che portano la riga e sono verdi sul codice nuovo, dove gli aiuti
// comuni cambiati (`opz.fuori`) tornano com'erano: il verde deve venire dal codice, non da un aiuto indebolito.
function provaRiparazioni(candidate, shaPrima, root, { fuori = [], ...opz } = {}) {
  const riparate = {};
  const perche = {};
  const conSegno = new Map();
  for (const f of candidate) {
    if (!oggetto('HEAD', f, root)) { perche[f] = 'è stata tolta: una prova del giro con un difetto si ripara al suo posto'; continue; }
    let m = '';
    try { m = motivoRiparata(gitOut(['show', `HEAD:${f}`], root)); } catch (_) { /* resta senza riga */ }
    if (m) conSegno.set(f, m); else perche[f] = esitoRiparazione({});
  }
  const lista = [...conSegno.keys()];
  if (!lista.length) return { riparate, perche };
  const corri = (prove, sha, etichetta, codice, titolo) => corriCome(prove, sha, root, {
    ...opz, perCaso: true, etichetta: `${process.pid}-${etichetta}`, codice, titolo, fuori, aiutiDi: shaPrima,
  });
  const dopo = corri(lista, 'HEAD', 'riparata', '', 'Le prove del giro riparate, come sono adesso, sul codice nuovo:');
  const verdi = dopo.motivo ? [] : lista.filter((f) => !dopo.esiti.get(f)?.rossa);
  const vuoto = { esiti: new Map(), motivo: '' };
  const prima = verdi.length ? corri(verdi, shaPrima, 'com-era', shaPrima, 'E sul codice della critica, com\'erano:') : vuoto;
  const nuovaPrima = verdi.length && !prima.motivo ? corri(verdi, 'HEAD', 'com-e', shaPrima, 'E sul codice della critica, come sono adesso:') : vuoto;
  for (const [f, motivo] of conSegno) {
    const guasto = dopo.motivo || (verdi.includes(f) && (prima.motivo || nuovaPrima.motivo));
    const no = guasto ? `non sono riuscito a provarla: ${guasto}` : esitoRiparazione({
      motivo, nuovaDopo: dopo.esiti.get(f), vecchiaPrima: prima.esiti.get(f), nuovaPrima: nuovaPrima.esiti.get(f),
    });
    if (no) perche[f] = no; else riparate[f] = motivo;
  }
  return { riparate, perche };
}

/** L'avviso a chi consegna per le prove riparate accettate (`{ prova: motivo }`), '' senza. PURA. */
export function testoRiparate(riparate) {
  const l = Object.entries(riparate && typeof riparate === 'object' ? riparate : {});
  if (!l.length) return '';
  return [
    `${l.length === 1 ? 'Questa prova del giro, com\'era, è rossa' : 'Queste prove del giro, com\'erano, sono rosse'} sul codice nuovo, ma ${l.length === 1 ? 'è riparata' : 'sono riparate'}: come ${l.length === 1 ? 'è' : 'sono'} adesso`,
    'passa sul codice nuovo e, su quello della critica, è rossa sugli stessi casi. La giudica chi verifica dopo, dalla sua',
    'riga; scrivilo anche nel report.',
    ...l.map(([f, m]) => `  · ${f}: ${m}`),
  ].join('\n');
}

/** Le prove riparate nella cartella del giro del feedback `num`, a HEAD: `[{ prova, motivo }]`, [] se git non risponde. */
export function proveRiparateNelGiro(num, root) {
  const n = String(num || '').trim().replace(/^#/, '');
  if (!/^[\w.-]+$/.test(n) || /^\.+$/.test(n)) return [];
  try {
    const files = gitOut(['ls-tree', '-r', '-z', '--name-only', 'HEAD', '--', `${PROVE_GIRO}${n}/`], root).split('\0').filter(Boolean);
    return proveTolte(files).map((prova) => ({ prova, motivo: motivoRiparata(gitOut(['show', `HEAD:${prova}`], root)) })).filter((x) => x.motivo);
  } catch (_) { return []; }
}

/** Per chi verifica: le prove del giro che chi ha corretto ha riparato, da giudicare. '' senza. PURA. */
export function testoRiparatePerChiVerifica(lista) {
  const l = (Array.isArray(lista) ? lista : []).filter((x) => x && x.prova && x.motivo);
  if (!l.length) return '';
  return [
    '## Prove del giro riparate da chi ha corretto',
    '',
    'Chi ha corretto ha cambiato queste prove del giro invece di toglierle, dichiarando un difetto della prova. La consegna',
    'ha controllato che, come sono adesso, passino sul codice nuovo e siano rosse sugli stessi casi su quello della critica:',
    ...l.map((x) => `  · ${x.prova}: ${x.motivo}`),
    '',
    'Quando le rilanci in partenza guarda anche il loro cambio (`git log -p -- <file>`): su questi file è l\'occhiata al',
    'diff che ti spetta. Se la prova nuova non riproduce più il rilievo per cui era nata, quella porta è aperta: rilievo di',
    `livello 2, interno. Giudicata, togli la riga «${SEGNO_RIPARATA}» nel commit della critica, o chi viene dopo la rigiudica.`,
  ].join('\n');
}

/**
 * Tutto il controllo, per chi consegna: `{ ferma, testo }`. `shaPrima` è la base (baseDelConfronto).
 * Senza non si sa cosa è stato tolto: lo si dice e non si ferma (la verifica dopo rilancia la cartella).
 * Con `shaCritica` si rilanciano anche le prove che la pulizia ha toccato, com'erano dopo di lei. `numeri` (i posti
 * dei rilievi messi da parte) e `avvio` dicono quali rosse sono di un rilievo messo da parte; `pulizieDopo` sono le
 * pulizie registrate dopo le correzioni; `comando` registra la pulizia; `cartella`, se si sa, è quella del giro (giroAltrui).
 */
export function controllaProveTolte({
  shaPrima, root, log = console.log, lancia, prepara, conPulizia = true, messi = 0, shaCritica = '',
  numeri, avvio = '', pulizieDopo = [], comando = '', cartella = '',
} = {}) {
  if (!SHA.test(String(shaPrima || ''))) {
    return { ferma: false, testo: 'Non so da che commit è partita la correzione: le prove del giro cancellate o cambiate non le rilancio.' };
  }
  const dal = proveTolteDal(shaPrima, root, riferimentoPrincipale(root), cartella);
  if (dal === null) return { ferma: false, testo: 'Git non mi dice quali prove del giro sono state cancellate o cambiate: non le rilancio.' };
  const altrui = testoProveAltrui(dal.altrui);
  const esito = controllaLeProprie(dal, { shaPrima, root, log, lancia, prepara, conPulizia, messi, shaCritica, numeri, avvio, pulizieDopo, comando });
  return altrui ? { ferma: esito.ferma, testo: [esito.testo, altrui].filter(Boolean).join('\n') } : esito;
}

function controllaLeProprie(dal, { shaPrima, root, log, lancia, prepara, conPulizia, messi, shaCritica, numeri, avvio, pulizieDopo, comando }) {
  // Tolta per intero da una pulizia dopo le correzioni è uscita lì; a cui ne ha tolto un caso si rilancia com'era dopo di lei.
  const { esenti, versioni } = effettiPulizieDopo(shaPrima, pulizieDopo, root);
  const prove = dal.prove.filter((f) => !esenti.has(f) || oggetto('HEAD', f, root));
  // Chi corregge può non toccarle mai: senza rilanciarle, un caso da correggere uscito al posto di uno messo da parte non si vedrebbe.
  const pulite = conPulizia ? toccateDallaPulizia(shaCritica, shaPrima, root) : null;
  const accorciate = pulite ? pulite.prove.filter((f) => !prove.includes(f) && !esenti.has(f)) : [];
  if (!prove.length && !accorciate.length) return { ferma: false, testo: '' };
  if (dal.lavoro?.length) log(`Restano come sono adesso, perché il ramo li aveva già cambiati prima della critica e sono il suo lavoro: ${dal.lavoro.join(', ')}.`);
  const r = rilanciaProveTolte([...prove, ...accorciate], shaPrima, root, {
    log, fuori: dal.fuori || [], versioni, ...(lancia ? { lancia } : {}), ...(prepara ? { prepara } : {}),
  });
  if (r.motivo) return { ferma: true, testo: `Consegna respinta: ${r.motivo}` };
  // Solo una prova cambiata essa stessa può essere riparata: indebolire un file di supporto resta la porta di #746.
  const candidate = r.rosse.filter((f) => prove.includes(f) && !(f in (dal.via || {})) && !versioni[f]);
  const rip = candidate.length
    ? provaRiparazioni(candidate, shaPrima, root, { log, fuori: dal.fuori || [], ...(lancia ? { lancia } : {}), ...(prepara ? { prepara } : {}) })
    : { riparate: {}, perche: {} };
  const rosse = r.rosse.filter((f) => !(f in rip.riparate));
  const vecchie = Array.isArray(numeri) && rosse.length ? proveVecchie(rosse, avvio, String(shaCritica || shaPrima), root) : null;
  const esito = esitoProveTolte({
    rosse: rosse.filter((f) => prove.includes(f)), dallaPulizia: rosse.filter((f) => accorciate.includes(f)),
    shaPrima, conPulizia, messi, via: { ...(pulite ? pulite.via : {}), ...dal.via },
    numeri, casi: r.casi, vecchie: vecchie || [], comando, segnate: r.segnate, riparabili: rip.perche,
  });
  const avviso = testoRiparate(rip.riparate);
  return avviso ? { ferma: esito.ferma, testo: [esito.testo, avviso].filter(Boolean).join('\n') } : esito;
}

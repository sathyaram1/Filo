// Quali spec lancia finish:check, e stampa scripts/mappa-prove.mjs: quelli della mappa della suite che passano dalle righe
// cambiate (#2502); dove lei non sa, quelli dell'area per nome e quelli che usano il modulo di rimando in rimando
// (#2551), un'area larga non intera (#4168). Regole: tests/unit/specCheUsano.test.mjs e finishLocal.test.mjs.

import { execFileSync } from './lanci-nascosti.cjs';
import { readFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cambiatiSoloNeiCommenti } from './solo-commenti.mjs';
import { ORDINE, SI_LANCIA, blocchiDelDiff, piuVicine, proveDelCambio, quantoSuo } from './mappaProve.mjs';
import { cambiDelDiff, git, sorgenteDellaMappa } from './mappaDelRamo.mjs';
import { minutiDelloSpec } from './tetto-controlli.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

// Quanto durano al più, circa, le prove di un finish:check: senza, su una mappa piena un lavoro su quattro ne pagava oltre
// 140 minuti. Quello che resta fuori lo trova poco dopo la suite su main, che prova tutto.
export const MINUTI_DI_PROVE = 20;

// Per file cambiato, contando insieme nome e uso. A 20-30 secondi l'uno, 25 spec sono una decina di minuti; le aree più larghe (103 spec manage-*, 37 dashboard-*) arrivavano all'ora, pagata da chi scrive, corregge e verifica.
export const SOGLIA_AREA = 25;

// Le prove nell'app di una decisione presa in un file col nome di un altro: per nome restavano fuori, e una modifica a
// cosa chiede un livello arrivava rossa su main (#600.1 il registro, #600.2 il punto del main, #600.3 comandi e link).
// Un file che prende più decisioni porta l'unione dei loro gruppi (#600.4). Partono sempre, anche in un'area larga.
const PROVE_AUTONOMIA = ['autonomia', 'filo-action-levels'];
const PROVE_COMANDI = ['filo-terminal-command', 'terminale-a-mano', 'terminale-sovrascrive'];
const PROVE_ESFILTRAZIONE = ['filo-naviga-exfil', 'uscite-segreti', 'uscite-verdetti'];
const unione = (...gruppi) => [...new Set(gruppi.flat())];
// Il registro delle azioni e i suoi pezzi (#3521): un livello può cambiare in ognuno.
const PEZZI_DEL_REGISTRO = ['', 'Comuni', 'Siti', 'Posta', 'File', 'Tempo', 'Memoria', 'Impostazioni', 'Schede', 'Terminale', 'Home', 'Sistema', 'Turno'];
export const PROVE_DI_CHI_DECIDE = new Map([
  ...PEZZI_DEL_REGISTRO.map((p) => [`src/shared/actionLevels${p}.js`, unione(PROVE_AUTONOMIA, PROVE_COMANDI)]),
  ['src/shared/autonomia.js', PROVE_AUTONOMIA],
  // #811 — il consiglio rifà la decisione a un altro livello: porta le prove dell'autonomia e le sue.
  ['src/shared/consiglioAutonomia.js', unione(PROVE_AUTONOMIA, ['autonomia-dalla-chat'])],
  ['src/main/services/consiglioAutonomia.js', ['autonomia-dalla-chat']],
  ['src/main/services/handlers.js', unione(PROVE_AUTONOMIA, PROVE_ESFILTRAZIONE)],
  ['src/main/services/autonomiaFonti.js', unione(PROVE_AUTONOMIA, PROVE_COMANDI)],
  ['src/shared/cmdClassify.js', PROVE_COMANDI],
  ['src/shared/cmdBase.js', PROVE_COMANDI],
  ['src/shared/cmdGruppi.js', PROVE_COMANDI],
  ['src/shared/cmdGrammatica.js', PROVE_COMANDI],
  ['src/shared/cmdAlbero.js', PROVE_COMANDI],
  ['src/shared/cmdCammino.js', PROVE_COMANDI],
  ['src/shared/cmdScarto.js', PROVE_COMANDI],
  ['src/shared/cmdGit.js', PROVE_COMANDI],
  ['src/shared/cmdPerimetro.js', PROVE_COMANDI],
  ['src/shared/cmdDestinazioni.js', PROVE_COMANDI],
  ['src/shared/cmdRete.js', PROVE_COMANDI],
  ['src/shared/cmdElenchi.js', PROVE_COMANDI],
  ['src/shared/cmdSovrascritture.js', PROVE_COMANDI],
  ['src/shared/cmdPacchetti.js', PROVE_COMANDI],
  ['src/shared/cmdGravi.js', PROVE_COMANDI],
  ['src/shared/cmdCosto.js', PROVE_COMANDI],
  ['src/shared/cmdPorte.js', PROVE_COMANDI],
  ['src/main/services/terminaleFiducia.js', PROVE_COMANDI],
  ['src/shared/cmdUscita.js', PROVE_COMANDI],
  ['src/shared/cmdRigaDiRete.js', PROVE_COMANDI],
  ['src/shared/cmdParoleIncerte.js', PROVE_COMANDI],
  ['src/shared/cmdTestiRete.js', PROVE_COMANDI],
  ['src/shared/cmdDatiFilo.js', PROVE_COMANDI],
  ['src/shared/urlExfil.js', PROVE_ESFILTRAZIONE],
  ['src/shared/contestoAzioni.js', PROVE_ESFILTRAZIONE],
  // #783 — da dove viene il testo scritto in un'altra applicazione, e il riquadro che lo dice.
  ['src/shared/scritturaAltraApp.js', unione(PROVE_ESFILTRAZIONE, ['usa-computer'])],
  ['src/shared/riquadroAltraApp.js', unione(PROVE_AUTONOMIA, ['usa-computer'])],
  ['src/shared/indirizziDelComando.js', unione(PROVE_ESFILTRAZIONE, ['testo-dei-siti'])],
  ['src/shared/cmdOpzioniRete.js', unione(PROVE_COMANDI, PROVE_ESFILTRAZIONE, ['testo-dei-siti'])],
  ['src/shared/cmdPezzi.js', unione(PROVE_COMANDI, PROVE_ESFILTRAZIONE, ['testo-dei-siti'])],
  ['src/main/services/datiFilo.js', unione(PROVE_COMANDI, ['cerca-documenti'])],
  ['src/main/services/porteUscita.js', PROVE_ESFILTRAZIONE],
  ['src/main/services/verdettiUscite.js', PROVE_ESFILTRAZIONE],
  ['src/main/services/homeDashboard.js', PROVE_ESFILTRAZIONE],
  ['src/main/services/handlers/ai.js', PROVE_ESFILTRAZIONE],
  ['src/main/services/segnapostoCorrettore.js', unione(PROVE_ESFILTRAZIONE, ['correttore-segnaposti'])],
  ['src/main/services/handlers/filo.js', PROVE_ESFILTRAZIONE],
  ['src/main/services/handlers/misc.js', PROVE_ESFILTRAZIONE],
]);

const senzaEstensione = (t) => String(t).replace(/\\/g, '/').replace(/\.spec\.mjs$/, '');
const inKebab = (nome) => nome.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

/** Le parole al singolare possibile, italiano o inglese (`riquadri` → riquadro, riquadre; `cookies` → cookie). PURA. */
function singolari(parola) {
  const forme = new Set([parola]);
  if (parola.length < 4) return [...forme];
  if (/[cg]hi$/.test(parola)) forme.add(`${parola.slice(0, -2)}o`);
  else if (/[cg]he$/.test(parola)) forme.add(`${parola.slice(0, -2)}a`);
  else if (parola.endsWith('i')) { forme.add(`${parola.slice(0, -1)}o`); forme.add(`${parola.slice(0, -1)}e`); }
  else if (parola.endsWith('e')) forme.add(`${parola.slice(0, -1)}a`);
  else if (parola.endsWith('s')) forme.add(parola.slice(0, -1));
  return [...forme];
}

/** Se le parole dello spec (già in forme singolari) contengono di seguito quelle del nome composto. PURA. */
function contieneParole(parole, composta) {
  for (let i = 0; i + composta.length <= parole.length; i++) {
    if (composta.every((forme, j) => parole[i + j].some((f) => forme.has(f)))) return true;
  }
  return false;
}

/**
 * Come si riconosce uno spec (`tests/<nome>`) che porta il nome `nome` di un file o di una cartella. Gli spec nominano
 * una funzione, non un modulo: vale il nome intero e chi comincia con lui (e col singolare: `tabs` → `tab-*`). Un nome
 * composto si cerca anche DENTRO, parola per parola e nei due numeri (#3012: `riquadriRotti.js` →
 * `cookies-riquadro-rotto`), e con `prima` la sua prima parola è un'area (`editorNotes` → `editor-*`). PURA.
 */
function riconosce(nome, { prima = true } = {}) {
  const kebab = inKebab(nome);
  const parole = kebab.split('-');
  const aree = new Set([nome.toLowerCase(), kebab]);
  if (prima && parole.length > 1 && parole[0].length >= 4) aree.add(parole[0]);
  const prefissi = [...aree].flatMap((a) => {
    const singolare = a.replace(/s$/, '');
    return [`${a}-`, `${a}s-`, ...(singolare.length >= 3 && singolare !== a ? [`${singolare}-`] : [])];
  });
  // Con una parola corta (`di`, `to`) il nome non è più specifico, e sceglierebbe spec di altre funzioni.
  const testa = parole.slice(0, 2);
  const composta = testa.length === 2 && testa.every((p) => p.length >= 3) ? testa.map((p) => new Set(singolari(p))) : null;
  return (spec) => {
    const s = spec.replace(/^tests\//, '');
    return aree.has(s) || prefissi.some((p) => s.startsWith(p)) || (!!composta && contieneParole(s.split('-').map(singolari), composta));
  };
}

/** I nomi d'area di un file di src: la cartella (pagina, handler, servizio con la sua) e il file, ovunque stia. PURA. */
function nomiDiArea(f) {
  const dove = [
    /^src\/pages\/([^/]+)\//,
    /^src\/(?:shared|content|renderer|main)\/([^/.]+)/,
    /^src\/main\/services\/(?:handlers|providers)\/([^/.]+)/,
    /^src\/main\/services\/(?!handlers\/|providers\/)([^/.]+)\//,
    /^src\/(?:[^/]+\/)*([^/.]+)\.[^/]+$/,
  ];
  return [...new Set(dove.map((r) => f.match(r)?.[1]).filter(Boolean))];
}

/**
 * Di un'area larga, gli spec che nominano il file: `manageFila.js` → `manage-fila*`, `dashboard.chat.js` →
 * `dashboard-chat*`, `decks/pausa.js` → anche `decks-pausa*`. Un file col nome dell'area la riprenderebbe intera: di lui
 * resta il solo spec omonimo. PURA.
 */
function cheNominano(f, area, soglia) {
  const nome = nomeDelFile(f);
  const nomi = [nome, `${posix.basename(posix.dirname(f))}-${nome}`];
  const chi = nomi.map((n) => riconosce(n, { prima: false }));
  const trovati = area.filter((s) => chi.some((r) => r(s)));
  return trovati.length > soglia ? trovati.filter((s) => omonimo(f, s)) : trovati;
}

const nomeDelFile = (f) => posix.basename(f).replace(/\.[^.]+$/, '').replace(/\./g, '-');
/** Lo spec che si chiama proprio come il file: `cmdRete.js` → `tests/cmdrete` o `tests/cmd-rete`. */
const omonimo = (f, s) => [nomeDelFile(f).toLowerCase(), inKebab(nomeDelFile(f))].some((n) => s === `tests/${n}`);

/**
 * Gli spec che un file porta sempre, anche in un'area larga: lui stesso se è uno spec, e PROVE_DI_CHI_DECIDE (per nome
 * esatto: come area, `filo-action-levels` si porterebbe dietro tutti gli spec `filo-*`). Le prove dei giri no, si
 * lanciano per numero: un ramo che ne sposta qualcuna ne trascinerebbe centinaia. PURA.
 */
function sempre(f) {
  return [
    ...(/^tests\/(?!verifica\/).*\.spec\.mjs$/.test(f) ? [senzaEstensione(f)] : []),
    ...(PROVE_DI_CHI_DECIDE.get(f) || []).map((p) => `tests/${p}`),
  ];
}

/**
 * Gli spec dei file cambiati per nome, senza soglia: quelli dell'area e quelli che partono sempre. Senza l'elenco dei
 * tracciati si risponde coi soli nomi esatti, e filtra chi chiama. PURA.
 */
export function specsForChangedFiles(changed, tracked) {
  const specs = new Set();
  const tracciati = new Set((Array.isArray(tracked) ? tracked : []).map(senzaEstensione));
  const elenco = [...tracciati].filter((s) => /^tests\/[^/]+$/.test(s));
  for (const f of new Set(Array.isArray(changed) ? changed : [])) {
    const nomi = nomiDiArea(f);
    for (const s of sempre(f)) if (!elenco.length || tracciati.has(s) || f.startsWith(s)) specs.add(s);
    if (!elenco.length) { for (const n of nomi) specs.add(`tests/${n.toLowerCase()}`); continue; }
    const chi = nomi.map((n) => riconosce(n));
    for (const s of elenco) if (chi.some((r) => r(s))) specs.add(s);
  }
  return [...specs];
}

/**
 * Per un file, gli spec fra i tracciati che portano il suo nome (di un'area larga, solo quelli che lo nominano), e quanto
 * quel nome è suo: l'omonimo per primo, gli altri come dice quantoSuo, 0 chi è soltanto della sua area. PURA.
 * → Map spec → quanto
 */
export function omonimeFra(tracked, { soglia = SOGLIA_AREA, tempi = new Map() } = {}) {
  const fatti = new Map();
  return (f) => {
    if (!fatti.has(f)) {
      const area = specsForChangedFiles([f], tracked);
      const suoi = quantoSuo(cheNominano(f, area, soglia), (s) => (omonimo(f, s) ? -1 : tempi.get(`${s}.spec.mjs`)));
      fatti.set(f, new Map((area.length > soglia ? [...suoi.keys()] : area).map((s) => [s, suoi.get(s) || 0])));
    }
    return fatti.get(f);
  };
}

const JS = /\.(?:m|c)?js$/;
const SPEC = /^tests\/[^/]+\.spec\.mjs$/;
const IMPORT = /(?:\bimport|\bexport)\s[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)|\bimport\s*['"]([^'"]+)['"]|\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
const PERCORSO = /\b(?:join|resolve)\s*\(([^()]*)\)/g;
const LETTERALE = /['"]([^'"\n]+)['"]/g;

/** I file del repo a cui `testo`, sorgente di `file`, rimanda. `esiste` dice se un percorso è un file tracciato. PURA. */
export function riferimenti(file, testo, esiste) {
  const dir = posix.dirname(file);
  const out = new Set();
  const norma = (p) => posix.normalize(p).replace(/^\.\//, '');
  // Le righe di solo commento non rimandano a niente: un esempio di codice citato lì faceva un arco falso.
  const codice = String(testo || '').split('\n').filter((r) => !/^\s*(?:\/\/|\/?\*)/.test(r)).join('\n');
  for (const m of codice.matchAll(IMPORT)) {
    const s = m[1] || m[2] || m[3] || m[4];
    if (!/^\.{1,2}\//.test(s)) continue;
    const base = norma(posix.join(dir, s));
    const trovato = [base, `${base}.js`, `${base}.mjs`, `${base}.cjs`, `${base}/index.js`].find(esiste);
    // Un modulo tolto dal ramo e ancora importato resta un rimando: lo spec che lo importa va lanciato.
    out.add(trovato || base);
  }
  // Uno script lanciato con spawn(process.execPath, [join(ROOT, 'tests', 'agent', 'prova.mjs')]) non è un import.
  for (const m of codice.matchAll(PERCORSO)) {
    const pezzi = [...m[1].matchAll(LETTERALE)].map((l) => l[1]);
    if (!pezzi.length || !JS.test(pezzi[pezzi.length - 1])) continue;
    const rel = pezzi.join('/');
    for (const c of [norma(rel), norma(posix.join(dir, rel))]) if (!c.startsWith('..') && esiste(c)) out.add(c);
  }
  out.delete(file);
  return [...out];
}

/**
 * Per ogni file di `changed`, gli spec (tests/<nome>, senza estensione) che lo raggiungono di rimando in rimando, fra i
 * sorgenti dati (Map percorso → testo). PURA. → Map file → spec
 */
export function specCheUsano(changed, sorgenti) {
  const esiste = (p) => sorgenti.has(p);
  const rimandi = new Map();
  for (const [f, testo] of sorgenti) rimandi.set(f, riferimenti(f, testo, esiste));
  const usatoDa = new Map();
  for (const spec of sorgenti.keys()) {
    if (!SPEC.test(spec)) continue;
    const visti = new Set();
    const pila = [spec];
    while (pila.length) {
      for (const d of rimandi.get(pila.pop()) || []) {
        if (visti.has(d)) continue;
        visti.add(d);
        pila.push(d);
      }
    }
    for (const d of visti) {
      if (!usatoDa.has(d)) usatoDa.set(d, []);
      usatoDa.get(d).push(spec.replace(/\.spec\.mjs$/, ''));
    }
  }
  return new Map([...new Set(changed)].map((f) => [f, usatoDa.get(f) || []]));
}

/** Per ogni file cambiato, `[file, area, partono, uso]`: gli spec per nome o uso, quelli che ne partono, quelli per uso. PURA. */
function areeDi({ changed, tracked, sorgenti, soglia = SOGLIA_AREA }) {
  const vivi = new Set(tracked.map(senzaEstensione));
  return [...specCheUsano(changed, sorgenti)].map(([f, uso]) => {
    const area = [...new Set([...specsForChangedFiles([f], tracked), ...uso])].filter((s) => vivi.has(s));
    return [f, area, area.length > soglia ? [...sempre(f), ...cheNominano(f, area, soglia)].filter((s) => vivi.has(s)) : area, uso];
  });
}

/**
 * La scelta per nome e uso, prima del tempo: per ogni file cambiato gli spec che porta, fra i tracciati. Se sono più di
 * `soglia` ne partono solo quelli che partono sempre e quelli che nominano il file; un altro file cambiato può comunque sceglierne
 * altri. PURA. → { specs, troppoLarghi: [{ file, spec, lanciati }], lasciati }: quanti spec ha il file e quanti ne
 * partono, e quanti in tutto restano a main.
 */
export function scegliSpec({ changed, tracked, sorgenti, soglia = SOGLIA_AREA }) {
  return dalleAree(areeDi({ changed, tracked, sorgenti, soglia }), soglia);
}

function dalleAree(aree, soglia = SOGLIA_AREA, specs = new Set(aree.flatMap(([, , partono]) => partono))) {
  const larghe = aree.filter(([, area]) => area.length > soglia);
  return {
    specs: [...specs],
    troppoLarghi: larghe.map(([file, area]) => ({ file, spec: area.length, lanciati: area.filter((s) => specs.has(s)).length })),
    lasciati: [...new Set(larghe.flatMap(([, area]) => area))].filter((s) => !specs.has(s)).length,
  };
}

/** I sorgenti JS tracciati in `root` dove un rimando può passare: i test, gli script e l'app. */
export function leggiSorgenti(root) {
  let elenco = [];
  try {
    elenco = execFileSync('git', ['ls-files', '-z', 'tests', 'scripts', 'src'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }).split('\u0000');
  } catch { return new Map(); }
  const sorgenti = new Map();
  for (const f of elenco) {
    if (!JS.test(f)) continue;
    try { sorgenti.set(f, readFileSync(join(root, f), 'utf8')); } catch { /* tolto dall'albero ma ancora nell'indice */ }
  }
  return sorgenti;
}

// `ls-files` e filtro in memoria: `--error-unmatch` stampava un errore per ogni spec inesistente, e sembrava un guasto.
const specTracciati = (root) => git(['ls-files', '-z', 'tests/*.spec.mjs'], root).out.split('\u0000').filter(Boolean);

/**
 * Gli spec che partono, da `prove` in ordine di vicinanza: le `fisse` sempre, e dei livelli SI_LANCIA le più vicine
 * finché il tempo di tutte, fisse comprese, arriva a MINUTI_DI_PROVE: misurato dalla suite, o stimato. PURA.
 */
function entroIlTempo(prove, fisse, tempi) {
  const dura = (p) => minutiDelloSpec(senzaEstensione(p.spec), tempi);
  const partono = new Set(prove.filter((p) => fisse.has(p.spec)).map((p) => p.spec));
  let min = prove.reduce((s, p) => s + (fisse.has(p.spec) ? dura(p) : 0), 0);
  for (const p of prove) {
    if (min >= MINUTI_DI_PROVE) break;
    if (partono.has(p.spec) || !SI_LANCIA.has(p.livello)) continue;
    partono.add(p.spec);
    min += dura(p);
  }
  return partono;
}

/**
 * La scelta con la mappa, una sola per finish:check e per lo strumento, che stampa l'elenco intero: `parte` dice quali
 * lancia finish:check. Dove la mappa conosce le funzioni di un file sceglie lei dalle righe cambiate; `regola` sono gli
 * spec che mette la scelta per nome e uso: dei file che lei non conosce (nuovi, test, script, fogli di stile), di quelli che partono
 * sempre, e fra gli spec che non ha mai visto; `area` il resto di un'area larga. `cambiati`: i soli file da guardare di
 * `diff` (fatto da `primaDi`), anche quelli che lui non elenca; `interi`: file da prendere tutti.
 */
export function sceltaConLaMappa({ mappa, diff = '', primaDi = '', cambiati = null, interi = [], root = ROOT }) {
  const { file: blocchi, nuovi, spostati, oggetti } = blocchiDelDiff(diff);
  // Il diff può finire su un commit qualunque: il testo di dopo è quello che nomina lui, sul disco se git non ce l'ha.
  const adesso = (f) => {
    if (!oggetti.has(f)) return null;
    const o = git(['cat-file', 'blob', oggetti.get(f)], root);
    if (o.ok) return o.out;
    try { return readFileSync(join(root, spostati.get(f) || f), 'utf8'); } catch { return null; }
  };
  const delDiff = [...blocchi.keys(), ...nuovi];
  const voluti = new Set(cambiati || delDiff);
  const salta = (f) => !voluti.has(f) && !voluti.has(spostati.get(f));
  const file = [...new Set([...interi, ...voluti, ...delDiff.filter((f) => !salta(f))])];
  const tracked = specTracciati(root);
  const sorgenti = leggiSorgenti(root);
  const { cambi, nota } = cambiDelDiff({ diff, primaDi, file: interi, salta, commitMappa: mappa.commit, root });
  const tempi = new Map(mappa.prove.map((p) => [p.spec, p.ms]));
  const omonime = omonimeFra(tracked, { tempi });
  const daMappa = proveDelCambio(mappa, cambi, { sorgente: sorgenteDellaMappa(mappa, root), adesso, omonime });

  const vivi = new Set(tracked);
  const prove = new Map(daMappa.prove.filter((p) => vivi.has(p.spec)).map((p) => [p.spec, p]));
  const aggiungi = (s, livello, f, stretto = 0) => {
    const spec = `${s}.spec.mjs`;
    if (!vivi.has(spec)) return;
    const c = prove.get(spec) || { spec, ms: tempi.get(spec) || 0, livello, nome: 0, stretto: 0, peso: 0, file: [] };
    prove.set(spec, {
      ...c,
      livello: ORDINE[livello] < ORDINE[c.livello] ? livello : c.livello,
      nome: Math.max(c.nome, omonime(f).get(s) || 0),
      stretto: Math.max(c.stretto, stretto),
      peso: c.peso + stretto,
      file: [...new Set([...c.file, f])],
    });
  };
  const conosce = (f) => Boolean(mappa.file[f]?.funzioni.length);
  const note = file.filter(conosce);
  const ignoti = note.length ? tracked.filter((s) => /^tests\/[^/]+$/.test(s) && !tempi.has(s)) : [];
  const gruppi = [areeDi({ changed: file.filter((f) => !conosce(f)), tracked, sorgenti }), areeDi({ changed: note, tracked: ignoti, sorgenti })];
  for (const f of note) for (const s of sempre(f)) aggiungi(s, 'regola', f);
  for (const aree of gruppi) {
    for (const [f, area, partono, uso] of aree) {
      for (const s of partono) aggiungi(s, 'regola', f, 1 / (uso.includes(s) ? uso : area).length);
      for (const s of area) if (!partono.includes(s)) aggiungi(s, 'area', f);
    }
  }
  const tutte = [...prove.values()].sort(piuVicine);
  const partono = entroIlTempo(tutte, new Set(file.flatMap(sempre).map((s) => `${s}.spec.mjs`)), tempi);
  const toccati = new Set(tutte.flatMap((p) => p.file));
  const contati = gruppi.map((aree) => dalleAree(aree, SOGLIA_AREA, new Set([...partono].map(senzaEstensione))));
  return {
    prove: tutte.map((p) => ({ ...p, parte: partono.has(p.spec) })),
    provati: file.filter((f) => toccati.has(f)),
    // Unit e prove dei giri sono prove loro stesse, che si lanciano per nome o per numero.
    senzaProve: file.filter((f) => /^(?:src|scripts|tests\/(?!unit\/|verifica\/))/.test(f) && !toccati.has(f)),
    troppoLarghi: contati.flatMap((c) => c.troppoLarghi),
    lasciati: tutte.length - partono.size,
    ignoti: ignoti.length,
    nota,
  };
}

/**
 * La scelta sull'albero `root`, coi file che non scelgono perché cambiano solo nei commenti. Con la `mappa` della suite è
 * quella di sceltaConLaMappa (#2502), senza è tutta per nome e uso, coi tempi stimati. `specs`: quelli che si lanciano.
 */
export function specDellaScelta({ changed, base, root = ROOT, mappa = null }) {
  const soloCommenti = cambiatiSoloNeiCommenti(changed, { base, root });
  const cambiati = changed.filter((f) => !soloCommenti.includes(f));
  const nomi = (prove) => prove.filter((p) => p.parte).map((p) => senzaEstensione(p.spec));
  if (!mappa) {
    const scelta = sceltaConLaMappa({ mappa: { prove: [], insiemi: [], file: {} }, cambiati, root });
    return { ...scelta, soloCommenti, specs: nomi(scelta.prove) };
  }
  const mb = git(['merge-base', base, 'HEAD'], root);
  const primaDi = mb.ok ? mb.out.trim() : base;
  const diff = git(['diff', '-U0', '--no-color', '--no-ext-diff', primaDi], root).out;
  const scelta = sceltaConLaMappa({ mappa, diff, primaDi, cambiati, root });
  const legate = scelta.prove.filter((p) => p.livello === 'funzione' || p.livello === 'nome');
  return { ...scelta, soloCommenti, specs: nomi(scelta.prove), daMappa: { specs: nomi(legate), legati: legate.length, ignoti: scelta.ignoti, nota: scelta.nota } };
}

/**
 * `finish:check -- --solo [spec…]`: gli unit e quei soli spec, per chi corregge o riallinea un lavoro già provato (#4475).
 * → { solo: null senza l'opzione, ignoti, errore }. Uno spec che non c'è ferma: saltarlo sembrerebbe un verde. PURA.
 */
export function specChiesti(args, { checkOnly, esiste }) {
  if (!args.includes('--solo')) return { solo: null, ignoti: args, errore: '' };
  const altri = args.filter((a) => a !== '--solo');
  const ignoti = altri.filter((a) => a.startsWith('-'));
  const solo = [...new Set(altri.filter((a) => !a.startsWith('-')).map(senzaEstensione))];
  const mancano = solo.filter((s) => !s.startsWith('tests/') || !esiste(`${s}.spec.mjs`));
  let errore = '';
  if (!checkOnly) errore = '--solo vale solo con --check: la fusione vuole i controlli interi';
  else if (mancano.length) errore = `Spec che non ci sono: ${mancano.join(', ')} (si scrivono come tests/nome.spec.mjs)`;
  return { solo, ignoti, errore };
}

function elencoCorto(file, mostrati = 8) {
  return file.slice(0, mostrati).join(', ') + (file.length > mostrati ? ` e altri ${file.length - mostrati}` : '');
}

/**
 * Perché la scelta degli spec è quella, quando non è ovvio: nessuno spec, un'area larga, file tolti perché cambiano solo
 * nei commenti, e quante prove restano alla suite. Un lavoro sul server fa girare qui solo gli unit, e chi legge deve
 * sapere perché (#2425). `provati`: i file di cui la mappa conosce le prove, anche se qui non ne parte nessuna. PURA.
 */
export function motivoDellaScelta({ changed = [], soloCommenti = [], troppoLarghi = [], provati = [], lasciati = 0, specs = 0 }) {
  const tolti = soloCommenti.filter((f) => changed.includes(f));
  const larghi = troppoLarghi.filter((l) => changed.includes(l.file));
  const rigaLarghi = larghi.length
    ? `▸ Aree oltre ${SOGLIA_AREA} spec, da cui lancio solo quelli che servono al file: ${elencoCorto(larghi.map((l) => `${l.file} (${l.lanciati || 'nessuno'} di ${l.spec})`))}.`
    : '';
  const rigaLasciati = lasciati ? `▸ Qui al più circa ${MINUTI_DI_PROVE} minuti di prove, dalle più vicine al codice cambiato: altre ${lasciati} le corre la suite dopo la fusione.` : '';
  const conLarghi = (riga) => [riga, rigaLarghi, rigaLasciati].filter(Boolean).join('\n');
  if (specs > 0) return conLarghi(tolti.length ? `▸ Cambiano solo nei commenti, e non scelgono spec: ${elencoCorto(tolti)}.` : '');
  if (!changed.length) return '▸ Nessuno spec da lanciare: il ramo non cambia file rispetto alla linea principale. Corro solo gli unit.';
  const nonDetti = changed.filter((f) => !tolti.includes(f) && !larghi.some((l) => l.file === f));
  const aMain = nonDetti.filter((f) => provati.includes(f));
  const altri = nonDetti.filter((f) => !aMain.includes(f));
  const parti = [
    ...(tolti.length ? [`${tolti.length} cambiano solo nei commenti (${elencoCorto(tolti)})`] : []),
    ...(aMain.length ? [`${aMain.length} li prova solo la suite su main (${elencoCorto(aMain)})`] : []),
    ...(altri.length ? [`${tolti.length || larghi.length || aMain.length ? 'gli altri' : `tutti (${changed.length})`} non li prova nessuno spec (${elencoCorto(altri)})`] : []),
  ];
  return conLarghi(parti.length ? `▸ Nessuno spec da lanciare, corro solo gli unit: dei file cambiati, ${parti.join('; ')}.` : '▸ Nessuno spec da lanciare, corro solo gli unit.');
}

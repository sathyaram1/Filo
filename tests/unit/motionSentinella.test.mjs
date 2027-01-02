// Sentinella del token `motion` (#837): ogni durata di transition/animation scritta sotto src/ (CSS, <style>
// delle pagine HTML, CSS dentro i .js) passa da --sn-motion, così «togli le animazioni» arriva ovunque; gli
// indicatori d'attesa restano in moto, più lenti (#1270). .animate() e timer li scala SN_THEME_TOKENS.motionMs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = join(ROOT, 'src');

// Animazioni che misurano un tempo vero (un'attesa che scade comunque): scalarle mentirebbe.
const ECCEZIONI = [
  { file: 'src/styles/voce.css', contiene: 'var(--sn-voce-attesa', perche: "l'anello si svuota nel tempo vero per annullare la richiesta a voce" },
  { file: 'src/pages/dashboard/dashboard.css', contiene: 'var(--dash-pausa-quadrato', perche: 'il quadrato si accende nel tempo vero in cui ignora i clic (#1296)' },
  { file: 'src/styles/sidebar.css', contiene: 'var(--sn-pausa-quadrato', perche: 'lo stesso quadrato nell\'Aiuto (#578.1)' },
];

const DECL = /(?:^|[\s;{])((?:-webkit-)?(?:transition|animation)(?:-duration|-delay)?)\s*:\s*([^;{}]*)/g;
const AVVOLTA = /calc\(\s*(?:-?\d*\.?\d+m?s|var\(\s*--[\w-]+\s*(?:,(?:[^()]|\([^()]*\))*)?\))\s*\*\s*var\(\s*--sn-motion\s*(?:,\s*1\s*)?\)\s*\)/g;
const DURATA = /(?<![\w.#-])-?\d*\.?\d+m?s(?![\w-])/g;
// Un indicatore che dice «sto lavorando» (rotella, barra senza percentuale, segnaposto che pulsa) con le animazioni
// tolte gira lo stesso, 2,5 volte più lento: a --sn-motion 0 il max() vale 2,5, da 0,001 in su vale --sn-motion.
// Una pagina che carica non deve sembrare bloccata (#1270). Fattore e forma stanno solo qui.
const ATTESA = /calc\(\s*\d*\.?\d+m?s\s*\*\s*max\(\s*var\(\s*--sn-motion\s*,\s*1\s*\)\s*,\s*2\.5\s*-\s*10000\s*\*\s*var\(\s*--sn-motion\s*,\s*1\s*\)\s*\)\s*\)/g;
const usaAttesa = (valore) => new RegExp(ATTESA.source).test(valore);

// Le animazioni senza fine che NON dicono «sto lavorando»: con le animazioni tolte si fermano.
const DECORATIVE = [
  { file: 'src/renderer/shell.css', nome: 'tab-glow-pulse', perche: 'la scheda che riproduce audio: lo dice già la sua icona' },
  { file: 'src/renderer/shell.css', nome: 'ringPulse', perche: 'il timer che suona chiama l\'attenzione, non lavora' },
  { file: 'src/pages/dashboard/dashboard.css', nome: 'dash-ring-pulse', perche: 'lo stesso timer che suona, sulla carta' },
  { file: 'src/styles/popup.css', nome: 'sn-dictate-pulse', perche: 'il pallino rosso della dettatura resta acceso anche fermo' },
  { file: 'src/pages/registra/registra.css', nome: 'batte', perche: 'il pallino rosso della registrazione resta acceso anche fermo' },
  { file: 'src/styles/voce.css', nome: 'sn-voce-respiro', perche: 'il microfono che ascolta: aspetta l\'utente, non lavora' },
  { file: 'src/main/boxDelleLettere.js', nome: 'attesa', perche: 'il tasto aspetta che l\'utente prema la lettera nuova' },
  { file: 'src/styles/highlight.css', nome: 'sn-highlight-pulse', perche: 'la cornice dell\'Aiuto indica un punto, non un lavoro' },
  { file: 'src/styles/highlight.css', nome: 'sn-highlight-shimmer', perche: 'il riflesso della stessa cornice' },
  { file: 'src/pages/manage/manage.html', nome: 'mg-eval-pulse', perche: 'il bordo della carta: il lavoro lo dicono i pallini accanto' },
  { file: 'src/pages/dashboard/dashboard.css', nome: 'sn-refine-va', perche: 'il pallino che mostra la velocità scelta: a 0 deve stare fermo' },
  { file: 'src/styles/pannelloDestro.css', nome: 'pd-oscilla', perche: 'il cartellino che invita ad aprire la barra: fermo si vede lo stesso' },
  { file: 'src/styles/pannelloDestro.css', nome: 'pd-penzola', perche: 'la carta dello stesso cartellino' },
  { file: 'src/styles/pannelloDestro.css', nome: 'pd-onda', perche: 'il filo dello stesso cartellino' },
];

const senzaCommentiCss = (css) => css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));

// Le durate scritte senza la variabile in un testo CSS: [{ riga, dichiarazione }].
export function durateSenzaMotion(css) {
  const senzaCommenti = senzaCommentiCss(css);
  const fuori = [];
  for (const m of senzaCommenti.matchAll(DECL)) {
    const resto = m[2].replace(AVVOLTA, '').replace(ATTESA, '');
    const nude = (resto.match(DURATA) || []).filter((t) => parseFloat(t) !== 0);
    if (nude.length || /var\(\s*--(?!sn-motion\b)/.test(resto)) {
      const riga = senzaCommenti.slice(0, m.index).split('\n').length;
      fuori.push({ riga, dichiarazione: `${m[1]}: ${m[2].trim().replace(/\s+/g, ' ')}` });
    }
  }
  return fuori;
}

function* fileSotto(dir) {
  for (const nome of readdirSync(dir)) {
    const p = join(dir, nome);
    if (statSync(p).isDirectory()) yield* fileSotto(p);
    else if (/\.(css|html|m?js)$/.test(nome)) yield p;
  }
}

function cssDi(percorso) {
  return cssDiTesto(readFileSync(percorso, 'utf8'), percorso);
}

function cssDiTesto(testo, percorso) {
  if (!percorso.endsWith('.html')) return testo;
  // Fuori dagli <style> e dagli attributi style si sbianca tutto tranne gli a capo: le righe restano quelle del file.
  let out = '';
  let da = 0;
  for (const m of testo.matchAll(/(<style\b[^>]*>)([\s\S]*?)<\/style>|(\sstyle\s*=\s*["'])([^"']*)/gi)) {
    const apertura = m[1] ?? m[3];
    const css = m[2] ?? m[4];
    const inizio = m.index + apertura.length;
    out += testo.slice(da, inizio).replace(/[^\n]/g, ' ') + (m[4] !== undefined ? `${css};` : css);
    da = inizio + css.length;
  }
  return out + testo.slice(da).replace(/[^\n]/g, ' ');
}

test('ogni durata di transition/animation sotto src/ passa da --sn-motion', () => {
  const rossi = [];
  let viste = 0;
  for (const p of fileSotto(SRC)) {
    const rel = relative(ROOT, p).split('\\').join('/');
    const css = cssDi(p);
    viste += [...css.matchAll(DECL)].length;
    for (const f of durateSenzaMotion(css)) {
      if (ECCEZIONI.some((e) => e.file === rel && f.dichiarazione.includes(e.contiene))) continue;
      rossi.push(`${rel}:${f.riga}  ${f.dichiarazione}`);
    }
  }
  assert.ok(viste > 150, `la sentinella vede solo ${viste} dichiarazioni: la ricerca si è rotta`);
  assert.deepEqual(rossi, [], 'Durate scritte a mano: avvolgile in calc(<durata> * var(--sn-motion, 1)).\n' + rossi.join('\n'));
});

test('le eccezioni esistono ancora (una che non serve più si toglie)', () => {
  for (const e of ECCEZIONI) {
    const css = cssDi(join(ROOT, e.file));
    assert.ok(durateSenzaMotion(css).some((f) => f.dichiarazione.includes(e.contiene)), `${e.file}: ${e.contiene} non c'è più`);
  }
});

test('la sentinella riconosce le durate nude e lascia passare quelle avvolte', () => {
  const nude = durateSenzaMotion(`
    .a { transition: opacity 0.15s ease, transform 120ms; }
    .b { animation: gira .8s linear infinite; }
    .c { animation-delay: -0.3s; }
    .d { transition: width var(--dur) ease; }
    .e {
      transition: max-height 300ms ease,
        color 160ms;
    }`);
  assert.equal(nude.length, 5);
  assert.equal(nude[4].riga, 7);
  const pagina = '<p style="transition: opacity .2s">x</p>\n<style>.a { animation: gira 1s; }</style>';
  assert.deepEqual(durateSenzaMotion(cssDiTesto(pagina, 'x.html')).map((f) => f.riga), [1, 2]);
  assert.deepEqual(durateSenzaMotion(`
    .a { transition: opacity calc(0.15s * var(--sn-motion, 1)) ease, visibility 0s linear calc(var(--dur) * var(--sn-motion, 1)); }
    .b { animation: gira calc(.8s * var(--sn-motion, 1)) cubic-bezier(.2, .8, .2, 1) infinite; }
    .c { transition: none; animation: none; transition-property: opacity; animation-name: x; }
    .d { animation: nodo 0s; } /* transition: opacity 2s */`), []);
});

// Le animazioni senza fine di un testo CSS: [{ riga, nome, attesa }].
export function animazioniInfinite(css) {
  const pulito = senzaCommentiCss(css);
  const out = [];
  for (const m of pulito.matchAll(DECL)) {
    if (!/^(?:-webkit-)?animation$/.test(m[1]) || !/\binfinite\b/.test(m[2])) continue;
    out.push({ riga: pulito.slice(0, m.index).split('\n').length, nome: m[2].trim().split(/\s+/)[0], attesa: usaAttesa(m[2]) });
  }
  return out;
}

// Col movimento ridotto del sistema un indicatore d'attesa rallenta, non si ferma; e la durata che prende lì
// resta da indicatore, se no a --sn-motion 0 si fermerebbe lo stesso: [{ riga, selettore, dichiarazione }].
export function attesaFermataNelRidotto(css) {
  if (!/prefers-reduced-motion/.test(css)) return [];
  const pulito = senzaCommentiCss(css);
  const sel = (s) => s.split(',').map((x) => x.trim().replace(/\s+/g, ' ')).filter(Boolean);
  const regole = [...pulito.matchAll(/(?<=^|[{}])([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ da: m.index + m[1].length - m[1].trimStart().length, selettori: sel(m[1]), corpo: m[2] }));
  const ridotti = [];
  for (const m of pulito.matchAll(/@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{/g)) {
    let livello = 1;
    let i = m.index + m[0].length;
    for (; i < pulito.length && livello; i++) livello += pulito[i] === '{' ? 1 : pulito[i] === '}' ? -1 : 0;
    ridotti.push([m.index, i]);
  }
  const nelRidotto = (r) => ridotti.some(([a, b]) => r.da > a && r.da < b);
  const attesa = new Set(regole
    .filter((r) => !nelRidotto(r) && animazioniInfinite(`{${r.corpo}}`).some((a) => a.attesa))
    .flatMap((r) => r.selettori));
  const fuori = [];
  for (const r of regole.filter(nelRidotto)) {
    const colpiti = r.selettori.filter((s) => attesa.has(s));
    if (!colpiti.length) continue;
    for (const d of r.corpo.matchAll(DECL)) {
      const ferma = /^(?:-webkit-)?animation(?:-name)?$/.test(d[1]) && /^\s*none\s*$/.test(d[2]);
      const durata = /^(?:-webkit-)?animation(?:-duration)?$/.test(d[1]) && DURATA.test(d[2]) && !usaAttesa(d[2]);
      DURATA.lastIndex = 0;
      if (ferma || durata) {
        fuori.push({ riga: pulito.slice(0, r.da).split('\n').length, selettore: colpiti.join(', '), dichiarazione: `${d[1]}: ${d[2].trim()}` });
      }
    }
  }
  return fuori;
}

test('ogni animazione senza fine è un indicatore d\'attesa che con le animazioni tolte gira più lento, o è decorativa col perché', () => {
  const rossi = [];
  const viste = new Set();
  let attese = 0;
  for (const p of fileSotto(SRC)) {
    const rel = relative(ROOT, p).split('\\').join('/');
    for (const a of animazioniInfinite(cssDi(p))) {
      const decorativa = DECORATIVE.find((d) => d.file === rel && d.nome === a.nome);
      if (decorativa) viste.add(decorativa);
      if (a.attesa) attese++;
      if (a.attesa && decorativa) rossi.push(`${rel}:${a.riga}  ${a.nome} è nell'elenco delle decorative ma gira come un indicatore d'attesa`);
      else if (!a.attesa && !decorativa) rossi.push(`${rel}:${a.riga}  ${a.nome}`);
    }
  }
  assert.ok(attese > 25, `la sentinella vede solo ${attese} indicatori d'attesa: la ricerca si è rotta`);
  assert.deepEqual(rossi, [], 'Animazione senza fine non classificata: se dice «sto lavorando» la durata è '
    + 'calc(<durata> * max(var(--sn-motion, 1), 2.5 - 10000 * var(--sn-motion, 1))), se no va in DECORATIVE col perché.\n'
    + rossi.join('\n'));
  assert.deepEqual(DECORATIVE.filter((d) => !viste.has(d)).map((d) => `${d.file} ${d.nome}`), [], 'decorative che non esistono più: si tolgono');
});

// I giri disegnati dal codice (requestAnimationFrame che richiama la sua funzione) in un file che legge il moltiplicatore:
// la ricerca nei fogli di stile non li vede (#1270). Uno d'attesa rallenta di 2,5 volte a 0 (`|| 2.5`), non si ferma.
const GIRI_JS = [
  { file: 'src/pages/dashboard/filo-attesa.js', nome: 'disegna', attesa: true, perche: 'il filo della chat che dice «Filo sta lavorando»' },
  { file: 'src/pages/dashboard/dashboard-editor-campo.js', nome: 'passo', attesa: false, perche: 'il velo del campo: una corsa che finisce, non un\'attesa' },
  { file: 'src/shared/schedeInChat.js', nome: 'veglia', attesa: false, perche: 'controlla il testo scritto dal codice, non disegna movimento' },
  { file: 'src/pages/dashboard/dashboard-file.js', nome: 'misuraChat', attesa: false, perche: 'lo spazio delle risposte sotto il documento: si misura quando arriva del testo, non si muove' },
  { file: 'src/content/lettoreVideo.js', nome: 'tic', attesa: false, perche: 'il pallino della barra segue il video mentre va: è il tempo vero, non un\'attesa' },
  { file: 'src/shared/fotoVista.js', nome: 'fai', attesa: false, perche: 'la foto che si stringe con la barra: una corsa che finisce, non un\'attesa' },
  { file: 'src/shared/linguettaDestra.js', nome: 'passo', attesa: false, perche: 'la linguetta che esce e rientra: una corsa che finisce, non un\'attesa' },
  { file: 'src/renderer/cartaSinistra.js', nome: 'passo', attesa: false, perche: 'la carta che esce e rientra: una corsa che finisce, non un\'attesa' },
];
const SEGNO_ATTESA_JS = /\|\|\s*2\.5\b/;

export function giriCheLeggonoIlMoto(js) {
  if (!/motionFactor\(|durataAnimazione\(|animazioniTolte\(|prefers-reduced-motion|--sn-motion/.test(js)) return [];
  const nomi = new Set([...js.matchAll(/requestAnimationFrame\(\s*([A-Za-z_$][\w$]*)\s*\)/g)].map((m) => m[1]));
  return [...nomi].filter((n) => new RegExp(`function\\s+${n}\\s*\\(|(?:const|let)\\s+${n}\\s*=`).test(js));
}

test('ogni giro disegnato dal codice che legge il moltiplicatore è classificato, e quelli d\'attesa non si fermano a 0', () => {
  const rossi = [];
  const visti = new Set();
  for (const p of fileSotto(SRC)) {
    if (!/\.m?js$/.test(p)) continue;
    const rel = relative(ROOT, p).split('\\').join('/');
    const js = readFileSync(p, 'utf8');
    for (const nome of giriCheLeggonoIlMoto(js)) {
      const voce = GIRI_JS.find((g) => g.file === rel && g.nome === nome);
      if (!voce) { rossi.push(`${rel}  ${nome}: non classificato`); continue; }
      visti.add(voce);
      if (voce.attesa && !SEGNO_ATTESA_JS.test(js)) rossi.push(`${rel}  ${nome}: d'attesa ma senza il rallentamento \`|| 2.5\``);
    }
  }
  assert.deepEqual(rossi, [], 'Un giro che dice «sto lavorando» a 0 rallenta di 2,5 volte; gli altri vanno in GIRI_JS col perché.\n' + rossi.join('\n'));
  assert.deepEqual(GIRI_JS.filter((g) => !visti.has(g)).map((g) => `${g.file} ${g.nome}`), [], 'giri che non esistono più: si tolgono');
});

test('la sentinella dei giri vede un giro che si richiama in un file che legge il moltiplicatore', () => {
  assert.deepEqual(giriCheLeggonoIlMoto('const k = T.motionFactor(document); function gira() { requestAnimationFrame(gira); } requestAnimationFrame(gira);'), ['gira']);
  assert.deepEqual(giriCheLeggonoIlMoto('function gira() { requestAnimationFrame(gira); }'), []);
});

test('col movimento ridotto del sistema nessun indicatore d\'attesa si ferma', () => {
  const rossi = [];
  for (const p of fileSotto(SRC)) {
    const rel = relative(ROOT, p).split('\\').join('/');
    for (const f of attesaFermataNelRidotto(cssDi(p))) rossi.push(`${rel}:${f.riga}  ${f.selettore} { ${f.dichiarazione} }`);
  }
  assert.deepEqual(rossi, []);
});

test('la sentinella riconosce indicatori d\'attesa, decorative e fermate nel movimento ridotto', () => {
  const css = `
    .gira { animation: g calc(0.8s * max(var(--sn-motion, 1), 2.5 - 10000 * var(--sn-motion, 1))) linear infinite; }
    .pulsa { animation: p calc(1s * var(--sn-motion, 1)) ease infinite; }
    .una { animation: u calc(1s * var(--sn-motion, 1)) forwards; }
    @media (prefers-reduced-motion: reduce) {
      .gira, .pulsa { animation: none; }
    }
    @media (prefers-reduced-motion: reduce) { .gira { animation-duration: calc(2s * var(--sn-motion, 1)); } }`;
  assert.deepEqual(animazioniInfinite(css).map((a) => [a.nome, a.attesa]), [['g', true], ['p', false]]);
  assert.deepEqual(durateSenzaMotion(css), []);
  assert.deepEqual(attesaFermataNelRidotto(css).map((f) => [f.riga, f.dichiarazione]), [
    [6, 'animation: none'],
    [8, 'animation-duration: calc(2s * var(--sn-motion, 1))'],
  ]);
  assert.deepEqual(attesaFermataNelRidotto(`
    .gira { animation: g calc(0.8s * max(var(--sn-motion, 1), 2.5 - 10000 * var(--sn-motion, 1))) linear infinite; }
    @media (prefers-reduced-motion: reduce) { .gira { animation-duration: calc(2s * max(var(--sn-motion, 1), 2.5 - 10000 * var(--sn-motion, 1))); } }`), []);
});

// Morbido o immediato lo decide solo lei: una copia locale che legge il sistema e non le Preferenze (#2786.2), o il
// contrario, scrive 'smooth' a mano anche dentro una condizione.
export const scorrimentoAMano = (riga) => !/scrollBehavior\(/.test(riga)
  && (/['"`]smooth['"`]/.test(riga) || /scroll-behavior\s*:\s*smooth/.test(riga));

test('lo scorrimento morbido passa da SN_THEME_TOKENS.scrollBehavior (a motion 0 si salta)', () => {
  const rossi = [];
  for (const p of fileSotto(SRC)) {
    const rel = relative(ROOT, p).split('\\').join('/');
    if (rel === 'src/shared/themeTokens.js') continue;
    readFileSync(p, 'utf8').split('\n').forEach((riga, i) => {
      if (scorrimentoAMano(riga)) rossi.push(`${rel}:${i + 1}`);
    });
  }
  assert.deepEqual(rossi, []);
});

test('la sentinella dello scorrimento vede anche la scelta scritta in una condizione', () => {
  assert.ok(scorrimentoAMano("col.scrollBy({ top: 4, behavior: ridotto() ? 'auto' : 'smooth' });"));
  assert.ok(scorrimentoAMano("el.scrollIntoView({ behavior: 'smooth' });"));
  assert.ok(scorrimentoAMano('.a { scroll-behavior: smooth; }'));
  assert.ok(!scorrimentoAMano("el.scrollIntoView({ behavior: window.SN_THEME_TOKENS?.scrollBehavior(document) || 'smooth' });"));
  assert.ok(!scorrimentoAMano('col.scrollBy({ top: 4, behavior: scorrimento() });'));
});

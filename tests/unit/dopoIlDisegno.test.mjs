// I content script delle pagine filo:// si caricano a pezzi dopo il primo disegno, e chi ne tocca uno prima lo trova.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dopoIlDisegno = createRequire(import.meta.url)('../../src/preload/dopo-il-disegno.js');

function finta() {
  const quadri = [];
  const rese = [];
  return {
    quadri, rese,
    requestAnimationFrame: (f) => quadri.push(f),
    scheduler: { postTask: (f, o) => { rese.push([f, o]); } },
  };
}
const attimo = () => new Promise((r) => setTimeout(r, 5));

test('niente parte prima del disegno; poi un pezzo alla volta, in ordine, cedendo il passo in mezzo', async () => {
  const w = finta();
  let t = 0;
  const d = dopoIlDisegno(w, { ora: () => t });
  const fatti = [];
  for (let i = 0; i < 5; i++) d.passo(() => { fatti.push(i); t += 4; });
  d.parti();
  await attimo();
  assert.deepEqual(fatti, []);
  w.quadri.shift()();
  await attimo();
  assert.equal(w.rese[0][1].priority, 'background');
  const visti = [];
  while (w.rese.length) { w.rese.shift()[0](); await attimo(); visti.push(fatti.length); }
  assert.deepEqual(fatti, [0, 1, 2, 3, 4]);
  assert.deepEqual(visti, [2, 4, 5], 'due passi da 4 ms per pezzo, non tutti insieme');
});

test('una pagina che non disegna carica lo stesso', async () => {
  const w = finta();
  const d = dopoIlDisegno(w);
  let fatto = false;
  d.passo(() => { fatto = true; });
  d.parti();
  await new Promise((r) => setTimeout(r, 300));
  while (w.rese.length) { w.rese.shift()[0](); await attimo(); }
  assert.equal(fatto, true);
});

test('il primo che tocca un modulo lo trova, coi precedenti già caricati e nell\'ordine di sempre', () => {
  const w = finta();
  const d = dopoIlDisegno(w);
  const visto = [];
  d.passo(() => { visto.push(typeof w.SN_MENU); w.SN_GESTI = { n: 1 }; }, 'SN_GESTI');
  d.passo(() => { visto.push(w.SN_GESTI.n); w.SN_MENU = { apri: () => 'aperto' }; });
  d.parti();
  assert.equal(w.SN_MENU?.apri(), 'aperto');
  assert.deepEqual(visto, ['undefined', 1], 'un modulo che ne cerca uno più avanti non lo trova, come prima');
  assert.deepEqual(w.SN_GESTI, { n: 1 });
  assert.equal(w.SN_POPUP, undefined, 'chi non è nato resta assente, senza più promesse');
  assert.equal('SN_POPUP' in w, false);
});

test('un modulo che la pagina ha già resta il suo', () => {
  const w = finta();
  w.SN_ICONS_UTIL = 'della pagina';
  const d = dopoIlDisegno(w);
  d.passo(() => {}, 'SN_ICONS_UTIL');
  assert.equal(w.SN_ICONS_UTIL, 'della pagina');
});

test('ogni nome dei content script che una pagina usa è promesso prima che si carichino', () => {
  const file = (d) => readdirSync(join(ROOT, d)).flatMap((f) => { const p = join(d, f); return statSync(join(ROOT, p)).isDirectory() ? file(p) : p.endsWith('.js') ? [p] : []; });
  const leggi = (p) => readFileSync(join(ROOT, p), 'utf8');
  const preload = leggi('src/preload/internal-preload.js');
  const promessi = new Set([...dopoIlDisegno.NATI_COI_CONTENT, ...[...preload.matchAll(/safe\([^\n]*'(SN_[A-Z0-9_]+)'\);/g)].map((m) => m[1])]);
  const usati = new Set(file('src/pages').flatMap((p) => [...leggi(p).matchAll(/\bSN_[A-Z0-9_]+/g)].map((m) => m[0])));
  const nati = new Set(file('src/content').flatMap((p) => [...leggi(p).matchAll(/(?:global|globalThis|window|self)\.(SN_[A-Z0-9_]+) = /g)].map((m) => m[1])));
  assert.ok(nati.size > 10 && usati.size > 50, 'la lettura dei sorgenti è rotta');
  assert.deepEqual([...nati].filter((n) => usati.has(n) && !promessi.has(n)), [], 'aggiungili a NATI_COI_CONTENT in src/preload/dopo-il-disegno.js');
});

// Un nome promesso, letto mentre la pagina si apre, carica tutti i content script insieme: 150 ms prima del contenuto.
// La Cronologia lo faceva attraverso storage.js. Gestione e bacheca restano da sistemare.
const VUOLE = { 'storage.js': 'nomiSito.js', 'pageBootstrap.js': 'avvisiTempo.js' };
const ANCORA_SENZA = new Set(['manage.html', 'board.html']);
test('le pagine di Filo caricano da sé quello che storage.js e pageBootstrap.js nominano all\'apertura', () => {
  const mancano = [];
  for (const c of readdirSync(join(ROOT, 'src', 'pages'))) {
    const cartella = join(ROOT, 'src', 'pages', c);
    if (!statSync(cartella).isDirectory()) continue;
    for (const f of readdirSync(cartella).filter((n) => n.endsWith('.html') && !ANCORA_SENZA.has(n))) {
      const html = readFileSync(join(cartella, f), 'utf8');
      for (const [chi, cosa] of Object.entries(VUOLE)) {
        if (html.includes(`shared/${chi}"`) && !html.includes(`shared/${cosa}"`)) mancano.push(`${c}/${f}: manca ${cosa}`);
      }
    }
  }
  assert.deepEqual(mancano, []);
});

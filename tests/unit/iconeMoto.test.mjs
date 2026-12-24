// #3136 — le regole del movimento delle icone (src/styles/ICONS.md § Movimento) che si misurano senza aprire Filo:
// ogni icona dichiara il suo movimento o «ferma», le coppie combaciano, le durate stanno sotto il tetto, niente si
// muove al passaggio del mouse, e chi carica le icone carica anche il motore.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, sep } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.self = globalThis;
require(join(ROOT, 'src', 'shared', 'icons.js'));
require(join(ROOT, 'src', 'shared', 'iconeMoto.js'));
require(join(ROOT, 'src', 'shared', 'themeTokens.js'));
const { SN_ICONS: ICONS, SN_ICONS_UTIL: U, SN_MOTO: M, SN_THEME_TOKENS: T } = globalThis;

const chiavi = Object.keys(ICONS);
const conTipo = (tipo) => chiavi.filter((k) => U.moto(k)[tipo]);
const elementi = (k) => (ICONS[k](24).replace(/^<svg[^>]*>|<\/svg>$/g, '').match(/<(?!\/)[a-z]+/g) || []).length;

function sorgenti(cartella, fine, out = []) {
  for (const e of readdirSync(cartella, { withFileTypes: true })) {
    const p = join(cartella, e.name);
    if (e.isDirectory()) { if (e.name !== 'vendor') sorgenti(p, fine, out); } else if (fine.some((f) => e.name.endsWith(f))) out.push(p);
  }
  return out;
}
const corto = (p) => relative(ROOT, p).split(sep).join('/');

test('ogni icona dichiara il suo movimento o «ferma»', () => {
  const zitte = chiavi.filter((k) => {
    const m = U.moto(k);
    return m !== 'ferma' && !(m && typeof m === 'object' && (m.corso || m.clic || m.stato));
  });
  assert.deepEqual(zitte, [], 'icone senza dichiarazione: le domande da farsi stanno in ICONS.md § Movimento');
  assert.equal(U.moto('nonEsiste'), null);
});

test('un movimento dichiarato esiste, e le parti che muove stanno nel disegno', () => {
  for (const [tipo, catalogo] of [['corso', M.CORSO], ['clic', M.CLIC]]) {
    for (const k of conTipo(tipo)) {
      const { gesto, parti } = U.moto(k)[tipo];
      const g = catalogo[gesto];
      assert.ok(g, `${k}: gesto «${gesto}» sconosciuto`);
      if (g.sostituisce) continue;
      if (parti === '*') { assert.ok(g.parti.p, `${k}: «${gesto}» non ha la parte p`); continue; }
      const classi = parti.split(' ');
      assert.equal(classi.length, elementi(k), `${k}: una parte per elemento del disegno`);
      const usate = new Set(classi.flatMap((c) => c.split('+')).filter((c) => c !== '.'));
      for (const c of usate) assert.ok(g.parti[c], `${k}: «${gesto}» non ha la parte ${c}`);
      for (const c of Object.keys(g.parti)) assert.ok(usate.has(c) || (g.aggiunte && g.aggiunte[c]), `${k}: la parte ${c} di «${gesto}» non sta su nessun elemento`);
    }
  }
});

test('le due chiavi di una coppia dichiarano la stessa coppia, e ogni coppia ha le sue icone', () => {
  for (const [nome, c] of Object.entries(U.COPPIE)) {
    assert.ok(M.STATO[c.tipo], `${nome}: passaggio «${c.tipo}» sconosciuto`);
    assert.ok(c.a.length, `${nome}: senza primo stato`);
    for (const k of [...c.a, ...c.b]) assert.equal(U.moto(k)?.stato, nome, `${k} sta nella coppia ${nome} ma ne dichiara un'altra`);
    assert.deepEqual(c.a.filter((k) => c.b.includes(k)), []);
  }
  for (const k of conTipo('stato')) {
    const c = U.COPPIE[U.moto(k).stato];
    assert.ok(c && [...c.a, ...c.b].includes(k), `${k}: la sua coppia non la conosce`);
  }
});

test('la barra che si disegna è l’unica differenza fra i due stati', () => {
  const parti = (k) => ICONS[k](24).replace(/^<svg[^>]*>|<\/svg>$/g, '').match(/<[^>]+\/>/g);
  for (const [nome, c] of Object.entries(U.COPPIE)) {
    if (c.tipo !== 'barra') continue;
    for (const [i, b] of c.b.entries()) {
      const a = parti(c.a[i] || c.a[0]);
      const altro = parti(b);
      assert.ok(a.every((x) => altro.includes(x)), `${nome}: ${b} non è lo stesso disegno con la barra`);
      assert.equal(altro.length, a.length + 1, `${nome}: ${b} aggiunge solo la barra`);
    }
  }
});

// Il tetto è «sotto mezzo secondo». Restano sopra solo i movimenti che l'owner ha provato e approvato così, a questa
// durata esatta: chi ne allunga uno, o ne aggiunge, passa da qui.
const APPROVATI_OLTRE = {
  copia: 1000, vola: 600, coperchio: 550, suona: 700, lancette: 600, lancetteTimer: 600, lancetteInv: 600, scrittura: 800, striscia: 600,
};

test('«al clic» e «due stati» stanno sotto il tetto', () => {
  assert.equal(M.TETTO_MS, 500);
  const oltre = Object.fromEntries(Object.entries({ ...M.CLIC, ...M.STATO }).map(([n, g]) => [n, M.durataTotale(g)]).filter(([, ms]) => ms > M.TETTO_MS));
  assert.deepEqual(oltre, APPROVATI_OLTRE);
  assert.ok(M.ERRORE.ms <= M.TETTO_MS);
});

test('un giro «in corso» dura fra 0,7 e 2 secondi', () => {
  for (const [n, g] of Object.entries(M.CORSO)) {
    for (const x of Object.values(g.parti)) {
      const giro = (x.ms || g.ms) * ((x.alterna ?? g.alterna) ? 2 : 1);
      assert.ok(giro >= 700 && giro <= 2000, `${n}: un giro di ${giro} ms`);
    }
  }
});

test('nessun movimento è legato al passaggio del mouse', () => {
  const motore = readFileSync(join(ROOT, 'src', 'shared', 'iconeMoto.js'), 'utf8');
  assert.doesNotMatch(motore, /mouse(over|enter|move)|pointer(over|enter|move)|:hover/);
  const muove = /(^|[;{\s])(animation|transform|rotate|translate|scale)\s*:/;
  const colpevoli = [];
  for (const f of sorgenti(join(ROOT, 'src'), ['.css'])) {
    for (const [, sel, corpo] of readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]*:hover[^{}]*)\{([^{}]*)\}/g)) {
      if (/:hover[^,]*\bsvg\b/.test(sel) && muove.test(corpo)) colpevoli.push(`${corto(f)}: ${sel.trim()}`);
    }
  }
  assert.deepEqual(colpevoli, [], 'al passaggio risponde lo sfondo della cella, l’icona sta ferma');
});

test('dove si caricano le icone si carica anche il motore', () => {
  const senza = [];
  for (const f of sorgenti(join(ROOT, 'src'), ['.html'])) {
    const t = readFileSync(f, 'utf8');
    if (t.includes('shared/icons.js') && !/shared\/icons\.js"( defer)?><\/script>\s*<script src="filo:\/\/shared\/iconeMoto\.js"\1>/.test(t)) senza.push(corto(f));
  }
  for (const f of ['internal-preload.js', 'page-preload.js', 'riquadri-preload.js']) {
    const t = readFileSync(join(ROOT, 'src', 'preload', f), 'utf8');
    if (!(t.indexOf("'iconeMoto.js'") > t.indexOf("'icons.js'"))) senza.push(f);
  }
  assert.deepEqual(senza, []);
});

test('il movimento si spegne e i tempi si regolano: le variabili che il motore legge sono token d’aspetto', () => {
  const css = new Map(T.names().map((n) => [T.get(n).css, n]));
  const lette = readFileSync(join(ROOT, 'src', 'shared', 'iconeMoto.js'), 'utf8').match(/--sn-[a-z-]+/g);
  for (const v of new Set(lette)) assert.ok(css.has(v), `${v} non ha un token`);
  assert.equal(T.defaultValue('icone.movimento', 'light'), 'sistema');
  for (const v of ['sistema', 'acceso', 'spento', ' Spento ']) assert.ok(T.validate('icone.movimento', v), v);
  for (const v of ['', 'forse', '1', 'spento;}']) assert.ok(!T.validate('icone.movimento', v), v);
  assert.match(T.errorMessage('icone.movimento'), /sistema, acceso, spento/);
  for (const n of ['icone.corso.durata', 'icone.clic.durata', 'icone.stato.durata']) assert.equal(T.defaultValue(n, 'light'), '1');
});

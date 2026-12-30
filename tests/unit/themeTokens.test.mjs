// Unit test per src/shared/themeTokens.js — il registro dei token estetici
// (#146.1): risoluzione della gerarchia categoria→token specifico, validazione
// dei valori (whitelist anti CSS-injection) ed emissione del CSS degli
// override.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
require(join(__dirname, '..', '..', 'src', 'shared', 'themeTokens.js'));

const TT = globalThis.SN_THEME_TOKENS;

test('il registro si registra su globalThis con la sua API', () => {
  assert.ok(TT);
  assert.equal(typeof TT.effectiveValue, 'function');
  assert.equal(typeof TT.pageCss, 'function');
  assert.equal(typeof TT.shellCss, 'function');
  assert.equal(typeof TT.sanitize, 'function');
});

test('ogni token specifico punta a una categoria esistente', () => {
  for (const name of TT.names()) {
    const t = TT.get(name);
    if (t.category) {
      assert.ok(TT.get(t.category), `${name} → categoria inesistente ${t.category}`);
      assert.ok(!TT.get(t.category).category, `la categoria di ${name} non è di primo livello`);
    }
    // Ogni token deve risolvere un default per entrambi i temi.
    assert.ok(TT.defaultValue(name, 'light'), `${name} senza default light`);
    assert.ok(TT.defaultValue(name, 'dark'), `${name} senza default dark`);
  }
});

// ── gerarchia ───────────────────────────────────────────────────────────────

test('senza override vale il predefinito (per tema)', () => {
  assert.equal(TT.effectiveValue('accent', {}, 'light'), '#c45a3b');
  assert.equal(TT.effectiveValue('background', {}, 'light'), '#f8f6f0');
  assert.equal(TT.effectiveValue('background', {}, 'dark'), '#1e1d1b');
  assert.equal(TT.effectiveValue('selection.opacity', {}, 'dark'), '0.35');
});

test('il token specifico eredita di default dalla categoria', () => {
  // link.color e selection.color derivano da accent
  assert.equal(TT.effectiveValue('link.color', {}, 'light'), '#c45a3b');
  assert.equal(TT.effectiveValue('selection.color', {}, 'light'), '#c45a3b');
  // button.bg deriva dal colore del testo, button.fg dallo sfondo
  assert.equal(TT.effectiveValue('button.bg', {}, 'light'), '#1a1918');
  assert.equal(TT.effectiveValue('button.fg', {}, 'dark'), '#1e1d1b');
});

test("l'override della categoria si propaga ai token che ne ereditano", () => {
  const o = { accent: '#1e90ff' };
  assert.equal(TT.effectiveValue('accent', o, 'light'), '#1e90ff');
  assert.equal(TT.effectiveValue('link.color', o, 'light'), '#1e90ff');
  assert.equal(TT.effectiveValue('selection.color', o, 'light'), '#1e90ff');
  // ...ma non a token estranei alla categoria
  assert.equal(TT.effectiveValue('background', o, 'light'), '#f8f6f0');
});

test("l'override del token specifico vince sulla categoria", () => {
  const o = { accent: '#1e90ff', 'link.color': '#00aa00' };
  assert.equal(TT.effectiveValue('link.color', o, 'light'), '#00aa00');
  assert.equal(TT.effectiveValue('selection.color', o, 'light'), '#1e90ff');
});

test('rimuovere un override riporta al predefinito', () => {
  assert.equal(TT.effectiveValue('accent', { accent: '#1e90ff' }, 'light'), '#1e90ff');
  assert.equal(TT.effectiveValue('accent', {}, 'light'), '#c45a3b');
});

// ── validazione ─────────────────────────────────────────────────────────────

test('validate accetta i valori sani per tipo', () => {
  assert.ok(TT.validate('accent', '#1e90ff'));
  assert.ok(TT.validate('accent', '#abc'));
  assert.ok(TT.validate('accent', 'rgb(10, 20, 30)'));
  assert.ok(TT.validate('accent', 'rgba(10, 20, 30, 0.5)'));
  assert.ok(TT.validate('selection.opacity', '0.4'));
  assert.ok(TT.validate('selection.opacity', '1'));
  assert.ok(TT.validate('radius', '12px'));
  assert.ok(TT.validate('radius', '0.5rem'));
  assert.ok(TT.validate('font', "'Comic Sans MS', cursive"));
});

test('validate rifiuta valori malformati o ostili (CSS injection)', () => {
  assert.ok(!TT.validate('accent', 'red'));               // keyword non in whitelist
  assert.ok(!TT.validate('accent', '#zzz'));
  assert.ok(!TT.validate('accent', '#fff; background: url(http://evil)'));
  assert.ok(!TT.validate('accent', '}body{display:none}'));
  assert.ok(!TT.validate('selection.opacity', '2'));
  assert.ok(!TT.validate('selection.opacity', '-1'));
  assert.ok(!TT.validate('radius', '10vw'));
  assert.ok(!TT.validate('font', 'x;}{'));
  assert.ok(!TT.validate('font', 'url(http://evil)'));
  assert.ok(!TT.validate('inesistente', '#fff'));         // token non registrato
  assert.ok(!TT.validate('accent', 42));
});

test('sanitize separa override validi e rifiutati', () => {
  const { clean, rejected } = TT.sanitize({
    accent: '#1e90ff',
    radius: 'evil;}',
    boh: '#fff',
  });
  assert.deepEqual(clean, { accent: '#1e90ff' });
  assert.deepEqual(rejected.sort(), ['boh', 'radius']);
});

// #1343.1: le Preferenze mandano solo i token toccati; quelli cambiati altrove (la chat) restano.
test('conModifica posa i token toccati sulla mappa salvata e lascia gli altri', () => {
  const salvati = { accent: '#00cc44', radius: '4px' };
  assert.deepEqual(TT.conModifica(salvati, { bg: '#ffffff', radius: null }), { accent: '#00cc44', bg: '#ffffff' });
  assert.deepEqual(TT.conModifica(salvati, { accent: '' }), { radius: '4px' });
  assert.deepEqual(salvati, { accent: '#00cc44', radius: '4px' }, 'la mappa salvata non si tocca');
  assert.deepEqual(TT.conModifica(undefined, { accent: '#1a7d3a' }), { accent: '#1a7d3a' });
  assert.deepEqual(TT.conModifica(salvati, null), salvati);
});

test('effectiveValue ignora gli override non validi', () => {
  assert.equal(TT.effectiveValue('accent', { accent: 'evil;}' }, 'light'), '#c45a3b');
});

// ── emissione CSS ───────────────────────────────────────────────────────────

test('pageCss emette solo le variabili sovrascritte', () => {
  assert.equal(TT.pageCss({}), '');
  assert.equal(TT.pageCss(null), '');
  const css = TT.pageCss({ accent: '#1e90ff', radius: '12px' });
  assert.match(css, /^html\[data-sn-theme\] \{/);
  assert.match(css, /--sn-accent: #1e90ff;/);
  assert.match(css, /--sn-radius: 12px;/);
  // accent emette anche la tripletta rgb per le tinte rgba(...)
  assert.match(css, /--sn-accent-rgb: 30, 144, 255;/);
  assert.ok(!css.includes('--sn-bg'));
});

test('pageCss emette anche le gemelle --dash-* della dashboard per i token sovrascritti (#164)', () => {
  // La dashboard/newtab ha una palette propria (--dash-*): una modifica estetica
  // chiesta in chat ("rendi le scritte rosse") deve VEDERSI anche lì.
  const css = TT.pageCss({ text: '#ff0000', background: '#001122', accent: '#1e90ff' });
  // Token --sn-* + gemella --dash-* nello stesso blocco.
  assert.match(css, /--sn-fg: #ff0000;/);
  assert.match(css, /--dash-ink: #ff0000;/);
  assert.match(css, /--dash-paper: #001122;/);
  assert.match(css, /--dash-card: #001122;/);
  assert.match(css, /--dash-accent: #1e90ff;/);
});

test('pageCss: senza override la dashboard NON viene toccata (estetica "carta" intatta)', () => {
  // Solo i token sovrascritti emettono le gemelle --dash-*; i default restano
  // quelli di dashboard.css.
  assert.equal(TT.pageCss({}), '');
  const css = TT.pageCss({ accent: '#1e90ff' });
  assert.match(css, /--dash-accent: #1e90ff;/);
  // Nessun altro --dash-* (es. --dash-ink) se non si è toccato 'text'.
  assert.ok(!css.includes('--dash-ink'));
});

test('pageCss scarta gli override non validi senza perdere gli altri', () => {
  const css = TT.pageCss({ accent: '#1e90ff', radius: 'evil;}' });
  assert.match(css, /--sn-accent: #1e90ff;/);
  assert.ok(!css.includes('evil'));
});

test('shellCss mappa i token sulle variabili della shell', () => {
  const css = TT.shellCss({ accent: '#1e90ff', text: '#112233', error: '#ff0000' });
  assert.match(css, /^html:root \{/);
  assert.match(css, /--accent: #1e90ff;/);
  assert.match(css, /--accent-rgb: 30, 144, 255;/);
  assert.match(css, /--fg: #112233;/);
  // error non ha una variabile gemella nella shell: non deve emettere nulla
  assert.ok(!css.includes('#ff0000'));
});

test('topbar (#184): è una superficie di sola shell che colora la barra in alto', () => {
  // Esiste, è un colore, ha un default per entrambi i temi.
  assert.ok(TT.get('topbar'));
  assert.equal(TT.get('topbar').type, 'color');
  assert.equal(TT.defaultValue('topbar', 'light'), '#f5ead7');
  assert.equal(TT.defaultValue('topbar', 'dark'), '#14110e');

  // Sovrascriverlo tinge la fascia (--bg-deep) E le tab inattive (--tab-bg)
  // nella shell, in modo coerente.
  const shell = TT.shellCss({ topbar: '#1f3d2b' });
  assert.match(shell, /--bg-deep: #1f3d2b;/);
  assert.match(shell, /--tab-bg: #1f3d2b;/);

  // Ma NON tocca le superfici di pagina (--sn-*/--dash-*): non ha `css`.
  assert.equal(TT.pageCss({ topbar: '#1f3d2b' }), '');
});

test('hover/overlay: superfici di sola pagina esposte come token (#184)', () => {
  // Entrambe esistono, sono colori e hanno un default per i due temi.
  for (const name of ['hover', 'overlay']) {
    assert.ok(TT.get(name), `${name} non registrato`);
    assert.equal(TT.get(name).type, 'color');
    assert.ok(TT.defaultValue(name, 'light'), `${name} senza default light`);
    assert.ok(TT.defaultValue(name, 'dark'), `${name} senza default dark`);
  }
  // overlay è translucido di default (alpha 0.98): la whitelist accetta rgba().
  assert.equal(TT.defaultValue('overlay', 'light'), 'rgba(248, 246, 240, 0.98)');
  assert.ok(TT.validate('overlay', 'rgba(248, 246, 240, 0.98)'));

  // Sovrascriverli emette le variabili di pagina --sn-* …
  const page = TT.pageCss({ hover: '#3a7d44', overlay: '#101820' });
  assert.match(page, /--sn-hover: #3a7d44;/);
  assert.match(page, /--sn-overlay-bg: #101820;/);

  // … ma NON toccano la shell (nessuna variabile gemella nella tab bar).
  const shell = TT.shellCss({ hover: '#3a7d44', overlay: '#101820' });
  assert.ok(!shell.includes('#3a7d44'));
  assert.ok(!shell.includes('#101820'));
});

test('toRgbTriplet converte hex corti, lunghi e rgb()', () => {
  assert.equal(TT.toRgbTriplet('#fff'), '255, 255, 255');
  assert.equal(TT.toRgbTriplet('#1e90ff'), '30, 144, 255');
  assert.equal(TT.toRgbTriplet('rgb(1, 2, 3)'), '1, 2, 3');
  assert.equal(TT.toRgbTriplet('rgba(1, 2, 3, 0.5)'), '1, 2, 3');
  assert.equal(TT.toRgbTriplet('boh'), null);
});

// ── leggibilità (#146.4): testo vs sfondo ────────────────────────────────────

test('contrastRatio: colori identici → 1, nero su bianco → ~21', () => {
  assert.equal(TT.contrastRatio('#000000', '#000000'), 1);
  assert.ok(Math.abs(TT.contrastRatio('#000000', '#ffffff') - 21) < 0.1);
  assert.equal(TT.contrastRatio('#000000', 'non-un-colore'), null);
});

test('illegibleAfter intercetta "testo ≈ sfondo" (entrambe le direzioni)', () => {
  // Default chiaro: testo #1a1918 su sfondo #f8f6f0 (alto contrasto).
  // Rendere il testo uguale allo sfondo → illeggibile.
  assert.equal(TT.illegibleAfter('text', '#f8f6f0', {}, 'light'), true);
  // Rendere lo sfondo uguale al testo → illeggibile.
  assert.equal(TT.illegibleAfter('background', '#1a1918', {}, 'light'), true);
  // Bottone: sfondo del bottone uguale al testo del bottone (default chiaro) →
  // illeggibile (è la coppia button.fg/button.bg).
  assert.equal(TT.illegibleAfter('button.bg', '#f8f6f0', {}, 'light'), true);
});

test('illegibleAfter NON segnala i cambi estetici sensati', () => {
  // Un accento verde non tocca la coppia testo/sfondo né i bottoni.
  assert.equal(TT.illegibleAfter('accent', '#3a7d44', {}, 'light'), false);
  // Un bottone verde resta leggibile sul testo chiaro dei bottoni.
  assert.equal(TT.illegibleAfter('button.bg', '#3a7d44', {}, 'light'), false);
  // Cambiare il raggio degli angoli non c'entra con la leggibilità.
  assert.equal(TT.illegibleAfter('radius', '12px', {}, 'light'), false);
});

// ── #837: font dei link, durata delle animazioni, intensità delle ombre ─────

test('link.font eredita dal font della UI finché non lo si tocca', () => {
  const ui = TT.defaultValue('font', 'light');
  assert.equal(TT.effectiveValue('link.font', {}, 'light'), ui);
  assert.equal(TT.effectiveValue('link.font', { font: 'Georgia, serif' }, 'dark'), 'Georgia, serif');
  assert.equal(TT.effectiveValue('link.font', { font: 'Georgia, serif', 'link.font': 'Verdana, sans-serif' }, 'light'), 'Verdana, sans-serif');
  assert.equal(TT.effectiveValue('font', { 'link.font': 'Verdana, sans-serif' }, 'light'), ui);
  const css = TT.pageCss({ 'link.font': 'Georgia, serif' });
  assert.match(css, /--sn-link-font: Georgia, serif;/);
  // La regola esce solo con l'override, e solo per le pagine di Filo: sui siti l'<html> non ha data-sn-pagina.
  assert.match(css, /html\[data-sn-pagina\] a \{ font-family: var\(--sn-link-font\); \}/);
  assert.ok(!TT.pageCss({ font: 'Georgia, serif' }).includes('data-sn-pagina'));
  assert.ok(!TT.shellCss({ 'link.font': 'Georgia, serif' }).includes('data-sn-pagina'));
  assert.ok(!TT.validate('link.font', 'Georgia; color: red'));
});

test('motion: un moltiplicatore da 0 a 3, validato come gli altri tipi', () => {
  assert.equal(TT.get('motion').type, 'factor');
  assert.equal(TT.defaultValue('motion', 'light'), '1');
  for (const ok of ['0', '1', '2', '3', '0.5', '1.25', '.5', '2.125', ' 2 ']) assert.ok(TT.validate('motion', ok), ok);
  for (const no of ['4', '3.5', '-1', '1,,5', '1,5,0', '2x', '×2', '1e1', '0.12345', 'calc(2)', '1;}', '', ' ', 'NaN', 'Infinity', NaN, Infinity, -1, 4, null, true]) {
    assert.ok(!TT.validate('motion', no), String(no));
  }
});

test('#837 r1 — i numeri scritti con la virgola o passati come numero dalla chat si accettano, e nel CSS esce il punto', () => {
  assert.ok(TT.validate('motion', '1,5'));
  assert.ok(TT.validate('motion', 0));
  assert.ok(TT.validate('motion', 1.5));
  assert.ok(TT.validate('shadow', '0,1'));
  assert.ok(TT.validate('shadow', 0.3));
  assert.ok(TT.validate('selection.opacity', ',4'));
  assert.equal(TT.normalize('motion', ' 1,5 '), '1.5');
  assert.equal(TT.normalize('motion', 0), '0');
  assert.equal(TT.normalize('shadow', 0.3), '0.3');
  assert.deepEqual(TT.sanitize({ motion: '1,5', shadow: 0.1 }).clean, { motion: '1.5', shadow: '0.1' });
  assert.equal(TT.effectiveValue('motion', { motion: '2,5' }, 'light'), '2.5');
  assert.match(TT.pageCss({ motion: '1,5' }), /--sn-motion: 1.5;/);
  assert.match(TT.shellCss({ shadow: '0,05' }), /--sn-shadow-opacity: 0.05;/);
  // La virgola resta un separatore dove lo è: i font non si toccano, e un colore non diventa un numero.
  assert.equal(TT.normalize('link.font', 'Georgia,serif'), 'Georgia,serif');
  assert.ok(!TT.validate('accent', 1));
  assert.ok(!TT.validate('radius', 6));
});

test('motion arriva a pagine e shell con la stessa variabile', () => {
  assert.match(TT.pageCss({ motion: '0' }), /--sn-motion: 0;/);
  assert.match(TT.shellCss({ motion: '2' }), /--sn-motion: 2;/);
  assert.equal(TT.pageCss({ motion: '9' }), '');
});

test('shadow: intensità di tipo opacità, sulle pagine e nella shell', () => {
  assert.equal(TT.get('shadow').type, 'opacity');
  assert.equal(TT.effectiveValue('shadow', {}, 'dark'), '0.18');
  assert.match(TT.pageCss({ shadow: '0.05' }), /--sn-shadow-opacity: 0.05;/);
  assert.match(TT.shellCss({ shadow: '0' }), /--sn-shadow-opacity: 0;/);
  assert.ok(!TT.validate('shadow', '0 4px 16px black'), 'niente testo CSS libero');
});

test('errorMessage dice il formato giusto per ogni tipo', () => {
  assert.match(TT.errorMessage('motion'), /fra 0 e 3/);
  assert.match(TT.errorMessage('shadow'), /fra 0 e 1/);
  assert.match(TT.errorMessage('link.font'), /famiglie/);
  assert.match(TT.errorMessage('accent'), /#rrggbb/);
  for (const n of TT.names()) assert.notEqual(TT.errorMessage(n), 'Valore non valido.', `${n} senza messaggio per il suo tipo`);
});

test('motionFactor legge --sn-motion dal documento, con 1 se manca e un tetto', () => {
  const doc = (v) => ({ documentElement: { v } });
  const prima = globalThis.getComputedStyle;
  globalThis.getComputedStyle = (el) => ({ getPropertyValue: () => el.v });
  try {
    assert.equal(TT.motionFactor(doc('')), 1);
    assert.equal(TT.motionFactor(doc(' 0')), 0);
    assert.equal(TT.motionFactor(doc('2')), 2);
    assert.equal(TT.motionFactor(doc('7')), 3);
    assert.equal(TT.motionFactor(doc('boh')), 1);
    assert.equal(TT.motionMs(200, doc('1.5')), 300);
    assert.equal(TT.motionMs(200, doc('0')), 0);
  } finally {
    globalThis.getComputedStyle = prima;
  }
  assert.equal(TT.motionFactor(null), 1);
});

test('#2786.2 #3927 — scorrimento e movimenti fatti a mano sono immediati con le animazioni tolte nelle Preferenze o nel sistema', () => {
  const doc = (v, ridotto) => ({ documentElement: { v }, defaultView: { matchMedia: () => ({ matches: ridotto }) } });
  const prima = globalThis.getComputedStyle;
  globalThis.getComputedStyle = (el) => ({ getPropertyValue: () => el.v });
  try {
    assert.equal(TT.scrollBehavior(doc('1', false)), 'smooth');
    assert.equal(TT.scrollBehavior(doc('0', false)), 'auto');
    assert.equal(TT.scrollBehavior(doc('1', true)), 'auto');
    assert.equal(TT.scrollBehavior(doc('0', true)), 'auto');
    assert.equal(TT.durataAnimazione('450ms', 100, doc('1', false)), 450);
    assert.equal(TT.durataAnimazione('450ms', 100, doc('0', false)), 0);
    assert.equal(TT.durataAnimazione('450ms', 100, doc('1', true)), 0);
    assert.equal(TT.motionMs(560, doc('1', true)), 0);
  } finally {
    globalThis.getComputedStyle = prima;
  }
});

test('#1493 — tab.larghezza: pixel interi fra 110 e 1000, scritti anche senza unità, rifiutati col numero', () => {
  assert.equal(TT.get('tab.larghezza').type, 'pixel');
  assert.equal(TT.defaultValue('tab.larghezza', 'dark'), '240px');
  for (const [dato, salvato] of [['300px', '300px'], ['300', '300px'], [' 300 PX ', '300px'], [300, '300px'], ['110px', '110px'], ['1000', '1000px'], ['0240', '240px']]) {
    assert.ok(TT.validate('tab.larghezza', dato), String(dato));
    assert.equal(TT.normalize('tab.larghezza', dato), salvato);
  }
  for (const no of ['109px', '1001px', '20em', '50%', '300.5px', '300,5', '-300px', '1e3', 'calc(300px)', '300px;}', '', ' ', 300.5, NaN, null, true]) {
    assert.ok(!TT.validate('tab.larghezza', no), String(no));
  }
  assert.match(TT.errorMessage('tab.larghezza'), /fra 110 e 1000/);
  assert.equal(TT.effectiveValue('tab.larghezza', { 'tab.larghezza': '320' }, 'light'), '320px');
  assert.equal(TT.effectiveValue('tab.larghezza', { 'tab.larghezza': '20' }, 'light'), '240px');
  // Lo legge la barra in JS: nessuna variabile CSS esce sulle pagine né sulla shell.
  assert.equal(TT.pageCss({ 'tab.larghezza': '320px' }), '');
  assert.equal(TT.shellCss({ 'tab.larghezza': '320px' }), '');
});

test('la griglia delle app della home (#2865): icone e lato destro sono token, coi predefiniti uguali a dashboard.css', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(join(__dirname, '..', '..', 'src', 'pages', 'dashboard', 'dashboard.css'), 'utf8');
  for (const [nome, gemella] of [['home.app.icona', '--dash-app-icona'], ['home.lato.destro', '--dash-lato-destra']]) {
    const def = TT.defaultValue(nome, 'light');
    assert.ok(css.includes(`${gemella}: ${def};`), `dashboard.css non ha il predefinito ${gemella}: ${def}`);
    assert.match(TT.pageCss({ [nome]: '30' }), new RegExp(`${gemella}: 30px;`));
    assert.ok(!TT.validate(nome, '30px; color: red'));
  }
  assert.ok(!TT.validate('home.app.icona', '13px') && TT.validate('home.app.icona', '48px') && !TT.validate('home.app.icona', '49px'));
  assert.ok(TT.validate('home.lato.destro', '0') && !TT.validate('home.lato.destro', '121px'));
  // Ogni icona della griglia, il lato e l'altezza delle righe leggono le due variabili.
  assert.match(css, /\.dash \{[^}]*padding: 12px var\(--dash-lato-destra\) 28px var\(--dash-lato\)/);
  assert.match(css, /\.dash-altro-app svg \{ width: var\(--dash-app-icona\); height: var\(--dash-app-icona\); \}/);
  assert.match(css, /\.dash-altro-griglia\.vista \{ grid-auto-rows: calc\(38px \+ var\(--dash-app-icona\)\); \}/);
});

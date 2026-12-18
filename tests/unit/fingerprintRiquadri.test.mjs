// #798 — Un riquadro ha la protezione anti-fingerprint della pagina principale, col suo seme, se è dello stesso sito o
// è contenuto suo (srcdoc, data:, blob:); un riquadro di un altro sito resta com'è. La catena va dal riquadro alla cima.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const FP = require('../../src/main/services/fingerprint.js');

const OFF = { level: 0, seed: 0 };
const PAGINA = 'https://www.esempio.it/articolo';
const INCOGNITO = 'filo-incognito-1b4e28ba-2fa1-11d2-883f-0016d3cca427';
FP.setMode({ security: { fingerprint: { mode: 'default' } } }, false);

test('un riquadro dello stesso sito, anche su un altro sottodominio, ha il seme della pagina', () => {
  const pagina = FP.configForHref(PAGINA);
  assert.ok(pagina.level > 0 && pagina.seed > 0);
  assert.deepEqual(FP.configForFrames(['https://www.esempio.it/widget', PAGINA]), pagina);
  assert.deepEqual(FP.configForFrames(['https://cdn.esempio.it/w.html', PAGINA]), pagina);
});

test('un riquadro di un altro sito resta com\'è, anche annidato in uno dello stesso sito', () => {
  assert.deepEqual(FP.configForFrames(['https://mappe.example.com/embed', PAGINA]), OFF);
  assert.deepEqual(FP.configForFrames(['https://mappe.example.com/x', 'https://www.esempio.it/w', PAGINA]), OFF);
});

test('srcdoc, data: e blob: sono contenuto del frame che li contiene', () => {
  const pagina = FP.configForHref(PAGINA);
  for (const u of ['about:srcdoc', 'data:text/html,<p>x</p>', 'blob:https://www.esempio.it/1b4e28ba']) {
    assert.deepEqual(FP.configForFrames([u, PAGINA]), pagina, u);
    assert.deepEqual(FP.configForFrames([u, 'https://www.esempio.it/w', PAGINA]), pagina, u);
    assert.deepEqual(FP.configForFrames([u, 'https://mappe.example.com/x', PAGINA]), OFF, `${u} dentro un altro sito`);
  }
  assert.deepEqual(FP.configForFrames(['about:srcdoc', 'data:text/html,x', PAGINA]), pagina);
});

test('lo stesso sito dentro un riquadro di un altro sito ha il seme della pagina', () => {
  assert.deepEqual(FP.configForFrames(['https://www.esempio.it/b', 'https://mappe.example.com/x', PAGINA]), FP.configForHref(PAGINA));
});

test('una pagina esente o senza protezione non la dà ai suoi riquadri; un riquadro esente resta esente', () => {
  assert.deepEqual(FP.configForFrames(['about:srcdoc', 'https://accounts.google.com/signin']), OFF);
  assert.deepEqual(FP.configForFrames(['https://accounts.google.com/x', 'https://www.google.com/search?q=a']), OFF);
  assert.deepEqual(FP.configForFrames(['about:srcdoc', 'filo://newtab/']), OFF);
  assert.deepEqual(FP.configForFrames(['https://github.com/login', 'https://github.com/filo/filo']), OFF);
  assert.deepEqual(FP.configForFrames([]), OFF);
  assert.deepEqual(FP.configForFrames(null), OFF);
});

test('in incognito il riquadro ha il seme della pagina in quella finestra', () => {
  const pagina = FP.configForHref(PAGINA, INCOGNITO);
  assert.deepEqual(FP.configForFrames(['about:srcdoc', PAGINA], INCOGNITO), pagina);
  assert.notEqual(pagina.seed, FP.configForHref(PAGINA).seed);
});

test('in Off nessun riquadro ha la protezione', () => {
  FP.setMode({ security: { fingerprint: { mode: 'off' } } }, false);
  try {
    assert.deepEqual(FP.configForFrames(['https://www.esempio.it/w', PAGINA]), OFF);
    assert.deepEqual(FP.configForFrames(['about:srcdoc', PAGINA]), OFF);
  } finally {
    FP.setMode({ security: { fingerprint: { mode: 'default' } } }, false);
  }
});

test('fuori dalle prove la guardia non lascia nessun segno che un sito possa leggere', () => {
  const G = require('../../src/preload/fingerprint-guard.js');
  assert.doesNotMatch(G.buildGuardSource(123, 1, 'xabc'), /__filoFp/);
  assert.doesNotMatch(G.buildGuardSource(123, 1, 'xabc', false), /__filoFp/);
  assert.match(G.buildGuardSource(123, 1, 'xabc', true), /__filoFpGuard/);
});

// La guardia e i corpi che Filo mette nei riquadri vuoti prendono le vie dei riquadri e la regola del riquadro in arrivo
// da un elenco solo: una via nuova, o una correzione alla regola, vale per tutti e due.
test('le vie dei riquadri e la regola del riquadro in arrivo vivono in un posto solo', () => {
  const { readFileSync } = require('node:fs');
  const V = require('../../src/preload/vie-dei-riquadri.js');
  const G = require('../../src/preload/fingerprint-guard.js');
  const { buildRiquadriVuotiSource } = require('../../src/preload/riquadri-vuoti.js');
  const sorgenti = { guardia: G.buildGuardSource(123, 1, 'xabc'), vuoti: buildRiquadriVuotiSource(['function (w) {}']) };
  assert.deepEqual(V.CONTANO_FINESTRE, ['length', 'frames', 'self', 'parent'],'i getter con cui la pagina conta le finestre (#798.4)');
  for (const [chi, s] of Object.entries(sorgenti)) {
    for (const parte of [JSON.stringify(V.VIE_NODI), JSON.stringify(V.VIE_TESTO), JSON.stringify(V.CORNICI), V.sorgenteInArrivo(),
      JSON.stringify(V.CONTANO_FINESTRE), V.sorgenteFoto()]) {
      assert.ok(s.includes(parte), `${chi}: senza l'elenco condiviso`);
    }
    new Function(s);
  }
  const VIE = /'(appendChild|insertBefore|replaceChild|append|prepend|replaceChildren|before|after|replaceWith|moveBefore|insertAdjacentElement|insertAdjacentHTML|innerHTML|outerHTML|setHTMLUnsafe|setHTML|insertNode|surroundContents|write|writeln|execCommand|srcdoc)'/;
  for (const f of ['src/preload/fingerprint-guard.js', 'src/preload/riquadri-vuoti.js']) {
    const testo = readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(testo, VIE, `${f}: una via dei riquadri scritta a mano, fuori dall'elenco condiviso`);
  }
  assert.ok(V.RISCRIVONO.every((n) => V.VIE_TESTO.some((v) => v[0] === 'Document' && v[1] === n)), 'la riscrittura da capo passa dalle vie del testo');
});

// #1883.1 — self, parent, frames e length sono letture caldissime: chi conta le finestre ripassa i riquadri solo se
// dall'ultima foto ne è entrata (il conto) o uscita (closed) una, e indicizza la finestra restituita.
test('chi conta le finestre ripassa i riquadri solo quando ne entra o ne esce una', async () => {
  const vm = await import('node:vm');
  const V = require('../../src/preload/vie-dei-riquadri.js');
  const ctx = vm.createContext({});
  vm.runInContext(`
    class Window {}
    Object.defineProperty(Window.prototype, 'length', { get() { return this.figli.length; }, configurable: true });
    Object.defineProperty(Window.prototype, 'closed', { get() { return this.chiusa; }, configurable: true });
    var nuova = function () { var w = Object.create(Window.prototype); w.figli = []; w.chiusa = false; w.window = w; return w; };
    var window = nuova();`, ctx);
  const F = vm.runInContext(V.sorgenteFoto(), ctx);
  const { nuova, window: top } = { nuova: vm.runInContext('nuova', ctx), window: vm.runInContext('window', ctx) };
  const giri = [];
  const prendi = (t) => { giri.push(t); const p = { __proto__: null, length: 0 }; for (const f of t.figli) p[p.length++] = f; return p; };

  F.attuale(top, top, prendi);
  assert.equal(giri.length, 1, 'senza foto si ripassa');
  F.attuale(top, top, prendi); F.attuale(3, top, prendi);
  assert.equal(giri.length, 1, 'niente di nuovo: nessun giro');
  const a = nuova(); top.figli.push(a);
  F.attuale(top, top, prendi);
  assert.equal(giri.length, 2, 'una finestra entrata');
  a.chiusa = true; const b = nuova(); top.figli[0] = b;
  F.attuale(top, top, prendi);
  assert.equal(giri.length, 3, 'una esce e una entra, il conto resta uguale');

  const figlia = nuova(); top.figli.push(figlia);
  F.attuale(top, figlia, prendi);
  assert.equal(giri.at(-1), top, 'parent: si guarda la finestra restituita, che la pagina indicizzerà');
  F.attuale(2, figlia, prendi);
  assert.equal(giri.at(-1), figlia, 'length: si guarda la finestra letta');

  const c = nuova(); let n = 0;
  F.attuale(c, c, () => { n++; return false; }); F.attuale(c, c, () => { n++; return false; });
  assert.equal(n, 2, 'un giro che non è partito non lascia una foto');
  F.attuale(c, c, () => { n++; return true; }); F.attuale(c, c, () => { n++; return true; });
  assert.equal(n, 3, 'un giro che non ha fotografato lascia almeno il conto');
  c.figli.push(nuova());
  F.attuale(c, c, () => { n++; return true; });
  assert.equal(n, 4);
});

// #798.7 — Quale documento riceve il preload da sé e quale va preparato da fuori: una regola sola. Se l'avvio del
// preload e chi prepara i riquadri vuoti la leggessero da due posti, un documento resterebbe senza guardia o con due.
test('quale documento riceve il preload da sé lo decide un elenco solo, e chi prepara da fuori prende il resto', () => {
  const { readFileSync } = require('node:fs');
  const V = require('../../src/preload/vie-dei-riquadri.js');
  const G = require('../../src/preload/fingerprint-guard.js');
  const { buildRiquadriVuotiSource } = require('../../src/preload/riquadri-vuoti.js');
  const { CON_PRELOAD } = require('../../src/preload/riquadri-ospitati.js');
  assert.equal(CON_PRELOAD, V.RE_CON_PRELOAD, 'chi fa partire il preload nei riquadri che ereditano la finestra');
  for (const [chi, s] of Object.entries({ guardia: G.buildGuardSource(123, 1, 'xabc'), vuoti: buildRiquadriVuotiSource(['function (w) {}']) })) {
    assert.ok(s.includes(V.sorgenteSenzaPreload()), `${chi}: senza la regola condivisa`);
  }
  const avvio = readFileSync(new URL('../../src/preload/page-preload.js', import.meta.url), 'utf8');
  assert.match(avvio, /IS_SUBFRAME \? require\('\.\/vie-dei-riquadri\.js'\)\.RE_CON_PRELOAD\.test\(loc\)/, 'l\'avvio della guardia nei riquadri');
  for (const f of ['fingerprint-guard.js', 'riquadri-vuoti.js', 'riquadri-ospitati.js']) {
    const testo = readFileSync(new URL(`../../src/preload/${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(testo, /'about:blank'|about:blank\(|about:srcdoc|\(https\?/, `${f}: la regola scritta a mano`);
  }
  // Le due forme dicono la stessa cosa, e nessun documento resta in mezzo.
  const senzaPreload = new Function(`return ${V.sorgenteSenzaPreload()}`)();
  const casi = ['about:blank', 'ABOUT:BLANK', 'about:blank?x', 'about:blank#y', 'about:srcdoc', 'About:Srcdoc', 'http://a.it/',
    'HTTPS://a.it/x', 'data:text/html,x', 'blob:https://a.it/1', 'javascript:void 0', 'file:///x', 'about:srcdoc#z', ''];
  for (const u of casi) assert.equal(senzaPreload(u), !V.RE_CON_PRELOAD.test(u), u);
  assert.equal(senzaPreload('about:blank'), true);
  assert.equal(senzaPreload('about:srcdoc'), false);
});

// La parte che decide se un riquadro è in arrivo usa la stessa regola: un indirizzo che resta vuoto si tocca anche in
// una pagina d'origine opaca, dove l'origine di about:blank coincide con la sua.
test('un riquadro che resta vuoto non è mai in arrivo, nemmeno in una pagina d\'origine opaca', () => {
  const V = require('../../src/preload/vie-dei-riquadri.js');
  const elemento = (attr, origine) => ({ attr, doc: { location: { origin: origine } } });
  const ctx = {
    URL, Reflect, Object, String,
    Element: function () {}, Node: function () {},
  };
  const proprieta = (P, k, get) => Object.defineProperty(P, k, { get, configurable: true });
  proprieta(ctx.Element.prototype, 'localName', function () { return 'iframe'; });
  ctx.Element.prototype.hasAttribute = function (a) { return a in this.attr; };
  ctx.Element.prototype.getAttribute = function (a) { return this.attr[a]; };
  proprieta(ctx.Node.prototype, 'baseURI', function () { return 'http://a.it/p'; });
  proprieta(ctx.Node.prototype, 'ownerDocument', function () { return this.doc; });
  const inArrivo = new Function(...Object.keys(ctx), `return ${V.sorgenteInArrivo()}`)(...Object.values(ctx));
  const el = (attr, origine) => Object.assign(Object.create(ctx.Element.prototype), elemento(attr, origine));
  for (const o of ['null', 'http://a.it']) {
    assert.equal(inArrivo(el({ src: 'about:blank' }, o)), false, `about:blank, origine ${o}`);
    assert.equal(inArrivo(el({ src: ' about:blank#x ' }, o)), false, `about:blank#x, origine ${o}`);
  }
  assert.equal(inArrivo(el({ src: '/figlio' }, 'http://a.it')), true);
  assert.equal(inArrivo(el({ srcdoc: '<p>' }, 'http://a.it')), true);
  assert.equal(inArrivo(el({ src: 'https://b.it/' }, 'http://a.it')), false);
  // #798.8 — In una pagina d'origine opaca ogni indirizzo ha la sua origine: decide solo l'elenco condiviso. Uno fuori
  // dall'elenco resta la finestra vuota della pagina e si prepara subito; uno dentro carica un documento col preload.
  assert.ok(V.sorgenteInArrivo().includes(V.sorgenteSenzaPreload()), 'il conto del riquadro in arrivo legge l\'elenco condiviso');
  const fuori = ['javascript:void 0', 'file:///x', 'about:nulla', 'about:blank'];
  const dentro = ['data:text/html,x', 'about:srcdoc'];
  for (const src of [...fuori, ...dentro]) {
    assert.equal(V.RE_CON_PRELOAD.test(src), dentro.includes(src), `${src}: l'elenco condiviso`);
    assert.equal(inArrivo(el({ src }, 'null')), V.RE_CON_PRELOAD.test(src), `${src}, origine opaca`);
  }
});

test('un sito con pagine di accesso esenti lo dice alla guardia, uno qualunque no', () => {
  assert.equal(FP.esentiNelSito('https://github.com/filo/filo'), true);
  assert.equal(FP.esentiNelSito('http://www.linkedin.com:8080/feed'), true);
  assert.equal(FP.esentiNelSito(PAGINA), false);
  assert.equal(FP.esentiNelSito('https://accounts.google.com/x'), false);
  assert.equal(FP.esentiNelSito('about:srcdoc'), false);
  assert.equal(FP.esentiNelSito(''), false);
});

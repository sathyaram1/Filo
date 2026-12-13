// #1826 (#1439) — la sonda che sa se un sito ha un suo menu del tasto destro usa solo funzioni prese prima della pagina:
// una pagina che riscrive apply, call, i metodi delle raccolte e degli eventi non vede chiamate in più (non riconosce
// Filo), le opzioni degli ascoltatori si leggono una volta come nel browser, e il menu del sito si riconosce ancora.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const PAGINA = `<!doctype html><html><head><meta charset="utf-8">
<meta property="og:site_name" content="Sito spiato"><title>Sonda</title>
<style>#menu-suo { position: fixed; width: 160px; height: 120px; background: #eee }</style>
<script>
  // Ogni chiamata alle versioni riscritte finisce nel registro; quelle degli strumenti delle prove si riconoscono.
  // Le altre parti di Filo nel mondo della pagina e gli strumenti delle prove non sono la sonda: il filtro sta nella prova.
  window.registro = [];
  const aggiungi = Array.prototype.push, esegui = RegExp.prototype.exec, DI_FILO = /\\(v[a-z0-9]{10}:/;
  let dentro = false;
  const nota = (n) => {
    if (dentro) return;
    dentro = true;
    try {
      const pila = String(new Error().stack);
      if (Reflect.apply(esegui, DI_FILO, [pila]) !== null) Reflect.apply(aggiungi, window.registro, [{ n, pila }]);
    } finally { dentro = false; }
  };
  window.filtra = (sorgente) => {
    const re = new RegExp(sorgente), out = [];
    for (let i = 0; i < window.registro.length; i++) {
      const x = window.registro[i];
      if (Reflect.apply(esegui, re, [x.pila]) !== null) Reflect.apply(aggiungi, out, [x.n + ' <- ' + x.pila]);
    }
    return out;
  };
  const avvolgi = (P, k, nome) => {
    const o = P[k];
    P[k] = function (...a) { nota(nome); return Reflect.apply(o, this, a); };
  };
  const oApply = Function.prototype.apply, oCall = Function.prototype.call;
  Function.prototype.apply = function (t, a) { nota('apply ' + this.name); return Reflect.apply(this, t, a || []); };
  Function.prototype.call = function (t, ...a) { nota('call ' + this.name); return Reflect.apply(this, t, a); };
  for (const [P, nomi, chi] of [[Map.prototype, ['get', 'set', 'has', 'delete', 'forEach'], 'Map'],
    [WeakMap.prototype, ['get', 'set', 'has', 'delete'], 'WeakMap'], [Set.prototype, ['add', 'has'], 'Set'],
    [WeakSet.prototype, ['add', 'has'], 'WeakSet'], [RegExp.prototype, ['exec', 'test'], 'RegExp'],
    [String.prototype, ['indexOf', 'slice', 'split', 'trim'], 'String'], [Array.prototype, ['push', 'join', 'sort'], 'Array'],
    [Event.prototype, ['preventDefault', 'stopImmediatePropagation', 'composedPath'], 'Event']]) {
    for (const n of nomi) avvolgi(P, n, chi + '.' + n);
  }
  const oKeys = Object.keys; Object.keys = function (o) { nota('Object.keys'); return oKeys(o); };
  const dAb = Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted');
  Object.defineProperty(AbortSignal.prototype, 'aborted', { get() { nota('aborted'); return dAb.get.call(this); }, configurable: true });

  // Le opzioni di un ascoltatore: quante volte si leggono.
  window.letture = {};
  const opzioni = (chiavi) => { const o = {}; for (const k of chiavi) Object.defineProperty(o, k, { get() { window.letture[k] = (window.letture[k] || 0) + 1; return k === 'signal' ? ctl.signal : false; } }); return o; };
  const ctl = new AbortController();
  window.clic = 0;
  const alClic = () => { window.clic++; };
  document.addEventListener('click', alClic, opzioni(['capture', 'once', 'passive', 'signal']));
  window.lettureAggiunta = Object.assign({}, window.letture);
  window.letture = {};
  document.removeEventListener('click', alClic, opzioni(['capture', 'once', 'passive', 'signal']));
  window.lettureTolta = Object.assign({}, window.letture);
  document.addEventListener('click', alClic);
  document.addEventListener('contextmenu', function (e) {
    e.preventDefault();
    const m = document.getElementById('menu-suo');
    m.style.left = e.clientX + 'px'; m.style.top = e.clientY + 'px'; m.hidden = false;
  });
  window.registroDopoAscolti = window.registro.slice();
</script></head>
<body style="margin:0;padding:40px;font:16px sans-serif">
  <div id="area" style="width:420px;height:220px;background:#cde">la tela del sito</div>
  <div id="menu-suo" hidden>menu del sito</div>
</body></html>`;

// Le chiamate fatte dalla sonda: un passo di un suo gestore nella traccia (le parti di Filo nella pagina hanno un
// indirizzo a caso di dieci lettere dopo una v).
const SONDA = /at (?:\S+\.)?(?:addEventListener|removeEventListener|bind|segna|togli|contaTipo|generico|testoDi|annullaIlMenu|libreriaSulTastoDestro|metodoSulTastoDestro|chiamataCheAnnulla|chiamati|classiInOrdine|tipoDi|uno|segnaFallito|fallitoQui|chiAscolta|radiceReact|reactConGestore|gestore|opzioni|conOpzioni|sondaChiedi|sondaFallito|sondaClic|sondaRiapri|sondaAbort) \(v[a-z0-9]{10}:/;
const dellaSonda = (registro) => registro.filter((x) => SONDA.test(x.pila)).map((x) => `${x.n} ← ${x.pila.split('\n').slice(2, 5).join(' / ')}`);

test('una pagina che riscrive apply, call e i metodi delle raccolte non vede la sonda, e il menu del sito si riconosce ancora', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  const prima = await page.evaluate(() => ({ registro: window.registroDopoAscolti, aggiunta: window.lettureAggiunta, tolta: window.lettureTolta }));
  // Nessuna chiamata in più mentre la pagina registra gli ascoltatori, opzioni lette una volta come nel browser.
  expect(prima.registro.map((x) => x.n)).toEqual([]);
  expect(prima.aggiunta).toEqual({ capture: 1, once: 1, passive: 1, signal: 1 });
  expect(prima.tolta).toEqual({ capture: 1 });

  // Il tasto destro: Filo riconosce il menu del sito, e chiedendolo non chiama niente della pagina.
  await page.locator('#area').click({ button: 'right', position: { x: 60, y: 50 } });
  const voce = menuDi(page).locator('.sn-menu-griglia [data-sn-verbo="siteMenu"]', { hasText: /^Menu di/ });
  await expect(voce).toHaveText(['Menu di Sito spiato']);
  await page.keyboard.press('Escape');

  // Gli ascoltatori della pagina funzionano: il clic arriva.
  await page.locator('#area').click({ position: { x: 200, y: 150 } });
  await expect.poll(() => page.evaluate(() => window.clic)).toBe(1);
  expect(dellaSonda(await page.evaluate(() => window.registro))).toEqual([]);
});

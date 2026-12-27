// Sentinella di src/shared/avvisiTempo.js: quanto resta un avviso a scomparsa e quando aspetta (#630).
// La durata delle Preferenze vale per l'avviso standard e porta in scala tutti gli altri; col puntatore
// sopra un avviso i tempi di tutta la pila si fermano, e all'uscita a chi era agli sgoccioli resta tempo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync, readdirSync } from 'node:fs';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');
require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'avvisiTempo.js'));
const A = globalThis.SN_AVVISI;

test('la durata standard è quella predefinita delle Preferenze', () => {
  assert.equal(A.STANDARD_SEC, globalThis.SN_CONST.DEFAULT_SETTINGS.notifications.durationSec);
});

test('con la durata predefinita ogni avviso dura quanto chiede chi lo mostra', () => {
  assert.equal(A.durata(2200, 5), 2200);
  assert.equal(A.durata(8000, 5), 8000);
});

test('la durata delle Preferenze allunga e accorcia tutti in proporzione', () => {
  assert.equal(A.durata(2200, 10), 4400);
  assert.equal(A.durata(5000, 10), 10000);
  assert.equal(A.durata(7000, 1), 1400);
});

test('0 vuol dire «resta»: lo chiede chi mostra (un lavoro in corso) o l’utente', () => {
  assert.equal(A.durata(0, 5), 0);
  assert.equal(A.durata(0, 10), 0);
  assert.equal(A.durata(2200, 0), 0);
});

test('valori rotti non fanno sparire né inchiodare un avviso', () => {
  assert.equal(A.durata(undefined, 5), 5000);
  assert.equal(A.durata(NaN, 5), 5000);
  assert.equal(A.durata(-3, 5), 5000);
  assert.equal(A.durata(2200, 'abc'), 2200);
  assert.equal(A.durata(2200, -1), 2200);
  assert.ok(A.durata(1, 1) >= 1);
});

test('imposta() fa valere la preferenza per chi non la passa', () => {
  try {
    A.imposta({ durationSec: 10 });
    assert.equal(A.durata(2200), 4400);
    A.imposta({ durationSec: 0 });
    assert.equal(A.durata(2200), 0);
    A.imposta({ durationSec: 'rotto' });
    assert.equal(A.durata(2200), 2200);
    A.imposta(null);
    assert.equal(A.durata(2200), 2200, 'impostazioni mancanti: resta l’ultima preferenza valida');
  } finally {
    A.imposta({ durationSec: 5 });
  }
});

test('l’orologio scade da solo e annulla() lo spegne', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const o = A.orologio();
  let scaduti = 0;
  o.avvia(1000, () => { scaduti++; });
  const via = o.avvia(1000, () => { scaduti += 10; });
  via.annulla();
  t.mock.timers.tick(999);
  assert.equal(scaduti, 0);
  t.mock.timers.tick(1);
  assert.equal(scaduti, 1);
});

test('fermo, nessun tempo corre; ripartito, quello che restava riprende', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const o = A.orologio();
  let scaduto = false;
  o.avvia(10000, () => { scaduto = true; });
  t.mock.timers.tick(4000);
  o.ferma(true);
  t.mock.timers.tick(60000);
  assert.equal(scaduto, false, 'col puntatore sopra l’avviso non deve scadere');
  o.ferma(false);
  t.mock.timers.tick(5999);
  assert.equal(scaduto, false);
  t.mock.timers.tick(1);
  assert.equal(scaduto, true);
});

test('uscito il puntatore, a chi era agli sgoccioli restano almeno RIPRESA_MS', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const o = A.orologio();
  let scaduto = false;
  o.avvia(1000, () => { scaduto = true; });
  t.mock.timers.tick(900);
  o.ferma(true);
  o.ferma(false);
  t.mock.timers.tick(A.RIPRESA_MS - 1);
  assert.equal(scaduto, false);
  t.mock.timers.tick(1);
  assert.equal(scaduto, true);
});

test('un avviso nato mentre la pila è ferma aspetta anche lui', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const o = A.orologio();
  o.ferma(true);
  let scaduto = false;
  o.avvia(500, () => { scaduto = true; });
  t.mock.timers.tick(10000);
  assert.equal(scaduto, false);
  o.ferma(false);
  t.mock.timers.tick(A.RIPRESA_MS);
  assert.equal(scaduto, true);
});

// Un elemento finto con quello che segui() usa: ascoltatori ed eventi con isTrusted.
function elemento() {
  const asc = {};
  return {
    isConnected: true,
    addEventListener(tipo, fn) { (asc[tipo] ||= []).push(fn); },
    manda(tipo, isTrusted = true) { for (const fn of asc[tipo] || []) fn({ isTrusted }); },
  };
}

test('segui(): il puntatore su un avviso ferma la pila, l’uscita la riavvia', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const o = A.orologio();
  const a = o.segui(elemento());
  const b = o.segui(elemento());
  let scaduti = 0;
  o.avvia(1000, () => { scaduti++; });
  a.manda('mousemove');
  assert.equal(o.fermo(), true);
  // Dal primo al secondo avviso: la pila resta ferma.
  b.manda('mousemove');
  a.manda('mouseleave');
  t.mock.timers.tick(5000);
  assert.equal(scaduti, 0);
  b.manda('mouseleave');
  assert.equal(o.fermo(), false);
  t.mock.timers.tick(A.RIPRESA_MS);
  assert.equal(scaduti, 1);
});

test('segui(): un gesto fabbricato dalla pagina non tiene fermo niente', () => {
  const o = A.orologio();
  const a = o.segui(elemento());
  a.manda('mousemove', false);
  assert.equal(o.fermo(), false);
});

// #954: comparso sotto il cursore fermo sul tasto appena premuto, l'avviso riceveva mouseenter (vero) e
// non scadeva più, prendendosi il clic seguente su quel tasto.
test('segui(): un avviso comparso sotto un puntatore fermo scade alla sua ora; muovendosi sopra si ferma', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const o = A.orologio();
  const a = o.segui(elemento());
  let scaduti = 0;
  o.avvia(1000, () => { scaduti++; });
  a.manda('mouseover');
  a.manda('mouseenter');
  assert.equal(o.fermo(), false);
  t.mock.timers.tick(1000);
  assert.equal(scaduti, 1);
  o.avvia(1000, () => { scaduti++; });
  a.manda('mousemove');
  t.mock.timers.tick(5000);
  assert.equal(scaduti, 1);
});

test('un avviso che sparisce sotto il cursore non lascia la pila ferma', () => {
  const o = A.orologio();
  const a = o.segui(elemento());
  a.manda('mousemove');
  o.lascia(a);
  assert.equal(o.fermo(), false);
  // Portato via col suo contenitore, senza che nessuno chiami lascia().
  const b = o.segui(elemento());
  b.manda('mousemove');
  b.isConnected = false;
  o.ripulisci();
  assert.equal(o.fermo(), false);
});

test('ogni pila di avvisi a scomparsa prende i tempi da qui', () => {
  const leggi = (f) => readFileSync(join(ROOT, f), 'utf8');
  const usi = {
    'src/renderer/shell.js': /SN_AVVISI\.orologio\(\)/,
    'src/content/popup.js': /SN_AVVISI\.orologio\(\)/,
    'src/pages/editor/editor.js': /SN_AVVISI\.orologio\(\)/,
    'src/pages/decks/decks.js': /SN_AVVISI\.orologio\(\)/,
    'src/pages/manage/manageAvviso.js': /SN_AVVISI\.orologio\(\)/,
  };
  for (const [f, re] of Object.entries(usi)) assert.match(leggi(f), re, `${f} non usa l’orologio degli avvisi`);
  // Chi carica quelle pile carica anche il modulo, prima.
  for (const f of ['src/renderer/shell.html', 'src/pages/editor/editor.html', 'src/pages/decks/decks.html', 'src/pages/manage/manage.html']) {
    assert.match(leggi(f), /filo:\/\/shared\/avvisiTempo\.js/, `${f} non carica avvisiTempo.js`);
  }
  for (const f of ['src/preload/page-preload.js', 'src/preload/internal-preload.js']) {
    const src = leggi(f);
    const modulo = src.indexOf("'avvisiTempo.js'");
    assert.ok(modulo > 0 && modulo < src.indexOf("'popup.js'"), `${f}: avvisiTempo.js va caricato prima di popup.js`);
  }
  // Nessun avviso della pagina torna a un setTimeout fisso.
  assert.doesNotMatch(leggi('src/content/popup.js'), /setTimeout\(close,/);
});

test('tasto destro: dal nodo sotto il puntatore si risale all’avviso, con la sua chiusura e le azioni dichiarate', () => {
  const avviso = { parentElement: null };
  const testo = { parentElement: avviso };
  let chiuso = 0;
  A.chiudibile(avviso, () => { chiuso++; }, [{ label: 'Apri la lista', fn: () => {} }, { label: '', fn: () => {} }, null]);
  const r = A.avvisoSotto(testo);
  assert.equal(r.el, avviso);
  assert.deepEqual(r.azioni.map((a) => a.label), ['Apri la lista']);
  r.chiudi();
  assert.equal(chiuso, 1);
  A.chiudibile(avviso, () => {});
  assert.equal(A.avvisoSotto(testo).azioni, null, 'senza azioni dichiarate il menu prende i pulsanti dell’avviso');
  assert.equal(A.avvisoSotto({ parentElement: null }), null);
});

test('ogni cosa che entra nella pila degli avvisi della pagina ha il suo menu del tasto destro', () => {
  const popup = readFileSync(join(ROOT, 'src', 'content', 'popup.js'), 'utf8');
  const corpo = popup.slice(popup.indexOf('function mountToast('), popup.indexOf('function unmountToast('));
  assert.match(corpo, /SN_AVVISI\.chiudibile\(el,/);
  for (const f of ['actions.js', 'tts.js']) {
    const src = readFileSync(join(ROOT, 'src', 'content', f), 'utf8');
    for (const m of src.matchAll(/Popup\.mountToast\(pill,\s*\{([^)]*)\}\)/g)) {
      assert.match(m[1], /chiudi:/, `${f}: la pill nella pila deve dire come si chiude (fermarla, finire il salvataggio)`);
    }
  }
});

// #1289 — conferme brevi e avvisi con un pulsante: in proporzione finché l'utente non dà loro una durata propria.
test('conferme brevi e avvisi con un pulsante restano in proporzione', () => {
  assert.equal(A.classe(2200), 'breve');
  assert.equal(A.classe(9000), 'standard');
  assert.equal(A.classe(2200, true), 'pulsante');
  assert.equal(A.durata(2200, { sec: 10 }), 4400);
  assert.equal(A.durata(7000, { sec: 10, pulsante: true }), 14000);
});

test('le durate proprie spostano una classe sola, e la durata standard non le tocca', () => {
  try {
    A.imposta({ durationSec: 10, breviSec: 2, pulsanteSec: null });
    assert.equal(A.durata(2200), 2000);
    assert.equal(A.durata(1600), 2000, 'tutte le conferme brevi durano quanto scelto');
    assert.equal(A.durata(7000, { pulsante: true }), 14000, 'gli avvisi con un pulsante restano in proporzione');
    assert.equal(A.durata(9000), 18000);
    A.imposta({ durationSec: 10, breviSec: null, pulsanteSec: 30 });
    assert.equal(A.durata(2200), 4400);
    assert.equal(A.durata(7000, { pulsante: true }), 30000);
    A.imposta({ durationSec: 0, breviSec: 3, pulsanteSec: '' });
    assert.equal(A.durata(2200), 3000, 'una durata propria vale anche con gli avvisi che restano');
    assert.equal(A.durata(7000, { pulsante: true }), 0);
    A.imposta({ durationSec: 5, breviSec: 0 });
    assert.equal(A.durata(2200), 0, '0 = la conferma resta finché non la chiudi');
  } finally {
    A.imposta({ durationSec: 5, breviSec: null, pulsanteSec: null });
  }
});

// #1877.2: le Preferenze dicono «Copiato 4,4 s» e «Annulla 14 s» con la durata a 10; ogni pagina deve mantenerlo.
test('ogni avviso con un pulsante parte almeno dal tempo promesso, e chi chiede di più lo tiene', () => {
  assert.equal(A.durata(5000, { sec: 10, pulsante: true }), 14000, 'l’avviso con un pulsante della finestra non resta 10 s');
  assert.equal(A.durata(2600, { sec: 10, pulsante: true }), 14000);
  assert.equal(A.durata(undefined, { sec: 10, pulsante: true }), 14000);
  assert.equal(A.durata(15000, { sec: 10, pulsante: true }), 30000, 'un avviso col tasto per un’altra pagina resta di più');
  assert.equal(A.durata(0, { sec: 10, pulsante: true }), 0, 'chi chiede che resti, resta');
  assert.equal(A.durata(3400, { sec: 10 }), 6800, 'senza pulsante niente minimo');
});

test('conferma(): ogni «Copiato» dura quello che dicono le Preferenze, qualunque pagina lo mostri', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    A.imposta({ durationSec: 10, breviSec: null, pulsanteSec: null });
    assert.equal(A.tempoConferma(), A.esempi({ durationSec: 10 }).breve);
    const btn = elemento();
    let tornata = 0;
    A.conferma(btn, () => { tornata++; });
    t.mock.timers.tick(4399);
    assert.equal(tornata, 0, 'a 4,3 s dice ancora «Copiato»');
    t.mock.timers.tick(1);
    assert.equal(tornata, 1);
    A.imposta({ durationSec: 10, breviSec: 3 });
    assert.equal(A.tempoConferma(), 3000, 'una durata propria delle conferme vale anche qui');
    A.imposta({ durationSec: 0, breviSec: null });
    assert.equal(A.tempoConferma(), A.CONFERMA_MS, 'con gli avvisi che restano il tasto torna lo stesso');
  } finally {
    A.imposta({ durationSec: 5, breviSec: null, pulsanteSec: null });
  }
});

// #1877.3: un avviso con «Annulla» o una conferma di copia che chiedeva un tempo suo restava più di quanto promettono le
// Preferenze (la segnalazione automatica 16 s, l'eccezione di un sito 20 s, «Copiato» in Gestione 9 s contro 4,4).
test('una conferma di copia e un avviso con «Annulla» durano quello che dicono le Preferenze, qualunque tempo chiedano', () => {
  const notif = { durationSec: 10 };
  const promesso = A.esempi(notif);
  const annulla = [{ label: 'Annulla', verbo: 'cancel' }];
  for (const s of [5, 8, 10, 12, 20]) {
    assert.equal(A.durata(s * 1000, { sec: 10, pulsante: true, azioni: annulla }), promesso.pulsante, `«Annulla» chiesto a ${s} s`);
  }
  assert.equal(A.durata(undefined, { sec: 10, azioni: [{ etichetta: 'Annulla' }] }), promesso.pulsante, 'l’etichetta delle pagine vale come label');
  assert.equal(A.durata(0, { sec: 10, azioni: annulla }), 0, 'chi chiede che resti, resta');
  assert.equal(A.durata(20000, { sec: 10, pulsante: true, azioni: [{ label: 'Collega' }] }), 40000, 'un altro pulsante tiene il tempo suo');
  for (const [testo, ms] of [['Copiato', 4500], ['Indirizzo copiato', 2600], ['Link copiato', 1800], ['Colore copiato: #a0b1c2', 2500],
    ['Copiato negli appunti, salvataggio in corso…', 3000], ['#123 copiato.', 4500], ['Novità della 1.2.3 copiate', 2600], ['Non copiato', 2200]]) {
    assert.equal(A.durata(ms, { sec: 10, testo }), promesso.breve, `«${testo}» chiesto a ${ms} ms`);
  }
  assert.equal(A.durata(2200, { sec: 10, testo: 'Il link non si è copiato: riprova.' }), 4400, 'un errore non è una conferma');
  assert.equal(A.durata(4500, { sec: 10, testo: 'Salvato' }), 9000, 'gli altri tengono il tempo loro');
  assert.equal(A.durata(15000, { sec: 10, pulsante: true, testo: 'Copiato' }), 30000, 'con un pulsante non è più una conferma breve');
  try {
    A.imposta({ durationSec: 10, breviSec: 3, pulsanteSec: 9 });
    assert.equal(A.durata(4500, { testo: 'Copiato' }), 3000, 'la durata propria delle conferme vale anche qui');
    assert.equal(A.durata(10000, { pulsante: true, azioni: annulla }), 9000);
  } finally {
    A.imposta({ durationSec: 5, breviSec: null, pulsanteSec: null });
  }
});

test('nessuna conferma di copia sceglie un tempo suo: ogni pila passa a SN_AVVISI quello che mostra', () => {
  const visita = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? visita(join(dir, d.name)) : d.name.endsWith('.js') ? [join(dir, d.name)] : []));
  // Chi calcola un tempo senza dire cosa mostra, col perché.
  const senzaTesto = {
    'src/renderer/shell.js': ['durata(undefined, notifConfig.durationSec)'], // il tempo di lettura dell'angolo, non un avviso
    'src/pages/manage/manageRicorrenti.js': ['durata(8000)'], // l'esito «Creato.» o «Salvato.» di una riga
    'src/content/actions.js': ['tempoAvviso(AUTO_CLOSE_MS'], // la conferma del salvataggio che chiude la scheda
  };
  const argomenti = (src, i) => {
    let p = 0;
    for (let j = src.indexOf('(', i); j < src.length; j++) {
      if (src[j] === '(') p++;
      else if (src[j] === ')' && --p === 0) return src.slice(i, j + 1);
    }
    return src.slice(i);
  };
  const trovati = [];
  for (const f of [...visita(join(ROOT, 'src/pages')), ...visita(join(ROOT, 'src/renderer')), ...visita(join(ROOT, 'src/content')), ...visita(join(ROOT, 'src/shared'))]) {
    if (f.endsWith('avvisiTempo.js')) continue;
    const rel = f.slice(ROOT.length + 1).replace(/\\/g, '/');
    const src = readFileSync(f, 'utf8');
    if (/etichetta:\s*true/.test(src) && /aTempo\(/.test(src)) trovati.push(`${rel}: aTempo con etichetta`);
    if (/COPIATO_MS/.test(src)) trovati.push(`${rel}: un tempo suo per «Copiato»`);
    for (const m of src.matchAll(/SN_AVVISI\.durata\(|(?<!function )\btempoAvviso\(/g)) {
      const chiamata = m[0].replace(/^SN_AVVISI\./, '').slice(0, -1) + argomenti(src, m.index + m[0].length - 1);
      if (/\b(testo|azioni)\b/.test(chiamata)) continue;
      if ((senzaTesto[rel] || []).some((s) => chiamata.startsWith(s))) continue;
      trovati.push(`${rel}: ${chiamata.slice(0, 80)} non dice cosa mostra`);
    }
  }
  assert.deepEqual(trovati, [], 'passa { testo, azioni } a SN_AVVISI.durata, o SN_AVVISI.conferma per un testo scritto su un pulsante');
});

// La regola riconosce una conferma di copia dalle sue parole: una scritta in un altro modo passerebbe col tempo di chi la
// manda. Ogni frase con «copiato» nelle traduzioni e nel codice delle pagine o è una conferma riconosciuta o sta qui sotto.
test('ogni conferma di copia scritta in Filo, anche dalle traduzioni, è riconosciuta come tale', () => {
  require(join(ROOT, 'src', 'shared', 'i18n.js'));
  const { STRINGS } = globalThis.SN_I18N;
  const nonConferme = new Set([
    'vuole leggere quello che hai copiato', // la domanda di un sito che vuole leggere gli appunti
  ]);
  const trovati = [];
  for (const [k, v] of Object.entries(STRINGS)) {
    if (typeof v !== 'string' || !/_cop(ied|y)/.test(k) || /fail/.test(k) || !/copiat[oaie]/i.test(v)) continue;
    if (!A.eCopia(v)) trovati.push(`i18n ${k}: «${v}»`);
  }
  const visita = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? visita(join(dir, d.name)) : d.name.endsWith('.js') ? [join(dir, d.name)] : []));
  for (const f of [...visita(join(ROOT, 'src/pages')), ...visita(join(ROOT, 'src/renderer')), ...visita(join(ROOT, 'src/content'))]) {
    for (const riga of readFileSync(f, 'utf8').split('\n')) {
      if (/^\s*(\/\/|\*)/.test(riga)) continue;
      for (const m of riga.matchAll(/(['`])([^'`]{0,80}?copiat[oaie][^'`]{0,80}?)\1/gi)) {
        const testo = m[2];
        if (/^[\w-]+$/.test(testo) && testo.includes('-')) continue; // una classe CSS
        if (nonConferme.has(testo) || A.eCopia(testo)) continue;
        trovati.push(`${f.slice(ROOT.length + 1)}: «${testo}»`);
      }
    }
  }
  assert.deepEqual(trovati, [], 'riscrivi la conferma come «… copiato» (al più tre parole prima), o mettila fra le non conferme col perché');
});

test('esempi(): quello che le Preferenze dicono accanto al campo', () => {
  assert.deepEqual(A.esempi({ durationSec: 10 }), { breve: 4400, pulsante: 14000, inProporzione: { breve: 4400, pulsante: 14000 } });
  const e = A.esempi({ durationSec: 10, breviSec: 1, pulsanteSec: 20 });
  assert.equal(e.breve, 1000);
  assert.equal(e.pulsante, 20000);
  assert.deepEqual(e.inProporzione, { breve: 4400, pulsante: 14000 });
});

test('aTempo(): un avviso disegnato a parte scade con la durata delle Preferenze e aspetta il puntatore', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    A.imposta({ durationSec: 20 });
    const el = elemento();
    let chiuso = 0;
    A.aTempo(el, 1800, () => { chiuso++; });
    t.mock.timers.tick(1800 * 4 - 1);
    assert.equal(chiuso, 0, 'con 20 s la conferma da 1,8 s ne dura 7,2');
    el.manda('mousemove');
    t.mock.timers.tick(60000);
    assert.equal(chiuso, 0, 'col puntatore sopra resta');
    el.manda('mouseleave');
    t.mock.timers.tick(A.RIPRESA_MS);
    assert.equal(chiuso, 1);
    // Rimostrato, riparte da capo e non si chiude due volte.
    A.aTempo(el, 1800, () => { chiuso += 10; });
    t.mock.timers.tick(1000);
    A.aTempo(el, 1800, () => { chiuso += 100; });
    t.mock.timers.tick(7200);
    assert.equal(chiuso, 101);
    // Con la durata 0 resta finché un clic non lo chiude.
    A.imposta({ durationSec: 0 });
    const fermo = elemento();
    let via = 0;
    A.aTempo(fermo, 1800, () => { via++; });
    t.mock.timers.tick(600000);
    assert.equal(via, 0);
    assert.equal(A.avvisoSotto(fermo).el, fermo, 'il tasto destro lo riconosce e lo chiude');
    fermo.manda('click');
    assert.equal(via, 1);
    assert.equal(A.avvisoSotto(fermo), null, 'chiuso, il tasto destro torna quello dell’elemento');
  } finally {
    A.imposta({ durationSec: 5 });
  }
});

// #2858: il secondo clic su «copia» arriva col puntatore che si è mosso sul pulsante per cliccarlo, e la conferma
// restava «Copiato» finché il puntatore non usciva; il primo clic invece tornava da sé.
test('aTempo(): rimostrato sotto il puntatore che ha appena cliccato, scade alla sua ora', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const btn = elemento();
  let tornata = 0;
  A.aTempo(btn, 1200, () => { tornata++; }, { etichetta: true });
  t.mock.timers.tick(1200);
  assert.equal(tornata, 1, 'il primo clic torna da sé');
  btn.manda('mousemove');
  A.aTempo(btn, 1200, () => { tornata++; }, { etichetta: true });
  A.aTempo(btn, 1200, () => { tornata++; }, { etichetta: true });
  t.mock.timers.tick(1200);
  assert.equal(tornata, 2, 'anche il secondo, a puntatore fermo dopo il doppio clic');
  A.aTempo(btn, 1200, () => { tornata++; }, { etichetta: true });
  btn.manda('mousemove');
  t.mock.timers.tick(60000);
  assert.equal(tornata, 2, 'chi si muove sopra la conferma comparsa la tiene ferma');
  btn.manda('mouseleave');
  t.mock.timers.tick(A.RIPRESA_MS);
  assert.equal(tornata, 3);
});

test('nessun avviso disegnato a parte torna a un tempo fisso', () => {
  const leggi = (f) => readFileSync(join(ROOT, f), 'utf8');
  const pagine = {
    'src/pages/downloads/downloads.js': 'function flash(',
    'src/pages/novita/novita.js': 'function flash(',
    'src/pages/dashboard/dashboard-carte.js': 'function avviso(',
    'src/pages/quaderno/quaderno.js': 'function esito(',
    'src/pages/spellcheck/spellcheck.js': 'function showInlineMessage(',
    'src/pages/editor/editor.js': 'function flashOverlayMsg(',
    'src/pages/preferences/preferences.js': 'function flashSaved(',
  };
  for (const [f, inizio] of Object.entries(pagine)) {
    const src = leggi(f);
    const i = src.indexOf(inizio);
    assert.ok(i >= 0, `${f}: manca ${inizio}`);
    const corpo = src.slice(i, src.indexOf('\n  }\n', i));
    assert.match(corpo, /SN_AVVISI\.aTempo\(/, `${f}: l'avviso deve passare da SN_AVVISI.aTempo`);
    assert.doesNotMatch(corpo, /setTimeout\(/, `${f}: niente tempo fisso per l'avviso`);
  }
  // Ogni pagina che chiede la regola la carica prima di pageBootstrap, che le passa le Preferenze.
  const cartelle = readdirSync(join(ROOT, 'src/pages'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  for (const c of cartelle) {
    for (const f of readdirSync(join(ROOT, 'src/pages', c)).filter((n) => n.endsWith('.html'))) {
      const html = leggi(`src/pages/${c}/${f}`);
      const locali = [...html.matchAll(/<script src="([\w.-]+\.js)"/g)].map((m) => `src/pages/${c}/${m[1]}`);
      const usa = locali.some((js) => { try { return /SN_AVVISI\.aTempo\(/.test(leggi(js)); } catch (_) { return false; } });
      if (!usa) continue;
      const modulo = html.indexOf('filo://shared/avvisiTempo.js');
      assert.ok(modulo > 0 && modulo < html.indexOf('filo://shared/pageBootstrap.js'), `${c}/${f}: avvisiTempo.js prima di pageBootstrap.js`);
    }
  }
});

// Tutte le pagine, non un elenco (#1877.1): un «Salvato» o un «Copiato» che torna via con un tempo scritto a mano
// non segue la durata delle Preferenze e non aspetta il puntatore.
test('nessuna pagina toglie un avviso o una conferma «Copiato» con un tempo fisso', () => {
  const fissi = [
    [/setTimeout\([^\n]{0,160}remove\('sn-show'\)/, 'un avviso «sn-show» tolto a tempo fisso'],
    [/setTimeout\([\s\S]{0,200}?is-copied/, 'una conferma «Copiato» tolta a tempo fisso'],
    [/textContent = '(Copiat[oa]|copiato)[^']*';\s*\n\s*setTimeout\(/, 'una conferma «Copiato» tolta a tempo fisso'],
    [/textContent = [^;\n]*'(copiato|Copiato)'[^;\n]*;\s*\n\s*setTimeout\(/, 'una conferma «Copiato» tolta a tempo fisso'],
    [/setTimeout\(\(\) => setSmStatus\('', ''\)/, 'un esito tolto a tempo fisso'],
  ];
  const visita = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? visita(join(dir, d.name)) : d.name.endsWith('.js') ? [join(dir, d.name)] : []));
  const trovati = [];
  for (const f of [...visita(join(ROOT, 'src/pages')), ...visita(join(ROOT, 'src/renderer'))]) {
    const src = readFileSync(f, 'utf8');
    for (const [re, cosa] of fissi) if (re.test(src)) trovati.push(`${f.slice(ROOT.length + 1)}: ${cosa}`);
  }
  assert.deepEqual(trovati, [], 'passa da SN_AVVISI.aTempo (da SN_AVVISI.conferma per un testo scritto su un pulsante)');
});

// Le Preferenze promettono un tempo e un tetto: li devono prendere da dove nascono (#1877.4, #1877.3).
test('gli esempi accanto alla durata sono i tempi veri, e i tetti scritti in Preferenze sono quelli dei moduli', () => {
  const leggi = (f) => readFileSync(join(ROOT, f), 'utf8');
  assert.match(leggi('src/content/popup.js'), /opts\.duration \|\| global\.SN_AVVISI\.CONFERMA_MS\)/, '«Copiato» delle pagine web parte dal tempo delle conferme');
  assert.match(leggi('src/shared/preferenzeSuoni.js'), /const NOTIF_SEC_MAX = avvisiTempo\(\)\.MAX_SEC;/, 'il comando a parole usa il tetto della regola');

  require(join(ROOT, 'src', 'shared', 'suoneriaTempi.js'));
  const L = globalThis.SN_SUONERIA_TEMPI.LIMITI;
  const html = leggi('src/pages/preferences/preferences.html');
  const campo = (id) => {
    const input = html.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`))[0];
    const label = html.match(new RegExp(`<label for="${id}"[^>]*>([^<]*)</label>`))[1];
    return { min: Number(input.match(/min="([\d.]+)"/)[1]), max: Number(input.match(/max="([\d.]+)"/)[1]), label };
  };
  for (const id of ['notifBreviSec', 'notifPulsanteSec']) {
    const c = campo(id);
    assert.equal(c.max, A.MAX_SEC, `${id}: max`);
    assert.match(c.label, new RegExp(`da 0 a ${A.MAX_SEC}\\b`), `${id}: l’etichetta dice il tetto vero`);
  }
  for (const [id, k] of [['suoneriaMinuti', 'minuti'], ['suoneriaBipMinuti', 'bipMinuti']]) {
    const c = campo(id);
    assert.deepEqual([c.min, c.max], L[k], `${id}: min e max`);
    assert.match(c.label, new RegExp(`da ${L[k][0]} a ${L[k][1]}\\b`), `${id}: l’etichetta dice i limiti veri`);
  }
});

test('aTempo(): una conferma scritta su un pulsante torna anche con la durata 0, e chiusa lascia il tasto destro al pulsante', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    A.imposta({ durationSec: 0 });
    const btn = elemento();
    let tornata = 0;
    A.aTempo(btn, 1200, () => { tornata++; }, { etichetta: true });
    assert.equal(A.avvisoSotto(btn).el, btn);
    t.mock.timers.tick(1200);
    assert.equal(tornata, 1, 'un pulsante non resta fermo su «Copiato»');
    assert.equal(A.avvisoSotto(btn), null);
    // Annullata, nemmeno: il pulsante non porta più il menu dell'avviso.
    const h = A.aTempo(btn, 1200, () => { tornata++; }, { etichetta: true });
    h.annulla();
    assert.equal(A.avvisoSotto(btn), null);
    t.mock.timers.tick(5000);
    assert.equal(tornata, 1);
  } finally {
    A.imposta({ durationSec: 5 });
  }
});

// #1477.1 — Oltre il tetto nessun avviso si perde: le più vecchie aspettano col tempo fermo dietro un «+N», nella barra,
// nelle pagine web e nell'editor, con una regola sola.
test('inAttesa(): oltre il tetto aspettano le più vecchie, e aperta la pila resta aperta solo finché sono oltre', () => {
  assert.deepEqual(A.inAttesa(3, 4, false), { attesa: 0, aperta: false });
  assert.deepEqual(A.inAttesa(4, 4, true), { attesa: 0, aperta: false });
  assert.deepEqual(A.inAttesa(6, 4, false), { attesa: 2, aperta: false });
  assert.deepEqual(A.inAttesa(6, 4, true), { attesa: 0, aperta: true });
  assert.deepEqual(A.inAttesa(0, 5, true), { attesa: 0, aperta: false });
});

function nodoFinto(doc, tag) {
  return {
    tagName: tag, ownerDocument: doc, parentNode: null, children: [], dataset: {}, hidden: false, title: '', textContent: '',
    className: '', type: '', asc: {},
    get firstChild() { return this.children[0] || null; },
    addEventListener(t, fn) { (this.asc[t] ||= []).push(fn); },
    appendChild(c) { return this.insertBefore(c, null); },
    insertBefore(c, rif) {
      if (c.parentNode) c.remove();
      const i = rif ? this.children.indexOf(rif) : -1;
      if (i < 0) this.children.push(c); else this.children.splice(i, 0, c);
      c.parentNode = this;
      return c;
    },
    remove() { const p = this.parentNode; if (!p) return; p.children.splice(p.children.indexOf(this), 1); this.parentNode = null; },
    contains(x) { for (let y = x; y; y = y.parentNode) if (y === this) return true; return false; },
    clic(isTrusted = true) { for (const fn of this.asc.click || []) fn({ isTrusted, stopPropagation() {}, preventDefault() {} }); },
  };
}

function pilaDiProva(max = 4) {
  const doc = { createElement: (t) => nodoFinto(doc, t.toUpperCase()) };
  const host = nodoFinto(doc, 'DIV');
  const chiusi = [];
  const p = A.pila({
    max,
    host: () => host,
    vive: () => host.children.filter((c) => c.tagName === 'AVVISO'),
    chiudi: (el) => { chiusi.push(el); el.remove(); p.disponi(); },
    classe: 'prova',
  });
  const tempi = new Map();
  const mostra = () => {
    const el = nodoFinto(doc, 'AVVISO');
    const t = { fermi: 0, ripartiti: 0 };
    tempi.set(el, t);
    A.attesa(el, { ferma: () => { t.fermi++; }, riparti: () => { t.ripartiti++; } });
    host.appendChild(el);
    p.disponi();
    return el;
  };
  const avvisi = () => host.children.filter((c) => c.tagName === 'AVVISO');
  const testa = () => host.children.find((c) => c.className === 'prova-testa') || null;
  const tasto = (n) => (testa() ? testa().children.find((b) => b.dataset.pila === n) : null);
  const inAttesa = () => avvisi().filter((c) => c.dataset.snAttesa === '1');
  return { host, p, mostra, avvisi, testa, tasto, tempi, chiusi, inAttesa };
}

test('pila(): sei avvisi col tetto a quattro restano tutti, i due più vecchi aspettano col tempo fermo dietro «+2»', () => {
  const P = pilaDiProva();
  const sei = Array.from({ length: 6 }, () => P.mostra());
  assert.equal(P.avvisi().length, 6, 'nessun avviso oltre il tetto si perde');
  assert.deepEqual(P.inAttesa(), sei.slice(0, 2));
  assert.deepEqual(sei.map((el) => P.tempi.get(el).fermi), [1, 1, 0, 0, 0, 0]);
  assert.equal(P.host.firstChild, P.testa(), 'il «+N» sta in cima alla pila');
  assert.equal(P.tasto('altre').textContent, '+2 avvisi');
  assert.equal(P.tasto('altre').title, 'Mostra tutti');
  assert.equal(P.tasto('altre').hidden, false);
  assert.equal(P.tasto('riduci').hidden, true);
  assert.equal(P.tasto('tutti').hidden, true);
});

test('pila(): il «+N» li mostra tutti, aperta ha Riduci e Chiudi tutti, e un clic finto non fa niente', () => {
  const P = pilaDiProva();
  const sei = Array.from({ length: 6 }, () => P.mostra());
  P.tasto('altre').clic(false);
  assert.equal(P.inAttesa().length, 2, 'un clic fabbricato dal sito apre la pila');
  P.tasto('altre').clic();
  assert.equal(P.inAttesa().length, 0);
  assert.deepEqual(sei.slice(0, 2).map((el) => P.tempi.get(el).ripartiti), [1, 1], 'entrati, il loro tempo parte');
  assert.equal(P.tasto('altre').hidden, true);
  assert.equal(P.tasto('riduci').hidden, false);
  assert.equal(P.tasto('tutti').hidden, false);
  assert.deepEqual(P.p.comandi().map((c) => c.label), ['Riduci', 'Chiudi tutti']);
  P.tasto('riduci').clic();
  assert.deepEqual(P.inAttesa(), sei.slice(0, 2));
  assert.deepEqual(P.p.comandi().map((c) => c.label), ['Mostra tutti', 'Chiudi tutti']);
});

test('pila(): chiuso un avviso entra il più recente di quelli che aspettano, e «Chiudi tutti» li toglie tutti', () => {
  const P = pilaDiProva();
  const sei = Array.from({ length: 6 }, () => P.mostra());
  sei[5].remove();
  P.p.disponi();
  assert.deepEqual(P.inAttesa(), [sei[0]]);
  assert.equal(P.tempi.get(sei[1]).ripartiti, 1);
  assert.equal(P.tasto('altre').textContent, '+1 avviso');
  P.tasto('altre').clic();
  P.tasto('tutti').clic();
  assert.equal(P.avvisi().length, 0);
  assert.equal(P.chiusi.length, 5, 'Chiudi tutti chiude anche quelli che aspettavano');
  assert.equal(P.testa(), null, 'vuota, la pila non ha più la testa');
  assert.deepEqual(P.p.comandi(), []);
});

test('pila(): sotto il tetto niente testa, e il tasto destro trova la pila di un avviso', () => {
  const P = pilaDiProva();
  const uno = P.mostra();
  P.mostra();
  assert.equal(P.testa(), null);
  assert.deepEqual(P.p.comandi().map((c) => c.label), ['Chiudi tutti']);
  assert.equal(A.pilaDi(uno), P.p);
  assert.equal(A.pilaDi(nodoFinto(null, 'P')), null);
  Array.from({ length: 4 }, () => P.mostra());
  assert.equal(P.p.inTesta(P.tasto('altre')), true);
  assert.equal(P.p.inTesta(uno), false);
});

test('le pile della barra, delle pagine web e dell’editor usano la stessa regola, e nessuna butta i più vecchi', () => {
  const leggi = (f) => readFileSync(join(ROOT, ...f.split('/')), 'utf8');
  assert.match(leggi('src/renderer/shell.js'), /SN_AVVISI\.inAttesa\(/);
  for (const f of ['src/content/popup.js', 'src/pages/editor/editor.js']) {
    const src = leggi(f);
    assert.match(src, /SN_AVVISI\.pila\(/, `${f}: la pila non passa dalla regola comune`);
    assert.doesNotMatch(src, /live\.length\s*-\s*(MAX_TOAST_STACK|ED_TOAST_MAX)/, `${f}: oltre il tetto si butta ancora`);
  }
});

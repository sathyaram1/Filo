// #2555.5-7 — i menu a icone della finestra seguono le regole del tasto destro delle pagine, senza copie: un disegno
// un'icona, il disegno di «esci dallo schermo intero», la riga del nome a riposo. La vista: scaricamenti-pannello-tasto-destro.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readdirSync, readFileSync } from 'node:fs';
import { sorgenteSchede } from '../helpers/sorgenteSchede.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.self = globalThis;
globalThis.window = globalThis;
for (const m of ['i18n', 'icons', 'constants', 'messages', 'tasti', 'disposizioneIcone']) require(join(ROOT, 'src', 'shared', `${m}.js`));
const D = globalThis.SN_DISPOSIZIONE_ICONE;
const I18n = globalThis.SN_I18N;
globalThis.SN_MENU = {};
globalThis.SN_TRANSLATE_PAGE = { hasTranslation: () => false };
globalThis.SN_ACTIONS = {};
require(join(ROOT, 'src', 'content', 'menuIcons.js'));
const Finestra = require(join(ROOT, 'src', 'main', 'popup-menu.js'));
const { BarraLaterale } = require(join(ROOT, 'src', 'main', 'barraLaterale.js'));
const { vociDelMenu: vociDellaPillola } = require(join(ROOT, 'src', 'main', 'avvisoSchermoPieno.js'));

// Le stesse voci dette a tutti e due i menu: lo stato disegnato è `icona` nelle pagine, `icon` nella finestra.
// Torna [[icona in vista, ...nel suo menu]] per etichetta.
const f = () => {};
function nellePagine(voci) {
  const r = globalThis.SN_MENU_ICONS.fila('pagina', {}, { soloScritte: true,
    scritte: voci.map(({ stato, ...v }) => ({ ...v, ...(stato ? { icona: stato } : {}), onClick: f })) });
  return r.items.filter((i) => i.kind !== 'overflow').map((i) => [i.label, ...(i.varianti || []).map((v) => v.label)]);
}
function nellaFinestra(voci) {
  const { voci: unite, gruppi } = Finestra.conLeVarianti([{ type: 'griglia' },
    ...voci.map(({ stato, ...v }, i) => ({ ...v, ...(stato ? { icon: stato } : {}), action: `a${i}` }))]);
  return unite.slice(1).map((e) => [e.label, ...(/^__varianti:/.test(e.subAction || '') ? gruppi[Number(e.subAction.split(':')[1])] : []).map((v) => v.label)]);
}

test('#2555.5 la stessa lista si raccoglie allo stesso modo nell\'angolo e nelle pagine', () => {
  const CASI = {
    // «Scheda bloccata»: la X è «Sblocca e chiudi», «Chiudi» sta nel suo menu.
    bloccata: [{ label: 'Sblocca e chiudi', verbo: 'close' }, { label: 'Chiudi' }],
    // Una spenta prima di un'accesa con lo stesso disegno: il clic va a quella che si può usare, al posto della prima.
    spenta: [{ label: 'Chiudi', disabled: true }, { label: 'Copia' }, { label: 'Sblocca e chiudi', verbo: 'close' }],
    // Un'icona di stato diversa da quella della sua azione resta un'icona sua.
    stato: [{ label: 'Sblocca la barra laterale', verbo: 'lock', stato: 'lockOpen' }, { label: 'Tieni aperta', verbo: 'lock' }],
    // Senza azione riconosciuta e con lo stesso disegno: un'icona sola; senza disegno, per etichetta.
    senzaVerbo: [{ label: 'Zxqv uno', stato: 'apps' }, { label: 'Zxqv due', stato: 'apps' }, { label: 'Kwyj' }, { label: 'Kwyj' }, { label: 'Jjqq' }],
  };
  const ATTESI = {
    bloccata: [['Sblocca e chiudi', 'Chiudi']],
    spenta: [['Sblocca e chiudi', 'Chiudi'], ['Copia']],
    stato: [['Sblocca la barra laterale'], ['Tieni aperta']],
    senzaVerbo: [['Zxqv uno', 'Zxqv due'], ['Kwyj', 'Kwyj'], ['Jjqq']],
  };
  for (const [nome, voci] of Object.entries(CASI)) {
    assert.deepEqual(nellaFinestra(voci), ATTESI[nome], `finestra, ${nome}`);
    assert.deepEqual(nellePagine(voci), ATTESI[nome], `pagine, ${nome}`);
  }
});

test('#2555.5 la regola sta in un posto: nessuno dei due menu raccoglie per conto suo', () => {
  const finestra = readFileSync(join(ROOT, 'src', 'main', 'popup-menu.js'), 'utf8');
  const pagine = readFileSync(join(ROOT, 'src', 'content', 'menuIcons.js'), 'utf8');
  assert.match(finestra, /\bD\.unDisegnoUnIcona\(/);
  assert.match(pagine, /\bDisp\.unDisegnoUnIcona\(/);
  assert.doesNotMatch(finestra, /primo\.has\(|function unDisegnoUnIcona\b/, 'popup-menu.js: una copia della regola');
  assert.doesNotMatch(pagine, /perVerbo|\.sort\(\(p, q\) => \(area\(/, 'menuIcons.js: una copia della regola');
});

test('#2555.6 uscire dallo schermo intero ha un disegno solo: la barra e la pillola lo prendono dalla stessa azione', () => {
  const uscita = D.ICONE.fullscreen.uscita;
  assert.ok(D.VERBI[uscita.verbo], `il verbo «${uscita.verbo}» non è nell'elenco`);
  const barra = BarraLaterale.prototype._descrivi.call({}, 'fullscreen', { nav: { schermoIntero: true }, owner: false });
  assert.equal(barra.icona, D.VERBI[uscita.verbo].icona);
  assert.equal(barra.etichetta, I18n.t(uscita.etichetta));
  const esci = vociDellaPillola().find((v) => v.action === 'schermo-pieno:esci');
  assert.equal(esci.verbo, uscita.verbo);
  assert.equal(D.voceScritta(esci).icona, barra.icona);
  // Fuori dallo schermo intero l'icona resta quella di entrare.
  assert.equal(BarraLaterale.prototype._descrivi.call({}, 'fullscreen', { nav: {}, owner: false }).icona, D.ICONE.fullscreen.icona);
  assert.doesNotMatch(readFileSync(join(ROOT, 'src', 'main', 'barraLaterale.js'), 'utf8'), /'shrink'/, 'la barra scrive il disegno a mano');
});

test('#2817.1 uscire dallo schermo intero ha un nome solo: pillola, barra e quadrato fra le schede lo prendono dall\'azione', () => {
  const nome = I18n.t(D.ICONE.fullscreen.uscita.etichetta);
  const barra = BarraLaterale.prototype._descrivi.call({}, 'fullscreen', { nav: { schermoIntero: true }, owner: false });
  assert.equal(barra.etichetta, nome);
  assert.equal(vociDellaPillola().find((v) => v.action === 'schermo-pieno:esci').label, nome);
  // Nessuna superficie si scrive la frase per conto suo.
  const altri = Object.entries(I18n.STRINGS).filter(([k, v]) => k !== D.ICONE.fullscreen.uscita.etichetta && /^esci d\w* schermo intero$/i.test(v));
  assert.deepEqual(altri, []);
  assert.match(sorgenteSchede(), /nomeUscita/, 'il quadrato fra le schede non riceve il nome dell\'azione');
  // #2817.3: nemmeno come riserva, che a passaggio rotto rimetterebbe in giro la frase vecchia senza che niente diventi rosso.
  const copie = [...sorgenti(join(ROOT, 'src', 'main')), ...sorgenti(join(ROOT, 'src', 'renderer'))]
    .filter((f) => /['"`]esci d\w* schermo intero['"`]/i.test(readFileSync(f, 'utf8')))
    .map((f) => f.slice(ROOT.length + 1));
  assert.deepEqual(copie, []);
});

function sorgenti(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sorgenti(join(dir, e.name))
    : e.name.endsWith('.js') ? [join(dir, e.name)] : []));
}

test('#2555.7 ogni menu a icone della finestra dice di cosa parla, con una frase dell\'elenco unico', () => {
  const senza = [];
  for (const f of ['main', 'renderer'].flatMap((d) => sorgenti(join(ROOT, 'src', d)))) {
    const testo = readFileSync(f, 'utf8');
    for (const m of testo.matchAll(/\{\s*type:\s*'griglia'([^}]*)\}/g)) {
      if (/popup-menu\.js$/.test(f)) continue;
      const k = /oggetto:\s*'(\w+)'/.exec(m[1]);
      const ok = k ? Object.prototype.hasOwnProperty.call(D.OGGETTI, k[1]) : /oggetto:\s*\w+\s*\?\s*'(\w+)'\s*:\s*'(\w+)'/.test(m[1]) || /\.\.\.riposo/.test(m[1]);
      if (!ok) senza.push(`${f.slice(ROOT.length + 1)}: ${m[0]}`);
    }
  }
  assert.deepEqual(senza, [], 'menu a icone con la riga del nome vuota a riposo');
  // La barra laterale la passa per ogni menu che apre.
  const barra = readFileSync(join(ROOT, 'src', 'main', 'barraLaterale.js'), 'utf8');
  for (const m of barra.matchAll(/this\._apriMenu\(([^;]*)\);/g)) assert.match(m[1], /scegli, (riposo|\{ oggetto: '\w+' \})$/, m[0]);
  // La finestra la scrive a riposo, grigia, e la rimette quando il puntatore lascia le icone. Dice la cosa cliccata per
  // nome (#3069.2); senza nome, la frase dell'oggetto.
  const html = Finestra.buildHTML([{ type: 'griglia', oggetto: 'icona', di: 'Indietro' }, { label: 'Indietro', verbo: 'back', action: 'x' }]);
  assert.match(html, /<div class="nome riposo"[^>]*data-riposo="Indietro"[^>]*>Indietro<\/div>/);
  assert.match(Finestra.buildHTML([{ type: 'griglia', oggetto: 'schedaNuova' }, { label: 'Duplica', action: 'x' }]),
    /<div class="nome riposo"[^>]*data-riposo="la scheda nuova"/);
  assert.match(html, /riga\.dataset\.riposo/);
  assert.match(html, /\.nome\.riposo\{color:var\(--muted\)\}/);
  // Una chiave che non c'è non scrive niente di suo; un titolo della pagina si scrive come testo.
  assert.match(Finestra.buildHTML([{ type: 'griglia', oggetto: '<b>x' }, { label: 'Copia', action: 'x' }]), /<div class="nome riposo"[^>]*data-riposo=""/);
  const titolo = Finestra.buildHTML([{ type: 'griglia', oggetto: 'scheda', di: '<img src=x onerror=alert(1)>' }, { label: 'Duplica', action: 'x' }]);
  assert.ok(!titolo.includes('<img src=x'), 'il titolo della scheda è testo, mai HTML');
});

// #3069.3: «solo al passaggio» anche nella finestra: a riposo la riga non c'è, e sopra il menu resta il posto vuoto
// dove compare; le icone stanno in mezzo e la riga a riposo non allarga il menu (#3069.1).
test('la finestra: riga del nome al passaggio, icone in mezzo, un titolo lungo non allarga', () => {
  const voci = (di) => [{ type: 'griglia', oggetto: 'scheda', di }, { label: 'Duplica', verbo: 'duplicate', action: 'x' }];
  const sempre = Finestra.buildHTML(voci('Breve'));
  assert.match(sempre, /\.griglia\{[^}]*justify-content:center/);
  assert.doesNotMatch(sempre, /class="menu al-passaggio"/);
  const finestraAlta = { getContentBounds: () => ({ x: 0, y: 0, width: 1600, height: 900 }) };
  const dove = (y) => Finestra.posizioneDelMenu(finestraAlta, voci('Breve'), 100, y);
  const fissa = dove(300);
  Finestra.segui({ menuIcone: { nome: 'passaggio' } });
  try {
    // Il menu a riposo nasce nello stesso punto; la finestra sale per tenere il posto alla riga. In cima, scende.
    assert.equal(dove(300).y, fissa.y - 22);
    assert.ok(dove(0).y >= -26, 'sopra la finestra non si va: il menu nasce più in basso');
    const passaggio = Finestra.buildHTML(voci('Breve'));
    assert.match(passaggio, /class="menu al-passaggio"/);
    assert.match(passaggio, /\.menu\.al-passaggio \.nome\{display:none\}/);
    assert.match(passaggio, /menu\.classList\.add\('con-nome'\)/);
  } finally {
    Finestra.segui({});
  }
  // La larghezza la stima la finestra: con un titolo lunghissimo resta quella del titolo breve.
  const finestra = { getContentBounds: () => ({ x: 0, y: 0, width: 1600, height: 900 }) };
  const larga = (di) => Finestra.posizioneDelMenu(finestra, voci(di), 100, 100).width;
  assert.equal(larga('x'.repeat(400)), larga('Breve'));
});

// #3069: il pallino sotto le icone con altre azioni non c'è più, in nessuno dei due menu a icone.
test('nessuna icona porta il segno delle altre azioni, e il menu dell\'icona resta', () => {
  const html = Finestra.buildHTML([{ type: 'griglia', oggetto: 'avviso' }, { label: 'Chiudi', verbo: 'close', action: 'a', subAction: 'b' }]);
  assert.ok(!/::after\{content:''/.test(html) && !/con-varianti/.test(html), 'la finestra non disegna il pallino');
  assert.match(html, /data-sub="/, 'le altre azioni restano nel tasto destro dell\'icona');
  const css = readFileSync(join(ROOT, 'src', 'styles', 'menu.css'), 'utf8');
  assert.ok(!/data-sn-varianti[^{]*::after/.test(css), 'le pagine non disegnano il pallino');
});

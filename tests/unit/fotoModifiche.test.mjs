// #2347 — le modifiche a una foto come dati (src/shared/fotoModifiche.js): rotazione e specchio col ritaglio che li
// segue, regolazioni nei loro limiti, filtro del canvas, storia annulla/ripeti, nome e formato della copia.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'fotoModifiche.js'));
require(join(ROOT, 'src', 'shared', 'fotoDisegno.js'));
const F = globalThis.SN_FOTO_MODIFICHE;
const D = globalThis.SN_FOTO_DISEGNO;

const quasi = (a, b) => Math.abs(a - b) < 1e-3;
const stessoRett = (a, b) => ['x', 'y', 'w', 'h'].every((k) => quasi(a[k], b[k]));

test('lo stato sporco si normalizza: rotazione a passi di 90, regolazioni fra -100 e 100, filtro noto', () => {
  const s = F.normalizza({ rot: -90, luce: 500, contrasto: '-30', filtro: 'boh', ritaglio: { x: 0, y: 0, w: 1, h: 1 } });
  assert.equal(s.rot, 270);
  assert.equal(s.luce, 100);
  assert.equal(s.contrasto, -30);
  assert.equal(s.filtro, 'nessuno');
  assert.equal(s.ritaglio, null, 'l\'immagine intera non è un ritaglio');
  assert.ok(F.eOriginale(F.normalizza(null)));
  assert.ok(!F.eOriginale(s));
});

test('quattro rotazioni nello stesso verso tornano all\'originale, ritaglio compreso', () => {
  let s = F.ritaglia(F.iniziale(), { x: 0.1, y: 0.2, w: 0.3, h: 0.4 });
  const prima = s;
  for (let i = 0; i < 4; i++) s = F.ruota(s, 1);
  assert.ok(F.uguali(s, prima));
  assert.ok(F.uguali(F.ruota(F.ruota(prima, 1), -1), prima), 'avanti e indietro si annullano');
});

test('il ritaglio gira con la foto: l\'angolo in alto a sinistra va in alto a destra ruotando in senso orario', () => {
  const s = F.ruota(F.ritaglia(F.iniziale(), { x: 0, y: 0, w: 0.5, h: 0.25 }), 1);
  assert.equal(s.rot, 90);
  assert.ok(stessoRett(s.ritaglio, { x: 0.75, y: 0, w: 0.25, h: 0.5 }), JSON.stringify(s.ritaglio));
});

test('lo specchio orizzontale ruotato diventa verticale, e il ritaglio si specchia con la foto', () => {
  const s = F.capovolgi(F.ritaglia(F.iniziale(), { x: 0, y: 0, w: 0.5, h: 0.5 }), 'h');
  assert.equal(s.specchioH, true);
  assert.ok(stessoRett(s.ritaglio, { x: 0.5, y: 0, w: 0.5, h: 0.5 }));
  const r = F.ruota(s, 1);
  assert.equal(r.specchioH, false);
  assert.equal(r.specchioV, true);
  assert.ok(F.uguali(F.capovolgi(F.capovolgi(s, 'v'), 'v'), s));
});

test('misure: la foto girata scambia i lati, il ritaglio esce in pixel della sorgente', () => {
  assert.deepEqual(F.misureOrientate(400, 300, F.ruota(F.iniziale(), 1)), { w: 300, h: 400 });
  const s = F.ritaglia(F.iniziale(), { x: 0.5, y: 0.5, w: 0.5, h: 0.5 });
  assert.deepEqual(F.areaRitaglio(400, 300, s), { x: 200, y: 150, w: 200, h: 150 });
});

test('il filtro del canvas compone regolazioni e filtro; lo stato originale non filtra', () => {
  assert.equal(F.filtroCanvas(F.iniziale()), 'none');
  const f = F.filtroCanvas(F.filtra(F.regola(F.regola(F.iniziale(), 'luce', 50), 'saturazione', -100), 'bn'));
  assert.match(f, /brightness\(1\.4\)/);
  assert.match(f, /saturate\(0\)/);
  assert.match(f, /grayscale\(1\)/);
  assert.equal(F.velaturaCalore(F.iniziale()), null);
  assert.match(F.velaturaCalore(F.regola(F.iniziale(), 'calore', 40)).colore, /^rgba\(255/);
  assert.match(F.velaturaCalore(F.regola(F.iniziale(), 'calore', -40)).colore, /^rgba\(40/);
});

test('il riquadro di ritaglio resta dentro la foto, non si rovescia e tiene la proporzione chiesta', () => {
  const r = F.trascinaRitaglio({ x: 0.2, y: 0.2, w: 0.5, h: 0.5 }, 'sposta', 0.9, -0.9);
  assert.ok(stessoRett(r, { x: 0.5, y: 0, w: 0.5, h: 0.5 }));
  const t = F.trascinaRitaglio({ x: 0.2, y: 0.2, w: 0.5, h: 0.5 }, 'o', 0.9, 0);
  assert.ok(t.w >= F.MIN_LATO && t.x + t.w <= 0.7 + 1e-9, JSON.stringify(t));
  // Foto 4:3, proporzione 1:1: in frazioni il quadrato è largo 3/4 dell'alto.
  const q = F.trascinaRitaglio({ x: 0, y: 0, w: 1, h: 1 }, 'se', 0, 0, 1, 4 / 3);
  assert.ok(quasi((q.w * 4) / (q.h * 3), 1), JSON.stringify(q));
});

test('la scritta di un segno vicino al bordo resta dentro la foto; quella di un segno tagliato via non rientra', () => {
  const ctx = { font: '', measureText(t) { return { width: t.length * parseFloat(this.font.slice(4)) * 0.6 }; } };
  const area = { w: 1000, h: 700 };
  const posto = (s) => D.postoTesto(ctx, { testo: 'totale sbagliato', ...s }, (p) => [p[0] * 1000, p[1] * 700], 10, area);
  const dentro = (t) => t.x >= 0 && t.y >= 0 && t.x + t.w <= area.w && t.y + t.h <= area.h;
  for (const [caso, s] of Object.entries({
    'freccia dal margine sinistro': { forma: 'freccia', p: [[0.05, 0.5], [0.3, 0.5]] },
    'freccia dal margine destro': { forma: 'freccia', p: [[0.95, 0.5], [0.7, 0.5]] },
    'freccia dall\'alto': { forma: 'freccia', p: [[0.5, 0.02], [0.5, 0.4]] },
    'riquadro in basso': { forma: 'riquadro', p: [[0.8, 0.8], [0.99, 0.99]] },
    'testo a destra': { forma: 'testo', p: [[0.95, 0.5]] },
    'testo più lungo della foto': { forma: 'testo', testo: 'la rata di dicembre è già stata pagata '.repeat(4), p: [[0.6, 0.9]] },
    'scritta spostata a mano fuori': { forma: 'freccia', q: [0.97, 0.97], p: [[0.5, 0.5], [0.4, 0.4]] },
  })) assert.ok(dentro(posto(s)), `${caso}: ${JSON.stringify(posto(s))}`);
  assert.ok(posto({ forma: 'freccia', p: [[1.6, 0.5], [1.8, 0.5]] }).x > area.w);
});

test('storia: annulla e rifai, un passo uguale non conta, un passo nuovo taglia il rifai', () => {
  let st = F.storia(F.iniziale());
  st = F.aggiungi(st, F.ruota(F.corrente(st), 1));
  st = F.aggiungi(st, F.corrente(st));
  assert.equal(st.passi.length, 2);
  st = F.indietro(st);
  assert.ok(F.eOriginale(F.corrente(st)));
  assert.ok(F.puoAvanti(st));
  st = F.aggiungi(st, F.filtra(F.corrente(st), 'seppia'));
  assert.ok(!F.puoAvanti(st), 'cambiare strada toglie il rifai');
  assert.equal(F.corrente(F.indietro(F.indietro(st))).filtro, 'nessuno');
});

test('la copia: JPEG e WebP restano tali, il resto PNG; il nome viene dalla foto senza caratteri vietati', () => {
  assert.equal(F.tipoUscita('image/jpeg'), 'image/jpeg');
  assert.equal(F.tipoUscita('image/webp'), 'image/webp');
  assert.equal(F.tipoUscita('image/bmp'), 'image/png');
  assert.equal(F.nomeCopia('vacanze/mare.JPG', 'image/jpeg'), 'vacanze mare - modificata.jpg');
  assert.equal(F.nomeCopia('', 'image/png'), 'foto - modificata.png');
});

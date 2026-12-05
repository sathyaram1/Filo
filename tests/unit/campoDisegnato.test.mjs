// Il campo si riconosce dalla sua forma in quello che la scheda disegna (#1124.3): un suo lato o il suo fondo sì;
// un riquadro tutto di un colore, il solo cursore, il testo della pagina sotto un campo trasparente o un motivo
// disegnato sopra che continua oltre il campo no.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { riconoscibile, disegnato, MARGINE } = require('../../src/main/campoDisegnato.js');

// Una cattura di 206×36 col campo a 3 px dal bordo, come la chiede il main.
const CAMPO = { x0: 3, y0: 3, x1: 203, y1: 33 };
function tela(w = 206, h = 36, fondo = [255, 255, 255]) {
  const dati = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) dati.set([...fondo, 255], i * 4);
  return {
    dati, larghezza: w, altezza: h, campo: CAMPO,
    pinta(x0, y0, x1, y1, c) {
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) dati.set([...c, 255], (y * w + x) * 4);
    },
  };
}
const GRIGIO = [118, 118, 118];

test('tutto di un colore, col solo cursore, non è un campo', () => {
  const t = tela();
  assert.equal(riconoscibile(t), false);
  t.pinta(3, 6, 4, 30, [0, 0, 0]);
  assert.equal(riconoscibile(t), false, 'il cursore da solo, anche sul lato del campo');
  // Variazioni minime (sfumature, rumore di compressione) non contano.
  t.pinta(20, 3, 180, 33, [250, 248, 252]);
  assert.equal(riconoscibile(t), false);
});

test('un bordo, la sola linea sotto o il fondo diverso dai dintorni fanno un campo', () => {
  const bordo = tela();
  bordo.pinta(3, 3, 203, 4, GRIGIO);
  bordo.pinta(3, 32, 203, 33, GRIGIO);
  bordo.pinta(3, 3, 4, 33, GRIGIO);
  bordo.pinta(202, 3, 203, 33, GRIGIO);
  assert.equal(riconoscibile(bordo), true);

  const sotto = tela();
  sotto.pinta(3, 31, 203, 33, GRIGIO);
  assert.equal(riconoscibile(sotto), true, 'la sola linea sotto, come nei campi alla Material');

  const fuoco = tela();
  fuoco.pinta(1, 1, 205, 35, [16, 16, 16]);
  fuoco.pinta(3, 3, 203, 33, GRIGIO);
  fuoco.pinta(4, 4, 202, 32, [255, 255, 255]);
  assert.equal(riconoscibile(fuoco), true, 'col contorno del fuoco attorno');

  // Accanto a un pulsante col bordo uguale, attaccato a destra e sopra un fondo grigio: la linea finisce a sinistra.
  const gruppo = tela();
  gruppo.pinta(100, 0, 206, 36, [239, 239, 239]);
  gruppo.pinta(3, 3, 206, 4, GRIGIO);
  gruppo.pinta(3, 32, 206, 33, GRIGIO);
  assert.equal(riconoscibile(gruppo), true, 'in un gruppo col pulsante');

  const fondo = tela();
  fondo.pinta(3, 3, 203, 33, [232, 240, 254]);
  assert.equal(riconoscibile(fondo), true);

  const scuro = tela(206, 36, [32, 33, 36]);
  scuro.pinta(3, 3, 203, 33, [48, 49, 52]);
  for (let x = 12; x < 90; x += 3) scuro.pinta(x, 12, x + 2, 24, [154, 160, 166]);
  assert.equal(riconoscibile(scuro), true, 'tema scuro, fondo appena più chiaro e segnaposto');
});

test('quello che non disegna il campo non lo fa riconoscere', () => {
  // Il testo della pagina sotto un campo trasparente: contrasto, ma nessuna forma di campo.
  const testo = tela();
  for (let x = 8; x < 190; x += 7) testo.pinta(x, 10, x + 4, 26, [34, 34, 34]);
  testo.pinta(8, 24, 190, 26, [34, 34, 34]);
  assert.equal(riconoscibile(testo), false, 'una riga di testo che non copre il lato');

  // Un velo a righe disegnato sopra: ogni riga continua oltre il campo.
  const righe = tela();
  for (let y = 0; y < 36; y += 6) righe.pinta(0, y, 206, y + 3, [216, 216, 216]);
  assert.equal(riconoscibile(righe), false, 'righe orizzontali');
  const colonne = tela();
  for (let x = 0; x < 206; x += 6) colonne.pinta(x, 0, Math.min(206, x + 3), 36, [216, 216, 216]);
  assert.equal(riconoscibile(colonne), false, 'righe verticali');

  // Il solo segnaposto su un fondo uguale ai dintorni: la pagina può scrivere lo stesso testo sopra un campo che
  // non si vede, e i pixel non dicono di chi è.
  const segnaposto = tela(206, 36, [32, 33, 36]);
  for (let x = 12; x < 90; x += 3) segnaposto.pinta(x, 12, x + 2, 24, [154, 160, 166]);
  assert.equal(riconoscibile(segnaposto), false);
});

test('la cattura si chiede intorno al campo, dentro la vista, e il campo si cerca nei pixel veri; una cattura fallita o vuota vale «non si vede»', async () => {
  const chieste = [];
  const img = (w, h, dati) => ({ isEmpty: () => false, getSize: () => ({ width: w, height: h }), toBitmap: () => dati, resize: () => img(w, h, dati) });
  // Schermo a 2×: la linea sotto il campo sta negli ultimi due pixel del campo, non nei dintorni.
  const sottoIlCampo = (r, dove) => {
    const t = tela(r.width * 2, r.height * 2);
    const y1 = (dove - r.y) * 2;
    t.pinta(MARGINE * 2, y1 - 2, (r.width - MARGINE) * 2, y1, GRIGIO);
    return img(r.width, r.height, t.dati);
  };
  const wc = { capturePage: async (r) => { chieste.push(r); return sottoIlCampo(r, 80); } };
  assert.equal(await disegnato(wc, { x: 40, y: 50, width: 200, height: 30 }, { width: 800, height: 600 }), true);
  assert.deepEqual(chieste[0], { x: 40 - MARGINE, y: 50 - MARGINE, width: 200 + 2 * MARGINE, height: 30 + 2 * MARGINE });
  const fuori = { capturePage: async (r) => sottoIlCampo(r, 50 - MARGINE + 1) };
  assert.equal(await disegnato(fuori, { x: 40, y: 50, width: 200, height: 30 }, { width: 800, height: 600 }), false, 'una linea nei dintorni non è il campo');
  await disegnato(wc, { x: 1, y: 590, width: 200, height: 30 }, { width: 800, height: 600 });
  assert.deepEqual(chieste[1], { x: 0, y: 590 - MARGINE, width: 201 + MARGINE, height: 10 + MARGINE });

  assert.equal(await disegnato({ capturePage: async () => { throw new Error('x'); } }, { x: 0, y: 0, width: 10, height: 10 }, { width: 80, height: 60 }), false);
  assert.equal(await disegnato({ capturePage: async () => ({ isEmpty: () => true }) }, { x: 0, y: 0, width: 10, height: 10 }, { width: 80, height: 60 }), false);
});

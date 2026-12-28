// #2120 — l'uscita aspetta ogni congedo fino in fondo: uno che finisce prima richiama app.quit(), e non deve far uscire
// Filo a metà del lavoro degli altri.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';

const { trattieniUscita } = createRequire(import.meta.url)('../../src/main/congedoUscita.js');

function appFinta() {
  const app = new EventEmitter();
  app.uscita = 0;
  app.quit = () => {
    let fermata = false;
    app.emit('before-quit', { preventDefault() { fermata = true; } });
    if (!fermata) app.uscita += 1;
  };
  return app;
}
const promessa = () => { let fine; const p = new Promise((ok, no) => { fine = { ok, no }; }); return { p, ...fine }; };
const calma = () => new Promise((r) => setImmediate(r));

test('chi finisce prima non fa uscire Filo: si esce quando hanno finito tutti, una volta', async () => {
  const app = appFinta();
  const lenta = promessa();
  const svelta = promessa();
  let raccolte = 0;
  trattieniUscita(app, () => { raccolte += 1; return [lenta.p]; });
  trattieniUscita(app, () => [svelta.p]);
  app.quit();
  svelta.ok();
  await calma();
  app.quit();
  assert.equal(app.uscita, 0, 'uscita mentre una attesa era ancora aperta');
  lenta.ok();
  await calma();
  assert.equal(app.uscita, 1);
  assert.equal(raccolte, 1);
});

test('un\'attesa fallita non tiene Filo aperto né taglia le altre; senza niente da aspettare si esce subito', async () => {
  const app = appFinta();
  const rotta = promessa();
  const buona = promessa();
  trattieniUscita(app, () => [null, rotta.p, buona.p]);
  app.quit();
  rotta.no(new Error('x'));
  await calma();
  assert.equal(app.uscita, 0);
  buona.ok();
  await calma();
  assert.equal(app.uscita, 1);

  const libera = appFinta();
  trattieniUscita(libera, () => [null]);
  libera.quit();
  assert.equal(libera.uscita, 1);
});

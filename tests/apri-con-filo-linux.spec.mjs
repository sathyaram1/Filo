// #4487 — il doppio clic su Linux, col sistema vero in una casa finta: Filo non se lo prende da solo, lo prende quando
// l'utente lo sceglie, e lo ridà al programma che c'era. Le stesse righe in Preferenze: tests/apri-con-filo.spec.mjs.
import { test, expect, chiudiApp } from './fixtures/electron.mjs';
import { casa, avvia, registra, doppioClic, manca } from './helpers/casaLinux.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

test.beforeEach(() => { test.skip(!!manca(), manca()); });

async function conFilo(fai, { integrato = false } = {}) {
  const c = casa();
  expect([c.predefinito('image/jpeg'), c.predefinito('text/plain')]).toEqual(['eog.desktop', 'gedit.desktop']);
  if (integrato) c.integra();
  const app = await avvia(c);
  try {
    await registra(app);
    await fai(app, c);
  } finally { await chiudiApp(app); }
}
const MIE = /filo/i;

for (const integrato of [false, true]) {
  const come = integrato ? 'con Filo integrato nel sistema' : 'al primo avvio';
  test(`${come} il doppio clic resta ai programmi di prima; scelto per le foto Filo compare una volta sola, e poi le ridà`, async () => {
    await conFilo(async (app, c) => {
      expect([c.predefinito('image/jpeg'), c.predefinito('text/plain')]).toEqual(['eog.desktop', 'gedit.desktop']);
      expect(c.offerti('image/jpeg').filter((v) => MIE.test(v)), 'Filo in «Apri con»').toHaveLength(1);

      expect((await doppioClic(app, 'scegli', 'foto', true)).ok).toBe(true);
      expect(c.predefinito('image/jpeg')).toMatch(MIE);
      expect(c.predefinito('text/plain'), 'solo i tipi scelti').toBe('gedit.desktop');
      expect(c.offerti('image/jpeg').filter((v) => MIE.test(v))).toHaveLength(1);

      expect((await doppioClic(app, 'scegli', 'testi', true)).ok).toBe(true);
      expect(c.predefinito('application/json')).toMatch(MIE);
      if (integrato) expect(c.offerti('application/json').filter((v) => MIE.test(v))).toHaveLength(1);

      for (const riga of ['foto', 'testi']) expect((await doppioClic(app, 'scegli', riga, false)).ok).toBe(true);
      expect([c.predefinito('image/jpeg'), c.predefinito('application/json')]).toEqual(['eog.desktop', 'gedit.desktop']);
    }, { integrato });
  });
}

test('scelto Filo dal gestore dei file: «rimetti» ridà i file al loro programma, e «Annulla» torna a Filo', async () => {
  await conFilo(async (app, c) => {
    for (const m of ['image/jpeg', 'image/png', 'image/gif', 'text/plain']) c.sh('gio', 'mime', m, 'filo-apri.desktop');
    const r = await doppioClic(app, 'scegli', 'foto', false);
    expect(r).toEqual({ ok: true, frase: 'Le foto tornano al programma di prima.' });
    expect(c.predefinito('image/jpeg')).toBe('eog.desktop');
    // «Testo e codice» è spenta: Filo lì l'ha scelto solo il gestore dei file.
    expect((await doppioClic(app, 'scegli', 'testi', false)).ok).toBe(true);
    expect(c.predefinito('text/plain')).toBe('gedit.desktop');

    expect((await doppioClic(app, 'annulla', 'foto')).ok).toBe(true);
    expect(c.predefinito('image/jpeg')).toBe('filo-apri.desktop');
    // «Apri col suo programma» da un lettore di Filo: il file va al Visore, e non torna qui.
    const foto = join(c.dir, 'nipote.jpg');
    writeFileSync(foto, 'x');
    expect(await doppioClic(app, 'apriFuori', foto)).toBe('');
    await expect.poll(() => c.aperti()).toContain(`eog ${foto}`);
  });
});

test('«apri i txt con Filo» in chat li dà a Filo; senza nominarli, la risposta dice che restano fuori', async () => {
  await conFilo(async (app, c) => {
    const senza = await doppioClic(app, 'daParole', ['testi'], 'scegli');
    expect(senza.frase).toMatch(/^Testo e codice si aprono con Filo, tranne \.txt/);
    expect(c.predefinito('text/plain')).toBe('gedit.desktop');
    const con = await doppioClic(app, 'daParole', ['testi'], 'scegli', ['txt']);
    expect(con.frase).not.toContain('.txt');
    expect(c.predefinito('text/plain')).toMatch(MIE);
    expect(await doppioClic(app, 'daParole', ['testi'], 'rimetti', ['txt'])).toMatchObject({ ok: true, frase: 'I file .txt tornano al programma di prima.' });
    expect([c.predefinito('text/plain'), c.predefinito('text/x-python')]).toEqual(['gedit.desktop', 'filo-codice.desktop']);
  });
});

// #2407 — l'icona vera di un programma nelle righe dei consumi: su Linux si trova nel tema, dal nome della voce del menu.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const I = require(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'main', 'services', 'iconeProgrammi.js'));

test('Linux: la taglia più vicina a quella della riga, poi le altre cartelle; mai fuori dal tema', () => {
  const base = cartellaTemporanea('filo-icone-');
  try {
    const metti = (f, t = 'x') => { mkdirSync(dirname(join(base, f)), { recursive: true }); writeFileSync(join(base, f), t); return join(base, f); };
    const opzioni = { radice: join(base, 'r'), casa: join(base, 'casa') };
    metti('r/usr/share/icons/hicolor/256x256/apps/gimp.png');
    const giusta = metti('r/usr/share/icons/hicolor/48x48/apps/gimp.png');
    const mia = metti('casa/.local/share/icons/hicolor/scalable/apps/nota.svg');
    const vecchia = metti('r/usr/share/pixmaps/xterm.png');
    const intera = metti('opt/app/icona.png');
    metti('r/usr/share/pixmaps/vuota.png', '');
    metti('r/usr/share/pixmaps/enorme.png', 'x'.repeat(600 * 1024));
    metti('r/usr/share/icons/segreto.png');
    assert.equal(I.fileIconaLinux('gimp', opzioni), giusta);
    assert.equal(I.fileIconaLinux('gimp.png', opzioni), giusta);
    assert.equal(I.fileIconaLinux('nota', opzioni), mia);
    assert.equal(I.fileIconaLinux('xterm', opzioni), vecchia);
    assert.equal(I.fileIconaLinux(intera, opzioni), intera);
    for (const n of ['manca', 'vuota', 'enorme', '../../segreto', join(base, 'opt/app/altro.txt')]) assert.equal(I.fileIconaLinux(n, opzioni), null, n);
  } finally { togliCartella(base); }
});

test('Linux: la riga riceve l\'immagine pronta, e senza icona riceve niente', { skip: process.platform !== 'linux' && 'su Windows e Mac l\'icona la dà il sistema' }, async () => {
  const base = cartellaTemporanea('filo-icone-');
  try {
    const f = join(base, 'a.png');
    writeFileSync(f, 'ciao');
    assert.equal(await I.iconaDi(f), `data:image/png;base64,${Buffer.from('ciao').toString('base64')}`);
    assert.equal(await I.iconaDi(join(base, 'manca.png')), '');
    assert.equal(await I.iconaDi(null), '');
  } finally { togliCartella(base); }
});

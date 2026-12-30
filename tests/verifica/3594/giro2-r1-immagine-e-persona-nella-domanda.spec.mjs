// Le ultime due strade per cui le carte del Play Store dicono della rubrica una cosa che il telefono non fa.
import { spawnSync } from 'node:child_process';
import { cpSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { leggiPng } from '../../../scripts/lib/icone-logo.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { ROOT } from './aiuto.mjs';

const leggi = (f) => readFileSync(join(ROOT, f), 'utf8');

test('r1 l\'immagine del riquadro della rubrica è quella che l\'app mostra oggi', () => {
  test.setTimeout(20 * 60_000);
  const casa = cartellaTemporanea('verifica-3594-immagini-');
  try {
    const fuori = /[\\/](build|\.gradle|\.kotlin)$/;
    for (const d of ['android', 'scripts', 'src', 'package.json']) cpSync(join(ROOT, d), join(casa, d), { recursive: true, filter: (f) => !fuori.test(f) });
    const r = spawnSync(process.execPath, ['scripts/android.mjs', 'immagini', 'play'], { cwd: casa, encoding: 'utf8', maxBuffer: 1 << 28 });
    expect(r.status, `${r.stdout}${r.stderr}`.slice(-3000)).toBe(0);
    const nome = 'android/play/immagini/schermata-8.png';
    const [caricata, oggi] = [ROOT, casa].map((d) => leggiPng(readFileSync(join(d, nome))).pixel);
    let diversi = 0;
    for (let i = 0; i < oggi.length; i += 4) if ([0, 1, 2].some((c) => Math.abs(oggi[i + c] - caricata[i + c]) > 40)) diversi += 1;
    // Una riga di testo cambiata sono migliaia di punti; il resto è disegno della macchina.
    expect(diversi).toBeLessThan(300);
  } finally { togliCartella(casa); }
});

test('r1 una persona portata in una domanda parte: i testi non dicono che escono solo quelle chiamate o a cui si scrive', () => {
  // Una riga dei risultati si trascina e ha «Chiedi a Filo», salvo le `soloQui`: una persona non lo è.
  if (!/voce\.soloQui\) null else CosaTrascinabile/.test(leggi('android/app/src/main/kotlin/red/filo/app/aree/ricerca/MenuDelleRighe.kt'))) return;
  expect.soft(leggi('android/play/permessi.md')).not.toMatch(/When the user calls or writes to a person with Filo, that person's name and number stay(?:(?!question about|adds? (?:a|that) person)[^\n])*Nothing else from the address book leaves the phone/);
  expect.soft(leggi('transparency/privacy-completa.md')).not.toMatch(/Escono solo il nome e il numero di chi chiami, o a cui scrivi, con Filo: restano/);
});

// #2407 giro 1 — la riga col tasto «Chiudi» nomina il programma che si chiude davvero. Logica pura, senza aprire Filo.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { test, expect } from '@playwright/test';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const S = require('../../../src/main/services/batteriaSistema.js');

test('r1 un processo lanciato da Filo non dà una riga «Filo» che si può chiudere', () => {
  const app = { chiave: 'filo', nome: 'Filo', chiudi: 'Filo' };
  const filo = { pid: 100, padre: 1, nome: 'Filo', cpuS: 50, gpuS: 0, memoriaMB: 200, nato: 1000, app };
  const figlio = (cpuS) => ({ pid: 200, padre: 100, nome: 'powershell', cpuS, gpuS: 0, memoriaMB: 90, nato: 500_000, app: null });
  const r = S.programmi({ ora: 1_000_000, processi: [filo, figlio(1)] }, { ora: 1_010_000, processi: [filo, figlio(9)] },
    { nuclei: 4, escludi: new Set([100]) });
  expect(r.programmi.filter((p) => p.chiudi).map((p) => p.nome)).toEqual([]);
});

test('r2 su Linux un collegamento che passa da un altro programma non gli cambia nome', () => {
  const casa = cartellaTemporanea('filo-2407-');
  const scrivi = (d, nome, righe) => { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, nome), `[Desktop Entry]\nType=Application\n${righe.join('\n')}\n`); };
  const sistema = path.join(casa, 'radice', 'usr', 'share', 'applications');
  const mie = path.join(casa, 'utente', '.local', 'share', 'applications');
  scrivi(sistema, 'google-chrome.desktop', ['Name=Google Chrome', 'Exec=/opt/google/chrome/google-chrome %U']);
  scrivi(sistema, 'steam.desktop', ['Name=Steam', 'Exec=/usr/bin/steam %U']);
  scrivi(mie, 'chrome-musica.desktop', ['Name=YouTube Music', 'Exec=/opt/google/chrome/google-chrome --profile-directory=Default --app-id=cinhimbnkkaeohfgghhklpknlkffjgod']);
  scrivi(mie, 'Dota 2.desktop', ['Name=Dota 2', 'Exec=steam steam://rungameid/570']);
  const v = S.vociDesktop(path.join(casa, 'radice'), path.join(casa, 'utente'));
  expect({ chrome: v.perNome.get('google-chrome'), steam: v.perNome.get('steam') }).toEqual({ chrome: 'Google Chrome', steam: 'Steam' });
});

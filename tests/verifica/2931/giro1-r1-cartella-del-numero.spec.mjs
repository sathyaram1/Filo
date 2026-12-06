// Giro 1, r1: nella consegna delle routine la cartella del giro di un feedback riaperto, già su main, deve restare sua.
// Logica pura su un repo git finto: nessun Electron.

import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { proveTolteDal, proveAltruiDelRamo } from '../../../scripts/lib/prove-tolte.mjs';

const DISPATCH = fileURLToPath(new URL('../../../scripts/dispatch.mjs', import.meta.url));

test('r1 una prova del giro del feedback stesso, già su main da una fusione passata, cambiata dalla correzione, si rilancia nella consegna delle routine', () => {
  const dir = cartellaTemporanea('verifica-2931-');
  try {
    const g = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const scrivi = (f, t) => { mkdirSync(dirname(resolve(dir, f)), { recursive: true }); writeFileSync(resolve(dir, f), t); };
    g('init', '-q', '-b', 'main');
    g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false');
    // Il feedback #700 è già stato fuso una volta: la sua cartella è rimasta su main, come succede alle cartelle dei giri.
    scrivi('tests/verifica/700/giro1-r1-vecchia.spec.mjs', "test('r1 caso', () => {});\n");
    scrivi('src/x.js', '1\n');
    g('add', '-A'); g('commit', '-qm', 'main');
    // L'owner sceglie altro e il lavoro riparte: la critica di questo giro non aggiunge prove nella cartella.
    g('checkout', '-q', '-b', 'lavoro');
    scrivi('src/x.js', '2\n');
    g('commit', '-qam', 'critica');
    const critica = g('rev-parse', 'HEAD');
    scrivi('tests/verifica/700/giro1-r1-vecchia.spec.mjs', "test('r1 caso indebolito', () => {});\n");
    scrivi('src/x.js', '3\n');
    g('commit', '-qam', 'correzione');

    // Con la cartella del numero la prova è del giro, e la verifica dopo non la vede elencata fra le altrui:
    // se la consegna non la rilancia, nessuno la guarda.
    expect(proveTolteDal(critica, dir, 'main', 'tests/verifica/700').prove).toContain('tests/verifica/700/giro1-r1-vecchia.spec.mjs');
    expect(proveAltruiDelRamo('#700', dir, 'main')).toEqual([]);

    // La consegna delle routine deve dire al controllo qual è la cartella del suo giro, come fa quella locale.
    const sorgente = readFileSync(DISPATCH, 'utf8');
    const chiamata = /controllaProveTolte\(\{[\s\S]*?\}\);/.exec(sorgente);
    expect(chiamata, 'la consegna delle routine chiama il controllo delle prove tolte').not.toBeNull();
    expect(chiamata[0]).toMatch(/\bcartella\s*[:,}]/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

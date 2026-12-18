// Verifica #1139.1 giro 2: nella pubblicazione ogni condizione che legge l'esito di un passo trova quel passo nel suo
// lavoro. Un passo che non c'è vale vuoto, e il passo che lo chiede viene saltato senza errore. Vale per l'automazione
// attiva e per la copia in attesa: la prima è quella che gira dopo la fusione.
import { test, expect } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const yaml = createRequire(join(ROOT, 'package.json'))('js-yaml');
const COPIE = ['.github/workflows/release.yml', 'routines/automazioni/release.yml'].filter((p) => existsSync(join(ROOT, p)));

function passiSaltati(percorso) {
  const wf = yaml.load(readFileSync(join(ROOT, percorso), 'utf8'));
  const orfani = [];
  for (const [lavoro, job] of Object.entries(wf.jobs || {})) {
    const ids = new Set((job.steps || []).map((s) => s.id).filter(Boolean));
    for (const passo of job.steps || []) {
      for (const m of JSON.stringify(passo).matchAll(/\bsteps\.([A-Za-z_][\w-]*)/g)) {
        if (!ids.has(m[1])) orfani.push(`${lavoro} · «${passo.name}» legge steps.${m[1]}, che in quel lavoro non c'è`);
      }
    }
  }
  return [...new Set(orfani)];
}

for (const percorso of COPIE) {
  test(`r1 ${percorso}: nessun passo della pubblicazione dipende da un passo che il suo lavoro non ha`, () => {
    expect(passiSaltati(percorso), 'questi passi verrebbero saltati a ogni pubblicazione, in silenzio').toEqual([]);
  });
}

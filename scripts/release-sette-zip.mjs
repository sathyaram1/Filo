// Conserva il 7-Zip costruito da .github/workflows/sette-zip.yml nel ramo `filo-7-zip` e ne dice l'indirizzo. Lo installa
// npm da lì, all'indirizzo del commit: non si sposta, e l'impronta nel lock lo tiene fermo. Uso: <file .tgz>

import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { commitSuRamo, github } from './lib/commitGithub.mjs';

const RAMO = 'filo-7-zip';
const repo = process.env.GITHUB_REPOSITORY;
const gh = github({ token: process.env.GH_TOKEN, repo });
const nome = basename(process.argv[2]);
if (!/^filo-7-zip-\d\d\.\d\d-r\d+\.tgz$/.test(nome)) throw new Error(`nome inatteso: ${nome}`);

const punta = (await gh('GET', `/git/ref/heads/${RAMO}`))?.object.sha || null;
const byte = readFileSync(process.argv[2]);
// Una versione già conservata non si riscrive: il lock di qualcuno la punta. Ma quel ramo lo può scrivere chiunque lavori
// nel repo: se i byte non sono quelli appena costruiti, darne l'indirizzo porterebbe in Filo un file di altri.
const ce = punta && (await gh('GET', `/contents/${nome}?ref=${punta}`));
if (ce && ce.sha !== createHash('sha1').update(`blob ${byte.length}\0`).update(byte).digest('hex')) {
  throw new Error(`${nome} c'è già nel ramo ${RAMO}, con byte diversi da quelli appena costruiti: guardare chi l'ha scritto (commit ${punta}), e alzare RICETTA in scripts/7-zip/costruisci.sh`);
}
const commit = ce ? punta : await commitSuRamo(gh, {
  ramo: RAMO, genitore: punta, file: { [nome]: byte },
  messaggio: `${nome}\n\nCostruito dalla corsa ${process.env.GITHUB_RUN_ID} sul commit ${process.env.GITHUB_SHA}, con scripts/7-zip.`,
});
const url = `https://raw.githubusercontent.com/${repo}/${commit}/${nome}`;
console.log(ce ? `già conservato: ${url}` : `conservato: ${url}`);
appendFileSync(process.env.GITHUB_OUTPUT, `url=${url}\n`);

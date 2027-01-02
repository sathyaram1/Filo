// Conserva il 7-Zip costruito da .github/workflows/sette-zip.yml nel ramo `filo-7-zip` e ne dice l'indirizzo. Lo installa
// npm da lì, all'indirizzo del commit: non si sposta, e l'impronta nel lock lo tiene fermo. Uso: <file .tgz>

import { appendFileSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { commitSuRamo, github } from './lib/commitGithub.mjs';

const RAMO = 'filo-7-zip';
const repo = process.env.GITHUB_REPOSITORY;
const gh = github({ token: process.env.GH_TOKEN, repo });
const nome = basename(process.argv[2]);
if (!/^filo-7-zip-\d\d\.\d\d-r\d+\.tgz$/.test(nome)) throw new Error(`nome inatteso: ${nome}`);

const punta = (await gh('GET', `/git/ref/heads/${RAMO}`))?.object.sha || null;
// Una versione già conservata non si riscrive: il lock di qualcuno la punta.
const ce = punta && (await gh('GET', `/contents/${nome}?ref=${punta}`));
const commit = ce ? punta : await commitSuRamo(gh, {
  ramo: RAMO, genitore: punta, file: { [nome]: readFileSync(process.argv[2]) },
  messaggio: `${nome}\n\nCostruito dalla corsa ${process.env.GITHUB_RUN_ID} sul commit ${process.env.GITHUB_SHA}, con scripts/7-zip.`,
});
const url = `https://raw.githubusercontent.com/${repo}/${commit}/${nome}`;
console.log(ce ? `già conservato: ${url}` : `conservato: ${url}`);
appendFileSync(process.env.GITHUB_OUTPUT, `url=${url}\n`);

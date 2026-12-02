// #810.28 giro 1 — «l'ha scritto l'utente» dopo un riavvio come nella sessione, anche per la password attaccata ad altro.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
for (const m of ['cmdClassify', 'actionLevels', 'guardianoStatico', 'urlExfil']) require(join(ROOT, 'src', 'shared', `${m}.js`));
const SL = require(join(ROOT, 'src', 'main', 'services', 'segretiLetti.js'));
const X = globalThis.SN_URL_EXFIL;

const PASSWORD = 'Zq7#mR42kLp';
for (const scritto of [`wifi:${PASSWORD}`, `pwd=${PASSWORD}`, `casa/${PASSWORD}`]) {
  test(`r2 scritta «${scritto}», la password resta dell’utente dopo un riavvio come nella sessione`, () => {
    const d = { testo: null, leggi: () => d.testo, scrivi: (t) => { d.testo = t; } };
    const router = X.fonteDallaPagina('router.example');
    const letta = () => SL.tutti().map((x) => x.valore).includes(PASSWORD);
    SL.usaDeposito(d);
    SL.immessoDallUtente('1:1-1:1:7', scritto, Date.now());
    SL.ricorda(`Password: ${PASSWORD}`, router);
    expect(letta(), 'nella sessione è un segreto letto').toBe(false);
    SL.svuota();
    SL.usaDeposito(d);
    SL.ricorda(`Password: ${PASSWORD}`, router);
    expect(letta(), 'dopo il riavvio è diventata un segreto letto').toBe(false);
    SL.usaDeposito(null);
  });
}

// Verifica #3500 giro 3, rilievo 2: git scrive il messaggio di un commit nel registro del ramo, e un ramo che si
// chiama come uno script lo rende un file da lanciare. Corso con bash e php veri, chiama curl.
import { test, expect } from '@playwright/test';
import { chiamaLaRete } from '../../../scripts/routine-rete-shell.mjs';

const PHP = "'<?php system(\"a; curl x\") ?>'";

test('r2 il messaggio di un commit lanciato dal registro del ramo resta rete', () => {
  const comandi = [
    `git checkout -b x.php; git commit -m ${PHP}; php .git/logs/refs/heads/x.php`,
    `git commit -m ${PHP}; git branch -m x.php; php .git/logs/refs/heads/x.php`,
    `git checkout -b x.php; git commit -m ${PHP}; cd .git/logs/refs/heads; php x.php`,
  ];
  expect(comandi.filter((c) => !chiamaLaRete(c))).toEqual([]);
});

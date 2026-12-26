// Verifica #3461, giro 4: su Linux una cartella Library nella casa non avvia niente, ma conta come porta d'ingresso.
import { test, expect } from '@playwright/test';
import { linux, costo } from './banco.mjs';

test('r3 su Linux copiare i file di una cartella nella casa senza sostituire niente resta un clic', () => {
  const casa = linux('/home/anna');
  expect(['cp -n foto/* ~', 'mv -n foto/* ~', 'gunzip *.gz', 'unzip a.zip -d ~/Library'].filter((c) => costo(c, casa) >= 4)).toEqual([]);
});

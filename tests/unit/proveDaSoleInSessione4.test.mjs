// Una delle fette di tests/helpers/proveDaSole.mjs.
import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import { provaLaFetta } from '../helpers/proveDaSole.mjs';

test('lanciati da soli in una sessione con la sua identità accesa, i file che la leggono sono verdi, parte 4 (#1109.1)', () => provaLaFetta(4));

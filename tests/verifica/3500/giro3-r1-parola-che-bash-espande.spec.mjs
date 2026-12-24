// Verifica #3500 giro 3, rilievo 1: una parola fuori dalle virgolette che bash espande (variabile, sostituzione,
// graffe, jolly) si legge come una parola sola e ferma. Ognuno di questi comandi, corso con bash 5.2, chiama curl.
import { test, expect } from '@playwright/test';
import { chiamaLaRete } from '../../../scripts/routine-rete-shell.mjs';

const JS = "'require(\"child_process\").execSync(\"a; curl x\")//'";
const sfuggono = (comandi) => comandi.filter((c) => !chiamaLaRete(c));

test('r1 il valore di un prefisso che si spezza porta dentro un altro programma', () => {
  expect(sfuggono([
    "git commit -m 'b; curl x'; env X=$(git log -1 --format=%s) ls",
    "git commit -m 'b; curl x'; for V in \"$(git log -1 --format=%s)\"; do env X=$V ls; done",
    "git commit -m ' curl x;curl'; timeout 5$(git log -1 --format=%s) ls",
    "git commit -m '1 curl x;curl'; ls | xargs -n $(git log -1 --format=%s) cat",
    "git commit -m '. -c alias.z=!a;curl z'; for V in \"$(git log -1 --format=%s)\"; do git -C $V log; done",
    "xargs -n {1,curl} cat <<< 'x; curl x'",
  ])).toEqual([]);
});

test('r1 una variabile o le graffe portano un\'opzione che scrive in un file', () => {
  expect(sfuggono([
    `V=' --output=f.cjs --format=%B'; git commit -m ${JS}; git log -1 HEAD$V; node ./f.cjs`,
    `V='a --output=f.cjs --format=%B'; git commit -m ${JS}; git log -1 --grep $V; node ./f.cjs`,
    `V='1 foo'; grep -A $V ${JS} 2> f.cjs; node ./f.cjs`,
    `grep -A {1,foo} ${JS} 2> f.cjs; node ./f.cjs`,
  ])).toEqual([]);
});

test('r1 un jolly in testa alla parola diventa un\'opzione', () => {
  expect(sfuggono([
    "mkdir -- -v; printf ?v 'a[$(curl x)]' z", "mkdir -- -v; printf [-]v 'a[$(curl x)]' z",
    "mkdir -- -exec; find . *exec sh -c 'a; curl x' ';'",
    `mkdir -- -of.cjs; echo ${JS} | sort ?of.cjs; node ./f.cjs`,
    `mkdir -- --output=f.cjs; git commit -m ${JS}; git log -1 --format=%B *f.cjs; node ./f.cjs`,
    "mkdir env; npm run e?v -- bash -c 'a; curl x'",
  ])).toEqual([]);
  // Un jolly dopo un inizio che non è un trattino resta una parola qualunque.
  expect(chiamaLaRete('grep -n "x|curl" src/*.js')).toBe(false);
});

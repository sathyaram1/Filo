// #2986 giro 1 — in cmd `^"` fuori dalle virgolette è un carattere, e %…% si espande prima che cmd guardi le virgolette:
// in tutti e due i casi le virgolette che il classificatore accoppia non sono quelle di cmd, e | & tornano separatori.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/cmdClassify.js');
const C = globalThis.SN_CMD_CLASSIFY;
const CMD = { shell: 'cmd', cwd: 'C:\\Users\\u', home: 'C:\\Users\\u', win: true, maiuscole: true };

test('r1 un apice doppio dopo il caret non apre una stringa: il comando attaccato chiede «conferma»', () => {
  for (const cmd of [
    'findstr a^" f.txt|rd /s /q C:\\Users\\u&echo "',
    'type f.txt^"|del x&echo "',
  ]) {
    expect(C.classify(cmd, CMD), cmd).toBeGreaterThanOrEqual(3);
    // Senza shell nota valgono le regole di tutte le shell, cmd compresa.
    expect(C.classify(cmd, undefined), `${cmd} senza shell`).toBeGreaterThanOrEqual(3);
  }
});

test('r1 una variabile di cmd prima delle virgolette può portare un apice: il tubo dopo non è testo sicuro', () => {
  for (const cmd of [
    'findstr %x% "a|del y" f.txt',
    'findstr x f.txt %PATH:~0,1%"|del y&rem "',
  ]) {
    expect(C.classify(cmd, CMD), cmd).toBeGreaterThanOrEqual(3);
  }
});

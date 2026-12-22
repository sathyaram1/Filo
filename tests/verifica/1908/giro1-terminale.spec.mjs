// Verifica #1908 giro 1, porte chiuse: il riquadro dei comandi del terminale segue lo schema per tipo: parole col verbo e il dato
// (mai le stesse due parole per ogni comando), la cartella solo coi percorsi relativi, il comando dietro «mostra il
// comando», e per una cancellazione i fatti del file come per «cancella per sempre» dalla chat.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const esegui = (app, comando) => app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, {}), { type: 'ESEGUI_COMANDO', comando });
const titolo = (r) => r.titolo.map((x) => (typeof x === 'string' ? x : x.dato)).join('');

test.skip(process.platform === 'win32', 'comandi della shell di Linux e Mac');

test('un comando da amministratore fa scrivere «esegui da amministratore», non «esegui comando»', async ({ app }) => {
  const r = await esegui(app, 'sudo -n true');
  expect(r.needsConfirm).toBe(3);
  expect(r.riquadro.parole, titolo(r.riquadro)).toBe('esegui da amministratore');
});

test('scrivere in authorized_keys fa scrivere il file, e la cartella di lavoro non compare per un percorso assoluto', async ({ app }) => {
  const r = await esegui(app, `echo ssh-ed25519 AAAAprova >> ${join(homedir(), '.ssh', 'authorized_keys')}`);
  expect(r.needsConfirm).toBe(3);
  expect(r.riquadro.parole, titolo(r.riquadro)).toBe('scrivi authorized_keys');
  expect(r.riquadro.cartella, 'il comando non usa percorsi relativi').toBeUndefined();
});

test('cancellare un file con un comando: i fatti dal disco e il comando dietro «mostra il comando»', async ({ app }) => {
  const dir = cartellaInCasa('filo-ver1908-rm-');
  const file = join(dir, 'Deck - Imoti.txt');
  writeFileSync(file, 'x'.repeat(2048));
  const r = await esegui(app, `rm "${file}"`);
  expect(r.needsConfirm).toBe(3);
  expect(titolo(r.riquadro)).toBe('Cancellare per sempre «Deck - Imoti.txt» con un comando?');
  expect(r.riquadro.fatti, 'la dimensione su una riga sua, come per la cancellazione dalla chat').toContain('2 KB');
  expect(r.riquadro.comandoAperto, 'la riga tecnica sta dietro «mostra il comando»').not.toBe(true);
});

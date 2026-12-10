// #3098 giro 1, rilievo 1: una voce dei rossi noti che nomina uno spec vero senza «tests/» davanti deve dire che è la
// forma a essere sbagliata, non che lo spec non esiste più (e non deve consigliare di togliere la voce).
import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { erroriDelleVoci } from '../../../scripts/lib/rossi-noti.mjs';

const ROOT = resolve(import.meta.dirname, '../../..');
const esiste = (nome) => existsSync(resolve(ROOT, `${nome}.spec.mjs`));
const MOTIVO = 'rossa solo sul PC lento: il passaggio intermedio dura meno dell\'attesa della prova';
const vuoto = () => ({ specs: [], specsMotivi: [], contenitore: { specs: [] } });

for (const [dove, voce] of [
  ['specs, voce intera', { spec: 'filo-attesa', perche: MOTIVO, feedback: '#1678' }],
  ['specs, voce intera col nome del file', { spec: 'filo-attesa.spec.mjs', perche: MOTIVO, feedback: '#1678' }],
  ['contenitore, voce intera', { spec: 'filo-attesa', caso: 'A — il filo, la trama, un nodo per due strumenti insieme, poi il gomitolo che si srotola', perche: MOTIVO, feedback: '#1678' }],
]) {
  test(`r1 ${dove}: uno spec che c'è, scritto senza la cartella, dice che è la forma`, () => {
    expect(esiste('tests/filo-attesa')).toBe(true);
    const j = vuoto();
    if (dove.startsWith('contenitore')) j.contenitore.specs.push(voce); else j.specs.push(voce);
    const errori = erroriDelleVoci(j, { esiste });
    expect(errori.length).toBeGreaterThan(0);
    for (const e of errori) {
      expect(e).not.toMatch(/non esiste/);
      expect(e).not.toMatch(/togli la voce/);
    }
    expect(errori.join('\n')).toMatch(/tests\//);
  });
}

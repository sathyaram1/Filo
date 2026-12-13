// #3165 giro 1: il sotto-agente in primo piano lanciato per aspettare si riconosce dalle parole della descrizione;
// in italiano «attesa» gli sfugge, mentre «aspetto», «attendibile», «attende» fermano letture e lanci di worker.
import { test, expect } from '@playwright/test';
import { decidiAttesa } from '../../../scripts/lib/attesa-in-primo-piano.mjs';

const agente = (tool_input) => decidiAttesa({ tool_name: 'Agent', tool_input });
const negata = (r) => !!(r && r.hookSpecificOutput && r.hookSpecificOutput.permissionDecision === 'deny');

test('r1 un sotto-agente descritto come attesa, in italiano, viene rifiutato come quello in inglese', () => {
  expect(negata(agente({ description: 'Wait for finish:check', prompt: 'x' }))).toBe(true);
  for (const description of ['Attesa di finish:check', 'Attesa e conta dei rossi', 'In attesa dei controlli']) {
    expect(negata(agente({ description, prompt: 'Controlla quando finisce e dimmi i rossi.' })), description).toBe(true);
  }
});

test('r1 una lettura o il lancio di un worker con «aspetto», «attendibile», «attende» nella descrizione passa', () => {
  const casi = [
    { subagent_type: 'lettore', description: 'Controlla aspetto del tema scuro', prompt: 'Leggi i CSS della pagina.' },
    { subagent_type: 'lettore', description: 'Verifica attendibilità delle stime', prompt: 'Leggi le stime.' },
    { subagent_type: 'routine-worker', description: 'Worker: il timer attende troppo',
      prompt: 'Dichiarati routine, lancia node scripts/dispatch.mjs --ticket abc, diventa il ruolo.' },
  ];
  for (const ti of casi) expect(negata(agente(ti)), ti.description).toBe(false);
});

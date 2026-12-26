// Verifica #4058, giro 1, r4: il server ha cambiato la frase con cui spiega una fusione fermata dai controlli di
// sicurezza; la Gestione la riconosce dalla forma e deve continuare a mostrarla al posto della frase generica.
import { createRequire } from 'node:module';
import { test, expect } from '@playwright/test';

const require = createRequire(import.meta.url);

// Il testo che il server scrive oggi sulla pratica, com'è uscito dalla sua funzione.
const NOTA = [
  'Verifica e controllo di sicurezza sono passati. I controlli deterministici del cancello (L5) hanno fermato la fusione del commit abcdef123456:',
  '- Tocca un file delle guardie',
  'Scattano su quello che il diff tocca, non su un’intenzione: la domanda è se queste modifiche servono a quello che il feedback chiedeva. Il controllo di sicurezza il feedback non l’ha visto.',
  'La richiesta di fusione NON si è aperta: vedi i log del server.',
].join('\n');

test('r4 una fusione fermata senza richiesta aperta mostra il motivo scritto dal server', () => {
  for (const m of ['feedbackStatus', 'feedbackThread', 'mergeApprovals', 'manageReview']) require(`../../../src/shared/${m}.js`);
  const fb = {
    status: 'design',
    statusReason: 'l5',
    notes: `Report.\n\n--- Aggiornamento dell'agente del 26/12/26, 14:00 ---\n${NOTA}`,
  };
  const quadro = globalThis.SN_MANAGE_REVIEW.livelloL5(fb, { fusioni: { pending: [], failed: [] }, fusioniLette: true });
  expect(quadro.pannello.testo).toBe(NOTA);
});

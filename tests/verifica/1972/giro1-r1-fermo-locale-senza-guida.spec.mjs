// Verifica #1972, giro 1, rilievo 1: quando una verifica in locale ferma il lavoro, le scelte che l'owner legge portano
// anche la guida coi link, come la domanda in Gestione.
import { test, expect } from '@playwright/test';
import { criticaDelFermo } from '../../../scripts/lib/domande-locali.mjs';

const LINK = 'https://github.com/sathyaram1/Filo/settings/secrets/actions';

test('r1 le scelte di un fermo locale portano i passi dell\'owner coi link', () => {
  const testo = criticaDelFermo([{
    level: 3, sede: 'i', ask: true, text: 'Il segreto manca: lo mette lei o si spegne la funzione?',
    domanda: {
      titolo: 'Mettere il segreto', priorita: 'importante',
      opzioni: [
        { testo: 'Metterlo', pro: 'La funzione parte.', contro: 'Serve un passo suo.', azione: { tipo: 'riprendi', feedbackId: 'LAVORO' } },
        { testo: 'Spegnerla', pro: 'Niente da fare.', contro: 'La funzione non c\'è.', azione: { tipo: 'riprendi', feedbackId: 'LAVORO' } },
      ],
      consiglio: { opzione: 0, perche: 'Due clic.' },
      passi: [{ testo: 'Apra la pagina dei segreti.', link: LINK, opzione: 0 }],
    },
  }]);
  expect(testo).toContain('Metterlo');
  expect(testo).toContain('Apra la pagina dei segreti.');
  expect(testo).toContain(LINK);
});

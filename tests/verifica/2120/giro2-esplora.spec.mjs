// #2120, giro 2: esplorazione.
import { test } from '@playwright/test';
import { avvia, vive, carte, U, calma } from './banco.mjs';

test('sonde', async () => {
  // Come in produzione oggi: nessuna àncora.
  {
    const { u } = await avvia({ ancorate: [], ritirate: ['0.3.12'] });
    console.log('SENZA ANCORE', u.scaricate, vive());
  }
  {
    const { u } = await avvia({ ritirate: ['0.3.12'] });
    console.log('CON ANCORE', u.scaricate, vive());
  }
  // «Installa» premuto dopo un ritiro che nessun controllo ha ancora letto.
  for (const piattaforma of ['win32', 'linux']) {
    const { u, mondo, ricordo } = await avvia({ piattaforma, automatici: false });
    mondo.ritirate = ['0.3.12'];
    const r = await U.installaAggiornamento();
    await calma();
    console.log('INSTALLA VECCHIA', piattaforma, r, u.scaricate, vive(), carte[0].text, ricordo()?.versione);
    console.log('  riavvia', await U.riavviaEAggiorna(), vive());
    console.log('  dopo', await U.installaAggiornamento(), u.scaricate, vive());
    await u.giro();
    console.log('  giro', u.scaricate, vive());
  }
  // Mac, con la sostituta.
  {
    const { u } = await avvia({ piattaforma: 'darwin', ritirate: ['0.3.12'], firmaRifiutata: true });
    console.log('MAC', u.scaricate, vive(), carte.map((c) => c.text));
  }
  // Rimessa mentre la sostituta è pronta; ritirata anche la sostituta.
  {
    const { u, mondo } = await avvia({ ritirate: ['0.3.12'] });
    mondo.ritirate = []; await u.giro();
    console.log('RIMESSA', u.scaricate, vive());
    mondo.ritirate = ['0.3.12', '0.3.11']; await u.giro();
    console.log('TUTTE', u.scaricate, vive());
    console.log('  chat', await U.aggiornaDaChat(), await U.statoAggiornamento());
  }
  // Riavvia e aggiorna su una ritirata, poi la sostituta nello stesso posto senza aspettare il giro?
  {
    const { u, mondo } = await avvia({});
    mondo.ritirate = ['0.3.12'];
    console.log('RIAVVIA', await U.riavviaEAggiorna(), vive());
    console.log('  chat', await U.aggiornaDaChat(), u.scaricate, vive());
  }
});

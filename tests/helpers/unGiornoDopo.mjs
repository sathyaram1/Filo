// La carta «Riavvia e aggiorna» compare solo se in 24 ore il momento di aggiornarsi da solo non è arrivato (#4296):
// con l'aggiornatore finto in `globalThis.__prova`, l'orologio va avanti di un giorno e il giro guarda.
export const unGiornoDopo = (app) => app.evaluate(async () => {
  const { registro } = globalThis.__prova;
  registro.ora += 24 * 3600 * 1000;
  await registro.giro();
});

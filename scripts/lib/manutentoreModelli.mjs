// `npm run manutentore -- modelli …` (#3180): il manutentore cambia i modelli predefiniti, li riporta a prima e legge il
// registro dei cambi. Le regole (campi ammessi, politica, misura) le tiene il server; qui solo la riga di comando.
// Prove: tests/unit/manutentoreModelli.test.mjs.

export const USO_MODELLI = `  modelli [registro [<campo>]] | modelli cambia <campo> - | modelli annulla <campo> "<perché>"
                                           (campo: models.<funzione>, profiloLeggero.<funzione>, modelRegistry.<nome>;
                                           cambia vuole da stdin { valore, motivo, misura: { casi, qualita, attesaMs,
                                           costoMilleUsiUsd } }, ognuno { prima, dopo }; la voce nuova del registro senza misura,
                                           { model, reasoning?, sort? }, col nome che le dà il modello; l'etichetta
                                           la scrive l'owner)`;

const mostra = (v) => (v === null || v === undefined ? 'niente' : typeof v === 'string' ? `«${v}»` : JSON.stringify(v));

/** Le righe del registro dei cambi, dalla più nuova. PURA. */
export function righeRegistroModelli(x) {
  const righe = (x && Array.isArray(x.righe) ? x.righe : []).map((r) => {
    const quando = Number.isFinite(r.atMs) && r.atMs > 0 ? new Date(r.atMs).toISOString().slice(0, 16).replace('T', ' ') : '-';
    const m = r.misura;
    const numeri = m ? ` [${m.casi} casi; qualità ${m.qualita.prima}→${m.qualita.dopo}%; attesa ${m.attesaMs.prima}→${m.attesaMs.dopo} ms; costo ${m.costoMilleUsiUsd.prima}→${m.costoMilleUsiUsd.dopo} $/1000]` : '';
    if (r.valoriNonFidati) return `${quando}  ${r.tipo === 'annullo' ? 'annullo' : 'cambio'} di ${r.chi} da un biglietto ritirato: nomi e valori non mostrati${numeri}`;
    return `${quando}  ${r.campo}  ${r.tipo === 'annullo' ? 'annullo' : 'cambio'} di ${r.chi}: ${mostra(r.prima)} → ${mostra(r.dopo)}${numeri}  ${r.motivo || ''}`.trimEnd();
  });
  return righe.length ? righe : ['Nessun cambio nel registro.'];
}

/** I dati di `modelli cambia` letti da stdin: { dati } o { errore }. PURA. */
export function datiCambio(campo, testo) {
  if (!campo || campo === '-') return { errore: 'modelli cambia <campo> - (il campo: models.<funzione>, profiloLeggero.<funzione> o modelRegistry.<nome>)' };
  let j;
  try { j = JSON.parse(String(testo || '')); } catch (e) { return { errore: `stdin non è JSON: ${e.message}` }; }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return { errore: 'stdin è un oggetto { valore, motivo, misura }' };
  return { dati: Object.assign({}, j, { campo }) };
}

/** Il sottocomando intero: { chiama, cred, stdin, esito } li passa lo script del manutentore. */
export async function comandoModelli(argv, { chiama, cred, stdin, esito }) {
  const [, sotto, campo] = argv;
  if (!sotto || sotto === 'registro') {
    const r = await chiama(cred, 'modelli.registro', campo ? { campo } : {});
    return esito(r, (x) => righeRegistroModelli(x).join('\n'));
  }
  if (sotto === 'cambia') {
    const d = datiCambio(campo, await stdin());
    if (d.errore) { console.error(`RIFIUTATO: ${d.errore}. Non ho scritto niente.`); return 1; }
    const r = await chiama(cred, 'modelli.cambia', d.dati);
    return esito(r, (x) => `${x.campo}: ${mostra(x.prima)} → ${mostra(x.dopo)}. L'avviso all'owner è nel recap; per tornare indietro: modelli annulla ${x.campo} "<perché>".`);
  }
  if (sotto === 'annulla') {
    const motivo = argv.slice(3).filter((a) => !String(a).startsWith('--')).join(' ').trim();
    if (!campo || !motivo) { console.error('RIFIUTATO: modelli annulla <campo> "<perché, coi numeri dell\'uso vero>". Non ho scritto niente.'); return 1; }
    const r = await chiama(cred, 'modelli.annulla', { campo, motivo });
    return esito(r, (x) => `${x.campo} è tornato a ${mostra(x.dopo)} (era ${mostra(x.prima)}). L'avviso all'owner è nel recap.`);
  }
  console.error(`RIFIUTATO: modelli ${sotto}: si usa così\n${USO_MODELLI}`);
  return 1;
}

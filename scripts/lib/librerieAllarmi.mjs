// I lavori che il controllo delle librerie apre per le routine. Nascono fidati, quindi il testo è in forma chiusa: nomi e
// versioni dal lock, numeri degli avvisi, lavori nostri. Mai il titolo di un avviso né il registro di una corsa.

/**
 * Cosa dice una corsa delle prove: verde, rossa (coi lavori rossi) o incerta, cioè annullata o rossa dove lo è già main.
 * `main`: le conclusioni delle ultime corse di main, dalla più nuova. PURA.
 */
export function giudizioCorsa(conclusione, lavori, main) {
  if (conclusione === 'success') return { esito: 'verde', rossi: [] };
  const rossi = lavori.filter((l) => l.conclusion === 'failure').map((l) => l.name);
  const ultima = main.find((c) => c === 'success' || c === 'failure');
  return { esito: rossi.length && ultima !== 'failure' ? 'rossa' : 'incerta', rossi };
}

const COSA_DICONO = {
  importanti: 'i cammini principali', aggiornamenti: 'la catena degli aggiornamenti', 'unit-windows': 'gli unit test su Windows',
};

/** Titolo, testo e chiave del lavoro per ciò che non si è fuso da solo. PURA. */
export function allarmi({ esito, nome = '', tipo = 'ordinario', versione = '', prima = [], avvisi = [], dettaglio = '', corsa = null }) {
  if (esito === 'guasto') {
    return {
      chiave: 'librerie:controllo',
      titolo: 'Il controllo giornaliero delle librerie non è riuscito',
      testo: `Oggi nessuno ha guardato tutte le librerie di Filo: un passo del controllo si è fermato. Finché non torna, un difetto di sicurezza noto può restare in Filo senza che nessuno lo dica.\n\nEsecuzione: ${corsa?.url || ''}\n\nDa fare: leggere il registro del lavoro rosso e correggere la causa. Se era un servizio che non rispondeva e la corsa di oggi è verde, chiudere.`,
    };
  }
  const gruppo = nome === 'indirette';
  const da = prima.length ? ` (oggi ${prima.join(', ')})` : '';
  const quale = gruppo ? `le librerie indirette${versione && ` (${versione})`}` : `${nome}${versione && ` ${versione}`}${da}`;
  // Il titolo è ciò che il manutentore legge quando sceglie la priorità: un difetto noto sta lì, non solo nel testo.
  const titolo = (verbo) => (avvisi.length ? `Difetto di sicurezza in ${nome}: l'aggiornamento ${verbo}` : `L'aggiornamento ${gruppo ? 'delle librerie indirette' : `di ${nome}`} ${verbo}`);
  const rotta = avvisi.length ? `La versione di oggi ha un difetto di sicurezza noto: ${avvisi.map((a) => (a.startsWith('CVE-') ? `https://nvd.nist.gov/vuln/detail/${a}` : `https://github.com/advisories/${a}`)).join(' ')}` : '';
  const applica = nome === 'filo-7-zip' ? 'scrivere la versione nuova in package.json e alzare la revisione in `scripts/7-zip/costruisci.sh`: la spinta fa partire la costruzione, e il registro della corsa dice l\'indirizzo da mettere' : `\`node scripts/release-librerie.mjs prepara ${nome} ${tipo}${tipo === 'avviso' ? ` ${versione.replaceAll(', ', ',')}` : ''} --scrivi\` scrive l'aggiornamento in package.json e nel lock, poi \`npm ci\``;
  // Davanti a un avviso `ferme` da solo non conta: la versione col difetto verrebbe riproposta.
  const ferma = `Se ${gruppo ? 'una di loro' : nome} deve restare indietro, scriverla col suo nome e il motivo in \`scripts/librerie-ferme.json\` (\`ferme\`${tipo === 'avviso' ? ', e i suoi avvisi in `avvisiAccettati`' : ''}): senza, il controllo la ripropone.`;
  const casi = {
    rossa: {
      titolo: titolo('rompe le prove'),
      corpo: `Con ${quale} sono rossi ${(corsa?.rossi || []).map((l) => COSA_DICONO[l] || l).join(', ')}: l'aggiornamento non è entrato.\nCorsa: ${corsa?.url || ''}\n\nDa fare: ${applica}. Poi adattare Filo alla versione nuova, e consegnare le due cose insieme. ${ferma}`,
    },
    libreria_nuova: {
      titolo: `L'aggiornamento di ${chi} porta una libreria nuova`,
      corpo: `${nome} ${versione}${da} si porta dietro librerie che Filo non ha: ${dettaglio}. Una libreria nuova, anche indiretta, la decide l'owner (D-468).\n\nDa fare: una domanda all'owner per ${nome}, con cosa fanno le librerie nuove, chi le mantiene, la licenza e quanto pesano. Col sì, ${applica}. Col no: ${ferma}`,
    },
    senza_correzione: {
      titolo: `${chi} ha un difetto di sicurezza e nessuna versione corretta`,
      corpo: `Nessuna versione pubblicata di ${nome}${da} corregge il difetto.\n\nDa fare: capire se Filo passa dal codice difettoso. Se sì, farne a meno o chiudere la strada; se no, accettare l'avviso in \`scripts/librerie-ferme.json\` (\`avvisiAccettati\`) col motivo.`,
    },
    android: {
      titolo: `Android: le librerie di ${nome} hanno un difetto di sicurezza noto`,
      corpo: `Le scarica la costruzione dell'app Android: ${prima.join(', ')}.\n\nDa fare: capire se finiscono nell'app o servono solo a costruirla, e se Filo passa dal codice difettoso. Se sì, alzare la versione in \`android/gradle/libs.versions.toml\` e rifare le impronte (\`patterns/android-si-costruisce-senza-rete.md\`). Se no, accettare gli avvisi in \`scripts/librerie-ferme.json\` (\`avvisiAccettati\`) col motivo.`,
    },
    rifiutata: {
      titolo: `Il server non ha fuso l'aggiornamento di ${chi}`,
      corpo: `Le prove di ${nome} ${versione}${da} sono verdi, ma il server ha rifiutato la fusione: ${dettaglio}.\n\nDa fare: capire perché lo script e il server non sono d'accordo (la regola è una, \`src/shared/librerie.js\`), e ${applica}.`,
    },
    non_riuscita: {
      titolo: `L'aggiornamento di ${chi} non si compone da solo`,
      corpo: `${nome} ${versione}${da} non entra da sola: ${dettaglio}.\n\nDa fare: ${nome === 'filo-7-zip' ? `correggere la ricetta in \`scripts/7-zip\`, poi ${applica}` : 'aggiornarla a mano, con una deroga in `overrides` o insieme a chi la chiede'}. ${ferma}`,
    },
  };
  const c = casi[esito];
  // Un difetto di sicurezza ha la sua chiave: un lavoro già aperto per una versione nuova non deve nasconderlo.
  return { chiave: `librerie:${tipo === 'android' ? 'android:' : ''}${nome}${tipo === 'avviso' ? ':avviso' : ''}`, titolo: c.titolo, testo: [rotta, c.corpo].filter(Boolean).join('\n\n') };
}

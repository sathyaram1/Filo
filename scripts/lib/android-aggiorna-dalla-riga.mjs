// L'aggiornamento come lo fa l'utente: la riga nella casa, la conferma di Android, Filo di nuovo casa con i suoi dati.
// Si fa da fuori perché una prova di Android muore con l'app che si aggiorna. Solo su un emulatore, come amministratore.

import { setTimeout as pausa } from 'node:timers/promises';
import { spegniLaRete } from './android-rete.mjs';

const RICEVITORE = 'EsitoInstallazione';
const ARRIVO = '/data/local/tmp/filo-nuova.apk';
const inXml = (testo) => testo.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** Ciò che si può toccare, da `uiautomator dump`. PURA. */
export function leggiSchermo(xml) {
  return [...String(xml).matchAll(/<node [^>]*>/g)].map(([nodo]) => {
    const di = (campo) => new RegExp(` ${campo}="([^"]*)"`).exec(nodo)?.[1] || '';
    const [, x1, y1, x2, y2] = /\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(di('bounds')) || [];
    return { testo: di('text') || di('content-desc'), id: di('resource-id'), x: Math.round((Number(x1) + Number(x2)) / 2), y: Math.round((Number(y1) + Number(y2)) / 2) };
  });
}

/** Sul telefono c'è la versione nuova. `installata()` dà { versione, utente, nata }; `nome` è quello che si legge, 0.0.N. */
export async function aggiornaDallaRiga({ adb, base, nuova, pacchetto, versione, nome, installata, log = console.log, attendi = pausa }) {
  const shell = (comando) => adb(['shell', comando]).uscita.trim();
  const deve = (args, cosa) => { const r = adb(args); if (!r.ok) throw new Error(`${cosa}: ${r.uscita.trim()}`); };
  const saAggiornarsi = () => shell(`dumpsys package ${pacchetto}`).includes(RICEVITORE);
  const davanti = () => shell('dumpsys activity activities | grep -i resumedactivity');
  const schermo = () => leggiSchermo(shell('rm -f /data/local/tmp/schermo.xml; uiautomator dump /data/local/tmp/schermo.xml >/dev/null 2>&1; cat /data/local/tmp/schermo.xml'));
  const finche = async (vale, cosa) => {
    for (let i = 0; i < 60; i += 1) {
      if (vale()) return;
      await attendi(1000);
    }
    throw new Error(`${cosa}.\nDavanti: ${davanti()}\nSi legge: ${schermo().map((n) => n.testo).filter(Boolean).join(' | ')}\n${shell('logcat -d -b crash | tail -40; logcat -d -s Filo | tail -20')}`);
  };
  const tocca = (n) => { if (n) shell(`input tap ${n.x} ${n.y}`); return Boolean(n); };

  if (!saAggiornarsi()) throw new Error('la versione nuova non sa aggiornarsi: chi la installa resta fermo lì');
  const dati = `/data/data/${pacchetto}`;
  adb(['uninstall', pacchetto]);
  deve(['install', base], 'la versione di prima non si installa');
  if (!saAggiornarsi()) return log('· la versione di prima non sa ancora aggiornarsi da sola: la riga si prova dalla prossima');

  // Senza rete: il giro di ogni giorno troverebbe pubblicata una versione più bassa di questa, e la ritirerebbe.
  await spegniLaRete({ adb, attendi, log });
  try {
    deve(['shell', `am start -W -n ${pacchetto}/.AttivitaPrincipale`], 'la versione di prima non si apre');
    await finche(() => adb(['shell', `ls ${dati}/shared_prefs`]).ok, 'la versione di prima non ha scritto niente');
    await attendi(3000);
    shell(`am force-stop ${pacchetto}`);
    const prima = installata();

    // Lo scaricamento lo provano le prove sul computer: qui il file è già pronto, dove lo lascia Filo.
    deve(['push', nuova, ARRIVO], 'il file non arriva sul telefono');
    const [sha256, dimensione] = [shell(`sha256sum ${ARRIVO}`).split(/\s/)[0], Number(shell(`stat -c %s ${ARRIVO}`))];
    // La firma della scheda si guarda prima di scaricare; a installare conta quella dentro il file.
    const scheda = JSON.stringify({ versione, nome, sha256, dimensione, firma: '0'.repeat(64), androidMinimo: 26, novita: 'Una prova.' });
    const ricordo = `<?xml version="1.0" encoding="utf-8"?><map><string name="pronta">${inXml(scheda)}</string><long name="vista" value="${prima.versione}" /></map>`;
    const cartella = `${dati}/no_backup/aggiornamenti`;
    deve(['shell', [
      `mkdir -p ${cartella}`,
      `cp ${ARRIVO} ${cartella}/nuova-${versione}.apk`,
      `echo '${ricordo}' > ${dati}/shared_prefs/aggiornamenti.xml`,
      `echo 'dati di prima' > ${dati}/prova-aggiornamento.txt`,
      `chown -R $(stat -c %u:%g ${dati}) ${dati}/no_backup ${dati}/shared_prefs`,
      `chcon -R $(stat -c %C ${dati}/shared_prefs) ${dati}/no_backup ${dati}/shared_prefs`,
    ].join(' && ')], 'il file pronto non si mette al suo posto');
    deve(['shell', `appops set ${pacchetto} REQUEST_INSTALL_PACKAGES allow`], 'il permesso di installare non si dà');
    deve(['shell', `pm enable ${pacchetto}/${pacchetto}.aree.diventarecasa.CasaDelTelefono`], 'il tasto casa di Filo non si accende');
    deve(['shell', `cmd role add-role-holder android.app.role.HOME ${pacchetto}`], 'Filo non prende il ruolo di casa');
    shell('input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard; input keyevent KEYCODE_HOME');

    await finche(() => tocca(schermo().find((n) => n.testo.startsWith('Filo nuovo pronto'))), 'la riga non dice che c\'è una versione nuova');
    await finche(() => davanti().includes('packageinstaller'), 'toccando la riga la conferma di Android non si apre');
    if (installata().versione !== prima.versione) throw new Error('Filo si è aggiornato senza la conferma');
    await finche(() => tocca(schermo().find((n) => n.id === 'android:id/button1')), 'la conferma di Android non ha il suo sì');
    await finche(() => installata().versione === versione, 'dopo il sì la versione non cambia');

    const dopo = installata();
    if (dopo.utente !== prima.utente || dopo.nata !== prima.nata || shell(`cat ${dati}/prova-aggiornamento.txt`) !== 'dati di prima') throw new Error('aggiornando dalla riga i dati si perdono');
    // La nota la scrive la versione nuova appena parte: da qui Android ha finito di installare.
    await finche(() => adb(['shell', `cat ${dati}/databases/filo.db* | grep -aqF 'Ora hai Filo ${nome}'`]).ok, 'nel filo non c\'è scritto cosa è cambiato');
    // Mentre installa, Android non può aprire Filo e mette davanti l'altra casa; a Filo non lascia tornare da sola (#4466).
    shell('input keyevent KEYCODE_HOME');
    await finche(() => davanti().includes(`${pacchetto}/`), 'dopo l\'aggiornamento il tasto casa non porta a Filo');
    log(`✓ dalla riga la ${prima.versione} diventa la ${versione} con la conferma di Android, e Filo torna casa coi suoi dati`);
  } finally {
    shell(`rm -f ${ARRIVO}`);
  }
}

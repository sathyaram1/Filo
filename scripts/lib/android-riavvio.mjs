// Una giornata con Filo come casa e un PIN: prima metà, riavvio, seconda metà (PercorsoSulTelefonoTest). Prima del codice Filo
// non deve partire, dopo deve esserci lei e intera. Si guida da fuori, perché una prova di Android muore col telefono. Solo su
// un emulatore: mette un PIN e riavvia.

const PACCHETTO = 'red.filo.app';
const PROVE = `${PACCHETTO}.test`;
const PIN = '1234';

/** `adb(args)` dà { ok, uscita }; `pausa(ms)` aspetta. Lancia un errore con la frase da leggere. */
export async function provaRiavvio({ adb, apk, apkDiProva, pausa, log = console.log, attesa = 180 }) {
  const inizio = Date.now();
  const shell = async (comando) => String((await adb(['shell', comando])).uscita || '').trim();
  const deve = async (args, cosa) => {
    const r = await adb(args);
    if (!r.ok || /\b(Error|Exception|Failure)\b/.test(r.uscita)) throw new Error(`Riavvio: ${cosa}.\n${r.uscita}`);
  };
  const finche = async (vale, cosa) => {
    const fine = Date.now() + attesa * 1000;
    while (Date.now() < fine) {
      if (await vale()) return;
      await pausa(1000);
    }
    // Il ruolo perso, il telefono ancora chiuso e la casa giusta che aspetta solo un tasto sono tre guasti diversi.
    const stato = await shell(['cmd role get-role-holders android.app.role.HOME', 'getprop sys.user.0.ce_available', 'dumpsys user | grep -iE "state: "',
      'cmd package resolve-activity --brief -c android.intent.category.HOME -a android.intent.action.MAIN', 'dumpsys activity activities | grep -i resumedactivity', 'dumpsys window | grep mCurrentFocus',
      'input keyevent KEYCODE_HOME; sleep 5; echo Dopo il tasto casa:; dumpsys activity activities | grep -i resumedactivity', 'logcat -d -b crash | tail -40'].join('; '));
    throw new Error(`Riavvio: ${cosa} dopo ${attesa} secondi.\n${stato}`);
  };
  const nonRotta = async () => {
    const rotta = await shell(`logcat -d -b crash | grep -A20 "Process: ${PACCHETTO}"`);
    if (rotta) throw new Error(`Riavvio: Filo si è rotta.\n${rotta}`);
    // Coi riquadri di errore spenti un blocco di Filo non si vede più davanti: si legge qui.
    const bloccata = await shell(`logcat -d -b events | grep "am_anr.*,${PACCHETTO},"`);
    if (bloccata) throw new Error(`Riavvio: Filo non rispondeva più.\n${bloccata}`);
  };
  const percorso = async (meta) => {
    const uscita = await shell(`am instrument -w -e timeout_msec 180000 -e class ${PACCHETTO}.PercorsoSulTelefonoTest#${meta} ${PROVE}/${PACCHETTO}.Corridore`);
    if (!/^OK \(1 test\)/m.test(uscita)) throw new Error(`Riavvio: il percorso «${meta}» non è arrivato in fondo.\n${uscita}`);
    for (const [riga] of uscita.matchAll(/^MISURA .*$/gm)) log(riga);
  };
  const memoria = async () => {
    const kb = /TOTAL PSS:\s*(\d+)/.exec(await shell(`dumpsys meminfo ${PACCHETTO}`))?.[1];
    return kb ? `${Math.round(kb / 1024)} MB` : 'non letta';
  };

  await deve(['root'], 'serve un emulatore senza Play Store, dove adb diventa root');
  await deve(['wait-for-device'], 'il telefono non è tornato dopo adb root');
  // Il percorso comincia da chi non ha mai aperto Filo: ciò che resta delle prove di prima lo falserebbe.
  await adb(['uninstall', PACCHETTO]);
  await deve(['install', '-r', apk], "l'app non si installa");
  try {
    await deve(['install', '-r', apkDiProva], 'le prove non si installano');
    await deve(['shell', `pm enable ${PACCHETTO}/${PACCHETTO}.aree.diventarecasa.CasaDelTelefono`], 'il tasto casa di Filo non si accende');
    await deve(['shell', `cmd role add-role-holder android.app.role.HOME ${PACCHETTO}`], 'Filo non prende il ruolo di casa');
    await percorso('primaDelRiavvio');
    // Su una macchina lenta la barra di Android si blocca all'accensione, e il suo «non risponde» copre la casa finché qualcuno
    // lo tocca. Senza riquadri Android la riavvia da sé.
    await deve(['shell', 'settings put global hide_error_dialogs 1'], 'i riquadri di errore di Android non si spengono');
    await deve(['shell', `locksettings set-pin ${PIN}`], 'il PIN non si mette');
    // Come il tasto del telefono: `adb reboot` taglia la corrente prima che Android abbia scritto su disco il ruolo appena dato.
    await adb(['shell', 'svc power reboot']);
    await deve(['wait-for-disconnect'], 'il telefono non si riavvia');
    await deve(['wait-for-device'], 'il telefono non è tornato dopo il riavvio');
    await finche(async () => (await shell('getprop sys.boot_completed')) === '1', "l'accensione non è finita");
    if ((await shell('getprop sys.user.0.ce_available')) === 'true') throw new Error('Riavvio: i dati erano già aperti prima del codice, e la prova non vale.');
    if (await shell(`pidof ${PACCHETTO}`)) throw new Error('Riavvio: Filo è partita prima del codice di sblocco.');
    // PROVOCAZIONE, da togliere: la barra di Android ferma, come sulla macchina lenta.
    const guarda = 'dumpsys window | grep mCurrentFocus; pidof com.android.systemui; settings get global hide_error_dialogs; logcat -d -b events | grep am_anr';
    log(`PROVA prima: ${await shell(guarda)}`);
    await shell('kill -STOP $(pidof com.android.systemui); input keyevent KEYCODE_WAKEUP; input text 9; input tap 500 1500');
    for (let i = 0; i < 6; i += 1) { await pausa(5000); log(`PROVA dopo ${i * 5 + 5} s: ${await shell(guarda)}`); }
    // Come una persona: `locksettings verify` apre i dati ma lascia su la schermata di blocco. Si scrive solo se è ancora lì.
    const sblocca = `input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard; sleep 3; dumpsys window | grep mCurrentFocus | grep -q NotificationShade && input text ${PIN} && input keyevent KEYCODE_ENTER; sleep 4`;
    await finche(async () => (await shell(`dumpsys window | grep mCurrentFocus | grep -q ${PACCHETTO} && echo casa || { ${sblocca}; }`)) === 'casa', 'Filo non è la casa davanti');
    // Il tempo di rompersi, se deve: la rottura arriva dopo che la finestra è comparsa.
    await pausa(5000);
    await nonRotta();
    const davanti = await memoria();
    await shell('am start -W -a android.settings.SETTINGS');
    await pausa(3000);
    log(`MISURA memoria di Filo: ${davanti} con la casa davanti, ${await memoria()} dietro un'altra app`);
    await percorso('dopoIlRiavvio');
    await nonRotta();
    // PROVOCAZIONE, da togliere: il confronto, coi riquadri accesi.
    await shell('settings put global hide_error_dialogs 0; input keyevent KEYCODE_HOME; sleep 2; kill -STOP $(pidof com.android.systemui); cmd statusbar expand-notifications; input swipe 500 5 500 1500; input tap 500 1500');
    for (let i = 0; i < 6; i += 1) { await pausa(5000); log(`CONFRONTO dopo ${i * 5 + 5} s: ${await shell(guarda)}`); }
    log(`✓ Riavvio: prima del codice Filo non parte, dopo la casa è lei, coi dati di prima, e non si è rotta. Tutto il percorso: ${Math.round((Date.now() - inizio) / 1000)} s.`);
  } finally {
    await adb(['shell', `locksettings clear --old ${PIN}`]);
    await adb(['shell', 'settings delete global hide_error_dialogs']);
    await adb(['uninstall', PROVE]);
    await adb(['uninstall', PACCHETTO]);
  }
}

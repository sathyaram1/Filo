// Il riavvio con Filo come casa e un PIN: prima del codice Filo aspetta senza rompersi, dopo deve esserci lei e intera.
// Si fa da fuori, perché una prova di Android muore col telefono. Solo su un emulatore: mette un PIN e riavvia.

const PACCHETTO = 'red.filo.app';
const PIN = '1234';

/** `adb(args)` dà { ok, uscita }; `pausa(ms)` aspetta. Lancia un errore con la frase da leggere. */
export async function provaRiavvio({ adb, apk, pausa, log = console.log, attesa = 180 }) {
  const shell = async (comando) => String((await adb(['shell', comando])).uscita || '').trim();
  const deve = async (args, cosa) => {
    const r = await adb(args);
    if (!r.ok || /\b(Error|Exception|Failure)\b/.test(r.uscita)) throw new Error(`Riavvio: ${cosa}.\n${r.uscita}`);
  };
  const finche = async (vale, cosa) => {
    for (let i = 0; i < attesa; i += 1) {
      if (await vale()) return;
      await pausa(1000);
    }
    // Il ruolo perso, il telefono ancora chiuso e la casa giusta che aspetta solo un tasto sono tre guasti diversi.
    const stato = await shell(['cmd role get-role-holders android.app.role.HOME', 'getprop sys.user.0.ce_available', 'dumpsys user | grep -iE "state: "',
      'cmd package resolve-activity --brief -c android.intent.category.HOME -a android.intent.action.MAIN', 'dumpsys activity activities | grep -i resumedactivity',
      'input keyevent KEYCODE_HOME; sleep 5; echo Dopo il tasto casa:; dumpsys activity activities | grep -i resumedactivity', 'logcat -d -b crash | tail -40'].join('; '));
    throw new Error(`Riavvio: ${cosa} dopo ${attesa} secondi.\n${stato}`);
  };
  const rotture = () => shell(`logcat -d -b crash | grep -A20 "Process: ${PACCHETTO}"`);

  await deve(['root'], 'serve un emulatore senza Play Store, dove adb diventa root');
  await deve(['wait-for-device'], 'il telefono non è tornato dopo adb root');
  await deve(['install', '-r', apk], "l'app non si installa");
  try {
    await deve(['shell', `pm enable ${PACCHETTO}/${PACCHETTO}.aree.diventarecasa.CasaDelTelefono`], 'il tasto casa di Filo non si accende');
    await deve(['shell', `cmd role add-role-holder android.app.role.HOME ${PACCHETTO}`], 'Filo non prende il ruolo di casa');
    await deve(['shell', `locksettings set-pin ${PIN}`], 'il PIN non si mette');
    // Come il tasto del telefono: `adb reboot` taglia la corrente prima che Android abbia scritto su disco il ruolo appena dato.
    await adb(['shell', 'svc power reboot']);
    await deve(['wait-for-disconnect'], 'il telefono non si riavvia');
    await deve(['wait-for-device'], 'il telefono non è tornato dopo il riavvio');
    await finche(async () => (await shell('getprop sys.boot_completed')) === '1', "l'accensione non è finita");
    if ((await shell('getprop sys.user.0.ce_available')) === 'true') throw new Error('Riavvio: i dati erano già aperti prima del codice, e la prova non vale.');
    await pausa(5000);
    log(`Prima del codice: ruolo ${await shell('cmd role get-role-holders android.app.role.HOME')}, processo ${await shell(`pidof ${PACCHETTO}`) || 'nessuno'}, ${await shell('dumpsys activity activities | grep -i resumedactivity')}`);
    const rottaPrima = await rotture();
    if (rottaPrima) throw new Error(`Riavvio: Filo si è rotta prima del codice di sblocco.\n${rottaPrima}`);
    await shell(`locksettings verify --old ${PIN}`);
    await shell('input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard');
    await finche(async () => (await shell('dumpsys activity activities | grep -i resumedactivity')).includes(PACCHETTO), 'Filo non è la casa davanti');
    // Una scritta di Filo: la finestra nata prima del codice è vuota, e deve riempirsi da sola.
    await finche(async () => /text="[^"]+"[^>]*package="red\.filo\.app"/.test(await shell('uiautomator dump /data/local/tmp/filo.xml >/dev/null 2>&1; cat /data/local/tmp/filo.xml')), 'la casa è davanti ma vuota');
    // Il tempo di rompersi, se deve: la rottura arriva dopo che la finestra è comparsa.
    await pausa(5000);
    const rotta = await rotture();
    if (rotta) throw new Error(`Riavvio: Filo si è rotta.\n${rotta}`);
    log('✓ Riavvio: prima del codice Filo aspetta senza rompersi, dopo la casa è lei e si disegna da sola.');
  } finally {
    await adb(['shell', `locksettings clear --old ${PIN}`]);
    await adb(['uninstall', PACCHETTO]);
  }
}

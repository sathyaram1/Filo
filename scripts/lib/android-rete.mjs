// La rete del telefono finto mentre una prova apre l'app vera: con la rete Filo chiederebbe un posto vero, e a ogni corsa
// ne occuperebbe uno (#4444). `adb(args)` dà { ok, uscita }, subito o con una promessa; `attendi(ms)` aspetta.

const TENTATIVI = 60;
// Appena acceso il telefono non ha ancora la rete, e una lettura sola direbbe «spenta» un attimo prima che arrivi.
const DI_FILA = 5;

const leggi = async (adb) => String((await adb(['shell', 'dumpsys connectivity | grep -i "active default network"'])).uscita || '').trim();
const spenta = (letto) => /active default network: none/i.test(letto);

/** Torna solo a rete spenta davvero, e ferma. Si può rifare prima di ogni apertura. */
export async function spegniLaRete({ adb, attendi, log = console.log }) {
  const prima = await leggi(adb);
  // `svc` da solo non basta: dato prima che la SIM sia pronta non lascia segno. La modalità aereo resta, anche dopo un riavvio.
  await adb(['shell', 'cmd connectivity airplane-mode enable; svc wifi disable; svc data disable']);
  let letto = '';
  let diFila = 0;
  let accese = 0;
  for (let i = 0; i < TENTATIVI; i += 1) {
    letto = await leggi(adb);
    if (spenta(letto)) diFila += 1; else { diFila = 0; accese += 1; }
    if (diFila >= DI_FILA) return log(`· rete del telefono spenta (prima: ${spenta(prima) ? 'spenta' : 'accesa'}; letta accesa dopo il comando: ${accese} volte)`);
    await attendi(1000);
  }
  throw new Error(`La rete del telefono non si spegne, e Filo chiederebbe un posto vero: la prova si ferma prima di aprirla.\n${letto || 'Android non dice se è accesa.'}`);
}

/** Alla fine, prima di riaccenderla: tornata da sola, Filo può aver preso un posto senza che nessuno se ne accorga. */
export async function eRimastaSpenta({ adb }) {
  const letto = await leggi(adb);
  if (!spenta(letto)) throw new Error(`La rete del telefono è tornata durante la prova: Filo può aver chiesto un posto vero.\n${letto}`);
}

/** Prima si toglie Filo: è la casa, resta viva, e appena torna la rete chiederebbe il posto. */
export async function riaccendiLaRete({ adb, pacchetto }) {
  await adb(['uninstall', pacchetto]);
  await adb(['shell', 'cmd connectivity airplane-mode disable; svc wifi enable; svc data enable']);
}

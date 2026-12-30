// Fa in modo che il doppio clic sul pacchetto Linux apra davvero Filo.
//
// PERCHÉ ESISTE
//   Chromium, il motore di Filo, all'avvio si chiude in una gabbia di
//   sicurezza che ha bisogno di un permesso del kernel: gli spazi dei nomi
//   utente non privilegiati. Dove quel permesso è negato ripiega su un
//   aiutante (`chrome-sandbox`) che deve appartenere a root ed essere marcato
//   setuid. Dentro un AppImage quel marchio non può esistere: il pacchetto si
//   monta al volo e i file nascono senza. Allora Chromium non ripiega su
//   niente: si ferma, stampa «No usable sandbox!» sul terminale e muore prima
//   di disegnare la finestra. Chi ha fatto doppio clic non vede niente.
//
//   Quel permesso è negato DI SERIE su Ubuntu dalla 23.10 in avanti (il
//   messaggio di Chromium nomina proprio quella), quindi su Ubuntu 24.04, che è
//   la versione che oggi si scarica dal sito di Ubuntu. Non è un caso raro: è
//   la macchina più probabile di chi prova Filo su Linux.
//
//   La voce di menu dentro il pacchetto il problema non ce l'ha: electron-
//   builder ci scrive `--no-sandbox` da sé. Ma quella riga vale solo per chi ha
//   integrato l'applicazione fra le altre. Il doppio clic sul file passa dal
//   lanciatore interno del pacchetto (`AppRun`), che dalla 26 aggiunge
//   `--no-sandbox` solo dove la sua prova di `unshare` fallisce: non guarda le
//   manopole, e sotto AppArmor non basta (vedi più giù).
//
//   Quel `--no-sandbox` della voce di menu è anche il rovescio del problema:
//   non guarda niente, quindi chi ha integrato Filo naviga senza gabbia pure
//   sulle macchine che la gabbia la concedono. Il lanciatore lo scarta e
//   ridecide, così la gabbia si decide in un posto solo da qualunque strada si
//   apra Filo. Lo ascolta solo quando l'ha scritto una persona in un terminale
//   (ingresso collegato a un terminale, che la voce di menu non ha): è la mossa
//   che chiunque prova quando Filo non parte (#528.2). La variabile d'ambiente
//   ELECTRON_DISABLE_SANDBOX, che Electron legge da sé, vale da ogni strada, e
//   il foglietto del download la insegna.
//
// COSA FA
//   Sposta il programma vero accanto, col suffisso `-bin`, e mette al suo posto
//   un lanciatore che guarda se il sistema concede quel permesso e, se non lo
//   concede, avvia Filo con `--no-sandbox`. AppRun trova il nome che si
//   aspetta, e da lì in poi tutte le strade (doppio clic, file lanciato a mano,
//   cartella estratta, voce di menu) partono nello stesso modo. Per la stessa
//   via sceglie X invece di Wayland (il perché sta nel lanciatore).
//
// LA GABBIA SI TIENE DOVE IL SISTEMA LA LASCIA
//   Filo è un browser: apre siti qualunque, e la gabbia di Chromium è la
//   barriera fra quei siti e il resto del computer. Spegnerla per tutti quelli
//   che stanno su Linux, anche dove funziona benissimo, sarebbe pagare tutta la
//   difesa per il problema di una parte. Quindi il lanciatore guarda prima le
//   manopole del kernel che decidono la faccenda, e aggiunge `--no-sandbox`
//   SOLO dove dicono di no. Su Ubuntu 22.04, su Fedora, su Arch, su Debian,
//   Filo parte protetto come prima. Le manopole sono tre:
//     · apparmor_restrict_unprivileged_userns, la restrizione di Ubuntu 23.10+;
//     · user/max_user_namespaces a zero;
//     · unprivileged_userns_clone a zero, la forma vecchia di Debian e Arch.
//   Un sistema irrigidito (SELinux, seccomp, un contenitore) nega lo stesso
//   permesso senza toccarle: lì decide la prova diretta, `unshare --user`, che
//   chiede al kernel proprio lo spazio dei nomi che chiederà Chromium. Sotto
//   AppArmor la prova riesce e la gabbia muore dopo: per questo le manopole
//   restano, e basta un no dei due per partire senza gabbia.
//   Se un giorno Filo per Linux uscirà anche in un formato che si installa
//   davvero (un .deb), lì la gabbia regge sempre e il lanciatore non serve.

const fs = require('node:fs');
const path = require('node:path');

const SUFFISSO = '-bin';

// Il programma che si avvia e quello vero, col suffisso: il lanciatore qui e il fusibile (lib/fusibili-electron.js)
// li cercano con questo conto solo.
function programmiDelPacchetto(context) {
  const nome = context.packager.executableName || 'filo';
  return { nome, programma: path.join(context.appOutDir, nome), vero: path.join(context.appOutDir, nome + SUFFISSO) };
}
exports.programmiDelPacchetto = programmiDelPacchetto;

// `exec -a` tiene il nome originale come nome del processo: senza, la finestra
// si presenterebbe al sistema come «Filo-bin» e non si aggancerebbe più alla
// sua icona nella barra delle applicazioni (è la riga StartupWMClass della voce
// di menu). AppRun è già uno script bash, quindi bash c'è di sicuro.
const LANCIATORE = (nome) => `#!/bin/bash
# Generato da scripts/after-pack-linux.js. Vedi lì il perché.
QUI="$(dirname "$(readlink -f "\${BASH_SOURCE[0]}")")"

# La voce di menu del pacchetto chiede sempre --no-sandbox, senza guardare il
# sistema: da lì si scarta, così la gabbia la decide un posto solo. Scritto da
# una persona in un terminale vale: è quello che prova chi vede Filo non partire.
CHIESTA=0
ARGOMENTI=()
for a in "$@"; do
  if [ "$a" = "--no-sandbox" ]; then [ -t 0 ] && CHIESTA=1; else ARGOMENTI+=("$a"); fi
done

# La gabbia di sicurezza di Chromium ha bisogno degli spazi dei nomi utente non
# privilegiati. Dove il sistema li nega, Chromium non parte affatto: lì, e solo
# lì, Filo si avvia senza la gabbia invece di non avviarsi. Le manopole dicono il
# no di AppArmor; la prova diretta quello di chi nega per altra strada.
manopola() { [ -r "$1" ] && cat "$1" 2>/dev/null; }
negata() {
  [ "$(manopola /proc/sys/kernel/apparmor_restrict_unprivileged_userns)" = "1" ] && return 0
  [ "$(manopola /proc/sys/user/max_user_namespaces)" = "0" ] && return 0
  [ "$(manopola /proc/sys/kernel/unprivileged_userns_clone)" = "0" ] && return 0
  command -v unshare >/dev/null 2>&1 && ! unshare --user true >/dev/null 2>&1
}
SENZA_GABBIA=()
if [ "$CHIESTA" = 1 ] || negata; then SENZA_GABBIA=(--no-sandbox); fi

# Da Electron 38, in una sessione Wayland, Chromium parte come programma Wayland: lì una finestra non sceglie dove
# aprirsi, e i menu e le anteprime di Filo, finestre a sé messe accanto al puntatore, le piazzerebbe il sistema.
# Dove c'è un X (anche XWayland) Filo resta su X, come fino a Electron 33; chi vuole Wayland passa --ozone-platform=wayland.
PIATTAFORMA=()
[ -n "$DISPLAY" ] && PIATTAFORMA=(--ozone-platform=x11)
for a in "\${ARGOMENTI[@]}"; do case "$a" in --ozone-platform|--ozone-platform=*) PIATTAFORMA=() ;; esac; done

exec -a "$QUI/${nome}" "$QUI/${nome}${SUFFISSO}" "\${SENZA_GABBIA[@]}" "\${PIATTAFORMA[@]}" "\${ARGOMENTI[@]}"
`;

exports.default = async function afterPackLinux(context) {
  if (context.electronPlatformName !== 'linux') return;

  const { nome, programma, vero } = programmiDelPacchetto(context);

  // Idempotente: se il lanciatore c'è già (una seconda passata sulla stessa
  // cartella), non si sposta niente una seconda volta.
  if (fs.existsSync(vero)) {
    console.log(`[after-pack-linux] lanciatore già al suo posto: ${programma}`);
    return;
  }
  if (!fs.existsSync(programma)) {
    throw new Error(`[after-pack-linux] non trovo il programma da avviare: ${programma}`);
  }

  fs.renameSync(programma, vero);
  fs.writeFileSync(programma, LANCIATORE(nome), { mode: 0o755 });
  fs.chmodSync(programma, 0o755);

  // Se il lanciatore non fosse eseguibile, o non nominasse il programma vero,
  // il pacchetto uscirebbe rotto e ce ne accorgeremmo dal tester. Si controlla
  // qui, dove il rosso costa poco.
  const scritto = fs.readFileSync(programma, 'utf8');
  if (!scritto.includes('--no-sandbox') || !scritto.includes('--ozone-platform=x11') || !scritto.includes(nome + SUFFISSO)) {
    throw new Error('[after-pack-linux] il lanciatore scritto non avvia il programma vero');
  }
  fs.accessSync(programma, fs.constants.X_OK);
  fs.accessSync(vero, fs.constants.X_OK);
  console.log(`[after-pack-linux] lanciatore installato: ${programma} → ${nome}${SUFFISSO}, senza gabbia solo dove il kernel la nega`);
};

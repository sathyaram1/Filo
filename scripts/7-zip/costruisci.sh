#!/usr/bin/env bash
# 7-Zip ufficiale in WebAssembly, impacchettato come libreria npm (filo-7-zip). Parte dalla ricetta pubblica di
# 7z-wasm (github.com/use-strict/7z-wasm), senza la sua patch: il codice di 7-Zip resta quello di Igor Pavlov, intero.
# Lo lancia .github/workflows/sette-zip.yml. Uso: costruisci.sh <versione, es. 26.06> <cartella di uscita>

set -euo pipefail

VERSIONE=$1
mkdir -p "$2"
USCITA=$(cd "$2" && pwd)
QUI=$(cd "$(dirname "$0")" && pwd)
[[ "$VERSIONE" =~ ^[0-9]{2}\.[0-9]{2}$ ]] || { echo "versione non valida: $VERSIONE"; exit 2; }

# Si alza a ogni cambio di questa cartella: un file già pubblicato con lo stesso nome non si sostituisce.
RICETTA=r1

# Il compilatore sta a un commit, non a un nome che si sposta: la stessa ricetta dà gli stessi byte, e chiunque può
# rifarla e confrontare l'impronta.
EMSDK_VERSIONE=4.0.10
EMSDK_COMMIT=62a853cd3b3134398ce85cde8bb5cbb2ef0194cb

LAVORO=$(mktemp -d)
git clone -q --branch "$EMSDK_VERSIONE" --depth 1 https://github.com/emscripten-core/emsdk.git "$LAVORO/emsdk"
[ "$(git -C "$LAVORO/emsdk" rev-parse HEAD)" = "$EMSDK_COMMIT" ] || { echo "emsdk $EMSDK_VERSIONE non è più il commit fissato"; exit 1; }
git -c core.autocrlf=false clone -q --branch "$VERSIONE" --depth 1 https://github.com/ip7z/7zip.git "$LAVORO/7zip"
COMMIT=$(git -C "$LAVORO/7zip" rev-parse HEAD)

"$LAVORO/emsdk/emsdk" install "$EMSDK_VERSIONE"
"$LAVORO/emsdk/emsdk" activate "$EMSDK_VERSIONE"
# shellcheck disable=SC1091
source "$LAVORO/emsdk/emsdk_env.sh"

emcc -O2 -c "$QUI/sysinfo.c" -o "$LAVORO/sysinfo.o"
cd "$LAVORO/7zip/CPP/7zip/Bundles/Alone2"
emmake make -j"$(nproc)" -f makefile.gcc ST_MODE=1 PROG=7zz.js CFLAGS_WARN_WALL= \
  LDFLAGS="-O2 $LAVORO/sysinfo.o -sEXPORTED_RUNTIME_METHODS=FS,callMain -sALLOW_MEMORY_GROWTH=1 -sMODULARIZE=1 -sEXPORT_NAME=SevenZip -sENVIRONMENT=node --pre-js $QUI/prima.js"

PACCHETTO="$LAVORO/pacchetto"
mkdir "$PACCHETTO"
install -m 644 _o/7zz.js _o/7zz.wasm "$LAVORO/7zip/DOC/License.txt" "$LAVORO/7zip/DOC/unRarLicense.txt" "$LAVORO/7zip/DOC/copying.txt" "$PACCHETTO/"
# npm vuole tre numeri senza zeri davanti: 26.06 diventa 26.6.0.
cat > "$PACCHETTO/package.json" <<JSON
{
  "name": "filo-7-zip",
  "version": "$((10#${VERSIONE%.*})).$((10#${VERSIONE#*.})).0",
  "description": "7-Zip $VERSIONE in WebAssembly, costruito da Filo dal codice ufficiale",
  "main": "7zz.js",
  "license": "SEE LICENSE IN License.txt",
  "origine": {
    "settezip": "$VERSIONE",
    "codice": "https://github.com/ip7z/7zip/tree/$COMMIT",
    "emsdk": "$EMSDK_VERSIONE",
    "ricetta": "$REVISIONE"
  }
}
JSON
# npm pack scrive date fisse: la stessa ricetta dà lo stesso file, e chiunque può rifarlo e confrontare l'impronta.
cd "$USCITA"
npm pack --ignore-scripts "$PACCHETTO" > /dev/null
mv "filo-7-zip-$((10#${VERSIONE%.*})).$((10#${VERSIONE#*.})).0.tgz" filo-7-zip.tgz
sha512sum filo-7-zip.tgz

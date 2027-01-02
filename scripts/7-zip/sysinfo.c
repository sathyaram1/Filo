// Emscripten dichiara sysinfo() ma non la dà. 7-Zip la usa per decidere quanta memoria può chiedere: qui sono i 2 GB a
// cui può crescere la memoria di un modulo WebAssembly fatto così.
#include <string.h>
#include <sys/sysinfo.h>

int sysinfo(struct sysinfo *info) {
  memset(info, 0, sizeof *info);
  info->mem_unit = 1;
  info->totalram = 1ul << 31;
  return 0;
}

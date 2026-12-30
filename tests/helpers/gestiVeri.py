# Mouse e tastiera veri sul display X (XTest): i trascinamenti fra viste li decide il sistema, e solo un gesto suo li
# prova. Lo usa tests/helpers/gestiVeri.mjs; fuori da Linux con X non serve.
#   gestiVeri.py trascina x1 y1 x2 y2 [x3 y3 …]   premi, scorri a piccoli passi per ogni tappa, rilascia
#   gestiVeri.py scrivi parola            lettere minuscole, una per tasto
#   gestiVeri.py clic x y [ms] [tasto]    un clic, col tasto giù per ms (di serie 50); tasto 1 sinistro, 3 destro
import ctypes, sys, time

X = ctypes.cdll.LoadLibrary('libX11.so.6')
T = ctypes.cdll.LoadLibrary('libXtst.so.6')
X.XOpenDisplay.restype = ctypes.c_void_p
X.XStringToKeysym.restype = ctypes.c_ulong
X.XStringToKeysym.argtypes = [ctypes.c_char_p]
X.XKeysymToKeycode.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
d = X.XOpenDisplay(None)
if not d:
    sys.exit('nessun display X')
d = ctypes.c_void_p(d)


def muovi(x, y):
    T.XTestFakeMotionEvent(d, -1, int(x), int(y), 0)
    X.XFlush(d)


def tasto(giu, quale=1):
    T.XTestFakeButtonEvent(d, quale, 1 if giu else 0, 0)
    X.XFlush(d)


cosa = sys.argv[1]
if cosa == 'trascina':
    v = list(map(int, sys.argv[2:]))
    tappe = list(zip(v[0::2], v[1::2]))
    passi = 25
    x1, y1 = tappe[0]
    muovi(x1, y1); time.sleep(0.2)
    tasto(True); time.sleep(0.15)
    for (xa, ya), (x2, y2) in zip(tappe, tappe[1:]):
        for i in range(1, passi + 1):
            muovi(xa + (x2 - xa) * i / passi, ya + (y2 - ya) * i / passi); time.sleep(0.04)
        time.sleep(0.3)
    x2, y2 = tappe[-1]
    muovi(x2 + 1, y2); time.sleep(0.2)
    tasto(False); time.sleep(0.3)
elif cosa == 'clic':
    x, y = int(sys.argv[2]), int(sys.argv[3])
    giu = int(sys.argv[4]) / 1000 if len(sys.argv) > 4 else 0.05
    quale = int(sys.argv[5]) if len(sys.argv) > 5 else 1
    muovi(x, y); time.sleep(0.1)
    tasto(True, quale); time.sleep(giu)
    tasto(False, quale); time.sleep(0.15)
elif cosa == 'scrivi':
    for ch in sys.argv[2]:
        kc = X.XKeysymToKeycode(d, X.XStringToKeysym(ch.encode()))
        T.XTestFakeKeyEvent(d, kc, 1, 0); T.XTestFakeKeyEvent(d, kc, 0, 0); X.XFlush(d); time.sleep(0.03)
    time.sleep(0.2)
else:
    sys.exit('uso: gestiVeri.py trascina x1 y1 x2 y2 | scrivi parola')
X.XCloseDisplay(d)

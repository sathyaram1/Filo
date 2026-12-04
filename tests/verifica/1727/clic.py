# Clic veri del sistema (XTest), senza aspettare che la pagina li abbia presi, come un mouse vero.
#   clic.py x y volte pausa_ms [x y volte pausa_ms ...]
import ctypes, sys, time

X = ctypes.cdll.LoadLibrary('libX11.so.6')
T = ctypes.cdll.LoadLibrary('libXtst.so.6')
X.XOpenDisplay.restype = ctypes.c_void_p
d = X.XOpenDisplay(None)
if not d:
    sys.exit('nessun display X')
d = ctypes.c_void_p(d)
v = list(map(int, sys.argv[1:]))
for x, y, volte, pausa in zip(v[0::4], v[1::4], v[2::4], v[3::4]):
    T.XTestFakeMotionEvent(d, -1, x, y, 0)
    X.XFlush(d)
    time.sleep(0.02)
    for _ in range(volte):
        T.XTestFakeButtonEvent(d, 1, 1, 0)
        T.XTestFakeButtonEvent(d, 1, 0, 0)
        X.XFlush(d)
        time.sleep(0.06)
    time.sleep(pausa / 1000.0)
X.XCloseDisplay(d)

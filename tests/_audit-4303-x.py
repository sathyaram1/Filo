import ctypes as C, sys, time
X = C.CDLL('libX11.so.6'); T = C.CDLL('libXtst.so.6')
X.XOpenDisplay.restype = C.c_void_p; X.XStringToKeysym.restype = C.c_ulong; X.XKeysymToKeycode.restype = C.c_ubyte
d = C.c_void_p(X.XOpenDisplay(None))
def kc(n): return X.XKeysymToKeycode(d, C.c_ulong(X.XStringToKeysym(n.encode())))
ms = 0.04
for a in sys.argv[1:]:
    if a.startswith('clic:'):
        x, y = map(int, a[5:].split(','))
        T.XTestFakeMotionEvent(d, -1, x, y, 0); X.XFlush(d); time.sleep(0.15)
        T.XTestFakeButtonEvent(d, 1, 1, 0); X.XFlush(d); time.sleep(0.05); T.XTestFakeButtonEvent(d, 1, 0, 0); X.XFlush(d); time.sleep(0.3)
    elif a.startswith('ms:'): ms = int(a[3:]) / 1000
    elif a.startswith('wait:'): time.sleep(int(a[5:]) / 1000)
    elif a.startswith('fuoco:'):
        X.XSetInputFocus(d, C.c_ulong(int(a[6:])), 2, 0); X.XFlush(d); time.sleep(0.2)
    else:
        k = kc(a)
        T.XTestFakeKeyEvent(d, k, 1, 0); X.XFlush(d); time.sleep(ms / 2); T.XTestFakeKeyEvent(d, k, 0, 0); X.XFlush(d); time.sleep(ms / 2)
X.XSync(d, 0)

"""测量 Hermes 窗口在屏幕上的物理像素矩形，供 ffmpeg 录制定位。"""
import ctypes
from ctypes import wintypes

user32 = ctypes.windll.user32

WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)


class RECT(ctypes.Structure):
    _fields_ = [("left", wintypes.LONG), ("top", wintypes.LONG),
                ("right", wintypes.LONG), ("bottom", wintypes.LONG)]


def title_of(hwnd):
    n = user32.GetWindowTextLengthW(hwnd)
    buf = ctypes.create_unicode_buffer(n + 1)
    user32.GetWindowTextW(hwnd, buf, n + 1)
    return buf.value


found = []


def cb(hwnd, _):
    if user32.IsWindowVisible(hwnd) and title_of(hwnd) == "Hermes":
        r = RECT()
        user32.GetWindowRect(hwnd, ctypes.byref(r))
        found.append((r.left, r.top, r.right - r.left, r.bottom - r.top))
    return True


user32.EnumWindows(WNDENUMPROC(cb), 0)

print("screen:", user32.GetSystemMetrics(0), "x", user32.GetSystemMetrics(1))
for i, (x, y, w, h) in enumerate(found):
    print(f"window[{i}]: x={x} y={y} w={w} h={h}")
if not found:
    print("没找到标题为 Hermes 的可见窗口")

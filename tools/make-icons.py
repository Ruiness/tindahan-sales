"""Make the PWA icons with no third-party libraries (pure Python + zlib).

Flat orange square with a white storefront: awning, window and door.
Run from the project folder:  python3 tools/make-icons.py icons
"""
import math
import os
import struct
import sys
import zlib

OUT = sys.argv[1] if len(sys.argv) > 1 else 'icons'

BG = (245, 158, 11, 255)
WHITE = (255, 255, 255, 255)
DOOR = (180, 83, 9, 255)
CLEAR = (0, 0, 0, 0)


def write_png(path, w, h, rows):
    raw = bytearray()
    for y in range(h):
        raw.append(0)
        raw.extend(rows[y])

    def chunk(tag, data):
        c = struct.pack('>I', len(data)) + tag + data
        c += struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)
        return c

    out = b'\x89PNG\r\n\x1a\n'
    out += chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0))
    out += chunk(b'IDAT', zlib.compress(bytes(raw), 9))
    out += chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(out)


class Canvas:
    """512 x 512 design space, drawn at any pixel size with hard edges."""

    def __init__(self, size):
        self.size = size
        self.k = size / 512.0
        self.rows = [bytearray(bytes(CLEAR) * size) for _ in range(size)]

    def px(self, v):
        return v * self.k

    def span(self, y, x0, x1, color):
        n = self.size
        if y < 0 or y >= n:
            return
        x0 = max(0, min(n, int(round(x0))))
        x1 = max(0, min(n, int(round(x1))))
        if x1 <= x0:
            return
        self.rows[y][4 * x0:4 * x1] = bytes(color) * (x1 - x0)

    def rounded_rect(self, x0, y0, x1, y1, r, color):
        X0, Y0, X1, Y1, R = self.px(x0), self.px(y0), self.px(x1), self.px(y1), self.px(r)
        R = min(R, (X1 - X0) / 2, (Y1 - Y0) / 2)
        for y in range(max(0, int(round(Y0))), min(self.size, int(round(Y1)))):
            cy = y + 0.5
            if R > 0 and cy < Y0 + R:
                dy = (Y0 + R) - cy
                inset = R - math.sqrt(max(R * R - dy * dy, 0.0))
            elif R > 0 and cy > Y1 - R:
                dy = cy - (Y1 - R)
                inset = R - math.sqrt(max(R * R - dy * dy, 0.0))
            else:
                inset = 0.0
            self.span(y, X0 + inset, X1 - inset, color)

    def rect(self, x0, y0, x1, y1, color):
        X0, Y0, X1, Y1 = self.px(x0), self.px(y0), self.px(x1), self.px(y1)
        for y in range(max(0, int(round(Y0))), min(self.size, int(round(Y1)))):
            self.span(y, X0, X1, color)

    def circle(self, cx, cy, r, color):
        CX, CY, R = self.px(cx), self.px(cy), self.px(r)
        for y in range(max(0, int(round(CY - R))), min(self.size, int(round(CY + R)))):
            dy = (y + 0.5) - CY
            d = R * R - dy * dy
            if d <= 0:
                continue
            half = math.sqrt(d)
            self.span(y, CX - half, CX + half, color)


def draw(size, rounded, path):
    c = Canvas(size)
    c.rounded_rect(0, 0, 512, 512, 112 if rounded else 0, BG)

    # awning: 5 white scalloped strips
    for i in range(5):
        sx0 = 96 + i * 66
        c.rounded_rect(sx0, 136, sx0 + 56, 212, 10, WHITE)
        c.circle(sx0 + 28, 212, 28, WHITE)
    # shop body with window and door cut out in orange
    c.rounded_rect(122, 238, 390, 404, 18, WHITE)
    c.rounded_rect(150, 294, 202, 342, 8, DOOR)
    c.rounded_rect(236, 300, 300, 404, 26, DOOR)
    c.rect(236, 372, 300, 404, DOOR)

    write_png(path, size, size, c.rows)
    print('wrote', path, os.path.getsize(path), 'bytes')


os.makedirs(OUT, exist_ok=True)
draw(512, True, os.path.join(OUT, 'icon-512.png'))
draw(192, True, os.path.join(OUT, 'icon-192.png'))
draw(512, False, os.path.join(OUT, 'icon-maskable-512.png'))
draw(180, False, os.path.join(OUT, 'apple-touch-icon.png'))

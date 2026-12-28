"""Make the PWA icons with no third-party libraries (pure Python + zlib).

Run from the project folder:  python3 tools/make-icons.py icons
"""
import math
import os
import struct
import sys
import zlib

OUT = sys.argv[1] if len(sys.argv) > 1 else 'icons'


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
    """Draws at `size * ss` pixels and box-filters down to `size`."""

    def __init__(self, size, ss=4):
        self.size = size
        self.ss = ss
        self.n = size * ss
        self.k = (size * ss) / 512.0
        self.rows = [bytearray(self.n * 4) for _ in range(self.n)]

    def sx(self, v):
        return v * self.k

    def _span(self, y, x0, x1, color):
        n = self.n
        x0 = max(0, min(n, int(round(x0))))
        x1 = max(0, min(n, int(round(x1))))
        if x1 <= x0:
            return
        c = bytes(color)
        self.rows[y][4 * x0:4 * x1] = c * (x1 - x0)

    def gradient_rounded_rect(self, x0, y0, x1, y1, r, top, bottom):
        X0, Y0, X1, Y1, R = self.sx(x0), self.sx(y0), self.sx(x1), self.sx(y1), self.sx(r)
        N = self.n
        for y in range(max(0, int(round(Y0))), min(N, int(round(Y1)))):
            cy = y + 0.5
            inset = 0.0
            if R > 0 and cy < Y0 + R:
                dy = (Y0 + R) - cy
                inset = R - math.sqrt(max(R * R - dy * dy, 0.0))
            elif R > 0 and cy > Y1 - R:
                dy = cy - (Y1 - R)
                inset = R - math.sqrt(max(R * R - dy * dy, 0.0))
            left, right = X0 + inset, X1 - inset
            t = y / max(1, N - 1)
            color = tuple(int(round(top[i] + (bottom[i] - top[i]) * t)) for i in range(3)) + (255,)
            self._span(y, left, right, color)

    def rect(self, x0, y0, x1, y1, color):
        X0, Y0, X1, Y1 = self.sx(x0), self.sx(y0), self.sx(x1), self.sx(y1)
        for y in range(max(0, int(round(Y0))), min(self.n, int(round(Y1)))):
            self._span(y, X0, X1, color)

    def rounded_rect(self, x0, y0, x1, y1, r, color):
        X0, Y0, X1, Y1, R = self.sx(x0), self.sx(y0), self.sx(x1), self.sx(y1), self.sx(r)
        R = min(R, (X1 - X0) / 2, (Y1 - Y0) / 2)
        for y in range(max(0, int(round(Y0))), min(self.n, int(round(Y1)))):
            cy = y + 0.5
            if cy < Y0 + R:
                dy = (Y0 + R) - cy
                half = math.sqrt(max(R * R - dy * dy, 0.0))
                left, right = X0 + R - half, X1 - R + half
            elif cy > Y1 - R:
                dy = cy - (Y1 - R)
                half = math.sqrt(max(R * R - dy * dy, 0.0))
                left, right = X0 + R - half, X1 - R + half
            else:
                left, right = X0, X1
            self._span(y, left, right, color)

    def circle(self, cx, cy, r, color):
        CX, CY, R = self.sx(cx), self.sx(cy), self.sx(r)
        for y in range(max(0, int(round(CY - R))), min(self.n, int(round(CY + R)))):
            dy = (y + 0.5) - CY
            d = R * R - dy * dy
            if d <= 0:
                continue
            half = math.sqrt(d)
            self._span(y, CX - half, CX + half, color)

    def downsample(self, out_size):
        ss = self.ss
        rows = []
        for oy in range(out_size):
            row = bytearray(out_size * 4)
            for ox in range(out_size):
                sr = sg = sb = sa = 0
                for dy in range(ss):
                    buf = self.rows[oy * ss + dy]
                    base = ox * ss * 4
                    for dx in range(ss):
                        i = base + dx * 4
                        a = buf[i + 3]
                        if a:
                            sr += buf[i] * a
                            sg += buf[i + 1] * a
                            sb += buf[i + 2] * a
                            sa += a
                o = ox * 4
                if sa:
                    row[o] = sr // sa
                    row[o + 1] = sg // sa
                    row[o + 2] = sb // sa
                    row[o + 3] = sa // (ss * ss)
            rows.append(row)
        return rows


ORANGE_TOP = (245, 158, 11)
ORANGE_BOTTOM = (217, 119, 6)
WHITE = (255, 255, 255, 255)
DOOR = (180, 83, 9, 255)


def draw(size, rounded, path):
    c = Canvas(size)
    c.gradient_rounded_rect(0, 0, 512, 512, 112 if rounded else 0, ORANGE_TOP, ORANGE_BOTTOM)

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

    rows = c.downsample(size)
    write_png(path, size, size, rows)
    print('wrote', path)


os.makedirs(OUT, exist_ok=True)
draw(512, True, os.path.join(OUT, 'icon-512.png'))
draw(192, True, os.path.join(OUT, 'icon-192.png'))
draw(512, False, os.path.join(OUT, 'icon-maskable-512.png'))
draw(180, False, os.path.join(OUT, 'apple-touch-icon.png'))

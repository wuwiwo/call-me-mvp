#!/usr/bin/env python3
"""生成 PWA 图标（icons/icon-192.png / icon-512.png / icon-maskable-512.png /
apple-touch-icon-180.png）。

为什么自己画：
    仓库里没有任何图标资源（无 png / svg / ico），而项目是**纯前端、无构建步骤**
    的静态站点，不能引入 PIL / cairosvg / sharp 之类的依赖。所以这里只用标准库：
    自己光栅化 + 自己写 PNG（zlib + struct），保证任何人 `python tools/generate-icons.py`
    都能复现出**逐字节相同**的图标（同样的输入 → 同样的输出，无随机数）。

画的是什么（UX 图标重设计）：
    旧图标是「蓝底 + 白色铃铛」—— 铃铛是通知类 App 的通用符号，和本项目
    「轻触一下、对面就响」的具体交互没有关系。新的主方案是**触点 + 涟漪**：
    中心一枚实心触点，外面两圈由内向外渐淡的波纹，语义是「一触，漾开一圈」，
    对应首页那颗被按下的气泡按钮；配色沿用产品自身令牌（象牙纸底 + 暮蓝），
    而不是通用蓝底白字形。

    三种方案都在这里实现，默认 `signal`（已安装的那一版）：
      - signal  象牙底 + 暮蓝触点 + 暮蓝近弧 + 浮光金远弧（主方案：方向感最强，
                金弧把「呼叫发出去」读成一圈光，而不是通用的 Wi-Fi/音量符号）
      - ripple  象牙底 + 暮蓝触点 + 双涟漪（对称版，最克制）
      - solid   暮蓝渐变底 + 白色触点 + 双涟漪（深底版，适合深色桌面）

用法：
    python tools/generate-icons.py                     # 用主方案写 icons/
    python tools/generate-icons.py --variant signal    # 换方案写 icons/
    python tools/generate-icons.py --variant solid --out /tmp/icon-preview
"""

import argparse
import math
import os
import struct
import zlib

# ── 令牌色（与 index.css :root 一致） ───────────────────────────────────────
ACCENT = (0x33, 0x7E, 0xA9)  # --accent      #337ea9
ACCENT_DEEP = (0x2A, 0x6A, 0x8D)  # --accent-deep #2a6a8d
PAPER = (0xFD, 0xFA, 0xF4)  # 象牙纸（--notion-gray #faf7f1 的提亮档）
PAPER_DEEP = (0xF0, 0xE6, 0xD5)  # 纸底暗档（--notion-dark-gray 同族）
GOLD = (0xC6, 0x96, 0x40)  # 浮光金（DESIGN.md §主题：金箔光晕 #c69640）
WHITE = (0xFF, 0xFF, 0xFF)

SS = 4  # 超采样倍数（每像素 SS×SS 次采样 → 抗锯齿）


# ── 形状：全部用「单位坐标」（0..1，相对画布边长），便于任意尺寸复用 ──────────
# 每个形状是 (predicate, bbox)，bbox 用于逐像素快速剔除（否则 512²×16 采样太慢）。


def shape(test, bbox):
    return (test, bbox)


def circle(cx, cy, r):
    r2 = r * r

    def test(x, y):
        dx = x - cx
        dy = y - cy
        return dx * dx + dy * dy <= r2

    return shape(test, (cx - r, cy - r, cx + r, cy + r))


def ring(cx, cy, r_in, r_out):
    ro2, ri2 = r_out * r_out, r_in * r_in

    def test(x, y):
        dx = x - cx
        dy = y - cy
        d = dx * dx + dy * dy
        return ri2 <= d <= ro2

    b = (cx - r_out, cy - r_out, cx + r_out, cy + r_out)
    return shape(test, b)


def arc_ring(cx, cy, r_in, r_out, a0, a1):
    """环的一段（角度制，0° 指向右、顺时针为正，y 轴向下）。"""
    ro2, ri2 = r_out * r_out, r_in * r_in
    # 弧的包围盒按整环给（保守但正确）
    b = (cx - r_out, cy - r_out, cx + r_out, cy + r_out)

    def test(x, y):
        dx = x - cx
        dy = y - cy
        d = dx * dx + dy * dy
        if d < ri2 or d > ro2:
            return False
        a = math.degrees(math.atan2(dy, dx))
        return a >= a0 and a <= a1

    return shape(test, b)


def rounded_rect(left, top, right, bottom, r):
    def test(x, y):
        if x < left or x > right or y < top or y > bottom:
            return False
        cx = min(max(x, left + r), right - r)
        cy = min(max(y, top + r), bottom - r)
        dx = x - cx
        dy = y - cy
        return dx * dx + dy * dy <= r * r

    return shape(test, (left, top, right, bottom))


def polygon(points):
    n = len(points)
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]

    def test(x, y):
        inside = False
        j = n - 1
        for i in range(n):
            xi, yi = points[i]
            xj, yj = points[j]
            if (yi > y) != (yj > y):
                xc = xi + (y - yi) * (xj - xi) / (yj - yi)
                if x < xc:
                    inside = not inside
            j = i
        return inside

    return shape(test, (min(xs), min(ys), max(xs), max(ys)))


def scaled(shapes, scale, cx=0.5, cy=0.5):
    """绕画布中心整体缩放（maskable / apple 的安全区收缩）。

    ⚠️ 这里是**反查**：像素点除以 scale 再交给原形状判断，等价于把图形放大 1/scale。
    写成乘法会把图形放大成 1/scale 倍（0.92 → 实际 1.087），maskable 就会顶出安全圆。
    """

    def place(x, y):
        return cx + (x - cx) / scale, cy + (y - cy) / scale

    out = []
    for test, b in shapes:
        def make(test=test):
            def t(x, y):
                sx, sy = place(x, y)
                return test(sx, sy)

            return t

        out.append(shape(make(), b))
    return out


# ── 三个方案的图层 ────────────────────────────────────────────────────────


def layers_ripple():
    """触点 + 双涟漪（主方案）。"""
    return {
        "bg": (PAPER, PAPER_DEEP),
        "layers": [
            ([ring(0.5, 0.5, 0.312, 0.354)], ACCENT, 0.40),
            ([ring(0.5, 0.5, 0.184, 0.244)], ACCENT, 0.88),
            ([circle(0.5, 0.5, 0.104)], ACCENT_DEEP, 1.0),
        ],
        "extent": 0.354,
    }


def layers_signal():
    """触点 + 向右张开的双弧：呼叫“发出去”的方向感。

    圆心故意定在 0.455 而不是 0.5 —— 弧只向右张开，若圆心居中，整组的视觉重心
    会右偏 0.13，安装到桌面上看起来「图形歪了」。
    """
    cx = 0.455
    return {
        "bg": (PAPER, PAPER_DEEP),
        "layers": [
            ([arc_ring(cx, 0.5, 0.318, 0.360, -60, 60)], GOLD, 0.80),
            ([arc_ring(cx, 0.5, 0.206, 0.260, -60, 60)], ACCENT, 0.90),
            ([circle(cx, 0.5, 0.106)], ACCENT_DEEP, 1.0),
        ],
        "extent": 0.360,
    }


def layers_solid():
    """深底版：暮蓝渐变 + 白色触点与双涟漪。"""
    return {
        "bg": (ACCENT, ACCENT_DEEP),
        "layers": [
            ([ring(0.5, 0.5, 0.312, 0.354)], WHITE, 0.45),
            ([ring(0.5, 0.5, 0.184, 0.244)], WHITE, 0.92),
            ([circle(0.5, 0.5, 0.104)], WHITE, 1.0),
        ],
        "extent": 0.354,
    }


VARIANTS = {
    "ripple": layers_ripple,
    "signal": layers_signal,
    "solid": layers_solid,
}


# ── 光栅化 ──────────────────────────────────────────────────────────────────


def coverage(shapes, x, y, inv):
    """返回 (x, y) 处被 shapes 覆盖的比例（0..1）。x/y 为像素中心坐标。"""
    hits = 0
    step = 1.0 / SS
    for j in range(SS):
        sy = (y + (j + 0.5) * step) * inv
        for i in range(SS):
            sx = (x + (i + 0.5) * step) * inv
            for test, b in shapes:
                if sx < b[0] or sx > b[2] or sy < b[1] or sy > b[3]:
                    continue
                if test(sx, sy):
                    hits += 1
                    break
    return hits / (SS * SS)


def render(size, maskable=False, apple=False, variant="ripple"):
    """返回 RGBA 像素的 bytearray。

    apple=True 是给 iOS 主屏用的 apple-touch-icon：
      - **不允许透明**（iOS 会把透明区域填成黑色，圆角也会自己再切一次，
        于是「圆角图标里套一个圆角方块」）；
      - 图形按 maskable 的安全区收缩，因为 iOS 主屏会把图标裁成 squircle。
    所以底色铺满整块画布（corner=0）、图形走 maskable 的缩放。
    """
    spec = VARIANTS[variant]()
    corner = 0.0 if (maskable or apple) else 0.22
    inset = maskable or apple

    bg = [rounded_rect(0.0, 0.0, 1.0, 1.0, corner)]
    # maskable 的安全区是中心直径 80% 的圆（半径 0.40）：图形最外沿 0.354/0.362
    # 只要按 0.92 收缩就落在 0.333 以内，比旧铃铛的 0.62 更饱满，又不被圆角裁切。
    mark = [
        (scaled(shapes, 0.92) if inset else shapes, color, alpha)
        for shapes, color, alpha in spec["layers"]
    ]

    inv = 1.0 / size
    buf = bytearray(size * size * 4)
    i = 0
    top, bottom = spec["bg"]
    for y in range(size):
        t = y * inv
        br = top[0] + (bottom[0] - top[0]) * t
        bg_c = top[1] + (bottom[1] - top[1]) * t
        bb_c = top[2] + (bottom[2] - top[2]) * t
        for x in range(size):
            a_bg = coverage(bg, x, y, inv)
            if a_bg > 0:
                r, g, b = br, bg_c, bb_c
                # 图层按顺序源覆盖混合；同一层的多个形状取并集（不重复叠 alpha）
                for shapes, color, alpha in mark:
                    a_fg = coverage(shapes, x, y, inv) * alpha
                    if a_fg > 0:
                        r = r + (color[0] - r) * a_fg
                        g = g + (color[1] - g) * a_fg
                        b = b + (color[2] - b) * a_fg
                rr, gg, bb, a = r, g, b, a_bg
            else:
                rr = gg = bb = a = 0.0
            buf[i] = int(rr + 0.5)
            buf[i + 1] = int(gg + 0.5)
            buf[i + 2] = int(bb + 0.5)
            buf[i + 3] = int(a * 255 + 0.5)
            i += 4
    return buf


def write_png(path, width, height, pixels):
    """写 8bit RGBA PNG。width/height 分开传：启动图不是正方形。"""
    stride = width * 4
    raw = bytearray()
    for y in range(height):
        raw.append(0)  # filter type 0（None）
        raw += pixels[y * stride : (y + 1) * stride]

    def chunk(tag, data):
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    blob = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
        + chunk(b"IEND", b"")
    )
    with open(path, "wb") as f:
        f.write(blob)
    return len(blob)


# ── iOS 启动图（apple-touch-startup-image） ─────────────────────────────────
# iOS 在**独立窗口启动的那一瞬间**画的是这里给的静态图，不是 HTML ——
# 没有它就只能拿 background_color 铺一块纯色（底部/顶部没有任何承接，观感上是
# 「白屏一闪」）。图由启动图自己承担：底色 = manifest.background_color 的象牙纸，
# 中间是主方案图形，切到 App 后第一帧的页面底色与它同色，视觉上连成一片。

# 启动图底色 = 默认主题（粘土拟态）的 `--meta-bg`，也就是它页面渐变的**起点**
# amber-100，与 manifest.background_color / theme_color 同值。切到 App 后第一帧
# 的页面左上角就是这个颜色，视觉上连成一片。
# ⚠️ 默认主题改成别的时候，这里要和 manifest 一起改，否则启动图会与首帧断层。
PAPER_BG = (0xFE, 0xF3, 0xC7)

# (宽, 高, CSS 宽, CSS 高, dpr)：iPhone 竖屏常见规格。
# media 查询必须与像素尺寸严格对应，否则 iOS 找不到匹配项 → 退回纯色。
SPLASH_DEVICES = [
    (750, 1334, 375, 667, 2),  # iPhone 6/7/8/SE2/SE3
    (828, 1792, 414, 896, 2),  # iPhone XR / 11
    (1125, 2436, 375, 812, 3),  # iPhone X / XS / 11 Pro
    (1170, 2532, 390, 844, 3),  # iPhone 12 / 13 / 14
    (1179, 2556, 393, 852, 3),  # iPhone 14 Pro / 15 / 15 Pro
    (1284, 2778, 428, 926, 3),  # iPhone 12 / 13 Pro Max
    (1290, 2796, 430, 932, 3),  # iPhone 14 Pro Max / 15 Plus / 15 Pro Max
]

SPLASH_SS = 3  # 启动图只画中间那块图形，采样可以比图标低一档


def placed(shapes, k, cx, cy):
    """把图形整体放大 k 倍并平移到 (cx, cy)（单位都是「画布宽的倍数」）。

    ⚠️ bbox 必须一起变换：原 bbox 是 0..1 单位方块里的坐标，直接拿去当画布坐标
    做剔除会把整个图形判成「不命中」，启动图就只剩一块底色。
    """
    out = []
    for test, b in shapes:
        def make(test=test):
            def t(x, y):
                return test(0.5 + (x - cx) / k, 0.5 + (y - cy) / k)

            return t

        out.append(
            shape(
                make(),
                (
                    cx + (b[0] - 0.5) * k,
                    cy + (b[1] - 0.5) * k,
                    cx + (b[2] - 0.5) * k,
                    cy + (b[3] - 0.5) * k,
                ),
            )
        )
    return out


def render_splash(width, height, variant="signal", mark_ratio=0.34):
    """返回 RGBA 像素（width×height）。

    坐标统一用「画布宽 = 1」的单位：这样图形是等比缩放的，不会被屏幕长宽比拉扁。
    """
    spec = VARIANTS[variant]()
    extent = spec["extent"]
    # 图形外接直径 = mark_ratio × 宽 → 放大倍数 k
    k = (mark_ratio * width / 2.0) / (extent * width)
    cx, cy = 0.5, (height / width) / 2.0

    layers = []
    for shapes, color, alpha in spec["layers"]:
        layers.append((placed(shapes, k, cx, cy), color, alpha))

    # 只扫图形外接矩形（+2px 余量），其余像素直接铺底色 —— 启动图动辄 3.6M 像素，
    # 全画布超采样会慢到不可接受。
    r = extent * k
    x0 = max(0, int((cx - r) * width) - 2)
    x1 = min(width, int((cx + r) * width) + 3)
    y0 = max(0, int((cy - r) * width) - 2)
    y1 = min(height, int((cy + r) * width) + 3)

    buf = bytearray()
    row = bytes(PAPER_BG) + b"\xff"
    for _ in range(width):
        buf += row
    buf = bytearray(buf * height)

    inv = 1.0 / width  # 采样步长同样按宽度归一
    step = 1.0 / SPLASH_SS
    total = SPLASH_SS * SPLASH_SS
    for py in range(y0, y1):
        base = py * width * 4
        for px in range(x0, x1):
            r0, g0, b0 = PAPER_BG
            painted = False
            for shapes, color, alpha in layers:
                hits = 0
                for j in range(SPLASH_SS):
                    sy = (py + (j + 0.5) * step) * inv
                    for i in range(SPLASH_SS):
                        sx = (px + (i + 0.5) * step) * inv
                        for test, b in shapes:
                            if sx < b[0] or sx > b[2] or sy < b[1] or sy > b[3]:
                                continue
                            if test(sx, sy):
                                hits += 1
                                break
                if not hits:
                    continue
                # 逐层源覆盖混合（每层单独采样，弧线边缘才是抗锯齿的）
                a = hits / total * alpha
                r0 = r0 + (color[0] - r0) * a
                g0 = g0 + (color[1] - g0) * a
                b0 = b0 + (color[2] - b0) * a
                painted = True
            if not painted:
                continue
            i4 = base + px * 4
            buf[i4] = int(r0 + 0.5)
            buf[i4 + 1] = int(g0 + 0.5)
            buf[i4 + 2] = int(b0 + 0.5)
            buf[i4 + 3] = 255
    return buf


def splash_media(css_w, css_h, dpr):
    return (
        f"(device-width: {css_w}px) and (device-height: {css_h}px) "
        f"and (-webkit-device-pixel-ratio: {dpr})"
    )


def main():
    ap = argparse.ArgumentParser(description="生成 PWA 图标与 iOS 启动图")
    ap.add_argument("--variant", choices=sorted(VARIANTS), default="signal")
    ap.add_argument("--out", default=None, help="输出目录（默认仓库 icons/）")
    ap.add_argument("--skip-splash", action="store_true", help="只出图标，不出启动图")
    ap.add_argument("--skip-icons", action="store_true", help="只出启动图（改底色时用）")
    args = ap.parse_args()

    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out_dir = args.out or os.path.join(root, "icons")
    os.makedirs(out_dir, exist_ok=True)
    jobs = [
        ("icon-192.png", 192, 192, False, False),
        ("icon-512.png", 512, 512, False, False),
        ("icon-maskable-512.png", 512, 512, True, False),
        # iOS 主屏图标：正方形实底，180×180（iPhone @3x 的标准尺寸）
        ("apple-touch-icon-180.png", 180, 180, False, True),
    ]
    for name, w, h, maskable, apple in jobs:
        if args.skip_icons:
            break
        path = os.path.join(out_dir, name)
        n = write_png(path, w, h, render(w, maskable, apple, args.variant))
        print(f"{name:26s} {w}x{h}  {n} bytes  [{args.variant}]")

    if args.skip_icons:
        print("(skip-icons：图标未重新生成，仓库根副本也保持不变)")
    else:
        # iOS 的默认探测路径是「页面同级目录 /apple-touch-icon.png」——站点部署在
        # GitHub Pages 子路径下时它正好落在仓库根。留一份副本，老 Safari 直接命中。
        root_icon = os.path.join(root, "apple-touch-icon.png")
        with open(os.path.join(out_dir, "apple-touch-icon-180.png"), "rb") as f:
            blob = f.read()
        with open(root_icon, "wb") as f:
            f.write(blob)
        print(f"{'apple-touch-icon.png':26s} 180x180  {len(blob)} bytes  (仓库根副本)")

    if args.skip_splash:
        return
    splash_dir = os.path.join(out_dir, "splash")
    os.makedirs(splash_dir, exist_ok=True)
    for w, h, css_w, css_h, dpr in SPLASH_DEVICES:
        name = f"splash-{w}x{h}.png"
        n = write_png(
            os.path.join(splash_dir, name), w, h, render_splash(w, h, args.variant)
        )
        print(f"{'splash/' + name:26s} {w}x{h}  {n} bytes  [{splash_media(css_w, css_h, dpr)}]")


if __name__ == "__main__":
    main()

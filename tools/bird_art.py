# 도트 새 그림 손질 함수 (build_bird.py 가 씀)
from collections import Counter
from PIL import Image

def eye_closed(im):
    """눈 감은 그림: 흰 테두리 위치로 눈(7x7)을 찾아 검은 눈줄 색으로 덮고 아래로 휜 선(‿)을 긋는다."""
    im = im.copy(); px = im.load(); W, H = im.size
    wh = [(x, y) for y in range(H) for x in range(W) if px[x, y][3] and sum(px[x, y][:3]) > 690]
    mx, my = min(p[0] for p in wh), min(p[1] for p in wh)
    mask = (0x15, 0x0e, 0x19, 255); lid = (0x9a, 0x80, 0x88, 255)
    for y in range(my, my + 5):
        for x in range(mx, mx + 7): px[x, y] = mask
    for x in range(mx + 1, mx + 6): px[x, my + 3] = lid
    px[mx, my + 2] = lid; px[mx + 6, my + 2] = lid
    return im

def lift_tail(im, ang=36, piv=(19.5, 50.5), cut=((11, 47), (24, 51.3)), xmax=24, S=8):
    """가지 위 그림(꼬리가 발 아래로 내려감)을 평평한 바닥용으로: 꼬리만 잘라 뿌리 기준으로 ang도 들어 올린다.
    8배로 키워 돌리고 다수결로 줄인 뒤 외톨이 점·구멍을 정리한다."""
    im = im.convert('RGBA'); W, H = im.size; px = im.load()
    (x0, y0), (x1, y1) = cut
    body = im.copy(); tail = Image.new('RGBA', (W, H), (0, 0, 0, 0)); bp = body.load(); tp = tail.load()
    for y in range(H):
        for x in range(W):
            if px[x, y][3] and x < xmax and y > y0 + (x - x0) * (y1 - y0) / (x1 - x0):
                tp[x, y] = px[x, y]; bp[x, y] = (0, 0, 0, 0)
    rot = tail.resize((W * S, H * S), Image.NEAREST).rotate(-ang, resample=Image.NEAREST, center=(piv[0] * S, piv[1] * S))
    rp = rot.load(); out = Image.new('RGBA', (W, H), (0, 0, 0, 0)); op = out.load(); T = (S - 2) ** 2
    for y in range(H):
        for x in range(W):
            c = Counter(rp[x * S + i, y * S + j] for i in range(1, S - 1) for j in range(1, S - 1))
            col, n = c.most_common(1)[0]
            if col[3] == 0 and n < T * 0.6:
                opq = [(k, v) for k, v in c.items() if k[3]]
                if opq and sum(v for _, v in opq) >= T * 0.45: col = max(opq, key=lambda kv: kv[1])[0]
            op[x, y] = col
    out.alpha_composite(body)
    p = out.load()
    nb = lambda x, y: [p[a, b] for a, b in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)) if 0 <= a < W and 0 <= b < H and p[a, b][3]]
    for _ in range(2):
        ch = []
        for y in range(45, H):
            for x in range(0, 26):
                n = nb(x, y)
                if p[x, y][3] and len(n) <= 1: ch.append((x, y, (0, 0, 0, 0)))
                elif not p[x, y][3] and len(n) >= 3: ch.append((x, y, Counter(n).most_common(1)[0][0]))
        for x, y, c in ch: p[x, y] = c
    return out


def breathe(im, cut=47):
    """잠잘 때 숨 내쉬기: 발(cut 줄 아래)은 두고 몸·머리를 1px 내린다."""
    W, H = im.size; p = im.load(); out = im.copy(); o = out.load()
    for y in range(cut, -1, -1):
        for x in range(W):
            if p[x, y][3] or y + 1 <= cut: o[x, y + 1] = p[x, y]
    for x in range(W): o[x, 0] = (0, 0, 0, 0)
    return out


def eye_center(im):
    p = im.load(); W, H = im.size
    wh = [(x, y) for y in range(H) for x in range(W) if p[x, y][3] and sum(p[x, y][:3]) > 690]
    if not wh: return None
    return sum(a for a, _ in wh) / len(wh), sum(b for _, b in wh) / len(wh)


def shorten_beak(im, target=25, cut=12):
    """3D로 뽑은 그림의 부리를 앉은 그림(눈 중심→부리 끝 25px)과 같은 길이로: 머리 앞(눈+cut) 바로 뒤 몇 칸을 빼고 끝을 당긴다."""
    e = eye_center(im)
    if not e: return im
    p = im.load(); W, H = im.size; ex, ey = e
    rows = [y for y in range(max(0, int(ey) - 6), min(H, int(ey) + 8)) if any(p[x, y][3] for x in range(int(ex + cut), W))]
    if not rows: return im
    tip = max(x for y in rows for x in range(W) if p[x, y][3])
    n = int(round(tip - ex - target))
    if n <= 0: return im
    out = im.copy(); o = out.load(); c0 = int(ex + cut)
    for y in rows:
        for x in range(c0, W): o[x, y] = p[x + n, y] if x + n < W else (0, 0, 0, 0)
    return out

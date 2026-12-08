# 도트 새 그림들을 한 장(atlas)으로 묶고 index.html 안의 BIRD 블록을 바꿔 넣는다.
# 원본: 프로젝트 파일 companion/bird3d/v2 (3D로 뽑은 동작), companion/pixellab (앉은 기본 모습 v3 #1, 가지)
# 사용: python3 tools/build_bird.py [원본 폴더(기본 /mnt/project-files/companion)]
import sys, json, base64, io, os, re
from PIL import Image

SRC = sys.argv[1] if len(sys.argv) > 1 else '/mnt/project-files/companion'
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
V2 = SRC + '/bird3d/v2'
meta = json.load(open(V2 + '/bird3d-anims.json'))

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

frames = {}   # 이름 -> [(그림, 기준점)]
def add(name, ims, anchor):
    frames[name] = [(im.convert('RGBA'), tuple(anchor)) for im in ims]
for n in ['walk', 'hop', 'takeoff', 'flycycle', 'glide', 'landing']:
    m = meta[n]
    add(n, [Image.open('%s/%s_%d.png' % (V2, n, i)) for i in range(m['frames'])], m['anchor'])
perch = Image.open(SRC + '/pixellab/bird1-nobranch.png').convert('RGBA')
add('perch', [perch, eye_closed(perch)], (33, 54))           # 가지 위 기본 모습 (v3 #1), [1] = 눈 감음
stand = frames['walk'][1][0]
add('stand', [stand, eye_closed(stand)], meta['walk']['anchor'])  # 바닥에 선 모습 (걷기 1번), [1] = 눈 감음
branch = Image.open(SRC + '/pixellab/branch-edge.png').convert('RGBA')
add('branch', [branch], (0, 7))                               # 왼쪽 끝 가지, 기준 = 화면 끝·가지 윗면

# 잘라서 줄 단위로 쌓기
items = []
for name, lst in frames.items():
    for i, (im, anc) in enumerate(lst):
        bb = im.getbbox(); crop = im.crop(bb)
        items.append([name, i, crop, bb[0] - anc[0], bb[1] - anc[1]])
AW = 512; x = y = rowh = 0
for it in sorted(items, key=lambda it: -it[2].height):
    c = it[2]
    if x + c.width > AW: x, y, rowh = 0, y + rowh + 1, 0
    it.append((x, y)); x += c.width + 1; rowh = max(rowh, c.height)
AH = y + rowh
atlas = Image.new('RGBA', (AW, AH), (0, 0, 0, 0))
out = {}
for name, i, c, dx, dy, (ax, ay) in items:
    atlas.paste(c, (ax, ay))
    out.setdefault(name, [None] * len(frames[name]))[i] = [ax, ay, c.width, c.height, dx, dy]
os.makedirs(ROOT + '/assets', exist_ok=True)
atlas.save(ROOT + '/assets/bird-atlas.png', optimize=True)
buf = io.BytesIO(); atlas.save(buf, 'PNG', optimize=True)
b64 = base64.b64encode(buf.getvalue()).decode()
roots = {n: meta[n]['root'] for n in ['takeoff', 'landing', 'flycycle']}
data = {'frames': out, 'root': roots, 'flight': meta['flight_motion']['constants'], 'pxm': meta['flight_motion']['px_per_m_1x'],
        'ground': {'walk_ms': meta['ground_motion']['walk']['frame_ms'], 'walk_px': meta['ground_motion']['walk']['px_per_frame_1x'],
                   'hop_ms': meta['ground_motion']['hop']['frame_ms'], 'hop_dx': meta['ground_motion']['hop']['dx_px_1x']}}
json.dump(data, open(ROOT + '/assets/bird-atlas.json', 'w'), separators=(',', ':'))
block = '/* <bird-atlas> tools/build_bird.py 가 만든 부분: 손으로 고치지 말 것 */\nconst BIRD = %s;\nBIRD.png = "data:image/png;base64,%s";\n/* </bird-atlas> */' % (json.dumps(data, separators=(',', ':')), b64)
p = ROOT + '/index.html'; html = open(p, encoding='utf-8').read()
html2, n = re.subn(r'/\* <bird-atlas>.*?</bird-atlas> \*/', lambda m: block, html, flags=re.S)
if n != 1: sys.exit('index.html 에 /* <bird-atlas> ... </bird-atlas> */ 표시가 없어요')
open(p, 'w', encoding='utf-8').write(html2)
print('atlas', AW, 'x', AH, len(buf.getvalue()), 'bytes,', len(items), 'frames')

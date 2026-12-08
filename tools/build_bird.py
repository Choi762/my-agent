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

from bird_art import eye_closed, lift_tail, breathe, shorten_beak

frames = {}   # 이름 -> [(그림, 기준점)]
def add(name, ims, anchor):
    frames[name] = [(im.convert('RGBA'), tuple(anchor)) for im in ims]
for n in ['walk', 'hop', 'takeoff', 'flycycle', 'glide', 'landing']:
    m = meta[n]
    # 3D 그림은 부리가 1~2px 길어 앉은 그림 길이(눈→부리 끝 25px)에 맞춘다 (2026-12-08 사용자: 날 때 부리가 길어 보임)
    add(n, [shorten_beak(Image.open('%s/%s_%d.png' % (V2, n, i)).convert('RGBA')) for i in range(m['frames'])], m['anchor'])
perch = Image.open(SRC + '/pixellab/bird1-nobranch.png').convert('RGBA')
add('perch', [perch, eye_closed(perch)], (33, 54))           # 가지 위 기본 모습 (v3 #1), [1] = 눈 감음
stand = lift_tail(perch)
add('stand', [stand, eye_closed(stand)], (33, 55))           # 바닥에 선 모습 = 가지 위 그림에서 꼬리만 들어 올림, 기준 = 발가락 바로 아래 줄
sleep = Image.open(SRC + '/pixellab/sleep/sleep.png').convert('RGBA')   # PixelLab Edit image로 1번 그림을 잠든 모습으로 (2026-12-08)
sleep2 = breathe(sleep)                                       # 숨 내쉴 때: 몸·머리 1px 내려감
add('sleep', [sleep, sleep2], (33, 54))                       # 가지 위에서 잠
add('sleepg', [lift_tail(sleep), lift_tail(sleep2)], (33, 55))  # 바닥에서 잠 (꼬리 들어 올림)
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

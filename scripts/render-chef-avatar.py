# -*- coding: utf-8 -*-
"""同步小程序 components/chef-avatar 的 Canvas 绘制逻辑，渲染原型静态头像 chef-avatar.png。
用法：python scripts/render-chef-avatar.py [输出路径] [边长px] [时间t]
"""
import os, sys, re, subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COMP = os.path.join(ROOT, 'miniprogram', 'components', 'chef-avatar', 'index.js')
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'prototype', 'assets', 'chef-avatar.png')
SIZE = int(sys.argv[2]) if len(sys.argv) > 2 else 104
T = sys.argv[3] if len(sys.argv) > 3 else '300'
EDGE = r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'

src = open(COMP, encoding='utf-8').read()
# 提取常量与辅助函数 + draw(t) 方法体
head = src[src.index('const INK'):src.index('Component({')]
m = re.search(r'    draw\(t\) \{(.*?)\n    \}\s*\n  \}\s*\n\}\);', src, re.S)
assert m, '无法提取 draw(t)'
draw_body = m.group(1)

html_path = os.path.join(ROOT, '.cache', 'chef-avatar-render.html')
html = f'''<!doctype html><html><head><meta charset="utf-8"><style>html,body{{margin:0;background:#faf6ef}}canvas{{display:block}}</style></head><body>
<canvas id="cv" width="{SIZE*2}" height="{SIZE*2}" style="width:{SIZE}px;height:{SIZE}px"></canvas><script>
{head}
const comp = {{ draw(t) {{{draw_body}
}} }};
const c=document.getElementById('cv'); const ctx=c.getContext('2d');
comp._ctx=ctx; comp._w={SIZE}; comp._h={SIZE}; comp._dpr=2;
comp.draw({T});
</script></body></html>'''
open(html_path, 'w', encoding='utf-8').write(html)
raw = OUT + '.raw.png'
subprocess.run([EDGE, '--headless=new', '--disable-gpu', '--hide-scrollbars',
                '--default-background-color=faf6ef', '--force-device-scale-factor=1',
                f'--window-size={SIZE},{SIZE}', '--screenshot=' + raw,
                'file:///' + html_path.replace('\\', '/')],
               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=90)
from PIL import Image
Image.open(raw).convert('RGBA').save(OUT)
print('WROTE', OUT)

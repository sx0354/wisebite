# -*- coding: utf-8 -*-
"""把 prototype.html 的每张原型截图渲染成 PNG（Edge 无头 + 底部留白自动裁切）。"""
import os
import subprocess
import sys
from PIL import Image

ROOT = os.path.dirname(os.path.abspath(__file__))
HTML = os.path.join(ROOT, "prototype.html")
RAW = os.path.join(ROOT, "_raw")
OUT = os.path.join(ROOT, "screens")
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
BG = (238, 241, 242)

SHOTS = [
    ("profile", "01-我的档案-P04"),
    ("chat-home", "02-对话首页"),
    ("menu-card", "03-菜单推荐卡"),
    ("followup", "04-记录与查询"),
    ("followup-empty", "05-记录页空态"),
    ("family", "06-家庭管理"),
    ("reminder", "07-定时提醒-P07"),
    ("push-settings", "08-次日菜谱推送-P08"),
    ("menu-detail", "09-菜单详情-P10"),
    ("takeout", "10-单人餐与外卖-P12"),
    ("shopping", "11-食材清单-P11"),
    ("settings", "12-设置与隐私-P13"),
    ("voice-vital", "13-语音记录"),
    ("health-prefs", "14-健康与偏好档案"),
    ("reason-closeup", "15-营养配餐说明与操作区"),
    ("dish", "19-菜品做法详情页"),
    ("push-card", "16-每日推送卡"),
    ("confirm-card", "17-确认卡"),
    ("reminder-done", "18-提醒完成卡"),
]


def render(shot):
    os.makedirs(RAW, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    raw = os.path.join(RAW, shot + ".png")
    url = "file:///" + HTML.replace("\\", "/") + "?shot=" + shot
    cmd = [
        EDGE, "--headless=new", "--disable-gpu", "--hide-scrollbars",
        "--force-device-scale-factor=2", "--window-size=440,2600",
        "--screenshot=" + raw, url,
    ]
    subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=90)
    im = Image.open(raw).convert("RGB")
    # 找到与背景色不同的内容包围盒
    w, h = im.size
    px = im.load()
    minx, miny, maxx, maxy = w, h, -1, -1
    for y in range(h):
        row_last = -1
        for x in range(w):
            r, g, b = px[x, y]
            if abs(r - BG[0]) + abs(g - BG[1]) + abs(b - BG[2]) > 12:
                if x < minx:
                    minx = x
                if x > row_last:
                    row_last = x
        if row_last >= 0:
            if y < miny:
                miny = y
            if y > maxy:
                maxy = y
            if row_last > maxx:
                maxx = row_last
    if maxx < 0:
        raise RuntimeError("empty render: " + shot)
    pad = 32  # 16px CSS
    box = (max(0, minx - pad), max(0, miny - pad), min(w, maxx + pad + 1), min(h, maxy + pad + 1))
    out = im.crop(box)
    return out


def main():
    only = sys.argv[1:] if len(sys.argv) > 1 else None
    for shot, name in SHOTS:
        if only and shot not in only:
            continue
        im = render(shot)
        dst = os.path.join(OUT, name + ".png")
        im.save(dst, "PNG")
        print(name, im.size)


if __name__ == "__main__":
    main()

# -*- coding: utf-8 -*-
"""知食女厨师 · Notion About 白板人物风逐帧动图
风格：黑白手绘线稿（粗墨线）+ 少量品牌色（围裙绿、勺子/星光黄、腮红珊瑚），
动作：颠勺抛菜、挥手、点头、眨眼、帽檐/蒸汽/星光律动。
输出：miniprogram/assets/images/chef-girl.gif（欢迎页）+ chef-girl.png（首帧静态）
运行：python scripts/build-chef-gif.py
"""
import os, math, subprocess, shutil

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TMP = os.path.join(ROOT, ".cache", "chef-frames")
OUT_GIF = os.path.join(ROOT, "miniprogram", "assets", "images", "chef-girl.gif")
OUT_PNG = os.path.join(ROOT, "miniprogram", "assets", "images", "chef-girl.png")
BAK = os.path.join(ROOT, ".cache", "chef-girl-old.png")
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"

INK = "#242220"
CREAM = "#FFFDF6"
YELLOW = "#FFC24B"
GREEN = "#2FB57A"
CORAL = "#FF8D7E"
WHITE = "#FFFFFF"
PAN = "#FFF9EE"
BROWN = "#C98B5A"

W, H = 360, 440
FRAMES = 18
TAU = math.pi * 2


def star4(cx, cy, r, fill=YELLOW, sw=3.2, rot=0):
    k = r * 0.30
    s = (f'<path d="M{cx} {cy-r} Q{cx+k} {cy-k} {cx+r} {cy} Q{cx+k} {cy+k} {cx} {cy+r} '
         f'Q{cx-k} {cy+k} {cx-r} {cy} Q{cx-k} {cy-k} {cx} {cy-r} Z" fill="{fill}" stroke="{INK}" stroke-width="{sw}"/>')
    return f'<g transform="rotate({rot} {cx} {cy})">{s}</g>'


def frame_svg(i):
    p = i / FRAMES  # 0..1
    a = p * TAU
    bob = math.sin(a) * 4.0
    tilt = math.sin(a + 0.6) * 2.4
    # 挥手：主循环 + 二次谐波，显得轻快
    wave_upper = math.sin(a * 2) * 7.5
    wave_fore = math.sin(a * 2 + 0.9) * 14
    pan_lift = math.sin(a + 1.4) * 4
    pan_tilt = math.sin(a + 1.1) * 5
    # 抛菜：每循环一次（前 12 帧腾空，后 6 帧落回锅里）
    if i <= 12:
        u = i / 12.0
        jump = math.sin(math.pi * u) * 78
        veg_rot = -18 + u * 150
        veg_x = 34 - u * 6
        spark_a = math.sin(math.pi * u)
    else:
        jump = 0.0
        veg_rot = 0
        veg_x = 34
        spark_a = 0.0
    blink = i in (8, 9)
    mouth_open = 0.55 + 0.45 * math.sin(a * 2 + 0.4)  # 0..1
    foot_tap = max(0.0, math.sin(a + 0.3)) * 4

    shadow_scale = 1 - 0.05 * math.sin(a)

    parts = []
    A = parts.append
    A(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" fill="none" stroke-linecap="round" stroke-linejoin="round">')

    # 地面线 + 影子
    A(f'<ellipse cx="180" cy="405" rx="{92*shadow_scale:.1f}" ry="10" fill="#242220" opacity=".09"/>')
    A(f'<path d="M40 405 H322" stroke="{INK}" stroke-width="4.5"/>')

    # 腿与鞋（黑色线稿腿，白袜黑鞋，右脚轻点地）
    A('<g>')
    A(f'<path d="M157 330 Q154 362 150 {380}" stroke="{INK}" stroke-width="10"/>')
    A(f'<path d="M203 330 Q207 360 213 {380 - foot_tap:.1f}" stroke="{INK}" stroke-width="10"/>')
    A(f'<path d="M140 378 h22 v10 h-22 z" fill="{WHITE}" stroke="{INK}" stroke-width="4" transform="rotate(4 151 383)"/>')
    A(f'<path d="M203 {378-foot_tap:.1f} h22 v10 h-22 z" fill="{WHITE}" stroke="{INK}" stroke-width="4" transform="rotate(-6 214 {383-foot_tap:.1f})"/>')
    A(f'<ellipse cx="144" cy="394" rx="20" ry="9.5" fill="{INK}" transform="rotate(4 144 394)"/>')
    A(f'<ellipse cx="219" cy="{394-foot_tap:.1f}" rx="20" ry="9.5" fill="{INK}" transform="rotate(-8 219 {394-foot_tap:.1f})"/>')
    A('</g>')

    # 身体整体（轻微上下弹跳）
    A(f'<g transform="translate(0 {bob:.2f})">')

    # 左臂（画面左，端锅颠勺）：肩→肘→手，随颠勺微抬
    A('<g transform="rotate(%.2f 150 212)">' % (-pan_lift * 0.6))
    A(f'<path d="M150 212 Q120 224 102 240" stroke="{INK}" stroke-width="10"/>')
    A('</g>')
    A(f'<g transform="translate(0 {-pan_lift*0.5:.2f})">')
    # 锅柄 + 锅
    A(f'<g transform="rotate({pan_tilt:.2f} 40 246)">')
    A(f'<path d="M104 242 L76 250" stroke="{INK}" stroke-width="13"/>')
    A(f'<path d="M104 242 L76 250" stroke="{YELLOW}" stroke-width="6"/>')
    A(f'<path d="M4 236 Q6 266 40 270 Q72 268 78 240 Q70 228 40 228 Q12 228 4 236 Z" fill="{PAN}" stroke="{INK}" stroke-width="6.5"/>')
    A(f'<path d="M12 240 Q40 234 70 240" stroke="{INK}" stroke-width="3.5" opacity=".55"/>')
    # 锅内小番茄（静止）
    A(f'<circle cx="56" cy="246" r="9" fill="{CORAL}" stroke="{INK}" stroke-width="4"/>')
    A(f'<path d="M53 247 q3 3 6 0" stroke="{INK}" stroke-width="2.6"/>')
    # 抛起的西兰花
    A(f'<g transform="translate({veg_x:.1f} {-jump:.1f}) rotate({veg_rot:.1f} 34 228)">')
    A(f'<path d="M34 236 V250" stroke="{INK}" stroke-width="8"/>')
    A(f'<circle cx="24" cy="228" r="11" fill="{GREEN}" stroke="{INK}" stroke-width="4.5"/>')
    A(f'<circle cx="43" cy="226" r="12" fill="{GREEN}" stroke="{INK}" stroke-width="4.5"/>')
    A(f'<circle cx="34" cy="216" r="12" fill="{GREEN}" stroke="{INK}" stroke-width="4.5"/>')
    A('</g>')
    A('</g>')
    A('</g>')

    # 脖子：先画肤色颈部，确保头与身体在任何点头/歪头角度下都连为一体、不出现空隙
    A(f'<rect x="168" y="156" width="24" height="36" rx="10" fill="{CREAM}" stroke="{INK}" stroke-width="5.5"/>')
    # 连衣裙（黑色剪影，领口上提与头部叠合）+ 白围裙 + 绿腰带
    A(f'<path d="M152 180 Q180 168 208 180 L206 238 Q234 276 238 326 Q208 340 180 338 Q150 340 122 326 Q128 276 154 238 Z" fill="{INK}"/>')
    # 白色小翻领
    A(f'<path d="M164 180 Q180 192 196 180 Q188 198 180 199 Q172 198 164 180 Z" fill="{CREAM}" stroke="{INK}" stroke-width="4"/>')
    # 围裙（白底 + 墨线 + 绿腰带 + 小口袋）
    A(f'<path d="M159 208 H201 V248 H159 Z" fill="{WHITE}" stroke="{INK}" stroke-width="4.5"/>')
    A(f'<path d="M146 248 H214 Q226 292 224 330 Q202 338 180 336 Q158 338 136 330 Q134 292 146 248 Z" fill="{WHITE}" stroke="{INK}" stroke-width="4.5"/>')
    A(f'<rect x="143" y="242" width="74" height="13" rx="6.5" fill="{GREEN}" stroke="{INK}" stroke-width="4.5"/>')
    A(f'<rect x="164" y="286" width="32" height="26" rx="7" fill="#EEF9F3" stroke="{INK}" stroke-width="3.8"/>')
    A(f'<path d="M174 296 q6 -6 12 0 q-6 7 -12 0 Z" fill="{GREEN}" stroke="{INK}" stroke-width="2.6"/>')
    A(f'<path d="M164 288 l-4 -8 M196 288 l4 -8" stroke="{INK}" stroke-width="3.2"/>')

    # 右臂（画面右，挥手拿木勺）：肩→肘→手，分两段摆动
    A(f'<g transform="rotate({wave_upper:.2f} 208 206)">')
    A(f'<path d="M208 206 Q240 200 252 186" stroke="{INK}" stroke-width="10"/>')
    A(f'<g transform="rotate({wave_fore:.2f} 252 186)">')
    A(f'<path d="M252 186 Q262 164 264 148" stroke="{INK}" stroke-width="10"/>')
    # 木勺（黄勺头）
    A(f'<path d="M264 150 L282 110" stroke="{INK}" stroke-width="10"/>')
    A(f'<path d="M264 150 L282 110" stroke="{YELLOW}" stroke-width="5"/>')
    A(f'<ellipse cx="286" cy="99" rx="13" ry="17" fill="{YELLOW}" stroke="{INK}" stroke-width="5" transform="rotate(24 286 99)"/>')
    # 手（小圆+手指线）
    A(f'<circle cx="263" cy="149" r="9.5" fill="{CREAM}" stroke="{INK}" stroke-width="4.5"/>')
    A(f'<path d="M256 146 q-6 -2 -6 -8 M262 140 q-2 -7 3 -10" stroke="{INK}" stroke-width="3.6"/>')
    A('</g>')
    A('</g>')
    # 挥手动作线
    off = math.sin(a * 2 + 0.9) * 10
    A(f'<path d="M304 {116+off:.1f} q8 -8 4 -18 M316 {134+off:.1f} q9 -6 8 -16" stroke="{INK}" stroke-width="3.6"/>')

    # 头部组：下移与领口叠合（头身一体）+ 轻歪头 + 点头
    A(f'<g transform="translate(0 9) rotate({tilt:.2f} 180 158)">')
    # 后发（黑发团）+ 丸子头
    A(f'<circle cx="180" cy="126" r="47" fill="{INK}"/>')
    A(f'<circle cx="224" cy="108" r="17" fill="{INK}"/>')
    A(f'<path d="M217 98 q8 -5 14 2" stroke="{GREEN}" stroke-width="5"/>')
    # 脸
    A(f'<circle cx="180" cy="132" r="41" fill="{CREAM}" stroke="{INK}" stroke-width="5.5"/>')
    # 刘海
    A(f'<path d="M139 136 Q133 88 180 86 Q227 88 221 136 Q212 112 196 102 Q186 116 168 106 Q154 114 146 132 Z" fill="{INK}"/>')
    # 厨师帽（三朵云 + 帽箍），随点头轻晃
    A(f'<g transform="rotate({tilt*0.8:.2f} 180 96)">')
    A(f'<circle cx="146" cy="84" r="19" fill="{WHITE}" stroke="{INK}" stroke-width="5.5"/>')
    A(f'<circle cx="180" cy="72" r="23" fill="{WHITE}" stroke="{INK}" stroke-width="5.5"/>')
    A(f'<circle cx="212" cy="84" r="19" fill="{WHITE}" stroke="{INK}" stroke-width="5.5"/>')
    A(f'<rect x="136" y="92" width="88" height="20" rx="9" fill="{WHITE}" stroke="{INK}" stroke-width="5.5"/>')
    # 帽子褶线
    A(f'<path d="M162 84 q4 4 0 8 M180 78 q5 3 0 9 M198 84 q-4 4 0 8" stroke="{INK}" stroke-width="3" opacity=".5"/>')
    A('</g>')
    # 五官
    if blink:
        A(f'<path d="M157 134 q5 4 10 0 M193 134 q5 4 10 0" stroke="{INK}" stroke-width="4.2"/>')
    else:
        A(f'<circle cx="162" cy="133" r="4" fill="{INK}"/>')
        A(f'<circle cx="198" cy="133" r="4" fill="{INK}"/>')
        A(f'<circle cx="161" cy="132" r="1.2" fill="{WHITE}"/>')
        A(f'<circle cx="197" cy="132" r="1.2" fill="{WHITE}"/>')
    A(f'<path d="M155 121 q7 -5 14 -1 M191 120 q7 -4 14 1" stroke="{INK}" stroke-width="3.4"/>')
    # 腮红
    A(f'<ellipse cx="151" cy="148" rx="7" ry="4" fill="{CORAL}" opacity=".7"/>')
    A(f'<ellipse cx="209" cy="148" rx="7" ry="4" fill="{CORAL}" opacity=".7"/>')
    # 嘴（随节拍张合的小笑口）
    mw = 9 + mouth_open * 3
    mh = 5 + mouth_open * 6
    A(f'<path d="M{180-mw} 148 Q180 146 {180+mw} 148 Q{180+mw-2} {148+mh} 180 {148+mh} Q{180-mw+2} {148+mh} {180-mw} 148 Z" fill="{INK}"/>')
    if mouth_open > 0.55:
        A(f'<path d="M{180-mw*0.45} {148+mh*0.72} Q180 {148+mh*0.3} {180+mw*0.45} {148+mh*0.72} Q180 {148+mh*1.02} {180-mw*0.45} {148+mh*0.72} Z" fill="{CORAL}"/>')
    A('</g>')

    # 蒸汽（随颠勺摆动）+ 星光 + 飞溅小点
    st = math.sin(a * 2) * 4
    A(f'<g opacity="{0.55 + 0.35*abs(math.sin(a*2)):.2f}">')
    A(f'<path d="M24 210 q-10 -12 2 -22 q10 -8 2 -18" stroke="{INK}" stroke-width="3.6"/>')
    A(f'<path d="M56 210 q-10 -12 2 -22 q10 -8 2 -18" stroke="{INK}" stroke-width="3.6"/>')
    A('</g>')
    # 抛菜峰值星光
    if spark_a > 0.15:
        A(star4(34, 140 - jump * 0.15, 13 * spark_a + 4, YELLOW, 3.4, rot=10 + i * 12))
        A(star4(78, 196 - jump * 0.2, 9 * spark_a + 3, CORAL if False else YELLOW, 3.0, rot=-14 - i * 8))
        A(f'<path d="M8 {236-jump*0.7:.1f} l-6 4 M60 {228-jump*0.72:.1f} l8 3" stroke="{INK}" stroke-width="3" opacity="{spark_a:.2f}"/>')
    # 头部周围小星（轻微呼吸闪烁）
    tw = 0.45 + 0.35 * (0.5 + 0.5 * math.sin(a * 2 + 1.0))
    A(f'<g opacity="{tw:.2f}">{star4(96, 66, 11, YELLOW, 3.2, rot=8)}</g>')
    A(f'<g opacity="{0.9 - tw*0.5:.2f}">{star4(292, 70, 9, GREEN, 3.0, rot=-10)}</g>')
    A(f'<g opacity="{tw:.2f}">{star4(304, 190, 8, CORAL, 3.0, rot=12)}</g>')

    A('</g>')  # body bob
    A('</svg>')
    return "".join(parts)


def render_frame(i):
    svg = frame_svg(i)
    html = os.path.join(TMP, f"f{i:02d}.html")
    with open(html, "w", encoding="utf-8") as f:
        f.write('<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:transparent}svg{display:block}</style></head><body>' + svg + '</body></html>')
    raw = os.path.join(TMP, f"f{i:02d}.png")
    cmd = [EDGE, "--headless=new", "--disable-gpu", "--hide-scrollbars",
           "--default-background-color=00000000", "--force-device-scale-factor=2",
           f"--window-size={W},{H}", "--screenshot=" + raw, "file:///" + html.replace("\\", "/")]
    subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=90)
    im = Image.open(raw).convert("RGBA").resize((W, H), Image.LANCZOS)
    return im


def main():
    os.makedirs(TMP, exist_ok=True)
    if os.path.exists(OUT_PNG) and not os.path.exists(BAK):
        shutil.copy2(OUT_PNG, BAK)
    frames = []
    for i in range(FRAMES):
        frames.append(render_frame(i))
        print("frame", i + 1, "/", FRAMES, flush=True)

    # 统一透明底调色板，避免每帧抖动
    gif_frames = []
    for im in frames:
        rgba = im.convert("RGBA")
        alpha = rgba.split()[3]
        # 半透明像素（影子、腮红）转到近白底上，避免 GIF 1-bit 透明出现黑边
        bg = Image.new("RGBA", rgba.size, (250, 246, 239, 255))
        comp = Image.alpha_composite(bg, rgba)
        comp = comp.convert("RGB").quantize(colors=96, method=Image.MEDIANCUT)
        gif_frames.append(comp)

    gif_frames[0].save(OUT_GIF, save_all=True, append_images=gif_frames[1:],
                       duration=85, loop=0, optimize=True, disposal=2)
    frames[0].save(OUT_PNG, "PNG", optimize=True)
    print("GIF bytes:", os.path.getsize(OUT_GIF), "frames:", len(frames))


if __name__ == "__main__":
    main()

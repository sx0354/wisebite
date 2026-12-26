# -*- coding: utf-8 -*-
"""为方案类 docx 的页脚补上「第 X 页 / 共 Y 页」页码域（PAGE / NUMPAGES）。
用法: python scripts/add-footer-pagenum.py <docx> [<docx> ...]
特性: 幂等（已有 PAGE 域的页脚跳过）；保留原 zip 条目与其它内容；写入前自动备份到 .cache/doc-backup/。
后续任何文档修订脚本若重写页脚，必须保留/重新调用本脚本，确保页脚始终含页码。
"""
import os, re, shutil, sys, time, zipfile

def has_page_field(xml: str) -> bool:
    return ("PAGE" in xml and ("instrText" in xml or "fldSimple" in xml))

def field_rpr(font_hint=True):
    return ('<w:rPr><w:rFonts w:hint="eastAsia"/><w:color w:val="5B6573"/><w:sz w:val="18"/></w:rPr>')

def page_fragments():
    rpr = field_rpr()
    return (
        f'<w:r>{rpr}<w:t xml:space="preserve">   第 </w:t></w:r>'
        f'<w:fldSimple w:instr=" PAGE "><w:r>{rpr}<w:t>1</w:t></w:r></w:fldSimple>'
        f'<w:r>{rpr}<w:t xml:space="preserve"> 页 / 共 </w:t></w:r>'
        f'<w:fldSimple w:instr=" NUMPAGES "><w:r>{rpr}<w:t>1</w:t></w:r></w:fldSimple>'
        f'<w:r>{rpr}<w:t xml:space="preserve"> 页</w:t></w:r>'
    )

def patch_footer(xml: str) -> str:
    if has_page_field(xml):
        return xml
    frag = page_fragments()
    # 有正文：在最后一个段落结尾 </w:p> 前追加（保留居中/样式）
    idx = xml.rfind('</w:p>')
    if idx > 0:
        return xml[:idx] + frag + xml[idx:]
    # 没有段落：插入一个居中段落
    p = f'<w:p><w:pPr><w:jc w:val="center"/></w:pPr>{frag}</w:p>'
    j = xml.rfind('</w:ftr>')
    return xml[:j] + p + xml[j:] if j > 0 else xml

def process(path: str):
    bak_dir = os.path.join(os.path.dirname(os.path.abspath(path)), ".cache", "doc-backup")
    os.makedirs(bak_dir, exist_ok=True)
    bak = os.path.join(bak_dir, os.path.basename(path) + ".pre-pagenum.bak")
    if not os.path.exists(bak):
        shutil.copy2(path, bak)
    tmp = path + ".tmp"
    changed = []
    with zipfile.ZipFile(path, "r") as zin, zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            if re.match(r"word/footer\d*\.xml$", item.filename):
                xml = data.decode("utf-8")
                new = patch_footer(xml)
                if new != xml:
                    changed.append(item.filename)
                    data = new.encode("utf-8")
            zout.writestr(item, data)
    if changed:
        os.replace(tmp, path)
    else:
        os.remove(tmp)
    print(("patched " if changed else "skip   ") + os.path.basename(path) + (" -> " + ",".join(changed) if changed else " (已含页码)"))

if __name__ == "__main__":
    for p in sys.argv[1:]:
        process(p)

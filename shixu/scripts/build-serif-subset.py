#!/usr/bin/env python3
"""重新生成「TeaHour Serif」内嵌字体子集。

字表 = font-chars/base.txt（现有界面/标点）
     ∪ font-chars/common-2500.txt（通用规范汉字表一级前 2500 字）
     ∪ font-chars/extra.txt（生产茶单与门店文案用字，含二级字如 馥、竺、柚）

字源固定为 @fontsource/noto-serif-sc 5.0.0 的 chinese-simplified 400
（SIL OFL 1.1，许可证见 apps/miniprogram/src/styles/fonts/LICENSE-NotoSerifSC.txt）。
首次运行下载到 ~/.cache/fullyu 并做 SHA-256 校验。

输出：
  apps/miniprogram/src/styles/fonts/TeaHourSerif.woff2   H5 直接加载
  apps/miniprogram/src/styles/serif-font.css             小程序 base64 内嵌

新增商品名后：把新字补进 extra.txt，再跑一次本脚本。
"""
from __future__ import annotations

import base64
import hashlib
import os
import sys
import tempfile
import urllib.request
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

SOURCE_URL = (
    "https://cdn.jsdelivr.net/npm/@fontsource/noto-serif-sc@5.0.0"
    "/files/noto-serif-sc-chinese-simplified-400-normal.woff2"
)
SOURCE_SHA256 = "f76a4c2b177d8fe6b3a15197e17c0d2dd26129b7af99b7e1cf1a77fe9215cdb5"

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parents[1]
CHARS_DIR = SCRIPT_DIR / "font-chars"
STYLES_DIR = REPO_ROOT / "shixu/apps/miniprogram/src/styles"
CACHE_DIR = Path.home() / ".cache/fullyu"

CSS_PATH = STYLES_DIR / "serif-font.css"
WOFF2_PATH = STYLES_DIR / "fonts/TeaHourSerif.woff2"

CSS_HEADER = """/* 品牌衬线字体：Noto Serif SC Regular 子集（SIL Open Font License 1.1，
   许可证见同目录 fonts/LICENSE-NotoSerifSC.txt）。
   由 shixu/scripts/build-serif-subset.py 生成，勿手改。
   字表：现有界面用字 + 通用规范汉字表一级前 2500 字 + 生产茶单用字
   （font-chars/{chars}，共 {glyphs} 个字符）。
   内嵌 base64 的原因：iOS 有宋体、Android 往往只有黑体，系统字族无法保证
   「这一刻，想怎么过？」与首页系列图一致。字表外生僻字自动回退系统衬线
   （iOS Songti SC / Windows SimSun / Android 默认），不会阻塞显示。 */
"""


def read_chars() -> set[str]:
    chars: set[str] = set()
    for name in ("base.txt", "common-2500.txt", "extra.txt"):
        chars |= set((CHARS_DIR / name).read_text(encoding="utf-8"))
    return {c for c in chars if c.strip()}


def ensure_source() -> Path:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    path = CACHE_DIR / "noto-serif-sc-5.0.0-chinese-simplified-400.woff2"
    if not path.exists():
        print(f"下载字源 {SOURCE_URL}")
        with urllib.request.urlopen(SOURCE_URL, timeout=120) as resp:
            path.write_bytes(resp.read())
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest != SOURCE_SHA256:
        sys.exit(f"字源校验失败：{path} sha256={digest}")
    return path


def build(source: Path, chars: set[str]) -> bytes:
    font = TTFont(source)
    available = set(font.getBestCmap())
    missing = sorted(c for c in chars if ord(c) not in available)
    if missing:
        sys.exit(f"字源缺少以下字符，需换字源或从字表移除：{''.join(missing)}")

    opts = subset.Options()
    opts.flavor = "woff2"
    opts.hinting = False
    opts.layout_features = []
    opts.desubroutinize = True
    opts.recalc_timestamp = False

    for table in ("DSIG", "VDMX", "hdmx", "LTSH"):
        if table not in opts.drop_tables:
            opts.drop_tables.append(table)

    subsetter = subset.Subsetter(options=opts)
    subsetter.populate(unicodes=[ord(c) for c in chars])
    subsetter.subset(font)

    with tempfile.NamedTemporaryFile(suffix=".woff2", delete=False) as tmp:
        tmp_path = Path(tmp.name)
    try:
        font.flavor = "woff2"
        font.save(tmp_path)
        data = tmp_path.read_bytes()
    finally:
        tmp_path.unlink(missing_ok=True)

    return data


def verify(data: bytes, chars: set[str]) -> None:
    with tempfile.NamedTemporaryFile(suffix=".woff2", delete=False) as tmp:
        tmp.write(data)
        tmp_path = Path(tmp.name)
    try:
        cmap = set(TTFont(tmp_path).getBestCmap())
    finally:
        tmp_path.unlink(missing_ok=True)
    missing = sorted(c for c in chars if ord(c) not in cmap)
    if missing:
        sys.exit(f"生成结果缺字：{''.join(missing)}")


def write_css(data: bytes, glyphs: int) -> None:
    b64 = base64.b64encode(data).decode()
    body = CSS_HEADER.format(chars="base.txt / common-2500.txt / extra.txt", glyphs=glyphs)
    body += (
        "@font-face {\n"
        '  font-family: "TeaHour Serif";\n'
        "  font-style: normal;\n"
        "  font-weight: 400;\n"
        "  font-display: swap;\n"
        f'  src: url("data:font/woff2;base64,{b64}") format("woff2");\n'
        "}\n"
    )
    CSS_PATH.write_text(body, encoding="utf-8")


def main() -> None:
    chars = read_chars()
    source = ensure_source()
    data = build(source, chars)
    verify(data, chars)

    WOFF2_PATH.parent.mkdir(parents=True, exist_ok=True)
    WOFF2_PATH.write_bytes(data)
    write_css(data, len(chars))

    print(f"字表 {len(chars)} 个字符（去重后）")
    print(f"字体 {len(data)/1024:.0f}KB -> {WOFF2_PATH.relative_to(REPO_ROOT)}")
    print(f"CSS  {CSS_PATH.stat().st_size/1024:.0f}KB -> {CSS_PATH.relative_to(REPO_ROOT)}")


if __name__ == "__main__":
    main()

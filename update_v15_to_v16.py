#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Ver.15 の ZIP を読み込み、所属表記だけを追加した Ver.16 ZIP を出力する。"""
import argparse, html, re, zipfile, sys
from pathlib import Path

ORG='東レ（株）先端材料研究所'

def patch(doc):
    if ORG in doc:
        return doc
    block='<div class="organization-name" style="font-size:1rem;font-weight:700;margin:.45rem 0;color:inherit">'+html.escape(ORG)+'</div>'
    # Place organization below the existing page title, preserving all form controls.
    pattern=r'(<h1\b[^>]*>.*?</h1>)'
    doc, count=re.subn(pattern,lambda m:m.group(1)+'\n'+block,doc,count=1,flags=re.I|re.S)
    if not count:
        raise ValueError('index.html に h1 タイトルが見つかりません。ファイルを変更していません。')
    # Add the same organization to the existing footer, or create one within the body.
    footer='<div class="organization-footer" style="font-weight:600;margin-top:.5rem">'+html.escape(ORG)+'</div>'
    if re.search(r'</footer\s*>',doc,re.I):
        doc=re.sub(r'</footer\s*>',footer+'\n</footer>',doc,count=1,flags=re.I)
    elif re.search(r'</body\s*>',doc,re.I):
        doc=re.sub(r'</body\s*>','<footer style="margin:1.5rem 0;text-align:center">CONFIDENTIAL<br>'+footer+'</footer>\n</body>',doc,count=1,flags=re.I)
    return doc

def main():
    ap=argparse.ArgumentParser(description='Ver.15からVer.16への画面所属表示追加')
    ap.add_argument('input_zip',help='membrane_two_stage_github_confidential_v15_separate_settings.zip')
    ap.add_argument('--output',default='membrane_two_stage_github_confidential_v16.zip')
    args=ap.parse_args()
    src=Path(args.input_zip); dst=Path(args.output)
    if not src.is_file(): ap.error('Ver.15のZIPが見つかりません: '+str(src))
    if src.resolve()==dst.resolve(): ap.error('入力と出力に同じファイルを指定できません')
    with zipfile.ZipFile(src) as zin:
        if zin.testzip() is not None: raise ValueError('入力ZIPに破損があります')
        names=zin.namelist()
        matches=[n for n in names if n.strip('/')=='index.html' or n.endswith('/index.html')]
        if len(matches)!=1: raise ValueError('index.html が一意に見つかりません')
        name=matches[0]
        raw=zin.read(name)
        content=raw.decode('utf-8-sig')
        changed=patch(content).encode('utf-8')
        with zipfile.ZipFile(dst,'w') as zout:
            for info in zin.infolist():
                # Copy original source bytes for all files except the intended HTML.
                zout.writestr(info,changed if info.filename==name else zin.read(info.filename))
    with zipfile.ZipFile(dst) as z:
        assert z.testzip() is None
        assert ORG in z.read(name).decode('utf-8')
    print('作成完了: '+str(dst))
    print('index.html の所属表示のみ変更。計算ロジック・圧力設定・本数探索・CSV処理は変更なし。')

if __name__=='__main__':
    try: main()
    except Exception as e:
        print('エラー: '+str(e),file=sys.stderr);sys.exit(1)

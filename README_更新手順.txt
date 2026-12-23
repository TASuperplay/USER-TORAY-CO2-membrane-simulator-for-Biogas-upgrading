Ver.15 → Ver.16 アップデート（画面構成維持）

このZIPは Ver.16 本体ではなく、手元のVer.15 ZIPに変更を適用するツールです。
必要なファイル：membrane_two_stage_github_confidential_v15_separate_settings.zip

操作手順（Windows）
1. このZIPを解凍する。
2. Ver.15 ZIPを解凍せず、update_v15_to_v16.pyと同じフォルダに置く。
3. Python 3がインストールされているPCでターミナルを開く。
4. 以下を実行する。
   py update_v15_to_v16.py membrane_two_stage_github_confidential_v15_separate_settings.zip
   （pyが使えない場合は python とする）
5. membrane_two_stage_github_confidential_v16.zip が生成される。
6. 生成ZIPの中身を既存GitHub Pagesリポジトリのファイルと置き換える。

変更内容：
- CONFIDENTIALやタイトルの表示構成は維持
- タイトル直下に「東レ（株）先端材料研究所」を追加
- 画面下部にも同じ所属名を追加
- 膜モジュール設定、圧力設定、計算、探索、物質収支、CSVは元のVer.15を維持

注意：元のVer.15 ZIPが必要です。GitHub Pagesを使って公開する前に社内の公開承認を確認してください。

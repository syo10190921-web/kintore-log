# 筋トレログ

自分用の筋トレ・体重・食事記録 Web アプリ（iPhone 向け、ログイン・外部API不要）。
データはブラウザ内（IndexedDB）に保存され、写真も含めてバックアップ・復元できます。

## 起動

```bash
cd kintore-log
node server.mjs        # http://localhost:8080/
```

依存パッケージはありません。静的ファイルだけなので、GitHub Pages や Netlify などの HTTPS ホスティングに置けば iPhone から使えます（Safari の共有 →「ホーム画面に追加」すると、オフラインでも開け、データも消えにくくなります）。

## テスト

```bash
npm test                 # 読み取り・集計ロジック（Node）
node tests/e2e.cjs       # 画面操作で確認項目1〜6（server.mjs 起動中に）
node tests/backup.cjs    # 写真添付 → バックアップ → 別ブラウザで復元
```

## 構成

- `js/parser.js` メモ／過去ログの読み取り（曖昧な値は「要確認」として返す）
- `js/apply.js` 読み取り結果の保存計画・保存、初期ログの取り込み（キー管理で重複なし）
- `js/stats.js` 前回比較・自己ベスト・総負荷量・移動平均・食事集計
- `js/store.js` IndexedDB 保存・バックアップ
- `js/views-*.js` 画面
- `js/seed-log.js` 初期取り込み用の過去ログ原文

## 食事のPFCデータ

- `js/food-db.js`：吉野家・すき家・松屋・やよい軒・大戸屋・CoCo壱番屋・なか卯・松のや・リンガーハット・びっくりドンキーの公式サイトで公開されている栄養成分（2026年12月に取得）。
- `js/food-generic.js`：公式データがない料理（個人店、たんぱく質を公開していないチェーン）の推定値。
- 写真の文字読み取りは端末内（tesseract.js）。メニュー名・栄養成分表示が写っていれば候補を出し、それ以外は検索して選ぶ。

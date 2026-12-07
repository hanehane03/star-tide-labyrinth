# 星潮迷宮

ミオと星灯の回廊を探索する、縦画面向けのターン制ローグライクです。回廊は入るたび変わり、10Fの星門に着けば踏破です。拾った遺物は攻撃・防御・能力のどの枠にも装備でき、発動では強化値を消費します。帰還の星符は残った道具と星貨を拠点に運びます。

## 試遊

- [GitHub Pages 試遊版](https://hanehane03.github.io/star-tide-labyrinth/)
- 単一HTML版は [play/index.html](play/index.html) を Chrome で開くと遊べます。最初に下のビルドを実行すると生成されます。
- 開発時は `npm run dev`、ビルド確認は `npm run preview`。既定のプレビューはローカルのポート4173です。
- 床をタップして移動します。「攻撃」は隣の敵を自動で狙います。対象を指定したいときは敵をタップし、同じ敵をもう一度タップすると解除できます。隣に敵がいない時の「素振り」は近くの罠を探します。足元の品は階段上でも「拾う」で取得できます。「階段を降りる」は確認を開きます。ミオをタップすると装備と能力、ミニマップをタップすると拡大地図を確認できます。
- 保存は端末と開いたアドレスごとに管理します。拠点の「設定」で3枠の切り替えとJSONバックアップができます。最初の音声再生には画面操作が必要です。

## 開発

Node.js 22.18以上、TypeScript、Phaser 3.90、Vite。実行時の外部通信はありません。

```sh
npm ci
npm test
npm run build
npm run test:browser
```

ブラウザ試験は事前ビルドが必要です。WindowsのChrome・Edgeを検出します。それ以外の環境では `LABYRINTH_BROWSER` にChromium系ブラウザの実行パスを設定します。画像を再加工する場合は Pillow を用意して `python art/prepare.py` を実行します。

GitHub Pages は専用リポジトリの GitHub Actions から `dist/` を配布します。main の更新または手動実行で配布ワークフローが動きます。`LABYRINTH_TEST_URL` を指定すると、ブラウザ試験を配信先で実行できます。

## 開発資料

| 資料 | 内容 |
| --- | --- |
| [企画書](docs/星潮迷宮_企画書.md)・[開発仕様書](docs/星潮迷宮_開発仕様書.md) | 原本 |
| [AGENTS.md](AGENTS.md)・[技術設計](docs/技術設計.md) | 継続開発と実装構成 |
| [ROADMAP.md](ROADMAP.md)・[CHANGELOG.md](CHANGELOG.md) | v1.0.0までの段階計画と変更履歴 |
| [実装状況](docs/実装状況チェックリスト.md)・[未確定仕様・課題](docs/未確定仕様・課題.md) | 検証状況、仮設定、次段階 |
| [既存資産調査と素材台帳](docs/素材台帳.md)・[ImageGen 原画プロンプト](docs/ImageGenプロンプト.md) | 素材の出所、原画、加工方法 |

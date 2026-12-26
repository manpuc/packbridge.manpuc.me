# PackBridge | Minecraft Resource Pack & Texture Pack Converter

PackBridge は、Minecraft のリソースパック・テクスチャパックを Java Edition と Bedrock Edition の間で相互変換する Web アプリケーションです。
すべての変換処理はブラウザ内（Web Worker）で完結し、ファイルが外部サーバーに送信されることはありません。

---

## 主な機能

- **相互変換**: Java Edition と Bedrock Edition 間の双方向変換に対応。
- **バージョン更新**: 同一エディション内での旧バージョンから新バージョンへの変換に対応。
- **ブラウザ完結**: クライアントサイドで処理を実行。サーバーへのアップロード不要。
- **マッピング**は既存のテクスチャ対応表と手動規則、GeyserMC の音声イベント名、PrismarineJS の言語キーを組み合わせます。
- **多言語対応**: 日本語、英語、韓国語、中国語、タガログ語、スペイン語、フランス語、ドイツ語をサポート。

---

## 技術スタック

- **フレームワーク**: Astro
- **UI / ロジック**: React, TypeScript, Framer Motion
- **アーカイブ処理**: fflate
- **音声処理**: ffmpeg.wasm, FSB5 パーサー
- **データソース**: GeyserMC mappings, PrismarineJS (minecraft-data)

---

## コマンド一覧

### 依存関係のインストール

```bash
pnpm install
```

### 開発サーバーの起動

```bash
pnpm dev
```

ローカル環境（`http://localhost:4321`）で開発サーバーが起動します。

### 本番ビルド

```bash
pnpm build
```

`dist/` ディレクトリに本番用静的アセットが生成されます。

### ビルド成果物のプレビュー

```bash
pnpm preview
```

`pnpm build` で生成された静的ファイルをローカルで配信・確認します。

### マッピングデータの更新

```bash
pnpm run update-mappings
```

固定した入力から版別17表とフォールバック1表を検査し、変更がある表だけを置換します。テクスチャ・アイテムのパスは既存表と手動規則に基づきます。版の追加、入力の更新、差分確認、失敗時の復旧は[マッピング保守手順](./docs/mapping-maintenance.md)を参照してください。

---

## プロジェクト構造

```text
scripts/
├── generate_mappings.ts  # 既存表の検査と更新
├── mapping-sources.ts    # 言語入力の版対応と音声イベントの保留候補
└── mapping-files.ts      # 作業ファイルの作成・置換と復旧
src/
├── components/           # React コンポーネント (Converter, Toggle など)
├── layouts/              # Astro レイアウト
├── lib/
│   ├── i18n/             # 多言語翻訳定義
│   └── pack/             # 変換コアロジック
│       ├── mappings/     # バージョン別マッピング定義 (JSON)
│       ├── processors/   # 各アセット処理 (音声, 言語, アニメーション, GUI など)
│       ├── converter.worker.ts  # Web Worker による並列変換処理
│       └── rules.ts      # パス変換ルール
├── pages/                # Astro ページルーティング
└── styles/               # グローバルスタイル
```

---

## デプロイについて

Vercel や Cloudflare Pages にデプロイする際、`pnpm run update-mappings` をビルド時に実行する必要はありません。
変換処理はリポジトリの `src/lib/pack/mappings/*.json` と `src/lib/pack/mappings.json` を読み込みます。更新時は生成規則と意図した差分を併せてレビューしてください。

---

## ライセンスと著作権

このプロジェクトは **MIT License (with Brand Protection)** のもとで公開されています。

- **コード・ロジックの利用**: ソースコードや変換ロジックを他のプロジェクトやサービスで利用・派生させる場合は、原作者（[manpuc.me](https://www.manpuc.me)）および PackBridge への明確な帰属（クレジット表記・リンク）が**必須**です。
- **ブランド・デザインの保護**: 「PackBridge」の名称・ロゴ、および独自デザイン（UI/見た目）をそのまま複製したクローンサイトの公開や商用利用は禁止されています。

詳細は [LICENSE](./LICENSE) ファイルをご確認ください。

Developed by [manpuc](https://www.manpuc.me)

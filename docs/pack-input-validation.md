# 入力判定の仕様とリリース前の確認

`inspectZipPreview` と `convertBuffer` は同じ `packRoot` と `inspectPack` を使う。画面はファイル一覧と容量制限内の宣言を調べる。Worker は展開したデータから再判定し、出力の実体を確認してから成功を返す。ZIP の拡張子は読み込み可否にだけ使う。

| 条件 | 採用する情報と表示 |
| --- | --- |
| 有効な宣言が一方だけ | そのエディションを採用する。逆側のリソースもあれば根拠を通知し、そちらは除外する。逆側しかなければ理由を表示して拒否する。 |
| 同じルートに両方の宣言や素材がある | 混在を通知する。両方とも選べる場合は方向タブ、バージョン変換では変換元エディションの選択を使う。ZIP の順で決めない。 |
| ラッパー内の単独パック | 宣言と素材が対応するルートを使う。独立したパックが複数あれば個別に選ぶよう案内する。Java の宣言済みオーバーレイ内の `pack.mcmeta` と `pack.png` は親を上書きしない。 |
| 宣言の欠損・不備・読み取り上限超過 | 警告を出す。認識できるパスと素材がある部分パックは許可し、版を任意指定できる。任意の `textures` ディレクトリや外部アプリの `manifest.json` だけでは認定しない。 |
| 対応版なし | 互換版がリストにないことを示す。古い側や既定の最新版へ丸めない。 |
| 空、無関係、宣言のみ、データパックのみ、ビヘイビアーのみ | 無効なパックとして拒否する。破損 ZIP や容量制限は別の案内にする。 |
| 正当な入力で出力対象が 0 件 | `ZERO_CONVERTED` と理由を維持する。例はアイコンだけ、OFF の BETA 機能の対象だけ、選択した版に有効なレイヤーがない場合。説明文や生成メタデータだけをダウンロードさせない。 |

## 互換版の読み方

- [Java 1.20.2](https://www.minecraft.net/en-us/article/minecraft-java-edition-1-20-2) より前の版は `pack_format` を読む。それ以降の旧形式では `supported_formats` の上下限を含める。形式 4 の 1.13 と 1.14 など候補が複数ある場合、既定は適合するリストの先頭。Java 宛ても Bedrock 宛ても変換元を選び直せる。
- [Java 1.21.9](https://www.minecraft.net/en-us/article/minecraft-java-edition-1-21-9) の `min_format` と `max_format` は整数、1 要素または 2 要素の配列。省略した minor は下端で 0、上端で同一 major の全 minor を含む。[26.3](https://www.minecraft.net/en-us/article/minecraft-java-edition-26-3) は 97.1、[26.4](https://www.minecraft.net/en-us/article/minecraft-java-edition-26-4) は 104.0。新形式で `pack_format` しかない入力は不完全と通知し、認識できれば版の候補に使う。
- 旧形式を含む場合は旧クライアント向けの範囲も照合する。オーバーレイの形式はレイヤーの採否にだけ使う。標準名前空間の `blocks/items` と `block/item` の片側だけが宣言と矛盾する場合に警告し、旧新併存、別名前空間、重ね合わせには年代を断定しない。
- [Bedrock manifest](https://learn.microsoft.com/en-us/minecraft/creator/reference/content/addonsreference/examples/addonmanifest?view=minecraft-bedrock-stable) の `resources` モジュールと `min_engine_version` を確認する。最低互換版を表示し、それ以降の候補を許可する。新しい素材があるだけで矛盾扱いしない。
- 検証するのは版・役割の判定と、有効な出力が少なくとも 1 件あること。画像はヘッダー、定義は形式ごとの項目などを調べる。全ファイルの復号、全参照の解決、すべての MOD 形式やゲーム内の表示は保証しない。

## リリース前の再現手順

1. `pnpm exec vitest run src/lib/pack/input.test.ts src/lib/pack/security.test.ts src/lib/analytics.test.ts` を実行する。パス、展開量、件数、圧縮率の制限は小さなデータと境界値で確認する。
2. 外部送信を遮断したブラウザで `/ja/` を開く。形式 4 の ZIP に異なる色の `item/rose_red.png` と `item/red_dye.png` を入れる。1.13 と 1.14 を選び、実 Worker の出力 `textures/items/dye_powder_red.png` の採用元が切り替わることを確認する。Java 1.12.2 宛ても `assets/minecraft/textures/items/dye_powder_red.png` で比較する。
3. 拡張子だけを `.mcpack` に変えた Java パック、宣言混在、入れ子、互換範囲の両端、レイヤーだけ、無関係な写真 ZIP、破損 ZIP を試す。入力差し替え、再選択、再試行、方向変更後のダウンロードで前の結果や設定が混ざらないことを確認する。
4. [計測の定義](../ANALYTICS.md)に従いローカルのモックで照合する。事前拒否は `file_rejected`、開始後は `conversion_start` ごとに成功または失敗を 1 回記録する。拒否・失敗時に成功もダウンロードも出さない。ファイル名、パス、宣言の本文を送らない。
5. Java 32 候補と Bedrock 15 候補の全 2,209 組で、通常入力の出力と明細を直前候補と比較する。自動・明示、同版、ZIP 正逆順、BETA と PBR の設定を区別する。実機は別途、テスト用ワールドとバックアップを使い、変換先の採用素材・警告・再読み込みを確認する。通常変換の欠落、異版の誤採用、誤成功があれば公開を保留し、直前の検証済み候補と比較する。

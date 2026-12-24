# モデル変換の検査表

## 最初に揃える根拠

- BE は Mojang のリリース [1.26.60.5](https://github.com/Mojang/bedrock-samples/tree/15701fa9c13923f12662984c32c124327e40e3d3/resource_pack) と [1.26.70.3](https://github.com/Mojang/bedrock-samples/tree/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack) を別に読む。対象の `identifier` と `min_engine_version` を調べ、同名の旧定義、別名、共有シートも拾う。client entity → render controller の配列・条件 → geometry、texture、material を辿る。装備は attachable、姿勢は animation controller も追う。最新候補の抽出だけで実際のスロットを確定しない。
- JE は正当に利用できる版固定クライアントのレンダラー、レイヤー、モデル生成とテクスチャ選択を静的に調べる。装備は equipment 定義も読む。補助資料は [26.4](https://github.com/misode/mcmeta/tree/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/textures/entity) と [26.4.1](https://github.com/misode/mcmeta/tree/0c6712ff450180308f696904d028a158418e45f8/assets/minecraft/textures/entity) のアセットミラー。画像だけの場合は JE のモデル形状・姿勢を未検証とする。新しい版、Preview、別のエンジン番号へ結果を広げない。
- 部位ごとに親子関係、原点・回転軸、寸法、外層の膨張、左右、各面の向き・反転・回転、重複セル、透過、染色・発光を記録する。スケールは個々のアトラスの縦横から等しい整数倍を求める。異なる役割が同じ面を使う場合は一対多を別に検査する。

## ローカル監査

`JE_ROOT` は `assets/minecraft` の親、`BE60` と `BE70` は各版の `resource_pack`。出力先はリポジトリ外の一時ディレクトリを使う。`WORKTREE` を固定された比較元に替えると同じ監査で変更前も測れる。

```sh
WORKTREE=.
OUT=$(mktemp -d)
node scripts/audit-entity-textures.mjs "$JE_ROOT" "$BE60" "$WORKTREE" 1.26.60 --faces > "$OUT/be60.json"
node scripts/audit-entity-textures.mjs "$JE_ROOT" "$BE70" "$WORKTREE" 1.26.70 --faces > "$OUT/be70.json"
```

- `rows` は色シートの 1 倍と 2 倍を全件走査する。変換表由来の期待値は参考情報。対象に独立した期待パスを追加し、`outcomes` と実ファイルを照合する。`retired` は旧定義だけのパス。`collisions` は同一の既存 JE 出力に着地しうる非現行・現行の組を両 ZIP 順で検査する。先頭の色識別子と成功明細で判定する。候補が増減したときは母数と共通ケースを併記する。
- `--faces` は指定された代表シートだけをローカルで読み、BE の箱の面が占めるセルで RGB とアルファの相違を数える。1・2・3・4・8・16 倍の面識別色と XY 座標で両方向の ZIP を作り、全画素と明細を比較する。合格はこの転送規則に限定する。個別 UV、非整数の面、未取得の参照、合成が必要なシートは未確認扱いにする。
- [既存監査](../../../../docs/entity-texture-audit.md) の母数は当時の版に限る。処理の入口は `src/lib/pack/convert-core.ts`。版判定と選択サブパック、`rules.ts`、`processors/model-texture-scope.ts`、`processors/vanilla-references.ts`、個別処理、PBR の後処理まで追う。生成表を無条件に書き換えない。

## 受入条件

| 検査 | 必須の観測 |
| --- | --- |
| 入力 | 新旧共存、片側だけ、PNG と TGA、異寸法と破損、選択外サブパック、CEM・独自 geometry と controller を分ける。 |
| 版と設定 | 両方向、境界の直前・対象・直後、旧版、同一版、明示と自動、モデル未指定・OFF・ON、PBR 両設定。モデル OFF で通常ブロックやアイテムを失わない。 |
| 結果 | 正逆 ZIP で採用された画素、ファイル集合、警告と計上が一致する。負けた色の法線・高さ・MER は混入しない。別名の参照と直接出力を分ける。BE の textures_list は実画像集合のソート結果と一致する。 |
| 実際の入口 | ビルドをローカルで開き、外部送信を遮断して合成 ZIP 選択 → Worker → ダウンロード → 再変換。出力を再検査する。 |
| 実機 | バックアップ後、使い捨てワールドで単独パックを有効化。成体と子、通常と変種、装備、動作中、明暗、素材設定を各方向で比較。SHA と版を記録する。 |

通常変換の破損・クラッシュ・未解決の誤参照は No-Go。BETA の制限、未検証の材質や実機、復旧先 SHA を明示し、独立レビューと本人の公開判断を待つ。将来の版の互換性を保証しない。

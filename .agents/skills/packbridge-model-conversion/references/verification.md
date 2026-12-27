# モデル変換の検査表

## 最初に揃える根拠

- BE は Mojang のリリース [1.26.60.5](https://github.com/Mojang/bedrock-samples/tree/15701fa9c13923f12662984c32c124327e40e3d3/resource_pack) と [1.26.70.3](https://github.com/Mojang/bedrock-samples/tree/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack) を別に読む。対象の `identifier` と `min_engine_version` を調べ、同名の旧定義、別名、共有シートも拾う。client entity → render controller の配列・条件 → geometry、texture、material を辿る。装備は attachable、姿勢は animation controller も追う。最新候補の抽出だけで実際のスロットを確定しない。
- JE は正当に利用できる版固定クライアントのレンダラー、レイヤー、モデル生成とテクスチャ選択を静的に調べる。装備は equipment 定義も読む。補助資料は [26.4](https://github.com/misode/mcmeta/tree/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/textures/entity) と [26.4.1](https://github.com/misode/mcmeta/tree/0c6712ff450180308f696904d028a158418e45f8/assets/minecraft/textures/entity) のアセットミラー。画像だけの場合は JE のモデル形状・姿勢を未検証とする。新しい版、Preview、別のエンジン番号へ結果を広げない。
- 部位ごとに親子関係、原点・回転軸、寸法、外層の膨張、左右、各面の向き・反転・回転、重複セル、透過、染色・発光を記録する。スケールは個々のアトラスの縦横から等しい整数倍を求める。異なる役割が同じ面を使う場合は一対多を別に検査する。
- 同じパスでも材質の α と被覆、表裏の面数が版によって変わる。色と PBR を別々に比較する。被覆を決められない毛、裏面に独立した画素がある翼は上書きしない。
- 装備は版ごとに有効な定義ディレクトリを一つ決め、名前空間・部位・レイヤーから画像を引く。別名と標準名が同梱された ZIP を両順で試し、無関係の部位とアイコンも比較する。[版境界の例](../../../../docs/same-edition-mobs.md)を参照。

## シートと分割画像

[空と粒子の版別表](../../../../docs/scene-sheets.md)で元と先の基準寸法、全使用領域、対象版に未登場の効果を調べる。Java 1.13 と 1.14 は同じ形式4でも異なる。釣り針の板絵と立体、雨しぶきと降雨、色の名前に含まれる `_n`・`_s` と付属マップは別に検査する。逆合成は1枚欠落の陰性対照も通し、部分変換と実機での表示を分けて記録する。

[立体鼻と平面の例](../../../../docs/legacy-model-compatibility.md)では、改名前後のほか同名のまま面が変わる版も試す。色と各付属画像の採用元と全画素、既存の平面画像の優先、立体用の元データ退避、平面では独立に表示できない面の明細を照合する。設定OFF・資料不足・別保管を「変換不能」や「変換済み」の件数に含めない。

## アイコンと着用の切り分け

1. **再現したビルドを特定する。** Preview URL と SHA、入力と出力のハッシュ、実ゲームの版・描画設定、パックの優先順位を控える。同じ親から分岐した候補は互いの変更を含まない。例として #24 単体には #23 の修正がない。古い出力と再変換後を別々に検査する。
   - 本人の正常時と異常時の ZIP を端末内で比較する。許諾済みの公開版を使うときは出典と固定版を記録し、本人の実パックと区別する。ファイル名から版を決めず、`pack.mcmeta` の範囲と UI の検出版を確認する。JE 26.3 と 26.4 は革4部位のレイヤーが共通でも、変換の分岐が違うと固定色だけ欠ける。
2. **JE の選択を確かめる。** [26.4 の item 定義](https://github.com/misode/mcmeta/blob/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/items/leather_chestplate.json) のトリム分岐と通常時の fallback → [モデル](https://github.com/misode/mcmeta/blob/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/models/item/leather_chestplate.json) の親・変数 → 染色対象の layer0 と固定色の layer1 を追う。明示の別名や単層を無視して未使用の同名 overlay を拾う失敗を再現する。親の上書き、別ベース、未解決の参照、特殊 tint は別に記録する。
3. **BE の参照先から逆算する。** [1.26.70 の atlas.items](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/item_texture.json) と [1.26.60](https://github.com/Mojang/bedrock-samples/blob/15701fa9c13923f12662984c32c124327e40e3d3/resource_pack/textures/item_texture.json) を個別に照合する。生成パックの `textures/item_texture.json` で helmet・chestplate・leggings・boots の素材配列を同名の単一画像で上書きすると索引が壊れる。部位キーが省略された場合は下位パックの定義を確認する。各配列の先頭が革、3番目が鉄。最終パスの PNG/TGA 競合、texture_set の color・MERS、トリム、textures_list を調べる。全登録経路と他の配列キーにも同じ衝突がないか検索する。
4. **マスクを検査する。** `processors/leather-textures.ts` で透明・染色・固定色の各画素を追う。対象版のアイコン用 TGA の固定色目印は α=3。完全に隠れた半透明の下地を可視と誤るとマスクを失う。可視の半透明は PNG への合成と警告を確認する。未染色・染色、トリム有無を分ける。正常な [着用経路](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/attachables/leather_chestplate.player.json) の `textures/models/armor/leather_1` と `leather_2`、馬鎧、鉄防具、通常アイテムを負の対照にする。
   - RGBA 展開前に PNG の IHDR で色タイプ・ビット深度・Adam7 を比較する。外層が欠落・全透明のときもグレーとグレー＋αを試す。[BE の色レイヤー](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/documentation/Texture%20Sets.html#L91-L101) は RGB/RGBA。16bit の精度低下、TGA 優先、旧名・大小文字違いの材質混入、合成後に消えた外層への参照を検査する。各 `texture_set` の参照画像を同一パック内で解決し、別パックの定義と合成しない。
5. **表示ごとに判定する。** 4部位を 16/32/48/64/128/256 px、矩形、異倍率、別名、欠落、ZIP 正逆順、旧版・同版・逆方向、モデルと PBR の ON/OFF で比較する。実 Worker の出力を調べてから単独パックの実機でインベントリ、手持ち、ドロップ、着用を独立に確認する。白点・枠・異色の原因は合成例や RGBA 一致だけでは確定しない。再現条件が一致するまで白色除去、染色の焼き込み、正常な着用経路への変更を避ける。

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
| 旧版の採用先 | 対応先なしの既知シート単独なら0件、通常素材と混在なら警告・原本保全を確認する。独立種がない場合も旧別名や共有参照を調べる。OFF・資料不足・役割未対応・仕様上の制約は別に記録する。 |
| 実際の入口 | ビルドをローカルで開き、外部送信を遮断して合成 ZIP 選択 → Worker → ダウンロード → 再変換。出力を再検査する。 |
| 実機 | バックアップ後、使い捨てワールドで単独パックを有効化。成体と子、通常と変種、装備、動作中、明暗、素材設定を各方向で比較。SHA と版を記録する。 |

通常変換の破損・クラッシュ・未解決の誤参照は No-Go。BETA の制限、未検証の材質や実機、復旧先 SHA を明示し、独立レビューと本人の公開判断を待つ。将来の版の互換性を保証しない。

旧名が残る世代では、全ファイル同梱に加え、各状態で実際に選ばれる色画像だけを入れた往復を検査する。通常時と装着時の参照を分け、旧名の予備画像で誤ったパスが隠れないことを確認する。

一体画像と重ね描画の変換は装着／非装着を対にし、色で決めた被覆を各材質チャンネルに照合する。色と同じ背景、半透明、片方の定義だけに存在する役割を負例にする。

同じエディションに同名に近い旧式と現行のブロックが併存する場合は、[石切台の検査](../../../../docs/item-block-references.md#旧式の石切台と現行の石切台)のように、両方を別の色・法線・コマ順で同梱する。ブロックID、面のキー、アトラスの指定、変換先のモデルから実際に選ぶ入力を求める。旧名への明示参照と旧素材だけの負例を分ける。

地形のキーとファイル名が違うときは、設置・手持ち・伸長の各参照を別々に追う。例として Bedrock のピストンでは `piston_top` が内面を指し、`piston_top_normal` が色画像。紛らわしい同名ファイル、2面で共有する画像、別キーのコマ順、片方の色欠損と共有PBRの負例を正逆のZIPで確認する。

アニメ付きの地形キーは、静止画と再生元を別々に追う。[コマンドブロック](../../../../docs/item-block-references.md#コマンドブロックの面と再生元) のように両方ある場合は標準名にも別の色を置き、選んだ画像・法線・コマ順と未選択画像の保全を検査する。1タイルの欠落で別タイルの設定まで失わないこと。

- 単一画像を複数面に分ける境界では、ブロック状態・親モデル・アイテム参照まで照合する。Java 1.8 の command_block と 1.9 の通常／条件付きで、元の1枚、各面の独立指定、別フォルダに残る孤立したメタデータ、同じ画像を使う別モデルを両ファイル順で検査する。元の入力点数と生成した面数、描画時の回転を別々に記録する。

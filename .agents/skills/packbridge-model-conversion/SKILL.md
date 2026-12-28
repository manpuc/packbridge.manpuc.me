---
name: packbridge-model-conversion
description: >-
  Audit, fix, or review PackBridge Java ↔ Bedrock mob models, entity textures, armor icons and GUI sheet/sprite bindings.
  Use for モブの表示崩れ, バニラのまま, UV, age/variant and overlay selection,
  手持ち・ドロップ・インベントリの革防具, armor or saddle sheets, legacy path collisions, PBR companions and model Beta gating.
---

# PackBridge model conversion

1. **範囲を固定する。** 作業ツリーの SHA、両版、変換方向、自動判定か明示選択か、モデルと PBR の設定、サブパック、成体・子・装備・発生条件を記録する。実機報告、入出力の観測、仮説を区別する。
2. **参照を追う。** アイテムの表示崩れは [アイコンと着用の切り分け](references/verification.md#アイコンと着用の切り分け) から始める。 [検査表と固定資料](references/verification.md) を使う。旧画像と現行画像、同じモデルを使う別名を一覧にする。先に `rg -n '<identifier>|<texture>' src/lib/pack` で生成表、フォールバック、専用処理、呼び出し元を調べる。
   - 表・例外の追加時は[マッピング保守手順](../../../docs/mapping-maintenance.md)に従う。正引きと逆引きの採用元を記録し、`pnpm run update-mappings` を2回実行して全表のハッシュと実変換の参照先・画素・警告を比較する。
3. **再現して分類する。** `convertBuffer` に合成 ZIP を渡す。未出力、誤参照、旧画像の勝利、面のずれ、合成・分割、材質・透過、カスタムモデルを切り分ける。同じ構造の他のモブも監査する。画像の寸法一致、変換成功数、往復一致だけで UV を合格にしない。
   - [入力判定とリリース前の確認](../../../docs/pack-input-validation.md)に従い、宣言・互換範囲・選択した版と実 Worker の出力を照合する。同じ形式番号の別の版、混在、対象外 ZIP を試し、失敗・変換 0 件で成功表示やダウンロードが残らないことを確かめる。
   - [設置ベッドの照合](../../../docs/bed-sheets.md)では同寸のシートでも頭・足・脚の軸と透過を別々に検査する。アイコンと設置画像、同じ形式番号で異なる描画方式、色名と材質の採用元を区別し、`pnpm exec vitest run src/lib/pack/bed.test.ts` を実行する。
   - Bedrock は一覧外の最低互換版と、同じパックで上位版を明示した場合を別々に試す。モブの面・透過、PBR、アトラス、音声、GUI の処理や警告が版検索の失敗で黙って抜けないことを確認する。
   - [羊・トライデントと26.1改名](../../../docs/entity-reference-audit.md) は実体の画像形式と材質を確認し、成体の頭・脚・毛・染色下地、アイコン・手持ち・投擲・激流を別々に試す。未登場版に休眠名を有効化しない。
   - 革アイコンは実パックの検出版、PNG の保存形式、アトラスから選ばれた色画像、同じパックの材質参照を確認する。RGBA が一致しても手持ち・インベントリの実機確認を省かない。
   - [26.4→1.12.2](../../../docs/java-1.12.2-skins.md) は互換入力と色・α・PBRの共有先が衝突する入力を分ける。保留した原画は描画先外でバイト照合し、保留だけなら成功・ダウンロードなしを確認する。
   - [旧馬の分割面](../../../docs/legacy-horse-faces.md)では、3倍の左右反転・蹄の上・顎と尾の継ぎ目を前後上下から確認。外面の投影と原画のない断面、鞍・荷箱・子・装備を区別する。
   - [1.12.2の水](../../../docs/java-ocean.md) はバイオーム乗算の世代、透明部、着色済み、PBR、アニメーションを分ける。 静止面が青くても、混色の流水で傾斜・側面・接触・異なるコマを確認する。一覧外の版は固定資料で照合する。
   - 同じパスでも[旧モデルの世代境界](../../../docs/legacy-model-compatibility.md)で共有面・独立面やレイヤー構成が変わる。色と材質別に両方向の面座標を照合し、異なる値が同じ画素に合流する場合は警告して原画像を保持する。
   - 共有コントローラーは定義なし・固定版の定義と一致・一箇所変更の3通りで比較する。ドラウンドとフロストバイトは内外層、手足、透明部分、TGA の材質値を別々に追う。
   - イルカは成体と子、左右のひれと尾に別の目印を置く。Adam7 PNG、正規名と別名の競合、材質ごとのアルファも試す。槍はアイコンと手持ち、乾燥したガストは面と水分段階ごとにゲームの参照先を照合する。
   - 設置時の本体と破壊粒子は別色で検査し、出力アトラスのキーから実画像まで辿る。水などの同名候補は面・地形キー・色・動画・PBRの採用元を揃え、ZIP順と動画配列順を別々に反転する。版をまたぐ着色と透過は根拠と近似範囲を記録する。
   - コンジットは本体6面・開眼・閉眼の向きと透明余白を固定版の両画像で確認する。材質は採用した色画像と同じ座標を使う。非稼働時の本体、稼働時のケージ・風・眼を分けて実機確認する。
   - [GUIシートと状態別の参照](../../../docs/gui-sheet-references.md)は合成ZIPで土台あり・なしを比較する。1部品で全シートを作らず、置換領域の外、透明RGB、点滅状態、付属マップとアトラスの採用元を両順で検査する。画像の一致とゲーム内のレイアウトを分ける。
   - [雨・雪の共用シート](../../../docs/weather-references.md)と単独の降水画像は、役割ごとの範囲・繰り返し・透過・未提供の領域を確認する。退避や下位パックの表示を移植成功に数えない。
4. **依頼された範囲だけ直す。** 監査依頼なら所見で止める。修正時は失敗テストを先に置き、版と役割を限定して既存のヘルパーを使う。モデル BETA は画面の初期値 ON・保存した OFF・API の未指定 OFF を区別する。未確定の UV、混合アルファ、独自モデルに一律の拡縮・切り抜き・色推測を適用しない。公開物に原画像、JAR、クラス、公式モデルの複製を入れない。
5. **判定を残す。** 下のコマンドと検査表の実 Worker を通す。変更時は Ponytail Full と Review、監査時は Audit、公開判定は RELEASE-WORKFLOW が使える場合に併用する。証拠、未確認、残るリスクを分ける。公開やマージは別の明示承認が必要。

リポジトリ直下で実行する。固定版の入力がないときは監査を未実施と記録し、合成テストは実行する。

```sh
pnpm exec vitest run src/lib/pack/model-bindings.test.ts src/lib/pack/model-texture-scope.test.ts src/lib/pack/leather-items.test.ts src/lib/pack/water-conduit.test.ts src/lib/pack/gui-sheets.test.ts src/lib/pack/input.test.ts src/lib/pack/security.test.ts
pnpm test
pnpm exec astro check
pnpm build
git diff --check
```

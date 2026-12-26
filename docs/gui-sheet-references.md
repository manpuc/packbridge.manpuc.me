# GUI画像の版境界と検査方法

GUI変換はBETA。画像を採用したこと、ゲームがその画像を参照すること、実際の画面で意図どおりに見えることを分けて検査する。素材は入力パックだけを使う。

## 参照の境界

| 対象 | 切り替わる参照と扱い |
| --- | --- |
| JE 1.8～1.20.0 の選択版 | `textures/gui/icons.png`、`widgets.png`、`bars.png`、`container/*.png` の領域。1.8 に独立した bars はない。1.13 と 1.14 は同じ pack_format 4。1.14 からの `villager2.png`（512×256）をそれ以前の交易画面に流用しない。1.15 と 1.16 の鍛冶台も版IDで分ける。 |
| [JE 1.19.3](https://www.minecraft.net/en-us/article/minecraft-java-edition-1-19-3) | `atlases/*.json` が導入された。GUIのシート分割は次の境界で判定する。 |
| [JE 1.20.2](https://www.minecraft.net/en-us/article/minecraft-java-edition-1-20-2) 以降 | `atlases/gui.json` が `textures/gui/sprites/` を読む。交易は `villager.png`。かまどの背景と燃焼・進捗を分ける。新形式の背景シート右側に残った色を進捗として読まない。 |
| JE 1.20.3、1.21.2、1.21.4 | 選択版のファイル一覧では自動作業台の状態、`hud/air_empty`、`container/slot/` がそれぞれ現れる。馬・ラマの旧枠は18×18の内側16×16。逆方向は同じ密度で外周を戻す。織機や通常アイテムにこの余白を適用しない。実験機能の画像があっても起動条件の証明にはならない。 |
| JE 1.21.6～26.4 | ロケーターバー、効果背景、メニューの追加・改名・削除を個別に確認。1.21.11 からの共通背景と環境効果用背景を区別。対象版に独立した状態がない場合は警告。独自名を一律に消さない。 |
| BE 1.12～1.26.70 の照合版 | `textures/gui/` の旧シートと `textures/ui/` の個別画像を区別。凍結ハートを旧シートの余白から作らない。自動作業台と `bubble_empty` は 1.21.0、ハードコア用は 1.21.50、`effect_background_ambient` は 1.26.50 からの選択版を対象にする。 |
| BE 1.17.0、1.26.71 | 同じ版の固定資料を未取得。版間で該当GUIの画像を出力しても参照は未検証と警告する。1.17.10、1.26.70の結果で代用しない。 |

JEの分割座標は [Mojang Slicer v1.1.2](https://github.com/Mojang/slicer/blob/v1.1.2/1.20.2/src/main/java/com/mojang/slicer/Main.java#L575-L662) の 1.20.2 移行表と照合した。1.20.0 ⇄ 1.20.2 の試験対象は icons 87、[widgets 14](https://github.com/Mojang/slicer/blob/v1.1.2/1.20.2/src/main/java/com/mojang/slicer/Main.java#L205-L219)、[bars 22](https://github.com/Mojang/slicer/blob/v1.1.2/1.20.2/src/main/java/com/mojang/slicer/Main.java#L395-L418)、コンテナ15シートの63部品。共有座標も状態ごとに数える。全GUIや全旧版で同じ配置という意味ではない。

固定先は[版別資料一覧](same-edition-mobs.md)を参照。JEのファイル名と付属設定は補助資料の mcmeta（[1.20.2の無効ボタン](https://github.com/misode/mcmeta/blob/ee6bcb85b9f913f443f21d47d53a435f95e26596/assets/minecraft/textures/gui/sprites/widget/button_disabled.png.mcmeta)、[1.21.11の効果背景](https://github.com/misode/mcmeta/blob/c5b876288e0df01b5cd5798434b066ab97eff88c/assets/minecraft/textures/gui/sprites/container/inventory/effect_background.png.mcmeta) など）で確認。正本のclient.jarは未照合。BEは Mojang bedrock-samples の 1.20.0.1、1.20.50.3、1.20.80.5、1.21.0.3、1.21.50.7、1.26.50.4、1.26.60.5、1.26.70.3 を参照。1.12、1.14、1.16、1.18、1.19 は補助資料。

## 何を出力するか

- JE→JE は同版の保持を優先。境界ではシートを分割し、逆変換用の元シートも残す。戻す際は**同梱の土台が必須**。無い場合は対象部品を警告付きで保留する。透明な全シートを生成すると他の操作部品まで消えてしまう。
- JE→BE と BE→JE では既存の個別画像の直接対応を維持する。GUIの明示ONで旧シートや共通テーマの処理を有効にする。OFF・未指定時に不足部分を推測で作らない。BE→BE は既存の個別素材を優先し、対応先が未確認の旧画像は警告して保持する。
- オーバーレイ適用後の入力を基準にする。標準ディレクトリと一意に解決できる `single` は参照先を採用。相対指定・重複・欠損・動的な選択は静的に置換しない。`.mcmeta` のアニメや独自タイル・九分割設定を1コマに潰さない。通常・強調ボタンは境界3、無効ボタンは1。対応外の領域や材料の保留理由は明細で確認する。
- 座標は左上原点の論理テクセル。シートの縦横が同じ整数倍率のときだけ、対応領域のRGBAを透明画素のRGBも含めて置換する。`_n`・`_s` は勝った色と同じ入力、同じ座標を使う。シートと部品で層や倍率が異なる場合は元の領域を保つ。BEのUI専用材質を通常ブロックの材質に混ぜない。
- [BE HUD](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/ui/hud_screen.json#L747-L824) のホットバーは両端と9枠で1本。欠損時は実在する元の帯を必要とする。選択枠はJEの24×23をBEの24×24に置く際、隣の行を読まず下端を透明にして警告。逆は独自の下端を捨てず、寸法を確認するよう警告する。
- BEの[背景](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/ui/dialog_background_opaque.json)・[セル](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/ui/cell_image.json)からのパネル合成は近似。両素材と必要な付属部品が揃った画面だけを対象にし、既存の1～4倍の上限を超えた素材は縮小しない。[馬の専用スロット](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/ui/horse_screen.json#L15-L27)と[鍛冶台の状態別UV](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/ui/smithing_table_2_screen.json#L145-L164)を区別し、後者を個別アイテムで上書きしない。BEのUI JSON、入力操作、描画条件、[ハートの描画処理](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/ui/hud_screen.json#L100-L123)は移植対象外。

## 再現と合格条件

```sh
pnpm exec vitest run src/lib/pack/gui-sheets.test.ts src/lib/pack/convert-core.test.ts --maxWorkers=1
```

1. `convertBuffer` と日本語画面から同じ自作ZIPを変換する。`hud/heart/full.png` だけを旧版へ渡した場合、`icons.png` を生成しない。他の資産がなければ変換0、石を加えれば石だけを残す。明細の警告も確認する。
2. 256×256の座標色シートに左右で異なる透明度の部品を重ね、ZIP順を反転して全画素を比較する。満／半は (52,0)／(61,0)、空枠は (16,0)、毒・吸収・凍結の満は (88,0)・(160,0)・(178,0)。空腹効果時の満／半／空は (88,27)／(97,27)／(133,27)。各9×9。独立した点滅欄がないときは主状態を優先する。
3. 長方形の交易シートは (311,0) の28×21とその外側、かまどは (176,0) の14×14とアニメの有無を比較。解像度・PNG/TGA競合・PBR・設定を変える。安全上限を超える画像は成功扱いしない。検査用に旧バニラ画像を同梱しない。
4. 実機は検査用ワールドで両方向の体力・空腹・吸収・凍結・呼吸・騎乗・選択移動・かまど・交易を確認する。GUI倍率、BEの操作方式、ゲーム版、設定、入力に含めた状態、出力先、警告を記録する。パスと画素が一致しても実機表示は別判定とする。

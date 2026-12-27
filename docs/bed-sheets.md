# 設置ベッドのシート照合

対象は設置したベッドの色画像。基準は #41 `ba6b088be6458711c0a5898ef15c479f8654d0b4`、主条件は Bedrock 1.26.70 → Java 1.12.2。逆方向も同じ対応点を使う。モブ変換 BETA の対象外。アイテムアイコンとブロック粒子は別の参照である。

## 参照と境界

- [Bedrock v1.26.70.3 の定義](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/entity/bed.entity.json) の `minecraft:bed` は [geometry.bed](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/models/mobs.json) と `textures/entity/bed/<色>.png` を参照。既定は white。色別に材質や描画コントローラーを差し替える宣言はない。実ゲームの描画パスまでは規定しない。
- [固定版一覧](same-edition-mobs.md) の BE 1.12.0、1.14.0、1.16.0、1.18.0、1.19.0（旧版アーカイブ）、1.20.0、1.20.50、1.20.80、1.21.0、1.21.50、1.26.50、1.26.60、1.26.70（公式サンプル）で16色の束縛、箱の位置・寸法・UVを照合した。1.17.0、1.26.71や一覧外の宣言は別版で代用しない。
- Java は [1.11](https://github.com/InventivetalentDev/minecraft-assets/tree/46bbd255544787f2f1ef43739bf7e59ab7c9547f/assets/minecraft/textures/blocks) の6分割、[1.12.2](https://github.com/InventivetalentDev/minecraft-assets/tree/3360cc4a4e7be0183be2fae38622dfece4468401/assets/minecraft/textures/entity/bed) の16色シートを版IDで区別する。両者とも pack_format は3。[1.13](https://github.com/InventivetalentDev/minecraft-assets/tree/b42fce915639d94144c62fffe940b000b81fe185/assets/minecraft/textures/entity/bed) から [26.1](https://github.com/misode/mcmeta/tree/fe583fc51f0176c8aea4ad293167443887e5070e/assets/minecraft/textures/entity/bed) まで薄灰色は light_gray。[26.2](https://github.com/misode/mcmeta/blob/a4151022c4c3870ac75e8d3a90e5c28e81137b60/assets/minecraft/models/block/template_bed_foot.json) から頭と足のブロックモデルと別画像を使う。シートのない世代には推定で分解・合成しない。
- Java の束縛は [ModelBed](https://nekoyue.github.io/ForgeJavaDocs-NG/javadoc/1.12.2/net/minecraft/client/model/ModelBed.html) と [1.12.2 の公開参照](https://github.com/KealJones/mc-1.12.2-source_files/tree/12ae74ca50912e7f3fe279eeabd3ec02526856e6/src/minecraft/net/minecraft/client) の TileEntityBedRenderer、ModelBed、ModelBox、ModelRenderer の部位・数値を照合した。[後続世代の例](https://github.com/mahtomedi/minecraft/blob/6c42d10e59249c5074e581e1b188e7bcc4cd6d9a/src/main/java/net/minecraft/client/renderer/blockentity/BedRenderer.java#L39-L71)も同じ割当。Java の版別画像とこれらの資料は補助資料で、全版の正本クライアントの照合ではない。
- [Bedrock の座標](https://github.com/JannisX11/blockbench/blob/a9603c8f144de07ef2fad03102fe0ef648ff014e/js/formats/bedrock/bedrock_old.js#L59) と [Java の座標](https://github.com/JannisX11/blockbench/blob/a9603c8f144de07ef2fad03102fe0ef648ff014e/js/formats/java/modded_entity.ts#L842-L844) の比較では共通のX反転を相殺し、長手のYを反転して箱の角を対応づける。

## 全16色と面の台帳

|BE 1.26.70|JE 1.12.2|JE 1.13〜26.1|
|---|---|---|
|white|white|white|
|orange|orange|orange|
|magenta|magenta|magenta|
|light_blue|light_blue|light_blue|
|yellow|yellow|yellow|
|lime|lime|lime|
|pink|pink|pink|
|gray|gray|gray|
|silver|silver|light_gray|
|cyan|cyan|cyan|
|purple|purple|purple|
|blue|blue|blue|
|brown|brown|brown|
|green|green|green|
|red|red|red|
|black|black|black|

JE のルートは `assets/minecraft/textures/entity/bed/`。BE と JE 1.12.2 の各16画像は論理64×64。1色につき頭・足の天面/裏/左右/外端10領域と4脚×6面の24領域を照合する。両方で採用する画素は1倍で1,600＋216＝1,816。全16色で29,056画素、544領域。中央の接合面は共有せず、BEの追加支持材4本は標準では透明でJEに対応面がない。そこに不透明画素があればシートを保留する。

|役割|BE 左上|JE 左上|幅×高さ|
|---|---|---|---|
|頭端|6,0|6,0|16×6|
|頭の側面・天面・裏|0,6|0,6|44×16|
|足端|22,0|22,22|16×6|
|足の側面・天面・裏|0,22|0,28|44×16|
|足の脚、X=0|0,44|50,0|3×3×3|
|頭の脚、X=0|0,38|50,6|3×3×3|
|足の脚、X=13|12,44|50,12|3×3×3|
|頭の脚、X=13|12,38|50,18|3×3×3|

JE の脚の局所軸を X +90°、続いて上表の順に Z 0°/90°/270°/180° 回して各面の法線とU/Vを照合する。上下の面も検査する。足側の天面は BE で Y=22〜37、JE で Y=28〜43。旧処理では末尾6行に脚の75画素と空白21画素が混入した。薄灰色はさらに生成表の新名が古い参照と合わなかった。

## 再検証

`pnpm exec vitest run src/lib/pack/bed.test.ts` では独立に組んだ座標マーカーを両方向の ZIP で比較する。透過・半透明・脚の鏡像、混在する色名、PNG/TGA、別名、PBRの法線方向・寸法違い、旧新境界、モデルBETA、カスタム定義を含む。通常映像の色補正や補間は行わない。未使用の余白は色の移植対象外。カスタム定義、独自アニメ、異寸法、追加支持材、未確認版は警告付き保持または既存の対象外判定とし、実証件数に含めない。

|47×47版組、合成代表入力|組数|確認したこと|
|---|---:|---|
|変換済み実証|650|BE 13版とJE 25版、双方向。各16色の配置とRGBA|
|シートのUV変更不要実証|794|同じエディションで13²＋25²。各16色。薄灰の名前は版に従う|
|未対応または根拠不足|738|世代外またはBE固定資料不足。警告・スキップを確認|
|同版保持のみ・世代外の対照|27|9同版と分割方式内の18組。ゲーム表示は未検証|

試験では入力元と出力先を明示。全版組に対して同じ設定の全直積は実施していない。BE 1.26.70 ↔ JE 1.12.2 は日本語UIから実Workerを経たダウンロードを別途確認。実機では使い捨てワールドで16色を設置し、足側天面の穴、枕と側面のつながり、脚の向き、四方の回転を確認する。本人の元パック・実ゲーム・独自マテリアルでの見え方は未確認。

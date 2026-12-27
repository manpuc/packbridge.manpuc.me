# 26.4 → 1.12.2 の馬の体表（モデル BETA）

この版組でのみ、既知の標準シートを旧版の箱ごとに再配置する。ロバ、ラバ、ゾンビホース、スケルトンホース、ウマの7毛色・4模様の計15スロット。**部分変換**であり、個体の完全対応とは数えない。元ファイルは `packbridge-originals/` 以下に別保管し、明細には実際の描画先と警告を残す。

## 何を根拠にしたか

- 公式の[17w45a](https://www.minecraft.net/en-us/article/minecraft-snapshot-17w45a)で馬のモデル変更、[1.21.5](https://feedback.minecraft.net/hc/en-us/articles/35298208390797-Minecraft-Java-Edition-1-21-5-Spring-to-Life)で鞍の分離、[26.1](https://feedback.minecraft.net/hc/en-us/articles/44551668333837-Minecraft-Java-Edition-26-1)で子の世代変更を確認。これらは全テクセルの資料ではない。
- [1.12.2の旧配置](https://github.com/KealJones/mc-1.12.2-source_files/blob/12ae74ca50912e7f3fe279eeabd3ec02526856e6/src/minecraft/net/minecraft/client/model/ModelHorse.java#L65-L205)と[26.4のパス](https://github.com/misode/mcmeta/tree/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/textures/entity/horse)はJavaの補助資料。新側の部位は[22w43a の計測元](https://github.com/mahtomedi/minecraft/tree/6c42d10e59249c5074e581e1b188e7bcc4cd6d9a/src/main/java/net/minecraft/client/model)と26.4の既存の被覆検査を参照。[Bedrock の旧・新版の箱](https://github.com/Mojang/bedrock-samples/tree/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/models/entity)も寸法の比較に使用。Bedrock の回転・材質を Java の根拠にはしていない。Java 正本・実機は未確認。

## 面ごとの検査

|役割|処理と制約|
|---|---|
|頭・胴・首・たてがみ・耳|64角の基準に対する入力倍率を保ち、128角基準へ面内の画素中心で最近傍投影。左右の耳は共有。頭や胴の幅が変わるため原画全体を可逆には戻せない|
|口・脚|口の上下を3対2、前脚を8対5対3、後脚を9対5対3に分割。左脚の鏡像と両端の向きを含む。独立した蹄の柄はない|
|尾|長手の軸を Y から Z に変更。旧版の3区画の始点は0、3、9。最後の2区画が重なる1セルを両方で参照|
|切断面|1体138面のうち116面は外面、22面は元に専用の面がない。太さの違う蹄の上などは静止中も露出する。各切断面には同一部位の一番近い側面の端を延長し、RGBAをそのまま使う。独立した内側の絵は復元できない|
|別レイヤー|旧版で独立指定できない子、鞍、未照合の馬鎧・PBRは警告と元の退避。ロバ・ラバの荷箱は左右の回転と旧版の採用位置が未確定。装着時に柄が消える可能性がある。旧版でも鞍・荷箱・馬鎧の表示はあり、変換不能とは断定しない|

上端12論理行に絵がある入力、非整数倍率、非正方形、画像処理の上限外、動的設定等はそのまま描画先に挿さない。共有パス・検出した独自モデルは元の関係を保ち警告。独自のUVを網羅的には検出できない。

## 再検査

`pnpm exec vitest run src/lib/pack/same-edition-mobs.test.ts` で面、色、透過、原画、同梱・逆順、付属ファイル、別版、モデルOFFを確認する。マーカーに元座標とαを符号化して、3倍の反転で境界が1画素ずれないことを検査する。

[別候補の静止リグ](https://github.com/manpuc/packbridge.manpuc.me/tree/41d2a5da947efa068d0ebc00d2aadc8028b3fee2/scripts/model-visual)と自作マーカーを使い、実 Worker ZIP の前方・後方・上・下を確認する。直貼りと欠落を陰性対照とし、出力に原画の印があることも確かめる。動作・開口・騎乗・荷箱・装備・子・材質は実機で別に検査が必要。

# 羊の肌と毛、トライデント、Java 26.1 の参照変更

## 確認単位

- ベースは `c8a37085`。Bedrock 1.26.70 → Java 1.8.x と 1.16.2〜1.16.5 を重点検査。セレクタの ID は 1.8.0 と 1.16.2。前者は pack format 1、後者は 6。パッチ版のバイナリ一致までは意味しない。
- [版と索引の出典](same-edition-mobs.md)の Java 32、Bedrock 15 の各組を合成 ZIP で検査する。Java は補助索引。Bedrock は 1.20.0 以降の固定公式サンプル8版とそれ以前の固定補助索引5版。1.17.0 と 1.26.71 は完全一致の資料なし。入力94組、入力または出力184組は参照の実証から除く。最低互換版はモデル世代の保証にならない。
- 実行時の別名は [java-texture-aliases.ts](../src/lib/pack/java-texture-aliases.ts) と [rules.ts](../src/lib/pack/rules.ts) に置く。生成表は変更しない。表を再生成したらファイル名と `_n`、`_s`、`.mcmeta` がそろって同じ採用元を参照することを調べる。

## 羊

[成体・子・毛刈り](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/entity/sheep.entity.json#L5-L18)、
[描画条件](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/render_controllers/sheep.v2.render_controllers.json)、
[モデル](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/models/entity/sheep.geo.json) を分けて照合する。
成体の 64×64 結合シートは上半分が本体、下半分が毛。頭 6×6×8 の UV 原点は (0,0)、4本の脚 4×12×4 は (0,16) を共有する。胴体 8×16×6 は (28,8)。子は別画像・別形状。

従来は TGA の α3 のみ不染色肌に戻し、α2 は Java 側でも 2/255 のままだった。α2 は公式の汎用しきい値ではない。次を満たす場合に限る互換解釈で、適用時は警告を残す。

1. 既知の成体、標準比率の整数倍、実体が TGA。独自の形状・描画指定がない。
2. 本体が 0/2/3/255 のみ。α2 が頭と脚の両方にあり、それ以外にはない。胴体の側面帯に α255 がある。
3. α2 はこの条件下の肌、α3 は従来の肌として RGB を変えず不透明にする。透明部と毛の半分は変えない。肌を染色下地へ入れない。PNG、低αの混在、領域外はα2をそのまま残す。

[Java 1.21.5](https://www.minecraft.net/en-us/article/minecraft-java-edition-1-21-5) から毛は `sheep_wool`、染色用下地は `sheep_wool_undercoat`。それ以前の標準 `sheep_fur` には独立した下地がなく、下地だけを染め分ける情報は失われる。逆方向で既存の肌・毛を合成しても、ない下地は復元できない。分割の根拠がない結合画像を旧 Java の本体に置かない。子羊の別マスクや材質マップを肌と同じ規則で変換しない。

## トライデントと改名

[手持ち](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/attachables/trident.entity.json#L5-L18) と [投擲](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/entity/thrown_trident.entity.json#L5-L12) は同じ `textures/entity/trident` を使う。[32×32 の形状](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/models/entity/trident.geo.json) は柄・横木・共有 UV の左右の歯。インベントリの `textures/items/trident` や激流の画像とは役割が違う。
[Java 1.16.5 の補助資料](https://github.com/misode/mcmeta/blob/63b9c612b4a860131c72d8c24b3f3f12fabf981b/assets/minecraft/models/item/trident_in_hand.json) でも手持ちは組み込み描画、投げる構えは切替対象。画像は再配置せず画素を維持する。ゲームのアニメーション・発光・激流の材質までは未照合。

| Java の対象 | 役割 | 扱い |
| --- | --- | --- |
| [1.13 導入](https://feedback.minecraft.net/hc/en-us/articles/360007323492-Minecraft-Java-Edition-1-13-Update-Aquatic) より前 | アイコン、本体、激流 | 標準の対象なし。理由を付けて有効パス外に保全 |
| 1.13〜1.21.11 | 本体・激流 | `entity/trident.png`、`entity/trident_riptide.png` |
| [26.1](https://www.minecraft.net/en-us/article/minecraft-java-edition-26-1) 以降の検査版 | 本体・激流 | 上記2枚を `entity/trident/` 直下へ |
| 1.13 以降の検査版 | アイコン | `item/trident.png`。モデル設定とは独立 |

[1.13](https://github.com/InventivetalentDev/minecraft-assets/blob/b42fce915639d94144c62fffe940b000b81fe185/assets/minecraft/models/item/trident.json) と [26.4](https://github.com/misode/mcmeta/blob/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/models/item/trident.json) の補助資料ではアイコンの参照は単数形。Java の選択肢32版の補助索引では、導入前の5版に両名ともなく、導入後の27版はすべて単数形。モデルと激流の配置は旧23版と新4版で異なる。変換時に複数形の `items/trident.png` と付属画像・アニメーションを標準アイコンに流用しない。Java 間でパックのモデルからその名前への参照を確認できる場合は、独立した依存画像として保持する。

Java から Bedrock へは、旧名を別の道具などに使う単層モデルの参照先を調べる。[Java 1.19.3](https://www.minecraft.net/en-us/article/minecraft-java-edition-1-19-3) 以降は `items/` が標準の取得範囲から外れるため、アトラスの明示的な割り当ても確認する。[1.21.11](https://www.minecraft.net/en-us/article/minecraft-java-edition-1-21-11) 以降はアイテム用アトラスを使う。割り当てが一意なら色と付属画像を指定された役割へ送る。除外規則や共有で特定できない場合は警告し、旧名の原本を退避する。

Bedrock の激流の色は [1.26.50](https://github.com/Mojang/bedrock-samples/blob/46ba6ea985fb5a92d79a9419198f10dda14c199d/resource_pack/textures/entity/trident_riptide.texture_set.json)、[1.26.60](https://github.com/Mojang/bedrock-samples/blob/15701fa9c13923f12662984c32c124327e40e3d3/resource_pack/textures/entity/trident_riptide.texture_set.json)、[1.26.70](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/entity/trident_riptide.texture_set.json) で同じ `trident_riptide`。[同じ参照の拡張子優先順](https://learn.microsoft.com/en-us/minecraft/creator/reference/content/texturesetsreference/texturesetsconcepts/texturesetsintroduction?view=minecraft-bedrock-stable#referencing-texture-resources) をルートと選択層の両方で検査する。TGA が読めなければ PNG に戻す。競合時に標準定義も入力中の参照も確認できなければ、両原本を退避して理由を残す。退避は未解決であり、変換成功には含めない。

[1.21.11](https://github.com/misode/mcmeta/tree/c5b876288e0df01b5cd5798434b066ab97eff88c/assets/minecraft/textures/entity) と [26.1](https://github.com/misode/mcmeta/tree/fe583fc51f0176c8aea4ad293167443887e5070e/assets/minecraft/textures/entity) の補助索引で変更一覧76件の前後の blob が一致した。矢は補助索引で確認した `spectral_arrow` と `tipped_arrow` を旧名とした。普通の矢へ上書きしない。Java 32×32 版組のうち、両方の索引に移動前か移動後の名前がある50,310条件で、同じ合成マーカーが期待先へ届いたのは修正前47,364、修正後49,724。ムーシュルームとコウモリの586条件は UV 世代差もあり、この単純な画素同一検査では未解決。個別に描画を確かめる必要がある。

## 再検査

```sh
pnpm exec vitest run src/lib/pack/cross-edition-mobs.test.ts src/lib/pack/same-edition-mobs.test.ts -t 'sheep|trident|projectile|arrow|armorstand'
node scripts/audit-cross-edition-mobs.mjs
```

実機は使い捨てワールドで羊を正面・横・脚の裏、毛刈り前後・染色・子の順に比較する。トライデントはアイコン、手持ち、投擲と回収、激流を別々に検査する。自作マーカーの検査と代替描画は、元パックや Java の正本クライアントによる確認を代替しない。

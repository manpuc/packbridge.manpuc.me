# Java 26.4 → Java 1.12.2 のモデル検査

この組に限った保護策。モデルBETAの既定や同版、他の版組に対する対応表は変えない。[設置したベッド](bed-sheets.md)は別の修正。[海面の色](java-ocean.md)も独立した検査対象。

## どの絵が描かれるか

旧版の[描画・モデルの補助資料](https://github.com/KealJones/mc-1.12.2-source_files/tree/12ae74ca50912e7f3fe279eeabd3ec02526856e6/src/minecraft/net/minecraft/client)、[旧画像の索引](https://github.com/InventivetalentDev/minecraft-assets/tree/3360cc4a4e7be0183be2fae38622dfece4468401/assets/minecraft/textures/entity)、[新版の索引](https://github.com/misode/mcmeta/tree/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/textures/entity)を照合した。数値は補助資料の被覆と自作マーカーによる。本人のパック、Java正本クライアントと実ゲームは未照合。

|参照先（textures/entity/ 以下）|旧版での採用条件|版の根拠と検査|
|---|---|---|
|slime/magmacube.png|モデルBETAがONで、色と付属マップの全てが旧面で同じ値を要求すること|1.21.4の前後で64×32と64×64に分岐。[ModelMagmaCube](https://github.com/KealJones/mc-1.12.2-source_files/blob/12ae74ca50912e7f3fe279eeabd3ec02526856e6/src/minecraft/net/minecraft/client/model/ModelMagmaCube.java#L13-L36)の8段＋中心の1,376面サンプルは768セルを使う。224セルは重複。色付きの上面、異なるα、法線のどれかが衝突すれば元の一式を保留|
|horse/ の成体5種と模様|ロバ・ラバ・ゾンビ馬・スケルトン馬、馬の7色・模様4種、合計15枚は[条件付きの体表投影](legacy-horse-faces.md)。不適合・モデルOFFは保留|[17w45a](https://www.minecraft.net/en-us/article/minecraft-snapshot-17w45a)でモデル変更。[ModelHorse](https://github.com/KealJones/mc-1.12.2-source_files/blob/12ae74ca50912e7f3fe279eeabd3ec02526856e6/src/minecraft/net/minecraft/client/model/ModelHorse.java#L65-L205)は128角で上下顎・脚12区画・尾3区画を別々に読む。64角の新シートをそのまま割り当てるとロバ・ゾンビ馬は頭前面の旧不透明部25点中25点が透明|
|illager/vex.png、vex_charging.png|通常と攻撃中の2枚を保留|[1.19.3](https://www.minecraft.net/en-us/article/minecraft-java-edition-1-19-3)でモデル変更。旧[ModelVex](https://github.com/KealJones/mc-1.12.2-source_files/blob/12ae74ca50912e7f3fe279eeabd3ec02526856e6/src/minecraft/net/minecraft/client/model/ModelVex.java#L18-L39)とModelBipedの胸前面で96点中96点が透明|
|villager/villager.png、zombie_villager/zombie_villager.png|旧版と同名の新素体2枚を保留。旧版職業絵の同梱時は上書きしない|[1.14](https://www.minecraft.net/en-us/article/village---pillage-out-java-)以後の地域と職業レイヤーは旧来の一枚絵と異なる。[ModelVillager](https://github.com/KealJones/mc-1.12.2-source_files/blob/12ae74ca50912e7f3fe279eeabd3ec02526856e6/src/minecraft/net/minecraft/client/model/ModelVillager.java#L31-L53) と ModelZombieVillager が読む上着の前面 (6,44) 8×18で、旧不透明部132点中132点と118点中118点が透明|

旧テクセル中心から新画像を最近傍で採った**無変換時**の比較。透過差が隠れた裏面、着色、重ね着、装飾による場合もあるため、差の有無だけでは変換しない。マグマキューブは補助資料の26.4の色画像では共有セルの衝突が0件。実際の崩れが設定か、独自の色・材質かは未特定。共有セルに異なる色を置いた合成入力では再現した。

## 保留の契約

- Java 26.4 → 1.12.2 で、元版の標準の参照が登録済みで旧版の対応先がない場合は、同名のまま有効な変換として数えない。例えばアレイだけなら0件。石を同梱した場合は石を変換し、アレイを退避する。色・法線・反射・付属メタデータを一緒に扱う。確認できた独自モデルの共有参照は残す。未知の名前や他の版には適用しない。
- [26.4 の補助索引](https://github.com/misode/mcmeta/tree/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/textures/entity) と [1.12.2 の補助索引](https://github.com/InventivetalentDev/minecraft-assets/tree/3360cc4a4e7be0183be2fae38622dfece4468401/assets/minecraft/textures/entity) による経路の検査。対応先未特定は、表現不能の証明とは分ける。例えばネコは独立種として登場する前でも、黒・赤・シャムの3柄を旧ヤマネコの参照に移せる。種の有無だけで画像を一括除外しない。

- 同梱の独自モデルや他の既知の参照が使うパスは動かさず、手動確認を促す。未検出の独自仕様は保証しない。
- 上記の互換性のない標準シートは、他に有効な出力があれば `packbridge-originals/` 以下に元バイトを保存する。使用済みなら別の番号を使う。ゲームが参照する `assets/` には置かず、警告と保存先をスキップ明細に残す。実ゲームでは下位パックか既定素材が見える。唯一の入力が保留なら変換0件、ダウンロードなし。元の入力を手元に残す。
- 素材を保持したこと、PNGが出たこと、下位の既定素材に戻ったことを互換性の証明には含めない。旧モデルにない子、地域別、装備、新しいレイヤーは引き続き未対応がある。

## 照合した分母（#44 基点）

[26.4 の登録名](https://github.com/misode/mcmeta/blob/9d95ed818cb140a07913fcf86e597d75270398f9/entity_type/data.json)のうちスポーンエッグの89種＋ジャイアントとイリュージョナーの91種を、[旧版の登録表](https://github.com/KealJones/mc-1.12.2-source_files/blob/12ae74ca50912e7f3fe279eeabd3ec02526856e6/src/minecraft/net/minecraft/entity/EntityList.java#L311-L393)と照合した。1.12.2に独立した種がない42種と、旧IDを含めて対応する49種を分ける。

|種全体での判定|種数|理由|
|---|---:|---|
|変換済み実証|0|マグマの互換マーカーは限定条件の証拠|
|変更不要実証|0|同名・同寸法だけでは数えない|
|未対応または一部が失われる|27|26種は少なくとも1役割が旧画像参照に届かない。残るドラゴンも独立した翼膜裏色を移せない場合がある|
|対象版未登場|42|旧ヤマネコの飼い猫柄は独立したネコの存在と区別|
|根拠・実機未確認|22|候補パスが全てあっても姿勢、材質、各面の証明がない|

全 `textures/entity/` の746 PNG＋16メタデータを、同寸法の自作マーカーと合成設定に置換して一括変換。主対象は種別・装備・共有描画の543ファイル。残る219ファイルも対照に含めた。旧画像一覧に一致するものは主対象の105件（警告3件を含む）、元のまま未到達で警告418件、保留20件。攻撃ビームなど種に直接割り当てていない依存は別途確認を要する。全素材対応やゲームでの合格を意味しない。

## 再検査

```sh
pnpm exec vitest run src/lib/pack/same-edition-mobs.test.ts src/lib/pack/water-conduit.test.ts
```

日本語UIで元版26.4、出力1.12.2を明示し、モデルBETAのON/OFFを分ける。マグマは静止と跳躍、馬は口・脚・尾・模様、ヴェックスは攻撃状態、村人は無職と職業持ちを確認。使い捨てワールドで優先順を固定し、下位パックだけの表示と区別する。元画像と出力の役割、実際の警告、設定とバージョンが分かる状態で記録する。

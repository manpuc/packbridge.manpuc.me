import type { Language } from './config';
import { compareVersions, LAST_UNTRACKED_VERSION } from '../updates';

export const changelog = {
  ja: {
    title: '更新履歴',
    description: 'PackBridgeで新しくできるようになったことや修正した不具合を、バージョンごとに紹介します。',
    latest: '最新版',
    updated: 'PackBridgeが更新されました！',
    view: '更新履歴を見る',
    close: '更新通知を閉じる',
  },
  en: {
    title: 'Changelog',
    description: 'See what changed in each version of PackBridge, including new features and bug fixes.',
    latest: 'Latest',
    updated: 'PackBridge has been updated!',
    view: 'View changelog',
    close: 'Dismiss update notification',
  },
  ko: {
    title: '업데이트 내역',
    description: 'PackBridge 버전별로 추가된 기능과 수정된 오류를 확인하세요.',
    latest: '최신 버전',
    updated: 'PackBridge가 업데이트되었습니다!',
    view: '업데이트 내역 보기',
    close: '업데이트 알림 닫기',
  },
  zh: {
    title: '更新日志',
    description: '按版本查看 PackBridge 新增的功能和修复的问题。',
    latest: '最新版',
    updated: 'PackBridge 已更新！',
    view: '查看更新日志',
    close: '关闭更新通知',
  },
  tl: {
    title: 'Mga pagbabago',
    description: 'Tingnan ang mga bagong feature at mga problemang naayos sa bawat bersyon ng PackBridge.',
    latest: 'Pinakabago',
    updated: 'Na-update na ang PackBridge!',
    view: 'Tingnan ang mga pagbabago',
    close: 'Isara ang abiso sa update',
  },
  es: {
    title: 'Historial de cambios',
    description: 'Consulta las novedades y los errores corregidos en cada versión de PackBridge.',
    latest: 'Última versión',
    updated: '¡Se ha actualizado PackBridge!',
    view: 'Ver los cambios',
    close: 'Cerrar el aviso de actualización',
  },
  fr: {
    title: 'Historique des mises à jour',
    description: 'Retrouvez les nouveautés et les corrections de chaque version de PackBridge.',
    latest: 'Dernière version',
    updated: 'PackBridge a été mis à jour !',
    view: 'Voir les nouveautés',
    close: 'Fermer la notification de mise à jour',
  },
  de: {
    title: 'Versionsverlauf',
    description: 'Hier finden Sie die Neuerungen und Fehlerbehebungen jeder PackBridge-Version.',
    latest: 'Aktuelle Version',
    updated: 'PackBridge wurde aktualisiert!',
    view: 'Änderungen ansehen',
    close: 'Update-Hinweis schließen',
  },
} satisfies Record<Language, {
  title: string;
  description: string;
  latest: string;
  updated: string;
  view: string;
  close: string;
}>;

const sectionTitles = {
  ja: ['新機能・改善', '不具合修正'],
  en: ['New features and improvements', 'Bug fixes'],
  ko: ['새 기능 및 개선 사항', '버그 수정'],
  zh: ['新功能与改进', '问题修复'],
  tl: ['Mga bagong feature at pagpapahusay', 'Mga naayos na problema'],
  es: ['Novedades y mejoras', 'Corrección de errores'],
  fr: ['Nouveautés et améliorations', 'Correctifs'],
  de: ['Neuerungen und Verbesserungen', 'Fehlerbehebungen'],
} satisfies Record<Language, [string, string]>;

// Newest first. Keep release notes in Astro frontmatter so future entries never ship to the browser.
const releases = {
  '1.7.3': {
    ja: [
      '変換に失敗したときの原因をより分かりやすく説明し、不具合報告の内容を改善しました。',
      '大きな更新があったときだけお知らせするようにしました。小さな変更も更新履歴で確認できます。',
    ],
    en: [
      'We improved how we explain failed conversions and what details bug reports include.',
      'You’ll only see notifications for bigger updates. Smaller changes are still listed in the changelog.',
    ],
    ko: [
      '변환 실패 원인에 대한 안내와 오류 신고에 포함되는 내용을 개선했습니다.',
      '이제 큰 업데이트가 있을 때만 알림이 표시됩니다. 작은 변경 사항도 업데이트 내역에서 확인할 수 있습니다.',
    ],
    zh: [
      '改进了转换失败时的原因说明和问题报告的内容。',
      '现在只在有较大更新时显示通知。小改动也会列在更新日志中。',
    ],
    tl: [
      'Pinahusay namin ang paliwanag kung bakit nabigo ang conversion at ang mga detalye sa ulat ng problema.',
      'Makakatanggap ka lang ng abiso para sa malalaking update. Makikita pa rin sa listahan ng mga pagbabago ang maliliit na update.',
    ],
    es: [
      'Mejoramos las explicaciones de por qué falla una conversión y la información que incluyen los informes de errores.',
      'Solo verás avisos de las actualizaciones importantes. Los cambios menores seguirán en el historial.',
    ],
    fr: [
      'Nous avons amélioré les explications en cas d’échec de la conversion et le contenu des rapports de problème.',
      'Seules les mises à jour importantes déclenchent une notification. Les petits changements figurent toujours dans l’historique.',
    ],
    de: [
      'Die Gründe für fehlgeschlagene Konvertierungen werden verständlicher erklärt. Auch die Angaben in Fehlermeldungen wurden verbessert.',
      'Sie erhalten nur noch Hinweise auf größere Updates. Kleinere Änderungen finden Sie weiterhin im Versionsverlauf.',
    ],
  },
  '1.7.2': {
    ja: [
      '変換に失敗したとき、判別できた原因と対処方法を分かりやすく表示するようにしました。',
      'クイック報告に、原因調査に役立つ情報を追加しました。氏名や連絡先、ファイル名は報告内容に含まれません。',
      '不具合報告の画面を見やすく、操作しやすくしました。',
      'パックを提供して詳しく報告したい方に向けて、報告画面に送付先のメールアドレスを掲載しました。',
    ],
    en: [
      'If a conversion fails and the cause is known, PackBridge now explains what went wrong and what to try next.',
      'Quick reports now include more details to help diagnose the problem. They leave out your name, contact details and file names.',
      'The bug report form is easier to read and use.',
      'The report page now lists an email address if you’d like to share a pack to help us investigate.',
    ],
    ko: [
      '변환에 실패한 원인을 확인할 수 있으면 그 이유와 해결 방법을 안내합니다.',
      '빠른 신고에 이름, 연락처, 파일 이름을 포함하지 않고도 원인 파악에 도움이 되는 정보를 보낼 수 있습니다.',
      '오류 신고 화면을 더 읽기 쉽고 사용하기 편하게 개선했습니다.',
      '팩을 공유해 문제를 자세히 알리고 싶은 분을 위해 신고 화면에 이메일 주소를 추가했습니다.',
    ],
    zh: [
      '转换失败时，如果能确定原因，PackBridge 会说明原因并给出处理建议。',
      '快速报告可提供更多有助于排查问题的信息，报告内容不含姓名、联系方式或文件名。',
      '问题报告页面更清晰，操作更方便。',
      '如果想提供资源包来详细说明问题，可以使用报告页面新增的邮箱地址。',
    ],
    tl: [
      'Kapag natukoy kung bakit nabigo ang conversion, makikita mo ang dahilan at kung ano ang puwede mong subukan.',
      'Mas maraming detalye ang maipapadala sa mabilisang ulat para matukoy ang sanhi ng problema. Hindi kasama ang pangalan mo, detalye sa pakikipag-ugnayan o mga pangalan ng file.',
      'Mas madaling basahin at gamitin ang form sa pag-uulat ng problema.',
      'May email address na sa pahina ng pag-uulat kung gusto mong magbahagi ng pack para masuri namin ang problema.',
    ],
    es: [
      'Si la conversión falla y se conoce la causa, ahora verás qué ha ocurrido y qué puedes hacer.',
      'El informe rápido aporta más información para investigar el problema. No incluye tu nombre, tus datos de contacto ni los nombres de los archivos.',
      'El formulario para informar de errores es más claro y fácil de usar.',
      'Si quieres compartir un paquete para explicar el problema en detalle, encontrarás una dirección de correo en la página del informe.',
    ],
    fr: [
      'Si la conversion échoue et que la cause est connue, PackBridge explique ce qui s’est passé et propose une marche à suivre.',
      'Le rapport rapide fournit plus de détails utiles au diagnostic, sans inclure votre nom, vos coordonnées ni les noms de fichiers.',
      'Le formulaire de signalement est plus lisible et plus facile à utiliser.',
      'Une adresse e-mail figure désormais sur la page de signalement si vous souhaitez partager un pack pour illustrer le problème.',
    ],
    de: [
      'Wenn die Ursache einer fehlgeschlagenen Konvertierung bekannt ist, zeigt PackBridge jetzt den Grund und mögliche nächste Schritte an.',
      'Schnellmeldungen enthalten mehr Hinweise zur Fehlersuche. Ihr Name, Ihre Kontaktdaten und Dateinamen sind darin nicht enthalten.',
      'Das Formular für Fehlermeldungen ist übersichtlicher und einfacher zu bedienen.',
      'Auf der Meldeseite finden Sie jetzt eine E-Mail-Adresse, falls Sie uns zur Fehlersuche ein Paket schicken möchten.',
    ],
  },
  '1.7.1': {
    ja: [
      '大容量のテクスチャパックへの対応を改善しました。以前はファイル数の制限で変換できなかった一部のパックが変換できるようになりました。',
      'スマートフォンで負荷の高いパックを変換する前に、確認画面を表示するようになりました。',
      '変換に失敗したとき、少ない操作でエラーを報告できるようになりました。',
      '不具合報告に変換元・変換先のバージョンを追加し、報告内容のコピーや保存にも対応しました。',
      'Java版から統合版への変換時、一部の効果音が正しく変換されない問題を修正しました。',
      '更新通知や変換ページ、報告画面の表示を改善しました。',
    ],
    en: [
      'Improved support for large texture packs. You can now convert some packs that previously hit the file count limit.',
      'On phones, PackBridge asks for confirmation before starting a resource-intensive conversion.',
      'You can report a failed conversion in fewer steps.',
      'Bug reports now include optional source and target versions. You can also copy or save your report.',
      'Fixed an issue that caused some sound effects to convert incorrectly from Java Edition to Bedrock Edition.',
      'Improved the layout of update notifications, conversion pages and report forms.',
    ],
    ko: [
      '대용량 텍스처 팩 지원을 개선했습니다. 파일 수 제한으로 변환할 수 없었던 일부 팩도 이제 변환할 수 있습니다.',
      '스마트폰에서 처리 부담이 큰 팩을 변환하기 전에 확인 화면이 표시됩니다.',
      '변환에 실패했을 때 더 간편하게 오류를 신고할 수 있습니다.',
      '오류 신고에 변환 전후의 버전을 선택할 수 있는 항목을 추가했습니다. 신고 내용도 복사하거나 저장할 수 있습니다.',
      '자바 에디션에서 베드락 에디션으로 변환할 때 일부 효과음이 제대로 변환되지 않던 문제를 수정했습니다.',
      '업데이트 알림과 변환 페이지, 오류 신고 화면의 표시를 개선했습니다.',
    ],
    zh: [
      '改进了对大型纹理包的支持。部分此前因文件数量超限而无法转换的纹理包现在可以转换了。',
      '在手机上转换资源占用较高的纹理包前，系统会先请你确认。',
      '转换失败时，你可以用更少的步骤报告错误。',
      '报告问题时可以填写转换前后的版本，还能复制或保存报告内容。',
      '修复了从 Java 版转换到基岩版时部分音效无法正确转换的问题。',
      '改进了更新通知、转换页面和问题报告页面的显示效果。',
    ],
    tl: [
      'Mas marami nang malalaking texture pack ang puwedeng i-convert, kabilang ang ilang pack na dati ay lumalampas sa limitasyon sa bilang ng file.',
      'Sa telepono, hihingi muna ng kumpirmasyon ang PackBridge bago mag-convert ng pack na mabigat sa device.',
      'Mas kaunti na ang hakbang sa pag-uulat ng error kapag hindi natuloy ang conversion.',
      'Puwede mo nang ilagay sa ulat ang bersyon ng orihinal na pack at ang bersyong pinili mong kalabasan. Puwede mo ring kopyahin o i-save ang ulat.',
      'Inayos ang ilang sound effect na hindi na-convert nang tama mula sa Java Edition papuntang Bedrock Edition.',
      'Pinahusay ang hitsura ng mga abiso sa update, mga pahina ng conversion at form sa pag-uulat.',
    ],
    es: [
      'Mejoramos la compatibilidad con los paquetes de texturas grandes. Ahora puedes convertir algunos paquetes que antes superaban el límite de archivos.',
      'En el móvil, PackBridge te pide confirmación antes de convertir un paquete que requiere muchos recursos.',
      'Ahora puedes informar de un error de conversión en menos pasos.',
      'Puedes indicar las versiones de origen y destino en los informes de errores, así como copiar o guardar el informe.',
      'Corregimos un problema que impedía convertir correctamente algunos efectos de sonido de Java Edition a Bedrock Edition.',
      'Mejoramos la presentación de los avisos de actualización, las páginas de conversión y los formularios de informe.',
    ],
    fr: [
      'La prise en charge des packs de textures volumineux a été améliorée. Vous pouvez désormais convertir certains packs qui dépassaient la limite de fichiers.',
      'Sur smartphone, PackBridge vous demande confirmation avant de lancer une conversion qui nécessite beaucoup de ressources.',
      'Vous pouvez signaler un échec de conversion en moins d’étapes.',
      'Vous pouvez préciser les versions source et cible dans votre signalement, puis le copier ou l’enregistrer.',
      'Nous avons corrigé un problème qui empêchait la conversion de certains effets sonores de Java Edition vers Bedrock Edition.',
      'Nous avons amélioré l’affichage des notifications de mise à jour, des pages de conversion et des formulaires de signalement.',
    ],
    de: [
      'Wir haben die Unterstützung für große Texturpakete verbessert. Einige Pakete, die bisher die maximale Dateianzahl überschritten haben, lassen sich jetzt konvertieren.',
      'Auf dem Smartphone fragt PackBridge vor einer besonders aufwendigen Konvertierung nach deiner Bestätigung.',
      'Wenn eine Konvertierung fehlschlägt, kannst du den Fehler jetzt in weniger Schritten melden.',
      'Du kannst in Fehlermeldungen die Ausgangs- und Zielversion angeben und die Meldung kopieren oder speichern.',
      'Ein Fehler bei der Konvertierung bestimmter Soundeffekte von der Java Edition zur Bedrock Edition wurde behoben.',
      'Die Darstellung von Update-Hinweisen, Konvertierungsseiten und Meldeformularen wurde verbessert.',
    ],
  },
  '1.7.0': {
    ja: [
      '統合版からJava版への変換で、使いたいサブパックを選べます。ベータ機能の「ベースのみ抽出」をオンにすると、共通の素材だけを変換できます。',
      '変換後に「別条件で再変換」から、同じファイルを別の設定で変換できます。',
      '一部のパックで羊の顔や足が透ける問題を改善しました。旧Java版向けのトライデントの画像と、炎のアニメーションの再生順も見直しました。',
      '拡張子がPNGでも、中身がJPEGのパックアイコンを対応ブラウザで変換できるようになりました。',
      '変換ガイドを29組追加し、合計43組のバージョンから選べるようにしました。',
      '更新履歴を追加しました。更新後に再び訪れたときに、新しいバージョンをお知らせします。',
    ],
    en: [
      'Choose a subpack when converting from Bedrock to Java, or turn on the base-only beta option to convert just the shared files.',
      'You can change settings and convert the same file again without reselecting it.',
      'Improved the handling of sheep faces and legs that appeared transparent in some packs. We also adjusted trident textures for older Java versions and the order of fire animation frames.',
      'Supported browsers can now convert JPEG pack icons saved with a PNG extension.',
      'Added guides for 29 more version pairs, bringing the total to 43.',
      'Added a changelog and a notice when you return after an update.',
    ],
    ko: [
      '베드락 에디션에서 자바 에디션으로 변환할 때 서브팩을 선택할 수 있습니다. 베타 기능으로 공통 파일만 따로 변환할 수도 있습니다.',
      '파일을 다시 선택하지 않고 설정을 바꿔 같은 파일을 다시 변환할 수 있습니다.',
      '일부 팩에서 양의 얼굴과 다리가 투명하게 보이는 문제를 개선했습니다. 이전 자바 버전의 삼지창 텍스처와 불 애니메이션의 재생 순서도 조정했습니다.',
      '지원되는 브라우저에서는 확장자가 PNG인 JPEG 형식의 팩 아이콘도 변환할 수 있습니다.',
      '버전 조합 29개에 대한 변환 가이드를 추가해 총 43개 조합을 안내합니다.',
      '업데이트 내역을 추가했습니다. 새 버전이 나오면 다음 방문 때 알려 드립니다.',
    ],
    zh: [
      '从基岩版转换到 Java 版时，可以选择子包，也可以开启测试功能，只转换基础包中的共用文件。',
      '转换完成后，可以修改设置并再次转换同一个文件，无需重新选择文件。',
      '改善了部分资源包中羊的脸和腿变透明的问题。还调整了Java 版早期版本的三叉戟纹理和火焰动画的播放顺序。',
      '在支持的浏览器中，扩展名为 PNG 的 JPEG 格式资源包图标也可以转换了。',
      '新增了 29 组版本的转换指南，现共涵盖 43 组。',
      '新增了更新日志。发布新版本后，再次访问时会收到提示。',
    ],
    tl: [
      'Makakapili ka na ng subpack kapag nagko-convert mula Bedrock papuntang Java. Sa beta, puwede ring ang mga file lang sa base pack ang i-convert.',
      'Puwede mong baguhin ang mga setting at ulitin ang conversion nang hindi na kailangang piliin ulit ang file.',
      'Binawasan ang problema sa ilang pack kung saan nagiging transparent ang mukha at mga binti ng tupa. Inayos din ang mga texture ng trident sa mga lumang bersyon ng Java at ang pagkakasunod ng mga frame ng apoy.',
      'Sa mga browser na sumusuporta rito, puwede nang i-convert ang mga icon ng pack na JPEG pero PNG ang extension.',
      'Nagdagdag ng mga gabay para sa 29 pang pares ng bersyon. May gabay na para sa 43 pares.',
      'Makikita mo na ang mga pagbabago sa bawat bersyon. May abiso rin sa pagbalik mo pagkatapos ng update.',
    ],
    es: [
      'Al convertir de Bedrock a Java, puedes elegir un subpaquete o activar la opción beta para convertir solo los archivos del paquete base.',
      'Puedes cambiar los ajustes y repetir la conversión sin volver a seleccionar el archivo.',
      'Mejoramos la conversión de la cara y las patas de las ovejas que se veían transparentes en algunos paquetes. También ajustamos las texturas del tridente para versiones anteriores de Java y el orden de los fotogramas del fuego.',
      'Los navegadores compatibles ya pueden convertir los iconos de paquete en formato JPEG con extensión PNG.',
      'Añadimos guías para 29 combinaciones de versiones más. Ya hay 43 en total.',
      'Añadimos un historial de cambios. Verás un aviso cuando vuelvas después de una actualización.',
    ],
    fr: [
      'Lors de la conversion de Bedrock vers Java, vous pouvez choisir un sous-pack ou activer l’option bêta pour ne convertir que les fichiers du pack de base.',
      'Vous pouvez modifier les réglages et relancer la conversion sans avoir à sélectionner de nouveau le fichier.',
      'Nous avons réduit les problèmes de transparence du visage et des pattes des moutons dans certains packs. Nous avons aussi ajusté les textures du trident pour les anciennes versions de Java et l’ordre des images de l’animation du feu.',
      'Les navigateurs compatibles peuvent désormais convertir les icônes de pack au format JPEG portant l’extension PNG.',
      'Nous avons ajouté 29 guides de conversion pour couvrir au total 43 combinaisons de versions.',
      'Un historique des mises à jour est disponible. Un message vous avertira à votre retour après une mise à jour.',
    ],
    de: [
      'Bei der Konvertierung von Bedrock zu Java können Sie ein Unterpaket auswählen. Mit der Beta-Option lassen sich auch nur die Dateien des Basispakets konvertieren.',
      'Sie können die Einstellungen ändern und die Konvertierung wiederholen, ohne die Datei erneut auszuwählen.',
      'In einigen Paketen erschienen Gesichter und Beine von Schafen durchsichtig. Wir haben die Verarbeitung dieser Texturen verbessert und die Dreizacktexturen für ältere Java-Versionen sowie die Bildfolge der Feueranimation angepasst.',
      'Unterstützte Browser können jetzt auch Paketsymbole im JPEG-Format mit der Dateiendung PNG konvertieren.',
      '29 neue Anleitungen ergänzen die bisherigen Hinweise. Damit stehen Anleitungen für 43 Versionspaare zur Verfügung.',
      'Im Versionsverlauf finden Sie die Änderungen. Beim ersten Besuch nach einem Update erscheint ein Hinweis.',
    ],
  },
  '1.6.10': {
    ja: [
      '動くテクスチャの表示が不自然になる問題を修正しました。',
      '一部の翻訳文が途中で切れる不具合を修正しました。',
      'パックの読み込みや画像・音声の変換をより安定させました。',
    ],
    en: [
      'Fixed unnatural transitions in some animated textures.',
      'Fixed an issue that cut off some translated text.',
      'Improved reliability when loading packs and converting images or audio.',
    ],
    ko: [
      '일부 움직이는 텍스처가 부자연스럽게 바뀌던 문제를 수정했습니다.',
      '번역문이 중간에 잘리는 오류를 수정했습니다.',
      '팩 불러오기와 이미지 및 오디오 변환이 더 안정적으로 작동합니다.',
    ],
    zh: [
      '修复了部分动态纹理过渡不自然的问题。',
      '修复了部分译文被截断的问题。',
      '提高了资源包加载和图像、音频转换的稳定性。',
    ],
    tl: [
      'Inayos ang hindi natural na paglipat ng mga frame sa ilang gumagalaw na texture.',
      'Inayos ang pagkaputol ng ilang salin sa gitna ng teksto.',
      'Mas maaasahan na ang pag-load ng pack at pag-convert ng mga larawan at tunog.',
    ],
    es: [
      'Se han corregido las transiciones poco naturales de algunas texturas animadas.',
      'Se ha corregido un error que cortaba parte de las traducciones.',
      'Se ha mejorado la estabilidad al cargar paquetes y convertir imágenes y audio.',
    ],
    fr: [
      'Correction de transitions peu naturelles dans certaines textures animées.',
      'Certains textes traduits étaient tronqués. Ils s’affichent à présent en entier.',
      'Le chargement des packs et la conversion des images et des sons sont plus fiables.',
    ],
    de: [
      'Unnatürliche Übergänge bei einigen animierten Texturen wurden korrigiert.',
      'Manche Übersetzungen wurden abgeschnitten. Der Fehler ist behoben.',
      'Das Laden von Paketen und die Konvertierung von Bildern und Audiodateien sind zuverlässiger.',
    ],
  },
  '1.6.9': {
    ja: [
      'TGA画像、翻訳、アニメーション、サウンド設定、一部の画面用画像を標準で変換するようになりました。',
      '時計やコンパスのアニメーションをJava版と統合版の間で変換できるようになりました。',
    ],
    en: ['TGA images, translations, animations, sound definitions and some interface graphics now convert by default.', 'Clock and compass animations now convert between Java and Bedrock.'],
    ko: ['TGA 이미지, 번역, 애니메이션, 사운드 설정과 일부 화면 요소가 기본으로 변환됩니다.', '자바와 베드락 간에 시계와 나침반 애니메이션을 변환할 수 있습니다.'],
    zh: ['现在默认转换 TGA 图像、译文、动画、声音定义和部分界面图像。', '时钟和指南针的动画可以在 Java 版和基岩版之间互转。'],
    tl: ['Awtomatiko nang kino-convert ang mga larawang TGA, salin, animation, setting ng tunog at ilang larawan sa interface.', 'Puwede nang i-convert ang mga animation ng orasan at kompas mula Java papuntang Bedrock at pabalik.'],
    es: ['Las imágenes TGA, las traducciones, las animaciones, las definiciones de sonido y algunos gráficos de la interfaz se convierten de forma predeterminada.', 'Ya puedes convertir las animaciones del reloj y la brújula entre Java y Bedrock.'],
    fr: ['Les images TGA, les traductions, les animations, les définitions de sons et certains éléments de l’interface sont convertis par défaut.', 'Les animations des montres et des boussoles peuvent être converties entre Java et Bedrock.'],
    de: ['TGA-Bilder, Übersetzungen, Animationen, Sounddefinitionen und einige Oberflächengrafiken werden standardmäßig konvertiert.', 'Uhr- und Kompassanimationen lassen sich zwischen Java und Bedrock übertragen.'],
  },
  '1.6.8': {
    ja: ['選んだパックのエディションが変換元と逆の場合、変換方向を自動で切り替えるようにしました。', 'パックの対応バージョンを誤って判定する問題を修正しました。'],
    en: ['The conversion direction now switches automatically if the pack is for the other edition.', 'Fixed incorrect version detection for some packs.'],
    ko: ['선택한 팩의 에디션이 변환 방향과 맞지 않으면 방향이 자동으로 바뀝니다.', '일부 팩의 버전을 잘못 인식하던 문제를 수정했습니다.'],
    zh: ['如果选中的 Java 版或基岩版资源包与当前转换方向不符，会自动切换方向。', '修复了部分资源包版本识别错误的问题。'],
    tl: ['Awtomatikong nagbabago ang direksiyon ng conversion kung para sa kabilang edisyon ang napiling pack.', 'Inayos ang maling pagtukoy sa bersyon ng ilang pack.'],
    es: ['Si el paquete es de la otra edición, se invierte automáticamente la dirección de la conversión.', 'Se ha corregido la detección de la versión de algunos paquetes.'],
    fr: ['Le sens de conversion s’inverse automatiquement si le pack appartient à l’autre édition.', 'Correction d’une erreur de détection de la version de certains packs.'],
    de: ['Wenn ein Paket zur anderen Edition gehört, wechselt die Konvertierungsrichtung automatisch.', 'Bei manchen Paketen wurde die Version falsch erkannt. Das wurde korrigiert.'],
  },
  '1.6.7': {
    ja: ['音声の変換に失敗したときに、元の音声を残せず処理が止まる問題を修正しました。'],
    en: ['Fixed a crash that could prevent the original audio from being kept when re-encoding failed.'],
    ko: ['오디오 변환에 실패했을 때 원본을 유지하지 못하고 작업이 중단되던 오류를 수정했습니다.'],
    zh: ['修复了音频转码失败时无法保留原音频并导致转换中断的问题。'],
    tl: ['Inayos ang paghinto ng proseso kapag hindi maitabi ang orihinal na tunog matapos mabigo ang conversion.'],
    es: ['Se ha corregido un fallo que interrumpía el proceso e impedía conservar el audio original si no se podía convertir.'],
    fr: ['Correction d’un blocage qui empêchait de conserver le son d’origine en cas d’échec du réencodage.'],
    de: ['Bei einem Fehler beim Umwandeln von Audiodateien konnte die Verarbeitung abbrechen, bevor der Originalton übernommen wurde. Das wurde behoben.'],
  },
  '1.6.6': {
    ja: ['統合版からJava版に変換するとき、ブロックの画像サイズやアニメーション設定をJava版に合わせる処理を改善しました。'],
    en: ['Improved how block texture sizes and animation settings are adapted when converting from Bedrock to Java.'],
    ko: ['베드락에서 자바로 변환할 때 블록 텍스처 크기와 애니메이션 설정을 자바에 맞게 조정하는 방식을 개선했습니다.'],
    zh: ['从基岩版转换到 Java 版时，方块纹理尺寸和动画设置更符合 Java 版的要求。'],
    tl: ['Mas maayos nang naiaangkop sa Java ang laki ng mga texture ng block at ang mga setting ng animation mula sa Bedrock.'],
    es: ['Al pasar de Bedrock a Java, se ajustan mejor los tamaños de las texturas de los bloques y la configuración de las animaciones.'],
    fr: ['La taille des textures de blocs et les paramètres d’animation sont mieux adaptés lors du passage de Bedrock à Java.'],
    de: ['Bei der Konvertierung von Bedrock zu Java werden die Größe der Blocktexturen und die Animationseinstellungen besser an Java angepasst.'],
  },
  '1.6.5': {
    ja: ['LINEなどのアプリ内で保存できない場合に、外部ブラウザで開く方法を案内するようにしました。', '変換できなかったファイルと理由をテキストで保存できるようになりました。'],
    en: ['Added guidance for opening the site in a browser when downloads may fail inside apps such as LINE.', 'You can save a text file listing skipped files and the reasons they were skipped.'],
    ko: ['LINE 등 앱 안에서 다운로드가 어려울 때 외부 브라우저로 여는 방법을 안내합니다.', '변환에서 제외된 파일과 그 이유를 텍스트 파일로 저장할 수 있습니다.'],
    zh: ['在 LINE 等应用内可能无法下载时，会提示如何用外部浏览器打开网站。', '可以将跳过的文件列表和原因保存为文本文件。'],
    tl: ['May gabay na sa pagbukas sa ibang browser kung hindi gumagana ang pag-download sa loob ng app gaya ng LINE.', 'Puwede mong i-save sa text file ang listahan ng mga nilaktawang file at ang dahilan ng bawat isa.'],
    es: ['Si la descarga puede fallar dentro de aplicaciones como LINE, se explica cómo abrir la página en otro navegador.', 'Puedes guardar la lista de archivos omitidos y los motivos en un archivo de texto.'],
    fr: ['Si le téléchargement risque d’échouer dans une application comme LINE, une aide explique comment ouvrir le site dans un navigateur externe.', 'Vous pouvez enregistrer la liste des fichiers ignorés et les motifs dans un fichier texte.'],
    de: ['Bei möglichen Downloadproblemen in Apps wie LINE gibt es Hinweise zum Öffnen im externen Browser.', 'Übersprungene Dateien und die Gründe dafür können Sie als Textdatei speichern.'],
  },
  '1.6.4': {
    ja: ['変換レポートでファイルを検索し、結果を絞り込めるようになりました。', 'リソースを含まないZIPを選ぶと警告を表示するようにしました。'],
    en: ['You can search and filter files in the conversion report.', 'A warning now appears if a ZIP contains no resource files.'],
    ko: ['변환 보고서에서 파일을 검색하고 결과를 필터링할 수 있습니다.', '리소스 파일이 없는 ZIP을 선택하면 경고가 표시됩니다.'],
    zh: ['可以在转换报告中搜索和筛选文件。', '选择不含资源文件的 ZIP 时会显示警告。'],
    tl: ['Puwede nang maghanap at mag-filter ng mga file sa ulat ng conversion.', 'May babala kapag walang resource file ang napiling ZIP.'],
    es: ['Puedes buscar y filtrar archivos en el informe de conversión.', 'Aparece un aviso si el ZIP no contiene archivos de recursos.'],
    fr: ['Vous pouvez rechercher et filtrer les fichiers dans le rapport de conversion.', 'Un avertissement s’affiche si le ZIP ne contient aucun fichier de ressources.'],
    de: ['Im Konvertierungsbericht können Sie Dateien suchen und filtern.', 'Bei ZIP-Dateien ohne Ressourcen erscheint eine Warnung.'],
  },
  '1.6.3': {
    ja: ['バージョンの組み合わせごとに変換方法を確認できるページを追加しました。', 'ファイルをドラッグしたときに、どこに置くか分かりやすくしました。'],
    en: ['Added guides for converting between specific Minecraft versions.', 'Made it clearer where to drop a file when dragging it onto the page.'],
    ko: ['마인크래프트 버전 조합별로 변환 방법을 안내하는 페이지를 추가했습니다.', '파일을 끌어올 때 놓을 위치를 더 쉽게 알아볼 수 있습니다.'],
    zh: ['为不同的 Minecraft 版本组合添加了转换指南。', '拖入文件时，放置区域更容易辨认。'],
    tl: ['Nagdagdag ng mga gabay sa conversion para sa mga partikular na bersyon ng Minecraft.', 'Mas malinaw na kung saan bibitawan ang file na dina-drag.'],
    es: ['Se han añadido guías para convertir entre versiones concretas de Minecraft.', 'Al arrastrar un archivo, se ve mejor dónde soltarlo.'],
    fr: ['Ajout de guides de conversion pour des combinaisons précises de versions de Minecraft.', 'La zone de dépôt est plus visible lorsque vous faites glisser un fichier.'],
    de: ['Für bestimmte Minecraft-Versionen gibt es eigene Konvertierungsanleitungen.', 'Beim Ziehen einer Datei ist die Ablagefläche besser zu erkennen.'],
  },
  '1.6.2': {
    ja: ['ページを移動して戻ったときも、「PackBridge とは？」の開閉状態が保たれるようになりました。', '不具合報告ページが開くまでの待ち時間を短くしました。'],
    en: ['The introduction on the home page remembers whether you left it open during your visit.', 'The bug report page opens faster.'],
    ko: ['다른 페이지에 다녀와도 홈 화면의 소개가 열려 있던 상태를 유지합니다.', '오류 신고 페이지가 더 빨리 열립니다.'],
    zh: ['在本次访问中切换页面后，首页的介绍仍会保持之前的展开或折叠状态。', '缩短了打开问题反馈页面的等待时间。'],
    tl: ['Naaalala ng home page kung iniwan mong bukas o sarado ang pagpapakilala sa PackBridge habang naglilipat ng pahina.', 'Mas mabilis nang bumubukas ang pahina para sa pag-uulat ng problema.'],
    es: ['La presentación de PackBridge recuerda si la dejaste abierta al cambiar de página durante la visita.', 'El formulario para notificar errores se abre más rápido.'],
    fr: ['La présentation de PackBridge reste ouverte ou fermée quand vous revenez à l’accueil pendant la même visite.', 'La page de signalement des problèmes s’ouvre plus vite.'],
    de: ['Die Startseite merkt sich während Ihres Besuchs, ob Sie die Einführung aufgeklappt haben.', 'Die Seite für Fehlermeldungen öffnet sich schneller.'],
  },
  '1.6.1': {
    ja: ['統合版のTGA画像をPNGに変換する機能と、Java版1.20.2以降の画面用画像を変換する機能をベータ版として追加しました。', '一部のテラコッタやかまどのテクスチャの取り違えを修正しました。'],
    en: ['Added beta support for converting Bedrock TGA images to PNG and interface graphics for Java 1.20.2 and later.', 'Fixed mismatched textures for some terracotta blocks and furnaces.'],
    ko: ['베드락의 TGA 이미지를 PNG로 변환하고 자바 1.20.2 이상의 화면 요소를 변환하는 베타 기능을 추가했습니다.', '일부 테라코타와 화로 텍스처가 잘못 연결되던 문제를 수정했습니다.'],
    zh: ['新增测试功能，可将基岩版的 TGA 图像转换为 PNG，并转换 Java 版 1.20.2 及以上版本的界面图像。', '修复了部分陶瓦和熔炉纹理对应错误的问题。'],
    tl: ['Nagdagdag ng mga beta na opsyon para gawing PNG ang mga larawang TGA ng Bedrock at i-convert ang mga larawan ng interface ng Java 1.20.2 pataas.', 'Itinama ang ilang maling texture ng terracotta at pugon.'],
    es: ['Se han añadido funciones beta para convertir imágenes TGA de Bedrock a PNG y gráficos de interfaz de Java a partir de la versión 1.20.2.', 'Se han corregido texturas mal asignadas de terracota y hornos.'],
    fr: ['Ajout en bêta de la conversion des images TGA de Bedrock en PNG et des éléments d’interface de Java à partir de la version 1.20.2.', 'Correction de certaines textures mal attribuées aux blocs de terre cuite et aux fours.'],
    de: ['Neue Betafunktionen konvertieren TGA-Bilder aus Bedrock in PNG und Oberflächengrafiken aus Java ab Version 1.20.2.', 'Einige falsch zugeordnete Texturen von Keramikblöcken und Öfen wurden korrigiert.'],
  },
  '1.6.0': {
    ja: ['Java版1.12以前と1.13以降の間で、パックを双方向に変換できるようになりました。', '変換先に統合版1.26.60を追加しました。'],
    en: ['You can convert packs in both directions between Java 1.12 or earlier and Java 1.13 or later.', 'Added Bedrock 1.26.60 as a target version.'],
    ko: ['자바 1.12 이하와 1.13 이상 사이에서 팩을 양방향으로 변환할 수 있습니다.', '대상 버전에 베드락 1.26.60을 추가했습니다.'],
    zh: ['资源包现在可在 Java 版 1.12 及更早版本与 1.13 及更新版本之间互转。', '目标版本新增基岩版 1.26.60。'],
    tl: ['Puwede nang mag-convert ng mga pack mula sa Java 1.12 pababa patungong Java 1.13 pataas, at pabalik.', 'Puwede nang piliin ang Bedrock 1.26.60 bilang target na bersyon.'],
    es: ['Puedes convertir paquetes en ambos sentidos entre Java 1.12 o anterior y Java 1.13 o posterior.', 'Se ha añadido Bedrock 1.26.60 como versión de destino.'],
    fr: ['Les packs peuvent être convertis dans les deux sens entre Java 1.12 ou antérieur et Java 1.13 ou ultérieur.', 'Ajout de Bedrock 1.26.60 comme version cible.'],
    de: ['Pakete lassen sich von Java 1.12 oder älter auf Java 1.13 oder neuer umstellen und umgekehrt.', 'Bedrock 1.26.60 ist als Zielversion verfügbar.'],
  },
  '1.5.1': {
    ja: ['アカウントなしで不具合や要望を送れるフォームを追加しました。必要に応じて直前の変換設定を添付できます。'],
    en: ['Added a form for reporting bugs or requesting features without an account. You can include your last conversion settings.'],
    ko: ['계정 없이 오류나 건의 사항을 보낼 수 있는 양식을 추가했습니다. 필요하면 직전 변환 설정을 첨부할 수 있습니다.'],
    zh: ['新增无需账号即可反馈问题或提出建议的表单。你可以选择附上上次的转换设置。'],
    tl: ['Puwede ka nang mag-ulat ng problema o magmungkahi ng feature nang walang account. Puwede ring isama ang mga setting ng huli mong conversion.'],
    es: ['Se ha añadido un formulario para notificar errores o sugerir mejoras sin tener una cuenta. Puedes incluir los ajustes de la última conversión.'],
    fr: ['Un formulaire permet de signaler un problème ou de suggérer une amélioration sans compte. Vous pouvez y joindre vos derniers réglages de conversion.'],
    de: ['Über ein Formular können Sie ohne Konto Fehler melden oder Verbesserungen vorschlagen. Bei Bedarf können Sie die letzten Konvertierungseinstellungen mitsenden.'],
  },
  '1.5.0': {
    ja: ['高解像度のパックで画面用画像の切り出し位置がずれる不具合を修正しました。', '不正なZIPのチェックを強化し、大きなパックを選んだときに注意を表示するようにしました。'],
    en: ['Fixed incorrect cropping of interface graphics in high-resolution packs.', 'Improved checks for unsafe ZIP files and added a warning for large packs.'],
    ko: ['고해상도 팩에서 화면 요소가 잘못 잘리던 오류를 수정했습니다.', '위험한 ZIP 파일에 대한 검사를 강화하고 큰 팩을 선택하면 주의 사항을 표시합니다.'],
    zh: ['修复了高清资源包中界面图像裁切错位的问题。', '加强了对异常 ZIP 文件的检查，并在选择大型资源包时显示提示。'],
    tl: ['Itinama ang pag-crop ng mga larawan ng interface sa mga pack na mataas ang resolution.', 'Mas mahigpit na ang pagsusuri sa mga ZIP at may babala na kapag malaki ang napiling pack.'],
    es: ['Se ha corregido el recorte de los gráficos de interfaz en paquetes de alta resolución.', 'Se han reforzado las comprobaciones de archivos ZIP peligrosos y se avisa al elegir paquetes grandes.'],
    fr: ['Correction du découpage des éléments d’interface dans les packs haute résolution.', 'Les contrôles des ZIP suspects ont été renforcés et un avertissement signale les packs volumineux.'],
    de: ['Der fehlerhafte Zuschnitt von Oberflächengrafiken in hochauflösenden Paketen wurde korrigiert.', 'ZIP-Dateien werden gründlicher geprüft. Bei großen Paketen erscheint eine Warnung.'],
  },
  '1.4.1': {
    ja: ['ページを開いたときの表示や、設定スイッチの動きを調整しました。'],
    en: ['Adjusted how page content appears and how settings switches move.'],
    ko: ['페이지가 표시될 때의 애니메이션과 설정 스위치의 움직임을 다듬었습니다.'],
    zh: ['调整了页面加载和设置开关的动画。'],
    tl: ['Inayos ang mga animation sa pagbukas ng pahina at sa paggamit ng mga switch sa setting.'],
    es: ['Se han ajustado las animaciones al abrir la página y al cambiar los ajustes.'],
    fr: ['Ajustement des animations à l’ouverture de la page et lors du changement des réglages.'],
    de: ['Die Animationen beim Öffnen der Seite und beim Umschalten von Einstellungen wurden angepasst.'],
  },
  '1.4.0': {
    ja: ['大きなパックの変換中も画面が固まりにくくなりました。', '音声の取り出しとダウンロード用ファイルの作成を速くしました。'],
    en: ['The page stays more responsive when converting large packs.', 'Extracting audio and preparing downloads now take less time.'],
    ko: ['용량이 큰 팩을 변환할 때 화면이 멈추는 현상을 줄였습니다.', '오디오 추출과 다운로드 파일 생성 시간을 단축했습니다.'],
    zh: ['转换大型资源包时，页面不易卡顿。', '加快了音频提取和下载文件的生成速度。'],
    tl: ['Mas bihira nang mag-hang ang pahina habang nagko-convert ng malalaking pack.', 'Mas mabilis na ang pagkuha ng tunog at paghahanda ng file para sa pag-download.'],
    es: ['La página responde mejor al convertir paquetes grandes.', 'Se tarda menos en extraer el audio y preparar la descarga.'],
    fr: ['La page reste plus réactive pendant la conversion de packs volumineux.', 'L’extraction des sons et la préparation du téléchargement sont plus rapides.'],
    de: ['Die Seite reagiert beim Konvertieren großer Pakete besser.', 'Audiodateien werden schneller extrahiert und Downloads schneller vorbereitet.'],
  },
  '1.3.0': {
    ja: ['Java版同士、統合版同士で、新しい版にも古い版にも変換できるようになりました。', '統合版同士の変換結果が正しく .mcpack で保存されるようにしました。'],
    en: ['You can upgrade or downgrade a pack within Java or Bedrock.', 'Fixed Bedrock-to-Bedrock conversions saving as .zip instead of .mcpack.'],
    ko: ['같은 에디션 안에서 팩을 최신 버전이나 이전 버전으로 변환할 수 있습니다.', '베드락 버전 간 변환 결과가 .zip으로 저장되던 문제를 수정해 .mcpack으로 저장됩니다.'],
    zh: ['在 Java 版或基岩版内，可以将资源包转换到更新或更早的版本。', '修复了基岩版之间转换时将结果保存为 .zip 而非 .mcpack 的问题。'],
    tl: ['Puwede nang ilipat ang pack sa mas bago o mas lumang bersyon ng parehong edisyon.', 'Itinama ang pag-save ng resulta bilang .zip sa halip na .mcpack kapag parehong Bedrock ang mga bersyon.'],
    es: ['Puedes pasar un paquete a una versión más reciente o anterior de la misma edición.', 'Se ha corregido un fallo que guardaba las conversiones entre versiones de Bedrock como .zip en vez de .mcpack.'],
    fr: ['Vous pouvez passer à une version plus récente ou plus ancienne au sein de la même édition.', 'Les conversions entre versions de Bedrock sont désormais enregistrées au format .mcpack au lieu de .zip.'],
    de: ['Innerhalb von Java oder Bedrock können Sie Pakete auf neuere oder ältere Versionen umstellen.', 'Bei Versionswechseln in Bedrock werden Pakete jetzt korrekt als .mcpack gespeichert.'],
  },
  '1.2.0': {
    ja: ['Java版と統合版でMinecraft 26系の変換に対応しました。', '一部のサウンドが誤った場所に保存される不具合を修正しました。'],
    en: ['Added support for Minecraft 26.x on Java and Bedrock.', 'Fixed some sounds being saved in the wrong location.'],
    ko: ['자바와 베드락에서 마인크래프트 26.x 버전 변환을 지원합니다.', '일부 사운드가 잘못된 위치에 저장되던 오류를 수정했습니다.'],
    zh: ['支持 Java 版和基岩版的 Minecraft 26.x 系列转换。', '修复了部分声音文件保存位置错误的问题。'],
    tl: ['Sinusuportahan na ang Minecraft 26.x sa Java at Bedrock.', 'Inayos ang pag-save ng ilang tunog sa maling lokasyon.'],
    es: ['Se ha añadido compatibilidad con Minecraft 26.x en Java y Bedrock.', 'Se ha corregido la ubicación en la que se guardaban algunos sonidos.'],
    fr: ['Prise en charge de Minecraft 26.x sur Java et Bedrock.', 'Correction de l’emplacement de certains fichiers audio.'],
    de: ['Minecraft 26.x wird für Java und Bedrock unterstützt.', 'Einige Audiodateien wurden am falschen Ort gespeichert. Das wurde korrigiert.'],
  },
  '1.1.0': {
    ja: ['初期リリースで、Java版と統合版のリソースパックを双方向に変換できるようになりました。', 'テクスチャ、翻訳、サウンド設定の変換と、ファイルのドラッグ＆ドロップに対応しました。'],
    en: ['The first release introduced resource pack conversion between Java and Bedrock in both directions.', 'Added drag-and-drop support for converting textures, translations and sound definitions.'],
    ko: ['첫 버전에서는 자바와 베드락 간 리소스 팩 양방향 변환을 지원했습니다.', '팩을 끌어다 놓으면 텍스처, 번역과 사운드 설정을 변환할 수 있습니다.'],
    zh: ['最初版本支持在 Java 版和基岩版之间双向转换资源包。', '拖放资源包即可转换纹理、译文和声音定义。'],
    tl: ['Sa unang bersyon, puwede nang mag-convert ng resource pack mula Java papuntang Bedrock at pabalik.', 'I-drag at i-drop ang pack para i-convert ang mga texture, salin at setting ng tunog.'],
    es: ['La primera versión permitía convertir paquetes de recursos entre Java y Bedrock en ambos sentidos.', 'Al arrastrar y soltar un paquete, se convertían las texturas, las traducciones y las definiciones de sonido.'],
    fr: ['La première version permettait de convertir les packs de ressources entre Java et Bedrock dans les deux sens.', 'Un glisser-déposer suffisait pour convertir les textures, les traductions et les définitions de sons.'],
    de: ['Die erste Version ermöglichte die Konvertierung von Ressourcenpaketen zwischen Java und Bedrock in beide Richtungen.', 'Per Drag-and-drop ließen sich Texturen, Übersetzungen und Sounddefinitionen konvertieren.'],
  },
} satisfies Record<string, Record<Language, string[]>>;

export function getReleases(lang: Language, current: string) {
  const stable = compareVersions(current, LAST_UNTRACKED_VERSION) === undefined ? LAST_UNTRACKED_VERSION : current;
  return Object.entries(releases)
    .filter(([version]) => (compareVersions(stable, version) ?? -1) >= 0)
    .map(([version, translations]) => {
      const notes = translations[lang];
      if (version === '1.7.3' || version === '1.7.2') {
        const date = version === '1.7.2' ? '2026-12-31' : undefined;
        return { version, notes, date, sections: [{ title: sectionTitles[lang][0], items: notes }] };
      }
      if (version !== '1.7.1') return { version, notes };
      const [improvements, fixes] = sectionTitles[lang];
      return {
        version, notes, date: '2026-12-30',
        sections: [
          { title: improvements, items: notes.slice(0, 4) },
          { title: fixes, items: notes.slice(4) },
        ],
      };
    });
}

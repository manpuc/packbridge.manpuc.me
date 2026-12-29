import type { Language } from './config';

export type PackLoadStatus = 'normal' | 'large' | 'rejected';

export type PackLimitReason = 'file_count' | 'expanded_size' | 'compression_ratio' | 'mixed';

export interface PackMetrics {
  /** Compressed archive size in bytes (optional) */
  archiveSizeBytes?: number;
  /** Expanded uncompressed size in bytes (optional) */
  expandedSizeBytes?: number;
  /** Number of entries inside the archive (optional) */
  fileCount?: number;
}

export interface PackLoadAssessment {
  status: PackLoadStatus;
  reason?: PackLimitReason;
  metrics?: PackMetrics;
}

export interface LargePackStrings {
  // Warning (Mobile confirmation & PC subtle guidance)
  warningLabel: string;
  warningTitle: string;
  warningBodyFileCount: string;
  warningBodyExpandedSize: string;
  warningBodyMixed: string;
  perPackNote: string;
  btnContinueLargeMode: string;
  btnCancel: string;

  // PC subtle guidance + manual toggle
  pcHintFileCount: string;
  pcHintExpandedSize: string;
  pcHintMixed: string;
  pcToggleLabel: string;
  pcToggleDesc: string;

  // Safety-limit rejection
  rejectLabel: string;
  rejectTitle: string;
  rejectReasonFileCount: string;
  rejectReasonExpandedSize: string;
  rejectReasonCompressionRatio: string;
  rejectReasonMixed: string;
  rejectActionsTitle: string;
  rejectSteps: [string, string, string];
  btnPickAnotherFile: string;
  btnBackToStart: string;

  // Concise metric units
  metricFiles: string;
  metricArchive: string;
  metricExpanded: string;
}

const ja: LargePackStrings = {
  warningLabel: '注意',
  warningTitle: '大容量のリソースパックです',
  warningBodyFileCount: 'ファイル数が多いため、変換に時間がかかったり、ブラウザが停止する可能性があります。',
  warningBodyExpandedSize: '展開後の容量が大きいため、変換に時間がかかったり、ブラウザが停止する可能性があります。',
  warningBodyMixed: 'ファイル数や展開後の容量が大きいため、変換に時間がかかったり、ブラウザが停止する可能性があります。',
  perPackNote: 'この選択はこのパックのみに適用され、次のファイルには引き継がれません。',
  btnContinueLargeMode: '大容量モード（BETA）で続行',
  btnCancel: 'キャンセル',

  pcHintFileCount: 'ファイル数が多いパックです。変換に時間がかかる場合があります。',
  pcHintExpandedSize: '展開後の容量が大きいパックです。変換に時間がかかる場合があります。',
  pcHintMixed: 'ファイル数や展開後の容量が大きいパックです。変換に時間がかかる場合があります。',
  pcToggleLabel: '大容量モード（BETA）でこのパックを変換',
  pcToggleDesc: 'メモリ消費を抑えて変換します。このパックのみに適用され、自動でONにはなりません。',

  rejectLabel: '変換不可',
  rejectTitle: '安全上の制限により、このパックは変換できません',
  rejectReasonFileCount: '含まれるファイル数が安全上の上限を超えています。大容量モード（BETA）でもこの制限は解除されません。',
  rejectReasonExpandedSize: '展開後の容量が安全上の上限を超えています。大容量モード（BETA）でもこの制限は解除されません。',
  rejectReasonCompressionRatio: '圧縮率が安全上の上限を超えているため、ブラウザ保護のため読み込みを停止しました。大容量モード（BETA）でもこの制限は解除されません。',
  rejectReasonMixed: 'ファイル数・展開後容量・圧縮率のいずれかが安全上の上限を超えています。大容量モード（BETA）でもこの制限は解除されません。',
  rejectActionsTitle: '対処の目安',
  rejectSteps: [
    'パックを複数に分割して、1つずつ変換する',
    '不要な高解像度画像や予備ファイルを取り除いてZIPを作り直す',
    '複数のパックが1つのZIPに入っている場合は、使いたいパックだけを単体で選ぶ',
  ],
  btnPickAnotherFile: '別のファイルを選択',
  btnBackToStart: '最初の画面に戻る',

  metricFiles: '約 {count} ファイル',
  metricArchive: '圧縮 {size}',
  metricExpanded: '展開後 約 {size}',
};

const en: LargePackStrings = {
  warningLabel: 'Notice',
  warningTitle: 'Large resource pack',
  warningBodyFileCount: 'This pack contains many files. Conversion may take longer or cause your browser to stop responding.',
  warningBodyExpandedSize: 'This pack expands to a large size. Conversion may take longer or cause your browser to stop responding.',
  warningBodyMixed: 'This pack has many files or a large expanded size. Conversion may take longer or cause your browser to stop responding.',
  perPackNote: 'Applies to this pack only and resets for the next file.',
  btnContinueLargeMode: 'Continue in Large Pack Mode (BETA)',
  btnCancel: 'Cancel',

  pcHintFileCount: 'This pack contains many files and may take longer to convert.',
  pcHintExpandedSize: 'This pack expands to a large size and may take longer to convert.',
  pcHintMixed: 'This pack is large and may take longer to convert.',
  pcToggleLabel: 'Convert this pack in Large Pack Mode (BETA)',
  pcToggleDesc: 'Reduces memory usage during conversion. Applies to this pack only and is never enabled automatically.',

  rejectLabel: 'Cannot convert',
  rejectTitle: 'This pack exceeds the safety limit',
  rejectReasonFileCount: 'The number of files exceeds the safety limit. Large Pack Mode (BETA) cannot bypass this limit.',
  rejectReasonExpandedSize: 'The expanded size exceeds the safety limit. Large Pack Mode (BETA) cannot bypass this limit.',
  rejectReasonCompressionRatio: 'The compression ratio exceeds the safety limit, so loading was stopped to protect your browser. Large Pack Mode (BETA) cannot bypass this limit.',
  rejectReasonMixed: 'The file count, expanded size, or compression ratio exceeds the safety limit. Large Pack Mode (BETA) cannot bypass this limit.',
  rejectActionsTitle: 'What you can try',
  rejectSteps: [
    'Split the pack into smaller packs and convert them one by one',
    'Remove unused high-resolution textures or backup files and re-zip',
    'If the archive contains multiple packs, zip and select only the pack you need',
  ],
  btnPickAnotherFile: 'Choose another file',
  btnBackToStart: 'Back to start',

  metricFiles: '~{count} files',
  metricArchive: 'Archive {size}',
  metricExpanded: 'Expanded ~{size}',
};

const ko: LargePackStrings = {
  warningLabel: '주의',
  warningTitle: '대용량 리소스 팩입니다',
  warningBodyFileCount: '파일 수가 많아 변환에 시간이 오래 걸리거나 브라우저가 멈출 수 있습니다.',
  warningBodyExpandedSize: '압축 해제 후 용량이 커서 변환에 시간이 오래 걸리거나 브라우저가 멈출 수 있습니다.',
  warningBodyMixed: '파일 수나 압축 해제 후 용량이 커서 변환에 시간이 오래 걸리거나 브라우저가 멈출 수 있습니다.',
  perPackNote: '이 선택은 현재 팩에만 적용되며 다음 파일로 이어지지 않습니다.',
  btnContinueLargeMode: '대용량 모드(BETA)로 계속',
  btnCancel: '취소',

  pcHintFileCount: '파일 수가 많은 팩입니다. 변환에 시간이 걸릴 수 있습니다.',
  pcHintExpandedSize: '압축 해제 후 용량이 큰 팩입니다. 변환에 시간이 걸릴 수 있습니다.',
  pcHintMixed: '규모가 큰 팩입니다. 변환에 시간이 걸릴 수 있습니다.',
  pcToggleLabel: '대용량 모드(BETA)로 이 팩 변환',
  pcToggleDesc: '메모리 사용량을 줄여 변환합니다. 이 팩에만 적용되며 자동으로 켜지지 않습니다.',

  rejectLabel: '변환 불가',
  rejectTitle: '안전 제한을 초과해 변환할 수 없습니다',
  rejectReasonFileCount: '포함된 파일 수가 안전 상한을 초과했습니다. 대용량 모드(BETA)에서도 이 제한은 해제되지 않습니다.',
  rejectReasonExpandedSize: '압축 해제 후 용량이 안전 상한을 초과했습니다. 대용량 모드(BETA)에서도 이 제한은 해제되지 않습니다.',
  rejectReasonCompressionRatio: '압축률이 안전 상한을 초과해 브라우저 보호를 위해 불러오기를 중단했습니다. 대용량 모드(BETA)에서도 해제되지 않습니다.',
  rejectReasonMixed: '파일 수, 압축 해제 후 용량 또는 압축률이 안전 상한을 초과했습니다. 대용량 모드(BETA)에서도 해제되지 않습니다.',
  rejectActionsTitle: '해결 방법',
  rejectSteps: [
    '팩을 여러 개로 나누어 하나씩 변환하기',
    '불필요한 고해상도 파일이나 백업 파일을 제거한 뒤 다시 압축하기',
    '여러 팩이 함께 들어 있다면 필요한 팩만 따로 압축해 선택하기',
  ],
  btnPickAnotherFile: '다른 파일 선택',
  btnBackToStart: '처음 화면으로',

  metricFiles: '약 {count}개 파일',
  metricArchive: '압축 {size}',
  metricExpanded: '해제 후 약 {size}',
};

const zh: LargePackStrings = {
  warningLabel: '注意',
  warningTitle: '大型资源包',
  warningBodyFileCount: '文件数量较多，转换可能需要更长时间，或导致浏览器无响应。',
  warningBodyExpandedSize: '解压后体积较大，转换可能需要更长时间，或导致浏览器无响应。',
  warningBodyMixed: '文件数量或解压后体积较大，转换可能需要更长时间，或导致浏览器无响应。',
  perPackNote: '仅对当前资源包生效，不会带入下一个文件。',
  btnContinueLargeMode: '使用大容量模式（BETA）继续',
  btnCancel: '取消',

  pcHintFileCount: '此资源包文件数量较多，转换可能需要更长时间。',
  pcHintExpandedSize: '此资源包解压后体积较大，转换可能需要更长时间。',
  pcHintMixed: '此资源包体积或文件数较大，转换可能需要更长时间。',
  pcToggleLabel: '使用大容量模式（BETA）转换此资源包',
  pcToggleDesc: '降低转换时的内存占用。仅对当前资源包生效，不会自动开启。',

  rejectLabel: '无法转换',
  rejectTitle: '超出安全限制，无法转换此资源包',
  rejectReasonFileCount: '文件数量超出安全上限。大容量模式（BETA）也不会解除此限制。',
  rejectReasonExpandedSize: '解压后体积超出安全上限。大容量模式（BETA）也不会解除此限制。',
  rejectReasonCompressionRatio: '压缩率超出安全上限，为保护浏览器已停止读取。大容量模式（BETA）也不会解除此限制。',
  rejectReasonMixed: '文件数量、解压后体积或压缩率超出安全上限。大容量模式（BETA）也不会解除此限制。',
  rejectActionsTitle: '建议处理方式',
  rejectSteps: [
    '将资源包拆分为多个较小的包，逐一转换',
    '移除不需要的高清素材或备份文件后重新打包为 ZIP',
    '如果压缩包内包含多个资源包，请只单独打包需要的一个',
  ],
  btnPickAnotherFile: '选择其他文件',
  btnBackToStart: '返回初始界面',

  metricFiles: '约 {count} 个文件',
  metricArchive: '压缩包 {size}',
  metricExpanded: '解压后约 {size}',
};

const tl: LargePackStrings = {
  warningLabel: 'Paalala',
  warningTitle: 'Malaking resource pack ito',
  warningBodyFileCount: 'Maraming file ang pack na ito. Maaaring magtagal ang conversion o tumigil ang iyong browser.',
  warningBodyExpandedSize: 'Malaki ang sukat kapag na-extract. Maaaring magtagal ang conversion o tumigil ang iyong browser.',
  warningBodyMixed: 'Maraming file o malaki ang sukat ng pack na ito. Maaaring magtagal ang conversion o tumigil ang browser.',
  perPackNote: 'Para lang sa pack na ito at hindi madadala sa susunod na file.',
  btnContinueLargeMode: 'Magpatuloy sa Large Pack Mode (BETA)',
  btnCancel: 'Kanselahin',

  pcHintFileCount: 'Maraming file ang pack na ito kaya maaaring mas matagal ang conversion.',
  pcHintExpandedSize: 'Malaki ang sukat ng pack kapag na-extract kaya maaaring mas matagal ang conversion.',
  pcHintMixed: 'Malaki ang pack na ito kaya maaaring mas matagal ang conversion.',
  pcToggleLabel: 'I-convert gamit ang Large Pack Mode (BETA)',
  pcToggleDesc: 'Binabawasan ang gamit na memory. Para lang sa pack na ito at hindi awtomatikong naka-ON.',

  rejectLabel: 'Hindi ma-convert',
  rejectTitle: 'Lumampas sa safety limit ang pack na ito',
  rejectReasonFileCount: 'Lumampas sa safety limit ang dami ng file. Hindi ito nalalampasan kahit sa Large Pack Mode (BETA).',
  rejectReasonExpandedSize: 'Lumampas sa safety limit ang sukat kapag na-extract. Hindi ito nalalampasan kahit sa Large Pack Mode (BETA).',
  rejectReasonCompressionRatio: 'Lumampas sa safety limit ang compression ratio kaya itinigil ang pagbasa para maprotektahan ang browser.',
  rejectReasonMixed: 'Lumampas sa safety limit ang dami ng file, sukat, o compression ratio. Hindi ito nalalampasan kahit sa BETA.',
  rejectActionsTitle: 'Mga maaaring gawin',
  rejectSteps: [
    'Hatiin ang pack sa mas maliliit na bahagi at i-convert nang paisa-isa',
    'Alisin ang mga hindi kailangang high-res o backup file at i-ZIP muli',
    'Kung maraming pack ang nasa loob, i-ZIP nang mag-isa ang pack na kailangan mo',
  ],
  btnPickAnotherFile: 'Pumili ng ibang file',
  btnBackToStart: 'Bumalik sa simula',

  metricFiles: '~{count} file',
  metricArchive: 'ZIP {size}',
  metricExpanded: 'Na-extract ~{size}',
};

const es: LargePackStrings = {
  warningLabel: 'Aviso',
  warningTitle: 'Paquete de recursos grande',
  warningBodyFileCount: 'Este paquete tiene muchos archivos. La conversión puede tardar más o hacer que el navegador deje de responder.',
  warningBodyExpandedSize: 'Este paquete ocupa mucho al descomprimirse. La conversión puede tardar más o detener el navegador.',
  warningBodyMixed: 'Este paquete tiene muchos archivos o un tamaño descomprimido alto. Puede tardar más o detener el navegador.',
  perPackNote: 'Solo se aplica a este paquete y no se mantiene para el siguiente archivo.',
  btnContinueLargeMode: 'Continuar en modo grande (BETA)',
  btnCancel: 'Cancelar',

  pcHintFileCount: 'Este paquete tiene muchos archivos y puede tardar más en convertirse.',
  pcHintExpandedSize: 'Este paquete ocupa mucho al descomprimirse y puede tardar más en convertirse.',
  pcHintMixed: 'Este paquete es grande y puede tardar más en convertirse.',
  pcToggleLabel: 'Convertir este paquete en modo grande (BETA)',
  pcToggleDesc: 'Reduce el uso de memoria. Solo se aplica a este paquete y nunca se activa automáticamente.',

  rejectLabel: 'No convertible',
  rejectTitle: 'Este paquete supera el límite de seguridad',
  rejectReasonFileCount: 'La cantidad de archivos supera el límite de seguridad. El modo grande (BETA) tampoco desactiva este límite.',
  rejectReasonExpandedSize: 'El tamaño descomprimido supera el límite de seguridad. El modo grande (BETA) tampoco desactiva este límite.',
  rejectReasonCompressionRatio: 'La relación de compresión supera el límite de seguridad y se detuvo la lectura para proteger el navegador.',
  rejectReasonMixed: 'La cantidad de archivos, el tamaño descomprimido o la compresión superan el límite de seguridad. Tampoco se puede omitir en BETA.',
  rejectActionsTitle: 'Qué puedes hacer',
  rejectSteps: [
    'Dividir el paquete en partes más pequeñas y convertirlas una por una',
    'Quitar archivos de alta resolución o copias que no necesites y volver a comprimir',
    'Si el ZIP incluye varios paquetes, comprime solo el que quieras usar',
  ],
  btnPickAnotherFile: 'Elegir otro archivo',
  btnBackToStart: 'Volver al inicio',

  metricFiles: '~{count} archivos',
  metricArchive: 'Archivo {size}',
  metricExpanded: 'Descomprimido ~{size}',
};

const fr: LargePackStrings = {
  warningLabel: 'Avertissement',
  warningTitle: 'Pack de ressources volumineux',
  warningBodyFileCount: 'Ce pack contient de nombreux fichiers. La conversion peut prendre plus de temps ou figer le navigateur.',
  warningBodyExpandedSize: 'La taille décompressée est élevée. La conversion peut prendre plus de temps ou figer le navigateur.',
  warningBodyMixed: 'Ce pack contient beaucoup de fichiers ou est très volumineux. La conversion peut prendre plus de temps ou figer le navigateur.',
  perPackNote: 'Valable uniquement pour ce pack ; réinitialisé au fichier suivant.',
  btnContinueLargeMode: 'Continuer en mode volumineux (BETA)',
  btnCancel: 'Annuler',

  pcHintFileCount: 'Ce pack contient de nombreux fichiers ; la conversion peut être plus longue.',
  pcHintExpandedSize: 'La taille décompressée est élevée ; la conversion peut être plus longue.',
  pcHintMixed: 'Ce pack est volumineux ; la conversion peut être plus longue.',
  pcToggleLabel: 'Convertir ce pack en mode volumineux (BETA)',
  pcToggleDesc: 'Réduit l’utilisation mémoire. S’applique uniquement à ce pack et n’est jamais activé automatiquement.',

  rejectLabel: 'Conversion impossible',
  rejectTitle: 'Ce pack dépasse la limite de sécurité',
  rejectReasonFileCount: 'Le nombre de fichiers dépasse la limite de sécurité. Le mode volumineux (BETA) ne lève pas cette limite.',
  rejectReasonExpandedSize: 'La taille décompressée dépasse la limite de sécurité. Le mode volumineux (BETA) ne lève pas cette limite.',
  rejectReasonCompressionRatio: 'Le taux de compression dépasse la limite de sécurité ; la lecture a été arrêtée pour protéger votre navigateur.',
  rejectReasonMixed: 'Le nombre de fichiers, la taille décompressée ou le taux de compression dépasse la limite de sécurité, même en mode BETA.',
  rejectActionsTitle: 'Solutions possibles',
  rejectSteps: [
    'Diviser le pack en plusieurs packs plus petits et les convertir un par un',
    'Supprimer les fichiers haute résolution inutiles ou de sauvegarde puis recréer le ZIP',
    'Si l’archive contient plusieurs packs, ne compresser que celui dont vous avez besoin',
  ],
  btnPickAnotherFile: 'Choisir un autre fichier',
  btnBackToStart: 'Revenir à l’accueil',

  metricFiles: '~{count} fichiers',
  metricArchive: 'Archive {size}',
  metricExpanded: 'Décompressé ~{size}',
};

const de: LargePackStrings = {
  warningLabel: 'Hinweis',
  warningTitle: 'Großes Ressourcenpaket',
  warningBodyFileCount: 'Dieses Paket enthält viele Dateien. Die Konvertierung kann länger dauern oder den Browser anhalten.',
  warningBodyExpandedSize: 'Die entpackte Größe ist hoch. Die Konvertierung kann länger dauern oder den Browser anhalten.',
  warningBodyMixed: 'Dieses Paket hat viele Dateien oder eine hohe entpackte Größe. Die Konvertierung kann länger dauern oder den Browser anhalten.',
  perPackNote: 'Gilt nur für dieses Paket und wird beim nächsten Paket zurückgesetzt.',
  btnContinueLargeMode: 'Im Großpaket-Modus (BETA) fortfahren',
  btnCancel: 'Abbrechen',

  pcHintFileCount: 'Dieses Paket enthält viele Dateien; die Konvertierung kann etwas länger dauern.',
  pcHintExpandedSize: 'Die entpackte Größe ist hoch; die Konvertierung kann etwas länger dauern.',
  pcHintMixed: 'Dieses Paket ist groß; die Konvertierung kann etwas länger dauern.',
  pcToggleLabel: 'Dieses Paket im Großpaket-Modus (BETA) konvertieren',
  pcToggleDesc: 'Senkt den Speicherverbrauch. Gilt nur für dieses Paket und wird nie automatisch aktiviert.',

  rejectLabel: 'Nicht konvertierbar',
  rejectTitle: 'Dieses Paket überschreitet das Sicherheitslimit',
  rejectReasonFileCount: 'Die Dateianzahl überschreitet das Sicherheitslimit. Auch der Großpaket-Modus (BETA) hebt dieses Limit nicht auf.',
  rejectReasonExpandedSize: 'Die entpackte Größe überschreitet das Sicherheitslimit. Auch der Großpaket-Modus (BETA) hebt dieses Limit nicht auf.',
  rejectReasonCompressionRatio: 'Das Kompressionsverhältnis überschreitet das Sicherheitslimit; der Ladevorgang wurde zum Schutz des Browsers gestoppt.',
  rejectReasonMixed: 'Dateianzahl, entpackte Größe oder Kompressionsverhältnis überschreiten das Sicherheitslimit. Auch im BETA-Modus nicht möglich.',
  rejectActionsTitle: 'Mögliche Schritte',
  rejectSteps: [
    'Paket in kleinere Pakete aufteilen und einzeln konvertieren',
    'Unnötige hochauflösende Dateien oder Backups entfernen und neu als ZIP packen',
    'Wenn mehrere Pakete enthalten sind, nur das gewünschte Paket einzeln packen',
  ],
  btnPickAnotherFile: 'Andere Datei wählen',
  btnBackToStart: 'Zurück zum Start',

  metricFiles: 'ca. {count} Dateien',
  metricArchive: 'Archiv {size}',
  metricExpanded: 'Entpackt ca. {size}',
};

const dictionary: Record<Language, LargePackStrings> = { ja, en, ko, zh, tl, es, fr, de };

export function getLargePackStrings(lang: Language): LargePackStrings {
  return dictionary[lang] ?? en;
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  if (mb >= 100) return `${Math.round(mb)} MB`;
  return `${mb.toFixed(1)} MB`;
}

export function formatPackMetrics(
  metrics: PackMetrics | undefined,
  strings: LargePackStrings,
  lang: Language,
): string | null {
  if (!metrics) return null;
  const parts: string[] = [];
  const locale = lang === 'ja' ? 'ja-JP' : lang;
  if (typeof metrics.fileCount === 'number' && metrics.fileCount > 0) {
    const formatted = new Intl.NumberFormat(locale).format(Math.round(metrics.fileCount));
    parts.push(strings.metricFiles.replace('{count}', formatted));
  }
  if (typeof metrics.archiveSizeBytes === 'number' && metrics.archiveSizeBytes > 0) {
    parts.push(strings.metricArchive.replace('{size}', formatBytesCompact(metrics.archiveSizeBytes)));
  }
  if (typeof metrics.expandedSizeBytes === 'number' && metrics.expandedSizeBytes > 0) {
    parts.push(strings.metricExpanded.replace('{size}', formatBytesCompact(metrics.expandedSizeBytes)));
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

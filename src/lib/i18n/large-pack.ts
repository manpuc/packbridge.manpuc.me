import type { Language } from './config';
import type { ZipLoad, ZipPreviewLimitReason } from '../pack/security';

interface LargePackStrings {
  warningLabel: string;
  warningTitle: string;
  warningBody: string;
  perPackNote: string;
  btnContinue: string;
  btnCancel: string;
  pcHint: string;
  rejectLabel: string;
  rejectTitle: string;
  reasons: Record<ZipPreviewLimitReason, string>;
  rejectActionsTitle: string;
  rejectSteps: [string, string, string];
  btnPickAnotherFile: string;
  btnBackToStart: string;
  metricEntries: string;
  metricArchive: string;
  metricExpanded: string;
}

const ja: LargePackStrings = {
  warningLabel: '注意',
  warningTitle: '大容量のリソースパックです',
  warningBody: 'ZIPの項目数や容量が大きいため、変換に時間がかかったり、ブラウザが停止する可能性があります。',
  perPackNote: 'この選択はこのパックのみに適用され、次のファイルには引き継がれません。',
  btnContinue: '変換を続ける',
  btnCancel: 'キャンセル',
  pcHint: '大きなパックのため、変換に時間がかかる場合があります。',
  rejectLabel: '変換不可',
  rejectTitle: '安全上の制限により、このパックは変換できません',
  reasons: {
    too_many_files: 'ファイル数が上限の{limit}件を超えています。',
    too_many_entries: 'フォルダを含むZIP内の項目数が上限の{limit}件を超えています。',
    uncompressed_too_large: '展開後の容量が安全上の上限を超えています。',
    compression_ratio: '圧縮率が安全上の上限を超えているため、ブラウザ保護のため読み込みを停止しました。',
  },
  rejectActionsTitle: '対処の目安',
  rejectSteps: [
    'パックを複数に分割して、1つずつ変換する',
    '不要な高解像度画像や予備ファイルを取り除いてZIPを作り直す',
    '複数のパックが1つのZIPに入っている場合は、使いたいパックだけを単体で選ぶ',
  ],
  btnPickAnotherFile: '別のファイルを選択',
  btnBackToStart: '最初の画面に戻る',
  metricEntries: '{count} 項目',
  metricArchive: '圧縮 {size}',
  metricExpanded: '展開後 {size}',
};

const en: LargePackStrings = {
  warningLabel: 'Notice',
  warningTitle: 'Large resource pack',
  warningBody: 'This pack has many entries or a large data size. Conversion may take longer or cause your browser to stop responding.',
  perPackNote: 'Applies to this pack only and resets for the next file.',
  btnContinue: 'Continue conversion',
  btnCancel: 'Cancel',
  pcHint: 'This pack is large and may take longer to convert.',
  rejectLabel: 'Cannot convert',
  rejectTitle: 'This pack exceeds the safety limit',
  reasons: {
    too_many_files: 'The archive exceeds the limit of {limit} files.',
    too_many_entries: 'The ZIP exceeds {limit} entries, including folders.',
    uncompressed_too_large: 'The expanded size exceeds the safety limit.',
    compression_ratio: 'The compression ratio exceeds the safety limit, so loading was stopped to protect your browser.',
  },
  rejectActionsTitle: 'What you can try',
  rejectSteps: [
    'Split the pack into smaller packs and convert them one by one',
    'Remove unused high-resolution textures or backup files and re-zip',
    'If the archive contains multiple packs, zip and select only the pack you need',
  ],
  btnPickAnotherFile: 'Choose another file',
  btnBackToStart: 'Back to start',
  metricEntries: '{count} entries',
  metricArchive: 'Archive {size}',
  metricExpanded: 'Expanded {size}',
};

const ko: LargePackStrings = {
  warningLabel: '주의',
  warningTitle: '대용량 리소스 팩입니다',
  warningBody: '항목 수나 용량이 커서 변환에 시간이 오래 걸리거나 브라우저가 멈출 수 있습니다.',
  perPackNote: '이 선택은 현재 팩에만 적용되며 다음 파일로 이어지지 않습니다.',
  btnContinue: '변환 계속',
  btnCancel: '취소',
  pcHint: '규모가 큰 팩입니다. 변환에 시간이 걸릴 수 있습니다.',
  rejectLabel: '변환 불가',
  rejectTitle: '안전 제한을 초과해 변환할 수 없습니다',
  reasons: {
    too_many_files: '파일 수가 한도인 {limit}개를 초과합니다.',
    too_many_entries: '폴더를 포함한 ZIP 항목이 {limit}개를 초과합니다.',
    uncompressed_too_large: '압축 해제 후 용량이 안전 상한을 초과했습니다.',
    compression_ratio: '압축률이 안전 상한을 초과해 브라우저 보호를 위해 불러오기를 중단했습니다.',
  },
  rejectActionsTitle: '해결 방법',
  rejectSteps: [
    '팩을 여러 개로 나누어 하나씩 변환하기',
    '불필요한 고해상도 파일이나 백업 파일을 제거한 뒤 다시 압축하기',
    '여러 팩이 함께 들어 있다면 필요한 팩만 따로 압축해 선택하기',
  ],
  btnPickAnotherFile: '다른 파일 선택',
  btnBackToStart: '처음 화면으로',
  metricEntries: '항목 {count}개',
  metricArchive: '압축 {size}',
  metricExpanded: '해제 후 {size}',
};

const zh: LargePackStrings = {
  warningLabel: '注意',
  warningTitle: '大型资源包',
  warningBody: '条目较多或容量较大，转换可能需要更长时间，或导致浏览器无响应。',
  perPackNote: '仅对当前资源包生效，不会带入下一个文件。',
  btnContinue: '继续转换',
  btnCancel: '取消',
  pcHint: '此资源包较大，转换可能需要更长时间。',
  rejectLabel: '无法转换',
  rejectTitle: '超出安全限制，无法转换此资源包',
  reasons: {
    too_many_files: '文件数量超过了 {limit} 个的上限。',
    too_many_entries: 'ZIP 中的条目总数（含文件夹）超过了 {limit} 个的上限。',
    uncompressed_too_large: '解压后体积超出安全上限。',
    compression_ratio: '压缩率超出安全上限，为保护浏览器已停止读取。',
  },
  rejectActionsTitle: '建议处理方式',
  rejectSteps: [
    '将资源包拆分为多个较小的包，逐一转换',
    '移除不需要的高清素材或备份文件后重新打包为 ZIP',
    '如果压缩包内包含多个资源包，请只单独打包需要的一个',
  ],
  btnPickAnotherFile: '选择其他文件',
  btnBackToStart: '返回初始界面',
  metricEntries: '共 {count} 项',
  metricArchive: '压缩包 {size}',
  metricExpanded: '解压后{size}',
};

const tl: LargePackStrings = {
  warningLabel: 'Paalala',
  warningTitle: 'Malaking resource pack ito',
  warningBody: 'Maraming laman o malaki ang sukat ng pack na ito. Maaaring magtagal ang conversion o tumigil ang browser.',
  perPackNote: 'Para lang sa pack na ito at hindi madadala sa susunod na file.',
  btnContinue: 'Ituloy ang conversion',
  btnCancel: 'Kanselahin',
  pcHint: 'Malaki ang pack na ito kaya maaaring mas matagal ang conversion.',
  rejectLabel: 'Hindi ma-convert',
  rejectTitle: 'Lumampas sa safety limit ang pack na ito',
  reasons: {
    too_many_files: 'Higit sa {limit} ang bilang ng mga file.',
    too_many_entries: 'Higit sa {limit} ang laman ng ZIP, kasama ang mga folder.',
    uncompressed_too_large: 'Lumampas sa safety limit ang sukat kapag na-extract.',
    compression_ratio: 'Lumampas sa safety limit ang compression ratio kaya itinigil ang pagbasa para maprotektahan ang browser.',
  },
  rejectActionsTitle: 'Mga maaaring gawin',
  rejectSteps: [
    'Hatiin ang pack sa mas maliliit na bahagi at i-convert nang paisa-isa',
    'Alisin ang mga hindi kailangang high-res o backup file at i-ZIP muli',
    'Kung maraming pack ang nasa loob, i-ZIP nang mag-isa ang pack na kailangan mo',
  ],
  btnPickAnotherFile: 'Pumili ng ibang file',
  btnBackToStart: 'Bumalik sa simula',
  metricEntries: '{count} item',
  metricArchive: 'ZIP {size}',
  metricExpanded: 'Na-extract {size}',
};

const es: LargePackStrings = {
  warningLabel: 'Aviso',
  warningTitle: 'Paquete de recursos grande',
  warningBody: 'Este paquete tiene muchos elementos u ocupa mucho espacio. Puede tardar más o detener el navegador.',
  perPackNote: 'Solo se aplica a este paquete y no se mantiene para el siguiente archivo.',
  btnContinue: 'Continuar la conversión',
  btnCancel: 'Cancelar',
  pcHint: 'Este paquete es grande y puede tardar más en convertirse.',
  rejectLabel: 'No convertible',
  rejectTitle: 'Este paquete supera el límite de seguridad',
  reasons: {
    too_many_files: 'Se supera el límite de {limit} archivos.',
    too_many_entries: 'El ZIP supera los {limit} elementos, incluidas las carpetas.',
    uncompressed_too_large: 'El tamaño descomprimido supera el límite de seguridad.',
    compression_ratio: 'La relación de compresión supera el límite de seguridad y se detuvo la lectura para proteger el navegador.',
  },
  rejectActionsTitle: 'Qué puedes hacer',
  rejectSteps: [
    'Dividir el paquete en partes más pequeñas y convertirlas una por una',
    'Quitar archivos de alta resolución o copias que no necesites y volver a comprimir',
    'Si el ZIP incluye varios paquetes, comprime solo el que quieras usar',
  ],
  btnPickAnotherFile: 'Elegir otro archivo',
  btnBackToStart: 'Volver al inicio',
  metricEntries: '{count} elementos',
  metricArchive: 'Archivo {size}',
  metricExpanded: 'Descomprimido {size}',
};

const fr: LargePackStrings = {
  warningLabel: 'Avertissement',
  warningTitle: 'Pack de ressources volumineux',
  warningBody: 'Ce pack contient beaucoup d’éléments ou est très volumineux. La conversion peut prendre plus de temps ou figer le navigateur.',
  perPackNote: 'Valable uniquement pour ce pack. réinitialisé au fichier suivant.',
  btnContinue: 'Poursuivre la conversion',
  btnCancel: 'Annuler',
  pcHint: 'Ce pack est volumineux. La conversion peut être plus longue.',
  rejectLabel: 'Conversion impossible',
  rejectTitle: 'Ce pack dépasse la limite de sécurité',
  reasons: {
    too_many_files: 'Le nombre de fichiers dépasse la limite de {limit}.',
    too_many_entries: 'Le ZIP dépasse la limite de {limit} éléments, dossiers compris.',
    uncompressed_too_large: 'La taille décompressée dépasse la limite de sécurité.',
    compression_ratio: 'Le taux de compression dépasse la limite de sécurité. La lecture a été arrêtée pour protéger votre navigateur.',
  },
  rejectActionsTitle: 'Solutions possibles',
  rejectSteps: [
    'Diviser le pack en plusieurs packs plus petits et les convertir un par un',
    'Supprimer les fichiers haute résolution inutiles ou de sauvegarde puis recréer le ZIP',
    'Si l’archive contient plusieurs packs, ne compresser que celui dont vous avez besoin',
  ],
  btnPickAnotherFile: 'Choisir un autre fichier',
  btnBackToStart: 'Revenir à l’accueil',
  metricEntries: '{count} éléments',
  metricArchive: 'Archive {size}',
  metricExpanded: 'Décompressé {size}',
};

const de: LargePackStrings = {
  warningLabel: 'Hinweis',
  warningTitle: 'Großes Ressourcenpaket',
  warningBody: 'Dieses Paket hat viele Einträge oder ist sehr groß. Die Konvertierung kann länger dauern oder den Browser anhalten.',
  perPackNote: 'Gilt nur für dieses Paket und wird beim nächsten Paket zurückgesetzt.',
  btnContinue: 'Konvertierung fortsetzen',
  btnCancel: 'Abbrechen',
  pcHint: 'Dieses Paket ist groß. Die Konvertierung kann etwas länger dauern.',
  rejectLabel: 'Nicht konvertierbar',
  rejectTitle: 'Dieses Paket überschreitet das Sicherheitslimit',
  reasons: {
    too_many_files: 'Das Archiv enthält mehr als {limit} Dateien.',
    too_many_entries: 'Das Archiv enthält einschließlich Ordnern mehr als {limit} Einträge.',
    uncompressed_too_large: 'Die entpackte Größe überschreitet das Sicherheitslimit.',
    compression_ratio: 'Das Kompressionsverhältnis überschreitet das Sicherheitslimit. Der Ladevorgang wurde zum Schutz des Browsers gestoppt.',
  },
  rejectActionsTitle: 'Mögliche Schritte',
  rejectSteps: [
    'Paket in kleinere Pakete aufteilen und einzeln konvertieren',
    'Unnötige hochauflösende Dateien oder Backups entfernen und neu als ZIP packen',
    'Wenn mehrere Pakete enthalten sind, nur das gewünschte Paket einzeln packen',
  ],
  btnPickAnotherFile: 'Andere Datei wählen',
  btnBackToStart: 'Zurück zum Start',
  metricEntries: '{count} Einträge',
  metricArchive: 'Archiv {size}',
  metricExpanded: 'Entpackt {size}',
};

const dictionary: Record<Language, LargePackStrings> = { ja, en, ko, zh, tl, es, fr, de };

export function getLargePackStrings(lang: Language): LargePackStrings {
  return dictionary[lang] ?? en;
}

function formatBytesCompact(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)} KiB`;
  const mib = bytes / 1024 ** 2;
  return `${mib.toFixed(mib >= 100 ? 0 : 1)} MiB`;
}

export function formatPackMetrics(metrics: ZipLoad, lang: Language): string {
  const s = getLargePackStrings(lang);
  return [
    s.metricEntries.replace('{count}', metrics.entryCount.toLocaleString(lang)),
    s.metricArchive.replace('{size}', formatBytesCompact(metrics.archiveSizeBytes)),
    s.metricExpanded.replace('{size}', formatBytesCompact(metrics.expandedSizeBytes)),
  ].join(' · ');
}

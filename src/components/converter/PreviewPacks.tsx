import { useState } from 'react';
import { strToU8, zipSync } from 'fflate';
import { encodeRgbaToPngSync } from '@/lib/pack/processors/image';
import { MAX_SAFE_FILE_COUNT } from '@/lib/pack/security';

function marker(size: number) {
  const rgba = new Uint8Array(size * size * 4);
  const blue = [36, 142, 204, 255];
  for (let i = 0; i < rgba.length; i += 4) rgba.set(blue, i);
  return encodeRgbaToPngSync(size, size, rgba);
}

function sampleFile(id: string): File {
  const files: Record<string, Uint8Array> = {};
  if (id === 'unrelated') {
    files['readme.txt'] = strToU8('Preview');
  } else if (id === 'metadata') {
    files['pack.mcmeta'] = strToU8('{"pack":');
  } else {
    files['pack.mcmeta'] = strToU8(JSON.stringify({
      pack: { pack_format: id === 'gui' ? 15 : 63, description: 'PackBridge Preview' },
    }));
    switch (id) {
      case 'extension':
      case 'stone':
        files['assets/minecraft/textures/block/stone.png'] = marker(16);
        break;
      case 'icon':
        files['pack.png'] = marker(16);
        break;
      case 'gui':
        files['assets/minecraft/textures/gui/icons.png'] = marker(256);
        break;
      case 'unmapped':
        files['assets/sample/textures/entity/sample.png'] = marker(16);
        break;
      case 'png':
        files['assets/minecraft/textures/block/oak_leaves.png'] = strToU8('Not a PNG');
        break;
      case 'limit': {
        // One metadata file plus empty entries, no large or compressed contents.
        const empty = new Uint8Array(0);
        for (let i = 0; i < MAX_SAFE_FILE_COUNT; i++) files[i + '.txt'] = empty;
        break;
      }
    }
  }
  const zip = zipSync(files, { level: 0 });
  return new File([zip.slice()], 'preview-' + id + (id === 'extension' ? '.rar' : '.zip'));
}

export function PreviewPacks({ disabled, onLoad }: { disabled: boolean; onLoad: (file: File) => void }) {
  const [sample, setSample] = useState('icon');
  return (
    <aside className="report-dev-bar" aria-label="検証用パック">
      <div className="report-dev-row">
        <label className="report-dev-label" htmlFor="preview-pack">検証用パック · 報告は模擬送信</label>
        <div className="report-dev-actions" style={{ flex: '1 1 270px', flexWrap: 'nowrap' }}>
          <select
            className="report-dev-select"
            id="preview-pack"
            style={{ flex: 1, minWidth: 0 }}
            disabled={disabled}
            value={sample}
            onChange={e => setSample(e.target.value)}
          >
            <optgroup label="読み込んで「変換を開始」">
              <option value="icon">アイコンのみ（変換0件）</option>
              <option value="png">壊れたPNG</option>
              <option value="unmapped">未登録の素材</option>
              <option value="gui">GUIのみ（ON・OFF比較）</option>
              <option value="stone">正常なパック（石）</option>
            </optgroup>
            <optgroup label="読み込み時のエラー">
              <option value="metadata">壊れたメタデータ</option>
              <option value="unrelated">パック以外のZIP</option>
              <option value="extension">非対応の拡張子（.rar）</option>
              <option value="limit">件数上限（25,001件）</option>
            </optgroup>
          </select>
          <button
            className="report-dev-btn"
            type="button"
            disabled={disabled}
            onClick={() => onLoad(sampleFile(sample))}
          >
            読み込む
          </button>
        </div>
      </div>
    </aside>
  );
}

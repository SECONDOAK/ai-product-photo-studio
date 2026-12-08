import React, { useEffect } from 'react';
import { zipSync } from 'fflate';
import { XCircleIcon, DownloadIcon } from './IconComponents';

interface LayersModalProps {
  layers: string[];
  filenamePrefix: string;
  onUse: (layer: string) => void;
  onClose: () => void;
}

const extFor = (dataUrl: string) => (dataUrl.startsWith('data:image/png') ? 'png' : 'jpg');
const layerName = (i: number) => (i === 0 ? 'background' : `layer-${i}`);

const dataUrlBytes = (dataUrl: string) => {
  const bin = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
};

const save = (href: string, filename: string) => {
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
};

export const LayersModal: React.FC<LayersModalProps> = ({ layers, filenamePrefix, onUse, onClose }) => {
  const prefix = filenamePrefix.trim() || 'ai-product-photo';

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const downloadAll = () => {
    const files: Record<string, Uint8Array> = {};
    layers.forEach((layer, i) => {
      files[`${prefix}-${String(i).padStart(2, '0')}-${layerName(i)}.${extFor(layer)}`] = dataUrlBytes(layer);
    });
    // Images are already compressed: store them as they are
    const url = URL.createObjectURL(new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' }));
    save(url, `${prefix}-layers.zip`);
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  return (
    <div className="fixed inset-0 bg-black/90 backdrop-blur-sm flex items-center justify-center z-50 p-4" role="dialog" aria-modal="true" aria-labelledby="layers-title" onClick={onClose}>
      <div className="bg-gray-800 border border-gray-700 rounded-lg shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="p-5 border-b border-gray-700 flex items-center justify-between gap-4">
          <div>
            <h2 id="layers-title" className="text-lg font-bold text-white uppercase tracking-wider">Layers</h2>
            <p className="text-sm text-gray-500 mt-0.5">{layers.length} full-size layers, bottom to top. Stack them in the same order in Photoshop or Figma.</p>
          </div>
          <div className="flex items-center gap-3 flex-shrink-0">
            <button onClick={downloadAll} className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-black bg-white rounded-full hover:bg-gray-200 transition-all active:scale-95">
              <DownloadIcon className="w-4 h-4" />
              <span>Download all (.zip)</span>
            </button>
            <button onClick={onClose} className="text-gray-500 hover:text-white transition-colors" aria-label="Close">
              <XCircleIcon className="w-6 h-6" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="p-5 grid grid-cols-2 sm:grid-cols-3 gap-4">
          {layers.map((layer, i) => (
            <div key={i} className="flex flex-col rounded-xl border border-gray-700 bg-gray-900 overflow-hidden">
              <div className="aspect-square bg-checker flex items-center justify-center">
                <img src={layer} alt={layerName(i)} className="max-w-full max-h-full object-contain" />
              </div>
              <div className="flex items-center justify-between gap-2 px-3 py-2">
                <span className="text-xs font-semibold text-gray-300">{i === 0 ? 'Background' : `Layer ${i}`}</span>
                <div className="flex items-center gap-1">
                  <button onClick={() => onUse(layer)} className="px-2.5 py-1 text-xs font-medium text-gray-300 rounded-md border border-gray-700 hover:text-white hover:border-gray-500 transition-colors">
                    Use
                  </button>
                  <button onClick={() => save(layer, `${prefix}-${layerName(i)}.${extFor(layer)}`)} className="p-1.5 text-gray-400 rounded-md border border-gray-700 hover:text-white hover:border-gray-500 transition-colors" aria-label={`Download ${layerName(i)}`}>
                    <DownloadIcon className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
        </div>
      </div>
    </div>
  );
};

import React from 'react';

export type ImageTool = 'cutout' | 'layers' | 'upscale';

interface ToolDef {
  id: ImageTool;
  label: string;
  hint: string;
}

interface ImageToolsProps {
  onRun: (tool: ImageTool) => void;
  /** Approximate cost per tool, in SEK. */
  costs: Record<ImageTool, number>;
  /** Tools that need full access (own key or signed in). */
  locked: ImageTool[];
  /** Upscale is hidden once the image is already 4K. */
  canUpscale: boolean;
  /** Layers already made for this image: reopening them is free. */
  layerCount: number | null;
  disabled?: boolean;
}

const sek = (n: number) => `${n.toLocaleString('sv-SE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr`;

export const ImageTools: React.FC<ImageToolsProps> = ({ onRun, costs, locked, canUpscale, layerCount, disabled }) => {
  const tools: ToolDef[] = [
    { id: 'cutout', label: 'Remove background', hint: 'Cut the product out on a transparent PNG' },
    {
      id: 'layers',
      label: layerCount ? `Layers (${layerCount})` : 'Split into layers',
      hint: layerCount ? 'Open the layers again' : 'Background plus each object as its own transparent PNG. Takes up to a minute.',
    },
    ...(canUpscale ? [{ id: 'upscale' as const, label: 'Upscale to 4K', hint: 'Same image at 4096 px, nothing changes' }] : []),
  ];

  return (
    <div className={`grid gap-2 ${tools.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
      {tools.map(tool => {
        const isLocked = locked.includes(tool.id);
        const free = tool.id === 'layers' && !!layerCount;
        return (
          <div key={tool.id} className="relative group">
            <button
              onClick={() => onRun(tool.id)}
              disabled={disabled}
              className="w-full flex flex-col items-center justify-center px-2 py-2 rounded-lg border border-gray-700 bg-gray-800 text-gray-300 hover:text-white hover:border-gray-500 disabled:opacity-40 disabled:cursor-not-allowed transition-all active:scale-[0.98]"
            >
              <span className="text-xs font-semibold leading-tight text-center">
                {tool.label}{isLocked ? ' 🔒' : ''}
              </span>
              <span className="text-[11px] text-gray-500 mt-0.5">{free ? 'Free' : `≈ ${sek(costs[tool.id])}`}</span>
            </button>
            <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-52 p-2 bg-white text-gray-900 text-xs rounded-lg shadow-xl opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50 text-center">
              {isLocked ? 'Needs your own API key or login.' : tool.hint}
            </div>
          </div>
        );
      })}
    </div>
  );
};

import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Upload, X } from 'lucide-react';
import { memeService } from '../../services/memeService';

export interface QuickMemeMakerProps {
  roomId: string;
  isOpen: boolean;
  onClose: () => void;
  onPostMeme: (
    imageUrl: string,
    title: string,
    options?: { isTemp?: boolean },
  ) => Promise<void> | void;
}

interface MemeTemplate {
  id: string;
  label: string;
  bgStart: string;
  bgEnd: string;
  accent: string;
  badge: string;
}

const MEME_TEMPLATES: MemeTemplate[] = [
  {
    id: 'doge',
    label: 'DOGE',
    bgStart: '#422006',
    bgEnd: '#854d0e',
    accent: '#facc15',
    badge: 'WOW // ТАКТИКА',
  },
  {
    id: 'cat',
    label: 'КОТ',
    bgStart: '#1e1b4b',
    bgEnd: '#312e81',
    accent: '#84cc16',
    badge: 'GG // КОТ_В_СЕТИ',
  },
  {
    id: 'pepe',
    label: 'ПЕПЕ',
    bgStart: '#052e16',
    bgEnd: '#14532d',
    accent: '#4ade80',
    badge: 'FEELS // ОТРЯД',
  },
  {
    id: 'stonks',
    label: 'STONKS',
    bgStart: '#0f172a',
    bgEnd: '#1e293b',
    accent: '#fb923c',
    badge: '+PTS // STONKS',
  },
];

function drawMemeText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
) {
  if (!text.trim()) return;
  const upper = text.toUpperCase();
  ctx.font = '900 22px Impact, "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#000000';
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeText(upper, x, y, maxWidth);
  ctx.fillText(upper, x, y, maxWidth);
}

export function QuickMemeMaker({
  isOpen,
  onClose,
  onPostMeme,
}: QuickMemeMakerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(MEME_TEMPLATES[0].id);
  const [customImage, setCustomImage] = useState<HTMLImageElement | null>(null);
  const [topText, setTopText] = useState('');
  const [bottomText, setBottomText] = useState('');
  const [saveToArchive, setSaveToArchive] = useState(true);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);

    if (customImage) {
      const scale = Math.max(width / customImage.width, height / customImage.height);
      const drawW = customImage.width * scale;
      const drawH = customImage.height * scale;
      ctx.drawImage(customImage, (width - drawW) / 2, (height - drawH) / 2, drawW, drawH);
    } else {
      const tpl =
        MEME_TEMPLATES.find((t) => t.id === selectedTemplateId) ?? MEME_TEMPLATES[0];
      const grad = ctx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, tpl.bgStart);
      grad.addColorStop(1, tpl.bgEnd);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Tactical grid overlay
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      for (let x = 0; x < width; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      for (let y = 0; y < height; y += 24) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      // Center emblem
      ctx.fillStyle = tpl.accent;
      ctx.font = 'bold 14px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`[ ${tpl.badge} ]`, width / 2, height / 2 + 5);
    }

    drawMemeText(ctx, topText, width / 2, 30, width - 20);
    drawMemeText(ctx, bottomText, width / 2, height - 14, width - 20);
  }, [isOpen, selectedTemplateId, customImage, topText, bottomText]);

  if (!isOpen) {
    return null;
  }

  const handleUploadImage = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        setCustomImage(img);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handlePost = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setError(null);
    setPosting(true);

    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png'),
      );
      if (!blob) {
        throw new Error('Не удалось сгенерировать изображение');
      }

      const memeTitle =
        [topText.trim(), bottomText.trim()].filter(Boolean).join(' / ') || 'Мем отряда';

      const imageUrl = saveToArchive
        ? (
            await memeService.uploadMemeOrSticker(
              blob,
              'meme',
              memeTitle,
              ['meme'],
              false,
              null,
            )
          ).image_url
        : await memeService.uploadImageOnly(blob, 'meme', { temp: true });

      await onPostMeme(imageUrl, memeTitle, { isTemp: !saveToArchive });
      setTopText('');
      setBottomText('');
      setCustomImage(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось опубликовать мем');
    } finally {
      setPosting(false);
    }
  };

  return (
    <div className="border-t border-[#2E2E34] bg-[#1E1E22] p-3">
      <div className="mb-2.5 flex items-center justify-between">
        <span className="font-mono text-xs font-bold tracking-wider text-[#F4F4F5]">
          БЫСТРЫЙ МЕМ // ГЕНЕРАТОР
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть генератор мемов"
          className="text-[#A1A1AA] hover:text-[#F4F4F5]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex flex-wrap items-start gap-3">
        <canvas
          ref={canvasRef}
          width={280}
          height={150}
          className="shrink-0 border border-[#2E2E34] bg-[#141417]"
        />

        <div className="flex min-w-[220px] flex-1 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {MEME_TEMPLATES.map((tpl) => {
              const active = !customImage && selectedTemplateId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    setCustomImage(null);
                    setSelectedTemplateId(tpl.id);
                  }}
                  className={`border px-2 py-1 font-mono text-[11px] font-bold transition-colors ${
                    active
                      ? 'border-[#84CC16] bg-[#242429] text-[#84CC16]'
                      : 'border-[#2E2E34] bg-[#18181B] text-[#A1A1AA] hover:text-[#F4F4F5]'
                  }`}
                >
                  {tpl.label}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1 border border-[#2E2E34] bg-[#18181B] px-2 py-1 font-mono text-[11px] text-[#FB923C] hover:border-[#FB923C]"
            >
              <Upload className="h-3 w-3" />
              СВОЙ ФОН
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleUploadImage}
              className="hidden"
            />
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={topText}
              onChange={(e) => setTopText(e.target.value)}
              placeholder="ВЕРХНИЙ ТЕКСТ"
              className="border border-[#2E2E34] bg-[#141417] px-2.5 py-1.5 font-mono text-xs text-[#F4F4F5] placeholder-[#71717A] focus:border-[#84CC16] focus:outline-none"
            />
            <input
              type="text"
              value={bottomText}
              onChange={(e) => setBottomText(e.target.value)}
              placeholder="НИЖНИЙ ТЕКСТ"
              className="border border-[#2E2E34] bg-[#141417] px-2.5 py-1.5 font-mono text-xs text-[#F4F4F5] placeholder-[#71717A] focus:border-[#84CC16] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="flex cursor-pointer items-center gap-2 font-mono text-[11px] text-[#A1A1AA]">
              <input
                type="checkbox"
                checked={saveToArchive}
                onChange={(e) => setSaveToArchive(e.target.checked)}
                className="accent-[#84CC16]"
              />
              Сохранить в архив мемов
            </label>

            <button
              type="button"
              disabled={posting}
              onClick={handlePost}
              className="bg-[#84CC16] px-4 py-1.5 font-mono text-xs font-bold uppercase tracking-wider text-[#141417] hover:bg-[#a3e635] disabled:opacity-50"
            >
              {posting ? 'ЗАГРУЗКА...' : '[ ЗАПОСТИТЬ ]'}
            </button>
          </div>

          {error && <p className="font-mono text-xs text-red-400">{error}</p>}
        </div>
      </div>
    </div>
  );
}

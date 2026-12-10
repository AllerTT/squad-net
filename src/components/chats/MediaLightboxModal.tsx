import { useEffect, useState } from 'react';
import { BookmarkPlus, Check, Download, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { MessageWithMeta } from '../../types/domain';

export interface MediaLightboxModalProps {
  message: MessageWithMeta | null;
  isSaved?: boolean;
  onClose: () => void;
  onSaveToMemes?: (message: MessageWithMeta) => Promise<void>;
}

export function MediaLightboxModal({
  message,
  isSaved = false,
  onClose,
  onSaveToMemes,
}: MediaLightboxModalProps) {
  const [zoomed, setZoomed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedLocally, setSavedLocally] = useState(false);

  useEffect(() => {
    setZoomed(false);
    setSaving(false);
    setSavedLocally(false);
  }, [message?.id]);

  useEffect(() => {
    if (!message) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [message, onClose]);

  if (!message || !message.attachment_url) {
    return null;
  }

  const imageUrl = message.attachment_url;
  const isAlreadySaved = savedLocally || isSaved;

  const handleDownload = async () => {
    try {
      const response = await fetch(imageUrl);
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      const urlExt = imageUrl.split('?')[0].split('.').pop()?.toLowerCase();
      const ext = urlExt && urlExt.length <= 5 ? urlExt : 'png';
      link.download = `squad-net-media-${message.id.slice(0, 8)}.${ext}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(blobUrl);
    } catch {
      window.open(imageUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleSave = async () => {
    if (!onSaveToMemes || saving || isAlreadySaved) return;
    setSaving(true);
    try {
      await onSaveToMemes(message);
      setSavedLocally(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Просмотр медиа"
      onClick={onClose}
      className="fixed inset-0 z-50 flex flex-col bg-black/90 backdrop-blur-sm"
    >
      {/* Top toolbar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex items-center justify-between border-b border-[#2E2E34] bg-[#141417]/95 px-4 py-2.5"
      >
        <div className="min-w-0 font-mono text-xs text-[#A1A1AA]">
          <span className="font-bold text-[#84CC16]">[ ПРОСМОТР МЕДИА ]</span>
          {message.content ? (
            <span className="ml-2 truncate text-[#F4F4F5]">{message.content}</span>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            title={zoomed ? 'Уменьшить' : 'Увеличить'}
            className="flex items-center gap-1 border border-[#2E2E34] bg-[#242429] px-2.5 py-1 font-mono text-[11px] text-[#F4F4F5] transition-colors hover:border-[#84CC16] hover:text-[#84CC16]"
          >
            {zoomed ? <ZoomOut className="h-3.5 w-3.5" /> : <ZoomIn className="h-3.5 w-3.5" />}
            {zoomed ? '1X' : '2X'}
          </button>

          <button
            type="button"
            onClick={() => void handleDownload()}
            className="flex items-center gap-1 border border-[#2E2E34] bg-[#242429] px-2.5 py-1 font-mono text-[11px] text-[#F4F4F5] transition-colors hover:border-[#84CC16] hover:text-[#84CC16]"
          >
            <Download className="h-3.5 w-3.5" />
            [ СКАЧАТЬ ]
          </button>

          {onSaveToMemes && (
            <button
              type="button"
              disabled={saving || isAlreadySaved}
              onClick={() => void handleSave()}
              className={`flex items-center gap-1 border px-2.5 py-1 font-mono text-[11px] font-bold transition-colors ${
                isAlreadySaved
                  ? 'border-[#84CC16] bg-[#84CC16]/20 text-[#84CC16]'
                  : 'border-[#FB923C]/70 bg-[#242429] text-[#FB923C] hover:bg-[#FB923C] hover:text-[#141417]'
              } disabled:opacity-75`}
            >
              {isAlreadySaved ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  [ В МЕМАХ ]
                </>
              ) : (
                <>
                  <BookmarkPlus className="h-3.5 w-3.5" />
                  {saving ? 'СОХРАНЕНИЕ...' : '[ В МЕМЫ ]'}
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть просмотр"
            className="border border-[#2E2E34] bg-[#242429] p-1.5 text-[#A1A1AA] transition-colors hover:border-red-500/60 hover:text-red-400"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Image viewport */}
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-6">
        <img
          src={imageUrl}
          alt={message.content || message.message_type}
          onClick={(e) => {
            e.stopPropagation();
            setZoomed((z) => !z);
          }}
          className={`border border-[#2E2E34] object-contain transition-transform duration-150 ${
            zoomed
              ? 'max-h-none max-w-none scale-125 cursor-zoom-out'
              : 'max-h-[82vh] max-w-[90vw] cursor-zoom-in'
          }`}
        />
      </div>
    </div>
  );
}

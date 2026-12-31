import { useEffect } from 'react';
import { Download, X } from 'lucide-react';
import { ATTACHMENT_BUCKET, formatBytes } from '../../lib/attachments';
import { useSignedUrl } from '../../lib/signedUrls';
import type { MessageAttachment } from '../../types/db';

type Props = {
  attachment: MessageAttachment | null;
  onClose: () => void;
};

/** Full-screen look at one shared image. */
export function ImageViewer({ attachment, onClose }: Props) {
  const url = useSignedUrl(ATTACHMENT_BUCKET, attachment?.storage_path ?? null);

  useEffect(() => {
    if (!attachment) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [attachment, onClose]);

  if (!attachment) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-ink/95"
      role="dialog"
      aria-modal="true"
      aria-label={attachment.file_name}
    >
      <header className="flex items-center gap-3 px-4 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-2 text-bg">
        <p className="min-w-0 flex-1 truncate text-sm">
          {attachment.file_name}
          <span className="ml-2 opacity-70">{formatBytes(attachment.size_bytes)}</span>
        </p>
        {url ? (
          <a
            href={`${url}&download=${encodeURIComponent(attachment.file_name)}`}
            download={attachment.file_name}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors duration-150 hover:bg-bg/15"
            aria-label={`Download ${attachment.file_name}`}
          >
            <Download size={18} aria-hidden="true" />
          </a>
        ) : null}
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors duration-150 hover:bg-bg/15"
          aria-label="Close image"
        >
          <X size={20} aria-hidden="true" />
        </button>
      </header>

      <button
        type="button"
        className="flex min-h-0 flex-1 items-center justify-center p-3"
        onClick={onClose}
        aria-label="Close image"
      >
        {url ? (
          <img
            src={url}
            alt={attachment.file_name}
            className="max-h-full max-w-full rounded-xl object-contain"
          />
        ) : (
          <span className="text-sm text-bg/70">Loading image…</span>
        )}
      </button>
    </div>
  );
}

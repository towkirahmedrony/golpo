import { useState } from 'react';
import { Download, FileArchive, FileSpreadsheet, FileText, File as FileIcon, ImageOff } from 'lucide-react';
import { ATTACHMENT_BUCKET, fileKind, formatBytes, isImageType } from '../../lib/attachments';
import { useSignedUrl } from '../../lib/signedUrls';
import { cn } from '../../lib/cn';
import type { MessageAttachment } from '../../types/db';

function iconFor(mime: string): typeof FileText {
  if (mime === 'application/pdf' || mime.startsWith('text/')) return FileText;
  if (mime.includes('excel') || mime.includes('spreadsheet') || mime === 'text/csv') {
    return FileSpreadsheet;
  }
  if (mime === 'application/zip') return FileArchive;
  return FileIcon;
}

function ImageThumb({
  attachment,
  onOpen,
  className,
}: {
  attachment: MessageAttachment;
  onOpen?: (attachment: MessageAttachment) => void;
  className?: string;
}) {
  const url = useSignedUrl(ATTACHMENT_BUCKET, attachment.storage_path);
  const [broken, setBroken] = useState(false);

  if (broken) {
    return (
      <span
        className={cn(
          'flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-xs text-muted',
          className,
        )}
      >
        <ImageOff size={14} aria-hidden="true" />
        {attachment.file_name}
      </span>
    );
  }

  const ratio =
    attachment.width && attachment.height ? attachment.width / attachment.height : undefined;

  return (
    <button
      type="button"
      onClick={() => onOpen?.(attachment)}
      className={cn(
        'block overflow-hidden rounded-xl border border-border bg-surface-2',
        'transition-opacity duration-150 hover:opacity-90 focus-visible:opacity-90',
        className,
      )}
      aria-label={`Open image ${attachment.file_name}`}
    >
      {url ? (
        <img
          src={url}
          alt={attachment.file_name}
          loading="lazy"
          decoding="async"
          width={attachment.width ?? undefined}
          height={attachment.height ?? undefined}
          onError={() => setBroken(true)}
          style={ratio ? { aspectRatio: ratio } : undefined}
          className="h-full max-h-80 w-full object-cover"
        />
      ) : (
        <span className="block h-32 w-44 animate-pulse bg-surface-2" aria-hidden="true" />
      )}
    </button>
  );
}

function FileRow({ attachment }: { attachment: MessageAttachment }) {
  const url = useSignedUrl(ATTACHMENT_BUCKET, attachment.storage_path);
  const Icon = iconFor(attachment.mime_type);

  return (
    <span className="flex items-center gap-3 rounded-xl border border-border bg-bg/60 px-2.5 py-2">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
        <Icon size={17} aria-hidden="true" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm text-ink" title={attachment.file_name}>
          {attachment.file_name}
        </span>
        <span className="text-xs text-muted">
          {fileKind(attachment.mime_type)} · {formatBytes(attachment.size_bytes)}
        </span>
      </span>
      {url ? (
        <a
          href={`${url}&download=${encodeURIComponent(attachment.file_name)}`}
          download={attachment.file_name}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-ink"
          aria-label={`Download ${attachment.file_name}`}
        >
          <Download size={16} aria-hidden="true" />
        </a>
      ) : (
        <span className="h-9 w-9 shrink-0 animate-pulse rounded-full bg-surface-2" aria-hidden="true" />
      )}
    </span>
  );
}

type ListProps = {
  attachments: MessageAttachment[];
  onOpenImage?: (attachment: MessageAttachment) => void;
};

/** Attachments inside a message bubble: images first, then documents. */
export function AttachmentList({ attachments, onOpenImage }: ListProps) {
  if (attachments.length === 0) return null;

  const images = attachments.filter((item) => isImageType(item.mime_type));
  const files = attachments.filter((item) => !isImageType(item.mime_type));

  return (
    <div className="flex flex-col gap-1.5">
      {images.length > 0 ? (
        <div className={cn('grid gap-1', images.length > 1 ? 'grid-cols-2' : 'grid-cols-1')}>
          {images.map((attachment) => (
            <ImageThumb
              key={attachment.id}
              attachment={attachment}
              onOpen={onOpenImage}
              className={images.length === 1 ? 'max-w-64' : 'aspect-square'}
            />
          ))}
        </div>
      ) : null}

      {files.map((attachment) => (
        <FileRow key={attachment.id} attachment={attachment} />
      ))}
    </div>
  );
}

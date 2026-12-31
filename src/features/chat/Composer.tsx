import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { Paperclip, Send, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../components/ui/Toast';
import {
  ACCEPT_ATTRIBUTE,
  MAX_ATTACHMENTS,
  fileKind,
  formatBytes,
  isImageType,
  validateAttachment,
} from '../../lib/attachments';
import { quoteSummary, replyPreviewOf } from '../../lib/messages';
import { newClientId } from '../../lib/uuid';
import type { ChatMessage } from '../../types/db';
import { uploadAttachment, type UploadedAttachment } from './services/support';

type DraftFile = {
  key: string;
  file: File;
  /** Object URL for an image thumbnail; revoked when the draft goes away. */
  preview: string | null;
};

type Props = {
  conversationId: string;
  onSend: (payload: { body: string; attachments: UploadedAttachment[] }) => Promise<void>;
  disabled?: boolean;
  replyTo: ChatMessage | null;
  onCancelReply: () => void;
  otherName: string;
  meId: string;
};

export function Composer({
  conversationId,
  onSend,
  disabled = false,
  replyTo,
  onCancelReply,
  otherName,
  meId,
}: Props) {
  const [draft, setDraft] = useState('');
  const [files, setFiles] = useState<DraftFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef(files);
  const { toast } = useToast();

  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  // Release the thumbnail URLs when the draft is cleared or the thread changes.
  useEffect(() => {
    return () => {
      for (const item of filesRef.current) {
        if (item.preview) URL.revokeObjectURL(item.preview);
      }
    };
  }, []);

  // Grow with the text, up to about six lines.
  useEffect(() => {
    const node = textareaRef.current;
    if (!node) return;
    node.style.height = 'auto';
    node.style.height = `${Math.min(node.scrollHeight, 152)}px`;
  }, [draft]);

  function addFiles(event: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (picked.length === 0) return;

    const next: DraftFile[] = [];
    for (const file of picked) {
      if (files.length + next.length >= MAX_ATTACHMENTS) {
        toast(`You can attach ${MAX_ATTACHMENTS} files to one message.`, 'error');
        break;
      }
      const problem = validateAttachment(file);
      if (problem) {
        toast(problem, 'error');
        continue;
      }
      next.push({
        key: newClientId(),
        file,
        preview: isImageType(file.type) ? URL.createObjectURL(file) : null,
      });
    }

    if (next.length > 0) {
      setUploadError(null);
      setFiles((current) => [...current, ...next]);
    }
  }

  function removeFile(key: string) {
    setFiles((current) => {
      const going = current.find((item) => item.key === key);
      if (going?.preview) URL.revokeObjectURL(going.preview);
      return current.filter((item) => item.key !== key);
    });
    setUploadError(null);
  }

  async function submit() {
    const body = draft.trim();
    if (disabled || uploading) return;
    if (body.length === 0 && files.length === 0) return;

    const uploaded: UploadedAttachment[] = [];

    if (files.length > 0) {
      setUploading(true);
      setUploadError(null);
      try {
        for (const item of files) {
          uploaded.push(await uploadAttachment(conversationId, item.file));
        }
      } catch {
        setUploading(false);
        // The files stay in the composer so the send can simply be tried again.
        setUploadError('The files did not upload. Check your connection and try again.');
        return;
      }
      setUploading(false);
    }

    setDraft('');
    for (const item of files) {
      if (item.preview) URL.revokeObjectURL(item.preview);
    }
    setFiles([]);
    await onSend({ body, attachments: uploaded });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submit();
    }
  }

  const canSend = !disabled && !uploading && (draft.trim().length > 0 || files.length > 0);

  return (
    <form
      className="border-t border-border bg-surface px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom,0px))] sm:px-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {replyTo ? (
        <div className="mb-2 flex items-start gap-2 rounded-xl border-l-2 border-accent bg-surface-2 px-3 py-2">
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-xs font-medium text-ink">
              Replying to {replyTo.sender_id === meId ? 'yourself' : otherName}
            </span>
            <span className="line-clamp-2 text-xs text-muted">
              {quoteSummary(replyPreviewOf(replyTo))}
            </span>
          </span>
          <button
            type="button"
            onClick={onCancelReply}
            aria-label="Cancel reply"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-surface hover:text-ink"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {files.length > 0 ? (
        <ul className="mb-2 flex flex-wrap gap-2">
          {files.map((item) => (
            <li key={item.key} className="relative">
              <span className="flex h-16 max-w-48 items-center gap-2 rounded-xl border border-border bg-bg pr-8 pl-2">
                {item.preview ? (
                  <img
                    src={item.preview}
                    alt={item.file.name}
                    className="h-12 w-12 rounded-lg object-cover"
                  />
                ) : (
                  <span className="flex flex-col">
                    <span className="max-w-32 truncate text-xs text-ink">{item.file.name}</span>
                    <span className="text-[11px] text-muted">
                      {fileKind(item.file.type)} · {formatBytes(item.file.size)}
                    </span>
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={() => removeFile(item.key)}
                aria-label={`Remove ${item.file.name}`}
                className="absolute -top-1.5 -right-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full border border-border bg-surface text-muted shadow-sm transition-colors duration-150 hover:text-ink"
              >
                <X size={13} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {uploadError ? (
        <p role="alert" className="mb-2 text-xs text-danger">
          {uploadError}
        </p>
      ) : null}

      <div className="flex items-end gap-2">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={ACCEPT_ATTRIBUTE}
          className="hidden"
          onChange={addFiles}
          aria-label="Attach files"
        />
        <Button
          variant="ghost"
          size="icon"
          aria-label="Attach a file"
          disabled={disabled || uploading}
          onClick={() => fileInputRef.current?.click()}
        >
          <Paperclip size={19} aria-hidden="true" />
        </Button>

        <label className="min-w-0 flex-1">
          <span className="sr-only">Message</span>
          <textarea
            ref={textareaRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            maxLength={4000}
            enterKeyHint="send"
            placeholder={files.length > 0 ? 'Add a message' : 'Write a message'}
            className="scroll-thin block max-h-38 w-full resize-none rounded-2xl border border-border bg-bg px-4 py-2.5 text-base leading-relaxed text-ink placeholder:text-muted/70 focus:border-accent"
          />
        </label>

        <Button
          type="submit"
          size="icon"
          aria-label={uploading ? 'Uploading files' : 'Send message'}
          loading={uploading}
          disabled={!canSend}
        >
          <Send size={18} aria-hidden="true" />
        </Button>
      </div>
    </form>
  );
}

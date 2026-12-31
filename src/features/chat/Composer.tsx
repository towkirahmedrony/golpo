import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Send } from 'lucide-react';
import { Button } from '../../components/ui/Button';

type Props = {
  onSend: (body: string) => Promise<void>;
  disabled?: boolean;
};

export function Composer({ onSend, disabled = false }: Props) {
  const [draft, setDraft] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Grow with the text, up to about six lines.
  useEffect(() => {
    const node = textareaRef.current;
    if (!node) return;
    node.style.height = 'auto';
    node.style.height = `${Math.min(node.scrollHeight, 152)}px`;
  }, [draft]);

  async function submit() {
    const body = draft.trim();
    if (body.length === 0 || disabled) return;
    setDraft('');
    await onSend(body);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submit();
    }
  }

  return (
    <form
      className="border-t border-border bg-surface px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom,0px))] sm:px-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="flex items-end gap-2">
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
            placeholder="Write a message"
            className="scroll-thin block max-h-38 w-full resize-none rounded-2xl border border-border bg-bg px-4 py-2.5 text-base leading-relaxed text-ink placeholder:text-muted/70 focus:border-accent"
          />
        </label>
        <Button type="submit" size="icon" aria-label="Send message" disabled={disabled || draft.trim().length === 0}>
          <Send size={18} aria-hidden="true" />
        </Button>
      </div>
    </form>
  );
}

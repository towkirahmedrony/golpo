import { useEffect, useRef, useState } from 'react';
import { requireSupabase } from '../../lib/supabase';
import { Button } from '../../components/ui/Button';
import { formatTime } from '../../lib/time';
import { addInternalNote, fetchInternalNotes } from '../chat/services/support';
import type { InternalNoteRow } from '../../types/db';

type Props = {
  conversationId: string;
  userId: string;
};

/** Notes the team keeps about a conversation. Users have no policy to read these. */
export function InternalNotes({ conversationId, userId }: Props) {
  const [notes, setNotes] = useState<InternalNoteRow[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    setStatus('loading');
    setNotes([]);

    fetchInternalNotes(conversationId)
      .then((rows) => {
        if (!active) return;
        setNotes(rows);
        setStatus('ready');
      })
      .catch(() => {
        if (active) setStatus('error');
      });

    return () => {
      active = false;
    };
  }, [conversationId]);

  useEffect(() => {
    const client = requireSupabase();
    const channel = client
      .channel(`golpo:notes:${conversationId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'conversation_internal_notes',
          filter: `conversation_id=eq.${conversationId}`,
        },
        () => {
          // The row carries no author name, so the list is re-read once it lands.
          void fetchInternalNotes(conversationId)
            .then((rows) => setNotes(rows))
            .catch(() => {
              // The note the reader just wrote is already on screen.
            });
        },
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [conversationId]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ block: 'nearest' });
  }, [notes.length]);

  async function save() {
    const body = draft.trim();
    if (body.length === 0 || saving) return;

    setSaving(true);
    setError(null);
    try {
      const saved = await addInternalNote(conversationId, userId, body);
      setNotes((current) =>
        current.some((note) => note.id === saved.id) ? current : [...current, saved],
      );
      setDraft('');
    } catch {
      setError('The note was not saved.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface">
      <div className="border-b border-border px-4 py-3">
        <h2 className="text-[15px] font-medium text-ink">Internal notes</h2>
        <p className="text-xs text-muted">Only staff can see these.</p>
      </div>

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {status === 'loading' ? <p className="text-sm text-muted">Loading notes…</p> : null}

        {status === 'error' ? (
          <p className="text-sm text-danger">The notes could not be loaded.</p>
        ) : null}

        {status === 'ready' && notes.length === 0 ? (
          <p className="text-sm text-muted">No notes on this conversation.</p>
        ) : null}

        <ul className="flex flex-col gap-3">
          {notes.map((note) => (
            <li key={note.id} className="rounded-xl border border-border bg-bg px-3 py-2">
              <p className="text-xs font-medium text-ink">{note.author_name}</p>
              <p className="mt-0.5 text-sm break-words whitespace-pre-wrap text-ink">{note.body}</p>
              <p className="mt-1 text-[11px] text-muted">{formatTime(note.created_at)}</p>
            </li>
          ))}
        </ul>
        <div ref={listEndRef} />
      </div>

      <form
        className="border-t border-border px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {error ? (
          <p role="alert" className="mb-2 text-xs text-danger">
            {error}
          </p>
        ) : null}
        <label className="block">
          <span className="sr-only">Note for staff</span>
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            rows={2}
            maxLength={4000}
            placeholder="Write a note for the team"
            className="scroll-thin block w-full resize-none rounded-xl border border-border bg-bg px-3 py-2 text-sm text-ink placeholder:text-muted/70 focus:border-accent"
          />
        </label>
        <Button
          type="submit"
          size="sm"
          className="mt-2 w-full"
          loading={saving}
          disabled={draft.trim().length === 0}
        >
          Save note
        </Button>
      </form>
    </div>
  );
}

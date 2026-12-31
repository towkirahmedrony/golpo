import { useCallback, useState, type FormEvent } from 'react';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';
import { useToast } from '../../components/ui/Toast';
import { fetchStaffRoster } from '../chat/services/support';
import {
  addStaff,
  removeStaff,
  setStaffRole,
  staffErrorText,
} from './services/studio';
import { useStudio } from './StudioContext';
import {
  EmptyPanel,
  ErrorPanel,
  PanelSkeleton,
  StudioPage,
  useLoad,
} from './StudioBits';
import type { StaffRole } from '../../types/db';

const ROLE_LABELS: Record<StaffRole, string> = {
  admin: 'Admin',
  moderator: 'Moderator',
};

/** Who works in Studio, and what they may do. Admins only. */
export function StudioTeam() {
  const { userId, role } = useStudio();
  const { toast } = useToast();
  const { status, data, reload } = useLoad(fetchStaffRoster);

  const [email, setEmail] = useState('');
  const [newRole, setNewRole] = useState<StaffRole>('moderator');
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [removing, setRemoving] = useState<{ user_id: string; display_name: string } | null>(null);

  const submit = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (adding) return;
      setAdding(true);
      try {
        await addStaff(email, newRole);
        setEmail('');
        reload();
        toast('Studio access granted.');
      } catch (error) {
        toast(staffErrorText(error, 'That account could not be added.'), 'error');
      } finally {
        setAdding(false);
      }
    },
    [adding, email, newRole, reload, toast],
  );

  async function changeRole(memberId: string, next: StaffRole) {
    if (busyId) return;
    setBusyId(memberId);
    try {
      await setStaffRole(memberId, next);
      reload();
    } catch (error) {
      toast(staffErrorText(error, 'The role was not changed.'), 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function confirmRemove() {
    if (!removing) return;
    const target = removing;
    setRemoving(null);
    setBusyId(target.user_id);
    try {
      await removeStaff(target.user_id);
      reload();
      toast(`${target.display_name} no longer has Studio access.`);
    } catch (error) {
      toast(staffErrorText(error, 'That access was not removed.'), 'error');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <StudioPage>
      <div className="flex flex-col gap-5">
        <form
          onSubmit={submit}
          className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:flex-row sm:items-end"
        >
          <div className="flex-1">
            <Field
              label="Add staff by email"
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              hint="They need an account that has already confirmed its address."
            />
          </div>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-ink">Role</span>
            <select
              value={newRole}
              onChange={(event) => setNewRole(event.target.value as StaffRole)}
              className="h-11 rounded-xl border border-border bg-surface px-3 text-sm text-ink focus:border-accent"
            >
              <option value="moderator">Moderator</option>
              <option value="admin">Admin</option>
            </select>
          </label>
          <Button type="submit" loading={adding} className="sm:mb-6">
            Add staff
          </Button>
        </form>

        {status === 'loading' ? <PanelSkeleton rows={3} /> : null}

        {status === 'error' ? (
          <ErrorPanel message="The team could not be loaded." onRetry={reload} />
        ) : null}

        {status === 'ready' && data ? (
          data.length === 0 ? (
            <EmptyPanel>Nobody has Studio access yet.</EmptyPanel>
          ) : (
            <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
              {data.map((member) => {
                const isMe = member.user_id === userId;
                return (
                  <li
                    key={member.user_id}
                    className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
                  >
                    <Avatar name={member.display_name} path={member.avatar_path} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium text-ink">
                        {member.display_name}
                        {isMe ? <span className="ml-2 text-xs text-muted">You</span> : null}
                      </span>
                      <span className="text-xs text-muted">{ROLE_LABELS[member.role]}</span>
                    </span>

                    <label className="flex items-center gap-2 text-xs text-muted">
                      <span className="sr-only">Role for {member.display_name}</span>
                      <select
                        value={member.role}
                        disabled={busyId === member.user_id || isMe}
                        onChange={(event) =>
                          void changeRole(member.user_id, event.target.value as StaffRole)
                        }
                        className="h-9 rounded-full border border-border bg-bg px-3 text-xs text-ink focus:border-accent disabled:opacity-50"
                      >
                        <option value="moderator">Moderator</option>
                        <option value="admin">Admin</option>
                      </select>
                    </label>

                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={isMe || busyId === member.user_id}
                      onClick={() =>
                        setRemoving({ user_id: member.user_id, display_name: member.display_name })
                      }
                    >
                      Remove
                    </Button>
                  </li>
                );
              })}
            </ul>
          )
        ) : null}

        {role === 'admin' ? (
          <p className="text-xs text-muted">
            An admin manages the team, users and settings. A moderator works the inbox, assigns
            conversations to themselves and changes status.
          </p>
        ) : null}
      </div>

      <Modal
        open={removing !== null}
        title="Remove this person from Studio?"
        onClose={() => setRemoving(null)}
      >
        <p className="text-sm text-muted">
          {removing?.display_name} will lose access to the inbox straight away. Conversations
          assigned to them go back to unassigned.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={() => setRemoving(null)}>
            Keep access
          </Button>
          <Button variant="danger" size="sm" onClick={() => void confirmRemove()}>
            Remove access
          </Button>
        </div>
      </Modal>
    </StudioPage>
  );
}

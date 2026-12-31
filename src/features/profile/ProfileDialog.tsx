import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { LogOut, Monitor, Moon, Sun, Trash2, Upload } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { Avatar } from '../../components/ui/Avatar';
import { useToast } from '../../components/ui/Toast';
import { useTheme, type ThemeMode } from '../../hooks/useTheme';
import { supabase } from '../../lib/supabase';
import { cn } from '../../lib/cn';
import { newClientId } from '../../lib/uuid';
import { useAuth } from '../auth/AuthProvider';
import { validateDisplayName } from '../auth/errors';
import { forgetAvatar } from './useAvatarUrl';

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const AVATAR_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

const THEME_OPTIONS: { value: ThemeMode; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

export function ProfileDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profile, email, userId, refreshProfile, signOut } = useAuth();
  const { mode, setMode } = useTheme();
  const { toast } = useToast();

  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setDisplayName(profile?.display_name ?? '');
      setNameError(null);
    }
  }, [open, profile?.display_name]);

  async function saveName() {
    if (!supabase || !userId) return;
    const error = validateDisplayName(displayName);
    setNameError(error);
    if (error) return;

    setSaving(true);
    const { error: updateError } = await supabase
      .from('profiles')
      .update({ display_name: displayName.trim() })
      .eq('id', userId);
    setSaving(false);

    if (updateError) {
      toast('Your name could not be saved. Try again.', 'error');
      return;
    }
    await refreshProfile();
    toast('Name saved.');
  }

  async function replaceAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !supabase || !userId) return;

    const extension = AVATAR_TYPES[file.type];
    if (!extension) {
      toast('Use a PNG, JPEG or WebP image.', 'error');
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      toast('Keep the image under 2 MB.', 'error');
      return;
    }

    setUploading(true);
    const path = `${userId}/${newClientId()}.${extension}`;
    const { error: uploadError } = await supabase.storage.from('avatars').upload(path, file, {
      contentType: file.type,
      upsert: false,
    });

    if (uploadError) {
      setUploading(false);
      toast('The image could not be uploaded. Try again.', 'error');
      return;
    }

    const previousPath = profile?.avatar_path ?? null;
    const { error: updateError } = await supabase
      .from('profiles')
      .update({ avatar_path: path })
      .eq('id', userId);

    if (updateError) {
      setUploading(false);
      await supabase.storage.from('avatars').remove([path]);
      toast('The image could not be saved. Try again.', 'error');
      return;
    }

    if (previousPath) {
      forgetAvatar(previousPath);
      await supabase.storage.from('avatars').remove([previousPath]);
    }

    await refreshProfile();
    setUploading(false);
    toast('Photo updated.');
  }

  async function removeAvatar() {
    if (!supabase || !userId || !profile?.avatar_path) return;
    const path = profile.avatar_path;

    setUploading(true);
    const { error } = await supabase.from('profiles').update({ avatar_path: null }).eq('id', userId);
    if (!error) {
      forgetAvatar(path);
      await supabase.storage.from('avatars').remove([path]);
    }
    await refreshProfile();
    setUploading(false);
    toast(error ? 'The photo could not be removed.' : 'Photo removed.', error ? 'error' : 'info');
  }

  return (
    <Modal open={open} title="Your profile" onClose={onClose}>
      <div className="flex flex-col gap-6">
        <div className="flex items-center gap-4">
          <Avatar
            name={profile?.display_name ?? '?'}
            path={profile?.avatar_path ?? null}
            size="xl"
          />
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                loading={uploading}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={16} aria-hidden="true" />
                {profile?.avatar_path ? 'Change photo' : 'Add photo'}
              </Button>
              {profile?.avatar_path ? (
                <Button variant="ghost" size="sm" onClick={() => void removeAvatar()} disabled={uploading}>
                  <Trash2 size={16} aria-hidden="true" />
                  Remove
                </Button>
              ) : null}
            </div>
            <p className="text-sm text-muted">PNG, JPEG or WebP, up to 2 MB.</p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(event) => void replaceAvatar(event)}
            aria-label="Choose a profile photo"
          />
        </div>

        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void saveName();
          }}
        >
          <Field
            label="Display name"
            value={displayName}
            maxLength={40}
            onChange={(event) => setDisplayName(event.target.value)}
            error={nameError}
            hint="The name other people see in Golpo."
          />
          <div>
            <Button type="submit" loading={saving} size="sm">
              Save name
            </Button>
          </div>
        </form>

        <div className="flex flex-col gap-2 border-t border-border pt-5">
          <h3 className="text-sm font-medium text-ink">Appearance</h3>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Theme">
            {THEME_OPTIONS.map((option) => {
              const Icon = option.icon;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setMode(option.value)}
                  aria-pressed={mode === option.value}
                  className={cn(
                    'flex h-16 flex-col items-center justify-center gap-1.5 rounded-xl border text-sm transition-colors duration-150',
                    mode === option.value
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border text-muted hover:bg-surface-2 hover:text-ink',
                  )}
                >
                  <Icon size={18} aria-hidden="true" />
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-1 border-t border-border pt-5">
          <h3 className="text-sm font-medium text-ink">Account</h3>
          <p className="text-sm text-muted">{email ?? 'Signed in'}</p>
          {profile ? (
            <p className="text-sm text-muted">
              Joined{' '}
              {new Date(profile.created_at).toLocaleDateString(undefined, {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </p>
          ) : null}
          <div className="mt-3">
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                void signOut();
              }}
            >
              <LogOut size={16} aria-hidden="true" />
              Sign out
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

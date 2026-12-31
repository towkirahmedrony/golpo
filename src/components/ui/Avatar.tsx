import { cn } from '../../lib/cn';
import { useAvatarUrl } from '../../features/profile/useAvatarUrl';

const sizes = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
  xl: 'h-16 w-16 text-lg',
} as const;

type AvatarProps = {
  name: string;
  path?: string | null;
  size?: keyof typeof sizes;
  className?: string;
};

export function Avatar({ name, path, size = 'md', className }: AvatarProps) {
  const url = useAvatarUrl(path ?? null);
  const initial = name.trim().charAt(0).toUpperCase() || '?';

  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent-soft font-medium text-accent',
        sizes[size],
        className,
      )}
      aria-hidden="true"
    >
      {url ? (
        <img src={url} alt="" className="h-full w-full object-cover" />
      ) : (
        <span>{initial}</span>
      )}
    </span>
  );
}

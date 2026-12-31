import { requireSupabase } from '../../../lib/supabase';
import type { ConversationStatus, StaffRole } from '../../../types/db';

/** One row of `studio_overview()`: the counts the dashboard shows. */
export type StudioOverview = {
  total_conversations: number;
  open_conversations: number;
  pending_conversations: number;
  resolved_conversations: number;
  unassigned_conversations: number;
  total_users: number;
  staff_count: number;
  total_messages: number;
  user_messages: number;
  staff_messages: number;
  conversations_last_7_days: number;
  messages_last_7_days: number;
};

/** One row of `studio_analytics()`. An unanswered thread is counted, not averaged. */
export type StudioAnalytics = {
  conversations_last_30_days: number;
  messages_last_30_days: number;
  answered_conversations: number;
  unanswered_conversations: number;
  first_response_avg_seconds: number | null;
  first_response_median_seconds: number | null;
};

/** One row of `studio_staff_activity()`. */
export type StaffActivity = {
  user_id: string;
  display_name: string;
  role: StaffRole;
  messages_sent: number;
  notes_written: number;
  assigned_open: number;
  last_message_at: string | null;
};

/** One row of `studio_list_users()`. */
export type StudioUser = {
  user_id: string;
  display_name: string;
  avatar_path: string | null;
  created_at: string;
  conversation_id: string | null;
  status: ConversationStatus | null;
  assigned_staff_name: string | null;
  last_message_at: string | null;
  message_count: number;
};

export async function fetchStudioOverview(): Promise<StudioOverview> {
  const { data, error } = await requireSupabase().rpc('studio_overview');
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as StudioOverview | undefined;
  if (!row) throw new Error('The overview came back empty.');
  return row;
}

export async function fetchStudioAnalytics(): Promise<StudioAnalytics> {
  const { data, error } = await requireSupabase().rpc('studio_analytics');
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as StudioAnalytics | undefined;
  if (!row) throw new Error('The analytics came back empty.');
  return row;
}

export async function fetchStaffActivity(): Promise<StaffActivity[]> {
  const { data, error } = await requireSupabase().rpc('studio_staff_activity');
  if (error) throw error;
  return (data ?? []) as StaffActivity[];
}

export async function fetchStudioUsers(search: string): Promise<StudioUser[]> {
  const { data, error } = await requireSupabase().rpc('studio_list_users', {
    p_search: search.trim() === '' ? null : search.trim(),
  });
  if (error) throw error;
  return (data ?? []) as StudioUser[];
}

/** Add a staff member by the address of an account that has already signed up. */
export async function addStaff(email: string, role: StaffRole): Promise<void> {
  const { error } = await requireSupabase().rpc('studio_add_staff', {
    p_email: email.trim(),
    p_role: role,
  });
  if (error) throw error;
}

export async function setStaffRole(userId: string, role: StaffRole): Promise<void> {
  const { error } = await requireSupabase().rpc('studio_set_staff_role', {
    p_user_id: userId,
    p_role: role,
  });
  if (error) throw error;
}

export async function removeStaff(userId: string): Promise<void> {
  const { error } = await requireSupabase().rpc('studio_remove_staff', {
    p_user_id: userId,
  });
  if (error) throw error;
}

/** The database refuses with a short code; this is what the reader is told. */
export function staffErrorText(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (message.includes('no_confirmed_account')) {
    return 'No account with an address like that has signed up yet.';
  }
  if (message.includes('not_a_staff_member')) return 'That account is no longer on the team.';
  if (message.includes('last_admin')) return 'Golpo needs at least one admin.';
  if (message.includes('cannot_remove_yourself')) return 'You cannot remove your own access.';
  if (message.includes('not_admin')) return 'Only an admin can do that.';
  if (message.includes('unsupported_role')) return 'That role does not exist.';
  return fallback;
}

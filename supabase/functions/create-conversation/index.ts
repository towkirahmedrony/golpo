// Golpo — create-conversation
//
// Trusted entry point for starting a one-to-one conversation. The browser sends
// only the other participant's id; the caller's identity comes from the verified
// JWT. Conversation creation itself happens in the SECURITY DEFINER SQL function
// `get_or_create_direct_conversation`, which re-checks the participant and
// serialises concurrent requests.
//
// Deploy:  supabase functions deploy create-conversation
// Call:    POST /functions/v1/create-conversation  { "userId": "<uuid>" }
//          with the signed-in user's `Authorization: Bearer <access token>`.

import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return json({ error: 'method_not_allowed' }, 405);
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return json({ error: 'unauthorized' }, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!supabaseUrl || !supabaseAnonKey) {
    return json({ error: 'server_not_configured' }, 500);
  }

  // Acts as the calling user: RLS applies to every query made with this client.
  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: "Bearer " + authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return json({ error: 'unauthorized' }, 401);
  }

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  const otherUserId =
    typeof payload === 'object' && payload !== null && typeof (payload as { userId?: unknown }).userId === 'string'
      ? (payload as { userId: string }).userId
      : null;

  if (!otherUserId || !UUID_PATTERN.test(otherUserId)) {
    return json({ error: 'invalid_user_id' }, 400);
  }

  if (otherUserId === userData.user.id) {
    return json({ error: 'invalid_participant' }, 400);
  }

  const { data, error } = await supabase.rpc('get_or_create_direct_conversation', {
    p_other_user: otherUserId,
  });

  if (error) {
    const notFound = error.message?.includes('participant_not_found');
    return json({ error: notFound ? 'participant_not_found' : 'conversation_failed' }, notFound ? 404 : 400);
  }

  return json({ conversationId: data as string }, 200);
});

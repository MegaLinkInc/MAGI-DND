import { createClient } from 'npm:@supabase/supabase-js@2';
import { handleCors, jsonResponse } from '../_shared/cors.ts';

Deno.serve(async (req) => {
  const cors = handleCors(req);
  if (cors) return cors;

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return jsonResponse({ error: 'Missing Authorization header' }, 401);

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const client = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userError } = await client.auth.getUser();
    if (userError || !userData.user) return jsonResponse({ error: 'Unauthorized' }, 401);

    const body = (await req.json()) as {
      title?: string;
      description?: string;
      maxPlayers?: number;
    };

    const title = body.title?.trim() ?? '';
    if (title.length < 3 || title.length > 80) {
      return jsonResponse({ error: 'Title must be between 3 and 80 characters' }, 400);
    }

    const { data, error } = await client.rpc('create_campaign_tx', {
      p_title: title,
      p_description: body.description?.trim() ?? '',
      p_max_players: body.maxPlayers ?? 6,
    });

    if (error) return jsonResponse({ error: error.message }, 400);
    return jsonResponse(data, 201);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Internal error' }, 500);
  }
});

import { createClient } from 'npm:@supabase/supabase-js@2';
import { createAIProvider } from '../_shared/ai-provider.ts';
import { handleCors, jsonResponse } from '../_shared/cors.ts';

Deno.serve(async (req) => {
  const cors = handleCors(req);
  if (cors) return cors;

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return jsonResponse({ error: 'Missing Authorization header' }, 401);

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) return jsonResponse({ error: 'Unauthorized' }, 401);

    const body = (await req.json()) as { campaignId?: string };
    const campaignId = body.campaignId?.trim() ?? '';
    if (!campaignId) return jsonResponse({ error: 'campaignId is required' }, 400);

    const { data: membership } = await userClient
      .from('campaign_members')
      .select('status')
      .eq('campaign_id', campaignId)
      .eq('user_id', userData.user.id)
      .maybeSingle();

    if (!membership || membership.status === 'left') {
      return jsonResponse({ error: 'Forbidden' }, 403);
    }

    const [prevRes, eventsRes, settingsRes] = await Promise.all([
      adminClient
        .from('memory_summaries')
        .select('to_sequence, content')
        .eq('campaign_id', campaignId)
        .order('to_sequence', { ascending: false })
        .limit(1)
        .maybeSingle(),
      adminClient
        .from('campaign_events')
        .select('sequence_number, summary')
        .eq('campaign_id', campaignId)
        .eq('is_public', true)
        .order('sequence_number', { ascending: true })
        .limit(60),
      adminClient.from('campaign_settings').select('language, ai_provider').eq('campaign_id', campaignId).maybeSingle(),
    ]);

    const fromSeq = Number(prevRes.data?.to_sequence ?? 0);
    const newEvents = (eventsRes.data ?? []).filter((e) => e.sequence_number > fromSeq);
    if (newEvents.length === 0) {
      return jsonResponse({ summary: prevRes.data?.content ?? 'Aún no hay eventos registrados.' });
    }

    const ai = createAIProvider({
      AI_PROVIDER: Deno.env.get('AI_PROVIDER') ?? settingsRes.data?.ai_provider ?? 'gemini',
      GEMINI_API_KEY: Deno.env.get('GEMINI_API_KEY'),
      GEMINI_MODEL: Deno.env.get('GEMINI_MODEL'),
    });

    const language = settingsRes.data?.language === 'en' ? 'en' : 'es';
    const content = await ai.summarizeSession({
      events: newEvents.map((e) => ({ seq: e.sequence_number, summary: e.summary })),
      previousSummary: prevRes.data?.content ?? null,
      language,
    });

    const toSeq = newEvents[newEvents.length - 1]!.sequence_number;
    await adminClient.from('memory_summaries').insert({
      campaign_id: campaignId,
      summary_type: 'recap',
      from_sequence: fromSeq + 1,
      to_sequence: toSeq,
      content,
    });

    return jsonResponse({ summary: content, fromSequence: fromSeq + 1, toSequence: toSeq });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Internal error' }, 500);
  }
});

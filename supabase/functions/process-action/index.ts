import { createClient } from 'npm:@supabase/supabase-js@2';
import { createAIProvider } from '../_shared/ai-provider.ts';
import { handleCors, jsonResponse } from '../_shared/cors.ts';
import { orchestrateDungeonMasterTurn } from '../_shared/dm-orchestrator.ts';
import { applyCharacterDelta } from '../_shared/game-engine.ts';
import {
  buildBoundedContext,
  createInitialCampaignState,
  createSnapshotFromState,
  shouldCreateSnapshot,
} from '../_shared/memory-engine.ts';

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
    const userId = userData.user.id;

    const body = (await req.json()) as {
      campaignId?: string;
      characterId?: string | null;
      actionText?: string;
      idempotencyKey?: string;
    };

    const campaignId = body.campaignId?.trim() ?? '';
    const actionText = body.actionText?.trim() ?? '';
    const idempotencyKey = body.idempotencyKey?.trim() || crypto.randomUUID();

    if (!campaignId || actionText.length < 1 || actionText.length > 1500) {
      return jsonResponse({ error: 'Invalid campaignId or actionText' }, 400);
    }

    // Verify membership via user-scoped client (RLS enforced)
    const { data: membership } = await userClient
      .from('campaign_members')
      .select('role, status')
      .eq('campaign_id', campaignId)
      .eq('user_id', userId)
      .maybeSingle();

    if (!membership || membership.status === 'left') {
      return jsonResponse({ error: 'Forbidden: not a member of this campaign' }, 403);
    }

    const [allMembersRes, allCharsRes, settingsRes, stateRes, msgRes, evtRes, sumRes, entRes, secRes] =
      await Promise.all([
        adminClient
          .from('campaign_members')
          .select('user_id, role, status, absence_behavior')
          .eq('campaign_id', campaignId)
          .neq('status', 'left'),
        adminClient
          .from('characters')
          .select('id, owner_id, name, race, class_name, level, hp_current, hp_max, hp_temp, armor_class, xp, is_alive, conditions')
          .eq('campaign_id', campaignId),
        adminClient.from('campaign_settings').select('language, ai_provider').eq('campaign_id', campaignId).maybeSingle(),
        adminClient.from('campaign_state').select('*').eq('campaign_id', campaignId).maybeSingle(),
        adminClient
          .from('messages')
          .select('role, sender_id, character_id, content, created_at')
          .eq('campaign_id', campaignId)
          .order('created_at', { ascending: false })
          .limit(12),
        adminClient
          .from('campaign_events')
          .select('*')
          .eq('campaign_id', campaignId)
          .order('sequence_number', { ascending: false })
          .limit(10),
        adminClient
          .from('memory_summaries')
          .select('content')
          .eq('campaign_id', campaignId)
          .order('to_sequence', { ascending: false })
          .limit(1)
          .maybeSingle(),
        adminClient.from('world_entities').select('*').eq('campaign_id', campaignId).limit(30),
        adminClient.from('campaign_secrets').select('*').eq('campaign_id', campaignId).is('revealed_at', null).limit(10),
      ]);

    const memberIds = Array.from(
      new Set([
        userId,
        ...(allMembersRes.data ?? []).map((m) => m.user_id),
        ...(allCharsRes.data ?? []).map((c) => c.owner_id),
      ]),
    );

    const { data: profilesData } = await adminClient
      .from('profiles')
      .select('id, display_name')
      .in('id', memberIds);

    const profileNameById = new Map<string, string>();
    for (const p of profilesData ?? []) {
      profileNameById.set(p.id, p.display_name);
    }

    const characterById = new Map<string, NonNullable<typeof allCharsRes.data>[number]>();
    for (const c of allCharsRes.data ?? []) {
      characterById.set(c.id, c);
    }

    const memberByUserId = new Map<string, NonNullable<typeof allMembersRes.data>[number]>();
    for (const m of allMembersRes.data ?? []) {
      memberByUserId.set(m.user_id, m);
    }

    const partyMembers = (allCharsRes.data ?? []).map((c) => ({
      userName: profileNameById.get(c.owner_id) ?? 'Jugador',
      characterName: c.name,
      race: c.race,
      className: c.class_name,
      level: c.level,
      hp: `${c.hp_current}/${c.hp_max}`,
      ac: c.armor_class,
      status: !c.is_alive
        ? 'caído'
        : c.hp_current <= 0
          ? 'inconsciente'
          : memberByUserId.get(c.owner_id)?.status === 'absent'
            ? `ausente (${memberByUserId.get(c.owner_id)?.absence_behavior ?? 'defensive'})`
            : 'activo',
    }));

    // Include players who joined the campaign without creating a character yet.
    const usersWithChars = new Set((allCharsRes.data ?? []).map((c) => c.owner_id));
    for (const m of allMembersRes.data ?? []) {
      if (!usersWithChars.has(m.user_id)) {
        partyMembers.push({
          userName: profileNameById.get(m.user_id) ?? 'Aventurero',
          characterName: null,
          status: m.status,
        });
      }
    }

    const actingUserName = profileNameById.get(userId) ?? 'Aventurero';
    const ownChar = (allCharsRes.data ?? []).find((c) => c.owner_id === userId);
    let actingChar = body.characterId ? characterById.get(body.characterId) : ownChar;
    if (body.characterId && actingChar && actingChar.owner_id !== userId) {
      return jsonResponse({ error: 'Forbidden: cannot act as another player\'s character' }, 403);
    }
    if (!actingChar) {
      actingChar = ownChar;
    }
    const effectiveCharacterId = actingChar?.id ?? null;
    const playerName = actingChar ? actingChar.name : actingUserName;
    const characterSummary = actingChar
      ? `${actingChar.name} (jugador: ${actingUserName}), ${actingChar.race} ${actingChar.class_name} Nv.${actingChar.level}, HP ${actingChar.hp_current}/${actingChar.hp_max}, CA ${actingChar.armor_class}`
      : `${actingUserName} (sin personaje asignado)`;
    const language = settingsRes.data?.language === 'en' ? 'en' : 'es';

    const state = stateRes.data ?? createInitialCampaignState(campaignId);

    // Save player message first with pending status
    const { data: playerMsg, error: playerMsgErr } = await adminClient
      .from('messages')
      .insert({
        campaign_id: campaignId,
        sender_id: userId,
        character_id: effectiveCharacterId,
        role: 'player',
        content: actionText,
        status: 'pending',
        idempotency_key: `player:${idempotencyKey}`,
      })
      .select('id')
      .single();

    if (playerMsgErr) {
      return jsonResponse({ error: playerMsgErr.message }, 409);
    }

    const ai = createAIProvider({
      AI_PROVIDER: Deno.env.get('AI_PROVIDER') ?? settingsRes.data?.ai_provider ?? 'gemini',
      GEMINI_API_KEY: Deno.env.get('GEMINI_API_KEY'),
      GEMINI_MODEL: Deno.env.get('GEMINI_MODEL'),
    });

    const context = buildBoundedContext({
      state,
      partyMembers,
      recentMessages: (msgRes.data ?? []).reverse().map((m) => {
        if (m.role === 'dm') {
          return { role: m.role, author: 'Dungeon Master', content: m.content, created_at: m.created_at };
        }
        if (m.role === 'system' || m.role === 'dice' || m.role === 'event') {
          return { role: m.role, author: 'Sistema', content: m.content, created_at: m.created_at };
        }
        const rawChar = m.character_id ? characterById.get(m.character_id) : undefined;
        const msgChar =
          rawChar && (!m.sender_id || rawChar.owner_id === m.sender_id) ? rawChar : undefined;
        const msgUser = m.sender_id ? profileNameById.get(m.sender_id) ?? 'Jugador' : 'Jugador';
        const author = msgChar
          ? `${msgChar.name} (${msgChar.class_name}, jugador: ${msgUser})`
          : msgUser;
        return { role: m.role, author, content: m.content, created_at: m.created_at };
      }),
      recentEvents: evtRes.data ?? [],
      latestSummary: sumRes.data?.content ?? null,
      entities: entRes.data ?? [],
      secrets: secRes.data ?? [],
      playerActionText: actionText,
      includeSecrets: true,
    });

    const characterByName = new Map<string, NonNullable<typeof allCharsRes.data>[number]>();
    for (const c of allCharsRes.data ?? []) {
      characterByName.set(c.name.trim().toLowerCase(), c);
    }

    const { resolution, appliedChanges, narration } = await orchestrateDungeonMasterTurn({
      ai,
      context,
      playerName,
      characterSummary,
      actionText,
      language,
      applyCharacterUpdates: async (res) => {
        const summaries: string[] = [];
        for (const update of res.characterUpdates) {
          const target = characterByName.get(update.characterName.trim().toLowerCase());
          if (!target) continue;

          const applied = applyCharacterDelta(
            {
              id: target.id,
              name: target.name,
              hp_current: target.hp_current,
              hp_max: target.hp_max,
              hp_temp: target.hp_temp ?? 0,
              xp: target.xp ?? 0,
              is_alive: target.is_alive,
              conditions: Array.isArray(target.conditions) ? target.conditions.map(String) : [],
            },
            update,
          );

          await adminClient
            .from('characters')
            .update({
              hp_current: applied.hpCurrent,
              hp_temp: applied.hpTemp,
              xp: applied.xp,
              conditions: applied.conditions,
            })
            .eq('id', target.id)
            .eq('campaign_id', campaignId);

          // Update cached object so subsequent deltas for the same character stack cleanly.
          target.hp_current = applied.hpCurrent;
          target.hp_temp = applied.hpTemp;
          target.xp = applied.xp;
          target.conditions = applied.conditions;

          for (const item of applied.addItems) {
            const { data: existingItem } = await adminClient
              .from('character_inventory')
              .select('id, quantity')
              .eq('character_id', target.id)
              .ilike('item_name', item.name)
              .maybeSingle();

            if (existingItem) {
              await adminClient
                .from('character_inventory')
                .update({ quantity: existingItem.quantity + item.quantity })
                .eq('id', existingItem.id);
            } else {
              await adminClient.from('character_inventory').insert({
                character_id: target.id,
                item_name: item.name,
                quantity: item.quantity,
                description: item.description ?? '',
              });
            }
          }

          for (const item of applied.removeItems) {
            const { data: existingItem } = await adminClient
              .from('character_inventory')
              .select('id, quantity')
              .eq('character_id', target.id)
              .ilike('item_name', item.name)
              .maybeSingle();

            if (existingItem) {
              const nextQty = existingItem.quantity - item.quantity;
              if (nextQty <= 0) {
                await adminClient.from('character_inventory').delete().eq('id', existingItem.id);
              } else {
                await adminClient
                  .from('character_inventory')
                  .update({ quantity: nextQty })
                  .eq('id', existingItem.id);
              }
            }
          }

          summaries.push(applied.summary);
        }
        return summaries;
      },
    });

    // Commit atomically using optimistic locking & idempotency check
    const { data: commitData, error: commitError } = await adminClient.rpc('commit_dm_turn_tx', {
      p_campaign_id: campaignId,
      p_expected_version: state.version,
      p_idempotency_key: `dm:${idempotencyKey}`,
      p_event_type: resolution.eventType,
      p_event_payload: {
        ...resolution.eventPayload,
        ...(appliedChanges.length > 0 ? { appliedChanges } : {}),
      },
      p_event_summary:
        appliedChanges.length > 0
          ? `${resolution.eventSummary} (${appliedChanges.join(' | ')})`
          : resolution.eventSummary,
      p_dm_message: narration,
      p_new_location: resolution.newLocation,
      p_actor_user_id: userId,
      p_actor_character_id: body.characterId ?? null,
      p_source_message_id: playerMsg.id,
    });

    if (commitError) {
      return jsonResponse({ error: commitError.message }, 409);
    }

    // Emit a visible system message whenever character HP/XP/conditions/inventory change.
    if (appliedChanges.length > 0) {
      await adminClient.from('messages').insert({
        campaign_id: campaignId,
        role: 'system',
        content: appliedChanges.join('\n'),
        status: 'processed',
        idempotency_key: `sys:${idempotencyKey}`,
      });
    }

    // Record public/secret dice roll if generated
    if (resolution.rollResult) {
      await adminClient.from('dice_rolls').insert({
        campaign_id: campaignId,
        message_id: commitData.dm_message_id,
        character_id: body.characterId ?? null,
        requested_by: userId,
        die_type: resolution.rollResult.die,
        count: resolution.rollResult.count,
        modifier: resolution.rollResult.modifier,
        rolls: resolution.rollResult.rolls,
        total: resolution.rollResult.total,
        dc: resolution.rollResult.dc,
        check_type: resolution.rollResult.checkType,
        outcome: resolution.rollResult.outcome,
        is_secret: resolution.rollResult.isSecret,
      });
    }

    // Periodic snapshot
    const newSeq = Number(commitData.sequence_number ?? 0);
    if (shouldCreateSnapshot(newSeq, Math.floor((newSeq - 1) / 10) * 10, 10)) {
      const snapshot = createSnapshotFromState({
        ...state,
        version: Number(commitData.new_version ?? state.version + 1),
        last_event_sequence: newSeq,
        current_location: resolution.newLocation ?? state.current_location,
      });
      await adminClient.from('campaign_snapshots').insert({
        campaign_id: campaignId,
        state_version: snapshot.state_version,
        last_event_sequence: snapshot.last_event_sequence,
        state_data: snapshot.state_data,
      });
    }

    return jsonResponse({
      ok: true,
      commit: commitData,
      appliedChanges,
      roll: resolution.rollResult && !resolution.rollResult.isSecret ? resolution.rollResult : null,
      narration,
    });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Internal error' }, 500);
  }
});

import type { BoundedDmContext } from './memory-engine.ts';
import type { ProposedAiIntent } from './game-engine.ts';
import type { RollResult } from './dice-service.ts';

export interface AIProvider {
  readonly name: string;
  interpretAction(input: {
    context: BoundedDmContext;
    playerName: string;
    characterSummary: string;
    actionText: string;
  }): Promise<ProposedAiIntent>;
  narrateOutcome(input: {
    context: BoundedDmContext;
    playerName: string;
    actionText: string;
    eventSummary: string;
    rollResult: RollResult | null;
    appliedChanges?: string[];
    language: 'es' | 'en';
  }): Promise<string>;
  summarizeSession(input: {
    events: Array<{ seq: number; summary: string }>;
    previousSummary: string | null;
    language: 'es' | 'en';
  }): Promise<string>;
}

interface GeminiResponse {
  candidates?: Array<{
    finishReason?: string;
    content?: {
      parts?: Array<{ text?: string; thought?: boolean }>;
    };
  }>;
}

export class GeminiProvider implements AIProvider {
  readonly name = 'gemini';
  private readonly apiKey: string;
  private readonly model: string;

  constructor(apiKey: string, model = 'gemini-3.5-flash-lite') {
    this.apiKey = apiKey;
    this.model = model;
  }

  private async generate(prompt: string, jsonMode = false): Promise<string> {
    const endpoint =
      `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
    const body = JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: jsonMode ? 0.2 : 0.75,
        maxOutputTokens: jsonMode ? 2048 : 4096,
        ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
      },
    });

    const retryable = new Set([429, 500, 502, 503, 504]);
    const backoffs = [0, 700, 1500];
    let lastError = 'Gemini API error';

    for (let attempt = 0; attempt < backoffs.length; attempt++) {
      const waitMs = backoffs[attempt] ?? 0;
      if (waitMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });

      if (response.ok) {
        const data = (await response.json()) as GeminiResponse;
        const parts = data.candidates?.[0]?.content?.parts ?? [];
        const text = parts
          .filter((p) => !p.thought && typeof p.text === 'string')
          .map((p) => p.text ?? '')
          .join('');
        if (!text.trim()) {
          throw new Error('Gemini returned an empty response.');
        }
        return jsonMode ? text.trim() : text.replace(/\\n/g, '\n').trim();
      }

      const errorText = await response.text();
      lastError = `Gemini API error (${response.status}): ${errorText.slice(0, 240)}`;
      if (!retryable.has(response.status)) {
        break;
      }
    }

    throw new Error(lastError);
  }

  async interpretAction(input: {
    context: BoundedDmContext;
    playerName: string;
    characterSummary: string;
    actionText: string;
  }): Promise<ProposedAiIntent> {
    const prompt = [
      'Eres el motor de interpretación de reglas D&D 5e de "The Last Tavern".',
      'Analiza la acción del jugador y devuelve SOLO JSON válido con esta estructura:',
      '{"intent":"narrative|skill_check|attack|saving_throw|movement|rest","summary":"resumen breve","requiresRoll":boolean,"roll":{"die":"d4|d6|d8|d10|d12|d20|d100","count":1,"modifier":0,"dc":12,"mode":"normal|advantage|disadvantage","checkType":"string","isSecret":false},"proposedLocation":null,"characterUpdates":[{"characterName":"nombre exacto en partyMembers","hpDelta":0,"xpDelta":0,"addConditions":[],"removeConditions":[],"addItems":[{"name":"objeto","quantity":1}],"removeItems":[]}]}',
      'REGLAS:',
      '- Si un enemigo golpea, hay una trampa, veneno, curación, descanso o el personaje obtiene/usa un objeto o XP, propón el delta en `characterUpdates`.',
      '- `hpDelta` es negativo para daño (ej: -4) y positivo para curación (ej: +6). Nunca sobrescribas HP directamente.',
      '- Usa los nombres EXACTOS de `partyMembers`. Si no hay cambios de ficha, deja `"characterUpdates": []`.',
      '- NO inventes el resultado del dado.',
      `Contexto: ${JSON.stringify(input.context)}`,
      `Jugador: ${input.playerName} (${input.characterSummary})`,
      `Acción: ${input.actionText}`,
    ].join('\n');

    const raw = await this.generate(prompt, true);
    const cleaned = raw.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
    return JSON.parse(cleaned) as ProposedAiIntent;
  }

  async narrateOutcome(input: {
    context: BoundedDmContext;
    playerName: string;
    actionText: string;
    eventSummary: string;
    rollResult: RollResult | null;
    appliedChanges?: string[];
    language: 'es' | 'en';
  }): Promise<string> {
    const langInstruction =
      input.language === 'es'
        ? 'Narra en español con tono dark fantasy atmosférico, conciso (2-4 párrafos cortos).'
        : 'Narrate in English with an atmospheric dark fantasy tone, concise (2-4 short paragraphs).';

    const rollLine = input.rollResult
      ? `Tirada CONFIRMADA por backend (no la cambies): ${input.rollResult.checkType} ${input.rollResult.count}${input.rollResult.die} + ${input.rollResult.modifier} = ${input.rollResult.total} (${input.rollResult.outcome}${input.rollResult.dc !== null ? ` vs DC ${input.rollResult.dc}` : ''}).`
      : 'No se requirió tirada de dados.';

    const changesLine =
      input.appliedChanges && input.appliedChanges.length > 0
        ? `Cambios CONFIRMADOS en fichas (ya aplicados en base de datos, respétalos): ${input.appliedChanges.join(' | ')}.`
        : 'Sin cambios numéricos en las fichas en este turno.';

    const prompt = [
      'Eres el Dungeon Master de "The Last Tavern" (D&D 5e).',
      langInstruction,
      'IMPORTANTE — MULTIJUGADOR:',
      '- Revisa `partyMembers` y el campo `author` de cada mensaje en `recentMessages`.',
      '- NUNCA confundas la historia, acciones o diálogos de un personaje con los de otro.',
      '- Escribe los nombres de los personajes EXACTAMENTE como aparecen en `partyMembers` (sin cambiar letras).',
      '- Responde enfocándote en quien ejecuta la acción actual (`Acción actual de ...`), teniendo en cuenta la presencia de los demás personajes en la escena.',
      'Respeta estrictamente el estado actual y la tirada confirmada. NO reveles secretos privados del DM a menos que el evento lo justifique narrativamente como pista sutil.',
      `Contexto: ${JSON.stringify(input.context)}`,
      `Acción actual de ${input.playerName}: ${input.actionText}`,
      `Evento validado: ${input.eventSummary}`,
      rollLine,
      changesLine,
      'Termina con una pregunta breve o gancho para que los jugadores decidan qué hacer.',
    ].join('\n');

    return this.generate(prompt, false);
  }

  async summarizeSession(input: {
    events: Array<{ seq: number; summary: string }>;
    previousSummary: string | null;
    language: 'es' | 'en';
  }): Promise<string> {
    const prompt = [
      input.language === 'es'
        ? 'Genera un resumen conciso y fiel en español de los eventos ocurridos para jugadores que regresan a la campaña:'
        : 'Generate a concise, accurate summary in English of the events for returning players:',
      input.previousSummary ? `Resumen anterior: ${input.previousSummary}` : '',
      `Eventos: ${JSON.stringify(input.events)}`,
    ]
      .filter(Boolean)
      .join('\n');

    return this.generate(prompt, false);
  }
}

export function createAIProvider(env: {
  AI_PROVIDER?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
}): AIProvider {
  const provider = (env.AI_PROVIDER ?? 'gemini').toLowerCase();
  if (provider === 'gemini') {
    if (!env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY secret is not configured in Supabase Edge Functions.');
    }
    return new GeminiProvider(env.GEMINI_API_KEY, env.GEMINI_MODEL || 'gemini-3.5-flash-lite');
  }
  throw new Error(`Unsupported AI_PROVIDER: ${provider}`);
}

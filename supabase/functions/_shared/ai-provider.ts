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
      '=== ÁRBITRO DE REGLAS D&D 5e — THE LAST TAVERN ===',
      'Eres el árbitro mecánico estricto de una mesa de Dungeons & Dragons 5ª Edición (SRD 5e).',
      'Tu trabajo es traducir la acción del jugador en una resolución mecánica justa, fiel al contexto y SIN inventar tiradas de dados.',
      '',
      'Devuelve ÚNICAMENTE JSON válido con esta estructura exacta (sin texto extra, sin markdown):',
      '{"intent":"narrative|skill_check|attack|saving_throw|movement|rest","summary":"resumen breve y objetivo en español","requiresRoll":boolean,"roll":{"die":"d4|d6|d8|d10|d12|d20|d100","count":1,"modifier":0,"dc":12,"mode":"normal|advantage|disadvantage","checkType":"Habilidad o Salvación 5e","isSecret":false},"proposedLocation":null,"characterUpdates":[{"characterName":"nombre EXACTO en partyMembers","hpDelta":0,"xpDelta":0,"addConditions":[],"removeConditions":[],"addItems":[{"name":"Nombre del objeto","quantity":1,"description":"efecto o detalle breve"}],"removeItems":[{"name":"Nombre exacto","quantity":1}]}]}',
      '',
      'CRITERIOS D&D 5e:',
      '1. TIRADAS (DC estándar 5e): Muy fácil 5, Fácil 10, Moderada 15, Difícil 20, Muy difícil 25. Usa `advantage` o `disadvantage` cuando la ficción lo justifique (ej. flanqueo, oscuridad, envenenado). Solo pide tirada si hay riesgo real o incertidumbre; para roleo puro usa `requiresRoll: false`.',
      '2. AUTORIDAD TOTAL SOBRE FICHAS (`characterUpdates`): Los jugadores NO pueden editar sus stats ni su inventario. TÚ eres el único que los modifica según la historia:',
      '   - Daño (golpe enemigo, trampa, veneno, caída): `hpDelta` NEGATIVO proporcional al nivel y amenaza (ej. nivel 1: golpe ligero -2 a -4, golpe fuerte -5 a -8).',
      '   - Curación (poción, descanso corto/largo, hechizo): `hpDelta` POSITIVO.',
      '   - Equipo e inventario: si encuentran botín, compran, roban, reciben equipo o usan/consumen un objeto (poción, antorcha, ración, ganzúa), usa `addItems` o `removeItems` con nombres claros en español.',
      '   - Condiciones 5e: `addConditions` / `removeConditions` (`envenenado`, `derribado`, `asustado`, `cegado`, `atrapado`, `inconsciente`, `aturdido`, `inmovilizado`, etc.).',
      '   - Experiencia: otorga `xpDelta` justo al superar combates, trampas o hitos narrativos (ej. nivel 1: 25-100 XP).',
      '3. MULTIJUGADOR E INTEGRIDAD:',
      '   - Usa los nombres EXACTOS de `partyMembers` (no cambies ni una letra).',
      '   - NUNCA atribuyas el daño, botín o acciones de un personaje a otro.',
      '   - NO inventes el resultado del dado. Si no hay cambios numéricos o de inventario, deja `"characterUpdates": []`.',
      '   - Para `movement`, solo llena `proposedLocation` si el personaje realmente intenta desplazarse a otro lugar o sala.',
      '',
      `Contexto de campaña: ${JSON.stringify(input.context)}`,
      `Personaje activo: ${input.playerName} (${input.characterSummary})`,
      `Acción declarada: ${input.actionText}`,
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
        ? 'Escribe en español natural y evocador, como un Dungeon Master veterano de D&D 5e dirigiendo una mesa de dark fantasy a la luz de las velas.'
        : 'Write in natural, evocative English like a veteran D&D 5e Dungeon Master running a candlelit dark fantasy table.';

    const rollLine = input.rollResult
      ? `TIRADA CONFIRMADA POR EL SERVIDOR (INMUTABLE): ${input.rollResult.checkType} ${input.rollResult.count}${input.rollResult.die} ${input.rollResult.modifier >= 0 ? '+' : ''}${input.rollResult.modifier} = ${input.rollResult.total} → ${input.rollResult.outcome}${input.rollResult.dc !== null ? ` (DC ${input.rollResult.dc})` : ''}.`
      : 'No se requirió tirada de dados en esta acción.';

    const changesLine =
      input.appliedChanges && input.appliedChanges.length > 0
        ? `CAMBIOS CONFIRMADOS EN FICHAS (YA APLICADOS EN POSTGRESQL — refléjalos con fidelidad en la escena): ${input.appliedChanges.join(' | ')}.`
        : 'Sin cambios numéricos ni de inventario confirmados en este turno.';

    const prompt = [
      '=== DUNGEON MASTER — THE LAST TAVERN (D&D 5e) ===',
      langInstruction,
      '',
      'ESTILO Y VOZ NARRATIVA:',
      '- Inmersivo, cinematográfico y táctil: combina detalles sensoriales (luz de velas, olor a madera húmeda y humo, crujidos, metal, temperatura, silencio) con tensión real.',
      '- Muestra consecuencias claras y tangibles: el peligro pesa, el humor de los jugadores tiene reacciones vivas en el mundo, los NPCs hablan con personalidad propia entre comillas («...») o cursivas.',
      '- Ritmo ágil: 2 a 4 párrafos cortos separados por una línea en blanco real. Nada de relleno ni resúmenes robóticos.',
      '- Usa **negritas** con moderación para resaltar nombres de personajes, criaturas u objetos clave, y *cursivas* para susurros, sonidos o énfasis atmosférico.',
      '- NUNCA rompas la cuarta pared hablando como una IA, ni menciones "JSON", "base de datos" o "backend".',
      '',
      'REGLAS ESTRICTAS DE MESA:',
      '- Respeta el resultado EXACTO de la tirada confirmada: si fue `critical_failure` hazlo memorable y con complicación real; si fue `critical_success` dale un momento heroico.',
      '- Respeta los `CAMBIOS CONFIRMADOS EN FICHAS`: si alguien perdió HP, describe la herida o el golpe; si obtuvo o perdió un objeto, intégralo en la narración; si ganó un estado, describe cómo se siente.',
      '- MULTIJUGADOR: Revisa `partyMembers` y el `author` de cada mensaje en `recentMessages`. NUNCA mezcles el trasfondo, las acciones ni los objetos de un personaje con los de otro. Escribe TODOS los nombres de personajes EXACTAMENTE como aparecen en `partyMembers`.',
      '- Enfocáte en la acción actual de quien actúa, integrando de forma orgánica la presencia y reacciones de sus compañeros presentes.',
      '- Secretos privados (`dmPrivateSecrets`): son SOLO para guiarte a ti. Nunca los reveles de golpe; siembra pistas sutiles cuando encajen.',
      '- NUNCA controles las decisiones internas ni fuerces diálogos importantes de los personajes de los jugadores.',
      '- Cierra SIEMPRE con un gancho breve y concreto que invite a decidir el siguiente paso (ej. una pregunta tensa o una amenaza inmediata).',
      '',
      `Contexto: ${JSON.stringify(input.context)}`,
      `Acción actual de ${input.playerName}: ${input.actionText}`,
      `Evento validado: ${input.eventSummary}`,
      rollLine,
      changesLine,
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
        ? 'Actúa como el cronista de "The Last Tavern". Redacta una crónica breve y atmosférica en español ("En sesiones anteriores...") que resuma con total fidelidad los hechos, combates, hallazgos, heridas y decisiones clave para los aventureros que regresan:'
        : 'Act as the chronicler of "The Last Tavern". Write a brief, atmospheric recap in English ("Previously...") accurately summarizing key events, battles, loot, wounds, and choices for returning adventurers:',
      input.previousSummary ? `Crónica previa: ${input.previousSummary}` : '',
      `Eventos confirmados: ${JSON.stringify(input.events)}`,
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

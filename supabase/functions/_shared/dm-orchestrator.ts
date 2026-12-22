import type { AIProvider } from './ai-provider.ts';
import { resolveIntent, sanitizeProposedIntent, type ValidatedGameResolution } from './game-engine.ts';
import type { BoundedDmContext } from './memory-engine.ts';

export interface OrchestrateTurnInput {
  ai: AIProvider;
  context: BoundedDmContext;
  playerName: string;
  characterSummary: string;
  actionText: string;
  language: 'es' | 'en';
}

export interface OrchestrateTurnOutput {
  resolution: ValidatedGameResolution;
  narration: string;
}

/**
 * Separates intent interpretation, backend rule/dice validation, and narrative generation.
 */
export async function orchestrateDungeonMasterTurn(
  input: OrchestrateTurnInput,
): Promise<OrchestrateTurnOutput> {
  const rawProposed = await input.ai.interpretAction({
    context: input.context,
    playerName: input.playerName,
    characterSummary: input.characterSummary,
    actionText: input.actionText,
  });

  const proposed = sanitizeProposedIntent(rawProposed);
  const resolution = resolveIntent(proposed);

  const narration = await input.ai.narrateOutcome({
    context: input.context,
    playerName: input.playerName,
    actionText: input.actionText,
    eventSummary: resolution.eventSummary,
    rollResult: resolution.rollResult,
    language: input.language,
  });

  return {
    resolution,
    narration,
  };
}

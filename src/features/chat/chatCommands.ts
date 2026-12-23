export interface ParsedChatInput {
  mode: 'dm' | 'group';
  content: string;
  isIncompleteCommand: boolean;
}

/**
 * Splits chat input between group chat (default) and Dungeon Master actions (`/dm <acción>`).
 */
export function parseChatCommand(rawInput: string): ParsedChatInput {
  const trimmed = rawInput.trim();
  if (/^\/dm(?:\s|$)/i.test(trimmed)) {
    const action = trimmed.replace(/^\/dm\s*/i, '').trim();
    return {
      mode: 'dm',
      content: action,
      isIncompleteCommand: action.length === 0,
    };
  }

  return {
    mode: 'group',
    content: trimmed,
    isIncompleteCommand: false,
  };
}

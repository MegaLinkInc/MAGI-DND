import { describe, expect, it } from 'vitest';
import { parseChatCommand } from '@/features/chat/chatCommands';

describe('parseChatCommand', () => {
  it('routes regular messages to group chat without invoking the DM', () => {
    expect(parseChatCommand('Hola a todos, ¿qué compramos?')).toEqual({
      mode: 'group',
      content: 'Hola a todos, ¿qué compramos?',
      isIncompleteCommand: false,
    });
  });

  it('routes /dm <action> (case-insensitive) to the Dungeon Master', () => {
    expect(parseChatCommand('/dm abro el cofre con mi ganzúa')).toEqual({
      mode: 'dm',
      content: 'abro el cofre con mi ganzúa',
      isIncompleteCommand: false,
    });
    expect(parseChatCommand('  /DM   Saludo a Zemikiel ')).toEqual({
      mode: 'dm',
      content: 'Saludo a Zemikiel',
      isIncompleteCommand: false,
    });
  });

  it('flags bare /dm as incomplete so the user is prompted to add an action', () => {
    expect(parseChatCommand('/dm')).toEqual({
      mode: 'dm',
      content: '',
      isIncompleteCommand: true,
    });
    expect(parseChatCommand('/dm   ')).toEqual({
      mode: 'dm',
      content: '',
      isIncompleteCommand: true,
    });
  });

  it('does not falsely match words starting with /dmb or similar', () => {
    expect(parseChatCommand('/dmbro').mode).toBe('group');
  });
});

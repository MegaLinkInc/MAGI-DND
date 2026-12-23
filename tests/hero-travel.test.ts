import { describe, expect, it } from 'vitest';
import { getHeroLockStatus } from '@/services/repositories/heroes';

describe('getHeroLockStatus', () => {
  it('marks a character with no campaign as free in the tavern', () => {
    const status = getHeroLockStatus({ name: 'Ulises', campaign_id: null }, []);
    expect(status.isLocked).toBe(false);
    expect(status.reason).toContain('libre en la taberna');
  });

  it('locks a character inside lobby, active, or paused campaigns', () => {
    for (const st of ['lobby', 'active', 'paused'] as const) {
      const status = getHeroLockStatus(
        { name: 'Zemikiel', campaign_id: 'c1' },
        [{ id: 'c1', title: 'Cripta Oscura', status: st }],
      );
      expect(status.isLocked).toBe(true);
      expect(status.campaignTitle).toBe('Cripta Oscura');
      expect(status.reason).toContain('atrapado');
    }
  });

  it('frees a character once its campaign is archived (finalizada)', () => {
    const status = getHeroLockStatus(
      { name: 'Zemikiel', campaign_id: 'c1' },
      [{ id: 'c1', title: 'Cripta Oscura', status: 'archived' }],
    );
    expect(status.isLocked).toBe(false);
    expect(status.reason).toContain('puede viajar');
  });
});

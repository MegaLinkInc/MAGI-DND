export type AppRoute =
  | { name: 'landing' }
  | { name: 'auth' }
  | { name: 'campaigns' }
  | { name: 'campaign'; campaignId: string }
  | { name: 'status' };

const ROUTE_PATHS: Record<Exclude<AppRoute['name'], 'campaign'>, string> = {
  landing: '#/',
  auth: '#/auth',
  campaigns: '#/campaigns',
  status: '#/status',
};

export function parseHashRoute(hash: string): AppRoute {
  const normalized = hash.replace(/^#/, '').split('?')[0]?.trim() || '/';

  if (normalized.startsWith('/campaign/')) {
    const campaignId = normalized.slice('/campaign/'.length).trim();
    if (campaignId) {
      return { name: 'campaign', campaignId };
    }
  }

  switch (normalized) {
    case '/auth':
      return { name: 'auth' };
    case '/campaigns':
      return { name: 'campaigns' };
    case '/status':
      return { name: 'status' };
    case '/':
    default:
      return { name: 'landing' };
  }
}

export function getRouteHash(name: Exclude<AppRoute['name'], 'campaign'>): string {
  return ROUTE_PATHS[name];
}

export function getCampaignRouteHash(campaignId: string): string {
  return `#/campaign/${encodeURIComponent(campaignId)}`;
}

export function navigateToCampaign(campaignId: string): void {
  if (typeof window !== 'undefined') {
    window.location.hash = getCampaignRouteHash(campaignId);
  }
}

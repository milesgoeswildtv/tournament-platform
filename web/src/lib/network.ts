// These destinations are owned by CrashØut Network. The existing Worker
// remains the sole entry point for the arcade's registered sign-in flow.
const origin = 'https://crashout-network.pages.dev';

export const network = {
  afterhours: origin + '/hangout',
  radio: origin + '/hangout#fm-title',
  challenges: origin + '/challenges',
  wallet: origin + '/settings/account/wallet',
  shop: origin + '/exchange',
  notifications: origin + '/notifications',
  account: origin + '/settings/account',
} as const;

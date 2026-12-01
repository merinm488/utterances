// Parcel folds this flag at build time. The normal build stays on the public service.
declare const process: { env: { UTTERANCES_BACKEND?: string } };
export const IS_HOLM = process.env.UTTERANCES_BACKEND === 'holm';
export const GITHUB_APP_URL = IS_HOLM
  ? new URL('/install', location.href).href
  : 'https://github.com/apps/utterances';
export const CLIENT_SCRIPT_URL = IS_HOLM
  ? new URL('/client.js', location.href).href
  : 'https://utteranc.es/client.js';

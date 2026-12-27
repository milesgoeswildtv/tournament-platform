declare const __DEV_PREVIEW_HOST__: string | undefined;

const hostname = window.location.hostname;
// Hosted workspace previews may opt into the same disposable accounts as loopback.
const previewHost = typeof __DEV_PREVIEW_HOST__ === 'string' ? __DEV_PREVIEW_HOST__ : '';
export const localAuthFixtures = ['localhost', '127.0.0.1', '[::1]'].includes(hostname) || (!!previewHost && hostname === previewHost);

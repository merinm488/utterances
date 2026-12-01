import { IS_HOLM } from './deployment';

// In the Holm build this runs inside the widget iframe, not the embedding page.
export const UTTERANCES_API = IS_HOLM ? location.origin : 'https://api.utteranc.es';

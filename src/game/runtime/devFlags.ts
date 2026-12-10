// Development-only switches read once from the page URL. They never enter a save.
const query = typeof location === 'undefined' ? '' : location.search;

/**
 * V04-02 vertical slice: `?v04=kiln` lets the town smith act as the Lò Cường
 * Hóa and the town merchant exchange coins before the marsh is playable.
 */
export const V04_KILN_PREVIEW = new URLSearchParams(query).get('v04') === 'kiln';

export const REPO = 'https://github.com/lalmei/historia_extera';
export const EXAMPLE = 'https://tiisma.github.io/historia_extera/';
export const DOCS = `${REPO}/blob/main/docs/index.md`;

const base = import.meta.env.BASE_URL.replace(/\/$/, '');
/** An address on this site, under whatever folder it is served from. */
export const at = (path: string) => `${base}/${path}`;

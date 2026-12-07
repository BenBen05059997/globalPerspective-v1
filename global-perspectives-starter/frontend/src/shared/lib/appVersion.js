// Build stamp injected by Vite `define` (the git commit). The `typeof` guard keeps it safe under
// vitest/dev where the global may be absent (returns 'dev'). One source: Layout and the error sink read it here.
export const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';

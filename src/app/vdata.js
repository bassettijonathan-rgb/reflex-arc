// The Validation results measured when the page was built, so the Learn and
// Validation tabs can quote them without running anything.

/* global __VALIDATION__ */
export const VALIDATION = typeof __VALIDATION__ !== 'undefined' ? __VALIDATION__ : { passed: 0, total: 0, checks: [] };

export function vcheck(id) {
  return VALIDATION.checks.find((c) => c.id === id) ?? null;
}

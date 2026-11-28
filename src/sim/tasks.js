// Long jobs the page can ask for, run in a worker of their own: the
// Validation checks and the Lab's sweep of nerve shocks.

import { runValidation } from './validation.js';
import { hmCurve } from './experiments.js';

export async function runTask(job, onProgress, cancelled) {
  if (job.name === 'validate') return runValidation(onProgress, job.only ?? null, cancelled);
  if (job.name === 'hm') return hmCurve(job.settings ?? {}, job.levels, onProgress, cancelled);
  throw new Error(`Unknown job: ${job.name}`);
}

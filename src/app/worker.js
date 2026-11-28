// Entry point of the Web Worker: the simulation server, wired to postMessage.
// A worker can also run one long job (Validation checks, a shock sweep).

import { createSimServer } from '../sim/server.js';
import { runTask } from '../sim/tasks.js';

const handle = createSimServer((msg, transfer) => self.postMessage(msg, transfer ?? []));

self.onmessage = (e) => {
  const msg = e.data;
  if (msg.type === 'task') {
    runTask(msg.job, (progress) => self.postMessage({ type: 'task-progress', progress }))
      .then((result) => self.postMessage({ type: 'task-done', result }))
      .catch((err) => self.postMessage({ type: 'error', message: String(err?.message ?? err) }));
    return;
  }
  handle(msg);
};

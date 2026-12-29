import { computeBestShot } from './solver';
import type { CpuComputeRequest, CpuComputeResponse } from './types';

self.addEventListener('message', (event: MessageEvent<CpuComputeRequest>) => {
  const direction = computeBestShot(event.data);
  const response: CpuComputeResponse = {
    token: event.data.token,
    direction,
  };
  self.postMessage(response);
});

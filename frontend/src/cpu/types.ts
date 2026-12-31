import type { Ball, BubbleGrid, PhysicsState } from '../core/types';

export interface CpuComputeRequest {
  readonly token: string;
  readonly ball: Ball;
  readonly state: PhysicsState;
  readonly grid: BubbleGrid;
}

export interface CpuComputeResponse {
  readonly token: string;
  readonly direction: number;
}

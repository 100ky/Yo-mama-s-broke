import type { InputCommand, WorldSnapshot } from '../sim/types';
import type { CarBuild } from '../sim/upgrades';

export interface SessionDriver {
  init(): Promise<void>;
  /** Back to the starting grid with a new countdown. */
  restart(): void;
  setBuilds?(builds: readonly CarBuild[]): void;
  step(localInput: InputCommand | readonly InputCommand[]): WorldSnapshot;
  getTick(): number;
  getPreviousSnapshot(): WorldSnapshot;
  getCurrentSnapshot(): WorldSnapshot;
  dispose(): void;
}

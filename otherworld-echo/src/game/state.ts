import { CHECKPOINTS, TUNING } from "./content";

export type Role = "cat" | "little";
export type Phase = "intro" | "rescue" | "puzzle" | "beacon" | "search" | "boss" | "complete";

export interface GameState {
  started: boolean;
  paused: boolean;
  activeRole: Role;
  phase: Phase;
  objective: string;
  focus: number;
  hasCamera: boolean;
  companionRescued: boolean;
  gateOpen: boolean;
  beaconTriggered: boolean;
  companionFound: boolean;
  bossHealth: number;
  paperAmmo: number;
  cameraReadyAt: number;
  checkpoint: number;
  deaths: number;
  flashes: number;
  startedAt: number;
  completedAt: number;
  debug: boolean;
}

export const createInitialState = (): GameState => ({
  started: false,
  paused: true,
  activeRole: "cat",
  phase: "intro",
  objective: CHECKPOINTS[0].objective,
  focus: TUNING.maxFocus,
  hasCamera: false,
  companionRescued: false,
  gateOpen: false,
  beaconTriggered: false,
  companionFound: false,
  bossHealth: TUNING.bossHealth,
  paperAmmo: 0,
  cameraReadyAt: 0,
  checkpoint: 0,
  deaths: 0,
  flashes: 0,
  startedAt: 0,
  completedAt: 0,
  debug: false,
});

export class StateStore extends EventTarget {
  value = createInitialState();

  patch(next: Partial<GameState>): void {
    Object.assign(this.value, next);
    this.dispatchEvent(new CustomEvent("change", { detail: this.value }));
  }

  reset(): void {
    this.value = createInitialState();
    this.dispatchEvent(new CustomEvent("change", { detail: this.value }));
  }

  setCheckpoint(index: number): void {
    if (index <= this.value.checkpoint) return;
    this.patch({ checkpoint: index, objective: CHECKPOINTS[index].objective });
  }
}

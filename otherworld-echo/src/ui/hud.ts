import type { GameState } from "../game/state";

const get = <T extends HTMLElement>(id: string): T => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing UI element #${id}`);
  return element as T;
};

export class Hud {
  private objective = get("objective");
  private role = get("active-role");
  private focus = get("focus");
  private cameraMeter = get("camera-meter");
  private paperAmmo = get("paper-ammo");
  private prompt = get("prompt");
  private compass = get("compass");
  private compassArrow = this.compass.querySelector("i") as HTMLElement;

  render(state: GameState, now: number): void {
    this.objective.textContent = state.objective;
    this.role.textContent = state.activeRole === "cat" ? "猫" : "小东西";
    this.role.className = state.activeRole;
    this.focus.textContent = Array.from({ length: 3 }, (_, i) => i < state.focus ? "●" : "○").join(" ");

    const cooldown = Math.max(0, state.cameraReadyAt - now);
    const ratio = state.hasCamera ? 1 - cooldown / 2300 : 0;
    this.cameraMeter.style.width = `${Math.round(Math.max(0, Math.min(1, ratio)) * 100)}%`;
    this.cameraMeter.classList.toggle("ready", state.hasCamera && cooldown <= 0);
    this.paperAmmo.textContent = String(state.paperAmmo);
  }

  setPrompt(text?: string): void {
    this.prompt.textContent = text ?? "";
    this.prompt.classList.toggle("hidden", !text);
  }

  setCompass(visible: boolean, angle = 0): void {
    this.compass.classList.toggle("hidden", !visible);
    this.compassArrow.style.transform = `rotate(${angle}rad)`;
  }
}

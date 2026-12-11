export type ActionName = "left" | "right" | "jump" | "interact" | "flash" | "switch";

export class ActionBus extends EventTarget {
  held = new Set<ActionName>();

  press(action: ActionName): void {
    this.held.add(action);
    this.dispatchEvent(new CustomEvent<ActionName>("press", { detail: action }));
  }

  release(action: ActionName): void {
    this.held.delete(action);
  }

  clear(): void {
    this.held.clear();
  }
}

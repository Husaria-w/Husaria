import Phaser from "phaser";
import "./style.css";
import { ActionBus, type ActionName } from "./game/input/actions";
import { StateStore } from "./game/state";
import { WhiteboxScene } from "./phaser/scenes/WhiteboxScene";
import { Hud } from "./ui/hud";

const store = new StateStore();
const actions = new ActionBus();
const hud = new Hud();

new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  backgroundColor: "#08090c",
  pixelArt: false,
  physics: {
    default: "arcade",
    arcade: { gravity: { x: 0, y: 1200 }, debug: false },
  },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: 1280,
    height: 720,
  },
  scene: [new WhiteboxScene(store, actions, hud)],
});

const byId = (id: string) => document.getElementById(id) as HTMLElement;
const toggleModal = (id: string, visible: boolean) => byId(id).classList.toggle("visible", visible);

const pause = (value: boolean) => {
  store.patch({ paused: value });
  toggleModal("pause-screen", value && store.value.started && store.value.phase !== "complete");
  actions.clear();
};

byId("start-button").addEventListener("click", () => {
  toggleModal("start-screen", false);
  store.patch({ started: true, paused: false, startedAt: performance.now() });
});
byId("pause-button").addEventListener("click", () => pause(true));
byId("resume-button").addEventListener("click", () => pause(false));
byId("restart-button").addEventListener("click", () => {
  window.dispatchEvent(new CustomEvent("whitebox:restart-checkpoint"));
  pause(false);
});
byId("help-button").addEventListener("click", () => {
  toggleModal("help-screen", true);
  store.patch({ paused: true });
});
byId("close-help").addEventListener("click", () => {
  toggleModal("help-screen", false);
  if (store.value.started) store.patch({ paused: false });
});
byId("replay-button").addEventListener("click", () => window.location.reload());

window.addEventListener("keydown", (event) => {
  if (["Tab", "Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) event.preventDefault();
  if (event.code === "Escape" && store.value.started && store.value.phase !== "complete") {
    pause(!store.value.paused);
  }
  if (event.code === "KeyR" && store.value.started && !store.value.paused) {
    window.dispatchEvent(new CustomEvent("whitebox:restart-checkpoint"));
  }
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden && store.value.started && !store.value.paused) pause(true);
});

document.querySelectorAll<HTMLButtonElement>("#touch-controls button").forEach((button) => {
  const action = button.dataset.action as ActionName;
  const down = (event: Event) => { event.preventDefault(); actions.press(action); };
  const up = (event: Event) => { event.preventDefault(); actions.release(action); };
  button.addEventListener("pointerdown", down);
  button.addEventListener("pointerup", up);
  button.addEventListener("pointercancel", up);
  button.addEventListener("pointerleave", up);
});

store.addEventListener("change", () => {
  hud.render(store.value, performance.now());
  if (store.value.phase === "complete") {
    const seconds = Math.max(1, Math.round((store.value.completedAt - store.value.startedAt) / 1000));
    byId("end-stats").innerHTML = `<span>用时 <b>${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}</b></span><span>重试 <b>${store.value.deaths}</b></span><span>闪光 <b>${store.value.flashes}</b></span>`;
    toggleModal("end-screen", true);
  }
});

hud.render(store.value, performance.now());

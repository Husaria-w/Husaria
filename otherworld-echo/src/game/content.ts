export const WORLD = {
  width: 6400,
  height: 720,
  floorY: 638,
  introEnd: 1050,
  rescueX: 1650,
  puzzleStart: 2250,
  puzzleEnd: 3880,
  hidingStart: 4140,
  hidingX: 4670,
  bossGateX: 5100,
  bossX: 5900,
} as const;

export const CHECKPOINTS = [
  { x: 150, y: 560, objective: "找到旧相机" },
  { x: 1180, y: 560, objective: "解救笼中的小东西" },
  { x: 2200, y: 560, objective: "让小东西钻过窄道，打开铁门" },
  { x: 4050, y: 560, objective: "跟随光芒继续深入" },
  { x: 5000, y: 560, objective: "用相机寻找躲起来的小东西" },
] as const;

export const COLORS = {
  void: 0x08090c,
  wall: 0x262932,
  wallEdge: 0x4a4f5c,
  paper: 0xd7d5cc,
  red: 0xd62f3f,
  redDark: 0x6e1521,
  amber: 0xf0b84f,
  cyan: 0x76d4cf,
  cat: 0xe3e0d7,
  little: 0xf0b84f,
  boss: 0x17131b,
} as const;

export const TUNING = {
  catSpeed: 250,
  littleSpeed: 205,
  catJump: 480,
  littleJump: 320,
  maxFocus: 3,
  flashCooldownMs: 2300,
  bossHealth: 6,
  bossPaperIntervalMs: 1250,
} as const;

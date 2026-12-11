import Phaser from "phaser";
import { CHECKPOINTS, COLORS, TUNING, WORLD } from "../../game/content";
import type { ActionBus, ActionName } from "../../game/input/actions";
import type { Role, StateStore } from "../../game/state";
import type { Hud } from "../../ui/hud";

type ArcadeSprite = Phaser.Physics.Arcade.Sprite;

export class WhiteboxScene extends Phaser.Scene {
  private store: StateStore;
  private actions: ActionBus;
  private hud: Hud;
  private cat!: ArcadeSprite;
  private little!: ArcadeSprite;
  private boss!: ArcadeSprite;
  private active!: ArcadeSprite;
  private platforms!: Phaser.Physics.Arcade.StaticGroup;
  private gate!: ArcadeSprite;
  private arenaGate!: ArcadeSprite;
  private cage!: Phaser.GameObjects.Container;
  private cameraProp!: Phaser.GameObjects.Container;
  private beacon!: Phaser.GameObjects.Container;
  private floorSwitch!: Phaser.GameObjects.Rectangle;
  private papers!: Phaser.Physics.Arcade.Group;
  private thrownPapers!: Phaser.Physics.Arcade.Group;
  private pickups!: Phaser.Physics.Arcade.StaticGroup;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private nextBossPaperAt = 0;
  private bossStunnedUntil = 0;
  private invulnerableUntil = 0;
  private lastPrompt = "";
  private debugText!: Phaser.GameObjects.Text;
  private zoneLabels: Phaser.GameObjects.Text[] = [];
  private onRestart = () => this.restartCheckpoint(false);
  private onActionPress = (event: Event) => {
    const action = (event as CustomEvent<ActionName>).detail;
    if (!this.store.value.started || this.store.value.paused) return;
    if (action === "jump") this.tryJump();
    if (action === "interact") this.interact();
    if (action === "flash") this.flashCamera();
    if (action === "switch") this.switchRole();
  };

  constructor(store: StateStore, actions: ActionBus, hud: Hud) {
    super("whitebox");
    this.store = store;
    this.actions = actions;
    this.hud = hud;
  }

  create(): void {
    this.createTextures();
    this.physics.world.setBounds(0, 0, WORLD.width, WORLD.height + 180);
    this.cameras.main.setBounds(0, 0, WORLD.width, WORLD.height);
    this.drawWorld();
    this.createActors();
    this.createObjects();
    this.createPhysics();
    this.bindInputs();
    this.installQaHooks();

    this.active = this.cat;
    this.cameras.main.startFollow(this.cat, true, 0.09, 0.09, -160, 45);
    this.cameras.main.setDeadzone(260, 190);
    this.cameras.main.setZoom(1);

    this.debugText = this.add.text(16, 126, "", {
      fontFamily: "monospace", fontSize: "12px", color: "#76d4cf", backgroundColor: "#08090ccc", padding: { x: 8, y: 6 },
    }).setScrollFactor(0).setDepth(100).setVisible(false);

    window.addEventListener("whitebox:restart-checkpoint", this.onRestart);
    this.actions.addEventListener("press", this.onActionPress);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener("whitebox:restart-checkpoint", this.onRestart);
      this.actions.removeEventListener("press", this.onActionPress);
    });
  }

  update(time: number): void {
    const state = this.store.value;
    this.hud.render(state, time);
    if (!state.started || state.paused) {
      if (this.cat?.body) this.cat.setVelocityX(0);
      if (this.little?.body) this.little.setVelocityX(0);
      return;
    }

    this.readKeyboardActions();
    this.moveActiveCharacter();
    this.updateFacingAndMotion();
    this.updatePrompts();
    this.updateProgression();
    this.updateBoss(time);
    this.updateCompass();
    this.updateDebug(time);

    if (this.active.y > WORLD.height + 80) this.restartCheckpoint(true);
  }

  private installQaHooks(): void {
    if (!new URLSearchParams(window.location.search).has("qa")) return;
    const qa = {
      snapshot: () => ({
        state: { ...this.store.value },
        cat: { x: this.cat.x, y: this.cat.y, active: this.cat.active },
        little: { x: this.little.x, y: this.little.y, active: this.little.active },
        boss: { x: this.boss.x, y: this.boss.y, active: this.boss.active },
      }),
      teleport: (role: Role, x: number, y = 560) => {
        const actor = role === "cat" ? this.cat : this.little;
        actor.enableBody(true, x, y, true, true).setVelocity(0);
        this.active = actor;
        this.store.patch({ activeRole: role });
      },
      readyCamera: () => this.store.patch({ cameraReadyAt: 0 }),
    };
    (window as unknown as { __WHITEBOX_QA__: typeof qa }).__WHITEBOX_QA__ = qa;
  }

  private bindInputs(): void {
    if (!this.input.keyboard) return;
    this.keys = this.input.keyboard.addKeys({
      left: "A", right: "D", up: "W", space: "SPACE", interact: "E", flash: "F", switchQ: "Q", switchTab: "TAB", debug: "BACKTICK",
    }) as Record<string, Phaser.Input.Keyboard.Key>;
  }

  private readKeyboardActions(): void {
    if (Phaser.Input.Keyboard.JustDown(this.keys.up) || Phaser.Input.Keyboard.JustDown(this.keys.space)) this.tryJump();
    if (Phaser.Input.Keyboard.JustDown(this.keys.interact)) this.interact();
    if (Phaser.Input.Keyboard.JustDown(this.keys.flash)) this.flashCamera();
    if (Phaser.Input.Keyboard.JustDown(this.keys.switchQ) || Phaser.Input.Keyboard.JustDown(this.keys.switchTab)) this.switchRole();
    if (Phaser.Input.Keyboard.JustDown(this.keys.debug)) this.store.patch({ debug: !this.store.value.debug });
  }

  private moveActiveCharacter(): void {
    const left = this.keys.left.isDown || this.actions.held.has("left");
    const right = this.keys.right.isDown || this.actions.held.has("right");
    const speed = this.store.value.activeRole === "cat" ? TUNING.catSpeed : TUNING.littleSpeed;
    this.active.setVelocityX(left === right ? 0 : left ? -speed : speed);
    const inactive = this.active === this.cat ? this.little : this.cat;
    inactive.setVelocityX(0);
  }

  private tryJump(): void {
    if (!this.active?.body) return;
    const body = this.active.body as Phaser.Physics.Arcade.Body;
    if (!body.blocked.down && !body.touching.down) return;
    const strength = this.store.value.activeRole === "cat" ? TUNING.catJump : TUNING.littleJump;
    this.active.setVelocityY(-strength);
  }

  private switchRole(): void {
    const state = this.store.value;
    if (!state.companionRescued || ["beacon", "search", "boss", "complete"].includes(state.phase)) {
      this.showCallout(state.companionRescued ? "现在不能切换" : "先找到同伴");
      return;
    }
    const role: Role = state.activeRole === "cat" ? "little" : "cat";
    this.store.patch({ activeRole: role });
    this.active = role === "cat" ? this.cat : this.little;
    this.active.setAlpha(1);
    this.cameras.main.startFollow(this.active, true, 0.12, 0.12, -120, 45);
    this.cameras.main.flash(100, 118, 212, 207, false);
  }

  private interact(): void {
    const state = this.store.value;
    if (!state.hasCamera && this.distanceTo(this.cameraProp) < 125) {
      this.cameraProp.setVisible(false);
      this.store.patch({ hasCamera: true, phase: "rescue", objective: "用闪光照亮笼锁" });
      this.store.setCheckpoint(1);
      this.showCallout("获得旧相机 · [F] 闪光");
      return;
    }
    if (state.phase === "puzzle" && state.activeRole === "little" && Phaser.Math.Distance.Between(this.little.x, this.little.y, this.floorSwitch.x, this.floorSwitch.y) < 100) {
      this.openGate();
      return;
    }
    if (state.phase === "beacon" && state.activeRole === "little" && this.distanceTo(this.beacon) < 120) {
      this.triggerBeacon();
      return;
    }
    if (state.phase === "boss" && state.activeRole === "cat" && state.paperAmmo > 0) {
      this.throwPerfectPaper();
    }
  }

  private flashCamera(): void {
    const state = this.store.value;
    const now = this.time.now;
    if (!state.hasCamera) { this.showCallout("还没有相机"); return; }
    if (state.activeRole !== "cat") { this.showCallout("相机挂在猫的颈带上"); return; }
    if (now < state.cameraReadyAt) { this.showCallout("闪光灯正在充电"); return; }

    this.store.patch({ cameraReadyAt: now + TUNING.flashCooldownMs, flashes: state.flashes + 1 });
    this.cameras.main.flash(170, 246, 250, 242, false);
    this.cameras.main.shake(90, 0.006);

    if (state.phase === "rescue" && this.distanceTo(this.cage) < 190) {
      this.rescueCompanion();
      return;
    }
    if (state.phase === "boss" && this.boss.active && Phaser.Math.Distance.Between(this.cat.x, this.cat.y, this.boss.x, this.boss.y) < 820) {
      this.bossStunnedUntil = now + 1500;
      this.boss.setTint(0xffffff);
      this.damageBoss(1, "闪光撕开了它的轮廓");
    }
  }

  private rescueCompanion(): void {
    this.cage.each((child: Phaser.GameObjects.GameObject) => {
      if (child instanceof Phaser.GameObjects.Rectangle) child.setStrokeStyle(2, COLORS.cyan);
    });
    this.little.setVisible(true).enableBody(true, this.cage.x + 52, WORLD.floorY - 45, true, true);
    this.store.patch({ companionRescued: true, phase: "puzzle", objective: "切换到小东西，钻过前方窄道" });
    this.store.setCheckpoint(2);
    this.showCallout("它不说话，但紧紧跟了上来 · [Tab] 切换");
  }

  private openGate(): void {
    this.floorSwitch.setFillStyle(COLORS.cyan).setScale(1, 0.55);
    this.gate.disableBody(true, true);
    this.store.patch({ gateOpen: true, phase: "beacon", objective: "让小东西触碰异界光源" });
    this.store.setCheckpoint(3);
    this.showCallout("权限通过 · 铁门开启");
  }

  private triggerBeacon(): void {
    this.beacon.setScale(1.35);
    this.cameras.main.flash(350, 118, 212, 207, false);
    this.store.patch({ beaconTriggered: true, phase: "search", activeRole: "cat", objective: "小东西不见了——跟随相机指针" });
    this.active = this.cat;
    this.little.disableBody(true, true);
    this.cameras.main.startFollow(this.cat, true, 0.1, 0.1, -120, 45);
    this.store.setCheckpoint(4);
    this.showCallout("光芒惊醒了什么。它因愧疚躲了起来");
  }

  private updateProgression(): void {
    const state = this.store.value;
    if (state.phase === "search" && Phaser.Math.Distance.Between(this.cat.x, this.cat.y, WORLD.hidingX, WORLD.floorY - 40) < 120) {
      this.little.enableBody(true, WORLD.hidingX, WORLD.floorY - 42, true, true);
      this.little.setAlpha(0.92);
      this.store.patch({ companionFound: true, objective: "一起走进焦虑巢穴" });
      this.showCallout("找到了。相机不再指路，而是照向前方");
    }
    if (state.companionFound && state.phase === "search" && this.cat.x > WORLD.bossGateX) this.startBoss();
  }

  private startBoss(): void {
    this.store.patch({ phase: "boss", objective: "闪光使 Boss 眩晕；[E] 投掷满分试卷" });
    this.arenaGate.enableBody(false, WORLD.bossGateX + 80, WORLD.floorY - 90, true, true);
    this.boss.setVisible(true).enableBody(true, WORLD.bossX, WORLD.floorY - 120, true, true);
    this.little.setPosition(WORLD.bossGateX + 35, WORLD.floorY - 36).setTint(COLORS.amber);
    this.nextBossPaperAt = this.time.now + 900;
    this.cameras.main.shake(320, 0.014);
    this.showCallout("它会吞食你的慌乱。先看清它");
  }

  private throwPerfectPaper(): void {
    const state = this.store.value;
    const projectile = this.thrownPapers.create(this.cat.x + 30, this.cat.y - 8, "perfect-paper") as ArcadeSprite;
    projectile.setVelocity(520, -70).setGravityY(-900).setData("born", this.time.now);
    this.store.patch({ paperAmmo: state.paperAmmo - 1 });
  }

  private damageBoss(amount: number, message: string): void {
    const health = Math.max(0, this.store.value.bossHealth - amount);
    this.store.patch({ bossHealth: health, objective: health > 0 ? `Boss 轮廓稳定度 ${health}/${TUNING.bossHealth}` : "焦虑正在崩塌" });
    this.showCallout(message);
    this.boss.setScale(1 + (TUNING.bossHealth - health) * 0.035);
    if (health <= 0) {
      this.time.delayedCall(700, () => {
        this.boss.disableBody(true, true);
        this.store.patch({ phase: "complete", paused: true, completedAt: performance.now(), objective: "白盒完成" });
      });
    }
  }

  private updateBoss(time: number): void {
    if (this.store.value.phase !== "boss" || !this.boss.active) return;
    if (time > this.bossStunnedUntil) this.boss.clearTint();
    if (time >= this.nextBossPaperAt && time > this.bossStunnedUntil) {
      this.spawnHostilePaper();
      const pressure = TUNING.bossPaperIntervalMs - (TUNING.bossHealth - this.store.value.bossHealth) * 75;
      this.nextBossPaperAt = time + Math.max(780, pressure);
    }
    this.boss.y = WORLD.floorY - 116 + Math.sin(time * 0.0022) * 8;
    this.thrownPapers.children.each((child) => {
      const paper = child as ArcadeSprite;
      if (paper.active && time - Number(paper.getData("born")) > 2200) paper.destroy();
      return true;
    });
  }

  private spawnHostilePaper(): void {
    const paper = this.papers.create(this.boss.x - 70, this.boss.y - 25, "hostile-paper") as ArcadeSprite;
    const angle = Phaser.Math.Angle.Between(paper.x, paper.y, this.cat.x, this.cat.y - 10);
    const speed = Phaser.Math.Between(265, 345);
    paper.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed).setAngularVelocity(Phaser.Math.Between(-190, 190)).setGravityY(-1200);
    paper.setData("born", this.time.now);
  }

  private takeDamage(): void {
    if (this.time.now < this.invulnerableUntil || this.store.value.phase !== "boss") return;
    this.invulnerableUntil = this.time.now + 1200;
    const focus = this.store.value.focus - 1;
    this.store.patch({ focus });
    this.cat.setTint(COLORS.red);
    this.cameras.main.shake(180, 0.018);
    this.time.delayedCall(250, () => this.cat.clearTint());
    if (focus <= 0) this.restartCheckpoint(true);
  }

  private restartCheckpoint(countDeath: boolean): void {
    const state = this.store.value;
    const checkpoint = CHECKPOINTS[state.checkpoint];
    const deaths = state.deaths + (countDeath ? 1 : 0);
    this.cat.enableBody(true, checkpoint.x, checkpoint.y, true, true).setVelocity(0).clearTint();
    if (state.companionRescued && state.phase !== "search") this.little.enableBody(true, checkpoint.x - 55, checkpoint.y + 8, true, true).setVelocity(0);
    this.active = this.cat;
    this.store.patch({ activeRole: "cat", focus: TUNING.maxFocus, deaths });
    this.papers.clear(true, true);
    this.thrownPapers.clear(true, true);
    if (state.phase === "boss") {
      this.boss.enableBody(true, WORLD.bossX, WORLD.floorY - 120, true, true).clearTint().setScale(1);
      this.store.patch({ bossHealth: TUNING.bossHealth, paperAmmo: 0, objective: "闪光使 Boss 眩晕；收集并投掷满分试卷" });
      this.pickups.children.each((child) => {
        (child as ArcadeSprite).enableBody(false, undefined, undefined, true, true);
        return null;
      });
      this.nextBossPaperAt = this.time.now + 1000;
    }
    this.cameras.main.startFollow(this.cat, true, 0.1, 0.1, -120, 45);
    this.cameras.main.fadeIn(220, 0, 0, 0);
  }

  private updatePrompts(): void {
    const state = this.store.value;
    let prompt = "";
    if (!state.hasCamera && this.distanceTo(this.cameraProp) < 145) prompt = "[E] 拾取旧相机";
    else if (state.phase === "rescue" && this.distanceTo(this.cage) < 205) prompt = "[F] 用闪光照亮笼锁";
    else if (state.phase === "puzzle" && state.activeRole === "little" && Phaser.Math.Distance.Between(this.little.x, this.little.y, this.floorSwitch.x, this.floorSwitch.y) < 120) prompt = "[E] 使用异界权限";
    else if (state.phase === "beacon" && state.activeRole === "little" && this.distanceTo(this.beacon) < 135) prompt = "[E] 召唤光芒";
    else if (state.phase === "boss" && state.paperAmmo > 0) prompt = "[F] 闪光眩晕 · [E] 投掷满分试卷";
    if (prompt !== this.lastPrompt) { this.lastPrompt = prompt; this.hud.setPrompt(prompt || undefined); }
  }

  private updateCompass(): void {
    const show = this.store.value.phase === "search" && !this.store.value.companionFound;
    const angle = Math.atan2((WORLD.floorY - 40) - this.cat.y, WORLD.hidingX - this.cat.x);
    this.hud.setCompass(show, angle);
  }

  private updateFacingAndMotion(): void {
    [this.cat, this.little].forEach((actor) => {
      if (!actor.active || !actor.body) return;
      if (actor.body.velocity.x < -2) actor.setFlipX(true);
      if (actor.body.velocity.x > 2) actor.setFlipX(false);
      actor.setAlpha(actor === this.active ? 1 : 0.72);
    });
  }

  private updateDebug(time: number): void {
    const visible = this.store.value.debug;
    this.debugText.setVisible(visible);
    this.zoneLabels.forEach((label) => label.setVisible(visible));
    if (!visible) return;
    this.debugText.setText([
      `PHASE ${this.store.value.phase.toUpperCase()}`,
      `ROLE ${this.store.value.activeRole}  X ${Math.round(this.active.x)} Y ${Math.round(this.active.y)}`,
      `FPS ${Math.round(this.game.loop.actualFps)}  T ${Math.round(time / 1000)}s`,
      `CAMERA ${Math.max(0, Math.ceil((this.store.value.cameraReadyAt - time) / 100) / 10)}s`,
      `BOSS ${this.store.value.bossHealth}/${TUNING.bossHealth}`,
    ]);
  }

  private showCallout(text: string): void {
    const label = this.add.text(this.cameras.main.midPoint.x, 200, text, {
      fontFamily: "Noto Sans SC, sans-serif", fontSize: "18px", color: "#f7f2e9", backgroundColor: "#08090cdd", padding: { x: 16, y: 9 }, align: "center",
    }).setOrigin(0.5).setScrollFactor(0).setDepth(110).setAlpha(0);
    this.tweens.add({ targets: label, alpha: 1, y: 178, duration: 220, hold: 1700, yoyo: true, onComplete: () => label.destroy() });
  }

  private distanceTo(object: Phaser.GameObjects.Components.Transform): number {
    return Phaser.Math.Distance.Between(this.active.x, this.active.y, object.x, object.y);
  }

  private createActors(): void {
    this.cat = this.physics.add.sprite(150, 560, "cat").setDepth(12).setCollideWorldBounds(true);
    this.cat.setBodySize(40, 36).setOffset(7, 12).setMaxVelocity(320, 720);
    this.little = this.physics.add.sprite(WORLD.rescueX, 560, "little").setDepth(12).setCollideWorldBounds(true);
    this.little.setBodySize(18, 28).setOffset(7, 10).setMaxVelocity(260, 720).disableBody(true, true);
    this.boss = this.physics.add.sprite(WORLD.bossX, WORLD.floorY - 120, "boss").setDepth(10).disableBody(true, true);
    this.boss.setImmovable(true);
    (this.boss.body as Phaser.Physics.Arcade.Body).setAllowGravity(false);
  }

  private createObjects(): void {
    this.cameraProp = this.add.container(620, WORLD.floorY - 62, [
      this.add.rectangle(0, 16, 74, 12, 0x343740).setStrokeStyle(2, COLORS.wallEdge),
      this.add.image(0, -4, "camera"),
    ]).setDepth(8);
    this.add.text(620, WORLD.floorY - 112, "?", { fontSize: "18px", color: "#f0b84f" }).setOrigin(.5);

    const bars: Phaser.GameObjects.Rectangle[] = [];
    bars.push(this.add.rectangle(0, 0, 126, 92, 0x101116, .45).setStrokeStyle(3, COLORS.wallEdge));
    for (let x = -48; x <= 48; x += 24) bars.push(this.add.rectangle(x, 0, 4, 88, COLORS.wallEdge));
    this.cage = this.add.container(WORLD.rescueX, WORLD.floorY - 48, bars).setDepth(9);

    this.floorSwitch = this.add.rectangle(3230, WORLD.floorY - 7, 68, 14, COLORS.amber).setStrokeStyle(2, 0xffe2a2).setDepth(7);
    this.beacon = this.add.container(4210, WORLD.floorY - 75, [
      this.add.circle(0, 0, 30, COLORS.cyan, .22).setStrokeStyle(2, COLORS.cyan),
      this.add.circle(0, 0, 8, 0xe9ffff, 1),
      this.add.rectangle(0, 48, 8, 64, COLORS.wallEdge),
    ]).setDepth(8);

    this.gate = this.physics.add.staticSprite(3350, WORLD.floorY - 105, "gate").setDepth(11);
    this.arenaGate = this.physics.add.staticSprite(WORLD.bossGateX + 80, WORLD.floorY - 90, "gate").setDepth(11).disableBody(true, true);

    this.papers = this.physics.add.group({ allowGravity: false });
    this.thrownPapers = this.physics.add.group();
    this.pickups = this.physics.add.staticGroup();
    [5350, 5580, 5760].forEach((x, index) => {
      const pickup = this.pickups.create(x, WORLD.floorY - 24 - index * 34, "perfect-paper") as ArcadeSprite;
      pickup.setData("ammo", 1);
    });
  }

  private createPhysics(): void {
    this.physics.add.collider(this.cat, this.platforms);
    this.physics.add.collider(this.little, this.platforms);
    this.physics.add.collider(this.cat, this.gate);
    this.physics.add.collider(this.little, this.gate);
    this.physics.add.collider(this.cat, this.arenaGate);
    this.physics.add.collider(this.little, this.arenaGate);
    this.physics.add.collider(this.papers, this.platforms, (object) => (object as ArcadeSprite).destroy());
    this.physics.add.collider(this.thrownPapers, this.platforms, (object) => (object as ArcadeSprite).destroy());
    this.physics.add.overlap(this.cat, this.papers, (_cat, paper) => { (paper as ArcadeSprite).destroy(); this.takeDamage(); });
    this.physics.add.overlap(this.cat, this.pickups, (_cat, pickup) => {
      (pickup as ArcadeSprite).disableBody(true, true);
      this.store.patch({ paperAmmo: this.store.value.paperAmmo + 1 });
      this.showCallout("获得一张满分试卷 · [E] 投掷");
    });
    this.physics.add.overlap(this.boss, this.thrownPapers, (_boss, paper) => {
      (paper as ArcadeSprite).destroy();
      if (this.time.now <= this.bossStunnedUntil) this.damageBoss(2, "肯定压过了它的低语");
      else this.showCallout("先用闪光让它显形");
    });
  }

  private drawWorld(): void {
    this.add.rectangle(WORLD.width / 2, WORLD.height / 2, WORLD.width, WORLD.height, COLORS.void).setDepth(-20);
    const bg = this.add.graphics().setDepth(-18);
    bg.fillStyle(0x111218, 1).fillRect(0, 0, WORLD.width, WORLD.height);
    bg.fillStyle(0x181920, 1);
    for (let x = 0; x < WORLD.width; x += 380) {
      const height = 170 + ((x / 380) % 3) * 65;
      bg.fillRect(x + 35, WORLD.floorY - height, 240, height);
      bg.lineStyle(3, 0x353842, .7).strokeRect(x + 35, WORLD.floorY - height, 240, height);
    }
    bg.lineStyle(2, COLORS.redDark, .62);
    for (let x = 180; x < WORLD.width; x += 520) {
      bg.beginPath().moveTo(x, 190).lineTo(x + 130, 280).lineTo(x + 40, 410).lineTo(x + 200, 500).strokePath();
    }

    this.platforms = this.physics.add.staticGroup();
    this.addPlatform(0, WORLD.floorY, 780, 120);
    this.addPlatform(815, 590, 95, 30);
    this.addPlatform(950, 535, 110, 30);
    this.addPlatform(1090, WORLD.floorY, 1160, 120);
    this.addPlatform(2220, WORLD.floorY, 1800, 120);
    this.addPlatform(4050, WORLD.floorY, 2350, 120);
    this.addPlatform(1510, 506, 180, 22);
    this.addPlatform(1830, 468, 160, 22);
    this.addPlatform(2700, 548, 650, 46);
    this.addPlatform(2700, 390, 650, 160);
    this.addPlatform(3820, 510, 150, 22);
    this.addPlatform(4450, 540, 190, 24);
    this.addPlatform(4680, 485, 160, 24);
    this.addPlatform(5480, 500, 150, 22);

    const zones = [
      [330, "01 · 旧屋 / 移动与跳跃"], [1390, "02 · 笼锁 / 相机"], [2700, "03 · 窄道 / 双角色"],
      [4100, "04 · 权限光源"], [4620, "05 · 躲藏 / 指南针"], [5520, "06 · 焦虑巢穴 / Boss"],
    ] as const;
    zones.forEach(([x, text]) => {
      this.add.text(x, 86, text, { fontFamily: "monospace", fontSize: "13px", color: "#727681" }).setOrigin(.5).setDepth(-5);
      this.zoneLabels.push(this.add.text(x, 112, `ZONE X=${x}`, { fontFamily: "monospace", fontSize: "11px", color: "#76d4cf" }).setOrigin(.5).setVisible(false));
    });

    this.drawDistortedProps();
  }

  private addPlatform(x: number, y: number, width: number, height: number): void {
    const platform = this.platforms.create(x + width / 2, y + height / 2, "pixel") as ArcadeSprite;
    platform.setDisplaySize(width, height).refreshBody().setTint(COLORS.wall);
    this.add.rectangle(x + width / 2, y + 3, width, 6, COLORS.wallEdge).setDepth(3);
  }

  private drawDistortedProps(): void {
    this.add.polygon(320, WORLD.floorY - 70, [[-70, 50], [-44, -32], [30, -42], [74, 50]], 0x2b1b20).setStrokeStyle(3, COLORS.redDark).setAngle(-4);
    this.add.rectangle(380, WORLD.floorY - 118, 8, 95, COLORS.wallEdge).setAngle(11);
    this.add.rectangle(450, WORLD.floorY - 118, 8, 95, COLORS.wallEdge).setAngle(-15);
    const clock = this.add.container(1260, 238, [
      this.add.ellipse(0, 0, 90, 108, 0x24252b).setStrokeStyle(5, COLORS.wallEdge),
      this.add.line(0, 0, 0, 0, 8, -34, COLORS.red).setLineWidth(3),
      this.add.line(0, 0, 0, 0, 30, 18, 0xd8d5ce).setLineWidth(3),
    ]).setAngle(-12);
    clock.setDepth(-4);
    for (let x = 3600; x < 5000; x += 190) {
      this.add.rectangle(x, 240 + (x % 3) * 38, 92, 64, COLORS.paper, .08).setStrokeStyle(1, 0xd7d5cc, .22).setAngle((x % 5) * 4 - 8).setDepth(-4);
    }
    this.add.text(5850, 210, "GPA  ?\nFAIL  FAIL\nDEADLINE", { fontFamily: "monospace", fontSize: "30px", color: "#d62f3f", align: "center" }).setOrigin(.5).setAlpha(.45).setAngle(-6).setDepth(-4);
  }

  private createTextures(): void {
    const g = this.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0xffffff).fillRect(0, 0, 4, 4).generateTexture("pixel", 4, 4).clear();

    g.fillStyle(COLORS.cat).fillRoundedRect(8, 14, 38, 28, 12);
    g.fillTriangle(12, 17, 17, 3, 24, 16).fillTriangle(29, 15, 38, 3, 42, 18);
    g.fillStyle(COLORS.void).fillCircle(20, 23, 2).fillCircle(34, 23, 2);
    g.lineStyle(6, COLORS.cat).beginPath().moveTo(44, 28).lineTo(54, 18).lineTo(51, 8).strokePath();
    g.fillStyle(COLORS.red).fillRect(11, 37, 32, 5).generateTexture("cat", 58, 50).clear();

    g.fillStyle(COLORS.little).fillEllipse(17, 17, 18, 24).fillRect(12, 20, 10, 14);
    g.lineStyle(3, COLORS.little).beginPath().moveTo(12, 23).lineTo(3, 36).moveTo(22, 23).lineTo(31, 36).moveTo(14, 33).lineTo(9, 45).moveTo(20, 33).lineTo(25, 45).strokePath();
    g.fillStyle(COLORS.void).fillCircle(14, 15, 1.8).fillCircle(20, 15, 1.8).generateTexture("little", 34, 48).clear();

    g.fillStyle(0x2f323a).fillRoundedRect(2, 7, 36, 24, 4).fillStyle(COLORS.wallEdge).fillRect(9, 2, 14, 8);
    g.fillStyle(COLORS.cyan).fillCircle(23, 19, 8).fillStyle(0x0b0c10).fillCircle(23, 19, 4).generateTexture("camera", 40, 34).clear();

    g.fillStyle(COLORS.wallEdge).fillRect(0, 0, 18, 210);
    for (let y = 8; y < 205; y += 24) g.fillStyle(COLORS.void).fillRect(4, y, 10, 8);
    g.generateTexture("gate", 18, 210).clear();

    g.fillStyle(COLORS.paper).fillRect(0, 0, 30, 20).lineStyle(2, COLORS.red).strokeRect(1, 1, 28, 18);
    g.lineStyle(1, 0x4a4a4a).beginPath().moveTo(4, 6).lineTo(24, 6).moveTo(4, 10).lineTo(20, 10).moveTo(4, 14).lineTo(25, 14).strokePath().generateTexture("hostile-paper", 30, 20).clear();

    g.fillStyle(0xf2e8b4).fillRect(0, 0, 28, 34).lineStyle(2, COLORS.amber).strokeRect(1, 1, 26, 32);
    g.fillStyle(COLORS.red).fillCircle(20, 9, 5).fillStyle(0x3b3b3b).fillRect(5, 20, 18, 2).fillRect(5, 25, 14, 2).generateTexture("perfect-paper", 28, 34).clear();

    g.fillStyle(COLORS.boss).fillEllipse(80, 85, 105, 150);
    g.fillStyle(0x2a202a).fillCircle(50, 50, 42).fillCircle(100, 55, 47);
    g.lineStyle(15, COLORS.boss).beginPath().moveTo(38, 105).lineTo(8, 180).moveTo(122, 105).lineTo(152, 180).moveTo(58, 132).lineTo(45, 208).moveTo(102, 132).lineTo(112, 208).strokePath();
    g.fillStyle(COLORS.red).fillCircle(61, 65, 6).fillCircle(98, 68, 6);
    g.lineStyle(4, COLORS.paper).beginPath().moveTo(57, 98).lineTo(102, 101).strokePath().generateTexture("boss", 160, 214).clear();
    g.destroy();
  }
}

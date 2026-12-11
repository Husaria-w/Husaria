# Godot 接入说明

建议使用 Godot 4.x，以 `CharacterBody2D + StaticBody2D + Area2D` 重建。不要直接逐行翻译 Phaser 场景代码；应保留数据和状态边界，再用 Godot 节点实现表现。

## 节点映射

| HTML 白盒 | Godot 建议 |
|---|---|
| `StateStore` | Autoload `GameState.gd` 或关卡根节点状态资源 |
| `WhiteboxScene` | `Level01.tscn` + 若干子场景 |
| 猫 / 小东西 | 两个 `CharacterBody2D`，共享输入接口但使用不同能力资源 |
| 平台、铁门、窄道 | `StaticBody2D` + `CollisionShape2D` |
| 互动距离判断 | `Area2D` 的 body entered/exited 信号 |
| 试卷投射物 | 可复用的 `PaperProjectile.tscn` |
| Boss | `Boss.tscn` + 显式状态机 |
| DOM HUD | `CanvasLayer` 下的 `Control` 节点 |
| Phaser Camera follow | `Camera2D`，切换角色时重新绑定或设置目标 |

## 输入动作

在 Input Map 中建立：

- `move_left`, `move_right`
- `jump`
- `interact`
- `camera_flash`
- `switch_character`
- `restart_checkpoint`
- `pause`

不要在角色脚本中直接判断具体键位；只读取动作名，方便后续手柄与键位重映射。

## 推荐状态机

关卡阶段沿用：

```text
INTRO → RESCUE → PUZZLE → BEACON → SEARCH → BOSS → COMPLETE
```

Boss 可拆为：

```text
HIDDEN/ATTACK → REVEALED_STUN → ATTACK
                         └→ DEAD
```

只有 `REVEALED_STUN` 接受满分试卷的高额伤害。这样可以避免把“Boss 是否显形”散落在投射物、动画和 UI 三处。

## 可直接沿用的数值

- 猫速度：250；跳跃冲量：480
- 小东西速度：205；跳跃冲量：320
- 专注：3
- 闪光冷却：2.3 秒
- Boss 稳定度：6
- Boss 初始吐纸间隔：1.25 秒，受伤后逐步缩短，最低 0.78 秒

这些值是白盒起点，不是最终平衡。

## 场景尺寸与检查点

原型世界宽 6400、高 720，地面基线约为 638。检查点位于：起点、相机后、解救后、开门后与寻找阶段前。Godot 中建议把每个分区做成独立 `LevelChunk`，由主关卡组合，避免保留一张 6400 像素长的单体场景。

## 美术替换约定

当前所有纹理都由代码生成。正式接入时先保持碰撞尺寸不变，只替换表现层：

- 猫碰撞盒约 40×36。
- 小东西碰撞盒约 18×28，窄道净高应只允许它通过。
- 互动对象统一提供黄色轮廓或提示；危险统一用红色。
- 相机指南针属于 HUD，不放进世界坐标。

建议美术与关卡先围绕这些占位尺寸出第一轮灰盒素材，再根据试玩结果调整碰撞体，而不是反过来让碰撞体追随精细立绘。

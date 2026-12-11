import { chromium } from "playwright-core";
import fs from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import { pathToFileURL } from "node:url";

const chrome = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const evidence = path.resolve("work/playtest");
const dist = path.resolve("dist");
await fs.mkdir(evidence, { recursive: true });

const server = http.createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    const target = path.join(dist, pathname === "/" ? "index.html" : pathname.slice(1));
    const body = await fs.readFile(target);
    const type = target.endsWith(".html") ? "text/html" : target.endsWith(".js") ? "text/javascript" : target.endsWith(".css") ? "text/css" : "application/octet-stream";
    response.writeHead(200, { "Content-Type": `${type}; charset=utf-8` });
    response.end(body);
  } catch {
    response.writeHead(404).end("Not found");
  }
});
await new Promise((resolve) => server.listen(4175, "127.0.0.1", resolve));

const browser = await chromium.launch({ headless: true, executablePath: chrome });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on("console", (message) => {
  if (message.type() === "error") errors.push(`console: ${message.text()}`);
});
page.on("pageerror", (error) => errors.push(`page: ${error.message}`));

const shot = async (name) => page.screenshot({ path: path.join(evidence, name), fullPage: true });
const snap = () => page.evaluate(() => window.__WHITEBOX_QA__.snapshot());
const teleport = (role, x, y = 560) => page.evaluate(([r, px, py]) => window.__WHITEBOX_QA__.teleport(r, px, py), [role, x, y]);
const key = async (value) => {
  await page.keyboard.down(value);
  await page.waitForTimeout(90);
  await page.keyboard.up(value);
  await page.waitForTimeout(90);
};

await page.goto("http://127.0.0.1:4175/?qa=1", { waitUntil: "networkidle" });
await shot("01-title.png");
await page.getByRole("button", { name: "进入异世界" }).click();
await page.waitForTimeout(250);
const before = await snap();
await page.keyboard.down("d");
await page.waitForTimeout(450);
await page.keyboard.up("d");
const after = await snap();
if (after.cat.x <= before.cat.x + 35) throw new Error("Movement smoke test failed");
await shot("02-intro.png");

await teleport("cat", 620);
await key("e");
await page.waitForTimeout(120);
if (!(await snap()).state.hasCamera) throw new Error("Camera pickup failed");

await teleport("cat", 1650);
await key("f");
await page.waitForTimeout(180);
if (!(await snap()).state.companionRescued) throw new Error("Companion rescue failed");
await key("Tab");
await page.waitForTimeout(120);
if ((await snap()).state.activeRole !== "little") throw new Error("Role switch failed");
await shot("03-companion.png");

await teleport("little", 3230, 575);
await key("e");
await page.waitForTimeout(150);
if (!(await snap()).state.gateOpen) throw new Error("Vent switch failed");
await teleport("little", 4210, 560);
await key("e");
await page.waitForTimeout(180);
if ((await snap()).state.phase !== "search") throw new Error("Beacon transition failed");

await teleport("cat", 4670, 560);
await page.waitForTimeout(160);
if (!(await snap()).state.companionFound) throw new Error("Compass search resolution failed");
await teleport("cat", 5205, 560);
await page.waitForTimeout(180);
if ((await snap()).state.phase !== "boss") throw new Error("Boss start failed");
await shot("04-boss.png");

for (const x of [5350, 5580, 5760]) {
  await teleport("cat", x, 560);
  await page.waitForTimeout(100);
}
if ((await snap()).state.paperAmmo < 2) throw new Error("Perfect-paper pickups failed");
await teleport("cat", 5520, 560);
for (let i = 0; i < 2; i += 1) {
  await page.evaluate(() => window.__WHITEBOX_QA__.readyCamera());
  await key("f");
  await page.waitForTimeout(80);
  await key("e");
  await page.waitForTimeout(520);
}
await page.waitForTimeout(900);
const completed = await snap();
if (completed.state.phase !== "complete") throw new Error(`Boss loop failed: ${completed.state.bossHealth} HP left`);
await shot("05-complete.png");

const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
await mobile.goto("http://127.0.0.1:4175/", { waitUntil: "networkidle" });
await mobile.screenshot({ path: path.join(evidence, "06-mobile-title.png"), fullPage: true });
const touchVisible = await mobile.locator("#touch-controls").evaluate((node) => getComputedStyle(node).display !== "none");
if (!touchVisible) throw new Error("Mobile touch controls are hidden");

const offline = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await offline.goto(`${pathToFileURL(path.resolve("异界回声-白盒-离线版.html")).href}?qa=1`, { waitUntil: "load" });
await offline.waitForFunction(() => Boolean(window.__WHITEBOX_QA__), null, { timeout: 15000 });
await offline.locator("#start-button").evaluate((button) => button.click());
await offline.waitForTimeout(180);
const offlineReady = await offline.evaluate(() => Boolean(window.__WHITEBOX_QA__?.snapshot().state.started));
if (!offlineReady) throw new Error(`Offline single-file build did not start\n${errors.join("\n")}`);
await offline.screenshot({ path: path.join(evidence, "07-offline-smoke.png"), fullPage: true });

await browser.close();
await new Promise((resolve) => server.close(resolve));
if (errors.length) throw new Error(errors.join("\n"));
console.log(JSON.stringify({ ok: true, movementDelta: Math.round(after.cat.x - before.cat.x), finalPhase: completed.state.phase, evidence }, null, 2));

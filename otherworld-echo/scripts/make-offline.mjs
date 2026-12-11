import fs from "node:fs/promises";
import path from "node:path";

const output = path.resolve("异界回声-白盒-离线版.html");
await fs.copyFile(path.resolve("dist/index.html"), output);
console.log(output);

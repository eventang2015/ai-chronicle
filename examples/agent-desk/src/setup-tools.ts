import { randomBytes } from "node:crypto";
import { writeFileSync, existsSync } from "node:fs";
if (!existsSync(".env.tools34"))
  writeFileSync(
    ".env.tools34",
    "DESK_TOOL=" + randomBytes(32).toString("hex") + "\n",
    { mode: 0o600, flag: "wx" },
  );
console.log("Local MCP configuration ready.");

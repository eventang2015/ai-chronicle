import { randomBytes } from "node:crypto";
import { writeFileSync, existsSync } from "node:fs";
if (!existsSync(".env.graph35"))
  writeFileSync(
    ".env.graph35",
    "DESK_GRAPH_PASSWORD=" + randomBytes(32).toString("hex") + "\n",
    { mode: 0o600, flag: "wx" },
  );
console.log("Local graph configuration ready.");

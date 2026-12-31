import { randomBytes } from "node:crypto";
import { writeFileSync, existsSync } from "node:fs";
if (!existsSync(".env.unified36"))
  writeFileSync(
    ".env.unified36",
    "DESK_METER=" +
      randomBytes(32).toString("hex") +
      "\nDESK_EDGE_KEY=" +
      randomBytes(32).toString("hex") +
      "\n",
    { mode: 0o600, flag: "wx" },
  );
console.log("Local gateway configuration ready.");

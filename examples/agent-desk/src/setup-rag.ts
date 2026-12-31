import { randomBytes } from "node:crypto";
import { writeFileSync, existsSync } from "node:fs";
if (!existsSync(".env.rag33"))
  writeFileSync(
    ".env.rag33",
    "DESK_IMPORT=" + randomBytes(32).toString("hex") + "\n",
    { mode: 0o600, flag: "wx" },
  );
console.log("Local importer configuration ready.");

import { generateKeyPairSync, randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
export function pair() {
  return generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
}
if (require.main === module) {
  const env = ".env.desk31",
    key = env + ".key";
  if (existsSync(env) || existsSync(key))
    throw Error("Existing setup. Keep both files for this volume.");
  const { privateKey, publicKey } = pair();
  const vars = ["DESK_ADMIN", "DESK_APP", "DESK_REDIS"].map(
    (name) => name + "=" + randomBytes(32).toString("hex"),
  );
  vars.push("DESK_PUBLIC=" + Buffer.from(publicKey).toString("base64"));
  const options = { mode: 0o600, flag: "wx" };
  writeFileSync(key, privateKey, options);
  writeFileSync(env, vars.join("\n") + "\n", options);
  console.log(
    "Created local exercise config. Keep both .env.desk31 files private.",
  );
}

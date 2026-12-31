import { boot } from "./app";
async function main() {
  const mode = process.env.DESK_MODE ?? "local";
  if (mode !== "api" && mode !== "worker" && mode !== "local")
    throw Error("invalid mode");
  const service = await boot(
    mode,
    3030,
    mode === "api" ? "0.0.0.0" : "127.0.0.1",
  );
  console.log(mode, "training only", service.url);
  let closing = false;
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    await service.close();
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});

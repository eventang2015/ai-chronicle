import { boot } from "./app";
import { exercise } from "./client";
async function main() {
  const server = await boot("local", 0, "127.0.0.1");
  try {
    await exercise(server.url, "r9");
  } finally {
    await server.close();
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});

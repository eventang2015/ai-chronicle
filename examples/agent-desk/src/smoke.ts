import { exercise } from "./client";
exercise("http://127.0.0.1:3030", "r9").catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});

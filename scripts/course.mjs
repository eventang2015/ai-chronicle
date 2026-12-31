import { readFileSync } from "node:fs";
import * as labs from "../src/lessons/play.ts";
export const list = [37, 38, 39, 40].flatMap((version) =>
  JSON.parse(
    readFileSync(
      new URL("../src/lessons/v" + version + ".json", import.meta.url),
      "utf8",
    ),
  ),
);
if (import.meta.main) {
  const n = Number(process.argv[2] || 1),
    i = Number(process.argv[3] || 1);
  const lesson = list[n - 1];
  if (!lesson?.buttons[i - 1])
    throw Error("请输入课程编号 1 到 46 和对应实验组号，从 1 开始。");
  console.log(n, lesson.title, lesson.buttons[i - 1]);
  const [note, data] = labs[lesson.fn](i - 1);
  console.log(note);
  console.table(data);
}

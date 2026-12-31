import a from "./v37.json";
import b from "./v38.json";
import c from "./v39.json";
import d from "./v40.json";
export const chapters = [
  {
    title: "大模型怎样读懂一句话",
    hint: "从分词、注意力到采样，亲手调一次模型里的数字。",
    list: a,
  },
  {
    title: "用 TypeScript 搭出小助手",
    hint: "从收发消息到调工具，先手写最小机制，再在本地跑四个模型。",
    list: b,
  },
  {
    title: "什么时候需要更复杂的架构",
    hint: "跟着一张售后单比较方案，算成本、画边界、判断何时降级。",
    list: c,
  },
  {
    title: "串起知识，准备面试",
    hint: "用术语表、口述题和白板题查缺补漏，最后自己设计一次实验。",
    list: d,
  },
];
export const lessons = chapters.flatMap((x) => x.list);
export type Lesson = (typeof lessons)[number];
export const num = (v: number) => String(v).padStart(2, "0");
export function path(t: Lesson) {
  return "/course/" + t.slug + "/";
}
export const guide =
  "https://github.com/eventang2015/ai-chronicle/blob/main/examples/agent-desk/COURSE.md";

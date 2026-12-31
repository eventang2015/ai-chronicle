import { CalendarDays, ArrowRight } from "lucide-react";
import { schedule } from "../day-progress";
import { read } from "../data";
import titles from "../day-titles.json";
export function PlanSummary() {
  const { active, done, today } = schedule(read);
  const count = done.length;
  return (
    <div className="daily-summary">
      <div>
        <div className="eyebrow">
          <CalendarDays size={18} /> 56 天学习计划　·　{count} / 56
        </div>
        <h2>
          {active
            ? "第 " + active + " 天 · " + titles[active - 1]
            : "56 天任务全部完成"}
        </h2>
        <div className="daily-meter" aria-label={"已完成 " + count + " 天"}>
          {titles.map((_, i) => (
            <i
              key={i}
              data-done={done.includes(i + 1)}
              data-next={active === i + 1}
            />
          ))}
        </div>
        <p>
          {today.length
            ? "今天已打卡 · 第 " + today.join("、") + " 天"
            : active
              ? "每天 60 分钟，按进度接着学。"
              : "回看学习记录与验收结果。"}
        </p>
      </div>
      <a className="primary" href={active ? "/plan/#d" + active : "/plan/#d56"}>
        {active
          ? count || active !== 1
            ? "查看任务"
            : "开始计划"
          : "回顾计划"}{" "}
        <ArrowRight size={18} />
      </a>
    </div>
  );
}

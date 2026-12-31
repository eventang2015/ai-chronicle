import { useState } from "react";
import { roles, credentials, actions, inspect } from "../production";
export function ProductionLab() {
  const [actor, setActor] = useState(0),
    [action, setAction] = useState(0),
    [token, setToken] = useState(0);
  const { endpoint, status, steps } = inspect(
    roles[actor],
    actions[action],
    credentials[token],
  );
  return (
    <div className="prod-box">
      <div className="prod-controls">
        {(
          [
            [
              "选择身份",
              roles.map(
                ([name, tenant, job]) => tenant + " 店 · " + job + " " + name,
              ),
              actor,
              setActor,
            ],
            ["凭证与成员", credentials, token, setToken],
            ["请求操作", actions, action, setAction],
          ] as const
        ).map(([label, options, current, choose]) => (
          <fieldset key={label}>
            <legend>{label}</legend>
            {options.map((option, i) => (
              <button
                key={option}
                aria-pressed={current === i}
                onClick={() => choose(i)}
              >
                {option}
              </button>
            ))}
          </fieldset>
        ))}
      </div>
      <div className="prod-result" aria-live="polite">
        <div className="prod-endpoint">
          <code>{endpoint}</code>
          <b data-ok={status === 200}>{status}</b>
        </div>
        {steps.map(([title, detail, key], i) => (
          <div key={title} className="prod-line">
            <small>0{i + 1}</small>
            <div>
              <a href={"/technology/prod-" + key + "/"}>{title} ↗</a>
              <p>{detail}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

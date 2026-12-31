// Fixture-specific checks. Only the authenticated reviewer makes the final decision.
export function qualityIssues(manual: string, text: string) {
  const issues: string[] = [];
  if (manual.includes("购买凭证") && !/(凭证|小票|收据|发票)/.test(text))
    issues.push("missing_evidence_request");
  if (manual.includes("联系本店") && !/(联系|咨询|联络)/.test(text))
    issues.push("missing_contact");
  if (
    /已(经)?(为您|帮您|为客户)?(补充|提交|办理|发货|退款)|保证.{0,8}(发货|退款|到货)/.test(
      text,
    )
  )
    issues.push("unsupported_action");
  return issues;
}
export class UnusableDraft extends Error {}

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

type Step = {
  id?: string;
  name?: string;
  run?: string;
  if?: string;
  "continue-on-error"?: boolean;
};
const source = readFileSync(
  new URL("../.github/workflows/secret-drift.yml", import.meta.url),
  "utf8",
);
const workflow = Bun.YAML.parse(source) as {
  jobs: {
    audit: {
      permissions?: Record<string, string>;
      steps: Step[];
      "continue-on-error"?: boolean;
    };
  };
};
const job = workflow.jobs.audit;
const steps = job.steps;

describe("secret drift workflow", () => {
  test("installs once before the Cloudflare secret audit", () => {
    const installs = steps.filter((step) => step.run === "bun install --frozen-lockfile");
    expect(installs).toHaveLength(1);
    expect(installs[0]?.id).toBe("install");
    expect(steps.findIndex((step) => step.id === "install")).toBeLessThan(
      steps.findIndex((step) => step.run === "bun run audit:secrets"),
    );
  });

  test("retains the Cloudflare secret audit and retires the Infisical step and OIDC permission", () => {
    const audits = steps.filter((step) => step.run?.startsWith("bun run audit:"));
    expect(audits.map((step) => step.run)).toEqual(["bun run audit:secrets"]);
    expect(audits[0]?.if).toBeUndefined();
    expect(job.permissions).toEqual({ contents: "read" });
    expect(source).not.toContain("audit:infisical");
    expect(source).not.toContain("INFISICAL_MACHINE_IDENTITY_ID");
    expect(source).not.toContain("INFISICAL_OIDC_AUDIENCE");
    expect(source).not.toContain("id-token");
  });

  test("neither audit nor setup failure is converted into job success", () => {
    expect(job["continue-on-error"]).toBeUndefined();
    for (const step of steps) expect(step["continue-on-error"]).toBeUndefined();
    expect(source).not.toContain("|| true");
  });
});

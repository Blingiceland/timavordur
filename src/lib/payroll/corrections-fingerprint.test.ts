import { describe, it, expect } from "vitest";
import { fingerprintInput, punchesWhenFiled, type RecordedPunch } from "./corrections";

const at = (iso: string) => Date.parse(iso);
const p = (id: string, type: "in" | "out", iso: string, extra: Partial<RecordedPunch> = {}): RecordedPunch =>
  ({ id, type, at: at(iso), correctionId: null, supersededBy: null, ...extra });

// An employee who never clocked in files one request per day. Approving Friday's
// request creates punches inside Saturday's fingerprint window; Saturday's request
// must still be approvable — only a change on Saturday itself should stop it.
describe("punchesWhenFiled — the punches a request's fingerprint saw when it was filed", () => {
  const friday = [p("corr_F_in", "in", "2026-11-06T16:30:00Z", { correctionId: "F" }), p("corr_F_out", "out", "2026-11-07T03:15:00Z", { correctionId: "F" })];
  const clock = [p("a", "in", "2026-11-07T15:58:00Z"), p("b", "out", "2026-11-08T04:53:00Z")];

  it("leaves out the punches a later-approved request for another day created", () => {
    expect(punchesWhenFiled([...friday, ...clock], new Set(["F"]))).toEqual(clock);
  });

  it("restores a punch that a later-approved request for another day superseded", () => {
    const superseded = clock.map((x) => ({ ...x, supersededBy: "F" }));
    expect(punchesWhenFiled(superseded, new Set(["F"]))).toEqual(clock);
  });

  it("keeps everything else as it is, including changes on the request's own day", () => {
    const ownDay = [p("corr_S_in", "in", "2026-11-07T16:00:00Z", { correctionId: "S" }), { ...clock[0], supersededBy: "S" }];
    expect(punchesWhenFiled([...friday, ...ownDay], new Set(["F"]))).toEqual(ownDay);
    expect(punchesWhenFiled(clock, new Set())).toEqual(clock);
  });

  it("recognises a correction punch by its id when the field is missing (requests approved by older code)", () => {
    const legacy: RecordedPunch[] = [{ id: "corr_OLD_in", type: "in", at: at("2026-11-06T16:30:00Z") }, { id: "corr_OLD_out", type: "out", at: at("2026-11-07T03:15:00Z") }, ...clock];
    expect(punchesWhenFiled(legacy, new Set(["OLD"]))).toEqual(clock);
  });
});

describe("fingerprintInput — what the request fingerprint hashes", () => {
  it("is one entry per punch in the given order, superseded ones marked", () => {
    const list = [p("a", "in", "2026-11-07T15:58:00Z"), p("b", "out", "2026-11-08T04:53:00Z", { supersededBy: "X" })];
    expect(fingerprintInput(list)).toBe(`a:in:${at("2026-11-07T15:58:00Z")};b:out:${at("2026-11-08T04:53:00Z")}:x;`);
  });
});

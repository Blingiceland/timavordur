import { describe, it, expect } from "vitest";
import { birthDateFromKennitala } from "./validation";

describe("birthDateFromKennitala", () => {
  it("reads day, month, year and century from a personal kennitala", () => {
    expect(birthDateFromKennitala("1506902399")).toBe("1990-06-15");
    expect(birthDateFromKennitala("150690-2399")).toBe("1990-06-15");
    expect(birthDateFromKennitala(" 150690-2399 ")).toBe("1990-06-15");
    expect(birthDateFromKennitala("1201002390")).toBe("2000-01-12"); // century digit 0 → 2000s
    expect(birthDateFromKennitala("3112891239")).toBe("1989-12-31");
  });

  it("gives nothing for a company kennitala, an impossible date or junk", () => {
    expect(birthDateFromKennitala("4701692759")).toBeNull(); // day + 40 = a company
    expect(birthDateFromKennitala("3002991239")).toBeNull(); // 30 February
    expect(birthDateFromKennitala("0706934615")).toBeNull(); // unknown century digit 5
    expect(birthDateFromKennitala("")).toBeNull();
    expect(birthDateFromKennitala(undefined)).toBeNull();
    expect(birthDateFromKennitala(null)).toBeNull();
    expect(birthDateFromKennitala("12345")).toBeNull();
  });
});

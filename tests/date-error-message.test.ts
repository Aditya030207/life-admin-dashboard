import { expect, it } from "vitest";
import { dateSchema } from "../src/domain";

it("keeps the date validation message for invalid and unsupported calendar dates", () => {
  for (const value of ["0000-01-01", "2026-02-30", "not-a-date"]) {
    const result = dateSchema.safeParse(value);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toBe("Choose a valid date");
    }
  }
  for (const value of ["0001-01-01", "9999-12-31", "2028-02-29"]) {
    expect(dateSchema.safeParse(value).success).toBe(true);
  }
});

import { describe, it, expect } from "vitest";
import { validateCategoryName } from "../expense-categories";

describe("validateCategoryName", () => {
  it("rejects blank names", () => {
    expect(validateCategoryName("   ", [])).toBe("Category name is required");
  });
  it("rejects duplicates ignoring case", () => {
    expect(validateCategoryName("travel", ["Travel"])).toBe("A category with that name already exists");
  });
  it("rejects the reserved Unassigned name", () => {
    expect(validateCategoryName("UNASSIGNED", [])).toBe('"Unassigned" is reserved');
  });
  it("allows renaming a category to a new casing of itself", () => {
    expect(validateCategoryName("TRAVEL", ["Travel"], "Travel")).toBeNull();
  });
});

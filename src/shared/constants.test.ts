import { describe, expect, it } from "vitest";
import { APP_NAME } from "./constants";

describe("APP_NAME", () => {
  it("identifies the app", () => {
    expect(APP_NAME).toBe("Font Vault");
  });
});

import { describe, expect, it } from "vitest";
import { RELEASE_PACKAGE_URL } from "../../bridge/src/launch";
import { BRIDGE_PACKAGE_URL, BRIDGE_START_COMMAND } from "../src/shared/bridge-command";

describe("the bridge command the panel shows", () => {
  it("is the release's own package, the same address the bridge prints, never `npm run bridge`", () => {
    expect(BRIDGE_PACKAGE_URL).toBe(RELEASE_PACKAGE_URL);
    expect(BRIDGE_START_COMMAND).toBe(`npx --package=${RELEASE_PACKAGE_URL} anymcp-bridge`);
    expect(BRIDGE_START_COMMAND).not.toMatch(/npm run/);
  });
});

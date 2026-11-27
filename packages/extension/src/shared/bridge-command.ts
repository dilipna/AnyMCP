// The command that starts the bridge for someone who installed the extension (from the Chrome Web Store or a release
// ZIP): it downloads this version's bridge from its GitHub release. `npm run bridge` only works inside a copy of the
// source code, and the panel said that until 2026-11-27, which a store user (and the store reviewer) cannot follow.
// The bridge itself prints the same address (packages/bridge/src/launch.ts); a unit test keeps the two equal.
import { ANYMCP_VERSION } from "anymcp-protocol";

export const BRIDGE_PACKAGE_URL = `https://github.com/dilipna/AnyMCP/releases/download/v${ANYMCP_VERSION}/dilipna-anymcp-bridge-${ANYMCP_VERSION}.tgz`;
export const BRIDGE_START_COMMAND = `npx --package=${BRIDGE_PACKAGE_URL} anymcp-bridge`;

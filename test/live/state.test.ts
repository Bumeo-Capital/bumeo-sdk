import { expect, test } from "vitest";
import { createBumeoClient } from "../../src/index";

// columbus-5 went Live on 2026-12-07 at height 31619695. A node that still answers otherwise is stale or wrong.
test.each(["https://tc-lcd.luncgoblins.com", "https://terra-classic-lcd.publicnode.com", "https://lcd.terra-classic.hexxagon.io"])("columbus-5 is live on %s", async (lcd) => {
  const { staking } = createBumeoClient({ lcd }).juris;
  expect(await staking.state()).toBe("live");
  expect((await staking.rewardDenoms()).length).toBeGreaterThan(0);
}, 30_000);

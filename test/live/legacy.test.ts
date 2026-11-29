import { expect, test } from "vitest";
import { createBumeoClient } from "../../src/index";

// The legacy error text decides the state, so it is checked against the real nodes until the cutover.
test.each(["https://tc-lcd.luncgoblins.com", "https://terra-classic-lcd.publicnode.com", "https://lcd.terra-classic.hexxagon.io"])("columbus-5 is legacy on %s", async (lcd) => {
  expect(await createBumeoClient({ lcd }).juris.staking.state()).toBe("legacy");
}, 30_000);

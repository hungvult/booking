import {
  computeRemainingSeats,
  computeScheduleAvailability,
} from "./schedule-availability.util";

describe("schedule-availability.util", () => {
  it("derives DISABLED, FULL, OPEN availability states and remaining seats", () => {
    expect(computeScheduleAvailability(false, 10, 0)).toBe("DISABLED");
    expect(computeScheduleAvailability(false, 10, 10)).toBe("DISABLED");
    expect(computeScheduleAvailability(true, 4, 4)).toBe("FULL");
    expect(computeScheduleAvailability(true, 4, 5)).toBe("FULL");
    expect(computeScheduleAvailability(true, 4, 1)).toBe("OPEN");

    expect(computeRemainingSeats(10, 3)).toBe(7);
    expect(computeRemainingSeats(4, 4)).toBe(0);
    expect(computeRemainingSeats(4, 6)).toBe(0);
  });
});

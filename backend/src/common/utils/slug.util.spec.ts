import { slugifyName } from "./slug.util";

describe("slugifyName", () => {
  it("normalizes ASCII and Vietnamese text into lowercase hyphenated slugs", () => {
    expect(slugifyName("Wellness & Spa")).toBe("wellness-spa");
    expect(slugifyName("Gym theo buổi")).toBe("gym-theo-buoi");
    expect(slugifyName("Đặt phòng đặc biệt 60 phút")).toBe(
      "dat-phong-dac-biet-60-phut",
    );
  });

  it("strips leading/trailing punctuation and returns empty string when no alphanumeric characters exist", () => {
    expect(slugifyName("  -- Private   Court !!  ")).toBe("private-court");
    expect(slugifyName("--- !!! ---")).toBe("");
  });
});

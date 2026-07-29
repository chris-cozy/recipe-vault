import { describe, expect, it } from "vitest";
import { accentPaletteForHue } from "./backgroundUtils";

describe("background utilities", () => {
  it("normalizes hues and produces a complete light palette", () => {
    expect(accentPaletteForHue(388, "light")).toMatchObject({
      accent: "hsl(28 78% 42%)",
      accentStrong: "hsl(28 76% 34%)"
    });
  });

  it("produces a brighter accent for dark glass surfaces", () => {
    const palette = accentPaletteForHue(210, "dark");
    expect(palette.accent).toBe("hsl(210 78% 68%)");
    expect(palette.accentRgb.split(" ")).toHaveLength(3);
    expect(["#10181d", "#ffffff"]).toContain(palette.accentContrast);
  });
});

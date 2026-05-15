import { describe, expect, it } from "vitest";
import { aggregateNutrition, normalizeTagKey, normalizeTags, recipeNutritionForServings, scaleIngredient, sundayOfWeek, weekDateRange, weeklyPlanDays, weeklyPlanNutrition } from "./index";

describe("recipe math", () => {
  it("scales ingredient quantities by serving count", () => {
    const scaled = scaleIngredient({ id: "1", name: "Rice", quantity: 1.5, unit: "cup" }, 4, 6);
    expect(scaled.quantity).toBe(2.25);
  });

  it("uses ingredient nutrition before recipe fallback", () => {
    const total = recipeNutritionForServings(
      {
        servings: 2,
        nutrition: { calories: 1000 },
        ingredients: [
          { id: "1", name: "Tofu", quantity: 1, unit: "block", nutrition: { calories: 400, protein: 40 } }
        ]
      },
      1
    );
    expect(total).toEqual({ calories: 200, protein: 20 });
  });

  it("aggregates available macros", () => {
    expect(aggregateNutrition([{ calories: 100, protein: 10 }, { calories: 50, fat: 3 }])).toEqual({
      calories: 150,
      protein: 10,
      fat: 3
    });
  });

  it("normalizes tags and prevents duplicate casing or whitespace", () => {
    expect(normalizeTags([" Meal   Prep ", "meal prep", "Dinner"])).toEqual(["Dinner", "Meal Prep"]);
    expect(normalizeTagKey(" Meal   Prep ")).toBe("meal prep");
  });

  it("normalizes arbitrary dates to Sunday week starts", () => {
    expect(sundayOfWeek("2026-05-14")).toBe("2026-05-10");
    expect(weekDateRange("2026-05-14")).toEqual({ start: "2026-05-10", end: "2026-05-16" });
    expect(weeklyPlanDays("2026-05-14").map((day) => day.dayKey)).toEqual([
      "sunday",
      "monday",
      "tuesday",
      "wednesday",
      "thursday",
      "friday",
      "saturday"
    ]);
  });

  it("aggregates weekly nutrition from assigned templates", () => {
    expect(
      weeklyPlanNutrition(
        [{ customDayId: "a" }, { customDayId: "b" }, { customDayId: "a" }],
        [
          { id: "a", nutrition: { calories: 100, protein: 10 } },
          { id: "b", nutrition: { calories: 50, carbs: 8 } }
        ]
      )
    ).toEqual({ calories: 250, protein: 20, carbs: 8 });
  });
});

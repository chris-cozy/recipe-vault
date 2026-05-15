import { describe, expect, it } from "vitest";
import type { RecipeSummary } from "@recipe-vault/shared";
import {
  ingredientDraftsToInput,
  instructionDraftsToInput,
  addCreatableTag,
  buildFilterChips,
  clearFiltersPreservingSort,
  filterPanelPreferenceKey,
  filterToggleLabel,
  formatWeekRange,
  libraryLayoutPreferenceKey,
  moveItem,
  pruneInvalidFilters,
  readFilterPanelPreference,
  readLibraryLayoutPreference,
  readThemePreference,
  removeFilterChip,
  sortRecipeSummaries,
  themePreferenceKey,
  writeFilterPanelPreference,
  writeLibraryLayoutPreference,
  writeThemePreference
} from "./formUtils";

describe("form utilities", () => {
  it("converts structured ingredient drafts to recipe input ingredients", () => {
    expect(
      ingredientDraftsToInput([
        { id: "1", name: " jasmine rice ", quantity: "2", unit: "cups", notes: "rinsed" },
        { id: "2", name: "", quantity: "4", unit: "oz", notes: "" },
        { id: "3", name: "salt", quantity: "not-a-number", unit: "", notes: "" }
      ])
    ).toEqual([
      { name: "jasmine rice", quantity: 2, unit: "cups", notes: "rinsed" },
      { name: "salt", quantity: 1, unit: "unit", notes: undefined }
    ]);
  });

  it("reorders instruction drafts and produces nonblank instructions", () => {
    const reordered = moveItem(
      [
        { id: "1", text: "Prep" },
        { id: "2", text: "Cook" },
        { id: "3", text: "  " }
      ],
      1,
      0
    );

    expect(instructionDraftsToInput(reordered)).toEqual(["Cook", "Prep"]);
  });

  it("defaults and persists the library layout preference", () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value)
    };

    expect(readLibraryLayoutPreference(storage)).toBe("split");
    writeLibraryLayoutPreference(storage, "modal");
    expect(values.get(libraryLayoutPreferenceKey)).toBe("modal");
    expect(readLibraryLayoutPreference(storage)).toBe("modal");
  });

  it("defaults and persists the detailed filter panel preference", () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value)
    };

    expect(readFilterPanelPreference(storage)).toBe(true);
    writeFilterPanelPreference(storage, false);
    expect(values.get(filterPanelPreferenceKey)).toBe("false");
    expect(readFilterPanelPreference(storage)).toBe(false);
  });

  it("defaults and persists the theme preference", () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value)
    };

    expect(readThemePreference(storage)).toBe("light");
    writeThemePreference(storage, "dark");
    expect(values.get(themePreferenceKey)).toBe("dark");
    expect(readThemePreference(storage)).toBe("dark");
    values.set(themePreferenceKey, "sepia");
    expect(readThemePreference(storage)).toBe("light");
  });

  it("adds creatable tags without casing duplicates", () => {
    expect(addCreatableTag(["Meal Prep"], " meal   prep ")).toEqual(["Meal Prep"]);
    expect(addCreatableTag(["Meal Prep"], "Weeknight")).toEqual(["Meal Prep", "Weeknight"]);
  });

  it("builds and removes multi-select active filter chips", () => {
    const filters = { search: "rice", favorite: true, mealTypes: ["Dinner"], cuisines: ["Thai"], tags: ["vegan"], includeIngredients: ["tofu"] };
    expect(buildFilterChips(filters).map((chip) => chip.label)).toEqual([
      "Search: rice",
      "Favorites",
      "Meal: Dinner",
      "Cuisine: Thai",
      "Tag: vegan",
      "Includes: tofu"
    ]);
    expect(removeFilterChip(filters, "mealType:Dinner")).toEqual({
      search: "rice",
      favorite: true,
      mealTypes: [],
      cuisines: ["Thai"],
      tags: ["vegan"],
      includeIngredients: ["tofu"]
    });
  });

  it("clears filters while preserving sort, prunes invalid source values, and labels filter counts", () => {
    const filters = {
      search: "rice",
      favorite: true,
      mealTypes: ["Dinner", "Snack"],
      cuisines: ["Thai", "Martian"],
      tags: ["vegan", "gone"],
      includeIngredients: ["tofu"],
      excludeIngredients: ["butter"],
      sort: "rating" as const
    };

    expect(filterToggleLabel(3)).toBe("Filters (3)");
    expect(clearFiltersPreservingSort(filters)).toMatchObject({ search: "", favorite: false, sort: "rating", includeIngredients: [] });
    expect(
      pruneInvalidFilters(filters, {
        mealTypes: ["Dinner"],
        cuisines: ["Thai"],
        tags: ["Vegan"]
      })
    ).toMatchObject({
      mealTypes: ["Dinner"],
      cuisines: ["Thai"],
      tags: ["vegan"],
      includeIngredients: ["tofu"],
      excludeIngredients: ["butter"]
    });
  });

  it("formats week ranges and sorts recipes", () => {
    expect(formatWeekRange("2026-05-14")).toBe("2026-05-10 to 2026-05-16");
    const recipes = [
      recipeSummary({ name: "B", favorite: false, rating: 5, cookTimeMinutes: 30, updatedAt: "2026-01-01T00:00:00.000Z" }),
      recipeSummary({ name: "A", favorite: true, rating: 3, cookTimeMinutes: 10, updatedAt: "2026-01-02T00:00:00.000Z" })
    ];
    expect(sortRecipeSummaries(recipes, "default").map((recipe) => recipe.name)).toEqual(["A", "B"]);
    expect(sortRecipeSummaries(recipes, "name").map((recipe) => recipe.name)).toEqual(["A", "B"]);
    expect(sortRecipeSummaries(recipes, "rating").map((recipe) => recipe.name)).toEqual(["B", "A"]);
    expect(sortRecipeSummaries(recipes, "cookTime").map((recipe) => recipe.name)).toEqual(["A", "B"]);
    expect(sortRecipeSummaries(recipes, "updated").map((recipe) => recipe.name)).toEqual(["A", "B"]);
  });
});

function recipeSummary(overrides: Partial<RecipeSummary> = {}): RecipeSummary {
  return {
    id: "id",
    name: "Recipe",
    description: "Description",
    servings: 2,
    cookTimeMinutes: 20,
    mealType: "Dinner",
    cuisine: "American",
    tags: [],
    rating: 4,
    favorite: false,
    ingredientNames: [],
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides
  };
}

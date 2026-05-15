import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { normalizeTagKey } from "@recipe-vault/shared";
import { RecipeVaultStore } from "./db.js";

describe("RecipeVaultStore", () => {
  it("creates recipes, filters favorites, and sorts by cook time", () => {
    const store = testStore();
    const recipe = store.createRecipe(testRecipe({ name: "Test Curry", cookTimeMinutes: 20, favorite: true }));
    store.createRecipe(testRecipe({ name: "Slow Stew", cookTimeMinutes: 90, favorite: false }));

    expect(store.getRecipe(recipe.id)?.name).toBe("Test Curry");
    expect(store.listRecipes({ favorite: true }).some((item) => item.id === recipe.id)).toBe(true);
    expect(store.listRecipes({ sort: "cookTime" }).map((item) => item.name)[0]).toBe("Test Curry");
    store.close();
  });

  it("supports multi-select recipe filters and configurable match modes", () => {
    const store = testStore();
    const tofu = store.createRecipe(
      testRecipe({
        name: "Tofu Bowl",
        mealType: "Lunch",
        cuisine: "Japanese",
        tags: ["quick", "vegan"],
        ingredients: [{ name: "tofu", quantity: 1, unit: "block" }]
      })
    );
    const curry = store.createRecipe(
      testRecipe({
        name: "Chickpea Curry",
        mealType: "Dinner",
        cuisine: "Indian",
        tags: ["vegan"],
        ingredients: [
          { name: "chickpeas", quantity: 2, unit: "cups" },
          { name: "coconut milk", quantity: 1, unit: "cup" }
        ]
      })
    );
    store.createRecipe(
      testRecipe({
        name: "Butter Toast",
        mealType: "Breakfast",
        cuisine: "American",
        tags: ["quick"],
        ingredients: [{ name: "butter", quantity: 1, unit: "tbsp" }]
      })
    );

    expect(store.listRecipes({ mealTypes: ["Lunch", "Dinner"] }).map((recipe) => recipe.id)).toEqual(expect.arrayContaining([tofu.id, curry.id]));
    expect(store.listRecipes({ cuisines: ["Japanese", "Indian"] }).map((recipe) => recipe.id)).toEqual(expect.arrayContaining([tofu.id, curry.id]));
    expect(store.listRecipes({ tags: ["quick", "vegan"], tagMatchMode: "and" }).map((recipe) => recipe.id)).toContain(tofu.id);
    expect(store.listRecipes({ tags: ["quick", "vegan"], tagMatchMode: "and" }).map((recipe) => recipe.id)).not.toContain(curry.id);
    expect(store.listRecipes({ includeIngredients: ["tofu", "chickpeas"], ingredientMatchMode: "or" }).map((recipe) => recipe.id)).toEqual(
      expect.arrayContaining([tofu.id, curry.id])
    );
    expect(store.listRecipes({ includeIngredients: ["chickpeas", "coconut"], ingredientMatchMode: "and" }).map((recipe) => recipe.id)).toContain(curry.id);
    expect(store.listRecipes({ excludeIngredients: ["butter"] }).some((recipe) => recipe.name === "Butter Toast")).toBe(false);
    store.close();
  });

  it("deletes collections without deleting recipes", () => {
    const store = testStore();
    const recipe = store.createRecipe(testRecipe({ name: "Collection Keeper" }));
    const collection = store.createCollection({ name: "Temporary" });
    store.addRecipeToCollection(collection.id, recipe.id);

    expect(store.deleteCollection(collection.id)).toBe(true);
    expect(store.getRecipe(recipe.id)?.name).toBe("Collection Keeper");
    expect(store.listCollections().some((item) => item.id === collection.id)).toBe(false);
    store.close();
  });

  it("renames, merges, and deletes tags", () => {
    const store = testStore();
    store.createRecipe(testRecipe({ name: "Tag One", tags: ["Meal Prep"] }));
    store.createRecipe(testRecipe({ name: "Tag Two", tags: ["weeknight"] }));
    const mealPrep = store.listTags().find((tag) => normalizeTagKey(tag.name) === "meal prep");
    const weeknight = store.listTags().find((tag) => tag.name === "weeknight");

    expect(mealPrep).toBeTruthy();
    const renamed = store.updateTag(mealPrep!.id, "meal    prep");
    expect(renamed?.name).toBe("meal prep");

    const merged = store.updateTag(renamed!.id, "weeknight");
    expect(merged?.id).toBe(weeknight?.id);
    expect(store.listTags().filter((tag) => tag.name.toLowerCase() === "weeknight")).toHaveLength(1);
    expect(store.deleteTag(weeknight!.id)).toBe(true);
    expect(store.listTags().some((tag) => tag.id === weeknight!.id)).toBe(false);
    store.close();
  });

  it("validates custom days and aggregates weekly nutrition", () => {
    const store = testStore();
    const breakfast = store.createRecipe(testRecipe({ name: "Breakfast", mealType: "Breakfast", nutrition: { calories: 300, protein: 20 } }));
    const dinner = store.createRecipe(testRecipe({ name: "Dinner", mealType: "Dinner", nutrition: { calories: 500, protein: 30 } }));

    expect(() => store.createCustomDayTemplate({ name: "Empty Day" })).toThrow("At least one meal recipe is required");
    const template = store.createCustomDayTemplate({ name: "Full Day", breakfastRecipeId: breakfast.id, dinnerRecipeId: dinner.id });
    const plan = store.createWeeklyMealPlan({ name: "Test Week", weekStartDate: "2026-05-14", days: { monday: template.id, tuesday: template.id } });

    expect(plan.weekStartDate).toBe("2026-05-10");
    expect(plan.nutrition).toEqual({ calories: 1600, protein: 100 });
    expect(store.updateCustomDayTemplate(template.id, { breakfastRecipeId: undefined })?.breakfastRecipeId).toBeUndefined();
    store.close();
  });

  it("updates timestamps and clears weekly references when deleting custom days", async () => {
    const store = testStore();
    const recipe = store.createRecipe(testRecipe({ name: "Dinner", nutrition: { calories: 500 } }));
    const template = store.createCustomDayTemplate({ name: "Dinner Day", dinnerRecipeId: recipe.id });
    const plan = store.createWeeklyMealPlan({ name: "Test Week", weekStartDate: "2026-05-14", days: { sunday: template.id } });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const updated = store.updateWeeklyMealPlan(plan.id, { name: "Updated Week" });

    expect(Date.parse(updated!.updatedAt)).toBeGreaterThan(Date.parse(plan.updatedAt));
    expect(store.deleteCustomDayTemplate(template.id)).toBe(true);
    expect(store.getWeeklyMealPlan(plan.id)?.days.every((day) => !day.customDayId)).toBe(true);
    expect(store.getRecipe(recipe.id)).toBeTruthy();
    store.close();
  });

  it("summarizes recipe deletion impact and cleans dependent references", () => {
    const store = testStore();
    const deleted = store.createRecipe(testRecipe({ name: "Delete Me", nutrition: { calories: 100 } }));
    const survivor = store.createRecipe(testRecipe({ name: "Keep Me", nutrition: { calories: 300 } }));
    const collection = store.createCollection({ name: "Uses recipe" });
    store.addRecipeToCollection(collection.id, deleted.id);
    const emptyAfterDelete = store.createCustomDayTemplate({ name: "Only Deleted", dinnerRecipeId: deleted.id });
    const stillValid = store.createCustomDayTemplate({ name: "Mixed Day", breakfastRecipeId: deleted.id, dinnerRecipeId: survivor.id });
    const plan = store.createWeeklyMealPlan({
      name: "Deletion Week",
      weekStartDate: "2026-05-14",
      days: { sunday: emptyAfterDelete.id, monday: stillValid.id }
    });

    expect(store.getRecipeDeleteImpact(deleted.id)).toEqual({
      collectionCount: 1,
      customDayTemplateCount: 2,
      weeklyPlanDayCount: 2
    });
    expect(store.deleteRecipe(deleted.id)).toBe(true);
    expect(store.getRecipe(deleted.id)).toBeUndefined();
    expect(store.listCollections().find((item) => item.id === collection.id)?.recipeIds).toEqual([]);
    expect(store.getCustomDayTemplate(emptyAfterDelete.id)).toBeUndefined();
    expect(store.getCustomDayTemplate(stillValid.id)?.dinnerRecipeId).toBe(survivor.id);
    expect(store.getCustomDayTemplate(stillValid.id)?.breakfastRecipeId).toBeUndefined();
    const updatedPlan = store.getWeeklyMealPlan(plan.id);
    expect(updatedPlan?.days.find((day) => day.dayKey === "sunday")?.customDayId).toBeUndefined();
    expect(updatedPlan?.days.find((day) => day.dayKey === "monday")?.customDayId).toBe(stillValid.id);
    store.close();
  });
});

function testStore() {
  const dir = mkdtempSync(path.join(tmpdir(), "recipe-vault-"));
  return new RecipeVaultStore(path.join(dir, "test.sqlite"));
}

function testRecipe(overrides: Partial<Parameters<RecipeVaultStore["createRecipe"]>[0]> = {}) {
  return {
    name: "Test Recipe",
    description: "A simple recipe",
    ingredients: [{ name: "chickpeas", quantity: 2, unit: "cups" }],
    instructions: ["Simmer everything."],
    servings: 2,
    cookTimeMinutes: 20,
    mealType: "Dinner",
    cuisine: "American",
    tags: ["test"],
    rating: 4,
    favorite: false,
    nutrition: { calories: 400, protein: 18 },
    ...overrides
  };
}

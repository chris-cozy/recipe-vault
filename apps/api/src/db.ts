import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import type {
  Collection,
  CustomDayTemplate,
  CustomDayTemplateInput,
  DayKey,
  FilterMatchMode,
  Ingredient,
  Nutrition,
  Recipe,
  RecipeDeleteImpact,
  RecipeInput,
  RecipeSort,
  RecipeSummary,
  Tag,
  WeeklyMealPlan,
  WeeklyMealPlanInput,
  WeeklyMealPlanUpdate
} from "@recipe-vault/shared";
import {
  customDayNutrition,
  dayKeys,
  normalizeTagKey,
  normalizeTagName,
  normalizeTags,
  recipeNutritionForServings,
  sundayOfWeek,
  weeklyPlanDays,
  weeklyPlanNutrition
} from "@recipe-vault/shared";
import { databasePath, ensureLocalDirs } from "./paths.js";
import { seedRecipes } from "./seed.js";

type Row = Record<string, unknown>;

export interface RecipeFilters {
  search?: string;
  favorite?: boolean;
  mealTypes?: string[];
  cuisines?: string[];
  tags?: string[];
  includeIngredients?: string[];
  excludeIngredients?: string[];
  tagMatchMode?: FilterMatchMode;
  ingredientMatchMode?: FilterMatchMode;
  sort?: RecipeSort;
}

export class RecipeVaultStore {
  private db: DatabaseSync;

  constructor(filename = databasePath) {
    ensureLocalDirs();
    this.db = new DatabaseSync(filename);
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.migrate();
    this.seed();
  }

  close() {
    this.db.close();
  }

  listRecipes(filters: RecipeFilters = {}): RecipeSummary[] {
    return sortRecipes(
      this.allRecipes()
        .map(toSummary)
        .filter((recipe) => matchesFilters(recipe, filters)),
      filters.sort ?? "default"
    );
  }

  getRecipe(id: string): Recipe | undefined {
    return this.hydrateRecipe(this.recipeRow(id));
  }

  createRecipe(input: RecipeInput): Recipe {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.insertRecipe(id, input, now, now);
    return this.getRecipe(id) as Recipe;
  }

  updateRecipe(id: string, input: Partial<RecipeInput>): Recipe | undefined {
    const existing = this.getRecipe(id);
    if (!existing) return undefined;
    const merged: RecipeInput = {
      name: input.name ?? existing.name,
      imageUrl: input.imageUrl ?? existing.imageUrl,
      description: input.description ?? existing.description,
      ingredients: input.ingredients ?? existing.ingredients.map(({ id: _id, ...ingredient }) => ingredient),
      instructions: input.instructions ?? existing.instructions.map((step) => step.text),
      servings: input.servings ?? existing.servings,
      cookTimeMinutes: input.cookTimeMinutes ?? existing.cookTimeMinutes,
      mealType: input.mealType ?? existing.mealType,
      cuisine: input.cuisine ?? existing.cuisine,
      tags: input.tags ?? existing.tags,
      rating: input.rating ?? existing.rating,
      favorite: input.favorite ?? existing.favorite,
      nutrition: input.nutrition ?? existing.nutrition
    };

    this.db.exec("BEGIN;");
    try {
      this.db
        .prepare(
          `UPDATE recipes
           SET name = ?, image_url = ?, description = ?, servings = ?, cook_time_minutes = ?, meal_type = ?,
               cuisine = ?, rating = ?, favorite = ?, nutrition_json = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          merged.name,
          merged.imageUrl ?? null,
          merged.description,
          merged.servings,
          merged.cookTimeMinutes,
          merged.mealType,
          merged.cuisine,
          merged.rating,
          merged.favorite ? 1 : 0,
          stringifyJson(merged.nutrition),
          new Date().toISOString(),
          id
        );
      this.replaceChildren(id, merged);
      this.db.exec("COMMIT;");
    } catch (error) {
      this.db.exec("ROLLBACK;");
      throw error;
    }
    return this.getRecipe(id);
  }

  getRecipeDeleteImpact(id: string): RecipeDeleteImpact | undefined {
    if (!this.getRecipe(id)) return undefined;
    const collection = this.db.prepare("SELECT COUNT(*) AS count FROM collection_recipes WHERE recipe_id = ?").get(id) as { count: number };
    const customDay = this.db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM custom_day_templates
         WHERE breakfast_recipe_id = ? OR lunch_recipe_id = ? OR dinner_recipe_id = ?`
      )
      .get(id, id, id) as { count: number };
    const weeklyPlanDay = this.db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM weekly_meal_plan_days
         WHERE custom_day_id IN (
           SELECT id
           FROM custom_day_templates
           WHERE breakfast_recipe_id = ? OR lunch_recipe_id = ? OR dinner_recipe_id = ?
         )`
      )
      .get(id, id, id) as { count: number };

    return {
      collectionCount: Number(collection.count),
      customDayTemplateCount: Number(customDay.count),
      weeklyPlanDayCount: Number(weeklyPlanDay.count)
    };
  }

  deleteRecipe(id: string): boolean {
    if (!this.getRecipe(id)) return false;
    const affectedTemplates = this.db
      .prepare(
        `SELECT id
         FROM custom_day_templates
         WHERE breakfast_recipe_id = ? OR lunch_recipe_id = ? OR dinner_recipe_id = ?`
      )
      .all(id, id, id) as Row[];

    this.db.exec("BEGIN;");
    try {
      this.db.prepare("DELETE FROM recipes WHERE id = ?").run(id);
      for (const template of affectedTemplates) {
        this.deleteCustomDayTemplateIfEmpty(String(template.id));
      }
      this.db.exec("COMMIT;");
      return true;
    } catch (error) {
      this.db.exec("ROLLBACK;");
      throw error;
    }
  }

  listTags(): Tag[] {
    const rows = this.db
      .prepare(
        `SELECT tags.id, tags.name, COUNT(recipe_tags.recipe_id) AS recipe_count
         FROM tags
         LEFT JOIN recipe_tags ON recipe_tags.tag_id = tags.id
         GROUP BY tags.id, tags.name
         ORDER BY LOWER(tags.name) ASC`
      )
      .all() as Row[];
    return rows.map((row) => ({ id: String(row.id), name: String(row.name), recipeCount: Number(row.recipe_count) }));
  }

  updateTag(id: string, name: string): Tag | undefined {
    const existing = this.tagRow(id);
    const normalized = normalizeTagName(name);
    if (!existing || !normalized) return undefined;

    const existingKey = normalizeTagKey(String(existing.name));
    const nextKey = normalizeTagKey(normalized);
    const conflict = this.db.prepare("SELECT * FROM tags WHERE LOWER(name) = LOWER(?) AND id != ?").get(normalized, id) as Row | undefined;

    this.db.exec("BEGIN;");
    try {
      if (conflict) {
        this.db
          .prepare(
            `INSERT OR IGNORE INTO recipe_tags (recipe_id, tag_id)
             SELECT recipe_id, ? FROM recipe_tags WHERE tag_id = ?`
          )
          .run(conflict.id, id);
        this.db.prepare("DELETE FROM recipe_tags WHERE tag_id = ?").run(id);
        this.db.prepare("DELETE FROM tags WHERE id = ?").run(id);
        this.db.exec("COMMIT;");
        return this.listTags().find((tag) => tag.id === String(conflict.id));
      }

      this.db.prepare("UPDATE tags SET name = ? WHERE id = ?").run(existingKey === nextKey ? normalized : normalized, id);
      this.db.exec("COMMIT;");
      return this.listTags().find((tag) => tag.id === id);
    } catch (error) {
      this.db.exec("ROLLBACK;");
      throw error;
    }
  }

  deleteTag(id: string): boolean {
    const result = this.db.prepare("DELETE FROM tags WHERE id = ?").run(id);
    return result.changes > 0;
  }

  listCollections(): Collection[] {
    const rows = this.db.prepare("SELECT * FROM collections ORDER BY created_at DESC").all() as Row[];
    return rows.map((row) => ({
      id: String(row.id),
      name: String(row.name),
      description: asOptionalString(row.description),
      recipeIds: (this.db.prepare("SELECT recipe_id FROM collection_recipes WHERE collection_id = ?").all(row.id) as Row[]).map((item) =>
        String(item.recipe_id)
      ),
      createdAt: String(row.created_at)
    }));
  }

  createCollection(input: { name: string; description?: string }): Collection {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare("INSERT INTO collections (id, name, description, created_at) VALUES (?, ?, ?, ?)").run(id, input.name, input.description ?? null, now);
    return this.listCollections().find((collection) => collection.id === id) as Collection;
  }

  updateCollection(id: string, input: { name?: string; description?: string }): Collection | undefined {
    const existing = this.listCollections().find((collection) => collection.id === id);
    if (!existing) return undefined;
    this.db
      .prepare("UPDATE collections SET name = ?, description = ? WHERE id = ?")
      .run(input.name ?? existing.name, input.description ?? existing.description ?? null, id);
    return this.listCollections().find((collection) => collection.id === id);
  }

  deleteCollection(id: string): boolean {
    const result = this.db.prepare("DELETE FROM collections WHERE id = ?").run(id);
    return result.changes > 0;
  }

  addRecipeToCollection(collectionId: string, recipeId: string): boolean {
    if (!this.getRecipe(recipeId) || !this.listCollections().some((collection) => collection.id === collectionId)) return false;
    this.db.prepare("INSERT OR IGNORE INTO collection_recipes (collection_id, recipe_id) VALUES (?, ?)").run(collectionId, recipeId);
    return true;
  }

  removeRecipeFromCollection(collectionId: string, recipeId: string): boolean {
    const result = this.db.prepare("DELETE FROM collection_recipes WHERE collection_id = ? AND recipe_id = ?").run(collectionId, recipeId);
    return result.changes > 0;
  }

  listCustomDayTemplates(): CustomDayTemplate[] {
    const rows = this.db.prepare("SELECT * FROM custom_day_templates ORDER BY updated_at DESC").all() as Row[];
    return rows.map((row) => this.hydrateCustomDayTemplate(row));
  }

  getCustomDayTemplate(id: string): CustomDayTemplate | undefined {
    const row = this.db.prepare("SELECT * FROM custom_day_templates WHERE id = ?").get(id) as Row | undefined;
    return row ? this.hydrateCustomDayTemplate(row) : undefined;
  }

  createCustomDayTemplate(input: CustomDayTemplateInput): CustomDayTemplate {
    validateCustomDayInput(input);
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO custom_day_templates
         (id, name, breakfast_recipe_id, lunch_recipe_id, dinner_recipe_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, input.name.trim(), input.breakfastRecipeId ?? null, input.lunchRecipeId ?? null, input.dinnerRecipeId ?? null, now, now);
    return this.getCustomDayTemplate(id) as CustomDayTemplate;
  }

  updateCustomDayTemplate(id: string, input: Partial<CustomDayTemplateInput>): CustomDayTemplate | undefined {
    const existing = this.getCustomDayTemplate(id);
    if (!existing) return undefined;
    const merged = {
      name: input.name ?? existing.name,
      breakfastRecipeId: hasOwn(input, "breakfastRecipeId") ? input.breakfastRecipeId : existing.breakfastRecipeId,
      lunchRecipeId: hasOwn(input, "lunchRecipeId") ? input.lunchRecipeId : existing.lunchRecipeId,
      dinnerRecipeId: hasOwn(input, "dinnerRecipeId") ? input.dinnerRecipeId : existing.dinnerRecipeId
    };
    validateCustomDayInput(merged);
    this.db
      .prepare(
        `UPDATE custom_day_templates
         SET name = ?, breakfast_recipe_id = ?, lunch_recipe_id = ?, dinner_recipe_id = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(merged.name.trim(), merged.breakfastRecipeId ?? null, merged.lunchRecipeId ?? null, merged.dinnerRecipeId ?? null, new Date().toISOString(), id);
    return this.getCustomDayTemplate(id);
  }

  deleteCustomDayTemplate(id: string): boolean {
    this.db.exec("BEGIN;");
    try {
      this.db.prepare("UPDATE weekly_meal_plan_days SET custom_day_id = NULL WHERE custom_day_id = ?").run(id);
      const result = this.db.prepare("DELETE FROM custom_day_templates WHERE id = ?").run(id);
      if (result.changes > 0) {
        this.db.prepare("UPDATE weekly_meal_plans SET updated_at = ?").run(new Date().toISOString());
      }
      this.db.exec("COMMIT;");
      return result.changes > 0;
    } catch (error) {
      this.db.exec("ROLLBACK;");
      throw error;
    }
  }

  listWeeklyMealPlans(): WeeklyMealPlan[] {
    const rows = this.db.prepare("SELECT * FROM weekly_meal_plans ORDER BY week_start_date DESC, updated_at DESC").all() as Row[];
    return rows.map((row) => this.hydrateWeeklyMealPlan(row));
  }

  getWeeklyMealPlan(id: string): WeeklyMealPlan | undefined {
    const row = this.db.prepare("SELECT * FROM weekly_meal_plans WHERE id = ?").get(id) as Row | undefined;
    return row ? this.hydrateWeeklyMealPlan(row) : undefined;
  }

  createWeeklyMealPlan(input: WeeklyMealPlanInput): WeeklyMealPlan {
    const id = randomUUID();
    const now = new Date().toISOString();
    const weekStartDate = sundayOfWeek(input.weekStartDate);
    this.db.exec("BEGIN;");
    try {
      this.db.prepare("INSERT INTO weekly_meal_plans (id, name, week_start_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?)").run(id, input.name.trim(), weekStartDate, now, now);
      this.replaceWeeklyPlanDays(id, input.days ?? {});
      this.db.exec("COMMIT;");
    } catch (error) {
      this.db.exec("ROLLBACK;");
      throw error;
    }
    return this.getWeeklyMealPlan(id) as WeeklyMealPlan;
  }

  updateWeeklyMealPlan(id: string, input: WeeklyMealPlanUpdate): WeeklyMealPlan | undefined {
    const existing = this.getWeeklyMealPlan(id);
    if (!existing) return undefined;
    const weekStartDate = input.weekStartDate ? sundayOfWeek(input.weekStartDate) : existing.weekStartDate;
    const assignments =
      input.days ??
      Object.fromEntries(existing.days.map((day) => [day.dayKey, day.customDayId])) as Partial<Record<DayKey, string | undefined>>;

    this.db.exec("BEGIN;");
    try {
      this.db
        .prepare("UPDATE weekly_meal_plans SET name = ?, week_start_date = ?, updated_at = ? WHERE id = ?")
        .run(input.name?.trim() || existing.name, weekStartDate, new Date().toISOString(), id);
      this.replaceWeeklyPlanDays(id, assignments);
      this.db.exec("COMMIT;");
    } catch (error) {
      this.db.exec("ROLLBACK;");
      throw error;
    }
    return this.getWeeklyMealPlan(id);
  }

  deleteWeeklyMealPlan(id: string): boolean {
    const result = this.db.prepare("DELETE FROM weekly_meal_plans WHERE id = ?").run(id);
    return result.changes > 0;
  }

  private migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS migrations (
        id TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS recipes (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        image_url TEXT,
        description TEXT NOT NULL,
        servings REAL NOT NULL,
        cook_time_minutes INTEGER NOT NULL,
        meal_type TEXT NOT NULL,
        cuisine TEXT NOT NULL,
        rating REAL NOT NULL,
        favorite INTEGER NOT NULL DEFAULT 0,
        nutrition_json TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ingredients (
        id TEXT PRIMARY KEY,
        recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        quantity REAL NOT NULL,
        unit TEXT NOT NULL,
        notes TEXT,
        nutrition_json TEXT,
        position INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS instructions (
        id TEXT PRIMARY KEY,
        recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
        text TEXT NOT NULL,
        position INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tags (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE
      );

      CREATE TABLE IF NOT EXISTS recipe_tags (
        recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
        tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
        PRIMARY KEY (recipe_id, tag_id)
      );

      CREATE TABLE IF NOT EXISTS collections (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS collection_recipes (
        collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
        recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
        PRIMARY KEY (collection_id, recipe_id)
      );
    `);

    if (!this.hasMigration("weekly_plans_v1")) {
      this.db.exec(`
        DROP TABLE IF EXISTS meal_plan_entries;
        DROP TABLE IF EXISTS meal_plans;
      `);
      this.markMigration("weekly_plans_v1");
    }

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS custom_day_templates (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        breakfast_recipe_id TEXT REFERENCES recipes(id) ON DELETE SET NULL,
        lunch_recipe_id TEXT REFERENCES recipes(id) ON DELETE SET NULL,
        dinner_recipe_id TEXT REFERENCES recipes(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS weekly_meal_plans (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        week_start_date TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS weekly_meal_plan_days (
        weekly_meal_plan_id TEXT NOT NULL REFERENCES weekly_meal_plans(id) ON DELETE CASCADE,
        day_key TEXT NOT NULL,
        custom_day_id TEXT REFERENCES custom_day_templates(id) ON DELETE SET NULL,
        PRIMARY KEY (weekly_meal_plan_id, day_key)
      );
    `);
  }

  private seed() {
    const count = this.db.prepare("SELECT COUNT(*) AS count FROM recipes").get() as { count: number };
    if (count.count === 0) {
      for (const recipe of seedRecipes) {
        this.createRecipe(recipe);
      }
      const weeknight = this.createCollection({ name: "Weeknight Dinners", description: "Fast favorites for busy evenings." });
      const protein = this.createCollection({ name: "High Protein Meals", description: "Meals with a stronger protein profile." });
      for (const recipe of this.listRecipes()) {
        if (recipe.mealType === "Dinner") this.addRecipeToCollection(weeknight.id, recipe.id);
        if (recipe.tags.includes("high protein")) this.addRecipeToCollection(protein.id, recipe.id);
      }
    }

    const weeklyCount = this.db.prepare("SELECT COUNT(*) AS count FROM weekly_meal_plans").get() as { count: number };
    if (weeklyCount.count > 0) return;
    const recipes = this.listRecipes();
    const breakfast = recipes.find((recipe) => recipe.mealType === "Breakfast")?.id;
    const dinner = recipes.find((recipe) => recipe.mealType === "Dinner")?.id;
    if (!breakfast && !dinner) return;
    const light = this.createCustomDayTemplate({ name: "Light Day", dinnerRecipeId: dinner });
    const full = this.createCustomDayTemplate({ name: "Full Day", breakfastRecipeId: breakfast, dinnerRecipeId: dinner });
    this.createWeeklyMealPlan({
      name: "Launch Week Plan",
      weekStartDate: new Date().toISOString().slice(0, 10),
      days: {
        sunday: light.id,
        monday: full.id,
        tuesday: light.id
      }
    });
  }

  private insertRecipe(id: string, input: RecipeInput, createdAt: string, updatedAt: string) {
    this.db.exec("BEGIN;");
    try {
      this.db
        .prepare(
          `INSERT INTO recipes
           (id, name, image_url, description, servings, cook_time_minutes, meal_type, cuisine, rating, favorite, nutrition_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          input.name,
          input.imageUrl ?? null,
          input.description,
          input.servings,
          input.cookTimeMinutes,
          input.mealType,
          input.cuisine,
          input.rating,
          input.favorite ? 1 : 0,
          stringifyJson(input.nutrition),
          createdAt,
          updatedAt
        );
      this.replaceChildren(id, input);
      this.db.exec("COMMIT;");
    } catch (error) {
      this.db.exec("ROLLBACK;");
      throw error;
    }
  }

  private replaceChildren(recipeId: string, input: RecipeInput) {
    this.db.prepare("DELETE FROM ingredients WHERE recipe_id = ?").run(recipeId);
    this.db.prepare("DELETE FROM instructions WHERE recipe_id = ?").run(recipeId);
    this.db.prepare("DELETE FROM recipe_tags WHERE recipe_id = ?").run(recipeId);

    input.ingredients.forEach((ingredient, index) => {
      this.db
        .prepare(
          `INSERT INTO ingredients (id, recipe_id, name, quantity, unit, notes, nutrition_json, position)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(randomUUID(), recipeId, ingredient.name, ingredient.quantity, ingredient.unit, ingredient.notes ?? null, stringifyJson(ingredient.nutrition), index);
    });

    input.instructions.forEach((text, index) => {
      this.db.prepare("INSERT INTO instructions (id, recipe_id, text, position) VALUES (?, ?, ?, ?)").run(randomUUID(), recipeId, text, index);
    });

    for (const tagName of normalizeTags(input.tags)) {
      const tagId = this.ensureTag(tagName);
      this.db.prepare("INSERT OR IGNORE INTO recipe_tags (recipe_id, tag_id) VALUES (?, ?)").run(recipeId, tagId);
    }
  }

  private ensureTag(name: string): string {
    const normalized = normalizeTagName(name);
    const existing = this.db.prepare("SELECT id FROM tags WHERE LOWER(name) = LOWER(?)").get(normalized) as Row | undefined;
    if (existing) return String(existing.id);
    const id = randomUUID();
    this.db.prepare("INSERT INTO tags (id, name) VALUES (?, ?)").run(id, normalized);
    return id;
  }

  private tagRow(id: string): Row | undefined {
    return this.db.prepare("SELECT * FROM tags WHERE id = ?").get(id) as Row | undefined;
  }

  private allRecipes(): Recipe[] {
    const rows = this.db.prepare("SELECT * FROM recipes").all() as Row[];
    return rows.map((row) => this.hydrateRecipe(row)).filter(Boolean) as Recipe[];
  }

  private recipeRow(id: string): Row | undefined {
    return this.db.prepare("SELECT * FROM recipes WHERE id = ?").get(id) as Row | undefined;
  }

  private hydrateRecipe(row: Row | undefined): Recipe | undefined {
    if (!row) return undefined;
    const id = String(row.id);
    const ingredients = this.db.prepare("SELECT * FROM ingredients WHERE recipe_id = ? ORDER BY position ASC").all(id) as Row[];
    const instructions = this.db.prepare("SELECT * FROM instructions WHERE recipe_id = ? ORDER BY position ASC").all(id) as Row[];
    const tags = this.db
      .prepare(
        `SELECT tags.name FROM tags
         JOIN recipe_tags ON recipe_tags.tag_id = tags.id
         WHERE recipe_tags.recipe_id = ?
         ORDER BY tags.name ASC`
      )
      .all(id) as Row[];

    return {
      id,
      name: String(row.name),
      imageUrl: asOptionalString(row.image_url),
      description: String(row.description),
      ingredients: ingredients.map(toIngredient),
      instructions: instructions.map((instruction) => ({ id: String(instruction.id), text: String(instruction.text) })),
      servings: Number(row.servings),
      cookTimeMinutes: Number(row.cook_time_minutes),
      mealType: String(row.meal_type),
      cuisine: String(row.cuisine),
      tags: tags.map((tag) => String(tag.name)),
      rating: Number(row.rating),
      favorite: Boolean(row.favorite),
      nutrition: parseJson<Nutrition>(row.nutrition_json),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at)
    };
  }

  private hydrateCustomDayTemplate(row: Row): CustomDayTemplate {
    const template = {
      id: String(row.id),
      name: String(row.name),
      breakfastRecipeId: asOptionalString(row.breakfast_recipe_id),
      lunchRecipeId: asOptionalString(row.lunch_recipe_id),
      dinnerRecipeId: asOptionalString(row.dinner_recipe_id),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at)
    };
    return {
      ...template,
      nutrition: customDayNutrition(template, this.allRecipes())
    };
  }

  private hydrateWeeklyMealPlan(row: Row): WeeklyMealPlan {
    const id = String(row.id);
    const assignments = Object.fromEntries(
      (this.db.prepare("SELECT * FROM weekly_meal_plan_days WHERE weekly_meal_plan_id = ?").all(id) as Row[]).map((day) => [
        String(day.day_key),
        asOptionalString(day.custom_day_id)
      ])
    ) as Partial<Record<DayKey, string | undefined>>;
    const days = weeklyPlanDays(String(row.week_start_date), assignments);
    return {
      id,
      name: String(row.name),
      weekStartDate: String(row.week_start_date),
      days,
      nutrition: weeklyPlanNutrition(days, this.listCustomDayTemplates()),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at)
    };
  }

  private replaceWeeklyPlanDays(planId: string, assignments: Partial<Record<DayKey, string | undefined>>) {
    this.db.prepare("DELETE FROM weekly_meal_plan_days WHERE weekly_meal_plan_id = ?").run(planId);
    for (const dayKey of dayKeys) {
      const customDayId = assignments[dayKey] || null;
      this.db
        .prepare("INSERT INTO weekly_meal_plan_days (weekly_meal_plan_id, day_key, custom_day_id) VALUES (?, ?, ?)")
        .run(planId, dayKey, customDayId);
    }
  }

  private deleteCustomDayTemplateIfEmpty(id: string) {
    const row = this.db.prepare("SELECT * FROM custom_day_templates WHERE id = ?").get(id) as Row | undefined;
    if (!row) return;
    const now = new Date().toISOString();
    if (row.breakfast_recipe_id || row.lunch_recipe_id || row.dinner_recipe_id) {
      this.db.prepare("UPDATE custom_day_templates SET updated_at = ? WHERE id = ?").run(now, id);
      return;
    }
    const planRows = this.db.prepare("SELECT DISTINCT weekly_meal_plan_id FROM weekly_meal_plan_days WHERE custom_day_id = ?").all(id) as Row[];
    this.db.prepare("UPDATE weekly_meal_plan_days SET custom_day_id = NULL WHERE custom_day_id = ?").run(id);
    this.db.prepare("DELETE FROM custom_day_templates WHERE id = ?").run(id);
    for (const plan of planRows) {
      this.db.prepare("UPDATE weekly_meal_plans SET updated_at = ? WHERE id = ?").run(now, plan.weekly_meal_plan_id);
    }
  }

  private hasMigration(id: string): boolean {
    return Boolean(this.db.prepare("SELECT id FROM migrations WHERE id = ?").get(id));
  }

  private markMigration(id: string) {
    this.db.prepare("INSERT OR IGNORE INTO migrations (id, applied_at) VALUES (?, ?)").run(id, new Date().toISOString());
  }
}

function toIngredient(row: Row): Ingredient {
  return {
    id: String(row.id),
    name: String(row.name),
    quantity: Number(row.quantity),
    unit: String(row.unit),
    notes: asOptionalString(row.notes),
    nutrition: parseJson<Nutrition>(row.nutrition_json)
  };
}

function toSummary(recipe: Recipe): RecipeSummary {
  return {
    id: recipe.id,
    name: recipe.name,
    imageUrl: recipe.imageUrl,
    description: recipe.description,
    servings: recipe.servings,
    cookTimeMinutes: recipe.cookTimeMinutes,
    mealType: recipe.mealType,
    cuisine: recipe.cuisine,
    tags: recipe.tags,
    rating: recipe.rating,
    favorite: recipe.favorite,
    nutrition: recipeNutritionForServings(recipe, recipe.servings),
    ingredientNames: recipe.ingredients.map((ingredient) => ingredient.name),
    updatedAt: recipe.updatedAt
  };
}

function matchesFilters(recipe: RecipeSummary, filters: RecipeFilters): boolean {
  const text = `${recipe.name} ${recipe.description}`.toLowerCase();
  const ingredientText = recipe.ingredientNames.join(" ").toLowerCase();
  const recipeTags = recipe.tags.map(normalizeTagKey);
  const tagMode = filters.tagMatchMode ?? "or";
  const ingredientMode = filters.ingredientMatchMode ?? "or";
  if (filters.search && !text.includes(filters.search.toLowerCase())) return false;
  if (filters.favorite && !recipe.favorite) return false;
  if (filters.mealTypes?.length && !filters.mealTypes.some((mealType) => commaList(recipe.mealType).includes(mealType))) return false;
  if (filters.cuisines?.length && !filters.cuisines.some((cuisine) => commaList(recipe.cuisine).includes(cuisine))) return false;
  if (filters.tags?.length) {
    const selectedTags = filters.tags.map(normalizeTagKey);
    const matches = (tag: string) => recipeTags.includes(tag);
    if (tagMode === "and" ? !selectedTags.every(matches) : !selectedTags.some(matches)) return false;
  }
  if (filters.includeIngredients?.length) {
    const terms = filters.includeIngredients.map((term) => term.toLowerCase());
    const matches = (term: string) => ingredientText.includes(term);
    if (ingredientMode === "and" ? !terms.every(matches) : !terms.some(matches)) return false;
  }
  if (filters.excludeIngredients?.length && filters.excludeIngredients.some((term) => ingredientText.includes(term.toLowerCase()))) return false;
  return true;
}

function commaList(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function sortRecipes(recipes: RecipeSummary[], sort: RecipeSort): RecipeSummary[] {
  const next = [...recipes];
  if (sort === "name") return next.sort((a, b) => a.name.localeCompare(b.name));
  if (sort === "rating") return next.sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name));
  if (sort === "cookTime") return next.sort((a, b) => a.cookTimeMinutes - b.cookTimeMinutes || a.name.localeCompare(b.name));
  if (sort === "updated") return next.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  return next.sort((a, b) => Number(b.favorite) - Number(a.favorite) || Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

function validateCustomDayInput(input: CustomDayTemplateInput) {
  if (!input.name?.trim()) throw new Error("Custom day name is required");
  if (!input.breakfastRecipeId && !input.lunchRecipeId && !input.dinnerRecipeId) {
    throw new Error("At least one meal recipe is required");
  }
}

function parseJson<T>(value: unknown): T | undefined {
  if (typeof value !== "string" || !value) return undefined;
  return JSON.parse(value) as T;
}

function stringifyJson(value: unknown): string | null {
  return value ? JSON.stringify(value) : null;
}

function asOptionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function hasOwn<T extends object>(value: T, key: keyof T): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

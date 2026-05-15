export type MacroKey = "calories" | "protein" | "carbs" | "fat" | "fiber" | "sugar" | "sodium";

export type Nutrition = Partial<Record<MacroKey, number>>;

export interface Ingredient {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  notes?: string;
  nutrition?: Nutrition;
}

export interface Instruction {
  id: string;
  text: string;
}

export interface Recipe {
  id: string;
  name: string;
  imageUrl?: string;
  description: string;
  ingredients: Ingredient[];
  instructions: Instruction[];
  servings: number;
  cookTimeMinutes: number;
  mealType: string;
  cuisine: string;
  tags: string[];
  rating: number;
  favorite: boolean;
  nutrition?: Nutrition;
  createdAt: string;
  updatedAt: string;
}

export interface RecipeSummary {
  id: string;
  name: string;
  imageUrl?: string;
  description: string;
  servings: number;
  cookTimeMinutes: number;
  mealType: string;
  cuisine: string;
  tags: string[];
  rating: number;
  favorite: boolean;
  nutrition?: Nutrition;
  ingredientNames: string[];
  updatedAt: string;
}

export interface RecipeInput {
  name: string;
  imageUrl?: string;
  description: string;
  ingredients: Omit<Ingredient, "id">[];
  instructions: string[];
  servings: number;
  cookTimeMinutes: number;
  mealType: string;
  cuisine: string;
  tags: string[];
  rating: number;
  favorite: boolean;
  nutrition?: Nutrition;
}

export interface Collection {
  id: string;
  name: string;
  description?: string;
  recipeIds: string[];
  createdAt: string;
}

export interface Tag {
  id: string;
  name: string;
  recipeCount: number;
}

export type RecipeSort = "default" | "name" | "rating" | "cookTime" | "updated";

export type FilterMatchMode = "or" | "and";

export interface RecipeDeleteImpact {
  collectionCount: number;
  customDayTemplateCount: number;
  weeklyPlanDayCount: number;
}

export type DayKey = "sunday" | "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday";

export type MealSlot = "breakfast" | "lunch" | "dinner";

export interface CustomDayTemplate {
  id: string;
  name: string;
  breakfastRecipeId?: string;
  lunchRecipeId?: string;
  dinnerRecipeId?: string;
  nutrition: Nutrition;
  createdAt: string;
  updatedAt: string;
}

export interface CustomDayTemplateInput {
  name: string;
  breakfastRecipeId?: string;
  lunchRecipeId?: string;
  dinnerRecipeId?: string;
}

export interface WeeklyMealPlanDay {
  dayKey: DayKey;
  date: string;
  customDayId?: string;
}

export interface WeeklyMealPlan {
  id: string;
  name: string;
  weekStartDate: string;
  days: WeeklyMealPlanDay[];
  nutrition: Nutrition;
  createdAt: string;
  updatedAt: string;
}

export interface WeeklyMealPlanInput {
  name: string;
  weekStartDate: string;
  days?: Partial<Record<DayKey, string | undefined>>;
}

export interface WeeklyMealPlanUpdate {
  name?: string;
  weekStartDate?: string;
  days?: Partial<Record<DayKey, string | undefined>>;
}

export const macroKeys: MacroKey[] = ["calories", "protein", "carbs", "fat", "fiber", "sugar", "sodium"];

export const dayKeys: DayKey[] = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

export const mealSlots: MealSlot[] = ["breakfast", "lunch", "dinner"];

export function scaleIngredient(ingredient: Ingredient, fromServings: number, toServings: number): Ingredient {
  const factor = safeScaleFactor(fromServings, toServings);
  return {
    ...ingredient,
    quantity: roundQuantity(ingredient.quantity * factor)
  };
}

export function scaleNutrition(nutrition: Nutrition | undefined, fromServings: number, toServings: number): Nutrition {
  const factor = safeScaleFactor(fromServings, toServings);
  return addNutrition({}, nutrition, factor);
}

export function recipeNutritionForServings(recipe: Pick<Recipe, "ingredients" | "nutrition" | "servings">, servings: number): Nutrition {
  const ingredientTotal = recipe.ingredients.reduce<Nutrition>((total, ingredient) => {
    if (!ingredient.nutrition) return total;
    return addNutrition(total, ingredient.nutrition);
  }, {});

  const source = hasNutrition(ingredientTotal) ? ingredientTotal : recipe.nutrition;
  return scaleNutrition(source, recipe.servings, servings);
}

export function aggregateNutrition(values: Nutrition[]): Nutrition {
  return values.reduce<Nutrition>((total, nutrition) => addNutrition(total, nutrition), {});
}

export function hasNutrition(nutrition: Nutrition | undefined): boolean {
  return Boolean(nutrition && macroKeys.some((key) => typeof nutrition[key] === "number"));
}

export function addNutrition(total: Nutrition, nutrition: Nutrition | undefined, multiplier = 1): Nutrition {
  if (!nutrition) return total;
  const next = { ...total };
  for (const key of macroKeys) {
    const value = nutrition[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      next[key] = roundNutrition((next[key] ?? 0) + value * multiplier);
    }
  }
  return next;
}

export function normalizeTags(tags: string[]): string[] {
  const byKey = new Map<string, string>();
  for (const tag of tags) {
    const normalized = normalizeTagName(tag);
    if (normalized && !byKey.has(normalized.toLocaleLowerCase())) {
      byKey.set(normalized.toLocaleLowerCase(), normalized);
    }
  }
  return Array.from(byKey.values()).sort((a, b) => a.localeCompare(b));
}

export function normalizeTagName(tag: string): string {
  return tag.trim().replace(/\s+/g, " ");
}

export function normalizeTagKey(tag: string): string {
  return normalizeTagName(tag).toLocaleLowerCase();
}

export function sundayOfWeek(dateInput: string | Date): string {
  const date = typeof dateInput === "string" ? parseDateOnly(dateInput) : new Date(dateInput);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - date.getDay());
  return formatDateOnly(date);
}

export function weekDateRange(weekStartDate: string): { start: string; end: string } {
  const start = parseDateOnly(sundayOfWeek(weekStartDate));
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return { start: formatDateOnly(start), end: formatDateOnly(end) };
}

export function weeklyPlanDays(weekStartDate: string, assignments: Partial<Record<DayKey, string | undefined>> = {}): WeeklyMealPlanDay[] {
  const start = parseDateOnly(sundayOfWeek(weekStartDate));
  return dayKeys.map((dayKey, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return {
      dayKey,
      date: formatDateOnly(date),
      customDayId: assignments[dayKey] || undefined
    };
  });
}

export function customDayNutrition(template: Pick<CustomDayTemplate, "breakfastRecipeId" | "lunchRecipeId" | "dinnerRecipeId">, recipes: Pick<Recipe, "id" | "ingredients" | "nutrition" | "servings">[]): Nutrition {
  const ids = [template.breakfastRecipeId, template.lunchRecipeId, template.dinnerRecipeId].filter(Boolean);
  return aggregateNutrition(
    ids.map((id) => {
      const recipe = recipes.find((item) => item.id === id);
      return recipe ? recipeNutritionForServings(recipe, recipe.servings) : {};
    })
  );
}

export function weeklyPlanNutrition(
  days: Pick<WeeklyMealPlanDay, "customDayId">[],
  templates: Pick<CustomDayTemplate, "id" | "nutrition">[]
): Nutrition {
  return aggregateNutrition(
    days.map((day) => {
      const template = templates.find((item) => item.id === day.customDayId);
      return template?.nutrition ?? {};
    })
  );
}

function parseDateOnly(value: string): Date {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

function formatDateOnly(date: Date): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function safeScaleFactor(fromServings: number, toServings: number): number {
  if (!Number.isFinite(fromServings) || fromServings <= 0) return 1;
  if (!Number.isFinite(toServings) || toServings <= 0) return 1;
  return toServings / fromServings;
}

function roundQuantity(value: number): number {
  return Math.round(value * 100) / 100;
}

function roundNutrition(value: number): number {
  return Math.round(value * 10) / 10;
}

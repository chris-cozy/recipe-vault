import type {
  Collection,
  CustomDayTemplate,
  CustomDayTemplateInput,
  FilterMatchMode,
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

const API_BASE = import.meta.env.VITE_API_BASE ?? (import.meta.env.DEV ? "http://localhost:4000" : "");

export interface RecipeQuery {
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

export const apiBase = API_BASE;

export async function listRecipes(query: RecipeQuery): Promise<RecipeSummary[]> {
  return fetchJson(`/api/recipes${toQueryString(query)}`);
}

export async function getRecipe(id: string): Promise<Recipe> {
  return fetchJson(`/api/recipes/${id}`);
}

export async function createRecipe(input: RecipeInput): Promise<Recipe> {
  return fetchJson("/api/recipes", { method: "POST", body: JSON.stringify(input) });
}

export async function updateRecipe(id: string, input: Partial<RecipeInput>): Promise<Recipe> {
  return fetchJson(`/api/recipes/${id}`, { method: "PATCH", body: JSON.stringify(input) });
}

export async function getRecipeDeleteImpact(id: string): Promise<RecipeDeleteImpact> {
  return fetchJson(`/api/recipes/${id}/delete-impact`);
}

export async function deleteRecipe(id: string): Promise<void> {
  await fetchJson(`/api/recipes/${id}`, { method: "DELETE", empty: true });
}

export async function uploadRecipeImage(id: string, file: File): Promise<Recipe> {
  const form = new FormData();
  form.append("file", file);
  return fetchJson(`/api/recipes/${id}/image`, { method: "POST", body: form, json: false });
}

export async function listCollections(): Promise<Collection[]> {
  return fetchJson("/api/collections");
}

export async function createCollection(name: string, description = ""): Promise<Collection> {
  return fetchJson("/api/collections", { method: "POST", body: JSON.stringify({ name, description }) });
}

export async function deleteCollection(id: string): Promise<void> {
  await fetchJson(`/api/collections/${id}`, { method: "DELETE", empty: true });
}

export async function addRecipeToCollection(collectionId: string, recipeId: string): Promise<void> {
  await fetchJson(`/api/collections/${collectionId}/recipes`, { method: "POST", body: JSON.stringify({ recipeId }), empty: true });
}

export async function removeRecipeFromCollection(collectionId: string, recipeId: string): Promise<void> {
  await fetchJson(`/api/collections/${collectionId}/recipes/${recipeId}`, { method: "DELETE", empty: true });
}

export async function listTags(): Promise<Tag[]> {
  return fetchJson("/api/tags");
}

export async function renameTag(id: string, name: string): Promise<Tag> {
  return fetchJson(`/api/tags/${id}`, { method: "PATCH", body: JSON.stringify({ name }) });
}

export async function deleteTag(id: string): Promise<void> {
  await fetchJson(`/api/tags/${id}`, { method: "DELETE", empty: true });
}

export async function listCustomDays(): Promise<CustomDayTemplate[]> {
  return fetchJson("/api/custom-days");
}

export async function createCustomDay(input: CustomDayTemplateInput): Promise<CustomDayTemplate> {
  return fetchJson("/api/custom-days", { method: "POST", body: JSON.stringify(input) });
}

export async function updateCustomDay(id: string, input: Partial<CustomDayTemplateInput>): Promise<CustomDayTemplate> {
  return fetchJson(`/api/custom-days/${id}`, { method: "PATCH", body: JSON.stringify(input) });
}

export async function deleteCustomDay(id: string): Promise<void> {
  await fetchJson(`/api/custom-days/${id}`, { method: "DELETE", empty: true });
}

export async function listWeeklyMealPlans(): Promise<WeeklyMealPlan[]> {
  return fetchJson("/api/weekly-meal-plans");
}

export async function createWeeklyMealPlan(input: WeeklyMealPlanInput): Promise<WeeklyMealPlan> {
  return fetchJson("/api/weekly-meal-plans", { method: "POST", body: JSON.stringify(input) });
}

export async function updateWeeklyMealPlan(id: string, input: WeeklyMealPlanUpdate): Promise<WeeklyMealPlan> {
  return fetchJson(`/api/weekly-meal-plans/${id}`, { method: "PATCH", body: JSON.stringify(input) });
}

export async function deleteWeeklyMealPlan(id: string): Promise<void> {
  await fetchJson(`/api/weekly-meal-plans/${id}`, { method: "DELETE", empty: true });
}

interface FetchOptions extends RequestInit {
  empty?: boolean;
  json?: boolean;
}

async function fetchJson<T>(path: string, options: FetchOptions = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.json !== false) headers.set("Content-Type", "application/json");
  const response = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || response.statusText);
  }
  if (options.empty || response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function toQueryString(query: RecipeQuery): string {
  const params = new URLSearchParams();
  if (query.search) params.set("search", query.search);
  if (query.favorite) params.set("favorite", "true");
  if (query.mealTypes?.length) params.set("mealTypes", query.mealTypes.join(","));
  if (query.cuisines?.length) params.set("cuisines", query.cuisines.join(","));
  if (query.tags?.length) params.set("tags", query.tags.join(","));
  if (query.includeIngredients?.length) params.set("includeIngredients", query.includeIngredients.join(","));
  if (query.excludeIngredients?.length) params.set("excludeIngredients", query.excludeIngredients.join(","));
  if (query.tagMatchMode) params.set("tagMatchMode", query.tagMatchMode);
  if (query.ingredientMatchMode) params.set("ingredientMatchMode", query.ingredientMatchMode);
  if (query.sort) params.set("sort", query.sort);
  const value = params.toString();
  return value ? `?${value}` : "";
}

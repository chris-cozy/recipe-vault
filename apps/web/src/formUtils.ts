import type { FilterMatchMode, Ingredient, RecipeSort, RecipeSummary } from "@recipe-vault/shared";
import { normalizeTagKey, normalizeTagName, weekDateRange } from "@recipe-vault/shared";

export type LibraryLayoutMode = "split" | "modal";
export type ThemeMode = "light" | "dark";

export const libraryLayoutPreferenceKey = "recipe-vault.libraryLayout";
export const filterPanelPreferenceKey = "recipe-vault.filtersExpanded";
export const themePreferenceKey = "recipe-vault.theme";

export interface IngredientDraft {
  id: string;
  name: string;
  quantity: string;
  unit: string;
  notes: string;
}

export interface InstructionDraft {
  id: string;
  text: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function readLibraryLayoutPreference(storage: Pick<StorageLike, "getItem"> | undefined): LibraryLayoutMode {
  const value = storage?.getItem(libraryLayoutPreferenceKey);
  return value === "modal" || value === "split" ? value : "split";
}

export function writeLibraryLayoutPreference(storage: Pick<StorageLike, "setItem"> | undefined, mode: LibraryLayoutMode) {
  storage?.setItem(libraryLayoutPreferenceKey, mode);
}

export function readFilterPanelPreference(storage: Pick<StorageLike, "getItem"> | undefined): boolean {
  const value = storage?.getItem(filterPanelPreferenceKey);
  return value === "false" ? false : true;
}

export function writeFilterPanelPreference(storage: Pick<StorageLike, "setItem"> | undefined, expanded: boolean) {
  storage?.setItem(filterPanelPreferenceKey, String(expanded));
}

export function readThemePreference(storage: Pick<StorageLike, "getItem"> | undefined): ThemeMode {
  const value = storage?.getItem(themePreferenceKey);
  return value === "dark" || value === "light" ? value : "light";
}

export function writeThemePreference(storage: Pick<StorageLike, "setItem"> | undefined, mode: ThemeMode) {
  storage?.setItem(themePreferenceKey, mode);
}

export function createIngredientDraft(overrides: Partial<IngredientDraft> = {}): IngredientDraft {
  return {
    id: createDraftId(),
    name: "",
    quantity: "1",
    unit: "",
    notes: "",
    ...overrides
  };
}

export function createInstructionDraft(text = ""): InstructionDraft {
  return {
    id: createDraftId(),
    text
  };
}

export function ingredientDraftsToInput(drafts: IngredientDraft[]): Omit<Ingredient, "id">[] {
  return drafts
    .map((draft) => ({
      name: draft.name.trim(),
      quantity: Number(draft.quantity),
      unit: draft.unit.trim(),
      notes: draft.notes.trim()
    }))
    .filter((draft) => draft.name)
    .map((draft) => ({
      name: draft.name,
      quantity: Number.isFinite(draft.quantity) && draft.quantity > 0 ? draft.quantity : 1,
      unit: draft.unit || "unit",
      notes: draft.notes || undefined
    }));
}

export function instructionDraftsToInput(drafts: InstructionDraft[]): string[] {
  return drafts.map((draft) => draft.text.trim()).filter(Boolean);
}

export function moveItem<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  if (fromIndex < 0 || toIndex < 0 || fromIndex >= items.length || toIndex >= items.length || fromIndex === toIndex) {
    return items;
  }
  const next = [...items];
  const [item] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, item);
  return next;
}

export function tagExists(tags: string[], candidate: string): boolean {
  const key = normalizeTagKey(candidate);
  return tags.some((tag) => normalizeTagKey(tag) === key);
}

export function addCreatableTag(tags: string[], candidate: string): string[] {
  const normalized = normalizeTagName(candidate);
  if (!normalized || tagExists(tags, normalized)) return tags;
  return [...tags, normalized].sort((a, b) => a.localeCompare(b));
}

export interface FilterChip {
  key: string;
  label: string;
}

export interface FilterQueryLike {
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

export function buildFilterChips(filters: FilterQueryLike): FilterChip[] {
  const chips: FilterChip[] = [];
  if (filters.search) chips.push({ key: "search", label: `Search: ${filters.search}` });
  if (filters.favorite) chips.push({ key: "favorite", label: "Favorites" });
  for (const mealType of filters.mealTypes ?? []) chips.push({ key: `mealType:${mealType}`, label: `Meal: ${mealType}` });
  for (const cuisine of filters.cuisines ?? []) chips.push({ key: `cuisine:${cuisine}`, label: `Cuisine: ${cuisine}` });
  for (const tag of filters.tags ?? []) chips.push({ key: `tag:${tag}`, label: `Tag: ${tag}` });
  for (const ingredient of filters.includeIngredients ?? []) chips.push({ key: `include:${ingredient}`, label: `Includes: ${ingredient}` });
  for (const ingredient of filters.excludeIngredients ?? []) chips.push({ key: `exclude:${ingredient}`, label: `Excludes: ${ingredient}` });
  return chips;
}

export function removeFilterChip<T extends FilterQueryLike>(filters: T, key: string): T {
  if (key === "search") return { ...filters, search: "" };
  if (key === "favorite") return { ...filters, favorite: false };
  if (key.startsWith("mealType:")) return { ...filters, mealTypes: (filters.mealTypes ?? []).filter((item) => item !== key.slice(9)) };
  if (key.startsWith("cuisine:")) return { ...filters, cuisines: (filters.cuisines ?? []).filter((item) => item !== key.slice(8)) };
  if (key.startsWith("tag:")) return { ...filters, tags: (filters.tags ?? []).filter((tag) => tag !== key.slice(4)) };
  if (key.startsWith("include:")) return { ...filters, includeIngredients: (filters.includeIngredients ?? []).filter((item) => item !== key.slice(8)) };
  if (key.startsWith("exclude:")) return { ...filters, excludeIngredients: (filters.excludeIngredients ?? []).filter((item) => item !== key.slice(8)) };
  return filters;
}

export function clearFiltersPreservingSort<T extends FilterQueryLike>(filters: T): T {
  return {
    ...filters,
    search: "",
    favorite: false,
    mealTypes: [],
    cuisines: [],
    tags: [],
    includeIngredients: [],
    excludeIngredients: []
  };
}

export function filterToggleLabel(activeCount: number): string {
  return activeCount > 0 ? `Filters (${activeCount})` : "Filters";
}

export function pruneInvalidFilters<T extends FilterQueryLike>(
  filters: T,
  options: { mealTypes: string[]; cuisines: string[]; tags: string[] }
): T {
  const optionKeys = {
    mealTypes: new Set(options.mealTypes),
    cuisines: new Set(options.cuisines),
    tags: new Set(options.tags.map(normalizeTagKey))
  };
  return {
    ...filters,
    mealTypes: (filters.mealTypes ?? []).filter((value) => optionKeys.mealTypes.has(value)),
    cuisines: (filters.cuisines ?? []).filter((value) => optionKeys.cuisines.has(value)),
    tags: (filters.tags ?? []).filter((value) => optionKeys.tags.has(normalizeTagKey(value)))
  };
}

export function sortRecipeSummaries(recipes: RecipeSummary[], sort: RecipeSort): RecipeSummary[] {
  const next = [...recipes];
  if (sort === "name") return next.sort((a, b) => a.name.localeCompare(b.name));
  if (sort === "rating") return next.sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name));
  if (sort === "cookTime") return next.sort((a, b) => a.cookTimeMinutes - b.cookTimeMinutes || a.name.localeCompare(b.name));
  if (sort === "updated") return next.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  return next.sort((a, b) => Number(b.favorite) - Number(a.favorite) || Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

export function formatWeekRange(weekStartDate: string): string {
  const range = weekDateRange(weekStartDate);
  return `${range.start} to ${range.end}`;
}

function createDraftId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

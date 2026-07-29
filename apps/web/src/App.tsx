import {
  ArrowDown,
  ArrowUp,
  BookOpenText,
  CalendarDays,
  ChefHat,
  Clock3,
  Eye,
  Filter,
  Heart,
  ImageUp,
  ImagePlus,
  LibraryBig,
  ListPlus,
  Moon,
  Palette,
  PanelRightOpen,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Star,
  Sun,
  Tags,
  Trash2,
  X
} from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import type {
  Collection,
  CustomDayTemplate,
  CustomDayTemplateInput,
  DayKey,
  Nutrition,
  Recipe,
  RecipeInput,
  RecipeSort,
  RecipeSummary,
  Tag,
  WeeklyMealPlan
} from "@recipe-vault/shared";
import { dayKeys, macroKeys, normalizeTagKey, recipeNutritionForServings, scaleIngredient } from "@recipe-vault/shared";
import {
  addRecipeToCollection,
  apiBase,
  createCollection,
  createCustomDay,
  createRecipe,
  createWeeklyMealPlan,
  deleteCollection,
  deleteCustomDay,
  deleteRecipe,
  deleteTag,
  deleteWeeklyMealPlan,
  getRecipe,
  getRecipeDeleteImpact,
  listCollections,
  listCustomDays,
  listRecipes,
  listTags,
  listWeeklyMealPlans,
  removeRecipeFromCollection,
  renameTag,
  updateCustomDay,
  updateRecipe,
  updateWeeklyMealPlan,
  uploadRecipeImage,
  type RecipeQuery
} from "./api";
import {
  addCreatableTag,
  buildFilterChips,
  clearFiltersPreservingSort,
  createIngredientDraft,
  createInstructionDraft,
  filterToggleLabel,
  instructionDraftsToInput,
  moveItem,
  pruneInvalidFilters,
  readFilterPanelPreference,
  readLibraryLayoutPreference,
  readThemePreference,
  removeFilterChip,
  writeFilterPanelPreference,
  writeLibraryLayoutPreference,
  writeThemePreference,
  type IngredientDraft,
  type InstructionDraft,
  type LibraryLayoutMode,
  type ThemeMode
} from "./formUtils";
import {
  accentPaletteForHue,
  analyzeBackgroundAccent,
  applyAccentPalette,
  clearStoredBackground,
  readStoredBackground,
  writeStoredBackground,
  type AccentPalette
} from "./backgroundUtils";
import recipePlaceholder from "./assets/recipe-placeholder.png";
import defaultBackground from "./assets/vault-atmosphere.png";

type Tab = "library" | "collections" | "planner" | "add" | "settings";

const emptyFilters: RecipeQuery = {
  search: "",
  favorite: false,
  mealTypes: [],
  cuisines: [],
  tags: [],
  includeIngredients: [],
  excludeIngredients: [],
  tagMatchMode: "or",
  ingredientMatchMode: "or",
  sort: "default"
};

const theoreticalWeekStartDate = "1970-01-04";

interface ConfirmationState {
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => Promise<void> | void;
}

export function App() {
  const [tab, setTab] = useState<Tab>("library");
  const [recipes, setRecipes] = useState<RecipeSummary[]>([]);
  const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [customDays, setCustomDays] = useState<CustomDayTemplate[]>([]);
  const [weeklyPlans, setWeeklyPlans] = useState<WeeklyMealPlan[]>([]);
  const [filters, setFilters] = useState<RecipeQuery>(emptyFilters);
  const [featuredIndex, setFeaturedIndex] = useState(0);
  const [libraryLayout, setLibraryLayout] = useState<LibraryLayoutMode>(() =>
    typeof window === "undefined" ? "split" : readLibraryLayoutPreference(window.localStorage)
  );
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => (typeof window === "undefined" ? "dark" : readThemePreference(window.localStorage)));
  const [filtersExpanded, setFiltersExpanded] = useState(() => (typeof window === "undefined" ? true : readFilterPanelPreference(window.localStorage)));
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<ConfirmationState | null>(null);
  const [editingRecipe, setEditingRecipe] = useState<Recipe | null>(null);
  const [backgroundUrl, setBackgroundUrl] = useState(defaultBackground);
  const [backgroundName, setBackgroundName] = useState("Vault twilight");
  const [usesCustomBackground, setUsesCustomBackground] = useState(false);
  const [backgroundStatus, setBackgroundStatus] = useState("");
  const [accentPalette, setAccentPalette] = useState<AccentPalette>(() => accentPaletteForHue(28, themeMode));
  const customBackgroundUrl = useRef<string | null>(null);

  useEffect(() => {
    void refreshRecipes(filters);
  }, [filters]);

  useEffect(() => {
    void refreshSupportData();
  }, []);

  useEffect(() => {
    if (!recipes.length) return;
    const timer = window.setInterval(() => setFeaturedIndex((index) => (index + 1) % recipes.length), 8000);
    return () => window.clearInterval(timer);
  }, [recipes.length]);

  useEffect(() => {
    writeLibraryLayoutPreference(window.localStorage, libraryLayout);
    if (libraryLayout === "split") setDetailModalOpen(false);
  }, [libraryLayout]);

  useEffect(() => {
    document.documentElement.dataset.theme = themeMode;
    document.documentElement.style.colorScheme = themeMode;
    writeThemePreference(window.localStorage, themeMode);
  }, [themeMode]);

  useEffect(() => {
    writeFilterPanelPreference(window.localStorage, filtersExpanded);
  }, [filtersExpanded]);

  useEffect(() => {
    let active = true;
    void readStoredBackground()
      .then((stored) => {
        if (!active || !stored) return;
        const url = URL.createObjectURL(stored.blob);
        customBackgroundUrl.current = url;
        setBackgroundUrl(url);
        setBackgroundName(stored.fileName);
        setUsesCustomBackground(true);
      })
      .catch(() => setBackgroundStatus("The saved background could not be restored."));

    return () => {
      active = false;
      if (customBackgroundUrl.current) URL.revokeObjectURL(customBackgroundUrl.current);
    };
  }, []);

  useEffect(() => {
    let active = true;
    document.documentElement.dataset.background = usesCustomBackground ? "custom" : "default";
    void analyzeBackgroundAccent(backgroundUrl, themeMode).then((palette) => {
      if (!active) return;
      applyAccentPalette(palette);
      setAccentPalette(palette);
    });
    return () => {
      active = false;
    };
  }, [backgroundUrl, themeMode, usesCustomBackground]);

  const featured = recipes[featuredIndex % Math.max(recipes.length, 1)];
  const filterOptions = useMemo(() => collectFilterOptions(recipes, tags), [recipes, tags]);

  async function refreshRecipes(nextFilters = filters) {
    try {
      const data = await listRecipes(nextFilters);
      setRecipes(data);
      if (data.length && (!selectedRecipe || !data.some((recipe) => recipe.id === selectedRecipe.id))) {
        setSelectedRecipe(await getRecipe(data[0].id));
      }
    } catch (error) {
      console.error(error instanceof Error ? error.message : "Unable to load recipes");
    }
  }

  async function refreshSupportData() {
    try {
      const [collectionData, tagData, customDayData, weeklyPlanData] = await Promise.all([listCollections(), listTags(), listCustomDays(), listWeeklyMealPlans()]);
      setCollections(collectionData);
      setTags(tagData);
      setCustomDays(customDayData);
      setWeeklyPlans(weeklyPlanData);
    } catch (error) {
      console.error(error instanceof Error ? error.message : "Unable to load organizer data");
    }
  }

  async function refreshAll() {
    await Promise.all([refreshRecipes(), refreshSupportData()]);
  }

  async function openRecipe(id: string) {
    const recipe = await getRecipe(id);
    setSelectedRecipe(recipe);
    setTab("library");
    if (libraryLayout === "modal") setDetailModalOpen(true);
  }

  async function toggleFavorite(recipe: Recipe | RecipeSummary) {
    const updated = await updateRecipe(recipe.id, { favorite: !recipe.favorite });
    setSelectedRecipe(updated);
    await refreshRecipes();
  }

  async function handleDeleteRecipe(recipe: Recipe) {
    try {
      const impact = await getRecipeDeleteImpact(recipe.id);
      const usageLines = [
        `${impact.collectionCount} collection${impact.collectionCount === 1 ? "" : "s"}`,
        `${impact.customDayTemplateCount} custom day template${impact.customDayTemplateCount === 1 ? "" : "s"}`,
        `${impact.weeklyPlanDayCount} weekly plan day${impact.weeklyPlanDayCount === 1 ? "" : "s"}`
      ].join(", ");
      setConfirmation({
        title: `Delete ${recipe.name}?`,
        body: `This deletion is permanent. It removes the recipe from the library, favorites, collections, filters, custom days, and meal plans. Current usage: ${usageLines}.`,
        confirmLabel: "Delete recipe",
        onConfirm: async () => {
          await deleteRecipe(recipe.id);
          setDetailModalOpen(false);
          setSelectedRecipe(null);
          const [nextRecipes, nextCollections, nextTags, nextCustomDays, nextWeeklyPlans] = await Promise.all([
            listRecipes(filters),
            listCollections(),
            listTags(),
            listCustomDays(),
            listWeeklyMealPlans()
          ]);
          setRecipes(nextRecipes);
          setCollections(nextCollections);
          setTags(nextTags);
          setCustomDays(nextCustomDays);
          setWeeklyPlans(nextWeeklyPlans);
          setFilters((current) =>
            pruneInvalidFilters(current, {
              mealTypes: unique(nextRecipes.map((item) => item.mealType)),
              cuisines: unique(nextRecipes.map((item) => item.cuisine)),
              tags: nextTags.map((tag) => tag.name)
            })
          );
          if (nextRecipes.length) setSelectedRecipe(await getRecipe(nextRecipes[0].id));
        }
      });
    } catch (error) {
      console.error(error instanceof Error ? error.message : "Unable to prepare recipe deletion");
    }
  }

  async function handleRecipeCreated(input: RecipeInput, file?: File) {
    const recipe = await createRecipe(input);
    const finalRecipe = file ? await uploadRecipeImage(recipe.id, file) : recipe;
    setSelectedRecipe(finalRecipe);
    setEditingRecipe(null);
    setTab("library");
    await refreshAll();
  }

  async function handleRecipeUpdated(id: string, input: RecipeInput, file?: File) {
    const recipe = await updateRecipe(id, input);
    const finalRecipe = file ? await uploadRecipeImage(recipe.id, file) : recipe;
    setSelectedRecipe(finalRecipe);
    setEditingRecipe(null);
    setDetailModalOpen(false);
    setTab("library");
    await refreshAll();
  }

  function startEditingRecipe(recipe: Recipe) {
    setEditingRecipe(recipe);
    setDetailModalOpen(false);
    setTab("add");
  }

  async function handleBackgroundChange(file: File) {
    if (!file.type.startsWith("image/")) {
      setBackgroundStatus("Choose a JPG, PNG, WebP, AVIF, or another image file.");
      return;
    }
    if (file.size > 18 * 1024 * 1024) {
      setBackgroundStatus("Choose an image smaller than 18 MB.");
      return;
    }

    try {
      setBackgroundStatus("Saving your atmosphere...");
      await writeStoredBackground(file);
      if (customBackgroundUrl.current) URL.revokeObjectURL(customBackgroundUrl.current);
      const url = URL.createObjectURL(file);
      customBackgroundUrl.current = url;
      setBackgroundUrl(url);
      setBackgroundName(file.name);
      setUsesCustomBackground(true);
      setBackgroundStatus("Background and accent palette updated.");
    } catch {
      setBackgroundStatus("This browser could not save the background. Please try a smaller image.");
    }
  }

  async function resetBackground() {
    try {
      await clearStoredBackground();
    } finally {
      if (customBackgroundUrl.current) URL.revokeObjectURL(customBackgroundUrl.current);
      customBackgroundUrl.current = null;
      setBackgroundUrl(defaultBackground);
      setBackgroundName("Vault twilight");
      setUsesCustomBackground(false);
      setBackgroundStatus("Restored the original Vault atmosphere.");
    }
  }

  return (
    <>
      <div className="ambient-backdrop" style={{ backgroundImage: `url("${backgroundUrl}")` }} aria-hidden="true" />
      <div className="ambient-scrim" aria-hidden="true" />
      <main className="app-shell">
      <aside className="side-rail" aria-label="Main navigation">
        <div className="brand-lockup">
          <div className="brand-mark">
            <ChefHat size={22} />
          </div>
          <div className="brand-copy">
            <strong>Recipe Vault</strong>
            <span>Private cookbook</span>
          </div>
        </div>
        <p className="nav-caption">Cookbook</p>
        <NavButton active={tab === "library"} title="Recipe library" onClick={() => setTab("library")}>
          <LibraryBig size={20} />
        </NavButton>
        <NavButton active={tab === "collections"} title="Collections" onClick={() => setTab("collections")}>
          <Tags size={20} />
        </NavButton>
        <NavButton active={tab === "planner"} title="Meal planner" onClick={() => setTab("planner")}>
          <CalendarDays size={20} />
        </NavButton>
        <NavButton
          active={tab === "add"}
          title="Add recipe"
          onClick={() => {
            setEditingRecipe(null);
            setTab("add");
          }}
        >
          <Plus size={20} />
        </NavButton>
        <div className="nav-spacer" />
        <NavButton active={tab === "settings"} title="Settings" onClick={() => setTab("settings")}>
          <Settings size={20} />
        </NavButton>
        <div className="side-note">
          <span className="accent-orb" style={{ background: accentPalette.accent }} />
          <span>Palette follows your backdrop</span>
        </div>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div className="topbar-title">
            <p className="eyebrow">
              <BookOpenText size={15} /> Personal cookbook
            </p>
            <h1>Recipe Vault</h1>
            <p className="topbar-copy">A quiet place for the meals worth returning to.</p>
          </div>
          <div className="topbar-actions">
            <span className="library-count">
              <span className="status-dot" /> {recipes.length} recipe{recipes.length === 1 ? "" : "s"}
            </span>
            <button className="atmosphere-shortcut" type="button" onClick={() => setTab("settings")}>
              <Palette size={17} /> Atmosphere
            </button>
          </div>
        </header>

        {tab === "library" && (
          <>
            <div className={libraryLayout === "split" ? "library-layout split-mode" : "library-layout modal-mode"}>
              <section className="main-column">
                {featured && <FeaturedBanner recipe={featured} onOpen={openRecipe} />}
                <FilterBar filters={filters} options={filterOptions} expanded={filtersExpanded} onExpandedChange={setFiltersExpanded} onChange={setFilters} />
                <RecipeGrid recipes={recipes} selectedId={selectedRecipe?.id} onOpen={openRecipe} onFavorite={toggleFavorite} />
              </section>
              {libraryLayout === "split" && <RecipeDetail recipe={selectedRecipe} onFavorite={toggleFavorite} onEdit={startEditingRecipe} onDelete={handleDeleteRecipe} />}
            </div>
            {libraryLayout === "modal" && detailModalOpen && selectedRecipe && (
              <RecipeDetailModal recipe={selectedRecipe} onClose={() => setDetailModalOpen(false)} onFavorite={toggleFavorite} onEdit={startEditingRecipe} onDelete={handleDeleteRecipe} />
            )}
          </>
        )}

        {tab === "collections" && (
          <CollectionsView
            collections={collections}
            recipes={recipes}
            onCreate={async (name, description) => {
              const collection = await createCollection(name, description);
              await refreshSupportData();
              return collection;
            }}
            onAddRecipe={async (collectionId, recipeId) => {
              await addRecipeToCollection(collectionId, recipeId);
              await refreshSupportData();
            }}
            onRemoveRecipe={async (collectionId, recipeId) => {
              await removeRecipeFromCollection(collectionId, recipeId);
              await refreshSupportData();
            }}
            onDelete={(collection) =>
              setConfirmation({
                title: `Delete ${collection.name}?`,
                body: "This removes the collection and its membership list only. Recipes stay in your library.",
                confirmLabel: "Delete collection",
                onConfirm: async () => {
                  await deleteCollection(collection.id);
                  await refreshSupportData();
                }
              })
            }
          />
        )}

        {tab === "planner" && (
          <PlannerView
            recipes={recipes}
            customDays={customDays}
            weeklyPlans={weeklyPlans}
            onCreateCustomDay={async (input) => {
              const template = await createCustomDay(input);
              await refreshSupportData();
              return template;
            }}
            onUpdateCustomDay={async (id, input) => {
              const template = await updateCustomDay(id, input);
              await refreshSupportData();
              return template;
            }}
            onDeleteCustomDay={(template) =>
              setConfirmation({
                title: `Delete ${template.name}?`,
                body: "This clears the template from weekly plan days. Recipes and weekly plans remain.",
                confirmLabel: "Delete template",
                onConfirm: async () => {
                  await deleteCustomDay(template.id);
                  await refreshSupportData();
                }
              })
            }
            onCreatePlan={async (input) => {
              const plan = await createWeeklyMealPlan(input);
              await refreshSupportData();
              return plan;
            }}
            onUpdatePlan={async (id, input) => {
              const plan = await updateWeeklyMealPlan(id, input);
              await refreshSupportData();
              return plan;
            }}
            onDeletePlan={(plan) =>
              setConfirmation({
                title: `Delete ${plan.name}?`,
                body: "This removes the weekly plan only. Recipes and reusable day templates remain.",
                confirmLabel: "Delete plan",
                onConfirm: async () => {
                  await deleteWeeklyMealPlan(plan.id);
                  await refreshSupportData();
                }
              })
            }
          />
        )}

        {tab === "add" && (
          <AddRecipeView
            tags={tags}
            recipes={recipes}
            recipe={editingRecipe}
            onCancelEdit={() => {
              setEditingRecipe(null);
              setTab("library");
            }}
            onCreate={handleRecipeCreated}
            onUpdate={handleRecipeUpdated}
          />
        )}

        {tab === "settings" && (
          <SettingsView
            layout={libraryLayout}
            theme={themeMode}
            tags={tags}
            backgroundUrl={backgroundUrl}
            backgroundName={backgroundName}
            usesCustomBackground={usesCustomBackground}
            backgroundStatus={backgroundStatus}
            accentPalette={accentPalette}
            onLayoutChange={setLibraryLayout}
            onThemeChange={setThemeMode}
            onBackgroundChange={handleBackgroundChange}
            onResetBackground={resetBackground}
            onRenameTag={async (id, name) => {
              await renameTag(id, name);
              await refreshAll();
            }}
            onDeleteTag={(tag) =>
              setConfirmation({
                title: `Delete ${tag.name}?`,
                body: `This removes the tag from ${tag.recipeCount} recipe${tag.recipeCount === 1 ? "" : "s"}. Recipes stay in your library.`,
                confirmLabel: "Delete tag",
                onConfirm: async () => {
                  await deleteTag(tag.id);
                  await refreshAll();
                }
              })
            }
          />
        )}
      </section>

      {confirmation && <ConfirmationModal confirmation={confirmation} onClose={() => setConfirmation(null)} />}
      </main>
    </>
  );
}

function NavButton({ active, title, onClick, children }: { active: boolean; title: string; onClick: () => void; children: ReactNode }) {
  return (
    <button className={active ? "active" : ""} onClick={onClick} title={title} aria-label={title}>
      {children}
      <span>{title}</span>
    </button>
  );
}

function FeaturedBanner({ recipe, onOpen }: { recipe: RecipeSummary; onOpen: (id: string) => void }) {
  return (
    <button className="featured-banner" onClick={() => onOpen(recipe.id)}>
      <img src={resolveImage(recipe.imageUrl)} alt="" />
      <div className="featured-copy">
        <p className="eyebrow">
          <Sparkles size={16} /> Today's table
        </p>
        <h2>{recipe.name}</h2>
        <p>{recipe.description}</p>
        <div className="meta-row">
          <span>
            <Clock3 size={15} /> {recipe.cookTimeMinutes} min
          </span>
          <span>
            <Star size={15} /> {recipe.rating.toFixed(1)}
          </span>
          <span>{recipe.mealType}</span>
          <span>{recipe.cuisine}</span>
        </div>
      </div>
    </button>
  );
}

function FilterBar({
  filters,
  options,
  expanded,
  onExpandedChange,
  onChange
}: {
  filters: RecipeQuery;
  options: ReturnType<typeof collectFilterOptions>;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  onChange: (filters: RecipeQuery) => void;
}) {
  const chips = buildFilterChips(filters);
  const clearable = chips.length > 0;

  return (
    <section className="filter-console">
      <div className="filter-header">
        <div className="filter-group search-group">
          <span className="filter-label">Search</span>
          <label className="search-box">
            <Search size={18} />
            <input value={filters.search ?? ""} onChange={(event) => onChange({ ...filters, search: event.target.value })} placeholder="Search recipes" />
          </label>
        </div>
        <div className="filter-group">
          <span className="filter-label">Sort</span>
          <select value={filters.sort ?? "default"} onChange={(event) => onChange({ ...filters, sort: event.target.value as RecipeSort })}>
            <option value="default">Favorites, newest</option>
            <option value="name">Name A-Z</option>
            <option value="rating">Rating high-low</option>
            <option value="cookTime">Cook time low-high</option>
            <option value="updated">Recently updated</option>
          </select>
        </div>
        <button className="secondary-button filter-toggle" type="button" onClick={() => onExpandedChange(!expanded)} aria-expanded={expanded}>
          <SlidersHorizontal size={16} /> {filterToggleLabel(chips.length)}
        </button>
        {clearable && (
          <button className="clear-filters" onClick={() => onChange(clearFiltersPreservingSort(filters))}>
            Clear all
          </button>
        )}
      </div>
      {expanded && (
        <div className="filter-detail-panel">
          <div className="filter-group filter-common">
            <span className="filter-label">Common filters</span>
            <label className="inline-toggle">
              <input type="checkbox" checked={Boolean(filters.favorite)} onChange={(event) => onChange({ ...filters, favorite: event.target.checked })} />
              Favorites
            </label>
            <MultiSelectField label="Meal type" value={filters.mealTypes ?? []} options={options.mealTypes} onChange={(mealTypes) => onChange({ ...filters, mealTypes })} />
            <MultiSelectField label="Cuisine" value={filters.cuisines ?? []} options={options.cuisines} onChange={(cuisines) => onChange({ ...filters, cuisines })} />
            <MultiSelectField label="Tags" value={filters.tags ?? []} options={options.tags} allowCustom onChange={(tags) => onChange({ ...filters, tags })} />
            <SegmentedControl
              label="Tag match mode"
              value={filters.tagMatchMode ?? "or"}
              options={[
                { value: "or", label: "Any" },
                { value: "and", label: "All" }
              ]}
              onChange={(tagMatchMode) => onChange({ ...filters, tagMatchMode })}
            />
          </div>
          <div className="filter-group advanced-filters">
            <span className="filter-label">
              <Filter size={16} /> Ingredient filters
            </span>
            <MultiSelectField
              label="Includes"
              value={filters.includeIngredients ?? []}
              options={options.ingredients}
              allowCustom
              onChange={(includeIngredients) => onChange({ ...filters, includeIngredients })}
            />
            <SegmentedControl
              label="Included ingredient match mode"
              value={filters.ingredientMatchMode ?? "or"}
              options={[
                { value: "or", label: "Any" },
                { value: "and", label: "All" }
              ]}
              onChange={(ingredientMatchMode) => onChange({ ...filters, ingredientMatchMode })}
            />
            <MultiSelectField
              label="Excludes"
              value={filters.excludeIngredients ?? []}
              options={options.ingredients}
              allowCustom
              onChange={(excludeIngredients) => onChange({ ...filters, excludeIngredients })}
            />
          </div>
        </div>
      )}
      <div className="active-filter-row">
        {chips.length === 0 && <span className="muted-text">No active filters</span>}
        {chips.map((chip) => (
          <button className="filter-chip" key={chip.key} onClick={() => onChange(removeFilterChip(filters, chip.key))}>
            {chip.label}
            <X size={14} />
          </button>
        ))}
      </div>
    </section>
  );
}

function MultiSelectField({
  label,
  value,
  options,
  allowCustom = false,
  onChange
}: {
  label: string;
  value: string[];
  options: string[];
  allowCustom?: boolean;
  onChange: (value: string[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const listId = `${label.toLowerCase().replace(/\s+/g, "-")}-options`;

  function addValue(item: string) {
    const next = item.trim();
    if (!next || value.some((existing) => existing.toLowerCase() === next.toLowerCase())) return;
    if (!allowCustom && !options.includes(next)) return;
    onChange([...value, next]);
    setDraft("");
  }

  return (
    <div className="multi-select-field">
      <span>{label}</span>
      <div className="selected-tags">
        {value.map((item) => (
          <button type="button" className="filter-chip" key={item} onClick={() => onChange(value.filter((selected) => selected !== item))}>
            {item}
            <X size={14} />
          </button>
        ))}
      </div>
      <div className="tag-entry-row">
        <input value={draft} list={listId} onChange={(event) => setDraft(event.target.value)} placeholder={`Add ${label.toLowerCase()}`} />
        <datalist id={listId}>
          {options
            .filter((option) => !value.some((selected) => selected.toLowerCase() === option.toLowerCase()))
            .map((option) => (
              <option key={option} value={option} />
            ))}
        </datalist>
        <button type="button" onClick={() => addValue(draft)} disabled={!draft.trim()}>
          Add
        </button>
      </div>
    </div>
  );
}

function RecipeGrid({ recipes, selectedId, onOpen, onFavorite }: { recipes: RecipeSummary[]; selectedId?: string; onOpen: (id: string) => void; onFavorite: (recipe: RecipeSummary) => void }) {
  if (!recipes.length) return <div className="empty-state">No matching recipes. Adjust search, tags, or ingredient filters to widen the recipe shelf.</div>;
  return (
    <section className="recipe-grid">
      {recipes.map((recipe) => (
        <article className={`recipe-card ${recipe.id === selectedId ? "selected" : ""}`} key={recipe.id}>
          <button className="card-image" onClick={() => onOpen(recipe.id)}>
            <img src={resolveImage(recipe.imageUrl)} alt="" />
          </button>
          <div className="card-body">
            <div className="card-heading">
              <button onClick={() => onOpen(recipe.id)}>{recipe.name}</button>
              <button className={recipe.favorite ? "icon-button favorite" : "icon-button"} onClick={() => onFavorite(recipe)} title="Toggle favorite">
                <Heart size={18} fill={recipe.favorite ? "currentColor" : "none"} />
              </button>
            </div>
            <p>{recipe.description}</p>
            <div className="meta-row compact">
              <span>{recipe.cookTimeMinutes} min</span>
              <span>{recipe.mealType}</span>
              <span>{recipe.cuisine}</span>
              <span>{recipe.rating.toFixed(1)}</span>
            </div>
            <div className="tag-row">
              {recipe.tags.slice(0, 4).map((tag) => (
                <span key={tag}>{tag}</span>
              ))}
            </div>
          </div>
        </article>
      ))}
    </section>
  );
}

function RecipeDetail({
  recipe,
  onFavorite,
  onEdit,
  onDelete
}: {
  recipe: Recipe | null;
  onFavorite: (recipe: Recipe) => void;
  onEdit: (recipe: Recipe) => void;
  onDelete?: (recipe: Recipe) => void;
}) {
  const [servings, setServings] = useState(1);
  useEffect(() => {
    if (recipe) setServings(recipe.servings);
  }, [recipe?.id, recipe?.servings]);
  if (!recipe) return <aside className="detail-panel empty-state">Select a recipe to view ingredients, steps, serving scaling, and macros.</aside>;

  const scaledIngredients = recipe.ingredients.map((ingredient) => scaleIngredient(ingredient, recipe.servings, servings));
  const nutrition = recipeNutritionForServings(recipe, servings);

  return (
    <aside className="detail-panel">
      <img className="detail-image" src={resolveImage(recipe.imageUrl)} alt="" />
      <div className="detail-header">
        <div>
          <p className="eyebrow">{recipe.mealType} plate</p>
          <h2 id="recipe-detail-title">{recipe.name}</h2>
        </div>
        <div className="detail-actions">
          <button className={recipe.favorite ? "icon-button favorite" : "icon-button"} onClick={() => onFavorite(recipe)} title="Toggle favorite">
            <Heart size={20} fill={recipe.favorite ? "currentColor" : "none"} />
          </button>
          <button className="icon-button" onClick={() => onEdit(recipe)} title="Edit recipe">
            <Pencil size={18} />
          </button>
          {onDelete && (
            <button className="icon-button danger" onClick={() => onDelete(recipe)} title="Delete recipe">
              <Trash2 size={18} />
            </button>
          )}
        </div>
      </div>
      <p className="detail-description">{recipe.description}</p>
      <div className="meta-row">
        <span>{recipe.cuisine}</span>
        <span>{recipe.cookTimeMinutes} min</span>
        <span>{recipe.rating.toFixed(1)} stars</span>
      </div>
      <label className="serving-control">
        Servings
        <input min="1" step="1" type="number" value={servings} onChange={(event) => setServings(Number(event.target.value) || 1)} />
      </label>
      <MacroGrid nutrition={nutrition} />
      <div className="recipe-method-grid">
        <section className="recipe-method-section">
          <div className="section-heading compact-heading">
            <h3>Ingredients</h3>
            <span className="count-chip">{scaledIngredients.length} items</span>
          </div>
          <ul className="ingredient-list">
            {scaledIngredients.map((ingredient) => (
              <li key={ingredient.id}>
                <span>
                  {formatNumber(ingredient.quantity)} {ingredient.unit}
                </span>
                <strong>{ingredient.name}</strong>
                {ingredient.notes && <em>{ingredient.notes}</em>}
              </li>
            ))}
          </ul>
        </section>
        <section className="recipe-method-section">
          <div className="section-heading compact-heading">
            <h3>Instructions</h3>
            <span className="count-chip">{recipe.instructions.length} steps</span>
          </div>
          <ol className="instruction-list">
            {recipe.instructions.map((step) => (
              <li key={step.id}>
                <span>{step.text}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </aside>
  );
}

function RecipeDetailModal({
  recipe,
  onClose,
  onFavorite,
  onEdit,
  onDelete
}: {
  recipe: Recipe;
  onClose: () => void;
  onFavorite: (recipe: Recipe) => void;
  onEdit: (recipe: Recipe) => void;
  onDelete: (recipe: Recipe) => void;
}) {
  const modalRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    modalRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.currentTarget === event.target && onClose()}>
      <div className="recipe-modal" role="dialog" aria-modal="true" aria-labelledby="recipe-detail-title" tabIndex={-1} ref={modalRef}>
        <button className="modal-close icon-button" onClick={onClose} title="Close recipe details">
          <X size={20} />
        </button>
        <RecipeDetail recipe={recipe} onFavorite={onFavorite} onEdit={onEdit} onDelete={onDelete} />
      </div>
    </div>
  );
}

function CollectionsView({
  collections,
  recipes,
  onCreate,
  onAddRecipe,
  onRemoveRecipe,
  onDelete
}: {
  collections: Collection[];
  recipes: RecipeSummary[];
  onCreate: (name: string, description: string) => Promise<Collection>;
  onAddRecipe: (collectionId: string, recipeId: string) => Promise<void>;
  onRemoveRecipe: (collectionId: string, recipeId: string) => Promise<void>;
  onDelete: (collection: Collection) => void;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedId, setSelectedId] = useState(collections[0]?.id ?? "");
  const [recipeId, setRecipeId] = useState(recipes[0]?.id ?? "");

  useEffect(() => {
    if (!selectedId && collections[0]) setSelectedId(collections[0].id);
    if (selectedId && !collections.some((collection) => collection.id === selectedId)) setSelectedId(collections[0]?.id ?? "");
  }, [collections, selectedId]);

  const selectedCollection = collections.find((collection) => collection.id === selectedId);
  const collectionRecipes = selectedCollection?.recipeIds.map((id) => recipes.find((recipe) => recipe.id === id)).filter(Boolean) as RecipeSummary[];
  const availableRecipes = selectedCollection ? recipes.filter((recipe) => !selectedCollection.recipeIds.includes(recipe.id)) : recipes;

  useEffect(() => {
    if (!availableRecipes.some((recipe) => recipe.id === recipeId)) setRecipeId(availableRecipes[0]?.id ?? "");
  }, [availableRecipes, recipeId]);

  return (
    <section className="organizer-view">
      <div className="tool-panel">
        <h2>Collections</h2>
        <p className="panel-copy">Create a focused set, select it, then add saved recipes into that group.</p>
        <form
          className="stack-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!name.trim()) return;
            const collection = await onCreate(name.trim(), description.trim());
            setSelectedId(collection.id);
            setName("");
            setDescription("");
          }}
        >
          <Field label="Collection name">
            <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Weeknight Dinners" />
          </Field>
          <Field label="Description">
            <input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Fast dinners for busy nights" />
          </Field>
          <button type="submit">
            <Plus size={17} /> Create collection
          </button>
        </form>
        <div className="selection-list" aria-label="Existing collections">
          {collections.length === 0 && <div className="empty-state compact-empty">Create your first collection to start organizing recipes.</div>}
          {collections.map((collection) => (
            <button className={collection.id === selectedId ? "selected" : ""} key={collection.id} onClick={() => setSelectedId(collection.id)}>
              <strong>{collection.name}</strong>
              <span>{collection.recipeIds.length} recipes</span>
            </button>
          ))}
        </div>
      </div>
      <div className="organizer-main">
        {!selectedCollection ? (
          <div className="empty-state">No collection selected. Create a collection or choose one from the left panel.</div>
        ) : (
          <>
            <div className="section-heading">
              <div>
                <p className="eyebrow">Selected collection</p>
                <h2>{selectedCollection.name}</h2>
                <p>{selectedCollection.description || "A personal recipe grouping."}</p>
              </div>
              <div className="heading-actions">
                <span className="count-chip">{collectionRecipes.length} recipes</span>
                <button className="icon-button danger" onClick={() => onDelete(selectedCollection)} title="Delete collection">
                  <Trash2 size={17} />
                </button>
              </div>
            </div>
            <form
              className="inline-add-form"
              onSubmit={async (event) => {
                event.preventDefault();
                if (recipeId) await onAddRecipe(selectedCollection.id, recipeId);
              }}
            >
              <Field label="Add recipe">
                <select value={recipeId} onChange={(event) => setRecipeId(event.target.value)} disabled={!availableRecipes.length}>
                  {availableRecipes.map((recipe) => (
                    <option key={recipe.id} value={recipe.id}>
                      {recipe.name}
                    </option>
                  ))}
                </select>
              </Field>
              <button type="submit" disabled={!recipeId}>
                <ListPlus size={17} /> Add recipe
              </button>
            </form>
            <RecipeRowList
              recipes={collectionRecipes}
              emptyText="This collection is empty. Add a recipe from the selector above."
              action={(recipe) => (
                <button className="icon-button danger" onClick={() => onRemoveRecipe(selectedCollection.id, recipe.id)} title="Remove from collection">
                  <Trash2 size={17} />
                </button>
              )}
            />
          </>
        )}
      </div>
    </section>
  );
}

function PlannerView({
  recipes,
  customDays,
  weeklyPlans,
  onCreateCustomDay,
  onUpdateCustomDay,
  onDeleteCustomDay,
  onCreatePlan,
  onUpdatePlan,
  onDeletePlan
}: {
  recipes: RecipeSummary[];
  customDays: CustomDayTemplate[];
  weeklyPlans: WeeklyMealPlan[];
  onCreateCustomDay: (input: CustomDayTemplateInput) => Promise<CustomDayTemplate>;
  onUpdateCustomDay: (id: string, input: Partial<CustomDayTemplateInput>) => Promise<CustomDayTemplate>;
  onDeleteCustomDay: (template: CustomDayTemplate) => void;
  onCreatePlan: (input: { name: string; weekStartDate: string; days?: Partial<Record<DayKey, string | undefined>> }) => Promise<WeeklyMealPlan>;
  onUpdatePlan: (id: string, input: { name?: string; weekStartDate?: string; days?: Partial<Record<DayKey, string | undefined>> }) => Promise<WeeklyMealPlan>;
  onDeletePlan: (plan: WeeklyMealPlan) => void;
}) {
  const [templateDraft, setTemplateDraft] = useState<CustomDayTemplateInput>({ name: "", breakfastRecipeId: "", lunchRecipeId: "", dinnerRecipeId: "" });
  const [selectedTemplateId, setSelectedTemplateId] = useState(customDays[0]?.id ?? "");
  const [planName, setPlanName] = useState("");
  const [selectedPlanId, setSelectedPlanId] = useState(weeklyPlans[0]?.id ?? "");
  const [error, setError] = useState("");
  const [plannerTab, setPlannerTab] = useState<"plans" | "customDays">("plans");

  useEffect(() => {
    if (!selectedTemplateId && customDays[0]) setSelectedTemplateId(customDays[0].id);
    if (selectedTemplateId && !customDays.some((template) => template.id === selectedTemplateId)) setSelectedTemplateId(customDays[0]?.id ?? "");
  }, [customDays, selectedTemplateId]);

  useEffect(() => {
    if (!selectedPlanId && weeklyPlans[0]) setSelectedPlanId(weeklyPlans[0].id);
    if (selectedPlanId && !weeklyPlans.some((plan) => plan.id === selectedPlanId)) setSelectedPlanId(weeklyPlans[0]?.id ?? "");
  }, [weeklyPlans, selectedPlanId]);

  const selectedTemplate = customDays.find((template) => template.id === selectedTemplateId);
  const selectedPlan = weeklyPlans.find((plan) => plan.id === selectedPlanId);

  useEffect(() => {
    if (selectedTemplate) setTemplateDraft(toTemplateInput(selectedTemplate));
  }, [selectedTemplateId]);

  async function saveTemplate() {
    if (!templateDraft.name.trim()) return setError("Custom day name is required.");
    if (!templateDraft.breakfastRecipeId && !templateDraft.lunchRecipeId && !templateDraft.dinnerRecipeId) return setError("Choose at least one breakfast, lunch, or dinner recipe.");
    setError("");
    const input = cleanTemplateInput(templateDraft);
    const saved = selectedTemplate ? await onUpdateCustomDay(selectedTemplate.id, input) : await onCreateCustomDay(input);
    setSelectedTemplateId(saved.id);
  }

  async function createPlan() {
    if (!planName.trim()) return setError("Weekly plan name is required.");
    setError("");
    const plan = await onCreatePlan({ name: planName.trim(), weekStartDate: theoreticalWeekStartDate });
    setSelectedPlanId(plan.id);
    setPlanName("");
  }

  async function assignTemplate(dayKey: DayKey, customDayId: string) {
    if (!selectedPlan) return;
    await onUpdatePlan(selectedPlan.id, {
      days: Object.fromEntries(selectedPlan.days.map((day) => [day.dayKey, day.dayKey === dayKey ? customDayId || undefined : day.customDayId])) as Partial<Record<DayKey, string | undefined>>
    });
  }

  return (
    <section className="planner-shell">
      <SegmentedControl
        label="Planner section"
        value={plannerTab}
        options={[
          { value: "plans", label: "Meal Plans", icon: <CalendarDays size={16} /> },
          { value: "customDays", label: "Custom Days", icon: <ListPlus size={16} /> }
        ]}
        onChange={setPlannerTab}
      />
      {error && <div className="form-error">{error}</div>}
      {plannerTab === "customDays" ? (
      <section className="planner-workspace single-panel">
      <div className="tool-panel custom-days-panel">
        <div className="section-heading compact-heading">
          <div>
            <h2>Custom Days</h2>
            <p className="panel-copy">Build reusable breakfast, lunch, and dinner templates, then assign them to weekly plan days.</p>
          </div>
        </div>
        <div className="custom-days-layout">
          <div className="custom-day-picker">
            <div className="selection-list template-list">
              <button className={!selectedTemplate ? "selected" : ""} onClick={() => {
                setSelectedTemplateId("");
                setTemplateDraft({ name: "", breakfastRecipeId: "", lunchRecipeId: "", dinnerRecipeId: "" });
              }}>
                <strong>New custom day</strong>
                <span>Create a reusable template</span>
              </button>
              {customDays.map((template) => (
                <button className={template.id === selectedTemplateId ? "selected" : ""} key={template.id} onClick={() => setSelectedTemplateId(template.id)}>
                  <strong>{template.name}</strong>
                  <span>{describeTemplate(template, recipes)}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="stack-form custom-day-editor">
            <Field label="Template name">
              <input value={templateDraft.name} onChange={(event) => setTemplateDraft({ ...templateDraft, name: event.target.value })} placeholder="Light Day" />
            </Field>
            <div className="custom-day-meals">
              <RecipeSelect label="Breakfast" value={templateDraft.breakfastRecipeId} recipes={recipes} onChange={(breakfastRecipeId) => setTemplateDraft({ ...templateDraft, breakfastRecipeId })} />
              <RecipeSelect label="Lunch" value={templateDraft.lunchRecipeId} recipes={recipes} onChange={(lunchRecipeId) => setTemplateDraft({ ...templateDraft, lunchRecipeId })} />
              <RecipeSelect label="Dinner" value={templateDraft.dinnerRecipeId} recipes={recipes} onChange={(dinnerRecipeId) => setTemplateDraft({ ...templateDraft, dinnerRecipeId })} />
            </div>
            <div className="custom-day-actions">
              <button type="button" onClick={saveTemplate}>
                <Plus size={17} /> {selectedTemplate ? "Save template" : "Create template"}
              </button>
              {selectedTemplate && (
                <button className="secondary-danger" type="button" onClick={() => onDeleteCustomDay(selectedTemplate)}>
                  <Trash2 size={17} /> Delete template
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
      </section>
      ) : (
      <section className="planner-workspace single-panel">
      <div className="organizer-main">
        <div className="tool-panel">
          <h2>Weekly Meal Plans</h2>
          <div className="planner-add-form">
            <Field label="Plan name">
              <input value={planName} onChange={(event) => setPlanName(event.target.value)} placeholder="Next Week" />
            </Field>
            <button type="button" onClick={createPlan}>
              <Plus size={17} /> Create weekly plan
            </button>
          </div>
          <div className="selection-list horizontal-list">
            {weeklyPlans.length === 0 && <div className="empty-state compact-empty">Create a weekly plan to assign custom days from Sunday through Saturday.</div>}
            {weeklyPlans.map((plan) => (
              <button className={plan.id === selectedPlanId ? "selected" : ""} key={plan.id} onClick={() => setSelectedPlanId(plan.id)}>
                <strong>{plan.name}</strong>
                <span>{plan.days.filter((day) => day.customDayId).length} assigned day{plan.days.filter((day) => day.customDayId).length === 1 ? "" : "s"}</span>
              </button>
            ))}
          </div>
        </div>
        {!selectedPlan ? (
          <div className="empty-state">No weekly plan selected. Create or select one to assign custom day templates.</div>
        ) : (
          <div className="tool-panel weekly-plan-detail">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Weekly plan</p>
                <h2>{selectedPlan.name}</h2>
              </div>
              <button className="icon-button danger" onClick={() => onDeletePlan(selectedPlan)} title="Delete weekly plan">
                <Trash2 size={17} />
              </button>
            </div>
            <div className="weekly-plan-body">
              <div className="week-grid">
                {selectedPlan.days.map((day) => {
                  const template = customDays.find((item) => item.id === day.customDayId);
                  return (
                    <section className="week-day-panel" key={day.dayKey}>
                      <h3>{titleCase(day.dayKey)}</h3>
                      <select value={day.customDayId ?? ""} onChange={(event) => assignTemplate(day.dayKey, event.target.value)}>
                        <option value="">No template</option>
                        {customDays.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                      </select>
                      <p>{template ? describeTemplate(template, recipes) : "No meals assigned"}</p>
                      <DayMacroSummary nutrition={template?.nutrition} />
                    </section>
                  );
                })}
              </div>
              <details className="plan-macro-details">
                <summary>Full plan macros</summary>
                <div className="macro-summary">
                  <MacroGrid nutrition={selectedPlan.nutrition} compact />
                </div>
              </details>
            </div>
          </div>
        )}
      </div>
      </section>
      )}
    </section>
  );
}

function AddRecipeView({
  tags,
  recipes,
  recipe,
  onCancelEdit,
  onCreate,
  onUpdate
}: {
  tags: Tag[];
  recipes: RecipeSummary[];
  recipe: Recipe | null;
  onCancelEdit: () => void;
  onCreate: (input: RecipeInput, file?: File) => Promise<void>;
  onUpdate: (id: string, input: RecipeInput, file?: File) => Promise<void>;
}) {
  const [basics, setBasics] = useState(() => recipeBasicsDraft(recipe));
  const [selectedMealTypes, setSelectedMealTypes] = useState<string[]>(() => parseMealTypeList(recipe?.mealType ?? "Dinner"));
  const [selectedCuisines, setSelectedCuisines] = useState<string[]>(() => parseCuisineList(recipe?.cuisine ?? "American"));
  const [selectedTags, setSelectedTags] = useState<string[]>(() => recipe?.tags ?? []);
  const [ingredients, setIngredients] = useState<IngredientDraft[]>(() => recipeIngredientDrafts(recipe));
  const [steps, setSteps] = useState<InstructionDraft[]>(() => recipeInstructionDrafts(recipe));
  const [nutrition, setNutrition] = useState<Nutrition>(() => recipe?.nutrition ?? {});
  const [favorite, setFavorite] = useState(() => recipe?.favorite ?? false);
  const [file, setFile] = useState<File | undefined>();
  const [error, setError] = useState("");
  const isEditing = Boolean(recipe);

  useEffect(() => {
    setBasics(recipeBasicsDraft(recipe));
    setSelectedMealTypes(parseMealTypeList(recipe?.mealType ?? "Dinner"));
    setSelectedCuisines(parseCuisineList(recipe?.cuisine ?? "American"));
    setSelectedTags(recipe?.tags ?? []);
    setIngredients(recipeIngredientDrafts(recipe));
    setSteps(recipeInstructionDrafts(recipe));
    setNutrition(recipe?.nutrition ?? {});
    setFavorite(recipe?.favorite ?? false);
    setFile(undefined);
    setError("");
  }, [recipe?.id]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const inputIngredients = ingredientsToRecipeInput(ingredients, recipe);
    const inputInstructions = instructionDraftsToInput(steps);
    const servings = Number(basics.servings);
    const cookTimeMinutes = Number(basics.cookTimeMinutes);
    const rating = Number(basics.rating);
    const validationError = validateRecipeForm({ name: basics.name, description: basics.description, servings, cookTimeMinutes, ingredients: inputIngredients.length, instructions: inputInstructions.length });
    if (validationError) return setError(validationError);
    setError("");
    const input = {
      name: basics.name.trim(),
      imageUrl: basics.imageUrl.trim() || undefined,
      description: basics.description.trim(),
      ingredients: inputIngredients,
      instructions: inputInstructions,
      servings,
      cookTimeMinutes,
      mealType: formatMealTypeList(selectedMealTypes),
      cuisine: formatCuisineList(selectedCuisines),
      tags: selectedTags,
      rating: Number.isFinite(rating) ? rating : 0,
      favorite,
      nutrition
    };
    if (recipe) await onUpdate(recipe.id, input, file);
    else await onCreate(input, file);
  }

  return (
    <section className="add-view">
      <div className="tool-panel wide">
        <div className="section-heading compact-heading">
          <div>
            <h2>{isEditing ? "Edit Recipe" : "Add Recipe"}</h2>
            <p className="panel-copy">
              {isEditing ? "Update the recipe details, ingredients, steps, tags, image, and macro values." : "Add the details your kitchen shelf needs for serving changes, filtering, and easy planning later."}
            </p>
          </div>
          {isEditing && (
            <button className="secondary-button" type="button" onClick={onCancelEdit}>
              Cancel edit
            </button>
          )}
        </div>
        {error && <div className="form-error">{error}</div>}
        <form className="recipe-form" onSubmit={handleSubmit}>
          <section className="form-section">
            <h3>Basics</h3>
            <div className="form-grid">
              <Field label="Recipe name">
                <input required value={basics.name} onChange={(event) => setBasics({ ...basics, name: event.target.value })} placeholder="Forest Noodle Bowl" />
              </Field>
              <Field label="Image URL">
                <input value={basics.imageUrl} onChange={(event) => setBasics({ ...basics, imageUrl: event.target.value })} placeholder="https://..." />
              </Field>
              <Field label="Meal types">
                <CreatableTagInput
                  availableTags={mealTypeOptions(recipes)}
                  value={selectedMealTypes}
                  onChange={setSelectedMealTypes}
                  placeholder="Type meal type and add"
                  buttonLabel="Add type"
                />
              </Field>
              <Field label="Cuisines">
                <CreatableTagInput
                  availableTags={cuisineOptions(recipes)}
                  value={selectedCuisines}
                  onChange={setSelectedCuisines}
                  placeholder="Type cuisine and add"
                  buttonLabel="Add cuisine"
                />
              </Field>
              <Field label="Servings">
                <input type="number" min="1" value={basics.servings} onChange={(event) => setBasics({ ...basics, servings: event.target.value })} />
              </Field>
              <Field label="Cook time, minutes">
                <input type="number" min="0" value={basics.cookTimeMinutes} onChange={(event) => setBasics({ ...basics, cookTimeMinutes: event.target.value })} />
              </Field>
              <Field label="Rating">
                <input type="number" min="0" max="5" step="0.1" value={basics.rating} onChange={(event) => setBasics({ ...basics, rating: event.target.value })} />
              </Field>
            </div>
            <Field label="Tags">
              <CreatableTagInput availableTags={tags.map((tag) => tag.name)} value={selectedTags} onChange={setSelectedTags} />
            </Field>
            <Field label="Short description">
              <textarea required value={basics.description} onChange={(event) => setBasics({ ...basics, description: event.target.value })} placeholder="A quick description for the recipe card." />
            </Field>
            <Field label="Local image upload">
              <label className="file-control">
                <ImagePlus size={18} />
                <span>{file?.name ?? (isEditing ? "Choose replacement image file" : "Choose image file")}</span>
                <input type="file" accept="image/*" onChange={(event) => setFile(event.target.files?.[0])} />
              </label>
            </Field>
          </section>
          <IngredientEditor ingredients={ingredients} onChange={setIngredients} />
          <InstructionEditor steps={steps} onChange={setSteps} />
          <section className="form-section">
            <h3>Recipe-level macros</h3>
            <div className="macro-editor">
              {macroKeys.map((key) => (
                <Field label={key} key={key}>
                  <input type="number" min="0" value={nutrition[key] ?? ""} onChange={(event) => setNutrition({ ...nutrition, [key]: event.target.value ? Number(event.target.value) : undefined })} />
                </Field>
              ))}
            </div>
          </section>
          <label className="inline-toggle">
            <input type="checkbox" checked={favorite} onChange={(event) => setFavorite(event.target.checked)} />
            Favorite
          </label>
          <button type="submit">
            {isEditing ? <Pencil size={17} /> : <Plus size={17} />} {isEditing ? "Save recipe" : "Add recipe"}
          </button>
        </form>
      </div>
    </section>
  );
}

function SettingsView({
  layout,
  theme,
  tags,
  backgroundUrl,
  backgroundName,
  usesCustomBackground,
  backgroundStatus,
  accentPalette,
  onLayoutChange,
  onThemeChange,
  onBackgroundChange,
  onResetBackground,
  onRenameTag,
  onDeleteTag
}: {
  layout: LibraryLayoutMode;
  theme: ThemeMode;
  tags: Tag[];
  backgroundUrl: string;
  backgroundName: string;
  usesCustomBackground: boolean;
  backgroundStatus: string;
  accentPalette: AccentPalette;
  onLayoutChange: (layout: LibraryLayoutMode) => void;
  onThemeChange: (theme: ThemeMode) => void;
  onBackgroundChange: (file: File) => Promise<void>;
  onResetBackground: () => Promise<void>;
  onRenameTag: (id: string, name: string) => Promise<void>;
  onDeleteTag: (tag: Tag) => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    setDrafts(Object.fromEntries(tags.map((tag) => [tag.id, tag.name])));
  }, [tags]);

  return (
    <section className="settings-view">
      <div className="tool-panel atmosphere-panel">
        <div className="atmosphere-preview" style={{ backgroundImage: `url("${backgroundUrl}")` }}>
          <div className="preview-glass">
            <span>{usesCustomBackground ? "Custom atmosphere" : "Vault original"}</span>
            <strong>{backgroundName}</strong>
          </div>
        </div>
        <div className="atmosphere-controls">
          <div>
            <p className="eyebrow">
              <Palette size={15} /> Appearance
            </p>
            <h2>Make the room yours</h2>
            <p className="panel-copy">
              Choose an image from your device. It stays in this browser, and the interface builds a complementary accent palette from it automatically.
            </p>
          </div>
          <div className="background-actions">
            <label className="background-upload">
              <ImageUp size={18} />
              <span>Choose background</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void onBackgroundChange(file);
                  event.currentTarget.value = "";
                }}
              />
            </label>
            <button className="secondary-button" type="button" onClick={() => void onResetBackground()} disabled={!usesCustomBackground}>
              <RotateCcw size={17} /> Restore default
            </button>
          </div>
          <div className="palette-readout">
            <span className="palette-swatch" style={{ background: accentPalette.accent }} />
            <div>
              <strong>Adaptive accent</strong>
              <span>Buttons, links, focus rings, and selected states follow this tone.</span>
            </div>
          </div>
          {backgroundStatus && (
            <p className="appearance-status" role="status">
              {backgroundStatus}
            </p>
          )}
        </div>
      </div>
      <div className="tool-panel">
        <h2>Settings</h2>
        <p className="panel-copy">Tune the glass surface and choose how recipe details open.</p>
        <section className="form-section">
          <h3>Glass tone</h3>
          <SegmentedControl
            label="Color theme"
            value={theme}
            options={[
              { value: "light", label: "Daylight", icon: <Sun size={16} /> },
              { value: "dark", label: "Moonlight", icon: <Moon size={16} /> }
            ]}
            onChange={onThemeChange}
          />
        </section>
        <section className="form-section">
          <h3>Library layout</h3>
          <SegmentedControl
            label="Recipe detail layout"
            value={layout}
            options={[
              { value: "split", label: "Split", icon: <PanelRightOpen size={16} /> },
              { value: "modal", label: "Modal", icon: <Eye size={16} /> }
            ]}
            onChange={onLayoutChange}
          />
        </section>
      </div>
      <div className="tool-panel">
        <h2>Tag Management</h2>
        <p className="panel-copy">Rename tags or remove them from recipes. Renaming to an existing tag merges their recipe lists.</p>
        <div className="tag-management-list">
          {tags.length === 0 && <div className="empty-state">No tags yet. Tags appear here after recipes are created.</div>}
          {tags.map((tag) => (
            <article className="tag-management-row" key={tag.id}>
              <Field label={`${tag.recipeCount} recipe${tag.recipeCount === 1 ? "" : "s"}`}>
                <input value={drafts[tag.id] ?? tag.name} onChange={(event) => setDrafts({ ...drafts, [tag.id]: event.target.value })} />
              </Field>
              <button type="button" onClick={() => onRenameTag(tag.id, drafts[tag.id] ?? tag.name)}>
                Rename
              </button>
              <button className="icon-button danger" type="button" onClick={() => onDeleteTag(tag)} title="Delete tag">
                <Trash2 size={17} />
              </button>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function IngredientEditor({ ingredients, onChange }: { ingredients: IngredientDraft[]; onChange: (ingredients: IngredientDraft[]) => void }) {
  function update(id: string, patch: Partial<IngredientDraft>) {
    onChange(ingredients.map((ingredient) => (ingredient.id === id ? { ...ingredient, ...patch } : ingredient)));
  }
  return (
    <section className="form-section">
      <div className="section-heading compact-heading">
        <h3>Ingredients</h3>
        <button type="button" onClick={() => onChange([...ingredients, createIngredientDraft()])}>
          <Plus size={16} /> Add ingredient
        </button>
      </div>
      <div className="repeatable-list">
        {ingredients.map((ingredient, index) => (
          <div className="ingredient-editor-row" key={ingredient.id}>
            <span className="row-index">{index + 1}</span>
            <Field label="Ingredient name">
              <input value={ingredient.name} onChange={(event) => update(ingredient.id, { name: event.target.value })} placeholder="jasmine rice" />
            </Field>
            <Field label="Amount">
              <input type="number" min="0" step="0.01" value={ingredient.quantity} onChange={(event) => update(ingredient.id, { quantity: event.target.value })} />
            </Field>
            <Field label="Unit">
              <input value={ingredient.unit} onChange={(event) => update(ingredient.id, { unit: event.target.value })} placeholder="cup" />
            </Field>
            <Field label="Notes">
              <input value={ingredient.notes} onChange={(event) => update(ingredient.id, { notes: event.target.value })} placeholder="rinsed, chopped, divided" />
            </Field>
            <button className="icon-button danger" type="button" onClick={() => onChange(removeDraftById(ingredients, ingredient.id))} title="Remove ingredient">
              <Trash2 size={17} />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

function InstructionEditor({ steps, onChange }: { steps: InstructionDraft[]; onChange: (steps: InstructionDraft[]) => void }) {
  function update(id: string, text: string) {
    onChange(steps.map((step) => (step.id === id ? { ...step, text } : step)));
  }
  return (
    <section className="form-section">
      <div className="section-heading compact-heading">
        <h3>Instructions</h3>
        <button type="button" onClick={() => onChange([...steps, createInstructionDraft()])}>
          <Plus size={16} /> Add step
        </button>
      </div>
      <div className="repeatable-list">
        {steps.map((step, index) => (
          <div className="step-editor-row" key={step.id}>
            <span className="row-index">{index + 1}</span>
            <Field label={`Step ${index + 1}`}>
              <textarea value={step.text} onChange={(event) => update(step.id, event.target.value)} placeholder="Describe this cooking step." />
            </Field>
            <div className="row-actions">
              <button className="icon-button" type="button" disabled={index === 0} onClick={() => onChange(moveItem(steps, index, index - 1))} title="Move step up">
                <ArrowUp size={17} />
              </button>
              <button className="icon-button" type="button" disabled={index === steps.length - 1} onClick={() => onChange(moveItem(steps, index, index + 1))} title="Move step down">
                <ArrowDown size={17} />
              </button>
              <button className="icon-button danger" type="button" onClick={() => onChange(removeDraftById(steps, step.id))} title="Remove step">
                <Trash2 size={17} />
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function RecipeRowList({ recipes, emptyText, action }: { recipes: RecipeSummary[]; emptyText: string; action: (recipe: RecipeSummary) => ReactNode }) {
  if (!recipes.length) return <div className="empty-state">{emptyText}</div>;
  return (
    <div className="recipe-row-list">
      {recipes.map((recipe) => (
        <RecipeSummaryRow recipe={recipe} action={action(recipe)} key={recipe.id} />
      ))}
    </div>
  );
}

function RecipeSummaryRow({ recipe, action }: { recipe: RecipeSummary; action: ReactNode }) {
  return (
    <article className="recipe-summary-row">
      <img src={resolveImage(recipe.imageUrl)} alt="" />
      <div>
        <h3>{recipe.name}</h3>
        <div className="meta-row compact">
          <span>{recipe.mealType}</span>
          <span>{recipe.cookTimeMinutes} min</span>
          {recipe.favorite && (
            <span>
              <Heart size={13} fill="currentColor" /> Favorite
            </span>
          )}
        </div>
      </div>
      {action}
    </article>
  );
}

function MacroGrid({ nutrition, compact = false }: { nutrition: Nutrition; compact?: boolean }) {
  return (
    <div className={compact ? "macro-grid compact-macros" : "macro-grid"}>
      {macroKeys.map((key) => (
        <div key={key}>
          <span>{key}</span>
          <strong>{nutrition[key] ?? 0}</strong>
        </div>
      ))}
    </div>
  );
}

function DayMacroSummary({ nutrition }: { nutrition?: Nutrition }) {
  return (
    <div className="day-macro-list">
      {macroKeys.map((key) => (
        <span key={key}>
          {key}: <strong>{nutrition?.[key] ?? 0}</strong>
        </span>
      ))}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

function SegmentedControl<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string; icon?: ReactNode }[]; onChange: (value: T) => void }) {
  return (
    <div className="segmented-control" aria-label={label}>
      {options.map((option) => (
        <button className={option.value === value ? "active" : ""} type="button" key={option.value} onClick={() => onChange(option.value)}>
          {option.icon}
          {option.label}
        </button>
      ))}
    </div>
  );
}

function RecipeSelect({ label, value, recipes, onChange }: { label: string; value?: string; recipes: RecipeSummary[]; onChange: (value: string) => void }) {
  return (
    <Field label={label}>
      <select value={value ?? ""} onChange={(event) => onChange(event.target.value)}>
        <option value="">None</option>
        {recipes.map((recipe) => (
          <option key={recipe.id} value={recipe.id}>
            {recipe.name}
          </option>
        ))}
      </select>
    </Field>
  );
}

function CreatableTagInput({
  availableTags,
  value,
  placeholder = "Type tag and add",
  buttonLabel = "Add tag",
  onChange
}: {
  availableTags: string[];
  value: string[];
  placeholder?: string;
  buttonLabel?: string;
  onChange: (value: string[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const listId = useId();
  const suggestions = availableTags.filter((tag) => !value.some((selected) => normalizeTagKey(selected) === normalizeTagKey(tag)));
  function addTag(tag: string) {
    const next = addCreatableTag(value, tag);
    onChange(next);
    setDraft("");
  }
  return (
    <div className="creatable-tags">
      <div className="selected-tags">
        {value.map((tag) => (
          <button type="button" className="filter-chip" key={tag} onClick={() => onChange(value.filter((item) => item !== tag))}>
            {tag}
            <X size={14} />
          </button>
        ))}
      </div>
      <div className="tag-entry-row">
        <input value={draft} list={listId} onChange={(event) => setDraft(event.target.value)} placeholder={placeholder} />
        <datalist id={listId}>
          {suggestions.map((tag) => (
            <option key={tag} value={tag} />
          ))}
        </datalist>
        <button type="button" onClick={() => addTag(draft)} disabled={!draft.trim()}>
          {buttonLabel}
        </button>
      </div>
    </div>
  );
}

function ConfirmationModal({ confirmation, onClose }: { confirmation: ConfirmationState; onClose: () => void }) {
  const modalRef = useRef<HTMLDivElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    modalRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => event.key === "Escape" && !pending && onClose();
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose, pending]);
  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.currentTarget === event.target && !pending && onClose()}>
      <div className="confirm-modal" role="dialog" aria-modal="true" tabIndex={-1} ref={modalRef}>
        <h2>{confirmation.title}</h2>
        <p>{confirmation.body}</p>
        {error && <div className="form-error">{error}</div>}
        <div className="confirm-actions">
          <button type="button" className="secondary-button" onClick={onClose} disabled={pending}>
            Cancel
          </button>
          <button
            type="button"
            className="danger-button"
            disabled={pending}
            onClick={async () => {
              try {
                setPending(true);
                setError("");
                await confirmation.onConfirm();
                onClose();
              } catch (error) {
                setError(error instanceof Error ? error.message : "Unable to complete this action.");
                setPending(false);
              }
            }}
          >
            {pending ? "Deleting..." : confirmation.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function collectFilterOptions(recipes: RecipeSummary[], tags: Tag[]) {
  return {
    mealTypes: mealTypeOptions(recipes),
    cuisines: cuisineOptions(recipes),
    tags: tags.map((tag) => tag.name),
    ingredients: unique(recipes.flatMap((recipe) => recipe.ingredientNames))
  };
}

function mealTypeOptions(recipes: Pick<RecipeSummary, "mealType">[]): string[] {
  return unique([...recipes.flatMap((recipe) => parseMealTypeList(recipe.mealType)), "Breakfast", "Lunch", "Dinner", "Snack", "Dessert"]);
}

function parseMealTypeList(value: string): string[] {
  return unique(value.split(",").map((item) => item.trim()).filter(Boolean));
}

function formatMealTypeList(value: string[]): string {
  return unique(value).join(", ") || "Dinner";
}

function cuisineOptions(recipes: Pick<RecipeSummary, "cuisine">[]): string[] {
  return unique([...recipes.flatMap((recipe) => parseCuisineList(recipe.cuisine)), "American", "Mediterranean", "Japanese-inspired", "Mexican", "Italian", "Thai"]);
}

function parseCuisineList(value: string): string[] {
  return unique(value.split(",").map((item) => item.trim()).filter(Boolean));
}

function formatCuisineList(value: string[]): string {
  return unique(value).join(", ") || "American";
}

function recipeBasicsDraft(recipe: Recipe | null) {
  return {
    name: recipe?.name ?? "",
    imageUrl: recipe?.imageUrl ?? "",
    description: recipe?.description ?? "",
    servings: String(recipe?.servings ?? 4),
    cookTimeMinutes: String(recipe?.cookTimeMinutes ?? 30),
    rating: String(recipe?.rating ?? 4.5)
  };
}

function recipeIngredientDrafts(recipe: Recipe | null): IngredientDraft[] {
  if (!recipe) return [createIngredientDraft({ unit: "cup" })];
  return recipe.ingredients.length
    ? recipe.ingredients.map((ingredient) =>
        createIngredientDraft({
          id: ingredient.id,
          name: ingredient.name,
          quantity: String(ingredient.quantity),
          unit: ingredient.unit,
          notes: ingredient.notes ?? ""
        })
      )
    : [createIngredientDraft({ unit: "cup" })];
}

function recipeInstructionDrafts(recipe: Recipe | null): InstructionDraft[] {
  if (!recipe) return [createInstructionDraft()];
  return recipe.instructions.length ? recipe.instructions.map((step) => ({ id: step.id, text: step.text })) : [createInstructionDraft()];
}

function ingredientsToRecipeInput(drafts: IngredientDraft[], source: Recipe | null): RecipeInput["ingredients"] {
  const nutritionById = new Map((source?.ingredients ?? []).map((ingredient) => [ingredient.id, ingredient.nutrition]));
  return drafts
    .map((draft) => ({
      id: draft.id,
      name: draft.name.trim(),
      quantity: Number(draft.quantity),
      unit: draft.unit.trim(),
      notes: draft.notes.trim(),
      nutrition: nutritionById.get(draft.id)
    }))
    .filter((draft) => draft.name)
    .map((draft) => ({
      name: draft.name,
      quantity: Number.isFinite(draft.quantity) && draft.quantity > 0 ? draft.quantity : 1,
      unit: draft.unit || "unit",
      notes: draft.notes || undefined,
      nutrition: draft.nutrition
    }));
}

function validateRecipeForm(input: { name: string; description: string; servings: number; cookTimeMinutes: number; ingredients: number; instructions: number }) {
  if (!input.name.trim()) return "Recipe name is required.";
  if (!input.description.trim()) return "Description is required.";
  if (!Number.isFinite(input.servings) || input.servings <= 0) return "Servings must be greater than zero.";
  if (!Number.isFinite(input.cookTimeMinutes) || input.cookTimeMinutes < 0) return "Cook time must be zero or greater.";
  if (input.ingredients === 0) return "Add at least one ingredient with a name.";
  if (input.instructions === 0) return "Add at least one instruction step.";
  return "";
}

function cleanTemplateInput(input: CustomDayTemplateInput): CustomDayTemplateInput {
  return {
    name: input.name.trim(),
    breakfastRecipeId: input.breakfastRecipeId || undefined,
    lunchRecipeId: input.lunchRecipeId || undefined,
    dinnerRecipeId: input.dinnerRecipeId || undefined
  };
}

function toTemplateInput(template: CustomDayTemplate): CustomDayTemplateInput {
  return {
    name: template.name,
    breakfastRecipeId: template.breakfastRecipeId ?? "",
    lunchRecipeId: template.lunchRecipeId ?? "",
    dinnerRecipeId: template.dinnerRecipeId ?? ""
  };
}

function describeTemplate(template: CustomDayTemplate, recipes: RecipeSummary[]): string {
  const parts = [
    template.breakfastRecipeId && `Breakfast: ${recipes.find((recipe) => recipe.id === template.breakfastRecipeId)?.name ?? "Recipe"}`,
    template.lunchRecipeId && `Lunch: ${recipes.find((recipe) => recipe.id === template.lunchRecipeId)?.name ?? "Recipe"}`,
    template.dinnerRecipeId && `Dinner: ${recipes.find((recipe) => recipe.id === template.dinnerRecipeId)?.name ?? "Recipe"}`
  ].filter(Boolean);
  return parts.join(" / ") || "No meals assigned";
}

function removeDraftById<T extends { id: string }>(items: T[], id: string): T[] {
  const next = items.filter((item) => item.id !== id);
  return next.length ? next : items;
}

function resolveImage(imageUrl?: string) {
  if (!imageUrl) return recipePlaceholder;
  return imageUrl.startsWith("/uploads") ? `${apiBase}${imageUrl}` : imageUrl;
}

function unique(values: string[]): string[] {
  return Array.from(new Set(values.filter(Boolean))).sort((a, b) => a.localeCompare(b));
}

function formatNumber(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function titleCase(value: string) {
  return value.slice(0, 1).toUpperCase() + value.slice(1);
}

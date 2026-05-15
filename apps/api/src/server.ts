import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import staticPlugin from "@fastify/static";
import Fastify from "fastify";
import type { FastifyReply, FastifyRequest } from "fastify";
import { createWriteStream } from "node:fs";
import { access } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { randomUUID } from "node:crypto";
import type { CustomDayTemplateInput, FilterMatchMode, RecipeInput, RecipeSort, WeeklyMealPlanInput, WeeklyMealPlanUpdate } from "@recipe-vault/shared";
import { RecipeVaultStore, type RecipeFilters } from "./db.js";
import { ensureLocalDirs, uploadsDir, webDistDir } from "./paths.js";

ensureLocalDirs();

export function buildServer(store = new RecipeVaultStore()) {
  const app = Fastify({ logger: true });

  app.register(cors, { origin: true });
  app.register(multipart, { limits: { fileSize: 8 * 1024 * 1024 } });
  app.register(staticPlugin, { root: uploadsDir, prefix: "/uploads/" });
  registerWebApp(app);

  app.get("/api/health", async () => ({ ok: true }));

  app.get("/api/recipes", async (request) => {
    const query = request.query as Record<string, string | undefined>;
    const filters: RecipeFilters = {
      search: query.search,
      favorite: query.favorite === "true" ? true : undefined,
      mealTypes: splitQuery(query.mealTypes ?? query.mealType),
      cuisines: splitQuery(query.cuisines ?? query.cuisine),
      tags: splitQuery(query.tags),
      includeIngredients: splitQuery(query.includeIngredients),
      excludeIngredients: splitQuery(query.excludeIngredients),
      tagMatchMode: parseMatchMode(query.tagMatchMode),
      ingredientMatchMode: parseMatchMode(query.ingredientMatchMode),
      sort: parseSort(query.sort)
    };
    return store.listRecipes(filters);
  });

  app.get("/api/recipes/:id/delete-impact", async (request, reply) => {
    const { id } = request.params as { id: string };
    const impact = store.getRecipeDeleteImpact(id);
    if (!impact) return reply.code(404).send({ message: "Recipe not found" });
    return impact;
  });

  app.get("/api/recipes/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const recipe = store.getRecipe(id);
    if (!recipe) return reply.code(404).send({ message: "Recipe not found" });
    return recipe;
  });

  app.post("/api/recipes", async (request, reply) => {
    const input = request.body as RecipeInput;
    const validation = validateRecipeInput(input);
    if (validation) return reply.code(400).send({ message: validation });
    return reply.code(201).send(store.createRecipe(input));
  });

  app.patch("/api/recipes/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const recipe = store.updateRecipe(id, request.body as Partial<RecipeInput>);
    if (!recipe) return reply.code(404).send({ message: "Recipe not found" });
    return recipe;
  });

  app.delete("/api/recipes/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!store.deleteRecipe(id)) return reply.code(404).send({ message: "Recipe not found" });
    return reply.code(204).send();
  });

  app.post("/api/recipes/:id/image", async (request, reply) => {
    const { id } = request.params as { id: string };
    const recipe = store.getRecipe(id);
    if (!recipe) return reply.code(404).send({ message: "Recipe not found" });
    const file = await request.file();
    if (!file) return reply.code(400).send({ message: "Image file is required" });
    const extension = path.extname(file.filename) || ".jpg";
    const safeName = `${id}-${randomUUID()}${extension}`;
    await pipeline(file.file, createWriteStream(path.join(uploadsDir, safeName)));
    const updated = store.updateRecipe(id, { imageUrl: `/uploads/${safeName}` });
    return updated;
  });

  app.get("/api/collections", async () => store.listCollections());

  app.post("/api/collections", async (request, reply) => {
    const body = request.body as { name?: string; description?: string };
    if (!body.name?.trim()) return reply.code(400).send({ message: "Collection name is required" });
    return reply.code(201).send(store.createCollection({ name: body.name.trim(), description: body.description }));
  });

  app.patch("/api/collections/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const collection = store.updateCollection(id, request.body as { name?: string; description?: string });
    if (!collection) return reply.code(404).send({ message: "Collection not found" });
    return collection;
  });

  app.delete("/api/collections/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!store.deleteCollection(id)) return reply.code(404).send({ message: "Collection not found" });
    return reply.code(204).send();
  });

  app.post("/api/collections/:id/recipes", async (request, reply) => {
    const { id } = request.params as { id: string };
    const { recipeId } = request.body as { recipeId?: string };
    if (!recipeId || !store.addRecipeToCollection(id, recipeId)) return reply.code(404).send({ message: "Collection or recipe not found" });
    return reply.code(204).send();
  });

  app.delete("/api/collections/:id/recipes/:recipeId", async (request, reply) => {
    const { id, recipeId } = request.params as { id: string; recipeId: string };
    if (!store.removeRecipeFromCollection(id, recipeId)) return reply.code(404).send({ message: "Collection recipe not found" });
    return reply.code(204).send();
  });

  app.get("/api/tags", async () => store.listTags());

  app.patch("/api/tags/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const { name } = request.body as { name?: string };
    if (!name?.trim()) return reply.code(400).send({ message: "Tag name is required" });
    const tag = store.updateTag(id, name);
    if (!tag) return reply.code(404).send({ message: "Tag not found" });
    return tag;
  });

  app.delete("/api/tags/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!store.deleteTag(id)) return reply.code(404).send({ message: "Tag not found" });
    return reply.code(204).send();
  });

  app.get("/api/custom-days", async () => store.listCustomDayTemplates());

  app.post("/api/custom-days", async (request, reply) => {
    const body = request.body as CustomDayTemplateInput;
    const validation = validateCustomDayInput(body);
    if (validation) return reply.code(400).send({ message: validation });
    return reply.code(201).send(store.createCustomDayTemplate(body));
  });

  app.patch("/api/custom-days/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const template = store.updateCustomDayTemplate(id, request.body as Partial<CustomDayTemplateInput>);
    if (!template) return reply.code(404).send({ message: "Custom day template not found" });
    return template;
  });

  app.delete("/api/custom-days/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!store.deleteCustomDayTemplate(id)) return reply.code(404).send({ message: "Custom day template not found" });
    return reply.code(204).send();
  });

  app.get("/api/weekly-meal-plans", async () => store.listWeeklyMealPlans());

  app.post("/api/weekly-meal-plans", async (request, reply) => {
    const body = request.body as WeeklyMealPlanInput;
    const validation = validateWeeklyMealPlanInput(body);
    if (validation) return reply.code(400).send({ message: validation });
    return reply.code(201).send(store.createWeeklyMealPlan(body));
  });

  app.get("/api/weekly-meal-plans/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const plan = store.getWeeklyMealPlan(id);
    if (!plan) return reply.code(404).send({ message: "Weekly meal plan not found" });
    return plan;
  });

  app.patch("/api/weekly-meal-plans/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const plan = store.updateWeeklyMealPlan(id, request.body as WeeklyMealPlanUpdate);
    if (!plan) return reply.code(404).send({ message: "Weekly meal plan not found" });
    return plan;
  });

  app.delete("/api/weekly-meal-plans/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!store.deleteWeeklyMealPlan(id)) return reply.code(404).send({ message: "Weekly meal plan not found" });
    return reply.code(204).send();
  });

  app.addHook("onClose", async () => {
    store.close();
  });

  return app;
}

function registerWebApp(app: ReturnType<typeof Fastify>) {
  app.register(staticPlugin, { root: webDistDir, prefix: "/", decorateReply: false });

  app.setNotFoundHandler(async (request: FastifyRequest, reply: FastifyReply) => {
    if (request.url.startsWith("/api/")) {
      return reply.code(404).send({ message: "Route not found" });
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return reply.code(404).send({ message: "Route not found" });
    }

    const indexPath = path.join(webDistDir, "index.html");
    try {
      await access(indexPath);
      return reply.type("text/html").sendFile("index.html", webDistDir);
    } catch {
      return reply.code(404).send({ message: "Web app build not found" });
    }
  });
}

function splitQuery(value: string | undefined): string[] | undefined {
  const items = value
    ?.split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return items?.length ? items : undefined;
}

function parseSort(value: string | undefined): RecipeSort | undefined {
  return value === "default" || value === "name" || value === "rating" || value === "cookTime" || value === "updated" ? value : undefined;
}

function parseMatchMode(value: string | undefined): FilterMatchMode | undefined {
  return value === "and" || value === "or" ? value : undefined;
}

function validateRecipeInput(input: RecipeInput): string | undefined {
  if (!input?.name?.trim()) return "Recipe name is required";
  if (!input.description?.trim()) return "Description is required";
  if (!Array.isArray(input.ingredients) || input.ingredients.length === 0) return "At least one ingredient is required";
  if (!Array.isArray(input.instructions) || input.instructions.length === 0) return "At least one instruction is required";
  if (!Number.isFinite(input.servings) || input.servings <= 0) return "Servings must be greater than zero";
  if (!Number.isFinite(input.cookTimeMinutes) || input.cookTimeMinutes < 0) return "Cook time must be zero or greater";
  return undefined;
}

function validateCustomDayInput(input: CustomDayTemplateInput): string | undefined {
  if (!input?.name?.trim()) return "Custom day name is required";
  if (!input.breakfastRecipeId && !input.lunchRecipeId && !input.dinnerRecipeId) return "At least one meal recipe is required";
  return undefined;
}

function validateWeeklyMealPlanInput(input: WeeklyMealPlanInput): string | undefined {
  if (!input?.name?.trim()) return "Meal plan name is required";
  if (!input.weekStartDate) return "Week start date is required";
  return undefined;
}

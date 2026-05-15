import type { RecipeInput } from "@recipe-vault/shared";

export const seedRecipes: RecipeInput[] = [
  {
    name: "Neon Noodle Bowl",
    imageUrl: "https://images.unsplash.com/photo-1552611052-33e04de081de?auto=format&fit=crop&w=1200&q=80",
    description: "A fast sesame noodle bowl with crisp vegetables, tofu, and electric citrus heat.",
    ingredients: [
      { name: "soba noodles", quantity: 8, unit: "oz", nutrition: { calories: 760, protein: 32, carbs: 144, fat: 4 } },
      { name: "extra firm tofu", quantity: 14, unit: "oz", nutrition: { calories: 420, protein: 44, fat: 24, carbs: 10 } },
      { name: "snap peas", quantity: 2, unit: "cups", nutrition: { calories: 80, protein: 5, carbs: 14, fiber: 5 } },
      { name: "sesame ginger sauce", quantity: 0.5, unit: "cup", nutrition: { calories: 320, fat: 24, carbs: 20, sugar: 10 } }
    ],
    instructions: [
      "Cook soba noodles until just tender, then rinse under cold water.",
      "Sear cubed tofu until browned on two sides.",
      "Toss noodles, tofu, snap peas, and sauce in a large bowl.",
      "Finish with lime and chili crisp if desired."
    ],
    servings: 4,
    cookTimeMinutes: 25,
    mealType: "Dinner",
    cuisine: "Japanese-inspired",
    tags: ["high protein", "weeknight", "vegetarian"],
    rating: 4.8,
    favorite: true,
    nutrition: { calories: 395, protein: 20, carbs: 47, fat: 13 }
  },
  {
    name: "Chrome Sunrise Frittata",
    imageUrl: "https://images.unsplash.com/photo-1604909052743-94e838986d24?auto=format&fit=crop&w=1200&q=80",
    description: "A bright make-ahead egg bake with peppers, herbs, and a clean protein profile.",
    ingredients: [
      { name: "eggs", quantity: 8, unit: "large", nutrition: { calories: 560, protein: 48, fat: 40 } },
      { name: "cottage cheese", quantity: 1, unit: "cup", nutrition: { calories: 220, protein: 28, carbs: 8, fat: 10 } },
      { name: "bell peppers", quantity: 2, unit: "cups", nutrition: { calories: 80, carbs: 18, fiber: 6 } },
      { name: "spinach", quantity: 2, unit: "cups", nutrition: { calories: 15, protein: 2, carbs: 2 } }
    ],
    instructions: [
      "Whisk eggs and cottage cheese until mostly smooth.",
      "Fold in peppers, spinach, salt, and pepper.",
      "Bake in a greased dish at 375 F for 25 minutes.",
      "Rest for 5 minutes before slicing."
    ],
    servings: 6,
    cookTimeMinutes: 35,
    mealType: "Breakfast",
    cuisine: "American",
    tags: ["meal prep", "high protein", "gluten free"],
    rating: 4.5,
    favorite: false,
    nutrition: { calories: 146, protein: 13, carbs: 5, fat: 8 }
  },
  {
    name: "Orbital Lentil Stew",
    imageUrl: "https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=1200&q=80",
    description: "A deep, smoky lentil stew with tomatoes, carrots, and pantry spices.",
    ingredients: [
      { name: "brown lentils", quantity: 1.5, unit: "cups", nutrition: { calories: 1017, protein: 72, carbs: 174, fiber: 84 } },
      { name: "crushed tomatoes", quantity: 28, unit: "oz", nutrition: { calories: 240, carbs: 56, fiber: 14 } },
      { name: "carrots", quantity: 3, unit: "medium", nutrition: { calories: 75, carbs: 18, fiber: 5 } },
      { name: "olive oil", quantity: 1, unit: "tbsp", nutrition: { calories: 120, fat: 14 } }
    ],
    instructions: [
      "Saute carrots and aromatics in olive oil until softened.",
      "Add lentils, tomatoes, broth, smoked paprika, and bay leaf.",
      "Simmer until lentils are tender, about 30 minutes.",
      "Adjust salt and finish with vinegar."
    ],
    servings: 5,
    cookTimeMinutes: 45,
    mealType: "Dinner",
    cuisine: "Mediterranean",
    tags: ["vegan", "freezer friendly", "high fiber"],
    rating: 4.7,
    favorite: true,
    nutrition: { calories: 290, protein: 14, carbs: 50, fat: 3, fiber: 20 }
  }
];

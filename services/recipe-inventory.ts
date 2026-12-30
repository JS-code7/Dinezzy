import type { InventoryUnit } from '@/types';

export interface RecipeComponent {
  ingredientId: string;
  ingredientName: string;
  quantityRequired: number;
  unit: InventoryUnit;
}

export interface RecipeDefinition {
  menuItemId: string;
  yieldQuantity: number;
  components: RecipeComponent[];
}

export interface OrderedDishQuantity {
  menuItemId: string;
  quantity: number;
}

export interface AggregatedIngredientRequirement {
  ingredientId: string;
  ingredientName: string;
  requiredQty: number;
  unit: InventoryUnit;
}

export interface StockAvailabilityRow {
  ingredientId: string;
  onHandQty: number;
  reservedQty: number;
}

export interface StockCheckResult {
  sufficient: boolean;
  shortages: Array<{
    ingredientId: string;
    ingredientName: string;
    requiredQty: number;
    availableQty: number;
    deficitQty: number;
    unit: InventoryUnit;
  }>;
}

/**
 * Aggregates required ingredients across an order using recipe BOM definitions.
 * Example: Paneer Tikka (Paneer 200g, Capsicum 50g, Onion 40g, Yogurt 30g) x 2 portions
 * => Paneer 400g, Capsicum 100g, Onion 80g, Yogurt 60g.
 */
export function calculateRecipeRequirements(
  items: OrderedDishQuantity[],
  recipesByMenuItemId: Map<string, RecipeDefinition>,
): AggregatedIngredientRequirement[] {
  const totals = new Map<string, AggregatedIngredientRequirement>();

  for (const item of items) {
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      throw new Error('Ordered dish quantity must be a positive integer.');
    }
    const recipe = recipesByMenuItemId.get(item.menuItemId);
    if (!recipe) continue;

    const safeYield = recipe.yieldQuantity > 0 ? recipe.yieldQuantity : 1;
    const multiplier = item.quantity / safeYield;

    for (const comp of recipe.components) {
      const addQty = roundQty(comp.quantityRequired * multiplier);
      const existing = totals.get(comp.ingredientId);
      if (existing) {
        existing.requiredQty = roundQty(existing.requiredQty + addQty);
      } else {
        totals.set(comp.ingredientId, {
          ingredientId: comp.ingredientId,
          ingredientName: comp.ingredientName,
          requiredQty: addQty,
          unit: comp.unit,
        });
      }
    }
  }

  return Array.from(totals.values());
}

export function checkStockAvailability(
  requirements: AggregatedIngredientRequirement[],
  stockLevelsByIngredientId: Map<string, StockAvailabilityRow>,
): StockCheckResult {
  const shortages: StockCheckResult['shortages'] = [];

  for (const req of requirements) {
    const level = stockLevelsByIngredientId.get(req.ingredientId);
    const availableQty = level ? roundQty(level.onHandQty - level.reservedQty) : 0;
    if (availableQty < req.requiredQty) {
      shortages.push({
        ingredientId: req.ingredientId,
        ingredientName: req.ingredientName,
        requiredQty: req.requiredQty,
        availableQty,
        deficitQty: roundQty(req.requiredQty - availableQty),
        unit: req.unit,
      });
    }
  }

  return {
    sufficient: shortages.length === 0,
    shortages,
  };
}

export function roundQty(value: number): number {
  return Math.round(value * 1000) / 1000;
}

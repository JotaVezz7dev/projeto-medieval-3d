import { RECIPES, getItem, getRecipe } from './ItemDatabase.js';

export class CraftingSystem {
  constructor(inventorySystem) {
    this.inventory = inventorySystem;
    this._craftListeners = [];
  }

  onCraft(callback) {
    this._craftListeners.push(callback);
  }

  _hasSpaceForOutput(recipe) {
    const outDef = getItem(recipe.output.itemId);
    if (!outDef) return false;

    const slots = [...this.inventory.hotbar, ...this.inventory.backpack];
    const cloned = slots.map((s) => (s ? { itemId: s.itemId, count: s.count } : null));

    // Simula consumo dos ingredientes primeiro (permite fabricar mesmo com mochila cheia se liberar slot)
    for (const req of recipe.ingredients) {
      let remaining = req.count;
      for (let i = cloned.length - 1; i >= 0 && remaining > 0; i--) {
        const s = cloned[i];
        if (s && s.itemId === req.itemId) {
          const take = Math.min(s.count, remaining);
          s.count -= take;
          remaining -= take;
          if (s.count <= 0) cloned[i] = null;
        }
      }
    }

    let need = recipe.output.count;
    const maxStack = outDef.stackable ? outDef.maxStack : 1;

    if (outDef.stackable) {
      for (let i = 0; i < cloned.length && need > 0; i++) {
        const s = cloned[i];
        if (s && s.itemId === outDef.id && s.count < maxStack) {
          need -= maxStack - s.count;
        }
      }
    }

    for (let i = 0; i < cloned.length && need > 0; i++) {
      if (cloned[i] === null) {
        need -= maxStack;
      }
    }

    return need <= 0;
  }

  getRecipesWithStatus() {
    return RECIPES.map((recipe) => {
      const outputDef = getItem(recipe.output.itemId);
      const ingredients = recipe.ingredients.map((req) => {
        const available = this.inventory.countItem(req.itemId);
        return {
          itemId: req.itemId,
          def: getItem(req.itemId),
          required: req.count,
          available,
          enough: available >= req.count,
        };
      });

      const hasIngredients = ingredients.every((ing) => ing.enough);
      const hasSpace = hasIngredients ? this._hasSpaceForOutput(recipe) : true;

      return {
        ...recipe,
        outputDef,
        ingredients,
        hasIngredients,
        hasSpace,
        canCraft: hasIngredients && hasSpace,
      };
    });
  }

  canCraft(recipeId) {
    const recipe = getRecipe(recipeId);
    if (!recipe) return false;
    return this.inventory.hasItems(recipe.ingredients) && this._hasSpaceForOutput(recipe);
  }

  craft(recipeId) {
    const recipe = getRecipe(recipeId);
    if (!recipe) {
      return { success: false, reason: 'Receita inexistente.' };
    }

    const outputDef = getItem(recipe.output.itemId);
    if (!outputDef) {
      return { success: false, reason: 'Item de saída inválido.' };
    }

    if (!this.inventory.hasItems(recipe.ingredients)) {
      return { success: false, reason: 'Recursos insuficientes.' };
    }

    if (!this._hasSpaceForOutput(recipe)) {
      return { success: false, reason: 'Inventário cheio.' };
    }

    for (const req of recipe.ingredients) {
      this.inventory.removeItem(req.itemId, req.count);
    }

    const result = this.inventory.addItem(recipe.output.itemId, recipe.output.count, {
      preferHotbar:
        outputDef.category === 'tool' ||
        outputDef.category === 'weapon' ||
        outputDef.category === 'placeable',
    });

    if (result.added > 0) {
      for (const listener of this._craftListeners) {
        listener(outputDef, result.added, recipe);
      }
      return {
        success: true,
        recipe,
        itemDef: outputDef,
        count: result.added,
      };
    }

    return { success: false, reason: 'Sem espaço no inventário.' };
  }
}

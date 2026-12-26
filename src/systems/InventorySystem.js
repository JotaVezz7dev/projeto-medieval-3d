import { ITEMS, getItem } from './ItemDatabase.js';

export const HOTBAR_SIZE = 6;
export const BACKPACK_SIZE = 18;

export class InventorySystem {
  constructor() {
    this.hotbar = new Array(HOTBAR_SIZE).fill(null);
    this.backpack = new Array(BACKPACK_SIZE).fill(null);
    this.selectedHotbarIndex = 0;

    this._changeListeners = [];
    this._equippedListeners = [];
    this._lastEquippedKey = null;
  }

  onChange(callback) {
    this._changeListeners.push(callback);
  }

  onEquippedChange(callback) {
    this._equippedListeners.push(callback);
  }

  _notifyChange() {
    for (const listener of this._changeListeners) {
      listener(this);
    }

    const equipped = this.getSelectedItem();
    const equippedKey = equipped ? `${this.selectedHotbarIndex}:${equipped.itemId}` : `${this.selectedHotbarIndex}:none`;
    if (equippedKey !== this._lastEquippedKey) {
      this._lastEquippedKey = equippedKey;
      for (const listener of this._equippedListeners) {
        listener(equipped, this.selectedHotbarIndex);
      }
    }
  }

  _getContainer(containerName) {
    if (containerName === 'hotbar') return this.hotbar;
    if (containerName === 'backpack') return this.backpack;
    return null;
  }

  getSlot(containerName, index) {
    const container = this._getContainer(containerName);
    if (!container || index < 0 || index >= container.length) return null;
    return container[index];
  }

  getSelectedSlot() {
    return this.hotbar[this.selectedHotbarIndex] || null;
  }

  getSelectedItem() {
    const slot = this.getSelectedSlot();
    if (!slot) return null;
    const def = getItem(slot.itemId);
    if (!def) return null;
    return { itemId: slot.itemId, count: slot.count, def };
  }

  selectHotbar(index) {
    const clamped = Math.max(0, Math.min(HOTBAR_SIZE - 1, index | 0));
    if (clamped === this.selectedHotbarIndex) return false;
    this.selectedHotbarIndex = clamped;
    this._notifyChange();
    return true;
  }

  cycleHotbar(delta) {
    const step = delta > 0 ? 1 : -1;
    const next = (this.selectedHotbarIndex + step + HOTBAR_SIZE) % HOTBAR_SIZE;
    return this.selectHotbar(next);
  }

  countItem(itemId) {
    let total = 0;
    for (let i = 0; i < HOTBAR_SIZE; i++) {
      const slot = this.hotbar[i];
      if (slot && slot.itemId === itemId) total += slot.count;
    }
    for (let i = 0; i < BACKPACK_SIZE; i++) {
      const slot = this.backpack[i];
      if (slot && slot.itemId === itemId) total += slot.count;
    }
    return total;
  }

  hasItems(ingredients) {
    for (let i = 0; i < ingredients.length; i++) {
      const req = ingredients[i];
      if (this.countItem(req.itemId) < req.count) return false;
    }
    return true;
  }

  addItem(itemId, count = 1, { preferHotbar = false } = {}) {
    const def = getItem(itemId);
    if (!def || count <= 0) {
      return { added: 0, remainder: Math.max(0, count) };
    }

    let remaining = Math.floor(count);
    const maxStack = def.stackable ? def.maxStack : 1;

    const containers =
      preferHotbar ||
      def.category === 'tool' ||
      def.category === 'weapon' ||
      def.category === 'placeable'
        ? [this.hotbar, this.backpack]
        : [this.hotbar, this.backpack];

    // 1. Empilha em slots já existentes
    if (def.stackable) {
      for (const container of containers) {
        for (let i = 0; i < container.length && remaining > 0; i++) {
          const slot = container[i];
          if (slot && slot.itemId === itemId && slot.count < maxStack) {
            const space = maxStack - slot.count;
            const transfer = Math.min(space, remaining);
            slot.count += transfer;
            remaining -= transfer;
          }
        }
      }
    }

    // 2. Ocupa slots vazios (hotbar primeiro para ferramentas e itens coletados ficarem visíveis)
    for (const container of containers) {
      for (let i = 0; i < container.length && remaining > 0; i++) {
        if (container[i] === null) {
          const transfer = Math.min(maxStack, remaining);
          container[i] = { itemId, count: transfer };
          remaining -= transfer;
        }
      }
    }

    const added = Math.floor(count) - remaining;
    if (added > 0) {
      this._notifyChange();
    }
    return { added, remainder: remaining };
  }

  removeItem(itemId, count) {
    if (count <= 0) return true;
    if (this.countItem(itemId) < count) return false;

    let remaining = Math.floor(count);

    // Consome primeiro da mochila para preservar a hotbar organizada
    for (let i = 0; i < BACKPACK_SIZE && remaining > 0; i++) {
      const slot = this.backpack[i];
      if (slot && slot.itemId === itemId) {
        const take = Math.min(slot.count, remaining);
        slot.count -= take;
        remaining -= take;
        if (slot.count <= 0) this.backpack[i] = null;
      }
    }

    for (let i = 0; i < HOTBAR_SIZE && remaining > 0; i++) {
      const slot = this.hotbar[i];
      if (slot && slot.itemId === itemId) {
        const take = Math.min(slot.count, remaining);
        slot.count -= take;
        remaining -= take;
        if (slot.count <= 0) this.hotbar[i] = null;
      }
    }

    this._notifyChange();
    return true;
  }

  removeFromHotbarSlot(index, count = 1) {
    if (index < 0 || index >= HOTBAR_SIZE || count <= 0) return false;
    const slot = this.hotbar[index];
    if (!slot || slot.count < count) return false;
    slot.count -= Math.floor(count);
    if (slot.count <= 0) {
      this.hotbar[index] = null;
    }
    this._notifyChange();
    return true;
  }

  findFirstConsumable() {
    const sel = this.hotbar[this.selectedHotbarIndex];
    if (sel) {
      const def = getItem(sel.itemId);
      if (def && def.category === 'consumable') {
        return { container: 'hotbar', index: this.selectedHotbarIndex, itemId: sel.itemId, def };
      }
    }
    for (let i = 0; i < HOTBAR_SIZE; i++) {
      const slot = this.hotbar[i];
      if (!slot) continue;
      const def = getItem(slot.itemId);
      if (def && def.category === 'consumable') {
        return { container: 'hotbar', index: i, itemId: slot.itemId, def };
      }
    }
    for (let i = 0; i < BACKPACK_SIZE; i++) {
      const slot = this.backpack[i];
      if (!slot) continue;
      const def = getItem(slot.itemId);
      if (def && def.category === 'consumable') {
        return { container: 'backpack', index: i, itemId: slot.itemId, def };
      }
    }
    return null;
  }

  removeFromSlot(containerName, index, count = 1) {
    const container = this._getContainer(containerName);
    if (!container || index < 0 || index >= container.length || count <= 0) return false;
    const slot = container[index];
    if (!slot || slot.count < count) return false;
    slot.count -= Math.floor(count);
    if (slot.count <= 0) {
      container[index] = null;
    }
    this._notifyChange();
    return true;
  }

  swapOrMergeSlots(fromContainerName, fromIndex, toContainerName, toIndex) {
    const fromArr = this._getContainer(fromContainerName);
    const toArr = this._getContainer(toContainerName);
    if (!fromArr || !toArr) return false;
    if (fromIndex < 0 || fromIndex >= fromArr.length) return false;
    if (toIndex < 0 || toIndex >= toArr.length) return false;
    if (fromArr === toArr && fromIndex === toIndex) return false;

    const fromSlot = fromArr[fromIndex];
    const toSlot = toArr[toIndex];
    if (!fromSlot && !toSlot) return false;

    // Mescla pilhas iguais empilháveis
    if (fromSlot && toSlot && fromSlot.itemId === toSlot.itemId) {
      const def = getItem(fromSlot.itemId);
      if (def && def.stackable && toSlot.count < def.maxStack) {
        const transfer = Math.min(def.maxStack - toSlot.count, fromSlot.count);
        toSlot.count += transfer;
        fromSlot.count -= transfer;
        if (fromSlot.count <= 0) fromArr[fromIndex] = null;
        this._notifyChange();
        return true;
      }
    }

    fromArr[fromIndex] = toSlot;
    toArr[toIndex] = fromSlot;
    this._notifyChange();
    return true;
  }

  quickMoveSlot(fromContainerName, fromIndex) {
    const fromArr = this._getContainer(fromContainerName);
    if (!fromArr || fromIndex < 0 || fromIndex >= fromArr.length) return false;
    const source = fromArr[fromIndex];
    if (!source) return false;

    const def = getItem(source.itemId);
    if (!def) return false;

    const toArr = fromContainerName === 'hotbar' ? this.backpack : this.hotbar;
    const maxStack = def.stackable ? def.maxStack : 1;
    let moved = false;

    if (def.stackable) {
      for (let i = 0; i < toArr.length && source.count > 0; i++) {
        const target = toArr[i];
        if (target && target.itemId === source.itemId && target.count < maxStack) {
          const transfer = Math.min(maxStack - target.count, source.count);
          target.count += transfer;
          source.count -= transfer;
          moved = true;
        }
      }
    }

    if (source.count > 0) {
      const emptyIdx = toArr.indexOf(null);
      if (emptyIdx !== -1) {
        toArr[emptyIdx] = { itemId: source.itemId, count: source.count };
        source.count = 0;
        moved = true;
      }
    }

    if (source.count <= 0) {
      fromArr[fromIndex] = null;
    }

    if (moved) {
      this._notifyChange();
    }
    return moved;
  }

  clear() {
    this.hotbar.fill(null);
    this.backpack.fill(null);
    this.selectedHotbarIndex = 0;
    this._notifyChange();
  }

  serialize() {
    const cloneSlot = (slot) => (slot ? { itemId: slot.itemId, count: slot.count } : null);
    return {
      hotbar: this.hotbar.map(cloneSlot),
      backpack: this.backpack.map(cloneSlot),
      selectedHotbarIndex: this.selectedHotbarIndex,
    };
  }

  deserialize(data) {
    if (!data || typeof data !== 'object') return false;

    const sanitizeSlot = (raw) => {
      if (!raw || typeof raw !== 'object') return null;
      if (typeof raw.itemId !== 'string' || !ITEMS[raw.itemId]) return null;
      const def = ITEMS[raw.itemId];
      const maxStack = def.stackable ? def.maxStack : 1;
      const count = Number(raw.count);
      if (!Number.isFinite(count) || count < 1) return null;
      return {
        itemId: raw.itemId,
        count: Math.min(maxStack, Math.floor(count)),
      };
    };

    const nextHotbar = new Array(HOTBAR_SIZE).fill(null);
    if (Array.isArray(data.hotbar)) {
      for (let i = 0; i < Math.min(HOTBAR_SIZE, data.hotbar.length); i++) {
        nextHotbar[i] = sanitizeSlot(data.hotbar[i]);
      }
    }

    const nextBackpack = new Array(BACKPACK_SIZE).fill(null);
    if (Array.isArray(data.backpack)) {
      for (let i = 0; i < Math.min(BACKPACK_SIZE, data.backpack.length); i++) {
        nextBackpack[i] = sanitizeSlot(data.backpack[i]);
      }
    }

    const idx = Number(data.selectedHotbarIndex);
    this.hotbar = nextHotbar;
    this.backpack = nextBackpack;
    this.selectedHotbarIndex = Number.isFinite(idx)
      ? Math.max(0, Math.min(HOTBAR_SIZE - 1, Math.floor(idx)))
      : 0;

    this._lastEquippedKey = null;
    this._notifyChange();
    return true;
  }
}

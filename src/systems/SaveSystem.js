export const SAVE_KEY = 'medieval_survival_save_v1';
export const SAVE_VERSION = 1;

export class SaveSystem {
  constructor({ getState, debounceMs = 1000 } = {}) {
    this.getState = getState;
    this.debounceMs = debounceMs;

    this._timerId = null;
    this._dirty = false;
    this._suppressed = false;

    this._onBeforeUnload = () => {
      if (this._dirty && !this._suppressed) {
        this.saveNow();
      }
    };
    this._onVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && this._dirty && !this._suppressed) {
        this.saveNow();
      }
    };

    window.addEventListener('beforeunload', this._onBeforeUnload);
    document.addEventListener('visibilitychange', this._onVisibilityChange);
  }

  setSuppressed(suppressed) {
    this._suppressed = Boolean(suppressed);
    if (this._suppressed && this._timerId !== null) {
      clearTimeout(this._timerId);
      this._timerId = null;
      this._dirty = false;
    }
  }

  scheduleSave() {
    if (this._suppressed) return;
    this._dirty = true;
    if (this._timerId !== null) {
      clearTimeout(this._timerId);
    }
    this._timerId = setTimeout(() => {
      this._timerId = null;
      this.saveNow();
    }, this.debounceMs);
  }

  saveNow() {
    if (this._suppressed || typeof this.getState !== 'function') return false;
    if (this._timerId !== null) {
      clearTimeout(this._timerId);
      this._timerId = null;
    }

    try {
      const state = this.getState();
      const payload = {
        version: SAVE_VERSION,
        savedAt: Date.now(),
        inventory: state.inventory,
        harvestedIds: Array.isArray(state.harvestedIds) ? state.harvestedIds : [],
        structures: Array.isArray(state.structures) ? state.structures : [],
        health: Number.isFinite(state.health) ? state.health : 100,
        hunger: Number.isFinite(state.hunger) ? state.hunger : 100,
        respawnPoint:
          state.respawnPoint &&
          Number.isFinite(state.respawnPoint.x) &&
          Number.isFinite(state.respawnPoint.z)
            ? {
                x: Number(state.respawnPoint.x),
                y: Number(state.respawnPoint.y) || 0,
                z: Number(state.respawnPoint.z),
              }
            : null,
        player: {
          x: Number(state.player?.x) || 0,
          z: Number(state.player?.z) || 8,
        },
        timeOfDay: Number.isFinite(state.timeOfDay) ? state.timeOfDay : 9.0,
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
      this._dirty = false;
      return true;
    } catch {
      // Ignora indisponibilidade ou limite de armazenamento no navegador
      return false;
    }
  }

  load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;

      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || parsed.version !== SAVE_VERSION) {
        return null;
      }

      const px = Number(parsed.player?.x);
      const pz = Number(parsed.player?.z);
      const timeOfDay = Number(parsed.timeOfDay);

      const harvestedIds = Array.isArray(parsed.harvestedIds)
        ? parsed.harvestedIds.filter((id) => typeof id === 'string' && id.length > 0)
        : [];

      const inventory =
        parsed.inventory && typeof parsed.inventory === 'object' ? parsed.inventory : null;

      // Retrocompatível com saves da Fase 3 (defaults seguros se os campos não existirem)
      const validStructureTypes = new Set(['wood_floor', 'wood_wall', 'wood_ramp', 'campfire']);
      const structures = Array.isArray(parsed.structures)
        ? parsed.structures.filter(
            (s) =>
              s &&
              typeof s === 'object' &&
              validStructureTypes.has(s.type) &&
              Number.isFinite(Number(s.x)) &&
              Number.isFinite(Number(s.y)) &&
              Number.isFinite(Number(s.z))
          )
        : [];

      const rawHealth = Number(parsed.health);
      const rawHunger = Number(parsed.hunger);
      const health = Number.isFinite(rawHealth) && rawHealth > 0 ? Math.min(100, rawHealth) : 100;
      const hunger = Number.isFinite(rawHunger) ? Math.max(0, Math.min(100, rawHunger)) : 100;

      const respawnPoint =
        parsed.respawnPoint &&
        Number.isFinite(Number(parsed.respawnPoint.x)) &&
        Number.isFinite(Number(parsed.respawnPoint.z))
          ? {
              x: Number(parsed.respawnPoint.x),
              y: Number(parsed.respawnPoint.y) || 0,
              z: Number(parsed.respawnPoint.z),
            }
          : null;

      return {
        version: SAVE_VERSION,
        inventory,
        harvestedIds,
        structures,
        health,
        hunger,
        respawnPoint,
        player:
          Number.isFinite(px) && Number.isFinite(pz) ? { x: px, z: pz } : null,
        timeOfDay: Number.isFinite(timeOfDay)
          ? (((timeOfDay % 24) + 24) % 24)
          : null,
      };
    } catch {
      return null;
    }
  }

  clearSave() {
    if (this._timerId !== null) {
      clearTimeout(this._timerId);
      this._timerId = null;
    }
    this._dirty = false;
    try {
      localStorage.removeItem(SAVE_KEY);
      return true;
    } catch {
      return false;
    }
  }

  dispose() {
    if (this._timerId !== null) {
      clearTimeout(this._timerId);
      this._timerId = null;
    }
    window.removeEventListener('beforeunload', this._onBeforeUnload);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
  }
}

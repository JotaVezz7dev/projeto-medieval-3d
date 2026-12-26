export class InputManager {
  constructor(lockTarget) {
    this.lockTarget = lockTarget;
    this.keys = new Set();
    this.isLocked = false;
    this.isUiBlocked = false;

    this._mouseDeltaX = 0;
    this._mouseDeltaY = 0;
    this._jumpQueued = false;
    this._advanceTimeQueued = false;
    this._interactQueued = false;
    this._primaryQueued = false;
    this._primaryHeld = false;
    this._rotateQueued = false;
    this._dismantleQueued = false;
    this._quickEatQueued = false;

    this._lockListeners = [];
    this._debugToggleListeners = [];
    this._inventoryToggleListeners = [];
    this._escapeListeners = [];
    this._hotbarSelectListeners = [];
    this._hotbarCycleListeners = [];

    this._bindEvents();
  }

  _bindEvents() {
    window.addEventListener('keydown', (event) => {
      if (
        event.code === 'KeyG' &&
        !event.repeat &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        for (const listener of this._debugToggleListeners) {
          listener();
        }
        return;
      }

      if (
        (event.code === 'KeyR' || event.code === 'Tab') &&
        !event.repeat &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        event.preventDefault();
        for (const listener of this._inventoryToggleListeners) {
          listener();
        }
        return;
      }

      if (event.code === 'Escape' && !event.repeat) {
        if (!this.isLocked) {
          for (const listener of this._escapeListeners) {
            listener();
          }
        }
        return;
      }

      // Seleção direta da hotbar (teclas 1–6)
      if (
        this.isLocked &&
        !this.isUiBlocked &&
        !event.repeat &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        event.code.startsWith('Digit')
      ) {
        const digit = Number(event.code.charAt(5));
        if (digit >= 1 && digit <= 6) {
          for (const listener of this._hotbarSelectListeners) {
            listener(digit - 1);
          }
          return;
        }
      }

      if (
        this.isLocked &&
        !this.isUiBlocked &&
        (event.code === 'Space' ||
          event.code === 'ArrowUp' ||
          event.code === 'ArrowDown' ||
          event.code === 'ArrowLeft' ||
          event.code === 'ArrowRight')
      ) {
        event.preventDefault();
      }

      if (event.code === 'Space' && !event.repeat && this.isLocked && !this.isUiBlocked) {
        this._jumpQueued = true;
      }

      if (event.code === 'KeyE' && !event.repeat && this.isLocked && !this.isUiBlocked) {
        this._interactQueued = true;
      }

      if (event.code === 'KeyQ' && !event.repeat && this.isLocked && !this.isUiBlocked) {
        this._rotateQueued = true;
      }

      if (event.code === 'KeyX' && !event.repeat && this.isLocked && !this.isUiBlocked) {
        this._dismantleQueued = true;
      }

      if (event.code === 'KeyF' && !event.repeat && this.isLocked && !this.isUiBlocked) {
        this._quickEatQueued = true;
      }

      if (event.code === 'KeyT' && !event.repeat) {
        this._advanceTimeQueued = true;
      }

      this.keys.add(event.code);
    });

    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.code);
    });

    window.addEventListener('blur', () => {
      this._resetState();
    });

    window.addEventListener('mousedown', (event) => {
      if (!this.isLocked || this.isUiBlocked) return;
      if (event.button === 0) {
        this._primaryHeld = true;
        this._primaryQueued = true;
      } else if (event.button === 2) {
        this._rotateQueued = true;
      }
    });

    window.addEventListener('contextmenu', (event) => {
      if (this.isLocked) {
        event.preventDefault();
      }
    });

    window.addEventListener('mouseup', (event) => {
      if (event.button !== 0) return;
      this._primaryHeld = false;
    });

    window.addEventListener(
      'wheel',
      (event) => {
        if (!this.isLocked || this.isUiBlocked) return;
        if (Math.abs(event.deltaY) < 1) return;
        event.preventDefault();
        const dir = event.deltaY > 0 ? 1 : -1;
        for (const listener of this._hotbarCycleListeners) {
          listener(dir);
        }
      },
      { passive: false }
    );

    document.addEventListener('mousemove', (event) => {
      if (!this.isLocked || this.isUiBlocked) return;

      // Filtra saltos espúrios de mouse que alguns navegadores emitem ao travar o cursor
      if (Math.abs(event.movementX) < 260 && Math.abs(event.movementY) < 260) {
        this._mouseDeltaX += event.movementX;
        this._mouseDeltaY += event.movementY;
      }
    });

    document.addEventListener('pointerlockchange', () => {
      const lockedNow = document.pointerLockElement === this.lockTarget;
      this.isLocked = lockedNow;

      if (!lockedNow) {
        this._resetState();
      }

      for (const listener of this._lockListeners) {
        listener(lockedNow);
      }
    });
  }

  _resetState() {
    this.keys.clear();
    this._mouseDeltaX = 0;
    this._mouseDeltaY = 0;
    this._jumpQueued = false;
    this._advanceTimeQueued = false;
    this._interactQueued = false;
    this._primaryQueued = false;
    this._primaryHeld = false;
    this._rotateQueued = false;
    this._dismantleQueued = false;
    this._quickEatQueued = false;
  }

  setUiBlocked(blocked) {
    this.isUiBlocked = Boolean(blocked);
    if (this.isUiBlocked) {
      this._resetState();
    }
  }

  onLockChange(callback) {
    this._lockListeners.push(callback);
  }

  onToggleDebug(callback) {
    this._debugToggleListeners.push(callback);
  }

  onToggleInventory(callback) {
    this._inventoryToggleListeners.push(callback);
  }

  onEscapeKey(callback) {
    this._escapeListeners.push(callback);
  }

  onHotbarSelect(callback) {
    this._hotbarSelectListeners.push(callback);
  }

  onHotbarCycle(callback) {
    this._hotbarCycleListeners.push(callback);
  }

  requestPointerLock() {
    if (this.isLocked || !this.lockTarget.requestPointerLock) return;

    try {
      const lockPromise = this.lockTarget.requestPointerLock();
      if (lockPromise && typeof lockPromise.catch === 'function') {
        lockPromise.catch(() => {});
      }
    } catch {
      // Ignora erro caso o usuário clique durante o cooldown de segurança do ESC
    }
  }

  exitPointerLock() {
    if (
      document.pointerLockElement === this.lockTarget &&
      typeof document.exitPointerLock === 'function'
    ) {
      document.exitPointerLock();
    }
  }

  getMoveAxes() {
    if (!this.isLocked || this.isUiBlocked) {
      return { forward: 0, right: 0 };
    }

    const up = this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0;
    const down = this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0;
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0;
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0;

    return {
      forward: up - down,
      right: right - left,
    };
  }

  isSprintHeld() {
    if (!this.isLocked || this.isUiBlocked) return false;
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

  consumeJumpPress() {
    if (!this.isLocked || this.isUiBlocked) {
      this._jumpQueued = false;
      return false;
    }

    const pressed = this._jumpQueued;
    this._jumpQueued = false;
    return pressed;
  }

  consumeInteractPress() {
    if (!this.isLocked || this.isUiBlocked) {
      this._interactQueued = false;
      return false;
    }

    const pressed = this._interactQueued;
    this._interactQueued = false;
    return pressed;
  }

  consumePrimaryAction() {
    if (!this.isLocked || this.isUiBlocked) {
      this._primaryQueued = false;
      return false;
    }

    const pressed = this._primaryQueued;
    this._primaryQueued = false;
    return pressed;
  }

  isPrimaryHeld() {
    if (!this.isLocked || this.isUiBlocked) return false;
    return this._primaryHeld;
  }

  consumeRotatePress() {
    if (!this.isLocked || this.isUiBlocked) {
      this._rotateQueued = false;
      return false;
    }
    const pressed = this._rotateQueued;
    this._rotateQueued = false;
    return pressed;
  }

  consumeDismantlePress() {
    if (!this.isLocked || this.isUiBlocked) {
      this._dismantleQueued = false;
      return false;
    }
    const pressed = this._dismantleQueued;
    this._dismantleQueued = false;
    return pressed;
  }

  consumeQuickEatPress() {
    if (!this.isLocked || this.isUiBlocked) {
      this._quickEatQueued = false;
      return false;
    }
    const pressed = this._quickEatQueued;
    this._quickEatQueued = false;
    return pressed;
  }

  consumeAdvanceTimePress(allowUnlocked = false) {
    if (!this.isLocked && !allowUnlocked) {
      this._advanceTimeQueued = false;
      return false;
    }

    const pressed = this._advanceTimeQueued;
    this._advanceTimeQueued = false;
    return pressed;
  }

  consumeMouseDelta() {
    const delta = {
      x: this._mouseDeltaX,
      y: this._mouseDeltaY,
    };
    this._mouseDeltaX = 0;
    this._mouseDeltaY = 0;
    return delta;
  }
}

export class InputManager {
  constructor(lockTarget) {
    this.lockTarget = lockTarget;
    this.keys = new Set();
    this.isLocked = false;

    this._mouseDeltaX = 0;
    this._mouseDeltaY = 0;
    this._jumpQueued = false;
    this._advanceTimeQueued = false;
    this._lockListeners = [];
    this._debugToggleListeners = [];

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
        this.isLocked &&
        (event.code === 'Space' ||
          event.code === 'ArrowUp' ||
          event.code === 'ArrowDown' ||
          event.code === 'ArrowLeft' ||
          event.code === 'ArrowRight')
      ) {
        event.preventDefault();
      }

      if (event.code === 'Space' && !event.repeat && this.isLocked) {
        this._jumpQueued = true;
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

    document.addEventListener('mousemove', (event) => {
      if (!this.isLocked) return;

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
  }

  onLockChange(callback) {
    this._lockListeners.push(callback);
  }

  onToggleDebug(callback) {
    this._debugToggleListeners.push(callback);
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
    if (!this.isLocked) {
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
    if (!this.isLocked) return false;
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

  consumeJumpPress() {
    if (!this.isLocked) {
      this._jumpQueued = false;
      return false;
    }

    const pressed = this._jumpQueued;
    this._jumpQueued = false;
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

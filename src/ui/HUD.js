export class HUD {
  constructor(onPlayRequested) {
    this.overlay = document.getElementById('overlay');
    this.overlayCta = document.getElementById('overlay-cta');
    this.overlaySubtitle = document.getElementById('overlay-subtitle');
    this.playButton = document.getElementById('play-button');

    this.fpsCounter = document.getElementById('fps-counter');
    this.timeEl = document.getElementById('hud-time');
    this.biomeEl = document.getElementById('hud-biome');
    this.coordsEl = document.getElementById('hud-coords');
    this.staminaWrapper = document.getElementById('stamina-wrapper');
    this.staminaFill = document.getElementById('stamina-fill');

    this._hasPlayedOnce = false;
    this._fpsFrames = 0;
    this._fpsElapsed = 0;
    this._lastTimeText = '';
    this._lastBiomeText = '';
    this._lastCoordsText = '';

    const triggerPlay = (event) => {
      event.stopPropagation();
      onPlayRequested();
    };

    this.overlay.addEventListener('click', triggerPlay);
    this.playButton.addEventListener('click', triggerPlay);
  }

  setPointerLocked(isLocked) {
    if (isLocked) {
      this._hasPlayedOnce = true;
      this.overlay.classList.add('hidden');
      return;
    }

    if (this._hasPlayedOnce) {
      this.overlayCta.textContent = 'Jogo Pausado';
      this.overlaySubtitle.textContent =
        'Cursor liberado. Clique em qualquer lugar para retomar a exploração.';
      this.playButton.textContent = 'Continuar';
    }

    this.overlay.classList.remove('hidden');
  }

  updateStamina(current, max, isExhausted, isSprinting) {
    const ratio = Math.max(0, Math.min(1, current / max));
    this.staminaFill.style.transform = `scaleX(${ratio.toFixed(4)})`;

    const isIdle = ratio >= 0.999 && !isSprinting && !isExhausted;
    const isLow = ratio < 0.3 && !isExhausted;

    this.staminaWrapper.dataset.idle = isIdle ? 'true' : 'false';
    this.staminaWrapper.dataset.low = isLow ? 'true' : 'false';
    this.staminaWrapper.dataset.exhausted = isExhausted ? 'true' : 'false';
  }

  updateFPS(rawDelta) {
    if (rawDelta <= 0) return;

    this._fpsFrames += 1;
    this._fpsElapsed += rawDelta;

    if (this._fpsElapsed >= 0.35) {
      const fps = Math.round(this._fpsFrames / this._fpsElapsed);
      this.fpsCounter.textContent = `${fps} FPS`;
      this._fpsFrames = 0;
      this._fpsElapsed = 0;
    }
  }

  updateWorldInfo(formattedTime, biomeName, x, z) {
    if (this.timeEl && formattedTime !== this._lastTimeText) {
      this._lastTimeText = formattedTime;
      this.timeEl.textContent = formattedTime;
    }

    if (this.biomeEl && biomeName !== this._lastBiomeText) {
      this._lastBiomeText = biomeName;
      this.biomeEl.textContent = biomeName;
    }

    if (this.coordsEl) {
      const coordsText = `X: ${Math.round(x)}, Z: ${Math.round(z)}`;
      if (coordsText !== this._lastCoordsText) {
        this._lastCoordsText = coordsText;
        this.coordsEl.textContent = coordsText;
      }
    }
  }
}

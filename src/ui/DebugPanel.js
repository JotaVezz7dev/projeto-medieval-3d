import { DENSITY_PRESETS, GRASS_DEFAULTS } from '../world/GrassSystem.js';

export class DebugPanel {
  constructor(grassSystem, options = {}) {
    this.grassSystem = grassSystem;
    this.onRequestClose = options.onRequestClose || (() => {});
    this.onOpenStateChange = options.onOpenStateChange || (() => {});

    this.isOpen = false;
    this._statsTimer = 0;
    this._lastBladeText = '';
    this._lastCallsText = '';
    this._numberFormatter = new Intl.NumberFormat('pt-BR');

    this._controls = {};
    this._buildDOM();
    this.syncControlsFromSystem();
  }

  _buildDOM() {
    const panel = document.createElement('aside');
    panel.id = 'debug-panel';
    panel.className = 'debug-panel hidden';
    panel.setAttribute('aria-label', 'Painel Debugger Visual de Grama e Vento');
    panel.setAttribute('aria-hidden', 'true');

    // Impede que cliques ou arrastos nos controles disparem eventos no canvas 3D
    panel.addEventListener('click', (e) => e.stopPropagation());
    panel.addEventListener('mousedown', (e) => e.stopPropagation());

    panel.innerHTML = `
      <header class="dbg-header">
        <div class="dbg-title-group">
          <span class="dbg-title">Debugger Visual</span>
          <span class="dbg-shortcut" title="Atalho para abrir/fechar"><kbd>G</kbd></span>
        </div>
        <button type="button" id="dbg-close-btn" class="dbg-close-btn" aria-label="Fechar painel debugger">
          Fechar
        </button>
      </header>

      <div class="dbg-stats" aria-live="off">
        <div class="dbg-stat-item">
          <span class="dbg-stat-label">Lâminas ativas</span>
          <span id="dbg-stat-blades" class="dbg-stat-value">0</span>
        </div>
        <div class="dbg-stat-divider" aria-hidden="true"></div>
        <div class="dbg-stat-item">
          <span class="dbg-stat-label">Draw calls</span>
          <span id="dbg-stat-calls" class="dbg-stat-value">0</span>
        </div>
      </div>

      <div class="dbg-body">
        <section class="dbg-section" aria-labelledby="dbg-sec-grass">
          <h2 id="dbg-sec-grass" class="dbg-section-title">Grama (GPU Instancing)</h2>

          <label class="dbg-toggle-row" for="dbg-grass-enabled">
            <span class="dbg-label-text">Ativar grama</span>
            <input type="checkbox" id="dbg-grass-enabled" class="dbg-switch" role="switch" checked />
          </label>

          <div class="dbg-field">
            <div class="dbg-field-header">
              <label class="dbg-label-text" for="dbg-blade-height">Altura da grama</label>
              <span id="dbg-val-height" class="dbg-value-readout">0.62 m</span>
            </div>
            <input
              type="range"
              id="dbg-blade-height"
              class="dbg-slider"
              min="0.25"
              max="1.40"
              step="0.02"
              value="${GRASS_DEFAULTS.bladeHeight}"
            />
          </div>

          <div class="dbg-field">
            <div class="dbg-field-header">
              <label class="dbg-label-text" for="dbg-blade-width">Largura da lâmina</label>
              <span id="dbg-val-width" class="dbg-value-readout">0.078 m</span>
            </div>
            <input
              type="range"
              id="dbg-blade-width"
              class="dbg-slider"
              min="0.030"
              max="0.180"
              step="0.004"
              value="${GRASS_DEFAULTS.bladeWidth}"
            />
          </div>

          <div class="dbg-field">
            <div class="dbg-field-header">
              <label class="dbg-label-text" for="dbg-radius">Raio de proximidade</label>
              <span id="dbg-val-radius" class="dbg-value-readout">34 m</span>
            </div>
            <input
              type="range"
              id="dbg-radius"
              class="dbg-slider"
              min="16"
              max="55"
              step="1"
              value="${GRASS_DEFAULTS.radius}"
            />
          </div>

          <fieldset class="dbg-fieldset">
            <legend class="dbg-label-text">Preset de Densidade</legend>
            <div class="dbg-preset-group">
              <label class="dbg-preset-option">
                <input type="radio" name="dbg-density" value="low" />
                <span>${DENSITY_PRESETS.low.label}</span>
              </label>
              <label class="dbg-preset-option">
                <input type="radio" name="dbg-density" value="medium" checked />
                <span>${DENSITY_PRESETS.medium.label}</span>
              </label>
              <label class="dbg-preset-option">
                <input type="radio" name="dbg-density" value="high" />
                <span>${DENSITY_PRESETS.high.label}</span>
              </label>
            </div>
          </fieldset>

          <div class="dbg-colors-grid">
            <div class="dbg-color-field">
              <label class="dbg-label-text" for="dbg-base-color">Cor Base</label>
              <div class="dbg-color-control">
                <input type="color" id="dbg-base-color" class="dbg-color-input" value="${GRASS_DEFAULTS.baseColor}" />
                <span id="dbg-val-base-color" class="dbg-color-hex">${GRASS_DEFAULTS.baseColor.toUpperCase()}</span>
              </div>
            </div>

            <div class="dbg-color-field">
              <label class="dbg-label-text" for="dbg-tip-color">Cor da Ponta</label>
              <div class="dbg-color-control">
                <input type="color" id="dbg-tip-color" class="dbg-color-input" value="${GRASS_DEFAULTS.tipColor}" />
                <span id="dbg-val-tip-color" class="dbg-color-hex">${GRASS_DEFAULTS.tipColor.toUpperCase()}</span>
              </div>
            </div>
          </div>
        </section>

        <section class="dbg-section" aria-labelledby="dbg-sec-wind">
          <h2 id="dbg-sec-wind" class="dbg-section-title">Vento (Perlin Noise 2D)</h2>

          <div class="dbg-field">
            <div class="dbg-field-header">
              <label class="dbg-label-text" for="dbg-wind-strength">Força do vento</label>
              <span id="dbg-val-wind-strength" class="dbg-value-readout">0.56</span>
            </div>
            <input
              type="range"
              id="dbg-wind-strength"
              class="dbg-slider"
              min="0.00"
              max="1.50"
              step="0.02"
              value="${GRASS_DEFAULTS.windStrength}"
            />
          </div>

          <div class="dbg-field">
            <div class="dbg-field-header">
              <label class="dbg-label-text" for="dbg-wind-speed">Velocidade do vento</label>
              <span id="dbg-val-wind-speed" class="dbg-value-readout">1.25</span>
            </div>
            <input
              type="range"
              id="dbg-wind-speed"
              class="dbg-slider"
              min="0.00"
              max="3.80"
              step="0.05"
              value="${GRASS_DEFAULTS.windSpeed}"
            />
          </div>

          <div class="dbg-field">
            <div class="dbg-field-header">
              <label class="dbg-label-text" for="dbg-wind-scale">Escala das ondas</label>
              <span id="dbg-val-wind-scale" class="dbg-value-readout">0.085</span>
            </div>
            <input
              type="range"
              id="dbg-wind-scale"
              class="dbg-slider"
              min="0.020"
              max="0.260"
              step="0.005"
              value="${GRASS_DEFAULTS.windNoiseScale}"
            />
          </div>

          <div class="dbg-field">
            <div class="dbg-field-header">
              <label class="dbg-label-text" for="dbg-wind-dir">Direção do vento</label>
              <span id="dbg-val-wind-dir" class="dbg-value-readout">42°</span>
            </div>
            <input
              type="range"
              id="dbg-wind-dir"
              class="dbg-slider"
              min="0"
              max="360"
              step="1"
              value="${GRASS_DEFAULTS.windDirectionDeg}"
            />
          </div>
        </section>

        <section class="dbg-section" aria-labelledby="dbg-sec-interaction">
          <h2 id="dbg-sec-interaction" class="dbg-section-title">Interação</h2>

          <label class="dbg-toggle-row" for="dbg-player-interact">
            <span class="dbg-label-text">Dobrar ao passar do jogador</span>
            <input type="checkbox" id="dbg-player-interact" class="dbg-switch" role="switch" checked />
          </label>
        </section>
      </div>

      <footer class="dbg-footer">
        <button type="button" id="dbg-reset-btn" class="dbg-reset-btn">
          Resetar Padrões
        </button>
      </footer>
    `;

    document.body.appendChild(panel);
    this.panel = panel;

    this._controls = {
      closeBtn: panel.querySelector('#dbg-close-btn'),
      resetBtn: panel.querySelector('#dbg-reset-btn'),
      statBlades: panel.querySelector('#dbg-stat-blades'),
      statCalls: panel.querySelector('#dbg-stat-calls'),

      enabled: panel.querySelector('#dbg-grass-enabled'),
      bladeHeight: panel.querySelector('#dbg-blade-height'),
      valHeight: panel.querySelector('#dbg-val-height'),
      bladeWidth: panel.querySelector('#dbg-blade-width'),
      valWidth: panel.querySelector('#dbg-val-width'),
      radius: panel.querySelector('#dbg-radius'),
      valRadius: panel.querySelector('#dbg-val-radius'),
      densityRadios: Array.from(panel.querySelectorAll('input[name="dbg-density"]')),
      baseColor: panel.querySelector('#dbg-base-color'),
      valBaseColor: panel.querySelector('#dbg-val-base-color'),
      tipColor: panel.querySelector('#dbg-tip-color'),
      valTipColor: panel.querySelector('#dbg-val-tip-color'),

      windStrength: panel.querySelector('#dbg-wind-strength'),
      valWindStrength: panel.querySelector('#dbg-val-wind-strength'),
      windSpeed: panel.querySelector('#dbg-wind-speed'),
      valWindSpeed: panel.querySelector('#dbg-val-wind-speed'),
      windScale: panel.querySelector('#dbg-wind-scale'),
      valWindScale: panel.querySelector('#dbg-val-wind-scale'),
      windDir: panel.querySelector('#dbg-wind-dir'),
      valWindDir: panel.querySelector('#dbg-val-wind-dir'),

      playerInteract: panel.querySelector('#dbg-player-interact'),
    };

    this._bindControlEvents();
  }

  _syncSliderFill(slider, formattedText) {
    slider.style.setProperty('--attr-min', slider.min || '0');
    slider.style.setProperty('--attr-max', slider.max || '100');
    slider.style.setProperty('--control-value', slider.value);
    if (formattedText) {
      slider.setAttribute('aria-valuetext', formattedText);
    }
  }

  _bindControlEvents() {
    const c = this._controls;

    c.closeBtn.addEventListener('click', () => {
      this.onRequestClose();
    });

    c.enabled.addEventListener('change', () => {
      this.grassSystem.setEnabled(c.enabled.checked);
      this._refreshStatsNow();
    });

    c.bladeHeight.addEventListener('input', () => {
      const val = parseFloat(c.bladeHeight.value);
      const text = `${val.toFixed(2)} m`;
      c.valHeight.textContent = text;
      this._syncSliderFill(c.bladeHeight, text);
      this.grassSystem.setBladeHeight(val);
    });

    c.bladeWidth.addEventListener('input', () => {
      const val = parseFloat(c.bladeWidth.value);
      const text = `${val.toFixed(3)} m`;
      c.valWidth.textContent = text;
      this._syncSliderFill(c.bladeWidth, text);
      this.grassSystem.setBladeWidth(val);
    });

    c.radius.addEventListener('input', () => {
      const val = parseInt(c.radius.value, 10);
      const text = `${val} m`;
      c.valRadius.textContent = text;
      this._syncSliderFill(c.radius, text);
      this.grassSystem.setRadius(val);
      this._refreshStatsNow();
    });

    for (const radio of c.densityRadios) {
      radio.addEventListener('change', () => {
        if (radio.checked) {
          this.grassSystem.setDensityPreset(radio.value);
          this._refreshStatsNow();
        }
      });
    }

    c.baseColor.addEventListener('input', () => {
      const hex = c.baseColor.value;
      c.valBaseColor.textContent = hex.toUpperCase();
      this.grassSystem.setBaseColor(hex);
    });

    c.tipColor.addEventListener('input', () => {
      const hex = c.tipColor.value;
      c.valTipColor.textContent = hex.toUpperCase();
      this.grassSystem.setTipColor(hex);
    });

    c.windStrength.addEventListener('input', () => {
      const val = parseFloat(c.windStrength.value);
      const text = val.toFixed(2);
      c.valWindStrength.textContent = text;
      this._syncSliderFill(c.windStrength, text);
      this.grassSystem.setWindStrength(val);
    });

    c.windSpeed.addEventListener('input', () => {
      const val = parseFloat(c.windSpeed.value);
      const text = val.toFixed(2);
      c.valWindSpeed.textContent = text;
      this._syncSliderFill(c.windSpeed, text);
      this.grassSystem.setWindSpeed(val);
    });

    c.windScale.addEventListener('input', () => {
      const val = parseFloat(c.windScale.value);
      const text = val.toFixed(3);
      c.valWindScale.textContent = text;
      this._syncSliderFill(c.windScale, text);
      this.grassSystem.setWindNoiseScale(val);
    });

    c.windDir.addEventListener('input', () => {
      const val = parseInt(c.windDir.value, 10);
      const text = `${val}°`;
      c.valWindDir.textContent = text;
      this._syncSliderFill(c.windDir, text);
      this.grassSystem.setWindDirection(val);
    });

    c.playerInteract.addEventListener('change', () => {
      this.grassSystem.setPlayerInteraction(c.playerInteract.checked);
    });

    c.resetBtn.addEventListener('click', () => {
      this.grassSystem.resetDefaults();
      this.syncControlsFromSystem();
      this._refreshStatsNow();
    });
  }

  syncControlsFromSystem() {
    const p = this.grassSystem.params;
    const c = this._controls;

    c.enabled.checked = p.enabled;

    c.bladeHeight.value = String(p.bladeHeight);
    const hText = `${p.bladeHeight.toFixed(2)} m`;
    c.valHeight.textContent = hText;
    this._syncSliderFill(c.bladeHeight, hText);

    c.bladeWidth.value = String(p.bladeWidth);
    const wText = `${p.bladeWidth.toFixed(3)} m`;
    c.valWidth.textContent = wText;
    this._syncSliderFill(c.bladeWidth, wText);

    c.radius.value = String(p.radius);
    const rText = `${p.radius} m`;
    c.valRadius.textContent = rText;
    this._syncSliderFill(c.radius, rText);

    for (const radio of c.densityRadios) {
      radio.checked = radio.value === p.density;
    }

    c.baseColor.value = p.baseColor;
    c.valBaseColor.textContent = p.baseColor.toUpperCase();

    c.tipColor.value = p.tipColor;
    c.valTipColor.textContent = p.tipColor.toUpperCase();

    c.windStrength.value = String(p.windStrength);
    const wsText = p.windStrength.toFixed(2);
    c.valWindStrength.textContent = wsText;
    this._syncSliderFill(c.windStrength, wsText);

    c.windSpeed.value = String(p.windSpeed);
    const wSpdText = p.windSpeed.toFixed(2);
    c.valWindSpeed.textContent = wSpdText;
    this._syncSliderFill(c.windSpeed, wSpdText);

    c.windScale.value = String(p.windNoiseScale);
    const wSclText = p.windNoiseScale.toFixed(3);
    c.valWindScale.textContent = wSclText;
    this._syncSliderFill(c.windScale, wSclText);

    c.windDir.value = String(p.windDirectionDeg);
    const wDirText = `${Math.round(p.windDirectionDeg)}°`;
    c.valWindDir.textContent = wDirText;
    this._syncSliderFill(c.windDir, wDirText);

    c.playerInteract.checked = p.playerInteraction;
  }

  open() {
    if (this.isOpen) return;
    this.isOpen = true;
    this.panel.classList.remove('hidden');
    this.panel.setAttribute('aria-hidden', 'false');
    this._refreshStatsNow();
    this.onOpenStateChange(true);
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.panel.classList.add('hidden');
    this.panel.setAttribute('aria-hidden', 'true');
    this.onOpenStateChange(false);
  }

  toggle() {
    if (this.isOpen) {
      this.close();
    } else {
      this.open();
    }
    return this.isOpen;
  }

  _refreshStatsNow(drawCalls = null) {
    const bladesText = this._numberFormatter.format(
      this.grassSystem.getActiveBladeCount()
    );
    if (bladesText !== this._lastBladeText) {
      this._lastBladeText = bladesText;
      this._controls.statBlades.textContent = bladesText;
    }

    if (drawCalls !== null) {
      const callsText = String(drawCalls);
      if (callsText !== this._lastCallsText) {
        this._lastCallsText = callsText;
        this._controls.statCalls.textContent = callsText;
      }
    }
  }

  updateStats(delta, renderer) {
    if (!this.isOpen) return;

    this._statsTimer += delta;
    if (this._statsTimer >= 0.16) {
      this._statsTimer = 0;
      const calls = renderer?.info?.render?.calls ?? 0;
      this._refreshStatsNow(calls);
    }
  }
}

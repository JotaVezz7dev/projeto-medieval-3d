import { DENSITY_PRESETS, GRASS_DEFAULTS } from '../world/GrassSystem.js';

export class DebugPanel {
  constructor(grassSystem, options = {}) {
    this.grassSystem = grassSystem;
    this.dayNightCycle = options.dayNightCycle || null;
    this.onRequestClose = options.onRequestClose || (() => {});
    this.onOpenStateChange = options.onOpenStateChange || (() => {});

    // Callbacks de sobrevivência (Fase 3)
    this.getHarvestedCount = options.getHarvestedCount || (() => 0);
    this.getStructureCount = options.getStructureCount || (() => 0);
    this.getEnemyCount = options.getEnemyCount || (() => 0);
    this.onGiveAllResources = options.onGiveAllResources || (() => {});
    this.onGiveAllTools = options.onGiveAllTools || (() => {});
    this.onToggleInstantHarvest = options.onToggleInstantHarvest || (() => {});
    this.onToggleResourceMarkers = options.onToggleResourceMarkers || (() => {});
    this.onClearInventory = options.onClearInventory || (() => {});
    this.onResetFullSave = options.onResetFullSave || (() => {});

    // Callbacks de construção e combate (Fase 4A)
    this.onToggleGodMode = options.onToggleGodMode || (() => {});
    this.onToggleInfiniteStamina = options.onToggleInfiniteStamina || (() => {});
    this.onToggleFreeBuild = options.onToggleFreeBuild || (() => {});
    this.onToggleDisableEnemySpawn = options.onToggleDisableEnemySpawn || (() => {});
    this.onToggleCombatDebug = options.onToggleCombatDebug || (() => {});
    this.onGiveCombatBuildKit = options.onGiveCombatBuildKit || (() => {});
    this.onSpawnSlime = options.onSpawnSlime || (() => {});
    this.onSpawnShadow = options.onSpawnShadow || (() => {});
    this.onClearEnemies = options.onClearEnemies || (() => {});
    this.onClearStructures = options.onClearStructures || (() => {});

    this.isOpen = false;
    this._statsTimer = 0;
    this._lastBladeText = '';
    this._lastCallsText = '';
    this._lastHarvestedText = '';
    this._lastStructuresText = '';
    this._lastEnemiesText = '';
    this._isDraggingTime = false;
    this._resetConfirmTimer = null;
    this._clearStrConfirmTimer = null;
    this._numberFormatter = new Intl.NumberFormat('pt-BR');

    this._controls = {};
    this._buildDOM();
    this.syncControlsFromSystem();
  }

  _formatHours(hours) {
    const wrapped = (((hours % 24) + 24) % 24);
    const totalMinutes = Math.floor(wrapped * 60) % (24 * 60);
    const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
    const mm = String(totalMinutes % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  _buildDOM() {
    const panel = document.createElement('aside');
    panel.id = 'debug-panel';
    panel.className = 'debug-panel hidden';
    panel.setAttribute('aria-label', 'Painel Debugger Visual');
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
          <span class="dbg-stat-label">Lâminas</span>
          <span id="dbg-stat-blades" class="dbg-stat-value">0</span>
        </div>
        <div class="dbg-stat-item">
          <span class="dbg-stat-label">Draw calls</span>
          <span id="dbg-stat-calls" class="dbg-stat-value">0</span>
        </div>
        <div class="dbg-stat-item">
          <span class="dbg-stat-label">Coletados</span>
          <span id="dbg-stat-harvested" class="dbg-stat-value">0</span>
        </div>
        <div class="dbg-stat-item">
          <span class="dbg-stat-label">Estruturas</span>
          <span id="dbg-stat-structures" class="dbg-stat-value">0</span>
        </div>
        <div class="dbg-stat-item">
          <span class="dbg-stat-label">Inimigos</span>
          <span id="dbg-stat-enemies" class="dbg-stat-value">0</span>
        </div>
      </div>

      <div class="dbg-tabs" role="tablist" aria-label="Seções do Debugger">
        <button type="button" class="dbg-tab-btn" role="tab" id="dbg-tab-world" aria-controls="dbg-panel-world" aria-selected="true">
          Cenário &amp; Grama
        </button>
        <button type="button" class="dbg-tab-btn" role="tab" id="dbg-tab-survival" aria-controls="dbg-panel-survival" aria-selected="false">
          Sobrevivência
        </button>
        <button type="button" class="dbg-tab-btn" role="tab" id="dbg-tab-combat" aria-controls="dbg-panel-combat" aria-selected="false">
          Construção &amp; Combate
        </button>
      </div>

      <div class="dbg-body">
        <!-- Aba 1: Cenário & Grama -->
        <div id="dbg-panel-world" class="dbg-tabpanel" role="tabpanel" aria-labelledby="dbg-tab-world">
          <section class="dbg-section" aria-labelledby="dbg-sec-time">
            <h2 id="dbg-sec-time" class="dbg-section-title">Ciclo Dia / Noite</h2>

            <div class="dbg-field">
              <div class="dbg-field-header">
                <label class="dbg-label-text" for="dbg-time-of-day">Horário do Dia</label>
                <span id="dbg-val-time" class="dbg-value-readout">09:00</span>
              </div>
              <input
                type="range"
                id="dbg-time-of-day"
                class="dbg-slider"
                min="0"
                max="24"
                step="0.05"
                value="9"
              />
            </div>

            <label class="dbg-toggle-row" for="dbg-pause-time">
              <span class="dbg-label-text">Pausar Ciclo Dia/Noite</span>
              <input type="checkbox" id="dbg-pause-time" class="dbg-switch" role="switch" />
            </label>
          </section>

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

        <!-- Aba 2: Sobrevivência (Fase 3) -->
        <div id="dbg-panel-survival" class="dbg-tabpanel hidden" role="tabpanel" aria-labelledby="dbg-tab-survival">
          <section class="dbg-section" aria-labelledby="dbg-sec-cheats">
            <h2 id="dbg-sec-cheats" class="dbg-section-title">Recursos &amp; Ferramentas</h2>
            <div class="dbg-action-grid">
              <button type="button" id="dbg-give-resources-btn" class="dbg-action-btn">
                +10 de Todos Recursos
              </button>
              <button type="button" id="dbg-give-tools-btn" class="dbg-action-btn">
                Dar Todas Ferramentas
              </button>
            </div>
          </section>

          <section class="dbg-section" aria-labelledby="dbg-sec-gather">
            <h2 id="dbg-sec-gather" class="dbg-section-title">Coleta &amp; Visualização</h2>

            <label class="dbg-toggle-row" for="dbg-instant-harvest">
              <span class="dbg-label-text">Coleta Instantânea (1 Hit)</span>
              <input type="checkbox" id="dbg-instant-harvest" class="dbg-switch" role="switch" />
            </label>

            <label class="dbg-toggle-row" for="dbg-resource-markers">
              <span class="dbg-label-text">Mostrar Alcance/Marcadores</span>
              <input type="checkbox" id="dbg-resource-markers" class="dbg-switch" role="switch" />
            </label>
          </section>

          <section class="dbg-section" aria-labelledby="dbg-sec-save">
            <h2 id="dbg-sec-save" class="dbg-section-title">Inventário &amp; Save Local</h2>
            <div class="dbg-action-grid">
              <button type="button" id="dbg-clear-inv-btn" class="dbg-action-btn dbg-danger-btn">
                Limpar Inventário
              </button>
              <button type="button" id="dbg-reset-save-btn" class="dbg-action-btn dbg-danger-btn">
                Resetar Save Completo
              </button>
            </div>
          </section>
        </div>

        <!-- Aba 3: Construção & Combate (Fase 4A) -->
        <div id="dbg-panel-combat" class="dbg-tabpanel hidden" role="tabpanel" aria-labelledby="dbg-tab-combat">
          <section class="dbg-section" aria-labelledby="dbg-sec-modes">
            <h2 id="dbg-sec-modes" class="dbg-section-title">Modos &amp; Depuração</h2>

            <label class="dbg-toggle-row" for="dbg-god-mode">
              <span class="dbg-label-text">Modo Deus (Vida &amp; Fome Infinitas)</span>
              <input type="checkbox" id="dbg-god-mode" class="dbg-switch" role="switch" />
            </label>

            <label class="dbg-toggle-row" for="dbg-inf-stamina">
              <span class="dbg-label-text">Estamina Infinita</span>
              <input type="checkbox" id="dbg-inf-stamina" class="dbg-switch" role="switch" />
            </label>

            <label class="dbg-toggle-row" for="dbg-free-build">
              <span class="dbg-label-text">Construção Gratuita (sem gastar itens)</span>
              <input type="checkbox" id="dbg-free-build" class="dbg-switch" role="switch" />
            </label>

            <label class="dbg-toggle-row" for="dbg-disable-spawn">
              <span class="dbg-label-text">Desativar Spawn Automático</span>
              <input type="checkbox" id="dbg-disable-spawn" class="dbg-switch" role="switch" />
            </label>

            <label class="dbg-toggle-row" for="dbg-combat-debug">
              <span class="dbg-label-text">Mostrar Hitboxes &amp; Estado da IA</span>
              <input type="checkbox" id="dbg-combat-debug" class="dbg-switch" role="switch" />
            </label>
          </section>

          <section class="dbg-section" aria-labelledby="dbg-sec-kits">
            <h2 id="dbg-sec-kits" class="dbg-section-title">Kits &amp; Estruturas</h2>
            <div class="dbg-action-grid">
              <button type="button" id="dbg-give-kit-btn" class="dbg-action-btn">
                Dar Espada + Kit Construção
              </button>
              <button type="button" id="dbg-clear-structures-btn" class="dbg-action-btn dbg-danger-btn">
                Limpar Todas Construções
              </button>
            </div>
          </section>

          <section class="dbg-section" aria-labelledby="dbg-sec-enemies">
            <h2 id="dbg-sec-enemies" class="dbg-section-title">Inimigos</h2>
            <div class="dbg-action-grid">
              <button type="button" id="dbg-spawn-slime-btn" class="dbg-action-btn">
                Spawnar Slime
              </button>
              <button type="button" id="dbg-spawn-shadow-btn" class="dbg-action-btn">
                Spawnar Sombra
              </button>
              <button type="button" id="dbg-clear-enemies-btn" class="dbg-action-btn dbg-danger-btn">
                Limpar Inimigos
              </button>
            </div>
          </section>
        </div>
      </div>

      <footer id="dbg-world-footer" class="dbg-footer">
        <button type="button" id="dbg-reset-btn" class="dbg-reset-btn">
          Resetar Padrões da Grama
        </button>
      </footer>
    `;

    document.body.appendChild(panel);
    this.panel = panel;

    this._controls = {
      closeBtn: panel.querySelector('#dbg-close-btn'),
      resetBtn: panel.querySelector('#dbg-reset-btn'),
      worldFooter: panel.querySelector('#dbg-world-footer'),
      statBlades: panel.querySelector('#dbg-stat-blades'),
      statCalls: panel.querySelector('#dbg-stat-calls'),
      statHarvested: panel.querySelector('#dbg-stat-harvested'),
      statStructures: panel.querySelector('#dbg-stat-structures'),
      statEnemies: panel.querySelector('#dbg-stat-enemies'),

      tabWorld: panel.querySelector('#dbg-tab-world'),
      tabSurvival: panel.querySelector('#dbg-tab-survival'),
      tabCombat: panel.querySelector('#dbg-tab-combat'),
      panelWorld: panel.querySelector('#dbg-panel-world'),
      panelSurvival: panel.querySelector('#dbg-panel-survival'),
      panelCombat: panel.querySelector('#dbg-panel-combat'),

      timeOfDay: panel.querySelector('#dbg-time-of-day'),
      valTime: panel.querySelector('#dbg-val-time'),
      pauseTime: panel.querySelector('#dbg-pause-time'),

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

      giveResourcesBtn: panel.querySelector('#dbg-give-resources-btn'),
      giveToolsBtn: panel.querySelector('#dbg-give-tools-btn'),
      instantHarvest: panel.querySelector('#dbg-instant-harvest'),
      resourceMarkers: panel.querySelector('#dbg-resource-markers'),
      clearInvBtn: panel.querySelector('#dbg-clear-inv-btn'),
      resetSaveBtn: panel.querySelector('#dbg-reset-save-btn'),

      godMode: panel.querySelector('#dbg-god-mode'),
      infStamina: panel.querySelector('#dbg-inf-stamina'),
      freeBuild: panel.querySelector('#dbg-free-build'),
      disableSpawn: panel.querySelector('#dbg-disable-spawn'),
      combatDebug: panel.querySelector('#dbg-combat-debug'),
      giveKitBtn: panel.querySelector('#dbg-give-kit-btn'),
      clearStructuresBtn: panel.querySelector('#dbg-clear-structures-btn'),
      spawnSlimeBtn: panel.querySelector('#dbg-spawn-slime-btn'),
      spawnShadowBtn: panel.querySelector('#dbg-spawn-shadow-btn'),
      clearEnemiesBtn: panel.querySelector('#dbg-clear-enemies-btn'),
    };

    this._bindControlEvents();
  }

  _setActiveTab(tab) {
    const c = this._controls;
    const isWorld = tab === 'world';
    const isSurvival = tab === 'survival';
    const isCombat = tab === 'combat';

    c.tabWorld.setAttribute('aria-selected', isWorld ? 'true' : 'false');
    c.tabSurvival.setAttribute('aria-selected', isSurvival ? 'true' : 'false');
    c.tabCombat.setAttribute('aria-selected', isCombat ? 'true' : 'false');

    c.panelWorld.classList.toggle('hidden', !isWorld);
    c.panelSurvival.classList.toggle('hidden', !isSurvival);
    c.panelCombat.classList.toggle('hidden', !isCombat);

    // O botão "Resetar Padrões da Grama" aparece apenas na aba Cenário & Grama
    if (c.worldFooter) {
      c.worldFooter.classList.toggle('hidden', !isWorld);
    }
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

    c.tabWorld.addEventListener('click', () => this._setActiveTab('world'));
    c.tabSurvival.addEventListener('click', () => this._setActiveTab('survival'));
    c.tabCombat.addEventListener('click', () => this._setActiveTab('combat'));

    c.timeOfDay.addEventListener('pointerdown', () => {
      this._isDraggingTime = true;
    });
    window.addEventListener('pointerup', () => {
      this._isDraggingTime = false;
    });
    c.timeOfDay.addEventListener('input', () => {
      const hours = parseFloat(c.timeOfDay.value);
      const text = this._formatHours(hours);
      c.valTime.textContent = text;
      this._syncSliderFill(c.timeOfDay, text);
      if (this.dayNightCycle) {
        this.dayNightCycle.setTimeOfDay(hours);
      }
    });

    c.pauseTime.addEventListener('change', () => {
      if (this.dayNightCycle) {
        this.dayNightCycle.setPaused(c.pauseTime.checked);
      }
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

    // Eventos da aba Sobrevivência (Fase 3)
    c.giveResourcesBtn.addEventListener('click', () => {
      this.onGiveAllResources();
    });

    c.giveToolsBtn.addEventListener('click', () => {
      this.onGiveAllTools();
    });

    c.instantHarvest.addEventListener('change', () => {
      this.onToggleInstantHarvest(c.instantHarvest.checked);
    });

    c.resourceMarkers.addEventListener('change', () => {
      this.onToggleResourceMarkers(c.resourceMarkers.checked);
    });

    c.clearInvBtn.addEventListener('click', () => {
      this.onClearInventory();
    });

    c.resetSaveBtn.addEventListener('click', () => {
      if (c.resetSaveBtn.classList.contains('confirming')) {
        clearTimeout(this._resetConfirmTimer);
        this._resetConfirmTimer = null;
        c.resetSaveBtn.classList.remove('confirming');
        c.resetSaveBtn.textContent = 'Resetar Save Completo';
        this.onResetFullSave();
        this._refreshStatsNow();
      } else {
        c.resetSaveBtn.classList.add('confirming');
        c.resetSaveBtn.textContent = 'Confirmar Reset Completo?';
        this._resetConfirmTimer = setTimeout(() => {
          c.resetSaveBtn.classList.remove('confirming');
          c.resetSaveBtn.textContent = 'Resetar Save Completo';
          this._resetConfirmTimer = null;
        }, 3500);
      }
    });

    // Eventos da aba Construção & Combate (Fase 4A)
    c.godMode.addEventListener('change', () => {
      this.onToggleGodMode(c.godMode.checked);
    });

    c.infStamina.addEventListener('change', () => {
      this.onToggleInfiniteStamina(c.infStamina.checked);
    });

    c.freeBuild.addEventListener('change', () => {
      this.onToggleFreeBuild(c.freeBuild.checked);
    });

    c.disableSpawn.addEventListener('change', () => {
      this.onToggleDisableEnemySpawn(c.disableSpawn.checked);
    });

    c.combatDebug.addEventListener('change', () => {
      this.onToggleCombatDebug(c.combatDebug.checked);
    });

    c.giveKitBtn.addEventListener('click', () => {
      this.onGiveCombatBuildKit();
    });

    c.spawnSlimeBtn.addEventListener('click', () => {
      this.onSpawnSlime();
      this._refreshStatsNow();
    });

    c.spawnShadowBtn.addEventListener('click', () => {
      this.onSpawnShadow();
      this._refreshStatsNow();
    });

    c.clearEnemiesBtn.addEventListener('click', () => {
      this.onClearEnemies();
      this._refreshStatsNow();
    });

    c.clearStructuresBtn.addEventListener('click', () => {
      if (c.clearStructuresBtn.classList.contains('confirming')) {
        clearTimeout(this._clearStrConfirmTimer);
        this._clearStrConfirmTimer = null;
        c.clearStructuresBtn.classList.remove('confirming');
        c.clearStructuresBtn.textContent = 'Limpar Todas Construções';
        this.onClearStructures();
        this._refreshStatsNow();
      } else {
        c.clearStructuresBtn.classList.add('confirming');
        c.clearStructuresBtn.textContent = 'Confirmar Limpeza?';
        this._clearStrConfirmTimer = setTimeout(() => {
          c.clearStructuresBtn.classList.remove('confirming');
          c.clearStructuresBtn.textContent = 'Limpar Todas Construções';
          this._clearStrConfirmTimer = null;
        }, 3500);
      }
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

    if (this.dayNightCycle) {
      c.timeOfDay.value = String(this.dayNightCycle.timeOfDay);
      const tText = this._formatHours(this.dayNightCycle.timeOfDay);
      c.valTime.textContent = tText;
      this._syncSliderFill(c.timeOfDay, tText);
      c.pauseTime.checked = Boolean(this.dayNightCycle.isPaused);
    }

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
    this.syncControlsFromSystem();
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

    const harvestedText = this._numberFormatter.format(this.getHarvestedCount());
    if (harvestedText !== this._lastHarvestedText) {
      this._lastHarvestedText = harvestedText;
      this._controls.statHarvested.textContent = harvestedText;
    }

    const structuresText = this._numberFormatter.format(this.getStructureCount());
    if (structuresText !== this._lastStructuresText) {
      this._lastStructuresText = structuresText;
      this._controls.statStructures.textContent = structuresText;
    }

    const enemiesText = this._numberFormatter.format(this.getEnemyCount());
    if (enemiesText !== this._lastEnemiesText) {
      this._lastEnemiesText = enemiesText;
      this._controls.statEnemies.textContent = enemiesText;
    }
  }

  updateStats(delta, renderer) {
    if (!this.isOpen) return;

    this._statsTimer += delta;
    if (this._statsTimer >= 0.16) {
      this._statsTimer = 0;
      const calls = renderer?.info?.render?.calls ?? 0;
      this._refreshStatsNow(calls);

      if (this.dayNightCycle && !this._isDraggingTime) {
        const c = this._controls;
        c.timeOfDay.value = String(this.dayNightCycle.timeOfDay);
        const tText = this._formatHours(this.dayNightCycle.timeOfDay);
        if (c.valTime.textContent !== tText) {
          c.valTime.textContent = tText;
        }
        this._syncSliderFill(c.timeOfDay, tText);
      }
    }
  }
}

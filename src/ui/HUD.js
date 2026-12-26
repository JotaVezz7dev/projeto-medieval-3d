import { HOTBAR_SIZE, BACKPACK_SIZE } from '../systems/InventorySystem.js';
import { getItem } from '../systems/ItemDatabase.js';

export class HUD {
  constructor(onPlayRequested, options = {}) {
    this.onRequestCloseInventory = options.onRequestCloseInventory || (() => {});
    this.onResetSaveRequested = options.onResetSaveRequested || (() => {});
    this.onRespawnRequested = options.onRespawnRequested || (() => {});

    this.overlay = document.getElementById('overlay');
    this.overlayCta = document.getElementById('overlay-cta');
    this.overlaySubtitle = document.getElementById('overlay-subtitle');
    this.playButton = document.getElementById('play-button');
    this.resetSaveBtn = document.getElementById('reset-save-btn');

    this.deathOverlay = document.getElementById('death-overlay');
    this.deathCauseEl = document.getElementById('death-cause');
    this.deathRespawnInfoEl = document.getElementById('death-respawn-info');
    this.respawnBtn = document.getElementById('respawn-btn');

    this.damageVignetteEl = document.getElementById('damage-vignette');
    this.vitalHealthRow = document.getElementById('vital-health');
    this.vitalHungerRow = document.getElementById('vital-hunger');
    this.healthFillEl = document.getElementById('health-fill');
    this.hungerFillEl = document.getElementById('hunger-fill');
    this.healthValueEl = document.getElementById('health-value');
    this.hungerValueEl = document.getElementById('hunger-value');
    this.buildHintEl = document.getElementById('build-hint');

    this.fpsCounter = document.getElementById('fps-counter');
    this.timeEl = document.getElementById('hud-time');
    this.biomeEl = document.getElementById('hud-biome');
    this.coordsEl = document.getElementById('hud-coords');
    this.staminaWrapper = document.getElementById('stamina-wrapper');
    this.staminaFill = document.getElementById('stamina-fill');

    this.hotbarEl = document.getElementById('hotbar');
    this.equippedLabelEl = document.getElementById('equipped-label');
    this.interactPromptEl = document.getElementById('interact-prompt');
    this.interactKeyEl = document.getElementById('interact-prompt-key');
    this.interactTextEl = document.getElementById('interact-prompt-text');

    this.targetHpBarEl = document.getElementById('target-hp-bar');
    this.targetHpNameEl = document.getElementById('target-hp-name');
    this.targetHpValueEl = document.getElementById('target-hp-value');
    this.targetHpFillEl = document.getElementById('target-hp-fill');

    this.toastContainerEl = document.getElementById('toast-container');

    // Modal de Inventário + Crafting
    this.inventoryModal = document.getElementById('inventory-modal');
    this.invCloseBtn = document.getElementById('inv-close-btn');
    this.invBackpackGrid = document.getElementById('inv-backpack-grid');
    this.invHotbarGrid = document.getElementById('inv-hotbar-grid');
    this.invItemDetail = document.getElementById('inv-item-detail');
    this.craftingList = document.getElementById('crafting-list');

    this._hasPlayedOnce = false;
    this._isPointerLocked = false;
    this._isDebuggerOpen = false;
    this._isInventoryOpen = false;
    this._isDeathOpen = false;
    this._relockTimer = null;
    this._resetConfirmTimer = null;

    this._lastHealthText = '';
    this._lastHungerText = '';
    this._lastDamageFlash = -1;
    this._lastBuildHintVisible = null;

    this._fpsFrames = 0;
    this._fpsElapsed = 0;
    this._lastTimeText = '';
    this._lastBiomeText = '';
    this._lastCoordsText = '';
    this._lastPromptKey = '';
    this._lastPromptText = '';
    this._lastEquippedName = null;

    // Estado de seleção/movimentação de slots dentro do modal
    this._selectedSlotRef = null; // { container: 'hotbar'|'backpack', index: number }
    this._inventoryRef = null;
    this._craftingRef = null;

    this._hotbarSlotEls = [];
    this._invBackpackEls = [];
    this._invHotbarEls = [];

    this._initHotbarDOM();
    this._initInventoryGridsDOM();

    const triggerPlay = (event) => {
      event.stopPropagation();
      onPlayRequested();
    };

    this.overlay.addEventListener('click', triggerPlay);
    this.playButton.addEventListener('click', triggerPlay);

    if (this.resetSaveBtn) {
      this.resetSaveBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        if (this.resetSaveBtn.classList.contains('confirming')) {
          clearTimeout(this._resetConfirmTimer);
          this._resetConfirmTimer = null;
          this.resetSaveBtn.classList.remove('confirming');
          this.resetSaveBtn.textContent = 'Resetar Save';
          this.onResetSaveRequested();
        } else {
          this.resetSaveBtn.classList.add('confirming');
          this.resetSaveBtn.textContent = 'Confirmar Reset?';
          this._resetConfirmTimer = setTimeout(() => {
            this.resetSaveBtn.classList.remove('confirming');
            this.resetSaveBtn.textContent = 'Resetar Save';
            this._resetConfirmTimer = null;
          }, 3500);
        }
      });
    }

    if (this.inventoryModal) {
      this.inventoryModal.addEventListener('click', (event) => {
        event.stopPropagation();
        if (event.target === this.inventoryModal) {
          this.onRequestCloseInventory();
        }
      });
      this.inventoryModal.addEventListener('mousedown', (event) => {
        event.stopPropagation();
      });
    }

    if (this.invCloseBtn) {
      this.invCloseBtn.addEventListener('click', () => {
        this.onRequestCloseInventory();
      });
    }

    if (this.deathOverlay) {
      this.deathOverlay.addEventListener('click', (event) => event.stopPropagation());
      this.deathOverlay.addEventListener('mousedown', (event) => event.stopPropagation());
    }

    if (this.respawnBtn) {
      this.respawnBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        this.onRespawnRequested();
      });
    }
  }

  get isDeathOpen() {
    return this._isDeathOpen;
  }

  get hasPlayedOnce() {
    return this._hasPlayedOnce;
  }

  get isInventoryOpen() {
    return this._isInventoryOpen;
  }

  _initHotbarDOM() {
    if (!this.hotbarEl) return;
    this.hotbarEl.innerHTML = '';
    this._hotbarSlotEls = [];

    for (let i = 0; i < HOTBAR_SIZE; i++) {
      const slot = document.createElement('div');
      slot.className = 'hotbar-slot';
      slot.innerHTML = `
        <span class="slot-key">${i + 1}</span>
        <span class="slot-icon"></span>
        <span class="slot-count"></span>
      `;
      this.hotbarEl.appendChild(slot);
      this._hotbarSlotEls.push({
        root: slot,
        icon: slot.querySelector('.slot-icon'),
        count: slot.querySelector('.slot-count'),
      });
    }
  }

  _initInventoryGridsDOM() {
    const createSlotButton = (containerName, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'inv-slot';
      btn.dataset.container = containerName;
      btn.dataset.index = String(index);
      btn.innerHTML = `
        ${containerName === 'hotbar' ? `<span class="slot-key">${index + 1}</span>` : ''}
        <span class="slot-icon"></span>
        <span class="slot-count"></span>
      `;

      btn.addEventListener('click', (event) => {
        this._handleInventorySlotClick(containerName, index, event.shiftKey);
      });

      btn.addEventListener('mouseenter', () => {
        this._showItemDetail(containerName, index);
      });

      return {
        root: btn,
        icon: btn.querySelector('.slot-icon'),
        count: btn.querySelector('.slot-count'),
      };
    };

    if (this.invBackpackGrid) {
      this.invBackpackGrid.innerHTML = '';
      this._invBackpackEls = [];
      for (let i = 0; i < BACKPACK_SIZE; i++) {
        const entry = createSlotButton('backpack', i);
        this.invBackpackGrid.appendChild(entry.root);
        this._invBackpackEls.push(entry);
      }
    }

    if (this.invHotbarGrid) {
      this.invHotbarGrid.innerHTML = '';
      this._invHotbarEls = [];
      for (let i = 0; i < HOTBAR_SIZE; i++) {
        const entry = createSlotButton('hotbar', i);
        this.invHotbarGrid.appendChild(entry.root);
        this._invHotbarEls.push(entry);
      }
    }
  }

  _handleInventorySlotClick(containerName, index, isShiftClick) {
    if (!this._inventoryRef) return;

    if (isShiftClick) {
      this._selectedSlotRef = null;
      this._inventoryRef.quickMoveSlot(containerName, index);
      this._showItemDetail(containerName, index);
      return;
    }

    if (!this._selectedSlotRef) {
      const clicked = this._inventoryRef.getSlot(containerName, index);
      if (clicked) {
        this._selectedSlotRef = { container: containerName, index };
        this._showItemDetail(containerName, index);
        this.renderInventoryModal(this._inventoryRef, this._craftingRef);
      }
      return;
    }

    if (
      this._selectedSlotRef.container === containerName &&
      this._selectedSlotRef.index === index
    ) {
      this._selectedSlotRef = null;
      this.renderInventoryModal(this._inventoryRef, this._craftingRef);
      return;
    }

    const from = this._selectedSlotRef;
    this._selectedSlotRef = null;
    this._inventoryRef.swapOrMergeSlots(from.container, from.index, containerName, index);
    this._showItemDetail(containerName, index);
  }

  _showItemDetail(containerName, index) {
    if (!this.invItemDetail || !this._inventoryRef) return;

    const slot = this._inventoryRef.getSlot(containerName, index);
    const def = slot ? getItem(slot.itemId) : null;
    if (!def) {
      if (this._selectedSlotRef) {
        const sel = this._inventoryRef.getSlot(
          this._selectedSlotRef.container,
          this._selectedSlotRef.index
        );
        const selDef = sel ? getItem(sel.itemId) : null;
        if (selDef) {
          this._renderDetailCard(selDef, sel.count);
          return;
        }
      }
      this.invItemDetail.innerHTML =
        '<span class="inv-detail-empty">Selecione um item para ver detalhes ou mover entre mochila e barra rápida.</span>';
      return;
    }

    this._renderDetailCard(def, slot.count);
  }

  _renderDetailCard(def, count) {
    this.invItemDetail.innerHTML = `
      <div class="inv-detail-icon">${def.icon}</div>
      <div>
        <div class="inv-detail-name">${def.name}${def.stackable ? ` (${count})` : ''}</div>
        <div class="inv-detail-desc">${def.description}</div>
      </div>
    `;
  }

  renderHotbar(inventory) {
    if (!inventory) return;
    this._inventoryRef = inventory;

    for (let i = 0; i < HOTBAR_SIZE; i++) {
      const ui = this._hotbarSlotEls[i];
      if (!ui) continue;
      const slot = inventory.hotbar[i];
      const def = slot ? getItem(slot.itemId) : null;

      ui.root.classList.toggle('active', i === inventory.selectedHotbarIndex);
      if (def) {
        if (ui.icon.dataset.itemId !== def.id) {
          ui.icon.innerHTML = def.icon;
          ui.icon.dataset.itemId = def.id;
        }
        ui.count.textContent = def.stackable && slot.count > 1 ? String(slot.count) : '';
        ui.root.title = def.name;
      } else {
        if (ui.icon.dataset.itemId) {
          ui.icon.innerHTML = '';
          delete ui.icon.dataset.itemId;
        }
        ui.count.textContent = '';
        ui.root.removeAttribute('title');
      }
    }

    const equipped = inventory.getSelectedItem();
    const label = equipped ? equipped.def.name : '';
    if (this.equippedLabelEl && label !== this._lastEquippedName) {
      this._lastEquippedName = label;
      this.equippedLabelEl.textContent = label;
    }
  }

  renderInventoryModal(inventory, craftingSystem) {
    if (!inventory) return;
    this._inventoryRef = inventory;
    if (craftingSystem) this._craftingRef = craftingSystem;

    const syncGrid = (els, arr, containerName) => {
      for (let i = 0; i < els.length; i++) {
        const ui = els[i];
        const slot = arr[i];
        const def = slot ? getItem(slot.itemId) : null;
        const isSelected =
          this._selectedSlotRef &&
          this._selectedSlotRef.container === containerName &&
          this._selectedSlotRef.index === i;

        ui.root.classList.toggle('selected', Boolean(isSelected));
        if (containerName === 'hotbar') {
          ui.root.classList.toggle('equipped-hotbar', i === inventory.selectedHotbarIndex);
        }

        if (def) {
          if (ui.icon.dataset.itemId !== def.id) {
            ui.icon.innerHTML = def.icon;
            ui.icon.dataset.itemId = def.id;
          }
          ui.count.textContent = def.stackable && slot.count > 1 ? String(slot.count) : '';
          ui.root.setAttribute('aria-label', `${def.name}, quantidade ${slot.count}`);
        } else {
          if (ui.icon.dataset.itemId) {
            ui.icon.innerHTML = '';
            delete ui.icon.dataset.itemId;
          }
          ui.count.textContent = '';
          ui.root.setAttribute('aria-label', 'Slot vazio');
        }
      }
    };

    syncGrid(this._invBackpackEls, inventory.backpack, 'backpack');
    syncGrid(this._invHotbarEls, inventory.hotbar, 'hotbar');

    if (this.craftingList && this._craftingRef) {
      const recipes = this._craftingRef.getRecipesWithStatus();
      this.craftingList.innerHTML = '';

      for (const r of recipes) {
        const card = document.createElement('div');
        card.className = `recipe-card${r.canCraft ? ' craftable' : ''}`;

        const chipsHtml = r.ingredients
          .map(
            (ing) =>
              `<span class="ing-chip ${ing.enough ? 'enough' : 'missing'}">${ing.def?.name ?? ing.itemId} ${ing.available}/${ing.required}</span>`
          )
          .join('');

        const btnLabel = r.hasIngredients && !r.hasSpace ? 'Cheio' : 'Fabricar';
        card.innerHTML = `
          <div class="recipe-top">
            <div class="recipe-icon">${r.outputDef?.icon ?? ''}</div>
            <div class="recipe-info">
              <div class="recipe-name">${r.outputDef?.name ?? r.id}</div>
              <div class="recipe-desc">${r.outputDef?.description ?? ''}</div>
            </div>
          </div>
          <div class="recipe-bottom">
            <div class="recipe-ingredients">${chipsHtml}</div>
            <button type="button" class="craft-btn" data-recipe-id="${r.id}" ${r.canCraft ? '' : 'disabled'}>${btnLabel}</button>
          </div>
        `;

        const craftBtn = card.querySelector('.craft-btn');
        craftBtn.addEventListener('click', () => {
          this._craftingRef.craft(r.id);
        });

        this.craftingList.appendChild(card);
      }
    }
  }

  setInventoryOpen(isOpen, willRequestLock = false) {
    this._isInventoryOpen = Boolean(isOpen);

    if (this._relockTimer) {
      clearTimeout(this._relockTimer);
      this._relockTimer = null;
    }

    if (this._isInventoryOpen) {
      this._selectedSlotRef = null;
      this.overlay.classList.add('hidden');
      this.inventoryModal?.classList.remove('hidden');
      this.inventoryModal?.setAttribute('aria-hidden', 'false');
      if (this._inventoryRef) {
        this.renderInventoryModal(this._inventoryRef, this._craftingRef);
      }
      return;
    }

    this._selectedSlotRef = null;
    this.inventoryModal?.classList.add('hidden');
    this.inventoryModal?.setAttribute('aria-hidden', 'true');

    if (willRequestLock) {
      this._relockTimer = setTimeout(() => {
        this._relockTimer = null;
        if (!this._isPointerLocked && !this._isDebuggerOpen && !this._isInventoryOpen) {
          this._showPauseOrWelcomeOverlay();
        }
      }, 140);
      return;
    }

    if (!this._isPointerLocked && !this._isDebuggerOpen) {
      this._showPauseOrWelcomeOverlay();
    }
  }

  setDebuggerOpen(isOpen, willRequestLock = false) {
    this._isDebuggerOpen = Boolean(isOpen);

    if (this._relockTimer) {
      clearTimeout(this._relockTimer);
      this._relockTimer = null;
    }

    if (this._isDebuggerOpen) {
      // Mantém o mundo visível ao vivo sem exibir o overlay escuro de pausa
      this.overlay.classList.add('hidden');
      return;
    }

    if (willRequestLock) {
      // Evita piscar o overlay de pausa enquanto o navegador efetiva o Pointer Lock
      this._relockTimer = setTimeout(() => {
        this._relockTimer = null;
        if (!this._isPointerLocked && !this._isDebuggerOpen && !this._isInventoryOpen) {
          this._showPauseOrWelcomeOverlay();
        }
      }, 140);
      return;
    }

    if (!this._isPointerLocked && !this._isInventoryOpen) {
      this._showPauseOrWelcomeOverlay();
    }
  }

  _showPauseOrWelcomeOverlay() {
    if (this._isDeathOpen) {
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

  setDeathOpen(isDead, cause = '', hasCampfireRespawn = false) {
    this._isDeathOpen = Boolean(isDead);
    if (!this.deathOverlay) return;

    if (this._isDeathOpen) {
      this.overlay.classList.add('hidden');
      this.inventoryModal?.classList.add('hidden');
      if (this.deathCauseEl) {
        this.deathCauseEl.textContent = `Causa: ${cause || 'Ferimentos'}`;
      }
      if (this.deathRespawnInfoEl) {
        this.deathRespawnInfoEl.textContent = hasCampfireRespawn
          ? 'Você renascerá próximo à sua última fogueira construída (inventário e estruturas mantidos).'
          : 'Você renascerá no marco inicial (inventário e estruturas mantidos).';
      }
      this.deathOverlay.classList.remove('hidden');
      this.deathOverlay.setAttribute('aria-hidden', 'false');
    } else {
      this.deathOverlay.classList.add('hidden');
      this.deathOverlay.setAttribute('aria-hidden', 'true');
    }
  }

  updateVitals(health, maxHealth, hunger, maxHunger, godMode = false) {
    const hpRatio = Math.max(0, Math.min(1, health / Math.max(1, maxHealth)));
    const foodRatio = Math.max(0, Math.min(1, hunger / Math.max(1, maxHunger)));

    if (this.healthFillEl) {
      this.healthFillEl.style.transform = `scaleX(${hpRatio.toFixed(4)})`;
    }
    if (this.hungerFillEl) {
      this.hungerFillEl.style.transform = `scaleX(${foodRatio.toFixed(4)})`;
    }

    const hpText = godMode ? '∞' : String(Math.ceil(health));
    const foodText = godMode ? '∞' : String(Math.ceil(hunger));
    if (this.healthValueEl && hpText !== this._lastHealthText) {
      this._lastHealthText = hpText;
      this.healthValueEl.textContent = hpText;
    }
    if (this.hungerValueEl && foodText !== this._lastHungerText) {
      this._lastHungerText = foodText;
      this.hungerValueEl.textContent = foodText;
    }

    if (this.vitalHealthRow) {
      this.vitalHealthRow.dataset.low = !godMode && hpRatio <= 0.25 ? 'true' : 'false';
    }
    if (this.vitalHungerRow) {
      this.vitalHungerRow.dataset.low = !godMode && foodRatio <= 0.25 ? 'true' : 'false';
    }
  }

  updateDamageFlash(intensity) {
    if (!this.damageVignetteEl) return;
    const clamped = Math.max(0, Math.min(1, intensity));
    if (Math.abs(clamped - this._lastDamageFlash) < 0.01) return;
    this._lastDamageFlash = clamped;
    this.damageVignetteEl.style.opacity = (clamped * 0.72).toFixed(3);
  }

  updateBuildModeHint(isBuildMode) {
    if (!this.buildHintEl) return;
    const show = Boolean(isBuildMode) && this._isPointerLocked && !this._isInventoryOpen && !this._isDebuggerOpen && !this._isDeathOpen;
    if (show === this._lastBuildHintVisible) return;
    this._lastBuildHintVisible = show;
    this.buildHintEl.classList.toggle('hidden', !show);
    this.buildHintEl.setAttribute('aria-hidden', show ? 'false' : 'true');
  }

  setPointerLocked(isLocked) {
    this._isPointerLocked = Boolean(isLocked);

    if (this._relockTimer) {
      clearTimeout(this._relockTimer);
      this._relockTimer = null;
    }

    if (isLocked) {
      this._hasPlayedOnce = true;
      this.overlay.classList.add('hidden');
      return;
    }

    // Se o cursor foi liberado para usar o Painel Debugger (G), Inventário (R/Tab) ou Tela de Morte, não mostra pausa
    if (this._isDebuggerOpen || this._isInventoryOpen || this._isDeathOpen) {
      this.overlay.classList.add('hidden');
      return;
    }

    this._showPauseOrWelcomeOverlay();
  }

  updateInteractPrompt(promptInfo) {
    if (!this.interactPromptEl) return;
    if (!promptInfo || !this._isPointerLocked || this._isInventoryOpen || this._isDebuggerOpen) {
      this.interactPromptEl.classList.add('hidden');
      this.interactPromptEl.setAttribute('aria-hidden', 'true');
      return;
    }

    if (promptInfo.key !== this._lastPromptKey) {
      this._lastPromptKey = promptInfo.key;
      this.interactKeyEl.textContent = promptInfo.key;
    }
    if (promptInfo.text !== this._lastPromptText) {
      this._lastPromptText = promptInfo.text;
      this.interactTextEl.textContent = promptInfo.text;
    }

    this.interactPromptEl.classList.remove('hidden');
    this.interactPromptEl.setAttribute('aria-hidden', 'false');
  }

  updateTargetHp(hpInfo) {
    if (!this.targetHpBarEl) return;
    if (!hpInfo || this._isInventoryOpen || this._isDeathOpen) {
      this.targetHpBarEl.classList.add('hidden');
      this.targetHpBarEl.setAttribute('aria-hidden', 'true');
      return;
    }

    const ratio = Math.max(0, Math.min(1, hpInfo.hp / Math.max(1, hpInfo.maxHp)));
    this.targetHpBarEl.dataset.kind = hpInfo.kind || 'resource';
    this.targetHpNameEl.textContent = hpInfo.name;
    this.targetHpValueEl.textContent = `${hpInfo.hp} / ${hpInfo.maxHp}`;
    this.targetHpFillEl.style.transform = `scaleX(${ratio.toFixed(4)})`;

    this.targetHpBarEl.classList.remove('hidden');
    this.targetHpBarEl.setAttribute('aria-hidden', 'false');
  }

  showToast(text, { icon = null, tone = 'gather' } = {}) {
    if (!this.toastContainerEl) return;

    while (this.toastContainerEl.children.length >= 6) {
      this.toastContainerEl.removeChild(this.toastContainerEl.firstChild);
    }

    const item = document.createElement('div');
    item.className = `toast-item toast-${tone}`;
    item.innerHTML = `${icon ? `<span class="toast-icon">${icon}</span>` : ''}<span>${text}</span>`;
    this.toastContainerEl.appendChild(item);

    setTimeout(() => {
      item.classList.add('leaving');
      setTimeout(() => {
        if (item.parentNode === this.toastContainerEl) {
          this.toastContainerEl.removeChild(item);
        }
      }, 300);
    }, 2400);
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

(function () {
  const multEl = document.getElementById('x');
  const balanceEl = document.getElementById('bal-header');
  const btn = document.getElementById('startBtn');
  const betAmountInput = document.getElementById('betAmount');
  const betMultiplierInput = document.getElementById('betMultiplier');
  const errorMsgEl = document.getElementById('status');
  const historyContainer = document.getElementById('slots');
  const balanceHistoryContainer = document.getElementById('hb');
  const xBlock = document.getElementById('x-block');
  const statusSpan = document.getElementById('status');

  // ============ ЗВУКОВОЙ ДВИЖОК (Web Audio API) ============
  let audioCtx = null;
  let crashMuted = false;
  let crashSoundInitialized = false;

  function getAudioCtx() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }

  function tone(opts) {
    if (crashMuted) return;
    const ctx = getAudioCtx();
    if (!ctx) return;
    const { freq = 440, freqEnd = null, type = 'sine',
            duration = 0.2, gain = 0.15, delay = 0, attack = 0.005 } = opts;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), now + duration);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  function noise(opts) {
    if (crashMuted) return;
    const ctx = getAudioCtx();
    if (!ctx) return;
    const { duration = 0.15, gain = 0.12, delay = 0,
            filterFreq = 2500, filterQ = 1.2, type = 'bandpass' } = opts;
    const now = ctx.currentTime + delay;
    const len = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    filter.Q.value = filterQ;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.03);
  }

  // ============ ТЕМАТИЧЕСКИЕ ЗВУКИ CRASH ============

  // Подтверждение ставки — восходящий двухтон
  function sndBetConfirm() {
    tone({ freq: 660, type: 'sine', duration: 0.1, gain: 0.07 });
    tone({ freq: 880, type: 'sine', duration: 0.14, gain: 0.08, delay: 0.08 });
  }

  // Тик обратного отсчёта (последние 5 секунд)
  function sndTimerTick() {
    tone({ freq: 740, type: 'triangle', duration: 0.055, gain: 0.05 });
    tone({ freq: 1480, type: 'sine', duration: 0.04, gain: 0.02, delay: 0.01 });
  }

  // Старт раунда — низкий взлёт + взрыв рокота
  function sndGameStart() {
    tone({ freq: 100, freqEnd: 800, type: 'sawtooth', duration: 0.45, gain: 0.06 });
    tone({ freq: 300, freqEnd: 1200, type: 'triangle', duration: 0.4, gain: 0.04, delay: 0.05 });
    noise({ duration: 0.4, gain: 0.06, filterFreq: 900, filterQ: 0.5 });
    tone({ freq: 70, freqEnd: 45, type: 'sine', duration: 0.4, gain: 0.12, delay: 0.05 });
  }

  // Вехи множителя — восходящая гамма C-мажор
  const MILESTONES = [1.5, 2, 3, 5, 10, 25, 50, 100];
  const MILESTONE_FREQS = [523.25, 587.33, 659.25, 698.46, 783.99, 880, 987.77, 1046.5];

  function sndMilestone(level) {
    const f = MILESTONE_FREQS[Math.min(level, MILESTONE_FREQS.length - 1)];
    tone({ freq: f, type: 'sine', duration: 0.14, gain: 0.07 });
    tone({ freq: f * 2, type: 'sine', duration: 0.2, gain: 0.035, delay: 0.01 });
    if (level >= 4) {
      // Для 10x+ добавляем "магический" обертон
      tone({ freq: f * 3, type: 'triangle', duration: 0.18, gain: 0.025, delay: 0.03 });
    }
  }

  // Кэшаут — звон монет, тем ярче и богаче, чем больше множитель
  function sndCashout(multiplier) {
    const coinsCount = multiplier >= 10 ? 5 : multiplier >= 5 ? 4 : multiplier >= 2 ? 3 : 2;
    for (let i = 0; i < coinsCount; i++) {
      const f = 1400 + Math.random() * 600;
      tone({ freq: f, freqEnd: f * 0.6, type: 'triangle',
             duration: 0.09, gain: 0.055, delay: i * 0.045 });
      noise({ duration: 0.03, gain: 0.025,
              filterFreq: f * 1.8, filterQ: 3, delay: i * 0.045 });
    }
    // Мажорный аккорд для средних и больших выигрышей
    if (multiplier >= 2) {
      const base = multiplier >= 25 ? 523.25 : multiplier >= 10 ? 587.33 : multiplier >= 5 ? 659.25 : 783.99;
      [0, 4, 7].forEach((semi, i) => {
        tone({
          freq: base * Math.pow(2, semi / 12),
          type: 'sine',
          duration: 0.4,
          gain: 0.07,
          delay: 0.18 + i * 0.06
        });
      });
    }
    // Джекпот-фанфары
    if (multiplier >= 25) {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
        tone({ freq: f, type: 'triangle', duration: 0.4, gain: 0.08, delay: 0.55 + i * 0.08 });
      });
    }
  }

  // Краш — глубокий грохот
  function sndCrash() {
    // Низкочастотный бум
    tone({ freq: 90, freqEnd: 30, type: 'sawtooth', duration: 1.0, gain: 0.20 });
    tone({ freq: 60, freqEnd: 25, type: 'sine', duration: 0.9, gain: 0.14, delay: 0.03 });
    // Хруст обломков
    noise({ duration: 0.7, gain: 0.12, filterFreq: 400, filterQ: 0.5 });
    noise({ duration: 0.4, gain: 0.08, filterFreq: 1500, filterQ: 1.5, delay: 0.15 });
    // Электрический разряд
    tone({ freq: 220, freqEnd: 80, type: 'square', duration: 0.4, gain: 0.05, delay: 0.1 });
  }

  // Проигрыш (краш с активной ставкой)
  function sndCrashLoss() {
    const notes = [392, 329.63, 261.63, 196];
    notes.forEach((f, i) => {
      tone({ freq: f, type: 'sine', duration: 0.35, gain: 0.10, delay: i * 0.14 });
    });
  }

  function initSoundToggle() {
    if (crashSoundInitialized) return;
    crashSoundInitialized = true;
    const toggle = document.getElementById('crash-sound-toggle');
    if (!toggle) return;
    toggle.textContent = crashMuted ? '🔇' : '🔊';
    toggle.classList.toggle('muted', crashMuted);
    toggle.addEventListener('click', () => {
      crashMuted = !crashMuted;
      toggle.textContent = crashMuted ? '🔇' : '🔊';
      toggle.classList.toggle('muted', crashMuted);
      if (!crashMuted) tone({ freq: 660, type: 'sine', duration: 0.1, gain: 0.08 });
    });
  }

  // ========== ИНВЕНТАРЬ ==========
  let selectedInventoryItem = null;

  function updateInventoryDisplay() {
    const inventoryList = document.getElementById('inventory-list');
    if (!inventoryList) return;
    const inventory = window.InventoryManager ? window.InventoryManager.getInventory() : [];
    if (!inventory || inventory.length === 0) {
      inventoryList.innerHTML = '<div class="inventory-empty">🎒 Нет предметов в инвентаре</div>';
      return;
    }
    inventoryList.innerHTML = '';
    inventory.forEach(item => {
      const card = document.createElement('div');
      card.className = 'inventory-item-card';
      if (selectedInventoryItem && selectedInventoryItem.id === item.id) {
        card.classList.add('selected');
      }
      if (isGameBlocked) {
        card.classList.add('disabled');
      }
      let borderColor = '#888';
      if (item.tier === 'tier1') borderColor = '#3880ec';
      else if (item.tier === 'tier2') borderColor = '#7e1a7e';
      else if (item.tier === 'tier3') borderColor = '#f14df1';
      else if (item.tier === 'tier4') borderColor = '#dd3131';
      else if (item.tier === 'tier5') borderColor = '#f7f723';
      card.style.borderColor = selectedInventoryItem && selectedInventoryItem.id === item.id ? 'orange' : 'transparent';
      card.innerHTML = `
        <img src="${item.image}" alt="${item.name}" class="inventory-item-img" onerror="this.src='../img/logo.png'">
        <div class="inventory-item-info">
          <div class="inventory-item-name" style="color: ${borderColor};">${item.name}</div>
          <div class="inventory-item-price">${item.price.toLocaleString()} ₽</div>
        </div>
        <div class="inventory-item-select">${selectedInventoryItem && selectedInventoryItem.id === item.id ? '✓' : '→'}</div>
      `;
      card.addEventListener('click', () => {
        if (isGameBlocked) return;
        if (selectedInventoryItem && selectedInventoryItem.id === item.id) {
          selectedInventoryItem = null;
          betAmountInput.disabled = false;
          betAmountInput.style.opacity = '1';
          betAmountInput.value = '';
          updateCurrentBetDisplay();
        } else {
          selectedInventoryItem = item;
          betAmountInput.disabled = true;
          betAmountInput.style.opacity = '0.5';
          betAmountInput.value = item.price;
          updateCurrentBetDisplay();
        }
        updateInventoryDisplay();
      });
      inventoryList.appendChild(card);
    });
  }

  function updateCurrentBetDisplay() {
    const amountEl = document.getElementById('current-bet-amount');
    const itemEl = document.getElementById('current-bet-item');
    if (!amountEl || !itemEl) return;
    const amount = parseFloat(betAmountInput.value) || 0;
    amountEl.textContent = `${amount.toLocaleString()} ₽`;
    if (selectedInventoryItem) {
      itemEl.textContent = `🎒 ${selectedInventoryItem.name}`;
      itemEl.style.color = '#4CAF50';
    } else {
      itemEl.textContent = '';
    }
  }

  // ========== ОСНОВНАЯ ЛОГИКА ==========
  function updateStatus(text) {
    if (statusSpan) {
      statusSpan.textContent = text;
      statusSpan.classList.remove('status-waiting', 'status-game', 'status-finished');
      if (text === 'Ожидание') {
        statusSpan.classList.add('status-waiting');
      } else if (text === 'Идёт игра') {
        statusSpan.classList.add('status-game');
      } else if (text === 'Игра завершена') {
        statusSpan.classList.add('status-finished');
      }
    }
    if (errorMsgEl) {
      errorMsgEl.textContent = text;
    }
  }

  const crashText = document.createElement('div');
  crashText.id = 'crash-text';
  crashText.style.cssText = `
    color: #ff3333;
    font-size: 48px;
    font-weight: bold;
    text-align: center;
    margin-top: 20px;
    text-shadow: 0 0 20px rgba(255, 51, 51, 0.8);
    opacity: 0;
    transition: opacity 0.5s;
  `;
  crashText.textContent = 'CRASH!';
  xBlock.appendChild(crashText);

  const timerContainer = document.createElement('div');
  timerContainer.id = 'timer-container';
  timerContainer.style.cssText = `
    text-align: center;
    margin: 10px 0;
    padding: 10px;
    background: rgba(0,0,0,0.5);
    border-radius: 8px;
    font-size: 24px;
    font-weight: bold;
    display: none;
  `;
  const timerText = document.createElement('span');
  timerText.id = 'timer-text';
  timerText.style.cssText = `
    color: orange;
    text-shadow: 0 0 10px rgba(255,165,0,0.5);
  `;
  timerContainer.innerHTML = 'Следующая игра через: ';
  timerContainer.appendChild(timerText);
  xBlock.insertBefore(timerContainer, crashText);

  let isGameBlocked = false;
  let isWaitingForNextGame = false;
  let countdownInterval = null;
  let remainingTime = 15;

  let confirmedBetAmount = 0;
  let confirmedBetMultiplier = 0;
  let isBetConfirmed = false;
  let isItemBet = false;

  // ========== ГЕНЕРАЦИЯ КРАШ-МНОЖИТЕЛЯ ==========
  const MAX_MULT = 1000;

  const recentResults = [];
  const RECENT_LIMIT = 5;

  function pushRecentResult(mult) {
    if (typeof mult !== 'number' || !isFinite(mult) || mult <= 0) return;
    recentResults.unshift(mult);
    while (recentResults.length > RECENT_LIMIT) recentResults.pop();
  }

  function chance() {
    const u = Math.random();
    let raw;

    if (u < 0.30) {
      raw = 1.00 + Math.random() * 0.15;
    } else if (u < 0.57) {
      raw = 1.15 + Math.random() * 0.85;
    } else if (u < 0.77) {
      raw = 2.00 + Math.random() * 2.00;
    } else if (u < 0.89) {
      raw = 4.00 + Math.random() * 6.00;
    } else if (u < 0.96) {
      raw = 10.00 + Math.random() * 15.00;
    } else if (u < 0.99) {
      raw = 25.00 + Math.random() * 50.00;
    } else {
      raw = 75.00 + Math.random() * 225.00;
    }

    if (recentResults.length > 0) {
      const r0 = recentResults[0];
      const r1 = recentResults[1];
      const r2 = recentResults[2];

      if (r0 >= 50.00) {
        if (Math.random() < 0.90) {
          raw = Math.min(raw, 1.00 + Math.random() * 0.20);
        }
      }
      else if (r0 >= 5.00) {
        const crushChance = Math.min(0.80, 0.50 + r0 / 200);
        if (Math.random() < crushChance) {
          raw = Math.min(raw, 1.00 + Math.random() * 0.30);
        }
      }

      if (r1 !== undefined && r0 >= 2.00 && r1 >= 2.00) {
        if (Math.random() < 0.55) {
          raw = Math.min(raw, 1.00 + Math.random() * 0.40);
        }
      }

      if (r2 !== undefined && r0 >= 1.50 && r1 >= 1.50 && r2 >= 1.50) {
        if (Math.random() < 0.80) {
          raw = Math.min(raw, 1.00 + Math.random() * 0.30);
        }
      }
    }

    const capped = Math.min(raw, MAX_MULT);
    return Math.max(1.00, Math.floor(capped * 100) / 100);
  }

  // ========== КРИВАЯ РОСТА МНОЖИТЕЛЯ ==========
  const GROWTH_RATE = 0.05;
  const GROWTH_EXP  = 1.4;

  function multiplierAt(elapsedSec) {
    const t = Math.max(elapsedSec, 0);
    return Math.exp(GROWTH_RATE * Math.pow(t, GROWTH_EXP));
  }

  if (typeof window.globalBalance === 'undefined') {
    const savedBalance = localStorage.getItem('userBalance');
    if (savedBalance !== null && !isNaN(parseFloat(savedBalance))) {
      window.globalBalance = parseFloat(savedBalance);
    } else {
      window.globalBalance = 0;
    }
  }

  function updateGlobalBalance(amount, operation = 'add') {
    if (operation === 'add') {
      window.globalBalance += amount;
    } else if (operation === 'subtract') {
      window.globalBalance -= amount;
    }
    if (window.globalBalance < 0) window.globalBalance = 0;
    updateBalanceDisplay();
    saveBalanceToStorage();
    return window.globalBalance;
  }

  function saveBalanceToStorage() {
    try {
      localStorage.setItem('userBalance', window.globalBalance.toString());
    } catch (error) {
      console.error('Ошибка сохранения баланса:', error);
    }
  }

  function updateBalanceDisplay() {
    if (balanceEl) {
      balanceEl.textContent = window.globalBalance.toFixed(2);
    }
    const allBalanceElements = document.querySelectorAll('.balance-display, [data-balance]');
    allBalanceElements.forEach(element => {
      element.textContent = window.globalBalance.toFixed(2);
    });
  }

  updateBalanceDisplay();

  const historyMuls = [];

  function getMultiplierColor(multiplier) {
    if (multiplier >= 2.00) return '#4CAF50';
    else if (multiplier >= 1.21) return 'orange';
    else return '#ff3333';
  }

  function updateHistoryDisplay() {
    historyContainer.innerHTML = '';
    const displayCount = Math.min(10, historyMuls.length);
    for (let i = 0; i < displayCount; i++) {
      const val = historyMuls[i];
      const div = document.createElement('div');
      div.className = 'slot';
      div.textContent = val !== undefined ? val.toFixed(2) + 'x' : '';
      if (val !== undefined) {
        div.style.color = getMultiplierColor(val);
        div.style.borderColor = getMultiplierColor(val);
        div.style.boxShadow = `0 4px 6px ${getMultiplierColor(val)}40`;
      }
      historyContainer.appendChild(div);
    }
    for (let i = displayCount; i < 10; i++) {
      const div = document.createElement('div');
      div.className = 'slot';
      div.textContent = '';
      historyContainer.appendChild(div);
    }
  }

  const balanceHistory = [];
  function updateBalanceHistoryDisplay() {
    balanceHistoryContainer.innerHTML = '';
    for (let entry of balanceHistory) {
      const div = document.createElement('div');
      div.className = 'hb';
      div.innerHTML = entry.html;
      div.style.borderLeftColor = entry.color;
      balanceHistoryContainer.appendChild(div);
    }
  }

  function blockInputElements() {
    isGameBlocked = true;
    btn.disabled = true;
    betAmountInput.disabled = true;
    betMultiplierInput.disabled = true;
    btn.style.opacity = '0.5';
    btn.style.cursor = 'not-allowed';
    betAmountInput.style.opacity = '0.5';
    betAmountInput.style.cursor = 'not-allowed';
    betMultiplierInput.style.opacity = '0.5';
    betMultiplierInput.style.cursor = 'not-allowed';
  }

  function unblockInputElements() {
    isGameBlocked = false;
    if (isWaitingForNextGame) {
      btn.disabled = false;
      betAmountInput.disabled = false;
      betMultiplierInput.disabled = false;
      btn.style.opacity = '1';
      btn.style.cursor = 'pointer';
      betAmountInput.style.opacity = '1';
      betAmountInput.style.cursor = 'text';
      betMultiplierInput.style.opacity = '1';
      betMultiplierInput.style.cursor = 'text';
      updateBetButtonText();
    }
  }

  function updateBetButtonText() {
    if (isBetConfirmed) {
      if (confirmedBetMultiplier > 0) {
        btn.textContent = `✅ ${confirmedBetAmount}₽ → ${confirmedBetMultiplier.toFixed(2)}x`;
      } else {
        btn.textContent = `✅ ${confirmedBetAmount}₽ (ручной забор)`;
      }
      btn.style.background = 'linear-gradient(45deg, #4CAF50, #45a049)';
    } else {
      btn.textContent = 'СТАВКА';
      btn.style.background = 'linear-gradient(45deg, #ff7e33, #ffb400)';
    }
  }

  function confirmBet() {
    if (!isWaitingForNextGame) {
      updateStatus('Ожидание');
      return;
    }

    let betAmount = parseFloat(betAmountInput.value);
    const targetRaw = betMultiplierInput.value.trim();
    let targetMultiplier = targetRaw === '' ? 0 : parseFloat(targetRaw);
    const currentBalance = window.globalBalance;

    if (selectedInventoryItem) {
      betAmount = selectedInventoryItem.price;
      const inventory = window.InventoryManager ? window.InventoryManager.getInventory() : [];
      const itemExists = inventory.some(item => item.id === selectedInventoryItem.id);
      if (!itemExists) {
        updateStatus('Ожидание');
        selectedInventoryItem = null;
        betAmountInput.disabled = false;
        betAmountInput.style.opacity = '1';
        betAmountInput.value = '';
        updateInventoryDisplay();
        updateCurrentBetDisplay();
        return;
      }
      isItemBet = true;
    } else {
      if (isNaN(betAmount) || betAmount <= 0) {
        updateStatus('Ожидание');
        return;
      }
      if (betAmount > currentBalance) {
        updateStatus('Ожидание');
        return;
      }
      isItemBet = false;
    }

    if (targetMultiplier !== 0) {
      if (isNaN(targetMultiplier) || targetMultiplier < 1.01) {
        updateStatus('Ожидание');
        return;
      }
      if (targetMultiplier > MAX_MULT) {
        targetMultiplier = MAX_MULT;
        betMultiplierInput.value = MAX_MULT;
      }
    } else {
      targetMultiplier = 0;
    }

    confirmedBetAmount = betAmount;
    confirmedBetMultiplier = targetMultiplier;
    isBetConfirmed = true;

    updateStatus('Ожидание');
    updateBetButtonText();
    btn.classList.add('confirmed');

    betAmountInput.disabled = true;
    betMultiplierInput.disabled = true;
    betAmountInput.style.opacity = '0.5';
    betMultiplierInput.style.opacity = '0.5';

    // Звуковое подтверждение
    sndBetConfirm();
  }

  function resetBetConfirmation() {
    isBetConfirmed = false;
    confirmedBetAmount = 0;
    confirmedBetMultiplier = 0;
    isItemBet = false;

    betAmountInput.disabled = false;
    betMultiplierInput.disabled = false;
    betAmountInput.style.opacity = '1';
    betMultiplierInput.style.opacity = '1';

    btn.classList.remove('confirmed');
    updateBetButtonText();
  }

  let isGrowing = false;
  let startTime = 0;
  let currentMultiplier = 1.00;
  let endMultiplier = 1.00;
  let hasCashedOut = false;
  let cashoutMultiplier = 0;
  let lastMilestoneIdx = -1;

  function showCrashText() {
    crashText.style.opacity = '1';
    crashText.style.animation = 'crash-text-pulse 0.5s infinite alternate';
    multEl.classList.add('crash-active');
    if (!document.getElementById('crash-text-animation')) {
      const style = document.createElement('style');
      style.id = 'crash-text-animation';
      style.textContent = `
        @keyframes crash-text-pulse {
          from { opacity: 0.7; transform: scale(1); text-shadow: 0 0 20px rgba(255, 51, 51, 0.8); }
          to { opacity: 1; transform: scale(1.1); text-shadow: 0 0 40px rgba(255, 51, 51, 1); }
        }
      `;
      document.head.appendChild(style);
    }
  }

  function hideCrashText() {
    crashText.style.opacity = '0';
    crashText.style.animation = 'none';
    multEl.classList.remove('crash-active');
    multEl.style.color = 'orange';
    multEl.style.textShadow = '0 0 30px rgba(255, 165, 0, 0.7)';
    multEl.style.animation = '';
  }

  function animateMul(start, end) {
    startTime = performance.now();
    currentMultiplier = start;
    endMultiplier = end;
    isGrowing = true;
    hasCashedOut = false;
    cashoutMultiplier = 0;
    lastMilestoneIdx = -1;
    blockInputElements();
    hideCrashText();
    multEl.style.animation = 'none';
    multEl.style.color = 'orange';
    multEl.style.textShadow = '0 0 30px rgba(255, 165, 0, 0.7)';
    multEl.textContent = '1.00';

    if (isBetConfirmed) {
      btn.disabled = false;
      btn.style.opacity = '1';
      btn.style.cursor = 'pointer';
      btn.textContent = '💰 ЗАБРАТЬ 1.00x';
      btn.style.background = 'linear-gradient(45deg, #4CAF50, #2e7d32)';
    } else {
      btn.disabled = true;
      btn.style.opacity = '0.5';
      btn.textContent = '— (ставка не сделана)';
    }

    requestAnimationFrame(frame);
  }

  function frame(now) {
    if (!isGrowing) return;

    const elapsedSec = (now - startTime) / 1000;
    const rawMult = multiplierAt(elapsedSec);

    // ===== ВЕХИ МНОЖИТЕЛЯ (звуковые пинги) =====
    let newMilestoneLevel = -1;
    while (lastMilestoneIdx + 1 < MILESTONES.length &&
           rawMult >= MILESTONES[lastMilestoneIdx + 1]) {
      lastMilestoneIdx++;
      newMilestoneLevel = lastMilestoneIdx;
    }
    if (newMilestoneLevel !== -1) sndMilestone(newMilestoneLevel);

    // ===== АВТОСТОП =====
    if (!hasCashedOut && isBetConfirmed && confirmedBetMultiplier > 0 &&
        confirmedBetMultiplier < endMultiplier && rawMult >= confirmedBetMultiplier) {
      executeCashout(confirmedBetMultiplier);
    }

    // ===== КРАШ =====
    if (rawMult >= endMultiplier) {
      currentMultiplier = endMultiplier;
      isGrowing = false;
      multEl.textContent = endMultiplier.toFixed(2);

      if (isBetConfirmed) {
        pushRecentResult(hasCashedOut ? cashoutMultiplier : endMultiplier);
      }

      // Драматичный звук краха
      sndCrash();

      showCrashText();

      if (hasCashedOut) {
        multEl.style.color = '#4CAF50';
        multEl.style.textShadow = '0 0 30px rgba(76, 175, 80, 0.9)';
      } else {
        processCrashLoss();
        if (isBetConfirmed) setTimeout(sndCrashLoss, 400);
      }

      historyMuls.unshift(endMultiplier);
      if (historyMuls.length > 10) historyMuls.pop();
      updateHistoryDisplay();

      updateStatus('Игра завершена');

      finalizeCrashVisual();
      return;
    }

    // ===== ОБНОВЛЕНИЕ ЭКРАНА =====
    currentMultiplier = rawMult;
    const displayStr = rawMult.toFixed(2);
    multEl.textContent = displayStr;

    if (!hasCashedOut && isBetConfirmed && !btn.disabled) {
      btn.textContent = `💰 ЗАБРАТЬ ${displayStr}x`;
    }

    requestAnimationFrame(frame);
  }

  // ========== РУЧНОЙ / АВТО-КЭШАУТ ==========
  function executeCashout(mult) {
    if (hasCashedOut) return;
    if (!isBetConfirmed || confirmedBetAmount <= 0) return;
    if (!isGrowing) return;

    hasCashedOut = true;
    cashoutMultiplier = Math.floor(mult * 100) / 100;

    // Звук кэшаута — яркость зависит от множителя
    sndCashout(cashoutMultiplier);

    processCashoutWinnings(cashoutMultiplier);

    btn.textContent = `✅ Забрано ${cashoutMultiplier.toFixed(2)}x`;
    btn.style.background = 'linear-gradient(45deg, #4CAF50, #2e7d32)';
    btn.disabled = true;
    btn.style.cursor = 'not-allowed';
  }

  function processCashoutWinnings(mult) {
    const betAmount = confirmedBetAmount;
    const totalPayout = betAmount * mult;
    let winAmount;

    if (isItemBet) {
      winAmount = totalPayout;
    } else {
      winAmount = totalPayout - betAmount;
    }

    updateGlobalBalance(winAmount, 'add');

    const timestamp = new Date().toLocaleTimeString('ru-RU', {
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
    const color = '#4CAF50';
    const html = `
      <span style="color: ${color}; font-weight: bold;">+${winAmount.toFixed(2)} ₽</span> 
      (Забрано на ${mult.toFixed(2)}x) 
      <span style="color: orange;">→ ${window.globalBalance.toFixed(2)} ₽</span>
      <span style="color: #888; font-size: 14px; margin-left: 10px;">${timestamp}</span>
    `;
    balanceHistory.unshift({ html, color });
    updateBalanceHistoryDisplay();
  }

  function processCrashLoss() {
    const betAmount = confirmedBetAmount;
    if (!isBetConfirmed || betAmount <= 0) return;

    let displayAmount, sign;
    if (isItemBet) {
      displayAmount = '0';
      sign = '';
    } else {
      displayAmount = betAmount.toFixed(2);
      sign = '-';
      updateGlobalBalance(betAmount, 'subtract');
    }

    const timestamp = new Date().toLocaleTimeString('ru-RU', {
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
    const color = '#f44336';
    const html = `
      <span style="color: ${color}; font-weight: bold;">${sign}${displayAmount} ₽</span> 
      (Краш на ${endMultiplier.toFixed(2)}x) 
      <span style="color: orange;">→ ${window.globalBalance.toFixed(2)} ₽</span>
      <span style="color: #888; font-size: 14px; margin-left: 10px;">${timestamp}</span>
    `;
    balanceHistory.unshift({ html, color });
    updateBalanceHistoryDisplay();
  }

  function finalizeCrashVisual() {
    if (hasCashedOut) {
      btn.textContent = `✅ Забрано ${cashoutMultiplier.toFixed(2)}x · Краш ${endMultiplier.toFixed(2)}x`;
      btn.style.background = 'linear-gradient(45deg, #4CAF50, #2e7d32)';
    } else {
      btn.textContent = `💀 Краш ${endMultiplier.toFixed(2)}x`;
      btn.style.background = 'linear-gradient(45deg, #cc2222, #8a1111)';
    }
    btn.disabled = true;

    setTimeout(() => {
      hideCrashText();
      cleanupAfterRound();
    }, 5000);
  }

  function cleanupAfterRound() {
    hideCrashText();
    multEl.textContent = '1.00';
    multEl.style.color = 'orange';
    multEl.style.textShadow = '0 0 30px rgba(255, 165, 0, 0.7)';
    isGrowing = false;
    hasCashedOut = false;
    cashoutMultiplier = 0;
    resetBetConfirmation();
    startCountdown();
  }

  // ========== ТАЙМЕР ==========
  function showTimer() {
    timerContainer.style.display = 'block';
  }

  function hideTimer() {
    timerContainer.style.display = 'none';
  }

  function startCountdown() {
    isWaitingForNextGame = true;
    remainingTime = 15;
    showTimer();
    updateTimerDisplay();
    unblockInputElements();
    resetBetConfirmation();
    updateStatus('Ожидание');
    if (countdownInterval) clearInterval(countdownInterval);
    countdownInterval = setInterval(() => {
      remainingTime--;
      updateTimerDisplay();
      if (remainingTime <= 0) {
        clearInterval(countdownInterval);
        startGame();
      }
    }, 1000);
  }

  function updateTimerDisplay() {
    if (timerText) {
      timerText.textContent = `${remainingTime} секунд`;
      if (remainingTime <= 5) {
        timerText.style.color = '#ff4444';
        timerText.style.animation = 'pulse 0.5s infinite';
        if (remainingTime > 0) sndTimerTick();
      } else {
        timerText.style.color = 'orange';
        timerText.style.animation = 'none';
      }
    }
  }

  function startGame() {
    isWaitingForNextGame = false;
    hideTimer();
    updateStatus('Идёт игра');

    // Аудио-контекст разогревается здесь, если ещё не был создан
    getAudioCtx();
    sndGameStart();

    if (isBetConfirmed && isItemBet && selectedInventoryItem) {
      if (window.InventoryManager) {
        const removed = window.InventoryManager.removeItem(selectedInventoryItem.id);
        if (removed) {
          console.log('Предмет удален для ставки:', selectedInventoryItem.name);
          selectedInventoryItem = null;
          updateInventoryDisplay();
          updateCurrentBetDisplay();
        } else {
          console.warn('Не удалось удалить предмет, отмена ставки');
          isBetConfirmed = false;
          isItemBet = false;
          resetBetConfirmation();
          startCountdown();
          return;
        }
      } else {
        console.warn('InventoryManager не найден, отмена ставки');
        isBetConfirmed = false;
        isItemBet = false;
        resetBetConfirmation();
        startCountdown();
        return;
      }
    }

    animateMul(1.00, chance());
  }

  function generateInitialHistory() {
    for (let i = 0; i < 10; i++) {
      historyMuls.push(chance());
    }
    updateHistoryDisplay();
  }

  function onMainButtonClick() {
    if (isGrowing && isBetConfirmed && !hasCashedOut) {
      executeCashout(currentMultiplier);
    } else if (isWaitingForNextGame && !isBetConfirmed) {
      confirmBet();
    }
  }

  // ========== ИНИЦИАЛИЗАЦИЯ ==========
  document.addEventListener('DOMContentLoaded', function () {
    generateInitialHistory();
    btn.addEventListener('click', onMainButtonClick);

    // Инициализируем аудио-контекст на первом пользовательском клике
    const ensureAudioReady = () => { getAudioCtx(); };
    document.addEventListener('click', ensureAudioReady, { once: true });
    document.addEventListener('touchstart', ensureAudioReady, { once: true });

    initSoundToggle();

    const style = document.createElement('style');
    style.textContent = `
      @keyframes pulse {
        0% { opacity: 1; transform: scale(1); }
        50% { opacity: 0.7; transform: scale(1.05); }
        100% { opacity: 1; transform: scale(1); }
      }
      #x-block { transition: all 0.3s; }
      .crash-active { color: #ff3333 !important; text-shadow: 0 0 20px rgba(255, 51, 51, 0.8) !important; }
      #startBtn { transition: all 0.3s; }
      #startBtn:hover { transform: scale(1.05); }
    `;
    document.head.appendChild(style);

    if (betMultiplierInput) {
      betMultiplierInput.placeholder = 'Автостоп (опц.)';
    }

    setTimeout(() => {
      startCountdown();
    }, 1000);

    updateInventoryDisplay();
    updateCurrentBetDisplay();
    betAmountInput.addEventListener('input', updateCurrentBetDisplay);

    setInterval(() => {
      updateInventoryDisplay();
      const displayedBalance = parseFloat(balanceEl.textContent);
      if (!isNaN(displayedBalance) && displayedBalance !== window.globalBalance) {
        window.globalBalance = displayedBalance;
      }
    }, 2000);

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        updateInventoryDisplay();
        updateCurrentBetDisplay();
      }
    });
  });
})();
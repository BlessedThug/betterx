(function () {
    // ============ КОНСТАНТЫ ============
    const SYMBOLS = ['🍎', '🍊', '🍋', '🍌', '🍉', '🍇', '🍓', '🍒'];
    const MULTIPLIERS = [2, 4, 8, 16, 20, 24, 28, 32];
    const CARD_FLIP_DELAY = 900;
    const TOTAL_PAIRS = 8;
    const TOTAL_ATTEMPTS = 3;

    // ============ DOM ============
    const boardEl = document.getElementById('memory-board');
    const startBtn = document.getElementById('memory-start-btn');
    const cashoutBtn = document.getElementById('memory-cashout-btn');
    const continueBtn = document.getElementById('memory-continue-btn');
    const decisionEl = document.getElementById('memory-decision');
    const decisionTitleEl = document.getElementById('memory-decision-title');
    const decisionTextEl = document.getElementById('memory-decision-text');
    const statusEl = document.getElementById('memory-status');
    const betAmountInput = document.getElementById('bet-amount');
    const inventoryListEl = document.getElementById('inventory-list');
    const currentBetAmountEl = document.getElementById('current-bet-amount');
    const currentBetItemEl = document.getElementById('current-bet-item');
    const pairsCountEl = document.getElementById('memory-pairs-count');
    const attemptsEl = document.getElementById('memory-attempts');
    const currentMultEl = document.getElementById('memory-current-mult');
    const currentWinEl = document.getElementById('memory-current-win');
    const ladderEl = document.getElementById('memory-ladder');
    const historyListEl = document.getElementById('history-list');
    const balanceEl = document.getElementById('bal-header');

    // ============ ЗВУКОВОЙ ДВИЖОК (Web Audio API) ============
    let audioCtx = null;
    let memMuted = false;
    let memSoundInitialized = false;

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
        if (memMuted) return;
        const ac = getAudioCtx();
        if (!ac) return;
        const { freq = 440, freqEnd = null, type = 'sine',
                duration = 0.2, gain = 0.15, delay = 0, attack = 0.005 } = opts;
        const now = ac.currentTime + delay;
        const osc = ac.createOscillator();
        const g = ac.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        if (freqEnd !== null) {
            osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), now + duration);
        }
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(gain, now + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        osc.connect(g).connect(ac.destination);
        osc.start(now);
        osc.stop(now + duration + 0.03);
    }

    function noise(opts) {
        if (memMuted) return;
        const ac = getAudioCtx();
        if (!ac) return;
        const { duration = 0.15, gain = 0.12, delay = 0,
                filterFreq = 2500, filterQ = 1.2, type = 'bandpass' } = opts;
        const now = ac.currentTime + delay;
        const len = Math.floor(ac.sampleRate * duration);
        const buf = ac.createBuffer(1, len, ac.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        const src = ac.createBufferSource();
        src.buffer = buf;
        const filter = ac.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = filterFreq;
        filter.Q.value = filterQ;
        const g = ac.createGain();
        g.gain.setValueAtTime(gain, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        src.connect(filter).connect(g).connect(ac.destination);
        src.start(now);
        src.stop(now + duration + 0.03);
    }

    // ============ ТЕМАТИЧЕСКИЕ ЗВУКИ MEMORY ============

    // Переворот карты — лёгкий шелест + «щёлк»
    function sndCardFlip() {
        noise({ duration: 0.08, gain: 0.06, filterFreq: 3200, filterQ: 1.2 });
        noise({ duration: 0.045, gain: 0.045, filterFreq: 5200, filterQ: 2, delay: 0.06 });
        tone({ freq: 660, freqEnd: 440, type: 'triangle', duration: 0.06, gain: 0.03, delay: 0.05 });
    }

    // Совпадение — тёплый звон + мажорный аккорд
    function sndMatch(pairsFound) {
        // Восходящий аккорд, чем больше пар — тем выше
        const baseNotes = [
            [523.25, 659.25, 783.99],       // C5-E5-G5
            [587.33, 739.99, 880.00],       // D5-F#5-A5
            [659.25, 830.61, 987.77],       // E5-G#5-B5
            [698.46, 880.00, 1046.5],       // F5-A5-C6
            [783.99, 987.77, 1174.66],      // G5-B5-D6
            [880.00, 1108.73, 1318.51],     // A5-C#6-E6
            [987.77, 1244.51, 1479.98],     // B5-D#6-F#6
            [1046.5, 1318.51, 1567.98]      // C6-E6-G6
        ];
        const idx = Math.min(pairsFound - 1, baseNotes.length - 1);
        const notes = baseNotes[idx];

        notes.forEach((f, i) => {
            tone({ freq: f, type: 'sine', duration: 0.22, gain: 0.075, delay: i * 0.06 });
            tone({ freq: f * 2, type: 'triangle', duration: 0.14, gain: 0.025, delay: i * 0.06 });
        });

        // Волшебное «мерцание» поверх аккорда
        for (let i = 0; i < 3; i++) {
            tone({
                freq: 2000 + Math.random() * 1000,
                type: 'sine',
                duration: 0.15,
                gain: 0.02,
                delay: 0.25 + i * 0.07
            });
        }
    }

    // Промах — мягкий нисходящий «бзз»
    function sndMismatch() {
        tone({ freq: 280, freqEnd: 180, type: 'triangle', duration: 0.22, gain: 0.07 });
        tone({ freq: 200, freqEnd: 140, type: 'sine', duration: 0.25, gain: 0.05, delay: 0.03 });
        noise({ duration: 0.14, gain: 0.03, filterFreq: 600, filterQ: 0.8, delay: 0.04 });
    }

    // Осталась последняя попытка — тревожный двойной бип
    function sndLastAttempt() {
        tone({ freq: 880, type: 'square', duration: 0.08, gain: 0.05 });
        tone({ freq: 880, type: 'square', duration: 0.08, gain: 0.05, delay: 0.14 });
        tone({ freq: 1320, type: 'sine', duration: 0.14, gain: 0.04, delay: 0.28 });
    }

    // Появление панели решения — «пауза со вздохом»
    function sndDecisionPrompt() {
        tone({ freq: 587.33, type: 'sine', duration: 0.15, gain: 0.06 });
        tone({ freq: 493.88, type: 'sine', duration: 0.2, gain: 0.06, delay: 0.13 });
        // Лёгкий «звоночек» вопроса
        tone({ freq: 1174.66, type: 'triangle', duration: 0.18, gain: 0.035, delay: 0.32 });
    }

    // Прохождение ступени лестницы (когда повышается множитель)
    function sndLadderStep(stepIndex) {
        const freqs = [523.25, 587.33, 659.25, 698.46, 783.99, 880, 987.77, 1046.5];
        const f = freqs[Math.min(stepIndex, freqs.length - 1)];
        tone({ freq: f, type: 'sine', duration: 0.11, gain: 0.05 });
        tone({ freq: f * 2, type: 'sine', duration: 0.18, gain: 0.025, delay: 0.01 });
    }

    // Кэшаут — звон монет (ярче при большем множителе)
    function sndCashout(multiplier) {
        const coinsCount = multiplier >= 16 ? 6 : multiplier >= 8 ? 5 : multiplier >= 4 ? 4 : 3;
        for (let i = 0; i < coinsCount; i++) {
            const f = 1400 + Math.random() * 600;
            tone({ freq: f, freqEnd: f * 0.6, type: 'triangle',
                   duration: 0.09, gain: 0.055, delay: i * 0.045 });
            noise({ duration: 0.025, gain: 0.025,
                    filterFreq: f * 1.8, filterQ: 3, delay: i * 0.045 });
        }

        // Мажорный аккорд для больших множителей
        if (multiplier >= 8) {
            const base = multiplier >= 24 ? 523.25 : multiplier >= 16 ? 587.33 : 659.25;
            [0, 4, 7, 12].forEach((semi, i) => {
                tone({
                    freq: base * Math.pow(2, semi / 12),
                    type: 'sine',
                    duration: 0.4,
                    gain: 0.06,
                    delay: 0.2 + i * 0.05
                });
            });
        }

        // Фанфара для максимума
        if (multiplier >= 28) {
            [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
                tone({ freq: f, type: 'triangle', duration: 0.4, gain: 0.08, delay: 0.5 + i * 0.08 });
            });
        }
    }

    // Полный проигрыш — грустный тромбон
    function sndLoss() {
        const notes = [392, 370, 349.23, 329.63];
        notes.forEach((f, i) => {
            tone({ freq: f, freqEnd: f * 0.92, type: 'sawtooth',
                   duration: 0.28, gain: 0.08, delay: i * 0.18 });
        });
        tone({ freq: 261.63, freqEnd: 246.94, type: 'sawtooth',
               duration: 0.6, gain: 0.09, delay: 0.75 });
    }

    // Клик по UI
    function sndUIClick() {
        tone({ freq: 880, type: 'triangle', duration: 0.04, gain: 0.04 });
    }

    // Старт игры — восходящая гамма
    function sndGameStart() {
        [523.25, 587.33, 659.25, 783.99, 880].forEach((f, i) => {
            tone({ freq: f, type: 'triangle', duration: 0.12, gain: 0.06, delay: i * 0.07 });
        });
    }

    function initSoundToggle() {
        if (memSoundInitialized) return;
        memSoundInitialized = true;
        const toggle = document.getElementById('memory-sound-toggle');
        if (!toggle) return;
        toggle.textContent = memMuted ? '🔇' : '🔊';
        toggle.classList.toggle('muted', memMuted);
        toggle.addEventListener('click', (e) => {
            e.stopPropagation();
            memMuted = !memMuted;
            toggle.textContent = memMuted ? '🔇' : '🔊';
            toggle.classList.toggle('muted', memMuted);
            if (!memMuted) tone({ freq: 660, type: 'sine', duration: 0.1, gain: 0.08 });
        });
    }

    // ============ СОСТОЯНИЕ ============
    let state = {
        board: [],
        firstPick: null,
        pairsFound: 0,
        attemptsLeft: TOTAL_ATTEMPTS,
        phase: 'idle',
        bet: 0,
        usedItem: null,
        revealTimer: null,
        locked: false
    };

    let selectedInventoryItem = null;

    // ============ УТИЛИТЫ ============
    function setStatus(text, cls = '') {
        statusEl.innerHTML = text;
        statusEl.className = 'memory-status ' + cls;
    }

    function updateBalanceDisplay() {
        if (balanceEl) balanceEl.textContent = (window.globalBalance || 0).toFixed(2);
    }

    function initBalance() {
        if (typeof window.globalBalance === 'undefined') {
            const saved = localStorage.getItem('userBalance');
            window.globalBalance = saved !== null && !isNaN(parseFloat(saved)) ? parseFloat(saved) : 0;
        }
        updateBalanceDisplay();
    }

    function formatMoney(n) {
        if (n >= 1000000) return (n / 1000000).toFixed(2).replace('.00', '') + 'M';
        if (n >= 1000)    return (n / 1000).toFixed(n >= 100000 ? 0 : 1).replace('.0', '') + 'k';
        return Math.round(n).toString();
    }

    // ============ ГЕНЕРАЦИЯ ДОСКИ ============
    function generateBoard() {
        const cards = [];
        for (let i = 0; i < TOTAL_PAIRS; i++) {
            cards.push({ symbol: SYMBOLS[i], revealed: false, matched: false, wrong: false });
            cards.push({ symbol: SYMBOLS[i], revealed: false, matched: false, wrong: false });
        }
        for (let i = cards.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [cards[i], cards[j]] = [cards[j], cards[i]];
        }
        return cards;
    }

    // ============ РЕНДЕР ============
    function renderBoard() {
        boardEl.innerHTML = '';
        state.board.forEach((card, idx) => {
            const el = document.createElement('div');
            el.className = 'memory-card';
            if (card.revealed || card.matched) el.classList.add('revealed');
            if (card.matched) el.classList.add('matched');
            if (card.wrong)  el.classList.add('wrong');
            if (state.locked || state.phase !== 'playing') el.classList.add('disabled');

            el.innerHTML = `
                <div class="memory-card-inner">
                    <div class="memory-card-face memory-card-back">?</div>
                    <div class="memory-card-face memory-card-front">${card.symbol}</div>
                </div>
            `;

            el.addEventListener('click', () => onCardClick(idx));
            boardEl.appendChild(el);
        });
    }

    function updateCardVisual(idx) {
        const el = boardEl.children[idx];
        if (!el) return;
        const card = state.board[idx];
        el.classList.toggle('revealed', card.revealed || card.matched);
        el.classList.toggle('matched', card.matched);
        el.classList.toggle('wrong', card.wrong);
        el.classList.toggle('disabled', state.locked || state.phase !== 'playing');
    }

    function updateAllCardsVisual() {
        state.board.forEach((_, idx) => updateCardVisual(idx));
    }

    function revealAllCards() {
        if (!state.board || state.board.length === 0) return;

        state.board.forEach(card => {
            card.revealed = true;
            card.wrong = false;
        });

        state.board.forEach((card, idx) => {
            updateCardVisual(idx);

            const el = boardEl.children[idx];
            if (!el) return;

            el.classList.toggle('missed', !card.matched);

            const inner = el.querySelector('.memory-card-inner');
            if (inner) inner.style.transitionDelay = (idx * 35) + 'ms';
        });
    }

    // ============ ЛЕСТНИЦА ============
    function renderLadder() {
        ladderEl.innerHTML = '';
        MULTIPLIERS.forEach((m, i) => {
            const el = document.createElement('div');
            el.className = 'memory-ladder-step';
            el.textContent = 'x' + m;

            if (state.pairsFound > i) {
                el.classList.add('passed');
            } else if (state.pairsFound === i && state.phase === 'decision') {
                el.classList.add('current');
            }

            ladderEl.appendChild(el);
        });
    }

    // ============ ПРОГРЕСС ============
    function updateProgress() {
        pairsCountEl.textContent = `${state.pairsFound} / ${TOTAL_PAIRS}`;

        if (attemptsEl) {
            attemptsEl.textContent = `${state.attemptsLeft} / ${TOTAL_ATTEMPTS}`;
            const low = state.attemptsLeft <= 1;
            attemptsEl.classList.toggle('danger', low);
            attemptsEl.classList.toggle('gold', !low);
        }

        if (state.pairsFound === 0) {
            currentMultEl.textContent = '—';
            currentWinEl.textContent = '0 ₽';
        } else {
            const mult = MULTIPLIERS[state.pairsFound - 1];
            currentMultEl.textContent = 'x' + mult;
            currentWinEl.textContent = formatMoney(state.bet * mult) + ' ₽';
        }

        renderLadder();
    }

    // ============ СТАВКА ============
    function updateCurrentBetDisplay() {
        const amount = parseFloat(betAmountInput.value) || 0;
        if (currentBetAmountEl) currentBetAmountEl.textContent = `${amount.toLocaleString()} ₽`;
        if (currentBetItemEl) {
            if (selectedInventoryItem) {
                currentBetItemEl.textContent = `🎒 ${selectedInventoryItem.name}`;
                currentBetItemEl.style.color = '#4CAF50';
            } else {
                currentBetItemEl.textContent = '';
            }
        }
    }

    // ============ ИНВЕНТАРЬ ============
    function updateInventoryDisplay() {
        if (!inventoryListEl) return;
        const inventory = window.InventoryManager ? window.InventoryManager.getInventory() : [];

        if (!inventory || inventory.length === 0) {
            inventoryListEl.innerHTML = '<div class="inventory-empty">🎒 Нет предметов в инвентаре</div>';
            return;
        }

        inventoryListEl.innerHTML = '';

        inventory.forEach(item => {
            const card = document.createElement('div');
            card.className = 'inventory-item-card';
            if (selectedInventoryItem && selectedInventoryItem.id === item.id) card.classList.add('selected');
            if (state.phase !== 'idle' && state.phase !== 'gameover') card.classList.add('disabled');

            let borderColor = '#888';
            if (item.tier === 'tier1') borderColor = '#3880ec';
            else if (item.tier === 'tier2') borderColor = '#7e1a7e';
            else if (item.tier === 'tier3') borderColor = '#f14df1';
            else if (item.tier === 'tier4') borderColor = '#dd3131';
            else if (item.tier === 'tier5') borderColor = '#f7f723';

            card.style.borderColor = (selectedInventoryItem && selectedInventoryItem.id === item.id) ? 'orange' : 'transparent';

            card.innerHTML = `
                <img src="${item.image}" alt="${item.name}" class="inventory-item-img" onerror="this.src='../img/logo.png'">
                <div class="inventory-item-info">
                    <div class="inventory-item-name" style="color:${borderColor};">${item.name}</div>
                    <div class="inventory-item-price">${item.price.toLocaleString()} ₽</div>
                </div>
                <div class="inventory-item-select">${selectedInventoryItem && selectedInventoryItem.id === item.id ? '✓' : '→'}</div>
            `;

            card.addEventListener('click', () => {
                if (state.phase !== 'idle' && state.phase !== 'gameover') return;
                sndUIClick();

                if (selectedInventoryItem && selectedInventoryItem.id === item.id) {
                    selectedInventoryItem = null;
                    betAmountInput.disabled = false;
                    betAmountInput.style.opacity = '1';
                } else {
                    selectedInventoryItem = item;
                    betAmountInput.disabled = true;
                    betAmountInput.style.opacity = '0.5';
                    betAmountInput.value = item.price;
                }
                updateInventoryDisplay();
                updateCurrentBetDisplay();
            });

            inventoryListEl.appendChild(card);
        });
    }

    // ============ СТАРТ ============
    function startGame() {
        if (state.phase !== 'idle' && state.phase !== 'gameover') return;

        const bet = parseFloat(betAmountInput.value);
        const balance = window.globalBalance || 0;

        if (!selectedInventoryItem && (isNaN(bet) || bet <= 0)) {
            setStatus('❌ Введите сумму ставки!', 'error');
            return;
        }

        if (!selectedInventoryItem && bet > balance) {
            setStatus(`❌ Недостаточно средств! Баланс: ${balance.toFixed(2)} ₽`, 'error');
            return;
        }

        if (selectedInventoryItem) {
            const inv = window.InventoryManager ? window.InventoryManager.getInventory() : [];
            if (!inv.some(i => i.id === selectedInventoryItem.id)) {
                setStatus('❌ Предмет больше не доступен', 'error');
                selectedInventoryItem = null;
                betAmountInput.disabled = false;
                betAmountInput.style.opacity = '1';
                updateInventoryDisplay();
                return;
            }
        }

        let betAmount;
        let usedItem = null;

        if (selectedInventoryItem) {
            betAmount = selectedInventoryItem.price;
            usedItem = selectedInventoryItem;
            window.InventoryManager.removeItem(usedItem.id);
            selectedInventoryItem = null;
            betAmountInput.disabled = false;
            betAmountInput.style.opacity = '1';
            updateInventoryDisplay();
        } else {
            betAmount = bet;
            window.globalBalance -= betAmount;
            updateBalanceDisplay();
        }

        state.bet = betAmount;
        state.usedItem = usedItem;
        state.pairsFound = 0;
        state.attemptsLeft = TOTAL_ATTEMPTS;
        state.firstPick = null;
        state.board = generateBoard();
        state.phase = 'playing';
        state.locked = false;

        startBtn.disabled = true;
        startBtn.textContent = '🎯 ИГРА ИДЁТ...';
        setStatus(`🎯 Найдите пару! Всего попыток: ${TOTAL_ATTEMPTS}.`);
        hideDecision();
        renderBoard();
        updateProgress();
        updateCurrentBetDisplay();

        // Разогрев аудио + звук старта
        getAudioCtx();
        sndGameStart();

        if (window.forceSaveBalance) window.forceSaveBalance();
    }

    // ============ КЛИК ПО КАРТЕ ============
    function onCardClick(idx) {
        if (state.phase !== 'playing') return;
        if (state.locked) return;

        const card = state.board[idx];
        if (card.matched) return;
        if (card.revealed) return;

        if (state.firstPick === null) {
            card.revealed = true;
            state.firstPick = idx;
            updateCardVisual(idx);
            sndCardFlip();
            setStatus(`🤔 Ищите пару... (попыток: ${state.attemptsLeft})`);
            return;
        }

        card.revealed = true;
        updateCardVisual(idx);
        sndCardFlip();

        const first = state.board[state.firstPick];
        const second = card;
        const firstIdx = state.firstPick;

        if (first.symbol === second.symbol) {
            // ✅ MATCH
            state.locked = true;
            setTimeout(() => {
                first.matched = true;
                second.matched = true;
                state.pairsFound++;
                state.firstPick = null;
                state.locked = false;

                updateCardVisual(state.board.indexOf(first));
                updateCardVisual(state.board.indexOf(second));
                updateProgress();

                // Звук совпадения — восходящий по уровню пар
                sndMatch(state.pairsFound);
                sndLadderStep(state.pairsFound - 1);

                if (state.pairsFound === TOTAL_PAIRS) {
                    setTimeout(() => cashout(true), 400);
                } else {
                    state.phase = 'decision';
                    setTimeout(() => {
                        showDecision();
                        sndDecisionPrompt();
                    }, 200);
                }
            }, 350);
        } else {
            // ❌ MISMATCH
            state.locked = true;
            state.attemptsLeft--;
            updateProgress();

            first.wrong = true;
            second.wrong = true;
            updateCardVisual(firstIdx);
            updateCardVisual(idx);

            sndMismatch();

            // Если осталась последняя попытка — тревожный сигнал
            if (state.attemptsLeft === 1 && state.attemptsLeft > 0) {
                setTimeout(sndLastAttempt, 350);
            }

            if (state.attemptsLeft <= 0) {
                setStatus(`💀 Попытки кончились! Все ${TOTAL_ATTEMPTS} использованы.`, 'error');
                state.phase = 'resolving';
                state.revealTimer = setTimeout(() => {
                    first.wrong = false;
                    second.wrong = false;
                    first.revealed = false;
                    second.revealed = false;
                    updateCardVisual(firstIdx);
                    updateCardVisual(idx);
                    state.firstPick = null;
                    loseGame();
                }, CARD_FLIP_DELAY);
            } else {
                setStatus(`❌ Не пара! Осталось попыток: ${state.attemptsLeft}.`, 'error');
                state.phase = 'resolving';
                state.revealTimer = setTimeout(() => {
                    first.wrong = false;
                    second.wrong = false;
                    first.revealed = false;
                    second.revealed = false;
                    updateCardVisual(firstIdx);
                    updateCardVisual(idx);
                    state.firstPick = null;
                    state.locked = false;
                    state.phase = 'playing';
                    updateAllCardsVisual();
                    setStatus(`🎯 Попробуйте снова! Попыток: ${state.attemptsLeft}.`);
                }, CARD_FLIP_DELAY);
            }
        }
    }

    // ============ РЕШЕНИЕ ============
    function showDecision() {
        const mult = MULTIPLIERS[state.pairsFound - 1];
        const nextMult = MULTIPLIERS[state.pairsFound];
        const win = state.bet * mult;

        decisionTitleEl.textContent = `🎉 ПАРА НАЙДЕНА!`;
        decisionTextEl.innerHTML = `
            Множитель <b style="color:#ffb400;">x${mult}</b> · К выплате <b style="color:#4CAF50;">${formatMoney(win)} ₽</b>
            <div style="font-size:13px;color:#888;margin-top:8px;">
                Осталось попыток: <b style="color:${state.attemptsLeft <= 1 ? '#ff5555' : '#ffb400'};">${state.attemptsLeft}</b>
                · Следующая пара → x${nextMult}
            </div>
        `;

        cashoutBtn.textContent = `💰 ЗАБРАТЬ ${formatMoney(win)} ₽`;
        continueBtn.textContent = `➡ ПРОДОЛЖИТЬ → x${nextMult}`;
        continueBtn.style.display = '';

        decisionEl.classList.add('active');
        updateProgress();
    }

    function hideDecision() {
        decisionEl.classList.remove('active');
    }

    // ============ ЗАБРАТЬ ============
    function cashout(auto = false) {
        if (state.phase !== 'decision' && !auto) return;
        if (state.pairsFound === 0) return;

        const mult = MULTIPLIERS[state.pairsFound - 1];
        const winAmount = state.bet * mult;
        const profit = winAmount - state.bet;

        window.globalBalance += winAmount;
        updateBalanceDisplay();

        setStatus(`🎉 ВЫИГРЫШ! x${mult} · +${formatMoney(profit)} ₽ · Карты раскрыты`, 'success');

        addBalanceHistory(
            state.usedItem ? winAmount : profit,
            `Memory (${state.pairsFound} пар, x${mult})`
        );

        addToHistory(state.pairsFound, profit, true, mult);

        // Звук кэшаута в зависимости от множителя
        sndCashout(mult);

        if (state.pairsFound >= 3) triggerWinEffect();

        state.phase = 'gameover';
        state.locked = true;
        hideDecision();
        revealAllCards();
        resetButtons();

        if (window.forceSaveBalance) window.forceSaveBalance();
    }

    // ============ ПРОИГРЫШ ============
    function loseGame() {
        state.phase = 'gameover';
        state.locked = true;

        setStatus(`💀 ПРОИГРЫШ! Ставка ${state.bet.toLocaleString()} ₽ сгорела. Карты раскрыты — смотрите, где что было.`, 'error');

        // Печальный тромбон с задержкой, чтобы не наложиться на финальный mismatch
        setTimeout(sndLoss, 300);

        setTimeout(revealAllCards, 300);

        addBalanceHistory(-state.bet, `Memory (промах на ${state.pairsFound + 1}-й паре)`);
        addToHistory(state.pairsFound, -state.bet, false, 0);

        resetButtons();

        if (window.forceSaveBalance) window.forceSaveBalance();
    }

    function resetButtons() {
        startBtn.disabled = false;
        startBtn.textContent = '🎴 НАЧАТЬ ЗАНОВО';
    }

    // ============ ПРОДОЛЖИТЬ ============
    function continueGame() {
        if (state.phase !== 'decision') return;
        sndUIClick();
        hideDecision();
        state.phase = 'playing';
        state.locked = false;
        updateAllCardsVisual();
        updateProgress();
        setStatus(`🎯 Найдите пару #${state.pairsFound + 1}! Попыток: ${state.attemptsLeft}.`);
    }

    // ============ ЭФФЕКТЫ ============
    function triggerWinEffect() {
        for (let i = 0; i < 60; i++) createConfetti();
    }

    function createConfetti() {
        const c = document.createElement('div');
        c.style.cssText = `
            position: fixed;
            width: 10px;
            height: 10px;
            background: hsl(${Math.random() * 360}, 100%, 55%);
            left: ${Math.random() * window.innerWidth}px;
            top: -10px;
            pointer-events: none;
            z-index: 9999;
            border-radius: 2px;
            animation: confettiFallMem ${Math.random() * 2 + 1}s linear forwards;
        `;
        document.body.appendChild(c);
        setTimeout(() => { if (c.parentNode) c.remove(); }, 3000);
    }

    function addConfettiAnimation() {
        if (!document.getElementById('confetti-style-memory')) {
            const style = document.createElement('style');
            style.id = 'confetti-style-memory';
            style.textContent = `
                @keyframes confettiFallMem {
                    0%   { transform: translateY(0) rotate(0deg); opacity: 1; }
                    100% { transform: translateY(100vh) rotate(720deg); opacity: 0; }
                }
            `;
            document.head.appendChild(style);
        }
    }

    // ============ ИСТОРИЯ ============
    function addBalanceHistory(amount, description) {
        const container = document.getElementById('hb');
        if (!container) return;
        const item = document.createElement('div');
        item.className = 'hb';
        const timestamp = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        const sign = amount >= 0 ? '+' : '';
        const color = amount >= 0 ? '#4CAF50' : '#f44336';
        item.innerHTML = `
            <span style="color:${color};font-weight:bold;">${sign}${Math.abs(amount).toFixed(2)} ₽</span>
            (${description})
            <span style="color:orange;">→ ${(window.globalBalance || 0).toFixed(2)} ₽</span>
            <span style="color:#888;font-size:12px;margin-left:8px;">${timestamp}</span>
        `;
        item.style.borderLeftColor = color;
        container.insertBefore(item, container.firstChild);
        while (container.children.length > 20) container.removeChild(container.lastChild);
    }

    function addToHistory(pairs, profit, won, mult) {
        if (!historyListEl) return;
        const item = document.createElement('div');
        item.className = 'history-item';
        if (won) {
            item.classList.add(profit >= state.bet * 10 ? 'history-big-win' : 'history-win');
            const sign = profit >= 0 ? '+' : '';
            item.innerHTML = `🎴 ${pairs} пар · x${mult} · ${sign}${formatMoney(profit)}₽`;
        } else {
            item.classList.add('history-lose');
            item.innerHTML = `💀 ${pairs} пар · ${formatMoney(profit)}₽`;
        }
        historyListEl.insertBefore(item, historyListEl.firstChild);
        while (historyListEl.children.length > 12) {
            historyListEl.removeChild(historyListEl.lastChild);
        }
    }

    // ============ ИНИЦИАЛИЗАЦИЯ ============
    function init() {
        addConfettiAnimation();
        initBalance();
        updateInventoryDisplay();
        updateCurrentBetDisplay();
        renderLadder();
        updateProgress();

        // Кнопка звука + разогрев аудио
        initSoundToggle();
        const ensureAudioReady = () => getAudioCtx();
        document.addEventListener('click', ensureAudioReady, { once: true });
        document.addEventListener('touchstart', ensureAudioReady, { once: true });

        state.board = [];
        renderBoard();

        startBtn.addEventListener('click', startGame);
        cashoutBtn.addEventListener('click', () => cashout(false));
        continueBtn.addEventListener('click', continueGame);

        document.querySelectorAll('.quick-bet').forEach(btn => {
            btn.addEventListener('click', () => {
                if (state.phase !== 'idle' && state.phase !== 'gameover') return;
                sndUIClick();
                if (selectedInventoryItem) {
                    selectedInventoryItem = null;
                    updateInventoryDisplay();
                    betAmountInput.disabled = false;
                    betAmountInput.style.opacity = '1';
                }
                betAmountInput.value = btn.dataset.amount;
                updateCurrentBetDisplay();
            });
        });

        betAmountInput.addEventListener('input', updateCurrentBetDisplay);

        setInterval(() => {
            if (balanceEl) {
                const shown = parseFloat(balanceEl.textContent);
                if (!isNaN(shown) && shown !== window.globalBalance) {
                    window.globalBalance = shown;
                }
            }
            updateInventoryDisplay();
        }, 1500);

        if (window.InventoryManager) {
            const origAdd = window.InventoryManager.addItem;
            window.InventoryManager.addItem = function (...args) {
                const r = origAdd.apply(this, args);
                updateInventoryDisplay();
                return r;
            };
        }

        console.log('Memory: 3 попытки на всю игру. Множители x4..x32.');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
(function () {
    // DOM элементы
    const canvas = document.getElementById('wheelCanvas');
    const ctx = canvas.getContext('2d');
    const spinBtn = document.getElementById('spin-btn');
    const betAmountInput = document.getElementById('bet-amount');
    const resultText = document.getElementById('result-text');
    const historyList = document.getElementById('history-list');
    const balanceEl = document.getElementById('bal-header');
    const inventoryListEl = document.getElementById('inventory-list');

    // ============ ЗВУКОВОЙ ДВИЖОК (Web Audio API) ============
    let audioCtx = null;
    let wheelMuted = false;
    let wheelSoundInitialized = false;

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
        if (wheelMuted) return;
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
        if (wheelMuted) return;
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

    // ============ ЗВУКИ КОЛЕСА ============

    // Старт: механический «вжух» + нарастающий рычаг
    function sndSpinStart() {
        // Рычаг
        noise({ duration: 0.14, gain: 0.06, filterFreq: 1800, filterQ: 1 });
        tone({ freq: 140, freqEnd: 320, type: 'sawtooth', duration: 0.28, gain: 0.05, delay: 0.05 });
        // Взлёт колеса
        tone({ freq: 380, freqEnd: 1200, type: 'triangle', duration: 0.5, gain: 0.04, delay: 0.15 });
        noise({ duration: 0.35, gain: 0.05, filterFreq: 3000, filterQ: 0.7, delay: 0.1 });
    }

    // Тик защёлки — когда граница сегмента проходит под указателем
    function sndWheelTick(intensity = 1) {
        const f = 2400 + Math.random() * 400;
        noise({ duration: 0.014, gain: 0.045 * intensity, filterFreq: f, filterQ: 4 });
        tone({ freq: f * 0.5, freqEnd: f * 0.35, type: 'triangle',
               duration: 0.03, gain: 0.03 * intensity });
    }

    // Малый выигрыш (1.5x)
    function sndWinSmall() {
        [523.25, 659.25, 783.99].forEach((f, i) => {
            tone({ freq: f, type: 'triangle', duration: 0.17, gain: 0.08, delay: i * 0.09 });
        });
    }

    // Средний выигрыш (2x)
    function sndWinMedium() {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
            tone({ freq: f, type: 'triangle', duration: 0.2, gain: 0.08, delay: i * 0.09 });
        });
        [523.25, 659.25, 783.99].forEach(f => {
            tone({ freq: f, type: 'sine', duration: 0.5, gain: 0.07, delay: 0.42 });
        });
    }

    // Большой выигрыш (5x) — фанфара + монетки
    function sndBigWin() {
        const seq = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
        seq.forEach((f, i) => {
            tone({ freq: f, type: 'triangle', duration: 0.22, gain: 0.09, delay: i * 0.09 });
        });
        [523.25, 659.25, 783.99, 1046.5].forEach(f => {
            tone({ freq: f, type: 'sine', duration: 0.7, gain: 0.08, delay: 0.6 });
        });
        for (let i = 0; i < 5; i++) setTimeout(sndCoinDrop, 200 + i * 80);
    }

    // Джекпот (10x) — грандиозная фанфара
    function sndJackpot() {
        const seq = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568];
        seq.forEach((f, i) => {
            tone({ freq: f, type: 'triangle', duration: 0.26, gain: 0.10, delay: i * 0.09 });
            tone({ freq: f * 2, type: 'sine', duration: 0.18, gain: 0.04, delay: i * 0.09 });
        });
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach(f => {
            tone({ freq: f, type: 'sine', duration: 0.9, gain: 0.085, delay: 0.62 });
        });
        for (let i = 0; i < 12; i++) setTimeout(sndCoinDrop, 120 + i * 70);
    }

    function sndCoinDrop() {
        const f = 1800 + Math.random() * 800;
        tone({ freq: f, freqEnd: f * 0.6, type: 'triangle', duration: 0.06, gain: 0.045 });
        noise({ duration: 0.02, gain: 0.02, filterFreq: f * 1.5, filterQ: 4 });
    }

    // Проигрыш (0x) — грустный тромбон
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

    // Победный звук по множителю
    function playResultSound(multiplier) {
        if (multiplier === 0) { sndLoss(); return; }
        if (multiplier >= 10) { sndJackpot(); return; }
        if (multiplier >= 5)  { sndBigWin(); return; }
        if (multiplier >= 2)  { sndWinMedium(); return; }
        sndWinSmall();
    }

    function initSoundToggle() {
        if (wheelSoundInitialized) return;
        wheelSoundInitialized = true;
        const toggle = document.getElementById('wheel-sound-toggle');
        if (!toggle) return;
        toggle.textContent = wheelMuted ? '🔇' : '🔊';
        toggle.classList.toggle('muted', wheelMuted);
        toggle.addEventListener('click', (e) => {
            e.stopPropagation();
            wheelMuted = !wheelMuted;
            toggle.textContent = wheelMuted ? '🔇' : '🔊';
            toggle.classList.toggle('muted', wheelMuted);
            if (!wheelMuted) tone({ freq: 660, type: 'sine', duration: 0.1, gain: 0.08 });
        });
    }

    // ============ НАСТРОЙКИ КОЛЕСА ============
    let segments = [];
    let currentAngle = 0;
    let spinning = false;
    let animationId = null;
    let spinStartTime = 0;
    let spinDuration = 3000;
    let spinStartAngle = 0;
    let spinTargetRotation = 0;
    let selectedInventoryItem = null;
    let currentBetDisplay = null;

    // Отслеживание тиков защёлки
    let lastPointerSegmentIdx = -1;
    let lastTickTime = 0;

    function toggleBetInputs(disabled) {
        if (betAmountInput) {
            betAmountInput.disabled = disabled;
            betAmountInput.style.opacity = disabled ? '0.5' : '1';
            betAmountInput.style.cursor = disabled ? 'not-allowed' : 'text';
        }

        const quickBetBtns = document.querySelectorAll('.quick-bet');
        quickBetBtns.forEach(btn => {
            btn.disabled = disabled;
            btn.style.opacity = disabled ? '0.5' : '1';
            btn.style.cursor = disabled ? 'not-allowed' : 'pointer';
        });

        if (!selectedInventoryItem) {
            const inventoryItems = document.querySelectorAll('.inventory-item-card');
            inventoryItems.forEach(item => {
                if (disabled) {
                    item.classList.add('disabled');
                } else {
                    item.classList.remove('disabled');
                }
            });
        }
    }

    function createCurrentBetDisplay() {
        const gameArea = document.querySelector('.wheel-game-area');
        const wheelWrapper = document.querySelector('.wheel-wrapper');

        if (gameArea && !document.querySelector('.current-bet-display')) {
            const display = document.createElement('div');
            display.className = 'current-bet-display';
            display.innerHTML = `
                <div class="label">ТЕКУЩАЯ СТАВКА</div>
                <div class="amount" id="current-bet-amount">0 ₽</div>
                <div class="item-name" id="current-bet-item"></div>
            `;
            gameArea.insertBefore(display, wheelWrapper);
            currentBetDisplay = display;
        }
    }

    function updateCurrentBetDisplay() {
        if (!currentBetDisplay) createCurrentBetDisplay();

        const amount = parseFloat(betAmountInput.value) || 0;
        const amountEl = document.getElementById('current-bet-amount');
        const itemEl = document.getElementById('current-bet-item');

        if (amountEl) {
            amountEl.textContent = `${amount.toLocaleString()} ₽`;
        }

        if (itemEl) {
            if (selectedInventoryItem) {
                itemEl.textContent = `🎒 ${selectedInventoryItem.name}`;
                itemEl.style.color = '#4CAF50';
            } else {
                itemEl.textContent = '';
            }
        }
    }

    const wheelSegments = [
        { label: '0x', value: 0, color: '#f44336', textColor: '#fff', chance: 11},
        { label: '1.5x', value: 1.5, color: '#2196F3', textColor: '#fff', chance: 10},
        { label: '2x', value: 2, color: '#4CAF50', textColor: '#fff', chance: 5 },
        { label: '0x', value: 0, color: '#f44336', textColor: '#fff', chance: 11},
        { label: '5x', value: 5, color: '#9C27B0', textColor: '#fff', chance: 2 },
        { label: '1.5x', value: 1.5, color: '#2196F3', textColor: '#fff', chance: 10},
        { label: '0x', value: 0, color: '#f44336', textColor: '#fff', chance: 10},
        { label: '2x', value: 2, color: '#4CAF50', textColor: '#fff', chance: 5 },
        { label: '1.5x', value: 1.5, color: '#2196F3', textColor: '#fff', chance: 10},
        { label: '0x', value: 0, color: '#f44336', textColor: '#fff', chance: 11},
        { label: '5x', value: 5, color: '#9C27B0', textColor: '#fff', chance: 2 },
        { label: '10x', value: 10, color: '#FF9800', textColor: '#1a1a1a', chance: 2 },
        { label: '0x', value: 0, color: '#f44336', textColor: '#fff', chance: 11},
    ];

    function generateSegments() {
        segments = [];
        let currentPercent = 0;

        wheelSegments.forEach((segment) => {
            segments.push({
                ...segment,
                percent: segment.chance,
                startPercent: currentPercent,
                endPercent: currentPercent + segment.chance
            });
            currentPercent += segment.chance;
        });

        for (let i = segments.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [segments[i], segments[j]] = [segments[j], segments[i]];
        }
    }

    function drawWheel() {
        if (!canvas || !ctx) return;

        const size = canvas.width;
        const centerX = size / 2;
        const centerY = size / 2;
        const radius = size / 2 - 10;

        const angleStep = (Math.PI * 2) / 100;

        ctx.clearRect(0, 0, size, size);

        let currentAnglePos = currentAngle;

        for (let i = 0; i < segments.length; i++) {
            const segment = segments[i];
            const startAngle = currentAnglePos;
            const endAngle = startAngle + (segment.chance * angleStep);

            ctx.beginPath();
            ctx.moveTo(centerX, centerY);
            ctx.arc(centerX, centerY, radius, startAngle, endAngle);
            ctx.closePath();

            let bgColor;
            switch (segment.value) {
                case 0:   bgColor = '#2a1a1a'; break;
                case 1.5: bgColor = '#1a2a3a'; break;
                case 2:   bgColor = '#1a2a1a'; break;
                case 5:   bgColor = '#2a1a3a'; break;
                case 10:  bgColor = '#3a2a1a'; break;
                default:  bgColor = '#1a1a2a';
            }

            const gradient = ctx.createLinearGradient(
                centerX + Math.cos(startAngle) * radius * 0.3,
                centerY + Math.sin(startAngle) * radius * 0.3,
                centerX + Math.cos(endAngle) * radius * 0.7,
                centerY + Math.sin(endAngle) * radius * 0.7
            );
            gradient.addColorStop(0, bgColor);
            gradient.addColorStop(1, adjustColor(bgColor, 15));
            ctx.fillStyle = gradient;
            ctx.fill();

            ctx.strokeStyle = 'rgba(255, 165, 0, 0.3)';
            ctx.lineWidth = 1.5;
            ctx.stroke();

            ctx.save();
            ctx.translate(centerX, centerY);
            const midAngle = startAngle + (segment.chance * angleStep) / 2;
            ctx.rotate(midAngle);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';

            const fontSize = Math.max(18, Math.min(34, radius * 0.16));
            ctx.font = `bold ${fontSize}px "Noto Sans"`;

            let textColor;
            switch (segment.value) {
                case 0:   textColor = '#ff6666'; break;
                case 1.5: textColor = '#66b3ff'; break;
                case 2:   textColor = '#66ff66'; break;
                case 5:   textColor = '#cc66ff'; break;
                case 10:  textColor = '#ffcc66'; break;
                default:  textColor = '#ffffff';
            }

            ctx.fillStyle = textColor;
            ctx.shadowBlur = 8;
            ctx.shadowColor = textColor;
            ctx.shadowOffsetX = 0;
            ctx.shadowOffsetY = 0;

            const textRadius = radius * 0.65;
            ctx.fillText(segment.label, textRadius, 8);

            ctx.restore();

            currentAnglePos = endAngle;
        }

        ctx.beginPath();
        ctx.arc(centerX, centerY, radius * 0.12, 0, Math.PI * 2);
        ctx.fillStyle = '#0a0a0f';
        ctx.fill();
        ctx.strokeStyle = '#ffb400';
        ctx.lineWidth = size > 400 ? 3 : 2;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(centerX, centerY, radius * 0.06, 0, Math.PI * 2);
        ctx.fillStyle = '#ffb400';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(centerX, centerY, radius * 0.2, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255, 180, 0, 0.2)';
        ctx.lineWidth = 1;
        ctx.stroke();
    }

    function adjustColor(color, percent) {
        const num = parseInt(color.slice(1), 16);
        const r = Math.min(255, ((num >> 16) & 0xFF) + percent);
        const g = Math.min(255, ((num >> 8) & 0xFF) + percent);
        const b = Math.min(255, (num & 0xFF) + percent);
        return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
    }

    // Индекс сегмента под указателем (для тиков защёлки)
    function getPointerSegmentIdx() {
        const pointerAngle = -Math.PI / 2;
        let rawAngle = (pointerAngle - currentAngle) % (Math.PI * 2);
        if (rawAngle < 0) rawAngle += Math.PI * 2;

        const percent = (rawAngle / (Math.PI * 2)) * 100;

        let accumulatedPercent = 0;
        for (let i = 0; i < segments.length; i++) {
            const segStart = accumulatedPercent;
            const segEnd = accumulatedPercent + segments[i].chance;
            if (percent >= segStart && percent < segEnd) return i;
            accumulatedPercent += segments[i].chance;
        }
        return 0;
    }

    function animateSpin(timestamp) {
        if (!spinning) return;

        const elapsed = timestamp - spinStartTime;
        let progress = Math.min(1, elapsed / spinDuration);

        const easeOut = (t) => 1 - Math.pow(1 - t, 4);
        const easedProgress = easeOut(progress);

        const totalRotation = spinTargetRotation * easedProgress;
        currentAngle = spinStartAngle + totalRotation;

        drawWheel();

        // ===== ТИК ЗАЩЁЛКИ =====
        // Каждый раз, когда граница сегмента проходит под указателем,
        // воспроизводим тик. Ограничиваем до 32 мс между тиками,
        // чтобы на высокой скорости они сливались в «бррр»,
        // а на низкой — звучали отчётливо.
        const idx = getPointerSegmentIdx();
        if (idx !== lastPointerSegmentIdx) {
            const now = performance.now();
            if (now - lastTickTime >= 32) {
                // Громкость растёт по мере замедления (в конце отчётливые тики)
                const intensity = 0.55 + progress * 0.55;
                sndWheelTick(intensity);
                lastTickTime = now;
            }
            lastPointerSegmentIdx = idx;
        }

        if (progress < 1) {
            animationId = requestAnimationFrame(animateSpin);
        } else {
            spinning = false;
            spinBtn.disabled = false;
            spinBtn.textContent = 'КРУТИТЬ КОЛЕСО';

            toggleBetInputs(false);

            const winningSegment = getCurrentSegment();
            processResult(winningSegment);
        }
    }

    function getCurrentSegment() {
        const pointerAngle = -Math.PI / 2;
        let rawAngle = (pointerAngle - currentAngle) % (Math.PI * 2);
        if (rawAngle < 0) rawAngle += Math.PI * 2;

        const percent = (rawAngle / (Math.PI * 2)) * 100;

        let accumulatedPercent = 0;
        for (const segment of segments) {
            const segmentStart = accumulatedPercent;
            const segmentEnd = accumulatedPercent + segment.chance;
            if (percent >= segmentStart && percent < segmentEnd) {
                return segment;
            }
            accumulatedPercent += segment.chance;
        }

        return segments[0];
    }

    async function processResult(segment) {
        let betAmount = parseFloat(betAmountInput.value);
        const currentBalance = window.globalBalance || 0;

        if (isNaN(betAmount) || betAmount <= 0) {
            resultText.innerHTML = '❌ Введите корректную сумму ставки!';
            resultText.className = 'result-lose';
            return;
        }

        let actualBetAmount = betAmount;
        let usedInventoryItem = null;

        if (selectedInventoryItem) {
            actualBetAmount = selectedInventoryItem.price;
            usedInventoryItem = selectedInventoryItem;
        } else {
            if (betAmount > currentBalance) {
                resultText.innerHTML = `❌ Недостаточно средств! Баланс: ${currentBalance.toFixed(2)} ₽`;
                resultText.className = 'result-lose';
                return;
            }
        }

        if (usedInventoryItem) {
            if (window.InventoryManager) {
                const removed = window.InventoryManager.removeItem(usedInventoryItem.id);
                if (!removed) {
                    resultText.innerHTML = '❌ Ошибка: предмет не найден в инвентаре!';
                    resultText.className = 'result-lose';
                    return;
                }
            }
            selectedInventoryItem = null;
            betAmountInput.disabled = false;
            betAmountInput.style.opacity = '1';
            updateInventoryDisplay();
            updateCurrentBetDisplay();
        } else {
            window.globalBalance -= betAmount;
            updateBalanceDisplay();
        }

        const multiplier = segment.value;
        let winAmount = 0;
        let resultMessage = '';
        let resultClass = '';

        if (multiplier === 0) {
            winAmount = 0;
            resultMessage = `💀 ПРОИГРЫШ! ${segment.label}\nСтавка: ${actualBetAmount.toLocaleString()} ₽ сгорела.`;
            resultClass = 'result-lose';
            addBalanceHistory(-actualBetAmount, `Проигрыш в Wheel (${segment.label})`);
        } else {
            winAmount = actualBetAmount * multiplier;
            window.globalBalance += winAmount;

            const profit = winAmount - actualBetAmount;
            resultMessage = `🎉 ПОБЕДА! ${segment.label}\nВыигрыш: ${winAmount.toLocaleString()} ₽ (+${profit.toLocaleString()} ₽)`;

            if (multiplier >= 5) {
                resultClass = 'result-big-win';
                addBalanceHistory(profit, `КРУПНЫЙ ВЫИГРЫШ в Wheel! ${segment.label}`);
                triggerWinEffect();
            } else {
                resultClass = 'result-win';
                addBalanceHistory(profit, `Выигрыш в Wheel (${segment.label})`);
            }
        }

        // ============ ЗВУК РЕЗУЛЬТАТА ============
        playResultSound(multiplier);

        updateBalanceDisplay();

        resultText.innerHTML = resultMessage.replace(/\n/g, '<br>');
        resultText.className = resultClass;

        addToHistory(segment, actualBetAmount, winAmount);
        highlightWinningSegment(segment);

        if (window.forceSaveBalance) {
            window.forceSaveBalance();
        }

        updateCurrentBetDisplay();
    }

    function triggerWinEffect() {
        for (let i = 0; i < 50; i++) {
            createConfetti();
        }

        canvas.style.boxShadow = '0 0 60px rgba(255, 215, 0, 0.8)';
        setTimeout(() => {
            canvas.style.boxShadow = '0 0 40px rgba(255, 165, 0, 0.3)';
        }, 1000);
    }

    function createConfetti() {
        const confetti = document.createElement('div');
        confetti.style.cssText = `
            position: fixed;
            width: 10px;
            height: 10px;
            background: hsl(${Math.random() * 360}, 100%, 50%);
            left: ${Math.random() * window.innerWidth}px;
            top: -10px;
            pointer-events: none;
            z-index: 9999;
            border-radius: 2px;
            animation: confettiFall ${Math.random() * 2 + 1}s linear forwards;
        `;
        document.body.appendChild(confetti);

        setTimeout(() => {
            if (confetti.parentNode) confetti.remove();
        }, 3000);
    }

    function highlightWinningSegment(segment) {
        let flashCount = 0;
        const flashInterval = setInterval(() => {
            if (flashCount >= 6) {
                clearInterval(flashInterval);
                drawWheel();
            } else {
                drawWheel();
                flashCount++;
            }
        }, 150);
    }

    function addBalanceHistory(amount, description) {
        const historyContainer = document.getElementById('hb');
        if (!historyContainer) return;

        const historyItem = document.createElement('div');
        historyItem.className = 'hb';

        const timestamp = new Date().toLocaleTimeString('ru-RU', {
            hour: '2-digit', minute: '2-digit', second: '2-digit'
        });

        const sign = amount >= 0 ? '+' : '';
        const color = amount >= 0 ? '#4CAF50' : '#f44336';

        historyItem.innerHTML = `
            <span style="color: ${color}; font-weight: bold;">${sign}${Math.abs(amount).toFixed(2)} ₽</span> 
            (${description}) 
            <span style="color: orange;">→ ${(window.globalBalance || 0).toFixed(2)} ₽</span>
            <span style="color: #888; font-size: 14px; margin-left: 10px;">${timestamp}</span>
        `;
        historyItem.style.borderLeftColor = color;

        historyContainer.insertBefore(historyItem, historyContainer.firstChild);

        while (historyContainer.children.length > 20) {
            historyContainer.removeChild(historyContainer.lastChild);
        }
    }

    function addToHistory(segment, betAmount, winAmount) {
        const historyItem = document.createElement('div');
        historyItem.className = 'history-item';

        const isWin = segment.value > 0;
        const multiplierClass = segment.value >= 5 ? 'history-big-win' : (isWin ? 'history-win' : 'history-lose');
        historyItem.classList.add(multiplierClass);

        const profit = isWin ? winAmount - betAmount : -betAmount;
        const profitSign = profit >= 0 ? '+' : '';

        historyItem.innerHTML = `${segment.label} | ${profitSign}${Math.abs(profit).toLocaleString()}₽`;

        historyList.insertBefore(historyItem, historyList.firstChild);

        while (historyList.children.length > 15) {
            historyList.removeChild(historyList.lastChild);
        }
    }

    function startSpin() {
        if (spinning) return;

        let betAmount = parseFloat(betAmountInput.value);
        const currentBalance = window.globalBalance || 0;

        if (isNaN(betAmount) || betAmount <= 0) {
            resultText.innerHTML = '❌ Введите сумму ставки!';
            resultText.className = 'result-lose';
            return;
        }

        if (!selectedInventoryItem && betAmount > currentBalance) {
            resultText.innerHTML = `❌ Недостаточно средств! Баланс: ${currentBalance.toFixed(2)} ₽`;
            resultText.className = 'result-lose';
            return;
        }

        if (selectedInventoryItem) {
            const inventory = window.InventoryManager ? window.InventoryManager.getInventory() : [];
            const itemExists = inventory.some(item => item.id === selectedInventoryItem.id);
            if (!itemExists) {
                resultText.innerHTML = '❌ Выбранный предмет больше не доступен!';
                resultText.className = 'result-lose';
                selectedInventoryItem = null;
                betAmountInput.disabled = false;
                betAmountInput.style.opacity = '1';
                updateInventoryDisplay();
                updateCurrentBetDisplay();
                return;
            }
        }

        spinning = true;
        spinBtn.disabled = true;
        spinBtn.textContent = '🌀 ВРАЩЕНИЕ... 🌀';
        resultText.innerHTML = '';

        toggleBetInputs(true);

        // Разогреваем аудио внутри пользовательского жеста
        getAudioCtx();
        sndSpinStart();

        generateSegments();

        // Сброс отслеживания тиков
        lastPointerSegmentIdx = getPointerSegmentIdx();
        lastTickTime = 0;

        const fullRotations = Math.floor(Math.random() * 8) + 10;
        spinTargetRotation = fullRotations * Math.PI * 2;
        spinStartAngle = currentAngle;
        spinStartTime = performance.now();

        animationId = requestAnimationFrame(animateSpin);
    }

    function updateBalanceDisplay() {
        if (balanceEl) {
            balanceEl.textContent = (window.globalBalance || 0).toFixed(2);
        }
    }

    function updateInventoryDisplay() {
        if (!inventoryListEl) return;

        const inventory = window.InventoryManager ? window.InventoryManager.getInventory() : [];

        if (!inventory || inventory.length === 0) {
            inventoryListEl.innerHTML = '<div class="inventory-empty">🎒 Нет предметов в инвентаре</div>';
            return;
        }

        inventoryListEl.innerHTML = '';

        inventory.forEach(item => {
            const itemCard = document.createElement('div');
            itemCard.className = 'inventory-item-card';
            if (selectedInventoryItem && selectedInventoryItem.id === item.id) {
                itemCard.classList.add('selected');
            }
            if (spinning) {
                itemCard.classList.add('disabled');
            }

            let borderColor = '#888';
            if (item.tier === 'tier1') borderColor = '#3880ec';
            else if (item.tier === 'tier2') borderColor = '#7e1a7e';
            else if (item.tier === 'tier3') borderColor = '#f14df1';
            else if (item.tier === 'tier4') borderColor = '#dd3131';
            else if (item.tier === 'tier5') borderColor = '#f7f723';

            itemCard.style.borderColor = selectedInventoryItem && selectedInventoryItem.id === item.id ? 'orange' : 'transparent';

            itemCard.innerHTML = `
                <img src="${item.image}" alt="${item.name}" class="inventory-item-img" onerror="this.src='../img/logo.png'">
                <div class="inventory-item-info">
                    <div class="inventory-item-name" style="color: ${borderColor};">${item.name}</div>
                    <div class="inventory-item-price">${item.price.toLocaleString()} ₽</div>
                </div>
                <div class="inventory-item-select">${selectedInventoryItem && selectedInventoryItem.id === item.id ? '✓' : '→'}</div>
            `;

            itemCard.addEventListener('click', () => {
                if (spinning) return;
                sndUIClick();

                if (selectedInventoryItem && selectedInventoryItem.id === item.id) {
                    selectedInventoryItem = null;
                    betAmountInput.disabled = false;
                    betAmountInput.style.opacity = '1';
                    resultText.innerHTML = '💰 Используется денежная ставка';
                    resultText.className = '';
                } else {
                    selectedInventoryItem = item;
                    betAmountInput.disabled = true;
                    betAmountInput.style.opacity = '0.5';
                    betAmountInput.value = item.price;
                    resultText.innerHTML = `🎒 Используется предмет: ${item.name} (${item.price.toLocaleString()} ₽)`;
                    resultText.className = 'result-win';
                }
                updateInventoryDisplay();
                updateCurrentBetDisplay();
            });

            inventoryListEl.appendChild(itemCard);
        });
    }

    function initBalance() {
        if (typeof window.globalBalance === 'undefined') {
            const savedBalance = localStorage.getItem('userBalance');
            if (savedBalance !== null && !isNaN(parseFloat(savedBalance))) {
                window.globalBalance = parseFloat(savedBalance);
            } else {
                window.globalBalance = 0;
            }
        }
        updateBalanceDisplay();
    }

    function addConfettiAnimation() {
        if (!document.getElementById('confetti-style')) {
            const style = document.createElement('style');
            style.id = 'confetti-style';
            style.textContent = `
                @keyframes confettiFall {
                    0% {
                        transform: translateY(0) rotate(0deg);
                        opacity: 1;
                    }
                    100% {
                        transform: translateY(100vh) rotate(720deg);
                        opacity: 0;
                    }
                }
            `;
            document.head.appendChild(style);
        }
    }

    function resizeCanvas() {
        const wrapper = document.querySelector('.wheel-wrapper');
        if (!wrapper) return;

        const wrapperWidth = wrapper.clientWidth;
        const maxSize = Math.min(wrapperWidth, window.innerHeight * 0.6);
        const size = Math.max(200, maxSize);

        canvas.width = size;
        canvas.height = size;
        canvas.style.width = `${size}px`;
        canvas.style.height = `${size}px`;

        drawWheel();
    }

    function init() {
        addConfettiAnimation();
        generateSegments();

        // Инициализация кнопки звука
        initSoundToggle();

        // Разогреваем аудио-контекст на первом клике
        const ensureAudioReady = () => getAudioCtx();
        document.addEventListener('click', ensureAudioReady, { once: true });
        document.addEventListener('touchstart', ensureAudioReady, { once: true });

        const resizeObserver = new ResizeObserver(() => {
            resizeCanvas();
        });

        const wrapper = document.querySelector('.wheel-wrapper');
        if (wrapper) {
            resizeObserver.observe(wrapper);
        }

        window.addEventListener('resize', () => {
            resizeCanvas();
        });

        resizeCanvas();
        initBalance();
        updateInventoryDisplay();
        createCurrentBetDisplay();
        updateCurrentBetDisplay();

        spinBtn.addEventListener('click', startSpin);

        document.querySelectorAll('.quick-bet').forEach(btn => {
            btn.addEventListener('click', () => {
                if (spinning) return;
                sndUIClick();

                if (selectedInventoryItem) {
                    selectedInventoryItem = null;
                    updateInventoryDisplay();
                    betAmountInput.disabled = false;
                    betAmountInput.style.opacity = '1';
                }
                const amount = parseFloat(btn.dataset.amount);
                betAmountInput.value = amount;
                resultText.innerHTML = `💰 Сумма ставки: ${amount.toLocaleString()} ₽`;
                resultText.className = '';
                updateCurrentBetDisplay();
            });
        });

        betAmountInput.addEventListener('input', () => {
            if (!selectedInventoryItem && !spinning) {
                updateCurrentBetDisplay();
            }
        });

        setInterval(() => {
            if (balanceEl) {
                const displayedBalance = parseFloat(balanceEl.textContent);
                if (!isNaN(displayedBalance) && displayedBalance !== window.globalBalance) {
                    window.globalBalance = displayedBalance;
                }
            }
            updateInventoryDisplay();
        }, 1000);

        if (window.InventoryManager) {
            const originalAddItem = window.InventoryManager.addItem;
            window.InventoryManager.addItem = function (...args) {
                const result = originalAddItem.apply(this, args);
                updateInventoryDisplay();
                return result;
            };
        }

        console.log('Wheel.js инициализирован.');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
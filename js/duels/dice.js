(function () {
    const D = window.DUELS;
    const DOM = D.dom;

    // ============ ЗВУКОВОЙ ДВИЖОК (Web Audio API) ============
    let audioCtx = null;
    let diceMuted = false;
    let diceSoundInitialized = false;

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
        if (diceMuted) return;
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
        if (diceMuted) return;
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

    // ============ ЗВУКИ КОСТЕЙ ============
    // Тряска костей в горсти
    function sndDiceShake() {
        noise({ duration: 0.07, gain: 0.05, filterFreq: 5200, filterQ: 2.5 });
        noise({ duration: 0.06, gain: 0.04, filterFreq: 7000, filterQ: 3, delay: 0.06 });
        noise({ duration: 0.05, gain: 0.035, filterFreq: 6200, filterQ: 3, delay: 0.11 });
    }

    // Короткий удар кости о стол (для серии клack'ов при перекате)
    function sndDiceClack(intensity = 1) {
        const g = 0.045 * intensity;
        const pitch = 600 + Math.random() * 500;
        noise({ duration: 0.025, gain: g, filterFreq: 6000 + Math.random() * 2000, filterQ: 2.5 });
        tone({ freq: pitch, freqEnd: pitch * 0.45, type: 'triangle', duration: 0.035, gain: g * 0.6 });
    }

    // Тяжёлый глухой удар приземления
    function sndDiceLand() {
        noise({ duration: 0.06, gain: 0.11, filterFreq: 2200, filterQ: 1.5 });
        tone({ freq: 240, freqEnd: 100, type: 'sine', duration: 0.11, gain: 0.09 });
        // Лёгкий отскок через мгновение
        setTimeout(() => {
            noise({ duration: 0.035, gain: 0.06, filterFreq: 3000, filterQ: 2 });
            tone({ freq: 380, freqEnd: 180, type: 'sine', duration: 0.06, gain: 0.05 });
        }, 75);
    }

    // Победная фанфара
    function sndWin() {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((f, i) => {
            tone({ freq: f, type: 'triangle', duration: 0.3, gain: 0.09, delay: i * 0.08 });
        });
        [523.25, 659.25, 783.99].forEach(f => {
            tone({ freq: f, type: 'sine', duration: 0.6, gain: 0.09, delay: 0.42 });
        });
    }

    // Нисходящий минор при проигрыше
    function sndLose() {
        const notes = [440, 392, 329.63, 261.63];
        notes.forEach((f, i) => {
            tone({ freq: f, type: 'sine', duration: 0.32, gain: 0.10, delay: i * 0.12 });
        });
    }

    function initSoundToggle() {
        if (diceSoundInitialized) return;
        diceSoundInitialized = true;
        const toggle = document.getElementById('dice-sound-toggle');
        if (!toggle) return;
        toggle.textContent = diceMuted ? '🔇' : '🔊';
        toggle.classList.toggle('muted', diceMuted);
        toggle.addEventListener('click', () => {
            diceMuted = !diceMuted;
            toggle.textContent = diceMuted ? '🔇' : '🔊';
            toggle.classList.toggle('muted', diceMuted);
            if (!diceMuted) tone({ freq: 660, type: 'sine', duration: 0.1, gain: 0.08 });
        });
    }

    // ============ ЛОГИКА КОСТЕЙ ============
    function renderDiceFace(diceEl, value) {
        let html = '';
        for (let i = 1; i <= 9; i++) html += `<div class="dot p${i}"></div>`;
        diceEl.innerHTML = html;
        (D.consts.DICE_FACE_MAP[value] || []).forEach(pos => {
            const dot = diceEl.querySelector('.' + pos);
            if (dot) dot.classList.add('on');
        });
    }

    function renderRandomDiceFace(diceEl) {
        renderDiceFace(diceEl, D.utils.randomInt(1, 6));
    }

    function determineDiceValues(playerWins) {
        let winnerValue, loserValue;
        if (Math.random() < 0.65) {
            winnerValue = D.utils.randomInt(5, 6);
            loserValue = D.utils.randomInt(1, Math.min(4, winnerValue - 1));
        } else {
            winnerValue = D.utils.randomInt(4, 6);
            loserValue = D.utils.randomInt(1, winnerValue - 1);
        }
        return playerWins
            ? { player: winnerValue, opponent: loserValue }
            : { player: loserValue, opponent: winnerValue };
    }

    function prepare(config) {
        DOM.diceArenaEl.style.display = 'grid';
        initSoundToggle();

        const cg = D.state.currentGame;
        const youItemSuffix = cg.playerItem ? ` · 🎒 ${cg.playerItem.name}` : '';
        const oppItemSuffix = cg.opponentItem ? ` · 🎒 ${cg.opponentItem.name}` : '';
        const p = D.bet.calcPlayerWinChance(cg.playerBetValue, cg.opponentBetValue);

        DOM.youNameEl.textContent = 'Вы';
        DOM.oppNameEl.textContent = cg.opponentName;
        DOM.youBetDisplay.textContent = config.playerBet.value.toLocaleString('ru-RU') + ' ₽' + youItemSuffix;
        DOM.oppBetDisplay.textContent = config.opponentBet.toLocaleString('ru-RU') + ' ₽' + oppItemSuffix;
        DOM.youChanceEl.innerHTML = `Победа: <b>${(p * 100).toFixed(1)}%</b>`;
        DOM.oppChanceEl.innerHTML = `Победа: <b>${((1 - p) * 100).toFixed(1)}%</b>`;

        renderDiceFace(DOM.youDiceEl, 1);
        renderDiceFace(DOM.oppDiceEl, 1);
        DOM.youDiceEl.querySelectorAll('.dot').forEach(d => d.classList.remove('on'));
        DOM.oppDiceEl.querySelectorAll('.dot').forEach(d => d.classList.remove('on'));
        document.querySelectorAll('.dice-side').forEach(el => el.classList.remove('winner', 'loser'));
    }

    function start() {
        const S = D.state;
        S.isRolling = true;
        DOM.rollBtn.disabled = true;
        DOM.rollBtn.textContent = '🎲 БРОСАЕМ...';
        DOM.duelStatus.textContent = 'Кубики в полёте...';
        DOM.duelStatus.style.color = '';
        DOM.duelMessage.textContent = '';

        getAudioCtx(); // разогреваем аудио в пользовательском жесте

        DOM.youDiceEl.classList.add('rolling');
        DOM.oppDiceEl.classList.add('rolling');

        // Трясём кости в горсти перед броском
        sndDiceShake();
        setTimeout(sndDiceShake, 110);

        const rollInterval = setInterval(() => {
            renderRandomDiceFace(DOM.youDiceEl);
            renderRandomDiceFace(DOM.oppDiceEl);
            // Дробные удары костей по столу
            if (Math.random() < 0.55) sndDiceClack(0.4 + Math.random() * 0.6);
        }, 70);

        setTimeout(() => {
            clearInterval(rollInterval);
            sndDiceClack(1.3); // финальный удар перед приземлением
            DOM.youDiceEl.classList.remove('rolling');
            DOM.oppDiceEl.classList.remove('rolling');
            finishRoll();
        }, 1300);
    }

    function finishRoll() {
        const cg = D.state.currentGame;
        const p = D.bet.calcPlayerWinChance(cg.playerBetValue, cg.opponentBetValue);
        const playerWins = Math.random() < p;
        const dice = determineDiceValues(playerWins);
        renderDiceFace(DOM.youDiceEl, dice.player);
        renderDiceFace(DOM.oppDiceEl, dice.opponent);

        // Звук приземления костей
        sndDiceLand();

        DOM.youDiceEl.classList.add('result-pop');
        DOM.oppDiceEl.classList.add('result-pop');
        setTimeout(() => {
            DOM.youDiceEl.classList.remove('result-pop');
            DOM.oppDiceEl.classList.remove('result-pop');
        }, 550);

        setTimeout(() => {
            const youSide = document.querySelector('.dice-side-you');
            const oppSide = document.querySelector('.dice-side-opp');
            if (playerWins) {
                youSide.classList.add('winner');
                oppSide.classList.add('loser');
                sndWin();
            } else {
                oppSide.classList.add('winner');
                youSide.classList.add('loser');
                sndLose();
            }
            D.flow.resolveDuel(playerWins, 'dice');
        }, 450);
    }

    D.games.dice = {
        usesBotStart: true,
        startButtonText: '🎲 БРОСИТЬ КУБИКИ',
        botTurnText: '🎲 СОПЕРНИК БРОСАЕТ...',
        prepare,
        start,
        cleanup: () => {}
    };
})();
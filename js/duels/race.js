(function () {
    const D = window.DUELS;
    const DOM = D.dom;
    let raceTimer = null;

    // ============ ЗВУКОВОЙ ДВИЖОК (Web Audio API) ============
    let audioCtx = null;
    let raceMuted = false;
    let raceSoundInitialized = false;
    let raceCrowdSource = null;
    let raceCrowdGain = null;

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
        if (raceMuted) return;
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

    // ============ ЗВУКИ СКАЧЕК ============

    // Стартовый гонг-сигнал (как на ипподроме: три удара колокола)
    function sndStartBell() {
        if (raceMuted) return;
        const now = getAudioCtx()?.currentTime;
        if (now === undefined) return;
        [0, 0.18, 0.36].forEach((delay, i) => {
            tone({ freq: 1568, type: 'triangle', duration: 0.18, gain: 0.10, delay });
            tone({ freq: 2093, type: 'sine',     duration: 0.22, gain: 0.05, delay, attack: 0.001 });
            // Мерцающий обертон, как у настоящего гонга
            tone({ freq: 3136, type: 'sine',     duration: 0.14, gain: 0.025, delay: delay + 0.01 });
        });
    }

    // Стук одного копыта (короткий, деревянно-глухой)
    function sndHoof(pan = 0, intensity = 1, delay = 0) {
        if (raceMuted) return;
        const ctx = getAudioCtx();
        if (!ctx) return;
        const now = ctx.currentTime + delay;

        // Деревянный "цок" — фильтрованный шумовой импульс
        const dur = 0.045;
        const len = Math.floor(ctx.sampleRate * dur);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
            const t = i / len;
            data[i] = (Math.random() * 2 - 1) * Math.exp(-t * 6);
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 1800 + Math.random() * 800;
        filter.Q.value = 1.2;
        const g = ctx.createGain();
        g.gain.value = 0.045 * intensity;
        src.connect(filter).connect(g);

        if (ctx.createStereoPanner) {
            const panner = ctx.createStereoPanner();
            panner.pan.value = pan;
            g.connect(panner).connect(ctx.destination);
        } else {
            g.connect(ctx.destination);
        }
        src.start(now);

        // Низкий удар-толчок
        const osc = ctx.createOscillator();
        const og = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(140, now);
        osc.frequency.exponentialRampToValueAtTime(60, now + 0.06);
        og.gain.setValueAtTime(0.0001, now);
        og.gain.linearRampToValueAtTime(0.06 * intensity, now + 0.005);
        og.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
        osc.connect(og).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.11);
    }

    // Гул трибун (создаём буфер-«болтовню» и крутим на низкой громкости)
    function startCrowd() {
        if (raceMuted) return;
        const ctx = getAudioCtx();
        if (!ctx) return;
        stopCrowd();
        const dur = 3.5;
        const len = Math.floor(ctx.sampleRate * dur);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        let lp = 0;
        for (let i = 0; i < len; i++) {
            const raw = Math.random() * 2 - 1;
            lp = lp * 0.85 + raw * 0.15; // сглаживание → глухой «гомон»
            data[i] = lp;
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 1200;
        filter.Q.value = 0.3;
        const g = ctx.createGain();
        const now = ctx.currentTime;
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.035, now + 0.4);
        src.connect(filter).connect(g).connect(ctx.destination);
        src.start(now);
        raceCrowdSource = src;
        raceCrowdGain = g;
    }

    function stopCrowd() {
        if (!audioCtx) return;
        const now = audioCtx.currentTime;
        if (raceCrowdGain) {
            raceCrowdGain.gain.cancelScheduledValues(now);
            raceCrowdGain.gain.setValueAtTime(raceCrowdGain.gain.value, now);
            raceCrowdGain.gain.linearRampToValueAtTime(0.0001, now + 0.5);
        }
        const srcToStop = raceCrowdSource;
        raceCrowdSource = null;
        raceCrowdGain = null;
        if (srcToStop) {
            setTimeout(() => { try { srcToStop.stop(); } catch (e) {} }, 600);
        }
    }

    // Свисток финиша (короткая трель)
    function sndFinishWhistle() {
        tone({ freq: 2400, type: 'sine', duration: 0.14, gain: 0.08 });
        tone({ freq: 2400, type: 'sine', duration: 0.14, gain: 0.08, delay: 0.17 });
        tone({ freq: 2600, type: 'sine', duration: 0.24, gain: 0.07, delay: 0.34 });
    }

    // Всплеск рёва трибун при финише
    function sndCrowdCheer() {
        if (raceMuted) return;
        const ctx = getAudioCtx();
        if (!ctx) return;
        const dur = 1.3;
        const len = Math.floor(ctx.sampleRate * dur);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
            const t = i / len;
            const env = Math.sin(Math.PI * t); // 0→1→0
            data[i] = (Math.random() * 2 - 1) * env;
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 1200;
        filter.Q.value = 0.5;
        const g = ctx.createGain();
        g.gain.value = 0.06;
        src.connect(filter).connect(g).connect(ctx.destination);
        src.start();
    }

    function sndWin() {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((f, i) => {
            tone({ freq: f, type: 'triangle', duration: 0.3, gain: 0.09, delay: i * 0.08 });
        });
        [523.25, 659.25, 783.99].forEach(f => {
            tone({ freq: f, type: 'sine', duration: 0.6, gain: 0.09, delay: 0.42 });
        });
    }

    function sndLose() {
        const notes = [440, 392, 329.63, 261.63];
        notes.forEach((f, i) => {
            tone({ freq: f, type: 'sine', duration: 0.32, gain: 0.10, delay: i * 0.12 });
        });
    }

    function initSoundToggle() {
        if (raceSoundInitialized) return;
        raceSoundInitialized = true;
        const toggle = document.getElementById('race-sound-toggle');
        if (!toggle) return;
        toggle.textContent = raceMuted ? '🔇' : '🔊';
        toggle.classList.toggle('muted', raceMuted);
        toggle.addEventListener('click', () => {
            raceMuted = !raceMuted;
            toggle.textContent = raceMuted ? '🔇' : '🔊';
            toggle.classList.toggle('muted', raceMuted);
            if (raceMuted) stopCrowd();
            else tone({ freq: 660, type: 'sine', duration: 0.1, gain: 0.08 });
        });
    }

    // ============ ЛОГИКА ГОНКИ ============
    function generateRaceProgress(totalTicks) {
        const deltas = [];
        for (let i = 0; i < totalTicks; i++) {
            let s = 0.6 + Math.random() * 0.9;
            const r = Math.random();
            if (r < 0.06) s *= 0.3;
            else if (r < 0.12) s *= 1.8;
            deltas.push(s);
        }
        return deltas;
    }

    function cumsum(arr) {
        const out = []; let s = 0;
        for (const v of arr) { s += v; out.push(s); }
        return out;
    }

    function normalizeSeq(seq, finalValue) {
        const max = seq[seq.length - 1];
        if (max <= 0) return seq.map(() => 0);
        return seq.map(v => (v / max) * finalValue);
    }

    function computeRaceSequences(totalTicks, playerWins) {
        const youCum = cumsum(generateRaceProgress(totalTicks));
        const oppCum = cumsum(generateRaceProgress(totalTicks));
        const youTotal = youCum[youCum.length - 1];
        const oppTotal = oppCum[oppCum.length - 1];
        const naturalYouWins = youTotal > oppTotal;

        let winnerCum, loserCum;
        if (naturalYouWins === playerWins) {
            winnerCum = playerWins ? youCum : oppCum;
            loserCum  = playerWins ? oppCum : youCum;
        } else {
            winnerCum = playerWins ? oppCum : youCum;
            loserCum  = playerWins ? youCum : oppCum;
        }
        const loserFinal = 92 + Math.random() * 6;
        const winnerPos = normalizeSeq(winnerCum, 100);
        const loserPos  = normalizeSeq(loserCum, loserFinal);

        return playerWins
            ? { youPos: winnerPos, oppPos: loserPos }
            : { youPos: loserPos, oppPos: winnerPos };
    }

    function prepare(config) {
        DOM.raceArenaEl.style.display = 'block';
        initSoundToggle();

        const cg = D.state.currentGame;
        const youItemSuffix = cg.playerItem ? ` · 🎒 ${cg.playerItem.name}` : '';
        const oppItemSuffix = cg.opponentItem ? ` · 🎒 ${cg.opponentItem.name}` : '';
        const p = D.bet.calcPlayerWinChance(cg.playerBetValue, cg.opponentBetValue);

        DOM.raceYouName.textContent = 'Вы';
        DOM.raceOppName.textContent = cg.opponentName;
        DOM.raceYouBet.textContent = config.playerBet.value.toLocaleString('ru-RU') + ' ₽' + youItemSuffix;
        DOM.raceOppBet.textContent = config.opponentBet.toLocaleString('ru-RU') + ' ₽' + oppItemSuffix;
        DOM.raceYouChance.innerHTML = `Победа: <b>${(p * 100).toFixed(1)}%</b>`;
        DOM.raceOppChance.innerHTML = `Победа: <b>${((1 - p) * 100).toFixed(1)}%</b>`;

        DOM.raceYouRunner.style.left = '2%';
        DOM.raceOppRunner.style.left = '2%';
        DOM.raceYouRunner.className = 'race-runner race-runner-you';
        DOM.raceOppRunner.className = 'race-runner race-runner-opp';
        DOM.raceLaneYou.classList.remove('race-active');
        DOM.raceLaneOpp.classList.remove('race-active');
    }

    function start() {
        const S = D.state;
        S.isRolling = true;
        DOM.rollBtn.disabled = true;
        DOM.rollBtn.textContent = '🏁 ГОНКА ИДЁТ...';
        DOM.duelStatus.textContent = 'И кони понеслись!';
        DOM.duelStatus.style.color = '';
        DOM.duelMessage.textContent = '';

        getAudioCtx(); // разогреваем аудио в пользовательском жесте

        // Стартовый сигнал + завод трибун
        sndStartBell();
        setTimeout(() => startCrowd(), 200);

        DOM.raceLaneYou.classList.add('race-active');
        DOM.raceLaneOpp.classList.add('race-active');

        const cg = S.currentGame;
        const p = D.bet.calcPlayerWinChance(cg.playerBetValue, cg.opponentBetValue);
        const playerWins = Math.random() < p;

        const totalTicks = 34;
        const tickMs = 90;
        const { youPos, oppPos } = computeRaceSequences(totalTicks, playerWins);

        DOM.raceYouRunner.style.left = '2%';
        DOM.raceOppRunner.style.left = '2%';

        let tick = 0;
        if (raceTimer) clearInterval(raceTimer);
        raceTimer = setInterval(() => {
            if (tick >= totalTicks) {
                clearInterval(raceTimer);
                raceTimer = null;
                finishRace(playerWins);
                return;
            }
            DOM.raceYouRunner.style.left = (2 + youPos[tick] * 0.86) + '%';
            DOM.raceOppRunner.style.left = (2 + oppPos[tick] * 0.86) + '%';

            // Цокот копыт: ваша лошадь слева, соперника справа (чуть вразнобой)
            const youI = 0.5 + Math.random() * 0.5;
            const oppI = 0.5 + Math.random() * 0.5;
            sndHoof(-0.5, youI, 0);
            sndHoof(0.5, oppI, 0.035);

            tick++;
        }, tickMs);
    }

    function finishRace(playerWins) {
        stopCrowd();
        DOM.raceLaneYou.classList.remove('race-active');
        DOM.raceLaneOpp.classList.remove('race-active');

        // Финальный аккорд: свисток + рёв трибун
        sndFinishWhistle();
        sndCrowdCheer();

        if (playerWins) {
            DOM.raceYouRunner.style.left = '88%';
            DOM.raceOppRunner.style.left = '82%';
            DOM.raceYouRunner.classList.add('race-winner');
            DOM.raceOppRunner.classList.add('race-loser');
        } else {
            DOM.raceOppRunner.style.left = '88%';
            DOM.raceYouRunner.style.left = '82%';
            DOM.raceOppRunner.classList.add('race-winner');
            DOM.raceYouRunner.classList.add('race-loser');
        }

        // Фанфары/проигрыш чуть позже, чтобы не перекрыть рёв толпы
        setTimeout(() => {
            if (playerWins) sndWin();
            else sndLose();
        }, 350);

        setTimeout(() => D.flow.resolveDuel(playerWins, 'race'), 800);
    }

    D.games.race = {
        usesBotStart: true,
        startButtonText: '🏁 НАЧАТЬ ГОНКУ',
        botTurnText: '🏁 СОПЕРНИК СТАРТУЕТ...',
        prepare,
        start,
        cleanup: () => {
            if (raceTimer) { clearInterval(raceTimer); raceTimer = null; }
            stopCrowd();
        }
    };
})();
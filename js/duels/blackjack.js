(function () {
    const D = window.DUELS;
    const DOM = D.dom;

    // Локальное состояние блэкджека
    let bjDeck = [];
    let bjYouHand = [];
    let bjOppHand = [];
    let bjBotRevealed = false;
    let bjPhase = 'idle';
    let bjActionTimer = null;

    // ============ ЗВУКОВОЙ ДВИЖОК (Web Audio API) ============
    let audioCtx = null;
    let bjMuted = false;
    let bjSoundInitialized = false;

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
        if (bjMuted) return;
        const ctx = getAudioCtx();
        if (!ctx) return;
        const {
            freq = 440, freqEnd = null, type = 'sine',
            duration = 0.2, gain = 0.15, delay = 0, attack = 0.005
        } = opts;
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
        if (bjMuted) return;
        const ctx = getAudioCtx();
        if (!ctx) return;
        const {
            duration = 0.15, gain = 0.12, delay = 0,
            filterFreq = 2500, filterQ = 1.2, type = 'bandpass'
        } = opts;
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

    // ============ ТЕМАТИЧЕСКИЕ ЗВУКИ БЛЭКДЖЕКА ============

    // Шелест карты, скользящей по сукну
    function sndCardDeal() {
        noise({ duration: 0.18, gain: 0.10, filterFreq: 3200, filterQ: 0.8 });
        noise({ duration: 0.06, gain: 0.06, delay: 0.12, filterFreq: 5000, filterQ: 1.5 });
    }

    // Щелчок — карта перевернулась (раскрытие)
    function sndCardFlip() {
        noise({ duration: 0.08, gain: 0.09, filterFreq: 4500, filterQ: 2 });
    }

    // Взятие карты игроком — решительный "флик"
    function sndHit() {
        noise({ duration: 0.16, gain: 0.11, filterFreq: 2800, filterQ: 1 });
        tone({ freq: 220, freqEnd: 320, type: 'sine', duration: 0.1, gain: 0.05, delay: 0.04 });
    }

    // "Хватит" — короткий подтверждающий тон
    function sndStand() {
        tone({ freq: 660, type: 'triangle', duration: 0.09, gain: 0.08 });
        tone({ freq: 440, type: 'triangle', duration: 0.13, gain: 0.08, delay: 0.08 });
    }

    // Перебор — низкий диссонансный разряд
    function sndBust() {
        tone({ freq: 180, freqEnd: 90, type: 'sawtooth', duration: 0.55, gain: 0.14 });
        tone({ freq: 140, freqEnd: 70, type: 'sawtooth', duration: 0.55, gain: 0.10, delay: 0.02 });
        noise({ duration: 0.4, gain: 0.05, filterFreq: 800, filterQ: 0.7 });
    }

    // Блэкджек / 21 — праздничное арпеджио
    function sndBlackjack() {
        const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
        notes.forEach((f, i) => {
            tone({ freq: f, type: 'sine', duration: 0.22, gain: 0.11, delay: i * 0.07 });
            tone({ freq: f * 2, type: 'triangle', duration: 0.18, gain: 0.05, delay: i * 0.07 });
        });
    }

    // Победа — восходящий мажорный аккорд с финальным аккордом
    function sndWin() {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((f, i) => {
            tone({ freq: f, type: 'triangle', duration: 0.35, gain: 0.09, delay: i * 0.09 });
        });
        [523.25, 659.25, 783.99].forEach(f => {
            tone({ freq: f, type: 'sine', duration: 0.6, gain: 0.10, delay: 0.42 });
        });
    }

    // Проигрыш — нисходящий минорный аккорд
    function sndLose() {
        const notes = [440, 392, 329.63, 261.63]; // A4 G4 E4 C4
        notes.forEach((f, i) => {
            tone({ freq: f, type: 'sine', duration: 0.32, gain: 0.10, delay: i * 0.12 });
        });
    }

    // Ничья (пуш) — нейтральный двухтоновый "пинг"
    function sndPush() {
        tone({ freq: 587.33, type: 'sine', duration: 0.18, gain: 0.10 });      // D5
        tone({ freq: 587.33, type: 'sine', duration: 0.22, gain: 0.09, delay: 0.18 });
    }

    function initSoundToggle() {
        if (bjSoundInitialized) return;
        bjSoundInitialized = true;
        const toggle = document.getElementById('bj-sound-toggle');
        if (!toggle) return;
        toggle.textContent = bjMuted ? '🔇' : '🔊';
        toggle.classList.toggle('muted', bjMuted);
        toggle.addEventListener('click', () => {
            bjMuted = !bjMuted;
            toggle.textContent = bjMuted ? '🔇' : '🔊';
            toggle.classList.toggle('muted', bjMuted);
            if (!bjMuted) tone({ freq: 660, type: 'sine', duration: 0.1, gain: 0.08 });
        });
    }

    // ============ ЛОГИКА ИГРЫ ============

    function createDeck() {
        const suits = ['♠', '♥', '♦', '♣'];
        const ranks = ['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
        const deck = [];
        for (const s of suits) for (const r of ranks) deck.push({ rank: r, suit: s });
        for (let i = deck.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [deck[i], deck[j]] = [deck[j], deck[i]];
        }
        return deck;
    }

    function cardValue(card) {
        if (card.rank === 'A') return 11;
        if (['J','Q','K'].includes(card.rank)) return 10;
        return parseInt(card.rank, 10);
    }

    function handScore(hand) {
        let score = 0, aces = 0;
        for (const c of hand) {
            score += cardValue(c);
            if (c.rank === 'A') aces++;
        }
        while (score > 21 && aces > 0) { score -= 10; aces--; }
        return score;
    }

    function renderCard(card, hidden = false) {
        const el = document.createElement('div');
        el.className = 'bj-card';
        if (hidden) { el.classList.add('back'); return el; }
        const isRed = card.suit === '♥' || card.suit === '♦';
        if (isRed) el.classList.add('red');
        el.innerHTML = `<div class="bj-rank">${card.rank}</div><div class="bj-suit">${card.suit}</div>`;
        return el;
    }

    function renderBlackjackHands() {
        DOM.bjYouCardsEl.innerHTML = '';
        DOM.bjOppCardsEl.innerHTML = '';

        bjYouHand.forEach(c => DOM.bjYouCardsEl.appendChild(renderCard(c)));
        bjOppHand.forEach((c, i) => {
            const hidden = !bjBotRevealed && i === 1;
            DOM.bjOppCardsEl.appendChild(renderCard(c, hidden));
        });

        const youScore = handScore(bjYouHand);
        DOM.bjYouScoreEl.textContent = youScore;
        DOM.bjYouScoreEl.classList.toggle('bust', youScore > 21);

        if (bjBotRevealed) {
            const oppScore = handScore(bjOppHand);
            DOM.bjOppScoreEl.textContent = oppScore;
            DOM.bjOppScoreEl.classList.toggle('bust', oppScore > 21);
        } else {
            const first = bjOppHand[0];
            DOM.bjOppScoreEl.textContent = first ? cardValue(first) : 0;
            DOM.bjOppScoreEl.classList.remove('bust');
        }
    }

    function prepare(config) {
        DOM.bjArenaEl.style.display = 'block';
        initSoundToggle();

        const cg = D.state.currentGame;
        const youItemSuffix = cg.playerItem ? ` · 🎒 ${cg.playerItem.name}` : '';
        const oppItemSuffix = cg.opponentItem ? ` · 🎒 ${cg.opponentItem.name}` : '';

        DOM.bjYouNameEl.textContent = 'Вы';
        DOM.bjOppNameEl.textContent = cg.opponentName;
        DOM.bjYouBetEl.textContent = config.playerBet.value.toLocaleString('ru-RU') + ' ₽' + youItemSuffix;
        DOM.bjOppBetEl.textContent = config.opponentBet.toLocaleString('ru-RU') + ' ₽' + oppItemSuffix;

        DOM.bjYouCardsEl.innerHTML = '';
        DOM.bjOppCardsEl.innerHTML = '';
        DOM.bjYouScoreEl.textContent = '0';
        DOM.bjOppScoreEl.textContent = '0';
        DOM.bjYouScoreEl.classList.remove('bust');
        DOM.bjOppScoreEl.classList.remove('bust');
        DOM.bjActionsEl.style.display = 'none';
    }

    function start() {
        getAudioCtx(); // Разогреваем аудио внутри пользовательского жеста

        const S = D.state;
        S.isRolling = true;
        DOM.rollBtn.disabled = true;
        DOM.rollBtn.textContent = '🃏 РАЗДАЁМ...';
        DOM.duelStatus.textContent = 'Раздача карт';
        DOM.duelStatus.style.color = '';
        DOM.duelMessage.textContent = '';

        bjDeck = createDeck();
        bjYouHand = [];
        bjOppHand = [];
        bjBotRevealed = false;
        bjPhase = 'idle';

        const dealSequence = [
            { target: 'you' }, { target: 'opp' },
            { target: 'you' }, { target: 'opp' }
        ];

        let idx = 0;
        const dealNext = () => {
            if (idx >= dealSequence.length) {
                bjPhase = 'player';
                S.isRolling = false;
                DOM.duelStatus.textContent = 'Ваш ход';
                DOM.duelStatus.style.color = '#4CAF50';
                DOM.rollBtn.style.display = 'none';
                DOM.bjActionsEl.style.display = 'flex';
                DOM.bjHitBtn.disabled = false;
                DOM.bjStandBtn.disabled = false;
                if (handScore(bjYouHand) === 21) {
                    DOM.duelStatus.textContent = '🎉 21! Автоматически';
                    sndBlackjack();
                    setTimeout(playerStand, 700);
                }
                return;
            }

            const step = dealSequence[idx];
            const card = bjDeck.pop();

            if (step.target === 'you') bjYouHand.push(card);
            else bjOppHand.push(card);

            sndCardDeal();
            renderBlackjackHands();
            idx++;
            bjActionTimer = setTimeout(dealNext, 260);
        };

        dealNext();
    }

    function playerHit() {
        if (bjPhase !== 'player') return;
        DOM.bjHitBtn.disabled = true;
        DOM.bjStandBtn.disabled = true;

        if (bjDeck.length === 0) bjDeck = createDeck();
        bjYouHand.push(bjDeck.pop());
        sndHit();
        renderBlackjackHands();

        const score = handScore(bjYouHand);

        if (score > 21) {
            bjPhase = 'done';
            sndBust();
            DOM.duelMessage.textContent = '💥 ПЕРЕБОР!';
            DOM.duelMessage.className = 'duel-message lose';
            DOM.duelStatus.textContent = 'Вы перебрали...';

            setTimeout(() => {
                DOM.bjActionsEl.style.display = 'none';
                bjBotRevealed = true;
                sndCardFlip();
                renderBlackjackHands();
                D.flow.resolveDuel(false, 'blackjack');
            }, 900);
        } else if (score === 21) {
            DOM.duelStatus.textContent = '🎉 21! Автоматически';
            sndBlackjack();
            setTimeout(playerStand, 500);
        } else {
            DOM.bjHitBtn.disabled = false;
            DOM.bjStandBtn.disabled = false;
            DOM.duelStatus.textContent = `Ваш ход (${score})`;
        }
    }

    function playerStand() {
        if (bjPhase !== 'player') return;
        bjPhase = 'bot';
        sndStand();
        DOM.bjHitBtn.disabled = true;
        DOM.bjStandBtn.disabled = true;
        DOM.bjActionsEl.style.display = 'none';
        DOM.duelStatus.textContent = `${D.state.currentGame.opponentName} думает...`;

        bjBotRevealed = true;
        sndCardFlip();
        renderBlackjackHands();

        setTimeout(botBlackjackTurn, 700);
    }

    function botBlackjackTurn() {
        if (!D.state.currentGame) return;

        const character = D.state.currentGame.botCharacter || 'normal';

        const playNext = () => {
            if (!D.state.currentGame) return;

            const oppScore = handScore(bjOppHand);
            const playerScore = handScore(bjYouHand);

            if (oppScore > 21) { finishBlackjack(); return; }
            if (playerScore > 21) { finishBlackjack(); return; }

            let shouldHit = false;
            if (oppScore < 17) shouldHit = true;
            else if (oppScore > playerScore) shouldHit = false;
            else if (oppScore === playerScore) shouldHit = false;
            else {
                const gap = playerScore - oppScore;
                if (gap >= 3) shouldHit = false;
                else {
                    let hitChance;
                    if (character === 'cautious') hitChance = 0.30;
                    else if (character === 'risky') hitChance = 0.80;
                    else hitChance = 0.55;
                    shouldHit = Math.random() < hitChance;
                }
            }

            if (!shouldHit) { finishBlackjack(); return; }

            if (bjDeck.length === 0) bjDeck = createDeck();
            bjOppHand.push(bjDeck.pop());
            sndCardDeal();
            renderBlackjackHands();

            if (handScore(bjOppHand) > 21) {
                sndBust();
                bjActionTimer = setTimeout(finishBlackjack, 700);
            } else {
                bjActionTimer = setTimeout(playNext, 700);
            }
        };

        bjActionTimer = setTimeout(playNext, 700);
    }

    function finishBlackjack() {
        const youScore = handScore(bjYouHand);
        const oppScore = handScore(bjOppHand);

        let playerWins = false;
        let isPush = false;

        if (youScore > 21) playerWins = false;
        else if (oppScore > 21) playerWins = true;
        else if (youScore > oppScore) playerWins = true;
        else if (youScore < oppScore) playerWins = false;
        else { isPush = true; playerWins = false; }

        bjPhase = 'done';

        if (isPush) {
            sndPush();
            D.flow.resolvePush();
            DOM.duelMessage.textContent = `🤝 ПУШ! ${youScore} против ${oppScore}. Ставка возвращена.`;
            DOM.duelMessage.className = 'duel-message';
            DOM.duelStatus.textContent = 'Ничья';
            DOM.duelStatus.style.color = '#ffb400';
            setTimeout(() => D.flow.finalizeReturnButton(), 400);
            return;
        }

        if (playerWins) sndWin();
        else sndLose();

        setTimeout(() => D.flow.resolveDuel(playerWins, 'blackjack'), 200);
    }

    D.games.blackjack = {
        usesBotStart: false,
        startButtonText: '🃏 РАЗДАТЬ КАРТЫ',
        readyText: '🎯 Раздача карт',
        prepare,
        start,
        onHit: playerHit,
        onStand: playerStand,
        cleanup: () => {
            if (bjActionTimer) { clearTimeout(bjActionTimer); bjActionTimer = null; }
        }
    };
})();
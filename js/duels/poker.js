(function () {
    const D = window.DUELS;
    let audioCtx = null;
    function playSound(type) {
        try {
            if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            if (audioCtx.state === 'suspended') audioCtx.resume();

            const now = audioCtx.currentTime;
            
            // Создаем общий выход с пониженной громкостью, чтобы не бить по ушам
            const masterGain = audioCtx.createGain();
            masterGain.gain.value = 0.4; 
            masterGain.connect(audioCtx.destination);

            if (type === 'deal' || type === 'fold') {
                // Звук шелеста карт (фильтрованный белый шум)
                const duration = type === 'deal' ? 0.1 : 0.2;
                const bufferSize = audioCtx.sampleRate * duration; 
                const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
                const data = buffer.getChannelData(0);
                for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

                const noise = audioCtx.createBufferSource();
                noise.buffer = buffer;

                const filter = audioCtx.createBiquadFilter();
                filter.type = 'lowpass'; // Теперь это мягкий шорох
                filter.frequency.value = type === 'deal' ? 2500 : 800; // Раздача звонче, сброс глуше
                filter.Q.value = 0.5;

                const gain = audioCtx.createGain();
                // Плавное начало и затухание
                gain.gain.setValueAtTime(0, now);
                gain.gain.linearRampToValueAtTime(0.3, now + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.01, now + duration);

                noise.connect(filter);
                filter.connect(gain);
                gain.connect(masterGain);
                noise.start(now);

            } else if (type === 'chip') {
                // Звук фишек (стук пластика + короткий шум)
                
                // 1. Стук (треугольная волна)
                const osc = audioCtx.createOscillator();
                const oscGain = audioCtx.createGain();
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(900, now);
                osc.frequency.exponentialRampToValueAtTime(300, now + 0.04);
                
                oscGain.gain.setValueAtTime(0.4, now);
                oscGain.gain.exponentialRampToValueAtTime(0.01, now + 0.04);
                
                osc.connect(oscGain);
                oscGain.connect(masterGain);
                osc.start(now);
                osc.stop(now + 0.04);

                // 2. Легкий шум (фишка касается стола)
                const bufferSize = audioCtx.sampleRate * 0.02;
                const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
                const data = buffer.getChannelData(0);
                for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
                const noise = audioCtx.createBufferSource();
                noise.buffer = buffer;
                
                const noiseFilter = audioCtx.createBiquadFilter();
                noiseFilter.type = 'lowpass';
                noiseFilter.frequency.value = 4000;
                
                const noiseGain = audioCtx.createGain();
                noiseGain.gain.setValueAtTime(0.15, now);
                noiseGain.gain.exponentialRampToValueAtTime(0.01, now + 0.02);
                
                noise.connect(noiseFilter);
                noiseFilter.connect(noiseGain);
                noiseGain.connect(masterGain);
                noise.start(now);

            } else if (type === 'win') {
                // Победный мягкий аккорд
                const osc = audioCtx.createOscillator();
                const gain = audioCtx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(440, now);       // A4
                osc.frequency.setValueAtTime(554.37, now + 0.1); // C#5
                osc.frequency.setValueAtTime(659.25, now + 0.2); // E5
                
                gain.gain.setValueAtTime(0, now);
                gain.gain.linearRampToValueAtTime(0.3, now + 0.05);
                gain.gain.exponentialRampToValueAtTime(0.01, now + 0.8);
                
                osc.connect(gain);
                gain.connect(masterGain);
                osc.start(now);
                osc.stop(now + 0.8);

            } else if (type === 'lose') {
                // Глухой, низкий звук проигрыша
                const osc = audioCtx.createOscillator();
                const gain = audioCtx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(250, now);
                osc.frequency.exponentialRampToValueAtTime(100, now + 0.4);
                
                gain.gain.setValueAtTime(0, now);
                gain.gain.linearRampToValueAtTime(0.3, now + 0.05);
                gain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);
                
                osc.connect(gain);
                gain.connect(masterGain);
                osc.start(now);
                osc.stop(now + 0.4);
            }
        } catch (e) { console.warn('Audio error', e); }
    }
    if (!D) return;

    const P = D.games.poker = {
        startButtonText: '♠️ НАЧАТЬ РАЗДАЧУ',
        readyText: 'Место за столом',
        usesBotStart: false,

        state: {
            players: [],
            pot: 0,
            communityCards: [],
            deck: [],
            currentTurn: 0,
            phase: 'preflop',
            baseBet: 0, // Минимальный размер ставки (Big Blind)
            showdown: false
        },

        prepare(config) {
            const initialChips = config.playerBet.value * 8;
            this.state.baseBet = Math.max(10, Math.floor(initialChips * 0.05)); 
            
            this.state.pot = 0;
            this.state.communityCards = [];
            this.state.players = [];
            this.state.deck = this.createDeck();
            this.shuffle(this.state.deck);
            this.state.showdown = false;
            this.state.phase = 'preflop';

            this.state.players.push({
                id: 'you', name: 'Вы', chips: initialChips, bet: 0,
                cards: [this.state.deck.pop(), this.state.deck.pop()],
                isBot: false, folded: false, active: true, handName: ''
            });

            if (config.opponents && config.opponents.length > 0) {
                config.opponents.forEach((opp, index) => {
                    this.state.players.push({
                        id: 'bot_' + index, name: opp.name, chips: initialChips, bet: 0,
                        cards: [this.state.deck.pop(), this.state.deck.pop()],
                        isBot: true, folded: false, active: true, handName: ''
                    });
                });
            }

            // Блайнды
            this.state.players.forEach(p => {
                const actualBlind = Math.min(p.chips, this.state.baseBet);
                p.chips -= actualBlind;
                p.bet += actualBlind;
                this.state.pot += actualBlind;
            });

            const bankLabel = document.querySelector('.bank-label');
            if (bankLabel) bankLabel.textContent = 'ВОЗМОЖНЫЙ ВЫИГРЫШ';

            this.renderPlayers();
            this.updatePot();
            this.clearCommunityCards();
            this.hidePlayerActions();
            
            const hintEl = document.getElementById('poker-hint');
            if (hintEl) hintEl.style.display = 'none';
        },

        start() {
            D.dom.duelStatus.textContent = 'Ваш ход (Префлоп)';
            D.dom.duelStatus.style.color = '#ffb400';
            this.state.currentTurn = 0;
            this.renderPlayers();
            this.showPlayerActions();
            this.updateHint();
            playSound('deal');
        },

        createDeck() {
            const suits = ['♠', '♥', '♦', '♣'];
            const ranks = ['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
            const deck = [];
            for (let s of suits) for (let r of ranks) deck.push({ suit: s, rank: r, value: this.rankValue(r) });
            return deck;
        },

        rankValue(r) {
            if (r === 'J') return 11; if (r === 'Q') return 12; if (r === 'K') return 13; if (r === 'A') return 14;
            return parseInt(r);
        },

        shuffle(deck) {
            for (let i = deck.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [deck[i], deck[j]] = [deck[j], deck[i]];
            }
        },

        clearCommunityCards() {
            const container = document.getElementById('poker-community-cards');
            if (container) container.innerHTML = '';
        },

        renderCard(card, isHidden = false) {
            if (isHidden) return `<div class="poker-card hidden-card"></div>`;
            const colorClass = (card.suit === '♥' || card.suit === '♦') ? 'red' : 'black';
            return `<div class="poker-card ${colorClass}"><span class="card-rank">${card.rank}</span><span class="card-suit">${card.suit}</span></div>`;
        },

        renderPlayers() {
            const container = document.getElementById('poker-players-container');
            if (!container) return;
            container.innerHTML = '';
            const total = this.state.players.length;

            this.state.players.forEach((p, idx) => {
                const el = document.createElement('div');
                el.className = `poker-player`;
                if (p.folded) el.classList.add('folded');
                if (this.state.players[this.state.currentTurn] === p && p.active && !p.folded && !this.state.showdown) {
                    el.classList.add('active-turn');
                }

                let cardsHtml = p.cards.map(c => this.renderCard(c, p.isBot && !this.state.showdown)).join('');
                
                el.innerHTML = `
                    <div class="poker-player-name">${p.name}</div>
                    <div class="poker-player-chips">${p.chips} 🪙</div>
                    <div class="poker-player-combo">${p.handName || ''}</div>
                    <div class="poker-player-cards">${cardsHtml}</div>
                `;

                if (idx === 0) {
                    el.style.bottom = '-20px'; el.style.left = '50%'; el.style.transform = 'translateX(-50%)'; el.style.borderColor = '#4CAF50';
                } else {
                    if (total === 2) { el.style.top = '-20px'; el.style.left = '50%'; el.style.transform = 'translateX(-50%)'; }
                    else if (total === 3) {
                        if (idx === 1) { el.style.top = '-20px'; el.style.left = '25%'; el.style.transform = 'translateX(-50%)'; }
                        else { el.style.top = '-20px'; el.style.left = '75%'; el.style.transform = 'translateX(-50%)'; }
                    } else if (total === 4) {
                        if (idx === 1) { el.style.top = '50%'; el.style.left = '-30px'; el.style.transform = 'translateY(-50%)'; }
                        else if (idx === 2) { el.style.top = '-20px'; el.style.left = '50%'; el.style.transform = 'translateX(-50%)'; }
                        else { el.style.top = '50%'; el.style.right = '-30px'; el.style.transform = 'translateY(-50%)'; }
                    } else if (total === 5) {
                        if (idx === 1) { el.style.top = '50%'; el.style.left = '-30px'; el.style.transform = 'translateY(-50%)'; }
                        else if (idx === 2) { el.style.top = '-20px'; el.style.left = '25%'; el.style.transform = 'translateX(-50%)'; }
                        else if (idx === 3) { el.style.top = '-20px'; el.style.left = '75%'; el.style.transform = 'translateX(-50%)'; }
                        else { el.style.top = '50%'; el.style.right = '-30px'; el.style.transform = 'translateY(-50%)'; }
                    } else if (total === 6) {
                        if (idx === 1) { el.style.top = '50%'; el.style.left = '-30px'; el.style.transform = 'translateY(-50%)'; }
                        else if (idx === 2) { el.style.top = '-20px'; el.style.left = '20%'; el.style.transform = 'translateX(-50%)'; }
                        else if (idx === 3) { el.style.top = '-20px'; el.style.left = '50%'; el.style.transform = 'translateX(-50%)'; }
                        else if (idx === 4) { el.style.top = '-20px'; el.style.left = '80%'; el.style.transform = 'translateX(-50%)'; }
                        else { el.style.top = '50%'; el.style.right = '-30px'; el.style.transform = 'translateY(-50%)'; }
                    } else if (total >= 7) {
                        if (idx === 1) { el.style.top = '65%'; el.style.left = '-30px'; el.style.transform = 'translateY(-50%)'; }
                        else if (idx === 2) { el.style.top = '25%'; el.style.left = '-30px'; el.style.transform = 'translateY(-50%)'; }
                        else if (idx === 3) { el.style.top = '-20px'; el.style.left = '25%'; el.style.transform = 'translateX(-50%)'; }
                        else if (idx === 4) { el.style.top = '-20px'; el.style.left = '75%'; el.style.transform = 'translateX(-50%)'; }
                        else if (idx === 5) { el.style.top = '25%'; el.style.right = '-30px'; el.style.transform = 'translateY(-50%)'; }
                        else { el.style.top = '65%'; el.style.right = '-30px'; el.style.transform = 'translateY(-50%)'; }
                    }
                }
                container.appendChild(el);
            });
        },

        updatePot() {
            const potEl = document.getElementById('poker-pot-value');
            if (potEl) potEl.textContent = this.state.pot + ' 🪙';

            const player = this.state.players[0];
            if (player && !player.folded) {
                const rubFromChips = Math.floor(player.chips / 10);
                const rubFromPot = Math.floor(this.state.pot / 8);
                const potentialWin = rubFromChips + rubFromPot;
                
                if (D.dom.bankValueEl) {
                    D.dom.bankValueEl.textContent = potentialWin.toLocaleString('ru-RU') + ' ₽';
                }
            }
        },

        evaluateHand(cards) {
            const values = cards.map(c => c.value).sort((a, b) => b - a);
            const suits = cards.map(c => c.suit);
            const counts = {}; values.forEach(v => counts[v] = (counts[v] || 0) + 1);
            const countValues = Object.values(counts).sort((a, b) => b - a);
            const isFlush = suits.filter(s => s === suits[0]).length >= 5;
            
            let isStraight = false;
            const uniqueValues = [...new Set(values)];
            for (let i = 0; i <= uniqueValues.length - 5; i++) {
                if (uniqueValues[i] - uniqueValues[i+4] === 4) { isStraight = true; break; }
            }

            if (isFlush && isStraight) return { name: 'Стрит-флеш', score: 8000 + values[0] };
            if (countValues[0] === 4) return { name: 'Каре', score: 7000 + values[0] };
            if (countValues[0] === 3 && countValues[1] === 2) return { name: 'Фулл-хаус', score: 6000 + values[0] };
            if (isFlush) return { name: 'Флеш', score: 5000 + values[0] };
            if (isStraight) return { name: 'Стрит', score: 4000 + values[0] };
            if (countValues[0] === 3) return { name: 'Сет', score: 3000 + values[0] };
            if (countValues[0] === 2 && countValues[1] === 2) return { name: 'Две пары', score: 2000 + values[0] };
            if (countValues[0] === 2) return { name: 'Пара', score: 1000 + values[0] };
            return { name: 'Старшая карта', score: values[0] };
        },

        updateHint() {
            const p = this.state.players[0];
            if (p.folded || this.state.showdown) return;
            const allCards = [...p.cards, ...this.state.communityCards];
            const hand = this.evaluateHand(allCards);
            const hintEl = document.getElementById('poker-hint');
            const nameEl = document.getElementById('poker-hand-name');
            if (hintEl && nameEl) {
                hintEl.style.display = 'flex';
                nameEl.textContent = hand.name;
            }
        },

        showPlayerActions() {
            const actionsEl = document.getElementById('poker-actions');
            if (actionsEl) actionsEl.style.display = 'flex';
            
            const currentMaxBet = Math.max(...this.state.players.map(x => x.bet));
            const p = this.state.players[0];
            const input = document.getElementById('poker-raise-input');
            const minLabel = document.getElementById('poker-min-raise-label');
            
            if (input && p.chips > 0) {
                // Правильный расчет минимального рейза
                let minRaiseTotal = currentMaxBet > 0 ? currentMaxBet + this.state.baseBet : this.state.baseBet;
                
                // Если фишек не хватает даже на минимальный рейз - ставим олл-ин
                if (minRaiseTotal > p.chips + p.bet) {
                    minRaiseTotal = p.chips + p.bet; 
                }
                
                input.min = minRaiseTotal;
                input.value = minRaiseTotal; 
                
                if (minLabel) minLabel.textContent = `Мин: ${minRaiseTotal} 🪙`;

                // Автокоррекция, чтобы нельзя было написать меньше
                input.onchange = () => {
                    let val = parseInt(input.value) || 0;
                    if (val < minRaiseTotal) input.value = minRaiseTotal;
                    if (val > p.chips + p.bet) input.value = p.chips + p.bet;
                };
            } else if (minLabel) {
                minLabel.textContent = 'Нет фишек';
            }
        },

        hidePlayerActions() {
            const actionsEl = document.getElementById('poker-actions');
            if (actionsEl) actionsEl.style.display = 'none';
        },

        playerAction(action) {
            this.hidePlayerActions();
            const p = this.state.players[this.state.currentTurn];
            const currentMaxBet = Math.max(...this.state.players.map(x => x.bet));
            
            if (action === 'fold') {
                p.folded = true;
                D.dom.duelStatus.textContent = 'Вы сбросили карты';
                playSound('fold'); // <--- ЗВУК ФОЛДА
                this.endRound(false, 0, 'Вы сбросили');
            } else if (action === 'call') {
                const callAmount = Math.min(p.chips, currentMaxBet - p.bet);
                p.chips -= callAmount; p.bet += callAmount; this.state.pot += callAmount;
                D.dom.duelStatus.textContent = 'Вы уравняли';
                playSound('chip'); // <--- ЗВУК ФИШЕК
                this.updatePot();
                this.renderPlayers();
                this.nextTurn();
            } else if (action === 'raise') {
                const input = document.getElementById('poker-raise-input');
                let totalToPut = parseInt(input.value) || 0;
                
                let minRaiseTotal = currentMaxBet > 0 ? currentMaxBet + this.state.baseBet : this.state.baseBet;
                if (minRaiseTotal > p.chips + p.bet) minRaiseTotal = p.chips + p.bet;

                if (totalToPut < minRaiseTotal) totalToPut = minRaiseTotal;
                if (totalToPut > p.chips + p.bet) totalToPut = p.chips + p.bet;
                
                const actualCost = totalToPut - p.bet;
                if (actualCost <= 0) return this.showPlayerActions();
                
                p.chips -= actualCost; p.bet = totalToPut; this.state.pot += actualCost;
                D.dom.duelStatus.textContent = `Вы подняли до ${totalToPut} 🪙`;
                playSound('chip'); // <--- ЗВУК ФИШЕК
                this.updatePot();
                this.renderPlayers();
                this.nextTurn();
            }
        },

        nextTurn() {
            const activePlayers = this.state.players.filter(p => !p.folded && p.active);
            if (activePlayers.length === 1) {
                if (activePlayers[0].id === 'you') return this.endRound(true, this.state.pot, 'Все соперники сбросили');
                return this.endRound(false, 0, 'Соперники доиграли');
            }

            let next = (this.state.currentTurn + 1) % this.state.players.length;
            let loopCount = 0;
            while ((this.state.players[next].folded || !this.state.players[next].active) && loopCount < 10) {
                next = (next + 1) % this.state.players.length;
                loopCount++;
            }

            if (next === 0 && !this.state.players[0].folded) {
                return this.nextPhase();
            }

            this.state.currentTurn = next;
            const current = this.state.players[next];
            this.renderPlayers();

            if (current.isBot) this.botAction(current);
        },

        nextPhase() {
            const activePlayers = this.state.players.filter(p => !p.folded && p.active);
            if (activePlayers.length === 1) {
                if (activePlayers[0].id === 'you') return this.endRound(true, this.state.pot, 'Все соперники сбросили');
                return this.endRound(false, 0, 'Соперники доиграли');
            }

            this.state.players.forEach(p => p.bet = 0); 

            if (this.state.phase === 'preflop') { this.state.phase = 'flop'; this.dealCommunityCards(3); D.dom.duelStatus.textContent = 'Флоп. Ваш ход.'; }
            else if (this.state.phase === 'flop') { this.state.phase = 'turn'; this.dealCommunityCards(1); D.dom.duelStatus.textContent = 'Терн. Ваш ход.'; }
            else if (this.state.phase === 'turn') { this.state.phase = 'river'; this.dealCommunityCards(1); D.dom.duelStatus.textContent = 'Ривер. Ваш ход.'; }
            else if (this.state.phase === 'river') { this.state.phase = 'showdown'; this.showdown(); return; }

            this.state.currentTurn = 0;
            this.renderPlayers();
            this.updateHint();
            this.showPlayerActions();
        },

        botAction(bot) {
            D.dom.duelStatus.textContent = `${bot.name} думает...`;
            setTimeout(() => {
                if (bot.folded) return this.nextTurn();
                
                const currentMaxBet = Math.max(...this.state.players.map(x => x.bet));
                const amountToCall = currentMaxBet - bot.bet;
                
                const allCards = [...bot.cards, ...this.state.communityCards];
                const hand = this.evaluateHand(allCards);
                const score = hand.score;

                let action = 'call';

                if (amountToCall === 0) {
                    if (score > 2000 || Math.random() < 0.2) action = 'raise';
                    else action = 'call'; 
                } else {
                    if (score >= 5000) {
                        action = 'raise'; 
                    } else if (score >= 2000) {
                        action = Math.random() < 0.6 ? 'raise' : 'call'; 
                    } else if (score >= 1000) {
                        if (amountToCall > bot.chips * 0.4) {
                            action = Math.random() < 0.6 ? 'fold' : 'call';
                        } else {
                            action = 'call';
                        }
                    } else {
                        if (amountToCall > bot.chips * 0.1 && Math.random() < 0.8) {
                            action = 'fold'; 
                        } else {
                            action = Math.random() < 0.15 ? 'raise' : 'call'; 
                        }
                    }
                }

                if (action === 'fold') {
                    bot.folded = true;
                    D.dom.duelStatus.textContent = `${bot.name} сбросил`;
                    playSound('fold'); // <--- ЗВУК ФОЛДА
                } else if (action === 'call') {
                    const callAmount = Math.min(bot.chips, amountToCall);
                    bot.chips -= callAmount; bot.bet += callAmount; this.state.pot += callAmount;
                    D.dom.duelStatus.textContent = `${bot.name} уравнял`;
                    playSound('chip'); // <--- ЗВУК ФИШЕК
                } else if (action === 'raise') {
                    let minRaise = currentMaxBet > 0 ? currentMaxBet + this.state.baseBet : this.state.baseBet;
                    if (minRaise > bot.chips + bot.bet) minRaise = bot.chips + bot.bet;

                    let raiseTotal = minRaise;
                    
                    if (score >= 7000 && Math.random() < 0.6) {
                        raiseTotal = bot.chips + bot.bet;
                    } else {
                        const maxAvailable = bot.chips + bot.bet;
                        const randomRaise = minRaise + Math.floor(Math.random() * (this.state.baseBet * 3));
                        raiseTotal = Math.min(maxAvailable, randomRaise);
                    }
                    
                    const actualCost = raiseTotal - bot.bet;
                    bot.chips -= actualCost; bot.bet = raiseTotal; this.state.pot += actualCost;
                    
                    if (bot.chips === 0) {
                        D.dom.duelStatus.textContent = `${bot.name} пошел Олл-ин!`;
                    } else {
                        D.dom.duelStatus.textContent = `${bot.name} поднял до ${raiseTotal}`;
                    }
                    playSound('chip'); // <--- ЗВУК ФИШЕК
                }
                
                this.updatePot();
                this.renderPlayers();
                
                let nextIdx = (this.state.currentTurn + 1) % this.state.players.length;
                let loop = 0;
                while ((this.state.players[nextIdx].folded || !this.state.players[nextIdx].active) && loop < 10) {
                    nextIdx = (nextIdx + 1) % this.state.players.length;
                    loop++;
                }
                
                if (nextIdx === 0) {
                    this.nextPhase();
                } else {
                    this.state.currentTurn = nextIdx;
                    this.botAction(this.state.players[nextIdx]);
                }
            }, 1000 + Math.random() * 1000);
        },

        dealCommunityCards(n) {
            const container = document.getElementById('poker-community-cards');
            playSound('deal');
            for (let i = 0; i < n; i++) {
                const card = this.state.deck.pop();
                this.state.communityCards.push(card);
                if (container) {
                    const cardEl = document.createElement('div');
                    cardEl.innerHTML = this.renderCard(card);
                    container.appendChild(cardEl.firstElementChild);
                }
            }
        },

        showdown() {
            this.state.showdown = true;
            D.dom.duelStatus.textContent = 'Вскрытие карт!';
            playSound('deal');
            document.getElementById('poker-hint').style.display = 'none';

            const activePlayers = this.state.players.filter(p => !p.folded);
            activePlayers.forEach(p => {
                const allCards = [...p.cards, ...this.state.communityCards];
                p.hand = this.evaluateHand(allCards);
                p.handName = p.hand.name;
            });

            this.renderPlayers();
            
            // Ищем максимальный счет для дележа банка
            let maxScore = -1;
            activePlayers.forEach(p => {
                if (p.hand.score > maxScore) maxScore = p.hand.score;
            });

            const winners = activePlayers.filter(p => p.hand.score === maxScore);
            
            setTimeout(() => { this.resolveShowdown(winners); }, 2000);
        },

        resolveShowdown(winners) {
            const potShare = Math.floor(this.state.pot / winners.length);
            let playerWon = false;
            let playerPotShare = 0;

            winners.forEach(w => {
                if (w.id === 'you') {
                    playerWon = true;
                    playerPotShare = potShare;
                }
            });

            if (playerWon) {
                if (winners.length > 1) {
                    D.dom.duelStatus.textContent = `Ничья (Разделение банка)! Вы выиграли ${potShare} 🪙`;
                } else {
                    D.dom.duelStatus.textContent = `Победа! Вы выиграли ${potShare} 🪙`;
                }
                this.endRound(true, playerPotShare, 'Шоудаун');
            } else {
                D.dom.duelStatus.textContent = `Победители: ${winners.map(w=>w.name).join(', ')}`;
                this.endRound(false, 0, 'Шоудаун');
            }
        },

        endRound(playerWon, potShareChips, reason) {
            const player = this.state.players[0];
            let totalRubles = 0;

            if (playerWon) {
                playSound('win'); // <--- ЗВУК ПОБЕДЫ
                const rubFromChips = Math.floor(player.chips / 10);
                const rubFromPot = Math.floor(potShareChips / 8); 
                totalRubles = rubFromChips + rubFromPot;
                D.dom.duelMessage.innerHTML = `♠️ ПОБЕДА! (${reason})<br>Фишки: ${rubFromChips}₽ + Банк: ${rubFromPot}₽.<br>Зачислено: <b>${totalRubles.toLocaleString('ru-RU')} ₽</b>.`;
                D.dom.duelMessage.className = 'duel-message win';
                D.flow.resolveDuel(true, 'poker', totalRubles, false);
            } else {
                playSound('lose'); // <--- ЗВУК ПРОИГРЫША
                totalRubles = Math.floor(player.chips / 10);
                const isFold = (reason === 'Вы сбросили');
                if (isFold) {
                    D.dom.duelMessage.innerHTML = `Вы вышли из игры (фолд).<br>Остаток конвертирован: <b>${totalRubles.toLocaleString('ru-RU')} ₽</b>.`;
                    D.dom.duelMessage.className = 'duel-message info';
                } else {
                    D.dom.duelMessage.innerHTML = `♠️ ПРОИГРЫШ (${reason}).<br>Остаток конвертирован: <b>${totalRubles.toLocaleString('ru-RU')} ₽</b>.`;
                    D.dom.duelMessage.className = 'duel-message lose';
                }
                D.flow.resolveDuel(false, 'poker', totalRubles, isFold);
            }
            this.hidePlayerActions();
        },

        cleanup() {
            this.state = { players: [], pot: 0, communityCards: [], deck: [], currentTurn: 0, phase: 'preflop', baseBet: 0, showdown: false };
            this.clearCommunityCards();
            const playersContainer = document.getElementById('poker-players-container');
            if (playersContainer) playersContainer.innerHTML = '';
            this.hidePlayerActions();
            
            const bankLabel = document.querySelector('.bank-label');
            if (bankLabel) bankLabel.textContent = 'БАНК ДУЭЛИ'; 
        }
    };
})();
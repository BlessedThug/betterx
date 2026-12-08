(function () {
    const D = window.DUELS;
    if (!D) return;

    const P = D.games.poker = {
        startButtonText: '♠️ НАЧАТЬ РАЗДАЧУ',
        readyText: 'Место за столом',
        usesBotStart: false, // Покер всегда начинает игрок (или просто раздача)

        state: {
            players: [], // { id, name, chips, bet, cards, isBot, folded, active }
            pot: 0,
            communityCards: [],
            deck: [],
            currentTurn: 0, // Индекс игрока
            phase: 'preflop', // preflop, flop, turn, river, showdown
            baseBet: 0
        },

        prepare(config) {
            this.state.baseBet = config.playerBet.value;
            this.state.pot = 0;
            this.state.communityCards = [];
            this.state.players = [];

            // Создаем колоду
            this.state.deck = this.createDeck();
            this.shuffle(this.state.deck);

            // Игрок (Вы)
            this.state.players.push({
                id: 'you',
                name: 'Вы',
                chips: config.playerBet.value * 10, // Условный стек для игры
                bet: 0,
                cards: [this.state.deck.pop(), this.state.deck.pop()],
                isBot: false,
                folded: false,
                active: true
            });

            // Боты
            if (config.opponents && config.opponents.length > 0) {
                config.opponents.forEach((opp, index) => {
                    this.state.players.push({
                        id: 'bot_' + index,
                        name: opp.name,
                        chips: opp.bet * 10,
                        bet: 0,
                        cards: [this.state.deck.pop(), this.state.deck.pop()],
                        isBot: true,
                        folded: false,
                        active: true
                    });
                });
            }

            // Начальные ставки (блайнды)
            const smallBlind = Math.ceil(this.state.baseBet * 0.1);
            const bigBlind = Math.ceil(this.state.baseBet * 0.2);
            
            // Упрощенно: все ставят bigBlind
            this.state.players.forEach(p => {
                p.bet = bigBlind;
                this.state.pot += bigBlind;
            });

            this.renderPlayers();
            this.updatePot();
        },

        start() {
            D.dom.duelStatus.textContent = 'Ход игры...';
            this.state.currentTurn = 1; // Начинает первый бот (или игрок, для простоты пусть бот)
            this.renderPlayers();
            this.nextTurn();
        },

        // --- Игровая механика ---
        createDeck() {
            const suits = ['♠', '♥', '♦', '♣'];
            const ranks = ['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
            const deck = [];
            for (let s of suits) {
                for (let r of ranks) {
                    deck.push({ suit: s, rank: r, value: this.rankValue(r) });
                }
            }
            return deck;
        },

        rankValue(r) {
            if (r === 'J') return 11;
            if (r === 'Q') return 12;
            if (r === 'K') return 13;
            if (r === 'A') return 14;
            return parseInt(r);
        },

        shuffle(deck) {
            for (let i = deck.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [deck[i], deck[j]] = [deck[j], deck[i]];
            }
        },

        renderCard(card, isHidden = false) {
            if (isHidden) return `<div class="poker-card" style="background: linear-gradient(135deg, #1a237e, #311b92);"></div>`;
            const colorClass = (card.suit === '♥' || card.suit === '♦') ? 'red' : 'black';
            return `<div class="poker-card ${colorClass}"><span>${card.rank}</span><span>${card.suit}</span></div>`;
        },

        renderPlayers() {
            const container = document.getElementById('poker-players-container');
            if (!container) return;
            container.innerHTML = '';

            this.state.players.forEach((p, idx) => {
                const el = document.createElement('div');
                el.className = `poker-player pos-${idx}`;
                if (p.id === 'you') el.style.borderColor = '#4CAF50';
                if (this.state.players[this.state.currentTurn] === p && p.active && !p.folded) el.classList.add('active-turn');
                if (p.folded) el.classList.add('folded');

                let cardsHtml = p.cards.map(c => this.renderCard(c, p.isBot && !this.state.showdown)).join('');
                
                el.innerHTML = `
                    <div class="poker-player-name">${p.name}</div>
                    <div class="poker-player-chips">${p.chips.toLocaleString()} ₽</div>
                    <div class="poker-player-cards">${cardsHtml}</div>
                `;
                container.appendChild(el);
            });
        },

        updatePot() {
            const potEl = document.getElementById('poker-pot-value');
            if (potEl) potEl.textContent = this.state.pot.toLocaleString() + ' ₽';
        },

        nextTurn() {
            // Проверяем, не закончилась ли игра
            const activePlayers = this.state.players.filter(p => !p.folded && p.active);
            if (activePlayers.length === 1) {
                this.endRound(activePlayers[0]);
                return;
            }

            // Ищем следующего активного игрока
            let next = (this.state.currentTurn + 1) % this.state.players.length;
            let loopCount = 0;
            while ((this.state.players[next].folded || !this.state.players[next].active) && loopCount < 10) {
                next = (next + 1) % this.state.players.length;
                loopCount++;
            }
            this.state.currentTurn = next;

            const current = this.state.players[next];
            this.renderPlayers();

            if (current.isBot) {
                this.botAction(current);
            } else {
                this.showPlayerActions();
            }
        },

        showPlayerActions() {
            const actionsEl = document.getElementById('poker-actions');
            if (actionsEl) actionsEl.style.display = 'flex';
            
            // Убираем старые обработчики (чтобы не было дублирования)
            const foldBtn = document.getElementById('poker-fold-btn');
            const callBtn = document.getElementById('poker-call-btn');
            const raiseBtn = document.getElementById('poker-raise-btn');

            if (foldBtn) foldBtn.onclick = () => this.playerAction('fold');
            if (callBtn) callBtn.onclick = () => this.playerAction('call');
            if (raiseBtn) raiseBtn.onclick = () => this.playerAction('raise');
        },

        playerAction(action) {
            document.getElementById('poker-actions').style.display = 'none';
            const p = this.state.players[this.state.currentTurn];
            
            if (action === 'fold') {
                p.folded = true;
                D.dom.duelStatus.textContent = 'Вы сбросили карты';
            } else if (action === 'call') {
                const maxBet = Math.max(...this.state.players.map(x => x.bet));
                const toCall = maxBet - p.bet;
                p.bet += toCall;
                p.chips -= toCall;
                this.state.pot += toCall;
                D.dom.duelStatus.textContent = 'Вы уравняли';
            } else if (action === 'raise') {
                const raiseAmount = this.state.baseBet;
                p.chips -= raiseAmount;
                p.bet += raiseAmount;
                this.state.pot += raiseAmount;
                D.dom.duelStatus.textContent = 'Вы подняли';
            }

            this.updatePot();
            this.renderPlayers();
            this.checkRoundEnd();
        },

        botAction(bot) {
            D.dom.duelStatus.textContent = `${bot.name} думает...`;
            setTimeout(() => {
                if (bot.folded) return this.nextTurn();
                
                const action = Math.random();
                if (action < 0.15) {
                    bot.folded = true;
                } else if (action < 0.7) {
                    const maxBet = Math.max(...this.state.players.map(x => x.bet));
                    const toCall = maxBet - bot.bet;
                    if (toCall > 0) {
                        bot.bet += toCall;
                        bot.chips -= toCall;
                        this.state.pot += toCall;
                    }
                } else {
                    const raiseAmount = this.state.baseBet;
                    bot.chips -= raiseAmount;
                    bot.bet += raiseAmount;
                    this.state.pot += raiseAmount;
                }

                this.updatePot();
                this.renderPlayers();
                this.checkRoundEnd();
            }, 1000 + Math.random() * 1000);
        },

        checkRoundEnd() {
            const active = this.state.players.filter(p => !p.folded);
            if (active.length === 1) {
                this.endRound(active[0]);
                return;
            }

            // Упрощение: если дошли до ривера, то шоудаун
            if (this.state.phase === 'preflop') {
                // Все сделали ставки, переходим к флопу
                this.state.phase = 'flop';
                this.dealCommunityCards(3);
                this.state.currentTurn = 0;
                this.nextTurn();
            } else if (this.state.phase === 'flop') {
                this.state.phase = 'turn';
                this.dealCommunityCards(1);
                this.state.currentTurn = 0;
                this.nextTurn();
            } else if (this.state.phase === 'turn') {
                this.state.phase = 'river';
                this.dealCommunityCards(1);
                this.state.currentTurn = 0;
                this.nextTurn();
            } else {
                this.showdown();
            }
        },

        dealCommunityCards(n) {
            const container = document.getElementById('poker-community-cards');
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
            this.renderPlayers();

            const activePlayers = this.state.players.filter(p => !p.folded);
            // Упрощенная оценка: у кого старше карманная карта, тот и выиграл
            activePlayers.sort((a, b) => {
                const scoreA = Math.max(...a.cards.map(c => c.value)) + Math.max(...this.state.communityCards.map(c => c.value));
                const scoreB = Math.max(...b.cards.map(c => c.value)) + Math.max(...this.state.communityCards.map(c => c.value));
                return scoreB - scoreA;
            });

            const winner = activePlayers[0];
            this.endRound(winner);
        },

        endRound(winner) {
            D.dom.duelStatus.textContent = `Победитель: ${winner.name}!`;
            const isPlayerWin = winner.id === 'you';
            
            D.flow.resolveDuel(isPlayerWin, 'poker');
            
            const actionsEl = document.getElementById('poker-actions');
            if (actionsEl) actionsEl.style.display = 'none';
        },

        cleanup() {
            this.state = {
                players: [], pot: 0, communityCards: [], deck: [], currentTurn: 0, phase: 'preflop', baseBet: 0, showdown: false
            };
            const container = document.getElementById('poker-community-cards');
            if (container) container.innerHTML = '';
            const playersContainer = document.getElementById('poker-players-container');
            if (playersContainer) playersContainer.innerHTML = '';
        }
    };
})();
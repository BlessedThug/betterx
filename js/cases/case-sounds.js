// ================================================================
//   case-sounds.js – общий звуковой движок для всех кейсов
//   API: window.CaseSounds.play.{caseOpen, spinSequence, winTier,
//                               saveItem, sellItem, error, uiClick}
// ================================================================
(function () {
    'use strict';

    let audioCtx = null;
    let muted = false;

    function getAudioCtx() {
        if (!audioCtx) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return null;
            try { audioCtx = new AC(); } catch (e) { return null; }
        }
        if (audioCtx.state === 'suspended') audioCtx.resume();
        return audioCtx;
    }

    function tone(opts) {
        if (muted) return;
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
        if (muted) return;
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

    // ============================================================
    // ЗВУКИ
    // ============================================================

    // Открытие кейса: механический «ка-чунк» + нарастающий свист
    function sndCaseOpen() {
        if (muted) return;
        tone({ freq: 150, freqEnd: 70, type: 'sine', duration: 0.15, gain: 0.12 });
        noise({ duration: 0.02, gain: 0.08, filterFreq: 3200, filterQ: 3 });
        tone({ freq: 180, freqEnd: 900, type: 'sawtooth', duration: 0.35, gain: 0.05, delay: 0.02 });
        noise({ duration: 0.35, gain: 0.04, filterFreq: 1200, filterQ: 0.6, delay: 0.02 });
    }

    // Тик рулетки при прохождении предмета
    function sndWheelTick(intensity) {
        if (muted) return;
        const gain = 0.035 * (intensity || 1);
        const f = 2200 + Math.random() * 800;
        noise({ duration: 0.012, gain, filterFreq: f, filterQ: 4 });
        tone({ freq: f * 0.5, freqEnd: f * 0.3, type: 'triangle', duration: 0.025, gain: gain * 0.6 });
    }

    // Приземление (глухой басовый удар + хруст)
    function sndLandingThud() {
        if (muted) return;
        tone({ freq: 140, freqEnd: 50, type: 'sine', duration: 0.22, gain: 0.13 });
        tone({ freq: 70, freqEnd: 30, type: 'sine', duration: 0.3, gain: 0.09, delay: 0.02 });
        noise({ duration: 0.1, gain: 0.08, filterFreq: 800, filterQ: 0.8 });
    }

    // Победный звук по тиру
    function sndWinTier(tier) {
        if (muted) return;
        sndLandingThud();

        const tierNum = { tier1: 1, tier2: 2, tier3: 3, tier4: 4, tier5: 5 }[tier] || 1;

        const noteSets = {
            1: [523.25, 659.25],                          // C5 E5
            2: [523.25, 659.25, 783.99],                  // C5 E5 G5
            3: [523.25, 659.25, 783.99, 1046.5],          // + C6
            4: [523.25, 659.25, 783.99, 1046.5, 1318.5],  // + E6
            5: [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568] // + G6
        };

        const notes = noteSets[tierNum];
        notes.forEach((f, i) => {
            tone({ freq: f, type: 'triangle', duration: 0.2, gain: 0.075, delay: i * 0.09 + 0.1 });
            tone({ freq: f * 2, type: 'sine', duration: 0.13, gain: 0.025, delay: i * 0.09 + 0.1 });
        });

        if (tierNum >= 3) {
            const chordBase = tierNum >= 5 ? 523.25 : tierNum >= 4 ? 587.33 : 659.25;
            [0, 4, 7].forEach((semi, i) => {
                tone({
                    freq: chordBase * Math.pow(2, semi / 12),
                    type: 'sine',
                    duration: 0.6,
                    gain: 0.06,
                    delay: 0.1 + notes.length * 0.09 + i * 0.04
                });
            });
        }

        if (tierNum >= 4) {
            const coinCount = tierNum === 5 ? 12 : 6;
            for (let i = 0; i < coinCount; i++) {
                const delay = 300 + i * (tierNum === 5 ? 60 : 90);
                setTimeout(() => {
                    const f = 1800 + Math.random() * 700;
                    tone({ freq: f, freqEnd: f * 0.6, type: 'triangle', duration: 0.06, gain: 0.04 });
                    noise({ duration: 0.018, gain: 0.02, filterFreq: f * 1.5, filterQ: 4 });
                }, delay);
            }
        }

        if (tierNum === 5) {
            for (let i = 0; i < 6; i++) {
                tone({
                    freq: 2000 + Math.random() * 1500,
                    type: 'sine',
                    duration: 0.2,
                    gain: 0.02,
                    delay: 500 + i * 80
                });
            }
        }
    }

    // Сохранение предмета в инвентарь
    function sndSaveItem() {
        if (muted) return;
        tone({ freq: 659.25, type: 'triangle', duration: 0.12, gain: 0.07 });
        tone({ freq: 880, type: 'triangle', duration: 0.18, gain: 0.08, delay: 0.1 });
        noise({ duration: 0.12, gain: 0.03, filterFreq: 2500, filterQ: 1.5, delay: 0.05 });
    }

    // Продажа предмета — кассовый аппарат
    function sndSellItem() {
        if (muted) return;
        for (let i = 0; i < 4; i++) {
            const f = 1500 + Math.random() * 600;
            tone({ freq: f, freqEnd: f * 0.65, type: 'triangle',
                   duration: 0.07, gain: 0.05, delay: i * 0.04 });
            noise({ duration: 0.02, gain: 0.025,
                    filterFreq: f * 1.5, filterQ: 3, delay: i * 0.04 });
        }
        tone({ freq: 1046.5, type: 'sine', duration: 0.3, gain: 0.06, delay: 0.2 });
        tone({ freq: 1568, type: 'sine', duration: 0.35, gain: 0.04, delay: 0.2 });
    }

    // Ошибка
    function sndError() {
        if (muted) return;
        tone({ freq: 220, freqEnd: 180, type: 'square', duration: 0.12, gain: 0.05 });
        tone({ freq: 165, freqEnd: 130, type: 'square', duration: 0.15, gain: 0.04, delay: 0.1 });
    }

    // UI-клик
    function sndUIClick() {
        if (muted) return;
        tone({ freq: 880, type: 'triangle', duration: 0.04, gain: 0.04 });
    }

    // Планировщик тиков во время прокрутки с экспоненциальным замедлением
    function playSpinSequence(durationMs) {
        if (muted) return;
        const ctx = getAudioCtx();
        if (!ctx) return;

        const endAt = durationMs * 0.97;
        let t = 0;
        let interval = 25;
        let safety = 100;

        while (t < endAt && safety-- > 0) {
            const progress = t / endAt;
            const intensity = 0.5 + progress * 0.5;
            const timeToPlay = t;
            setTimeout(() => sndWheelTick(intensity), timeToPlay);
            t += interval;
            interval *= 1.12;
        }
    }

    // ============================================================
    // TOGGLE-КНОПКА
    // ============================================================

    function toggleMute() {
        muted = !muted;
        document.querySelectorAll('.case-sound-toggle').forEach(btn => {
            btn.textContent = muted ? '🔇' : '🔊';
            btn.classList.toggle('muted', muted);
        });
        if (!muted) sndUIClick();
    }

    function initToggles() {
        const caseIds = ['case-money', 'case-items', 'case-games', 'case-cs2'];
        caseIds.forEach(id => {
            const block = document.getElementById(id);
            if (!block) return;
            if (block.querySelector('.case-sound-toggle')) return;

            if (getComputedStyle(block).position === 'static') {
                block.style.position = 'relative';
            }

            const toggle = document.createElement('button');
            toggle.className = 'case-sound-toggle';
            toggle.title = 'Звук';
            toggle.textContent = muted ? '🔇' : '🔊';
            if (muted) toggle.classList.add('muted');
            toggle.addEventListener('click', (e) => {
                e.stopPropagation();
                toggleMute();
            });

            block.appendChild(toggle);
        });
    }

    function injectStyles() {
        if (document.getElementById('case-sound-styles')) return;
        const style = document.createElement('style');
        style.id = 'case-sound-styles';
        style.textContent = `
            .case-sound-toggle {
                position: absolute;
                top: 12px;
                right: 12px;
                width: 38px;
                height: 38px;
                border-radius: 50%;
                background: rgba(0, 0, 0, 0.6);
                border: 1px solid rgba(255, 180, 0, 0.4);
                color: #ffb400;
                font-size: 16px;
                cursor: pointer;
                z-index: 50;
                display: flex;
                align-items: center;
                justify-content: center;
                transition: all 0.2s;
                line-height: 1;
                padding: 0;
                font-family: 'Noto Sans', sans-serif;
            }
            .case-sound-toggle:hover {
                background: rgba(255, 180, 0, 0.15);
                border-color: #ffb400;
                transform: scale(1.08);
            }
            .case-sound-toggle.muted {
                color: #666;
                border-color: rgba(100, 100, 100, 0.4);
            }
            .case-sound-toggle.muted:hover {
                color: #ff5555;
                border-color: rgba(255, 85, 85, 0.6);
            }
            @media (max-width: 600px) {
                .case-sound-toggle {
                    width: 30px;
                    height: 30px;
                    font-size: 13px;
                    top: 8px;
                    right: 8px;
                }
            }
        `;
        document.head.appendChild(style);
    }

    function init() {
        injectStyles();
        const ready = () => {
            initToggles();
            setTimeout(initToggles, 500);
            setTimeout(initToggles, 1500);
        };
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', ready);
        } else {
            ready();
        }

        const unlock = () => getAudioCtx();
        document.addEventListener('click', unlock, { once: true });
        document.addEventListener('touchstart', unlock, { once: true });
    }

    init();

    window.CaseSounds = {
        get muted() { return muted; },
        toggleMute,
        play: {
            caseOpen: sndCaseOpen,
            spinSequence: playSpinSequence,
            winTier: sndWinTier,
            saveItem: sndSaveItem,
            sellItem: sndSellItem,
            error: sndError,
            uiClick: sndUIClick,
        },
    };
})();
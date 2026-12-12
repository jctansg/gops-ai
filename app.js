/**
 * GOPS AI — Game of Pure Strategy in the browser.
 *
 * This module follows one round end to end: the prize deck is shuffled, the
 * human bids, the built-in engine or the configured OpenAI-compatible model
 * bids, the round resolves, and the HUD, prize track and log are repainted
 * from the resulting state. Every model reply is checked against the cards it
 * actually holds, so a wrong or slow endpoint can only fall back to the local
 * engine, never corrupt the game. Static UI copy lives in the HTML through
 * data-i18n attributes; runtime strings go through t() from i18n.js.
 *
 * @module app
 */
import { t, applyStaticI18n } from './i18n.js';


(function () {
  'use strict';

  var TOTAL = 13;

  /** @param {string} sel @returns {Element|null} first match */
  function $(sel) { return document.querySelector(sel); }
  /** @param {string} sel @returns {Array<Element>} every match */
  function $$(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }

  var el = {
    startScreen: $('#startScreen'),
    endScreen: $('#endScreen'),
    startBtn: $('#startBtn'),
    againBtn: $('#againBtn'),
    newBtn: $('#newBtn'),
    overKicker: $('#overKicker'),
    overTitle: $('#overTitle'),
    overBody: $('#overBody'),
    overScore: $('#overScore'),
    youScore: $('#youScore'),
    aiScore: $('#aiScore'),
    youPrizes: $('#youPrizes'),
    aiPrizes: $('#aiPrizes'),
    roundNo: $('#roundNo'),
    roundFill: $('#roundFill'),
    pot: $('#pot'),
    track: $('#track'),
    prizeBig: $('#prizeBig'),
    prizePt: $('#prizePt'),
    youBid: $('#youBid'),
    aiBid: $('#aiBid'),
    statusLine: $('#statusLine'),
    hand: $('#hand'),
    log: $('#log'),
    logCount: $('#logCount'),
    aiHolds: $('#aiHolds'),
    aiThought: $('#aiThought'),
    aiThoughtLabel: $('#aiThoughtLabel'),
    aiThoughtText: $('#aiThoughtText'),
    statusPill: $('#statusPill'),
    statusText: $('#statusText'),
    connectBtn: $('#connectBtn'),
    settingsBtn: $('#settingsBtn'),
    settingsSheet: $('#settingsSheet'),
    toast: $('#toast')
  };

  /* ================= HELPERS — card faces stay A/J/Q/K in every language; player-facing text goes through t(). ================= */

  /** @param {number} v card value 1-13 @returns {string} face label */
  function label(v) {
    return v === 1 ? 'A' : v === 11 ? 'J' : v === 12 ? 'Q' : v === 13 ? 'K' : String(v);
  }

  /** Accessible card name, e.g. "ace (1 point)". @param {number} v @returns {string} */
  function rankName(v) {
    var k = v === 1 ? 'ace' : v === 11 ? 'jack' : v === 12 ? 'queen' : v === 13 ? 'king' : String(v);
    return t('rank.' + k) + ' (' + v + ' ' + (v === 1 ? t('card.point') : t('card.points', { n: v })) + ')';
  }

  function range() {
    var out = [];
    for (var i = 1; i <= TOTAL; i++) out.push(i);
    return out;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function without(arr, v) {
    var i = arr.indexOf(v);
    if (i < 0) return arr.slice();
    var out = arr.slice();
    out.splice(i, 1);
    return out;
  }

  function shuffle(a) {
    var out = a.slice();
    for (var i = out.length - 1; i > 0; i--) {
      var j = (Math.random() * (i + 1)) | 0;
      var t = out[i];
      out[i] = out[j];
      out[j] = t;
    }
    return out;
  }

  /* ================= MODEL SETTINGS (BYOK) — resolveEndpoint() accepts a base URL, a /vN root or a full chat/completions URL. modelReady() is the only gate before a request. ================= */

  var LS_KEY = 'aikit.gopsai';
  var DEFAULT_CFG = {
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    model: 'gpt-4o-mini',
    temperature: 0.3
  };
  var CFG = Object.assign({}, DEFAULT_CFG);

  function saveCfg() {
    try { localStorage.setItem(LS_KEY, JSON.stringify({ cfg: CFG })); } catch (e) {}
  }

  function loadCfg() {
    var d = null;
    try { d = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch (e) { d = null; }
    if (d && d.cfg) CFG = Object.assign({}, DEFAULT_CFG, d.cfg);
    CFG.temperature = Number(CFG.temperature);
    if (!isFinite(CFG.temperature)) CFG.temperature = DEFAULT_CFG.temperature;
  }

  function modelReady() {
    if (!String(CFG.baseUrl || '').trim() || !String(CFG.model || '').trim()) return false;
    if (CFG.apiKey && CFG.apiKey.trim()) return true;
    return !/api\.openai\.com/i.test(CFG.baseUrl);
  }

  function resolveEndpoint(raw) {
    var u = String(raw || '').trim().replace(/\s+/g, '');
    if (!u) return '';
    u = u.replace(/\/+$/, '');
    if (/\/chat\/completions$/i.test(u)) return u;
    if (/\/v\d+[a-z0-9]*$/i.test(u)) return u + '/chat/completions';
    return u + '/v1/chat/completions';
  }

  function modelsEndpoint() {
    return resolveEndpoint(CFG.baseUrl).replace(/\/chat\/completions$/i, '') + '/models';
  }

  function authHeaders(cfg) {
    var h = { 'Content-Type': 'application/json' };
    if (cfg.apiKey && cfg.apiKey.trim()) h.Authorization = 'Bearer ' + cfg.apiKey.trim();
    return h;
  }

  /** @param {Error} err @returns {string} friendly localised error */
  function describeFetchError(err) {
    if (err && err.name === 'AbortError') return t('err.timeout');
    if (err && err.status) return err.message;
    if (err instanceof TypeError) return t('err.cors');
    return (err && err.message) || t('err.generic');
  }

  function shortError(err) {
    return String((err && err.message) || err || 'unknown error').slice(0, 180);
  }

  async function chat(messages, opts) {
    opts = opts || {};
    var url = resolveEndpoint(CFG.baseUrl);
    if (!url) throw new Error(t('err.noEndpoint'));
    var body = {
      model: CFG.model,
      messages: messages,
      temperature: opts.temperature != null ? opts.temperature : Number(CFG.temperature),
      max_tokens: opts.maxTokens || 160,
      stream: false
    };
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 20000) : null;
    var res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: authHeaders(CFG),
        body: JSON.stringify(body),
        signal: ctrl ? ctrl.signal : undefined
      });
    } catch (err) {
      if (timer) clearTimeout(timer);
      throw new Error(describeFetchError(err));
    }
    if (timer) clearTimeout(timer);
    if (!res.ok) {
      var detail = '';
      try {
        var txt = await res.text();
        try {
          var j = JSON.parse(txt);
          detail = (j && j.error && (j.error.message || j.error)) || j.message || '';
        } catch (e2) { detail = txt; }
      } catch (e3) {}
      var err = new Error(t('err.request', { n: res.status }) + (detail ? ': ' + String(detail).slice(0, 240) : ''));
      err.status = res.status;
      throw err;
    }
    var data;
    try { data = await res.json(); }
    catch (e4) { throw new Error(t('err.notJson')); }
    var msg = data && data.choices && data.choices[0] && data.choices[0].message;
    var content = msg ? msg.content : '';
    if (Array.isArray(content)) {
      content = content.map(function (c) { return (c && (c.text || c.content)) || ''; }).join('');
    }
    content = String(content || '').trim();
    if (!content) throw new Error(t('err.emptyReply'));
    return content;
  }

  /* ================= PROMPT, PARSING, ASKING — the prompt is a protocol for the model and stays in English; askModel() only accepts a card the model still holds. ================= */

  function sortedLabels(hand) {
    return hand.slice().sort(function (a, b) { return a - b; }).map(label).join(', ') || 'none';
  }

  function rankValue(x) {
    if (x == null) return null;
    if (typeof x === 'number') {
      return x >= 1 && x <= 13 && x === Math.floor(x) ? x : null;
    }
    var s = String(x).trim().toUpperCase();
    var map = { A: 1, J: 11, Q: 12, K: 13 };
    if (map[s]) return map[s];
    var n = Number(s);
    return n >= 1 && n <= 13 && n === Math.floor(n) ? n : null;
  }

  function parseBidReply(raw) {
    var s = String(raw || '').replace(/```(?:json)?/gi, '').trim();
    var obj = null;
    var start = s.indexOf('{');
    if (start >= 0) {
      var depth = 0, end = -1;
      for (var i = start; i < s.length; i++) {
        if (s[i] === '{') depth++;
        else if (s[i] === '}') { depth--; if (!depth) { end = i; break; } }
      }
      if (end > start) { try { obj = JSON.parse(s.slice(start, end + 1)); } catch (e) { obj = null; } }
    }
    var bid = null;
    var thought = '';
    if (obj) {
      var v = obj.bid != null ? obj.bid : obj.card != null ? obj.card : obj.play != null ? obj.play : obj.value;
      bid = rankValue(v);
      thought = String(obj.thought || obj.reason || obj.why || '').slice(0, 160);
    }
    if (bid == null) {
      var m = s.match(/"bid"\s*:\s*"?([0-9]{1,2}|[ajqk])\b/i) || s.match(/\b(1[0-3]|[1-9]|[ajqk])\b/i);
      if (m) bid = rankValue(m[1]);
    }
    return { bid: bid, thought: thought, raw: s.slice(0, 40) };
  }

  function aiPrompt(prize, aiHand, humanHand, future) {
    var unseen = future.length ? sortedLabels(future) : 'none';
    var history = S.history.length
      ? S.history.map(function (h, i) {
          return 'Round ' + (i + 1) + ': prize ' + label(h.prize) +
            ', AI bid ' + label(h.ai) + ', human bid ' + label(h.you) + ' — ' +
            (h.winner === 'you' ? 'human +' + h.prize : h.winner === 'ai' ? 'AI +' + h.prize : 'tie, prize lost');
        }).join('\n')
      : 'No rounds played yet.';
    return [
      'You are the AI player in GOPS (Game of Pure Strategy, also called Goofspiel), a simultaneous bidding card game.',
      '',
      'Rules:',
      '- 13 prize cards, values 1 to 13, are turned up one per round.',
      '- Each player starts with one card of each value 1 to 13. Each round both sides bid one card at the same time.',
      '- The higher bid takes the prize points. Equal bids are a tie: no points are scored and both cards are lost.',
      '- After 13 rounds, the higher point total wins.',
      '',
      'Card values: A=1, J=11, Q=12, K=13.',
      'Round ' + (S.drawn + 1) + ' of 13.',
      'Current prize: ' + prize + ' points.',
      'Your remaining cards: ' + sortedLabels(aiHand) + '.',
      'Human remaining cards before this bid: ' + sortedLabels(humanHand) + '.',
      'Prizes still face down (order unknown): ' + unseen + '.',
      'Score: AI ' + S.aiScore + ', human ' + S.youScore + '.',
      'Rounds so far:',
      history,
      '',
      'Choose one card from your remaining cards to bid now. You cannot bid a card you no longer hold.',
      'Reply with one JSON object and nothing else: {"bid": <number 1-13 from your hand>, "thought": "<12 words at most>"}'
    ].join('\n');
  }

  async function askModel(prize, aiHand, humanHand, future) {
    var msgs = [
      { role: 'system', content: 'You are a precise GOPS bidding agent. Reply with JSON only.' },
      { role: 'user', content: aiPrompt(prize, aiHand, humanHand, future) }
    ];
    for (var attempt = 1; attempt <= 3; attempt++) {
      var raw = await chat(msgs, { maxTokens: 160 });
      var parsed = parseBidReply(raw);
      if (parsed.bid != null && aiHand.indexOf(parsed.bid) >= 0) {
        return { bid: parsed.bid, thought: parsed.thought };
      }
      var shown = parsed.bid != null ? label(parsed.bid) : (parsed.raw || 'no card');
      say(t('note.reask', { card: shown }));
      msgs.push({ role: 'assistant', content: String(raw).slice(0, 300) });
      msgs.push({
        role: 'user',
        content: 'That card is not in your hand. Your remaining cards are ' + sortedLabels(aiHand) +
          '. Reply with JSON only, for example {"bid": ' + aiHand[0] + '}.'
      });
    }
    throw new Error('the model sent no card from its hand');
  }

  /* ============================================================ *
 * AI — BUILT-IN ENGINE: both hands are public, so cards are spent in
 * proportion to the prize value; the last prize gets the surest card.
   * Both hands are public information in GOPS: each side starts with
   * A-K and spent cards are visible. The AI spends cards in proportion
   * to the prize: a 13-point prize gets the strongest card, a 1-point
   * prize gets the weakest. It reads the opponent's remaining hand, so
   * its bid is the cheapest card with the win chance the prize deserves.
   */

  function aiChoose(prize, hand, opp, future, diff) {
    if (!hand.length) return 0;

    var n = opp.length || 1;
    // The share of the hand a prize should win. The last prize takes
    // the surest card, because no future round needs it.
    var target = future.length ? prize / 13 : 1;
    var best = hand[0];
    var bestD = Infinity;

    for (var i = 0; i < hand.length; i++) {
      var c = hand[i];
      var wins = 0;
      for (var j = 0; j < opp.length; j++) {
        if (opp[j] < c) wins++;
      }
      // Distance from the target win chance, with a light nudge toward
      // a card near the prize value and a little unpredictability.
      var d = Math.abs(wins / n - target) +
              Math.abs(c - prize) * 0.01 +
              Math.random() * 0.05;
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  }

  /* ================= GAME STATE — S is rebuilt per game; timers are tracked so New game cancels pending reveals. ================= */

  var S = null;
  var timers = [];

  function later(fn, ms) {
    timers.push(setTimeout(fn, ms));
  }

  function clearTimers() {
    for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]);
    timers = [];
  }

  function newState() {
    return {
      order: shuffle(range()),
      drawn: 0,
      hand: range(),
      aiHand: range(),
      youScore: 0,
      aiScore: 0,
      youWon: 0,
      aiWon: 0,
      ties: 0,
      history: [],
      phase: 'idle',
      youBid: null,
      aiBid: null,
      revealed: false,
      thought: '',
      note: ''
    };
  }

  function currentPrize() {
    return S && S.drawn < TOTAL ? S.order[S.drawn] : 1;
  }

  function say(text) {
    el.statusLine.textContent = text;
  }

  /** @param {number} n @returns {string} localised "n prizes" */
  function plural(n) { return t(n === 1 ? 'count.prizeOne' : 'count.prizeMany', { n: n }); }

  /* ================= RENDER — track, hand, bids, log and status are pure functions of S; a resolved round keeps its prize until the next round starts. ================= */

  function buildTrack() {
    var html = '';
    for (var i = 0; i < TOTAL; i++) html += '<li class="pending"></li>';
    el.track.innerHTML = html;
  }

  function buildHand() {
    var html = '';
    for (var v = 1; v <= TOTAL; v++) {
      html += '<button class="pcard" type="button" data-v="' + v + '" aria-label="' + t('aria.bid', { rank: rankName(v) }) + '">' +
        '<span class="rk">' + label(v) + '</span>' +
        '<span class="suit">♠</span>' +
        '</button>';
    }
    el.hand.innerHTML = html;
  }

  function renderTrack() {
    var items = el.track.children;
    for (var i = 0; i < TOTAL; i++) {
      var li = items[i];
      if (!li) continue;
      li.className = '';
      li.textContent = '';
      li.removeAttribute('title');
      if (i < S.drawn) {
        var h = S.history[i];
        if (!h) continue;
        li.textContent = label(h.prize);
        li.className = h.winner;
        li.title = t('track.done', { card: label(h.prize), who: h.winner === 'you' ? t('track.you') : h.winner === 'ai' ? t('track.ai') : t('track.tie') });
      } else if (i === S.drawn && S.drawn < TOTAL && S.phase !== 'resolved' && S.phase !== 'over') {
        li.className = 'current';
        li.textContent = label(S.order[i]);
        li.title = t('track.current');
      } else {
        li.className = 'pending';
      }
    }
  }

  function renderHand() {
    var buttons = el.hand.querySelectorAll('.pcard');
    for (var i = 0; i < buttons.length; i++) {
      var b = buttons[i];
      var v = Number(b.dataset.v);
      var has = S.hand.indexOf(v) >= 0;
      // Only spent cards look spent. Input is blocked by the phase check.
      b.disabled = !has;
      b.classList.toggle('played', !has);
      b.setAttribute('aria-label', t('aria.bid', { rank: rankName(v) }) + (has ? '' : t('aria.played')));
    }
  }

  function lastHistory() {
    return S.history.length ? S.history[S.history.length - 1] : null;
  }

  function renderBids() {
    if (S.youBid) {
      el.youBid.innerHTML = '<span class="rk">' + label(S.youBid) + '</span><span class="suit">♠</span>';
      el.youBid.dataset.empty = 'false';
    } else {
      el.youBid.innerHTML = '<span class="q">—</span>';
      el.youBid.dataset.empty = 'true';
    }

    if (S.revealed && S.aiBid) {
      el.aiBid.innerHTML = '<span class="rk">' + label(S.aiBid) + '</span><span class="suit">♣</span>';
      el.aiBid.dataset.empty = 'false';
    } else {
      el.aiBid.innerHTML = '<span class="q">?</span>';
      el.aiBid.dataset.empty = 'true';
    }

    var last = lastHistory();
    var showWin = !!last && (S.phase === 'resolved' || S.phase === 'over');
    el.youBid.classList.toggle('win', showWin && last.winner === 'you');
    el.aiBid.classList.toggle('win', showWin && last.winner === 'ai');
  }

  function renderLog() {
    if (!S.history.length) {
      el.log.innerHTML = '<li class="logEmpty">' + t('log.empty') + '</li>';
      el.logCount.textContent = '0 / 13';
      return;
    }
    var rows = S.history.map(function (h, i) { return { h: h, i: i }; }).reverse();
    el.log.innerHTML = rows.map(function (row) {
      var h = row.h;
      var tag = h.winner === 'you' ? t('log.you', { n: h.prize }) : h.winner === 'ai' ? t('log.ai', { n: h.prize }) : t('log.tie');
      return '<li class="logRow ' + h.winner + '">' +
        '<span class="lgR">R' + (row.i + 1) + '</span>' +
        '<span class="lgMid"><b>' + label(h.prize) + '</b> · ' + label(h.you) + ' vs ' + label(h.ai) + '</span>' +
        '<span class="lgTag">' + tag + '</span>' +
        '</li>';
    }).join('');
    el.logCount.textContent = S.history.length + ' / 13';
  }

  function renderAiHolds() {
    if (!S.aiHand.length) {
      el.aiHolds.textContent = t('ai.empty');
      return;
    }
    var sorted = S.aiHand.slice().sort(function (a, b) { return a - b; });
    /* Lead and card list are separate spans so the list can drop to its own
       line on narrow screens without changing the sentence on desktop. */
    el.aiHolds.innerHTML = '<span class="aiHoldsLead">' + t('ai.holdsLead') + '</span> ' +
      '<span class="aiHoldsCards">' + esc(sorted.map(label).join(' · ')) + '</span>';
  }

  function render() {
    if (!S) return;

    el.youScore.textContent = S.youScore;
    el.aiScore.textContent = S.aiScore;
    el.youPrizes.textContent = plural(S.youWon);
    el.aiPrizes.textContent = plural(S.aiWon);

    var last = lastHistory();
    // While a round's result is on screen, keep showing that round's
    // prize and number. The next prize appears when the next round starts.
    var settling = S.phase === 'resolved' && !!last;

    el.roundNo.textContent = S.drawn >= TOTAL
      ? t('st.allRounds')
      : t('st.round', { n: settling ? S.drawn : S.drawn + 1 });
    el.roundFill.style.width = (S.drawn / TOTAL * 100) + '%';
    el.pot.textContent = S.drawn >= TOTAL ? t('st.allDrawn') : t('st.pot', { n: TOTAL - S.drawn });

    var p = settling ? last.prize
      : S.drawn < TOTAL ? S.order[S.drawn]
      : (last ? last.prize : 1);
    el.prizeBig.textContent = label(p);
    el.prizePt.textContent = p === 1 ? t('card.point') : t('card.points', { n: p });
    el.prizeBig.classList.toggle('muted', S.drawn >= TOTAL);

    renderTrack();
    renderHand();
    renderBids();
    renderLog();
    renderAiHolds();
    renderThought();
  }

  function renderThought() {
    if (!S.note && !S.thought) {
      el.aiThought.hidden = true;
      el.aiThoughtText.textContent = '';
      return;
    }
    el.aiThought.hidden = false;
    el.aiThoughtLabel.textContent = S.note ? t('thought.note') : t('thought.label');
    el.aiThoughtText.textContent = S.note || ('“' + S.thought + '” — ' + (CFG.model || t('hud.ai')));
  }

  /* ================= FLOW — a round is a state machine: playing → resolving → resolved → playing. The human's card leaves S.hand before the model is asked, but the model sees the earlier hand, so it cannot "see" the play. ================= */

  function startGame() {
    clearTimers();
    S = newState();
    el.startScreen.hidden = true;
    el.endScreen.hidden = true;
    buildTrack();
    buildHand();
    S.phase = 'playing';
    render();
    say(t('st.prizeUp', { card: label(currentPrize()) }));
  }

  function showStart() {
    clearTimers();
    S = newState();
    buildTrack();
    buildHand();
    render();
    el.endScreen.hidden = true;
    el.startScreen.hidden = false;
  }

  function playCard(v) {
    if (!S || S.phase !== 'playing' || S.hand.indexOf(v) < 0) return;

    var prize = currentPrize();
    var future = S.order.slice(S.drawn + 1);
    var diff = S.youScore - S.aiScore;
    // The AI must choose without seeing this bid, so keep the hand from
    // before the play. The prompt never contains the human's chosen card.
    var humanHand = S.hand.slice();
    var st = S;

    S.phase = 'resolving';
    S.youBid = v;
    S.hand = without(S.hand, v);
    S.aiBid = null;
    S.revealed = false;
    S.thought = '';
    S.note = '';
    render();

    if (modelReady()) {
      say(t('st.thinking', { model: CFG.model }));
      askModel(prize, S.aiHand.slice(), humanHand, future).then(function (res) {
        if (S !== st || S.phase !== 'resolving') return;
        finishTurn(res.bid, res.thought, '');
      }).catch(function (err) {
        if (S !== st || S.phase !== 'resolving') return;
        var fallback = aiChoose(prize, S.aiHand.slice(), humanHand, future, diff);
        finishTurn(fallback, '', t('note.modelError', { detail: shortError(err) }));
      });
      return;
    }

    say(t('st.youBid', { card: label(v) }));
    var pick = aiChoose(prize, S.aiHand.slice(), humanHand, future, diff);
    later(function () {
      if (S === st && S.phase === 'resolving') finishTurn(pick, '', '');
    }, 420);
  }

  function finishTurn(pick, thought, note) {
    if (!S || S.phase !== 'resolving') return;
    S.aiBid = pick;
    S.aiHand = without(S.aiHand, pick);
    S.thought = thought || '';
    S.note = note || '';
    S.revealed = false;
    render();
    later(reveal, 380);
  }

  function reveal() {
    if (!S || S.phase !== 'resolving') return;

    S.revealed = true;
    var prize = S.order[S.drawn];
    var you = S.youBid;
    var ai = S.aiBid;
    var winner = 'tie';

    if (you > ai) {
      S.youScore += prize;
      S.youWon++;
      winner = 'you';
    } else if (ai > you) {
      S.aiScore += prize;
      S.aiWon++;
      winner = 'ai';
    } else {
      S.ties++;
    }

    S.history.push({ prize: prize, you: you, ai: ai, winner: winner });
    S.drawn++;
    S.phase = 'resolved';
    render();

    var word = prize === 1 ? t('card.point') : t('card.points', { n: prize });
    var line = { you: label(you), ai: label(ai), points: word };
    if (winner === 'you') say(t('st.resultYou', line));
    else if (winner === 'ai') say(t('st.resultAi', line));
    else say(t('st.resultTie', line));

    later(nextRound, 1150);
  }

  function nextRound() {
    if (!S) return;
    if (S.drawn >= TOTAL) {
      finish();
      return;
    }
    S.phase = 'playing';
    S.youBid = null;
    S.aiBid = null;
    S.revealed = false;
    S.thought = '';
    S.note = '';
    render();
    say(t('st.prizeUp', { card: label(S.order[S.drawn]) }));
  }

  function finish() {
    S.phase = 'over';
    render();

    var diff = S.youScore - S.aiScore;
    var burned = 91 - S.youScore - S.aiScore;

    el.overKicker.textContent = diff > 0 ? t('end.kickYou') : diff < 0 ? t('end.kickAi') : t('end.kickDraw');
    el.overTitle.textContent = diff > 0 ? t('end.win') : diff < 0 ? t('end.lose') : t('end.draw');
    el.overBody.textContent = t('end.body', { you: S.youScore, rest: burned > 0 ? t('end.burned', { n: burned }) : t('end.all') });

    el.overScore.innerHTML =
      '<div class="fs you"><span>' + t('hud.you') + '</span><b>' + S.youScore + '</b><small>' +
        plural(S.youWon) + '</small></div>' +
      '<div class="fs ai"><span>' + t('hud.ai') + '</span><b>' + S.aiScore + '</b><small>' +
        plural(S.aiWon) + '</small></div>';

    el.endScreen.hidden = false;
    el.againBtn.focus();
  }

  /* ================= SETTINGS SHEET & TOASTS — Test uses a temporary CFG so testing never overwrites the saved endpoint. ================= */

  var toastTimer = null;

  function toast(msg, ms) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, ms || 2800);
  }

  function syncAiLabels() {
    var ready = modelReady();
    el.statusText.textContent = ready ? (CFG.model || 'Model') : t('status.builtin');
    el.statusPill.classList.toggle('on', ready);
    el.statusPill.hidden = !ready;
    el.settingsBtn.hidden = !ready;
    el.connectBtn.hidden = ready;
  }

  function openSettings() {
    $('#cfgUrl').value = CFG.baseUrl || '';
    $('#cfgKey').value = CFG.apiKey || '';
    $('#cfgModel').value = CFG.model || '';
    $('#cfgTemp').value = String(CFG.temperature);
    $('#cfgTempVal').textContent = Number(CFG.temperature).toFixed(2);
    $('#cfgResolved').textContent = resolveEndpoint(CFG.baseUrl) || '—';
    $('#testResult').textContent = '';
    $('#testResult').className = 'testResult';
    $('#modelChips').hidden = true;
    $('#modelChips').innerHTML = '';
    $('#cfgKey').type = 'password';
    $(`#toggleKey`).textContent = t('btn.show');
    el.settingsSheet.hidden = false;
    try { $('#cfgUrl').focus({ preventScroll: true }); } catch (e) {}
  }

  function closeSettings() {
    el.settingsSheet.hidden = true;
  }

  function saveSettings() {
    CFG = {
      baseUrl: $('#cfgUrl').value.trim() || DEFAULT_CFG.baseUrl,
      apiKey: $('#cfgKey').value,
      model: $('#cfgModel').value.trim() || DEFAULT_CFG.model,
      temperature: Number($('#cfgTemp').value)
    };
    saveCfg();
    syncAiLabels();
    closeSettings();
    toast(modelReady()
      ? t('set.savedModel', { model: CFG.model })
      : t('set.savedBuiltin'));
  }

  async function testConnection() {
    var btn = $('#testConn'), out = $('#testResult');
    var cfg = {
      baseUrl: $('#cfgUrl').value.trim(),
      apiKey: $('#cfgKey').value,
      model: $('#cfgModel').value.trim(),
      temperature: 0.2
    };
    if (!cfg.baseUrl || !cfg.model) {
      out.textContent = t('set.testMissing');
      out.className = 'testResult bad';
      return;
    }
    var prev = CFG;
    CFG = cfg;
    btn.disabled = true;
    out.textContent = t('set.testing');
    out.className = 'testResult';
    try {
      await chat([{ role: 'user', content: 'Reply with the single word: ready' }], { maxTokens: 12, temperature: 0 });
      out.textContent = t('set.testOk');
      out.className = 'testResult ok';
    } catch (err) {
      out.textContent = describeFetchError(err);
      out.className = 'testResult bad';
    } finally {
      CFG = prev;
      btn.disabled = false;
    }
  }

  async function fetchModels() {
    var btn = $('#fetchModels'), box = $('#modelChips');
    var baseUrl = $('#cfgUrl').value.trim();
    if (!baseUrl) {
      toast(t('set.addUrl'));
      return;
    }
    var url = resolveEndpoint(baseUrl).replace(/\/chat\/completions$/i, '') + '/models';
    var cfg = { apiKey: $('#cfgKey').value };
    btn.disabled = true;
    try {
      var res = await fetch(url, { headers: authHeaders(cfg) });
      if (!res.ok) throw new Error(t('err.request', { n: res.status }));
      var data = await res.json();
      var ids = (data && data.data ? data.data : [])
        .map(function (m) { return m && m.id; })
        .filter(Boolean)
        .slice(0, 60);
      if (!ids.length) {
        toast(t('set.noModels'));
        return;
      }
      box.innerHTML = ids.map(function (id) {
        return '<button type="button" data-model="' + esc(id) + '">' + esc(id) + '</button>';
      }).join('');
      box.hidden = false;
      box.querySelectorAll('button').forEach(function (b) {
        b.onclick = function () { $('#cfgModel').value = b.dataset.model; };
      });
    } catch (err) {
      toast(describeFetchError(err));
    } finally {
      btn.disabled = false;
    }
  }

  /* ============================================================ *
 * PAGE CHROME — SHARE, LANGUAGE, CONTACT
 * navigator.share is used when the browser offers a native share sheet;
 * otherwise the URL is copied. The language menu navigates to a sibling
 * HTML page; the contact form posts only when the user sends it.
 * ============================================================ */
  /** @returns {Promise<void>} share this page, with a clipboard fallback */
  async function sharePage() {
    try {
      if (navigator.share) await navigator.share({ title: document.title, text: t('brand.sub'), url: location.href });
      else { await navigator.clipboard.writeText(location.href); toast(t('nav.copied')); }
    } catch (e) { /* the share sheet was dismissed */ }
  }

  /** Mark the active page in the language menu. @returns {void} */
  function markLang() {
    const cur = location.pathname.split('/').pop() || 'index.html';
    $$('#langMenu li').forEach(function (li) {
      li.setAttribute('aria-selected', li.dataset.value === cur ? 'true' : 'false');
    });
  }

  /** Wire the language selector: toggle, navigate and outside click. */
  function wireLang() {
    const btn = $('#langBtn'), menu = $('#langMenu');
    if (!btn || !menu) return;
    markLang();
    btn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      const open = menu.hidden;
      menu.hidden = !open;
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    $$('#langMenu li').forEach(function (li) {
      li.addEventListener('click', function () { location.href = li.dataset.value; });
    });
    document.addEventListener('click', function (ev) {
      if (!menu.hidden && !btn.contains(ev.target) && !menu.contains(ev.target)) {
        menu.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  /** Wire the contact sheet opened from the footer icon. @returns {void} */
  function wireContact() {
    const sheet = $('#contactSheet'), form = $('#contactForm');
    const status = $('#contactStatus'), send = $('#cfSend');
    if (!sheet || !form || !status) return;
    const close = function () { sheet.hidden = true; };
    $$('[data-contact-open]').forEach(function (b) {
      b.addEventListener('click', function () {
        status.hidden = true; status.textContent = ''; status.className = 'cStatus';
        sheet.hidden = false;
        const n = $('#cfName'); if (n) n.focus();
      });
    });
    $$('[data-close-contact]').forEach(function (b) { b.addEventListener('click', close); });
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      function note(msg, ok) {
        status.hidden = false; status.textContent = msg;
        status.className = 'cStatus ' + (ok ? 'ok' : 'err');
      }
      const name = $('#cfName').value.trim(), email = $('#cfEmail').value.trim();
      const message = $('#cfMessage').value.trim();
      if (!name) { note(t('contact.errName'), false); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { note(t('contact.errEmail'), false); return; }
      if (message.length < 10) { note(t('contact.errMessage'), false); return; }
      send.disabled = true;
      const label = send.querySelector('span'), old = label ? label.textContent : '';
      if (label) label.textContent = t('contact.sending');
      try {
        const body = new URLSearchParams({
          name: name, email: email, message: message,
          website: form.querySelector('[name="website"]').value || ''
        });
        const res = await fetch('https://jctansg.alwaysdata.net/contact/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
          body: body
        });
        const data = await res.json().catch(function () { return {}; });
        if (res.ok && data.ok) { form.reset(); note(t('contact.success'), true); setTimeout(close, 2200); }
        else note(t('contact.error'), false);
      } catch (e) { note(t('contact.error'), false); }
      finally { send.disabled = false; if (label) label.textContent = old; }
    });
  }

  /** Reveal or hide the round log on small screens. @returns {void} */
  function wireLog() {
    const btn = $('#logToggle'), panel = $('#logPanel');
    if (!btn || !panel) return;
    btn.addEventListener('click', function () {
      const open = !panel.classList.contains('open');
      panel.classList.toggle('open', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  wireLang();
  wireContact();
  wireLog();

  /* ========================================================== *
   * WIRING — every listener is attached once, after translation.
   * ========================================================== */

  const shareBtn = $('#shareBtn'), footShare = $('#footShare');
  if (shareBtn) shareBtn.onclick = sharePage;
  if (footShare) footShare.onclick = sharePage;

  el.startBtn.onclick = startGame;
  el.againBtn.onclick = startGame;
  el.newBtn.onclick = showStart;
  el.connectBtn.onclick = openSettings;
  el.settingsBtn.onclick = openSettings;
  el.statusPill.onclick = openSettings;

  $('#settingsForm').addEventListener('submit', function (ev) {
    ev.preventDefault();
    saveSettings();
  });
  document.querySelectorAll('[data-close-settings]').forEach(function (b) {
    b.onclick = closeSettings;
  });
  $('#cfgTemp').oninput = function () {
    $('#cfgTempVal').textContent = Number($('#cfgTemp').value).toFixed(2);
  };
  $('#cfgUrl').oninput = function () {
    $('#cfgResolved').textContent = resolveEndpoint($('#cfgUrl').value) || '—';
  };
  $('#toggleKey').onclick = function () {
    var k = $('#cfgKey');
    k.type = k.type === 'password' ? 'text' : 'password';
    $('#toggleKey').textContent = k.type === 'password' ? t('btn.show') : t('btn.hide');
  };
  $('#testConn').onclick = testConnection;
  $('#fetchModels').onclick = fetchModels;

  el.hand.addEventListener('click', function (ev) {
    var b = ev.target.closest ? ev.target.closest('.pcard') : null;
    if (b) playCard(Number(b.dataset.v));
  });

  var KEYMAP = {
    a: 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7,
    '8': 8, '9': 9, '0': 10, j: 11, q: 12, k: 13
  };

  document.addEventListener('keydown', function (ev) {
    if (!el.settingsSheet.hidden) {
      if (ev.key === 'Escape') closeSettings();
      return;
    }
    if (!el.startScreen.hidden) {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        startGame();
      }
      return;
    }
    if (!el.endScreen.hidden) {
      if (ev.key === 'Enter') { ev.preventDefault(); startGame(); }
      return;
    }
    if (!$('#contactSheet').hidden && ev.key === 'Escape') { $('#contactSheet').hidden = true; return; }
    if (!S || S.phase !== 'playing') return;
    var tag = (ev.target && ev.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    var v = KEYMAP[String(ev.key).toLowerCase()];
    if (v && S.hand.indexOf(v) >= 0) {
      ev.preventDefault();
      playCard(v);
    }
  });

  // A small hook for tests and curious players.
  window.__GOPS = {
    start: startGame,
    play: playCard,
    aiChoose: aiChoose,
    settings: openSettings,
    get state() { return S; },
    get cfg() { return CFG; }
  };

  /* Translate static markup before any dynamic render. */
  applyStaticI18n();
  loadCfg();
  syncAiLabels();
  showStart();
})();


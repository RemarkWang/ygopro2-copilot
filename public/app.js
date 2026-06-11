// YGOPro2 Copilot — frontend
// Polls /api/events (SSE) and renders sidebar from hand-state.json

// ── Constants ─────────────────────────────────────────────────
const DECK_API = '/api/deck/kt';
const EVENTS_API = '/api/events';
const POLL_INTERVAL = 1500; // fallback if SSE fails

// Location flags (ocgcore)
const LOC = { DECK: 1, HAND: 2, MONSTER: 4, SPELL: 8, GRAVE: 16, EXTRA: 64, BANISHED: 32 };

// Phase labels
const PHASE_LABEL = { 1: '抽卡', 2: '主阶段1', 4: '战斗', 8: '战斗步', 16: '伤步', 32: '伤后', 64: '主阶段2', 256: '结束' };

// Role → CSS class / color
const ROLE_CLASS = {
  starter: 'starter', extender: 'starter', 'handtrap-extender': 'handtrap',
  handtrap: 'handtrap', counter: 'counter', 'synchro-target': 'synchro-target',
  endboard: 'endboard', 'spell-engine': 'spell-engine', engine: 'spell-engine'
};

// ── State ──────────────────────────────────────────────────────
let deck = null;       // KT knowledge JSON
let state = null;      // latest hand-state.json
let prevStateStr = '';
let sseConnected = false;

// ── Boot ───────────────────────────────────────────────────────
async function boot() {
  try {
    const r = await fetch(DECK_API);
    deck = await r.json();
  } catch (e) {
    console.error('Failed to load deck knowledge:', e);
  }
  connectSSE();
}

function connectSSE() {
  const es = new EventSource(EVENTS_API);
  es.onopen = () => { sseConnected = true; setConn('online'); };
  es.onmessage = (e) => {
    if (e.data === '' || e.data.startsWith(':')) return;
    try {
      const parsed = JSON.parse(e.data);
      if (parsed.error) { setConn('stale'); return; }
      const str = JSON.stringify(parsed);
      if (str !== prevStateStr) {
        prevStateStr = str;
        state = parsed;
        render();
      }
      setConn('online');
    } catch { setConn('stale'); }
  };
  es.onerror = () => {
    sseConnected = false;
    setConn('offline');
    es.close();
    setTimeout(connectSSE, 3000);
  };
}

function setConn(status) {
  const dot = document.getElementById('conn-dot');
  const lbl = document.getElementById('conn-label');
  dot.className = `dot ${status}`;
  lbl.textContent = status === 'online' ? '已连接' : status === 'stale' ? '等待游戏' : '未连接';
}

// ── Main Render ────────────────────────────────────────────────
function render() {
  if (!state) return;
  renderHeader();
  renderLP();
  renderHand();
  renderField();
  renderInteractions();
  const matched = renderRoutes();
  renderCoach(matched);
  renderMatchup();
  renderChainPanel();
}

// ── Header ─────────────────────────────────────────────────────
function renderHeader() {
  const { duel } = state;
  const turnText = duel ? `T${duel.turn} · ${duel.isFirst ? '先攻' : '后攻'}` : '—';
  document.getElementById('turn-info').textContent = turnText;

  const phase = duel?.phase || '';
  const phaseBadge = document.getElementById('phase-badge');
  phaseBadge.textContent = PHASE_LABEL[duel?.phaseCode] || phase || '—';
  phaseBadge.className = `badge ${phaseClass(duel?.phaseCode, duel?.currentMessage)}`;

  const coachTag = document.getElementById('coach-turn-tag');
  if (duel) {
    coachTag.textContent = duel.isFirst ? '先攻' : '后攻';
    coachTag.className = `tag ${duel.isFirst ? 'first' : 'second'}`;
  }
}

function phaseClass(code, msg) {
  if (msg === 'SelectChain') return 'chain';
  if (code === 2 || code === 64) return 'main1';
  if (code === 4 || code === 8) return 'battle';
  if (code === 256) return 'end';
  return '';
}

// ── LP ─────────────────────────────────────────────────────────
function renderLP() {
  const players = state.duel?.players || [];
  const me = players[0];
  const opp = players[1];
  if (me) {
    document.getElementById('my-name').textContent = me.name || '我方';
    const v = document.getElementById('my-lp');
    v.textContent = me.life ?? 8000;
    v.className = 'lp-value' + (me.life < 1000 ? ' critical' : me.life < 3000 ? ' low' : '');
  }
  if (opp) {
    document.getElementById('opp-name').textContent = opp.name || '对方';
    const v = document.getElementById('opp-lp');
    v.textContent = opp.life ?? 8000;
    v.className = 'lp-value' + (opp.life < 1000 ? ' critical' : opp.life < 3000 ? ' low' : '');
  }
}

// ── Hand ───────────────────────────────────────────────────────
function renderHand() {
  const cards = (state.cards || []).filter(c => c.controller === 0 && c.location === LOC.HAND);
  const el = document.getElementById('hand-cards');
  const cnt = document.getElementById('hand-count');
  cnt.textContent = cards.length;
  cnt.className = `count-badge ${cards.length > 0 ? 'has-items' : ''}`;
  el.innerHTML = cards.map(c => cardItemHTML(c)).join('');
}

function cardItemHTML(c, mini = false) {
  const info = deck?.cardRoles?.[String(c.id)];
  const role = info?.role || 'unknown';
  const cls = ROLE_CLASS[role] || 'unknown';
  const note = info?.note || '';
  return `<div class="card-item ${cls}">
    <span class="card-name" title="${note}">${c.name || '未知卡片'}</span>
    <span class="card-meta">${info ? roleLabel(role) : ''}</span>
  </div>`;
}

function roleLabel(role) {
  const map = {
    starter: '展开', extender: '延伸', handtrap: '手坑', counter: '反制',
    'synchro-target': '同调', endboard: '终端', 'spell-engine': '魔法', engine: '引擎',
    'handtrap-extender': '反应'
  };
  return map[role] || '';
}

// ── Field ──────────────────────────────────────────────────────
function renderField() {
  const cards = state.cards || [];
  const zones = state.zones || {};

  const myM  = cards.filter(c => c.controller === 0 && c.location === LOC.MONSTER);
  const myS  = cards.filter(c => c.controller === 0 && c.location === LOC.SPELL);
  const oppM = cards.filter(c => c.controller === 1 && c.location === LOC.MONSTER);
  const oppS = cards.filter(c => c.controller === 1 && c.location === LOC.SPELL);

  document.getElementById('my-monsters').innerHTML = myM.map(c => cardItemHTML(c, true)).join('') || '<div class="empty-tip">无</div>';
  document.getElementById('my-spells').innerHTML   = myS.map(c => cardItemHTML(c, true)).join('') || '<div class="empty-tip">无</div>';
  document.getElementById('opp-monsters').innerHTML = oppM.map(c => cardItemHTML(c, true)).join('') || '<div class="empty-tip">无</div>';
  document.getElementById('opp-spells').innerHTML   = oppS.map(c => cardItemHTML(c, true)).join('') || '<div class="empty-tip">无</div>';

  document.getElementById('my-grave').textContent  = `墓地: ${zones['0']?.grave ?? 0}`;
  document.getElementById('my-banish').textContent = `除外: ${zones['0']?.banished ?? 0}`;
  document.getElementById('opp-grave').textContent  = `对方墓地: ${zones['1']?.grave ?? 0}`;
  document.getElementById('opp-banish').textContent = `对方除外: ${zones['1']?.banished ?? 0}`;
}

// ── Interactions ───────────────────────────────────────────────
function renderInteractions() {
  const interactions = state.interactions || [];
  const el = document.getElementById('interaction-list');
  const cnt = document.getElementById('interaction-count');
  cnt.textContent = interactions.length;
  cnt.className = `count-badge ${interactions.length > 0 ? 'has-items' : ''}`;

  if (!interactions.length) {
    el.innerHTML = '<div class="empty-tip">暂无手坑命中记录</div>';
    return;
  }

  el.innerHTML = interactions.map(ix => {
    const tableEntry = deck?.interactionTable?.[ix.trap] || {};
    const advice = tableEntry.advice || '';
    const conf = ix.confidence === 'direct-target' ? 'high-conf' : 'med-conf';
    const turnLabel = ix.turn ? `T${ix.turn}` : '';
    const phaseLabel = ix.phase ? ix.phase : '';
    return `<div class="interaction-item ${conf} anim-in">
      <div class="interaction-header">
        <span class="interaction-trap">${ix.trap || '未知手坑'}</span>
        <span class="interaction-arrow">→</span>
        <span class="interaction-hit">${ix.hitCard || '—'}</span>
      </div>
      <div class="interaction-meta">${turnLabel} ${phaseLabel} · ${ix.confidence || ''}</div>
      ${advice ? `<div class="interaction-advice">应对：${advice}</div>` : ''}
    </div>`;
  }).join('');
}

// ── Route Matching ─────────────────────────────────────────────
function matchRoutes() {
  if (!deck) return [];
  const handIds = new Set(
    (state.cards || [])
      .filter(c => c.controller === 0 && c.location === LOC.HAND)
      .map(c => String(c.id))
  );
  const graveIds = new Set(
    (state.cards || [])
      .filter(c => c.controller === 0 && c.location === LOC.GRAVE)
      .map(c => String(c.id))
  );
  const allAvail = new Set([...handIds, ...graveIds]);

  return deck.routes
    .map(route => {
      const hasRequired = route.requiredCards.every(id => allAvail.has(id));
      const helperCount = route.helperCards.filter(id => allAvail.has(id)).length;
      const score = (hasRequired ? 100 : 0) + helperCount * 10 + (route.winRate || 0) * 5;
      return { ...route, hasRequired, helperCount, score };
    })
    .filter(r => r.hasRequired)
    .sort((a, b) => b.score - a.score);
}

function renderRoutes() {
  const matched = matchRoutes();
  const el = document.getElementById('route-list');
  const tag = document.getElementById('route-match-tag');

  if (!matched.length) {
    el.innerHTML = '<div class="empty-tip">手牌中未检测到已知展开件</div>';
    tag.textContent = '未匹配';
    tag.className = 'tag';
    return matched;
  }

  tag.textContent = `${matched.length} 条路线`;
  tag.className = 'tag first';

  el.innerHTML = matched.slice(0, 4).map((r, i) => {
    const endNames = (r.endboard || [])
      .map(id => deck.cardRoles[id]?.name || id)
      .join(' + ');
    const stepsHTML = r.steps.map((s, si) =>
      `<div class="route-step"><span class="step-num">S${si + 1}</span><span>${s}</span></div>`
    ).join('');
    return `<div class="route-item ${i === 0 ? 'best' : ''}">
      <div class="route-header" onclick="toggleRoute(this)">
        <span class="route-rank">#${i + 1}</span>
        <span class="route-name">${r.name}</span>
        <span class="route-winrate">${r.winRate ? Math.round(r.winRate * 100) + '%' : ''}</span>
      </div>
      ${endNames ? `<div class="route-endboard">终端：${endNames}</div>` : ''}
      ${r.note ? `<div class="route-note">⚠ ${r.note}</div>` : ''}
      <div class="route-steps">${stepsHTML}</div>
    </div>`;
  }).join('');

  // Auto-expand best route
  const firstSteps = el.querySelector('.route-steps');
  if (firstSteps) firstSteps.classList.add('open');

  return matched;
}

window.toggleRoute = function(header) {
  const steps = header.closest('.route-item').querySelector('.route-steps');
  if (steps) steps.classList.toggle('open');
};

// ── Coach Panel ────────────────────────────────────────────────
function renderCoach(matchedRoutes) {
  const whatEl = document.getElementById('coach-what');
  const whyEl  = document.getElementById('coach-why');
  const { duel, interactions } = state;
  const currentMsg = duel?.currentMessage;
  const isFirst = duel?.isFirst;
  const turn = duel?.turn;

  // Priority 1: Live interaction happened this turn → respond
  const freshInteractions = (interactions || []).filter(ix => ix.turn === turn);
  if (freshInteractions.length > 0) {
    const ix = freshInteractions[freshInteractions.length - 1];
    const tableEntry = deck?.interactionTable?.[ix.trap] || {};
    whatEl.textContent = `应对 ${ix.trap} 命中 ${ix.hitCard}`;
    whyEl.textContent  = tableEntry.advice || `${ix.trap} 已打中你的 ${ix.hitCard}，调整展开路线`;
    return;
  }

  // Priority 2: SelectChain — tell player what to chain
  if (currentMsg === 'SelectChain') {
    const chainCards = state.duel?.chainCards || [];
    if (chainCards.length > 0) {
      whatEl.textContent = `连锁窗口：选择是否发动连锁`;
      whyEl.textContent  = `可连锁牌：${chainCards.map(c => c.name).join('、') || '无'}`;
    } else {
      whatEl.textContent = `连锁窗口：此时可用手坑/反制打断对方`;
      whyEl.textContent  = (deck?.interactionTable ? '查看手坑交互区' : '（此卡组暂无连锁参考表，待补全）');
    }
    return;
  }

  // Priority 3: Turn-based guidance
  if (!turn) {
    whatEl.textContent = '等待游戏开始...';
    whyEl.textContent  = '';
    return;
  }

  if (isFirst && turn === 1) {
    // First player, turn 1
    if (matchedRoutes.length > 0) {
      const best = matchedRoutes[0];
      const step = best.steps[0] || '';
      whatEl.textContent = `${best.name}`;
      whyEl.textContent  = `第一步：${step}`;
    } else {
      const handCards = (state.cards || []).filter(c => c.controller === 0 && c.location === LOC.HAND);
      const engineCount = handCards.filter(c => deck?.engineCards?.includes(String(c.id))).length;
      if (engineCount === 0) {
        whatEl.textContent = '手牌较弱，无标准展开件';
        whyEl.textContent  = '尝试用同调超车或点唱机作为备用展开；或Pass等待对方';
      } else {
        whatEl.textContent = `开始展开 (${engineCount} 件引擎)`;
        whyEl.textContent  = '参考下方展开路线，选择最优路线';
      }
    }
  } else if (!isFirst && turn === 2) {
    // Second player, own turn — T2 breakout
    whatEl.textContent = '后攻T2突破';
    whyEl.textContent  = '优先增殖的G（若未发动）→ 削波手反应展开 → 天救龙响应对方效果';
  } else if (turn >= 2 && isFirst) {
    // First player, T2 opponent turn already passed or it's T3+
    whatEl.textContent = `T${turn} 维持盘面`;
    if (deck?.secondTurnAdvice?.priority?.[0]) {
      whyEl.textContent = `先攻目标：${matchedRoutes[0]?.endboard?.map(id => deck.cardRoles[id]?.name || id).join(' + ') || '保持终端阻抗'}`;
    } else {
      whyEl.textContent = '';
    }
  } else {
    whatEl.textContent = `T${turn} ${isFirst ? '先攻' : '后攻'}`;
    whyEl.textContent  = matchedRoutes.length > 0 ? `最优路线：${matchedRoutes[0].name}` : '';
  }
}

// ── Matchup ────────────────────────────────────────────────────
function renderMatchup() {
  const el = document.getElementById('matchup-content');
  if (!deck?.matchupWinRates) { el.innerHTML = ''; return; }

  const rows = Object.entries(deck.matchupWinRates).map(([opp, data]) => {
    const first  = data.first  ? `${Math.round(data.first  * 100)}%` : '—';
    const second = data.second !== undefined ? `${Math.round(data.second * 100)}%` : '—';
    const note   = data.note   ? `<span style="font-size:10px;color:var(--warn)"> · ${data.note}</span>` : '';
    return `<div class="matchup-row">
      <span class="matchup-opp">${opp}${note}</span>
      <span class="matchup-first">${first}</span>
      <span class="matchup-second">${second}</span>
    </div>`;
  }).join('');

  el.innerHTML = `<div class="matchup-row matchup-header">
    <span class="matchup-opp">对手</span>
    <span class="matchup-first">先攻</span>
    <span class="matchup-second">后攻</span>
  </div>${rows}`;
}

// ── Chain Panel ────────────────────────────────────────────────
function renderChainPanel() {
  const { duel, cards } = state;
  const isChain = duel?.currentMessage === 'SelectChain';
  const chainPanel = document.getElementById('chain-panel');

  if (!isChain) {
    chainPanel.classList.add('hidden');
    return;
  }
  chainPanel.classList.remove('hidden');

  const myHandIds = (cards || [])
    .filter(c => c.controller === 0 && c.location === LOC.HAND)
    .map(c => String(c.id));

  const availableHandtraps = myHandIds
    .filter(id => deck?.handtrapCards?.includes(id))
    .map(id => deck.cardRoles[id]);

  const adviceEl = document.getElementById('chain-advice');
  const listEl   = document.getElementById('chain-cards-list');

  if (availableHandtraps.length > 0) {
    adviceEl.textContent = '手中可用手坑/反制：';
    listEl.innerHTML = availableHandtraps.map(info => {
      if (!info) return '';
      const tEntry = deck.interactionTable?.[info.name] || {};
      return `<div class="card-item handtrap">
        <span class="card-name">${info.name}</span>
        <span class="card-meta">${roleLabel(info.role)}</span>
      </div>${tEntry.advice ? `<div style="font-size:10px;color:var(--text-dim);padding:2px 10px 4px">${tEntry.advice}</div>` : ''}`;
    }).join('');
  } else {
    adviceEl.textContent = '手中暂无手坑/反制（参考交互表）';
    listEl.innerHTML = '';
  }
}

// ── Utils ──────────────────────────────────────────────────────
window.togglePanel = function(id) {
  document.getElementById(id)?.classList.toggle('collapsed');
};

// ── Start ──────────────────────────────────────────────────────
boot();

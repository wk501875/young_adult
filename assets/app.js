/* 일산교회 청년회 — 화면 동작
 * 구성: 교제록(목록·글·댓글) / 기도제목 / 쓰기 / 참석 흐름(관리자) / 내 정보
 * 청년회교제실(boardId 2122)은 회원 전용이라 깨사모 로그인(hash)이 있어야 실제 글이 옵니다.
 * 로그인 화면을 거쳐야 들어갈 수 있고, 불러오기에 실패하면 알림을 보여줍니다.
 */
(() => {
  'use strict';
  const C = window.APP_CONFIG;
  const $app = document.getElementById('app');
  const WEEK = ['일', '월', '화', '수', '목', '금', '토'];

  /* ─── 도우미 ─────────────────────────────── */
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n) => String(n).padStart(2, '0');
  const store = {
    get(k, d) {
      try { const v = localStorage.getItem('ya:' + k); return v == null ? d : JSON.parse(v); } catch { return d; }
    },
    set(k, v) { try { localStorage.setItem('ya:' + k, JSON.stringify(v)); } catch { /* 저장 불가 환경 */ } },
    del(k) { try { localStorage.removeItem('ya:' + k); } catch { /* */ } },
  };
  const parseDate = (s) => {
    if (!s) return null;
    if (/^\d{10}$/.test(String(s))) return new Date(Number(s) * 1000);
    const m = String(s).match(/(\d{4})[.\-/년\s]+(\d{1,2})[.\-/월\s]+(\d{1,2})/);
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  };
  const ymd = (d) => (d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : '');
  const dotDate = (d) => `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
  const korDate = (d) => `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEK[d.getDay()]})`;
  const monthKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  const monthLabel = (k) => { const [y, m] = k.split('-'); return `${y}년 ${Number(m)}월`; };
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const highlight = (text, q) => {
    const safe = esc(text);
    if (!q) return safe;
    return safe.replace(new RegExp(reEsc(esc(q)), 'gi'), (m) => `<mark>${m}</mark>`);
  };

  /* ─── 로그인 상태 (hash는 이 기기에만 저장, 비밀번호는 저장하지 않음) ─── */
  const auth = {
    get hash() { return store.get('hash', ''); },
    get me() { return store.get('me', null); },
    set(hash, me) { store.set('hash', hash); store.set('me', me); },
    clear() { store.del('hash'); store.del('me'); },
  };
  const NO_HASH_APIS = ['login', 'board_comment', 'schedule', 'bible', 'memory'];
  const isHashError = (r) => r && r.status !== 'ok' && /hash/i.test(String(r.result || ''));

  /* ─── API 중계 호출 ──────────────────────── */
  async function send(body, headers) {
    try {
      const res = await fetch('/api/jbch', { method: 'POST', headers, body });
      const text = await res.text();
      try { return JSON.parse(text); } catch { return { status: 'error', result: `중계 서버 응답 오류 (HTTP ${res.status})` }; }
    } catch {
      return { status: 'error', result: '인터넷 연결을 확인해 주세요' };
    }
  }
  async function callApi(api, params = {}) {
    const p = { ...params };
    if (!NO_HASH_APIS.includes(api) && !p.hash && auth.hash) p.hash = auth.hash;
    const r = await send(JSON.stringify({ api, params: p }), { 'Content-Type': 'application/json' });
    if (p.hash && isHashError(r) && auth.hash) {
      signOut();
      toast('로그인이 만료됐어요. 다시 로그인해 주세요');
      route();
    }
    return r;
  }
  // 글꼴 꾸밈: 앱 안에서는 **굵게**, {빨강:글자} 표시로 저장하고, 홈페이지에는 진짜 굵게·색 글씨로 보냄
  const RT_COLORS = [['빨강', '#d93025'], ['주황', '#e8710a'], ['노랑', '#f9ab00'], ['연두', '#7cb342'], ['초록', '#188038'], ['하늘', '#12b5cb'],
    ['파랑', '#1a73e8'], ['남색', '#3949ab'], ['보라', '#8e24aa'], ['분홍', '#d81b60'], ['갈색', '#795548'], ['회색', '#5f6368']];
  // {빨강:글자} 또는 고른 색 {#12ab34:글자}
  const RT_C = new RegExp(`\\{(${RT_COLORS.map((x) => x[0]).join('|')}|#[0-9a-fA-F]{6}):([^{}]+?)\\}`, 'g'), RT_B = /\*\*(.+?)\*\*/g;
  const rtHex = (n) => (n[0] === '#' ? n.toLowerCase() : (RT_COLORS.find((x) => x[0] === n) || ['', '#000000'])[1]);
  const rich = (l) => esc(l).replace(RT_C, (_, n, t) => `<span style="color:${rtHex(n)}">${t}</span>`).replace(RT_B, '<b>$1</b>');
  const plain = (l) => String(l || '').replace(RT_C, '$2').replace(RT_B, '$1');
  const richHtml = (s) => String(s || '').split('\n').map(rich).join('<br>');
  const rtField = (name, val, ph, rows) => `<div class="textarea rt" contenteditable="true" role="textbox" aria-multiline="true" aria-label="${esc(ph)}" data-rt-name="${name}" data-ph="${esc(ph)}" style="min-height:${rows * 1.6 + 1.4}em">${richHtml(val)}</div>`;
  function rtColorName(c) {
    const m = String(c).match(/\d+/g); if (!m || m.length < 3) return '';
    const hex = '#' + m.slice(0, 3).map((x) => (+x).toString(16).padStart(2, '0')).join('');
    return (RT_COLORS.find((x) => x[1] === hex) || [hex])[0];
  }
  // 꾸민 칸 → **굵게**·{색:글자} 글
  function fromRich(el) {
    let out = '';
    const walk = (n, color, bold) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) {
          let t = c.nodeValue.replace(/\u00a0/g, ' ').replace(/[{}]|\*\*/g, '');
          if (!t) continue;
          if (bold && t.trim()) t = `**${t}**`;
          if (color && t.trim()) t = `{${color}:${t}}`;
          out += t;
        } else if (c.nodeType === 1) {
          if (c.tagName === 'BR') { out += '\n'; continue; }
          const block = /^(DIV|P)$/.test(c.tagName);
          if (block && out && !out.endsWith('\n')) out += '\n';
          const col = c.style?.color || (c.tagName === 'FONT' ? c.getAttribute('color') : '');
          const fw = c.style?.fontWeight;
          walk(c, col ? (rtColorName(col) || (/^#/.test(col) ? (RT_COLORS.find((x) => x[1] === col.toLowerCase()) || [col.toLowerCase()])[0] : '')) : color,
            bold || /^(B|STRONG)$/.test(c.tagName) || fw === 'bold' || +fw >= 600);
          if (block && !out.endsWith('\n')) out += '\n';
        }
      }
    };
    walk(el, '', false);
    return out.replace(/\*\*\*\*/g, '').trim();
  }
  // 글꼴 단추(굵게·색): 꾸미는 칸(.rt)을 누르면 그 칸 위에 나타남 — 글쓰기·글 고치기 함께 씀
  function richToolbar($f, update) {
    const $bar = document.createElement('div');
    $bar.className = 'rtbar'; $bar.setAttribute('role', 'toolbar'); $bar.setAttribute('aria-label', '글꼴'); $bar.hidden = true;
    $bar.innerHTML = `<button type="button" class="rtbtn rtbtn--b" data-rt="b" aria-label="굵게">B</button>${RT_COLORS.map(([n, c]) => `<button type="button" class="rtbtn rtbtn--c" data-rt="${n}" aria-label="${n} 글씨" style="--c:${c}"></button>`).join('')}<label class="rtbtn rtbtn--more" aria-label="다른 색 고르기"><input type="color" id="rtPick" value="#d93025"></label><button type="button" class="rtbtn rtbtn--x" data-rt="x" aria-label="꾸밈 지우기">✕</button><span class="rtbar__hint">글자를 고른 뒤 누르세요</span>`;
    // 무지개 단추(다른 색)는 색 고르는 창이 떠서 고른 글자가 풀리므로, 마지막으로 고른 범위를 기억해 둠
    let rtRange = null;
    document.addEventListener('selectionchange', () => {
      if (!$f.isConnected) return;
      const s = getSelection(); if (!s.rangeCount) return;
      const r = s.getRangeAt(0); if (r.commonAncestorContainer.parentElement?.closest?.('.rt') || r.commonAncestorContainer.closest?.('.rt')) rtRange = r.cloneRange();
    });
    $bar.querySelector('#rtPick').addEventListener('input', (e) => {
      if (!rtRange) return;
      const s = getSelection(); s.removeAllRanges(); s.addRange(rtRange);
      document.execCommand('styleWithCSS', false, true);
      document.execCommand('foreColor', false, e.target.value);
      rtRange = s.rangeCount ? s.getRangeAt(0).cloneRange() : rtRange;
      update();
    });
    $f.addEventListener('focusin', (e) => {
      const el = e.target.closest('.rt'); if (!el) return;
      const at = el.closest('.prayer-inputs') || el.closest('.field') || el;
      if ($bar.nextElementSibling !== at) at.before($bar);
      $bar.hidden = false;
    });
    $bar.addEventListener('mousedown', (e) => { if (!e.target.closest('.rtbtn--more')) e.preventDefault(); }); // 고른 글자가 풀리지 않게
    $bar.addEventListener('click', (e) => {
      const b = e.target.closest('[data-rt]'); if (!b) return;
      const k = b.dataset.rt;
      document.execCommand('styleWithCSS', false, true);
      if (k === 'b') document.execCommand('bold');
      else if (k === 'x') document.execCommand('removeFormat');
      else document.execCommand('foreColor', false, RT_COLORS.find((x) => x[0] === k)[1]);
      update();
    });
    $f.addEventListener('paste', (e) => { // 붙여넣기는 글자만
      if (!e.target.closest('.rt')) return;
      e.preventDefault();
      let t = (e.clipboardData || window.clipboardData).getData('text/plain');
      // 홈페이지 글의 꾸밈 코드(<p>, <span style=…>)가 글자로 복사된 경우: 코드는 빼고 글만 (줄은 살림)
      if (/<\/?(p|span|br|strong|b|div|u|hr)\b[^>]*>/i.test(t)) {
        const box = new DOMParser().parseFromString(t.replace(/\r?\n/g, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div)>/gi, '\n').replace(/<hr[^>]*>/gi, '\n'), 'text/html').body; // DOMParser: 스크립트·그림이 실행되지 않음
        t = box.textContent.replace(/\u00a0/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
      }
      document.execCommand('insertText', false, t);
    });
    $f.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.closest('.rt--line')) e.preventDefault(); });
  }
  async function uploadPhoto(blob, name) {
    const fd = new FormData();
    fd.append('hash', auth.hash);
    fd.append('boardId', String(C.board.boardId));
    fd.append('chId', String(C.board.chId));
    fd.append('file', blob, name);
    return send(fd);
  }

  /* ─── 게시글 정리 ────────────────────────────
   * load_boardb_post.php 응답: { status, result: [ {postUid, subject, content, username, created, files, ...} ] }
   *  · 목록에서는 content 가 비어 오고, uid=postUid 로 다시 부르면 본문이 옵니다.
   *  · 목록 행의 uid 는 게시판 번호(2122)이니 글 번호는 postUid 를 써야 합니다.
   */
  const pick = (o, keys) => {
    for (const k of keys) if (o && o[k] != null && o[k] !== '') return o[k];
    return '';
  };
  function rowsOf(r) {
    const x = Array.isArray(r) ? r : (r.result ?? r.list ?? r.data);
    let rows = [];
    if (Array.isArray(x)) rows = x;
    else if (x && typeof x === 'object') {
      rows = [x];
      for (const k of ['list', 'rows', 'posts', 'data', 'items']) if (Array.isArray(x[k])) { rows = x[k]; break; }
    }
    // swCount 요약 행(last_created/total만 있는 행)은 빼기
    return rows.filter((o) => o && typeof o === 'object' && (o.postUid || o.subject || o.title || o.id));
  }
  // 이름 뒤에 붙인 형제/자매 표시(b, s) 떼기: 김민수b → 김민수
  const cleanName = (s) => String(s || '').trim().replace(/^([가-힣]{2,5})\s*[bsBS]$/, '$1').replace(/\s*\((형제|자매)\)$/, '');
  const NOT_NAMES = new Set(['형제', '자매', '참석', '참석자', '총', '명', '인원', '불참', '새가족']);
  function namesFrom(lines) {
    return [...new Set(lines.join(',')
      .split(/[,，、·/\s]+/)
      .map((s) => cleanName(s.replace(/^[-·•*]+/, '')))
      .filter((s) => /^[가-힣]{2,5}$/.test(s) && !NOT_NAMES.has(s)))];
  }
  // 참석 소제목 없이 본문 맨 앞에 "- 김민수b, 이수진s, …" 처럼 적은 글 (충성부 등):
  // 첫 소제목([ … ] 또는 ■) 전까지에서 b/s 붙은 이름만 골라 씀. 두 명 이상일 때만 참석자로 봄
  function namesBeforeSections(text) {
    const head = [];
    for (const line of String(text).split('\n')) {
      // 맨 위 "[2026. 11. 28 부서 토요교제]" 같은 날짜 든 대괄호 제목은 소제목이 아니니 건너뜀
      if (/^\s*\[[^\]]*\d[^\]]*\]\s*$/.test(line)) continue;
      if (/^\s*(\[[^\]]{1,20}\]|[■▶●◆])/.test(line)) break;
      head.push(line);
    }
    // "B - 김민수, 이수진," / "S - …" 처럼 줄 앞에 형제·자매를 묶어 적은 글: 그 줄부터 이름만 있는 줄을 모두 읽음
    const grp = head.findIndex((l) => /^\s*(?:[BS]|형제|자매)\s*[-–:：]/i.test(l));
    if (grp >= 0) {
      const got = [];
      for (const l of head.slice(grp)) {
        const toks = l.replace(/^\s*(?:[BS]|형제|자매)\s*[-–:：]\s*/i, '').split(/[,，、·\s]+/).filter(Boolean).map(cleanName);
        if (!toks.length) continue;
        if (!toks.every((s) => /^[가-힣]{2,5}$/.test(s))) break;
        got.push(...toks);
      }
      const uniq = [...new Set(got)].filter((s) => !NOT_NAMES.has(s));
      if (uniq.length >= 2) return uniq;
    }
    const found = [...head.join('\n').matchAll(/(?:^|[\s,，、·\-–])([가-힣]{2,5})\s?[bsBS](?=$|[\s,，、·])/gm)].map((m) => m[1]);
    const names = [...new Set(found)].filter((s) => !NOT_NAMES.has(s));
    return names.length >= 2 ? names : [];
  }
  // 첫 소제목 전까지의 줄 (날짜 든 대괄호 제목은 건너뜀)
  function headLines(text) {
    const all = String(text).split('\n').filter((l) => !/^\s*\[[^\]]*\d[^\]]*\]\s*$/.test(l));
    const end = all.findIndex((l) => /^\s*(\[[^\]]{1,20}\]|[■▶●◆])/.test(l));
    return end < 0 ? all : all.slice(0, end);
  }
  // 참석자가 형제(m)인지 자매(f)인지: 줄 앞 "형제 -"/"B -" 묶음이나 이름 뒤 b/s 로 읽음
  function sexFrom(lines) {
    const out = {};
    let cur = '';
    for (const line of lines) {
      if (/^\s*[-·•*]?\s*(\[[^\]]{1,20}\]|[■▶●◆])/.test(line)) { cur = ''; continue; }
      const m = line.match(/^\s*[-·•*]?\s*(B|S|형제|자매)(?:님들?)?\s*(?:[(（]?\s*\d+\s*명?\s*[)）]?)?\s*(?:[-–:：]|\s|$)\s*/i);
      if (m) cur = /^(b|형제)$/i.test(m[1]) ? 'm' : 'f';
      else if (/^[^:：,，]{1,12}[:：]/.test(line)) cur = ''; // '새가족: …' 같은 다른 묶음
      for (const t of line.slice(m ? m[0].length : 0).split(/[,，、·/\s]+/)) {
        const raw = t.replace(/^[-·•*]+/, ''), name = cleanName(raw);
        if (!/^[가-힣]{2,5}$/.test(name) || out[name]) continue;
        const own = /[bB]$|\(형제\)$/.test(raw) ? 'm' : /[sS]$|\(자매\)$/.test(raw) ? 'f' : cur;
        if (own) out[name] = own;
      }
    }
    return out;
  }
  // 글에 표시가 없는 이름은 부서 명단(이름 뒤 b/s)에서 찾음. 부서마다 다르게 적힌 이름은 정하지 않음
  function sexInRoster(name, dept, rosters) {
    const look = (list) => { const s = sexFrom((list || []).map(String)); return s[name] || ''; };
    const own = look(rosters[dept]);
    if (own) return own;
    const all = new Set(Object.values(rosters).map((l) => look(Array.isArray(l) ? l : [])).filter(Boolean));
    return all.size === 1 ? [...all][0] : '';
  }
  // 기도제목 한 줄: "- 김가람: 내용" 또는 "심윤서s - 백영주 (대학동기) : 내용"
  // 세 가지 양식을 모두 읽음
  //  · 앱/한 줄:   "- 김가람: 내용"  "심윤서s - 백영주 (대학동기) : 내용"   (순종부 등)
  //  · 이름 머리줄: "▷최준식b" 다음 줄들에 "- 최승만 (큰 아버지) : 내용"       (사랑부 등)
  //  · 괄호 설명:   "김민수b (전 직장 동료) : 내용 김민수b (…): 내용"  — 한 줄에 여러 명이어도 나눠 읽음 (충성부 등)
  function prayersFrom(lines) {
    const out = [];
    let who = '';
    const PERSON = String.raw`([가-힣]{2,5}[bsBS]?)\s*(?:[(（]([^)）]*)[)）])?\s*[:：\-–]\s*`;
    // 줄머리 표시: - · • * 또는 ⭐️ 같은 그림 글자
    const BUL = /^(?:[-–·•*]|\p{Extended_Pictographic})/u, BUL_X = /^(?:[-–·•*\uFE0F\u200d]|\p{Extended_Pictographic})+\s*/u;
    const split = lines.flatMap((raw) => String(raw).split(/\s+(?=[가-힣]{2,5}[bsBS]\s*(?:[(（][^)）]*[)）])?\s*[:：])/));
    // 줄 앞 "- 이름s: …"에서 줄표만 떨어져 나온 조각은 버림 (빈 기도제목이 생기지 않게)
    split.splice(0, split.length, ...split.filter((s) => !/^\s*[-–·•*▷▶]?\s*$/.test(s)));
    for (const raw of split) {
      const l = raw.trim();
      if (!l) continue;
      const head = l.match(/^[▷▶►▸]\s*([가-힣]{2,5})\s*[bsBS]?\s*[:：]?\s*$/) || l.match(/^(?:[-–·•*]\s*)?([가-힣]{2,5})[bsBS]\s*[:：]?\s*$/);
      if (head) { who = cleanName(head[1]); continue; }
      if (who && BUL.test(l)) { out.push({ name: who, text: l.replace(BUL_X, '').trim() }); continue; }
      const m = l.match(new RegExp(`^[-·•*▷▶]?\\s*${PERSON}(.+)$`));
      // 괄호 설명은 다른 부서처럼 '대상 : 내용'으로: "김일경 전 직장 동료" → "김일경 (전 직장 동료) : …"
      const tgt = (n) => { const t = n.trim(); const h = t.match(/^([가-힣]{2,4})\s+(.+)$/); return h ? `${h[1]} (${h[2]})` : t; };
      if (m) { who = ''; out.push({ name: cleanName(m[1]), text: (m[2] ? `${tgt(m[2])} : ` : '') + m[3].trim() }); continue; }
      if (out.length && !BUL.test(l)) out[out.length - 1].text += ' ' + l;
      else out.push({ name: who, text: l.replace(BUL_X, '') });
    }
    return out;
  }
  const deptOf = (title) => {
    const m = String(title).match(/^\s*\[\s*(?:\d{4}\s*)?([^\]]+?)\s*\]/);
    return m ? m[1] : C.groupName;
  };
  function htmlToText(html) {
    const prepared = String(html || '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n');
    const doc = new DOMParser().parseFromString(prepared, 'text/html');
    return (doc.body.textContent || '').replace(/[​-‍﻿]/g, '').replace(/ /g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  // 글 보기용: 굵게·밑줄·글씨 색과 빈 줄을 살린 글 (꾸밈은 줄마다 표시 글자로 감싸 둠)
  const RB0 = '\uE000', RB1 = '\uE001', RC0 = '\uE002', RC1 = '\uE003', RC2 = '\uE004', RU0 = '\uE005', RU1 = '\uE006';
  const RICH_MARK = /\uE002[^\uE003]*\uE003|[\uE000-\uE006]/g;
  const safeColor = (c) => {
    const s = String(c || '').trim().toLowerCase();
    return /^#[0-9a-f]{3,8}$/.test(s) || /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*[\d.]+\s*)?\)$/.test(s) ? s : '';
  };
  function htmlToRich(html) {
    const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
    let out = '';
    const walk = (n, color, bold, und) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) {
          let t = c.nodeValue.replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\u00a0/g, ' ').replace(/\s*\n\s*/g, ' ');
          if (!t) continue;
          if (t.trim()) {
            if (und) t = RU0 + t + RU1;
            if (bold) t = RB0 + t + RB1;
            if (color) t = RC0 + color + RC1 + t + RC2;
          }
          out += t;
        } else if (c.nodeType === 1) {
          const tag = c.tagName;
          if (tag === 'BR') { out += '\n'; continue; }
          if (/^(SCRIPT|STYLE)$/.test(tag)) continue;
          const block = /^(P|DIV|LI|H[1-6]|TR|BLOCKQUOTE)$/.test(tag);
          if (block && out && !out.endsWith('\n')) out += '\n';
          const col = safeColor(c.style?.color || (tag === 'FONT' ? c.getAttribute('color') : ''));
          const fw = c.style?.fontWeight;
          walk(c, col || color, bold || /^(B|STRONG|H[1-6])$/.test(tag) || fw === 'bold' || +fw >= 600, und || tag === 'U');
          if (block && !out.endsWith('\n')) out += '\n';
        }
      }
    };
    walk(doc.body, '', false, false);
    return out;
  }
  const richPlain = (l) => String(l || '').replace(RICH_MARK, '');
  // 표시 글자 → 화면 HTML (글자는 esc 하고 꾸밈만 되살림)
  const richLine = (l) => esc(l)
    .replace(/\uE002([^\uE003]*)\uE003/g, (_, c) => `<span style="color:${safeColor(c)}">`)
    .replace(/\uE004/g, '</span>').replace(/\uE000/g, '<b>').replace(/\uE001/g, '</b>')
    .replace(/\uE005/g, '<u>').replace(/\uE006/g, '</u>');
  // parseSections 와 같은 규칙으로 칸을 나누되, 칸 안의 빈 줄과 꾸밈은 그대로 둠
  function richSections(rich) {
    const out = {};
    let cur = null;
    for (const line of rich.split('\n')) {
      const plain = richPlain(line);
      const m = plain.match(/^\s*[■▶●◆]\s*([^:：(（]+)(?:[(（][^)）]*[)）])?\s*[:：]?\s*(.*)$/) ||
        plain.match(/^\s*\[\s*([^\]]{1,20}?)\s*\]\s*(.*)$/);
      if (m) {
        const hit = SECTION_KEYS.find(([w]) => m[1].includes(w));
        cur = hit ? hit[1] : m[1].trim();
        out[cur] = m[2] ? [esc(m[2].trim())] : [];
      } else if (cur) {
        out[cur].push(plain.trim() ? richLine(line.trim()) : '');
      }
    }
    for (const k of Object.keys(out)) { // 칸 앞뒤 빈 줄 없애고, 빈 줄은 한 줄까지만
      const a = out[k].join('\n').replace(/^\n+|\n+$/g, '').replace(/\n{3,}/g, '\n\n');
      out[k] = a ? a.split('\n') : [];
    }
    return out;
  }
  const SECTION_KEYS = [
    ['참석', 'people'], ['말씀', 'verse'], ['나눔', 'share'], ['기도', 'prayer'],
    ['기타', 'etc'], ['번개', 'etc'], ['광고', 'etc'], ['작성', 'writer'], ['날짜', 'date'],
  ];
  // 소제목 줄 읽기: 앱 양식 "■ 참석자 (5명): …" 과 게시판에서 쓰던 "[ 참석 B S ]", "[ 기도부탁 ]" 둘 다
  function parseSections(text) {
    const out = {};
    let cur = null;
    for (const line of text.split('\n')) {
      const m = line.match(/^\s*[■▶●◆]\s*([^:：(（]+)(?:[(（][^)）]*[)）])?\s*[:：]?\s*(.*)$/) ||
        line.match(/^\s*\[\s*([^\]]{1,20}?)\s*\]\s*(.*)$/);
      if (m) {
        const hit = SECTION_KEYS.find(([w]) => m[1].includes(w));
        cur = hit ? hit[1] : m[1].trim();
        out[cur] = m[2] ? [m[2].trim()] : [];
      } else if (cur && line.trim()) {
        out[cur].push(line.trim());
      }
    }
    return out;
  }
  const IMG_EXT = /^(jpe?g|png|gif|webp|heic)$/i;
  function normPost(o) {
    let body = String(pick(o, ['content', 'contents', 'body']));
    // 예전에 앱으로 올린 글: 태그가 글자(&lt;p&gt;)로 저장됨 → 한 번 풀어서 읽기
    if (/&lt;\/?(p|b|br)\b/i.test(body) && !/<p[\s>]/i.test(body)) {
      const ta = document.createElement('textarea'); ta.innerHTML = body; body = ta.value;
    }
    // 줄바꿈 글로 올린 글(태그 없음): 줄을 그대로 살림
    if (!/<[a-z][^>]*>/i.test(body) && body.includes('\n')) body = body.split('\n').map((l) => esc(l)).join('<br>');
    const text = htmlToText(body);
    const sec = parseSections(text);
    const title = String(pick(o, ['subject', 'title']));
    // 모임 날짜: 본문 "■ 날짜" → 제목 속 날짜(2026.10.24) → 글 쓴 날
    const date = parseDate(sec.date?.[0]) || parseDate(title) || parseDate(pick(o, ['created', 'date', 'opened']));
    const files = Array.isArray(o.files) ? o.files : [];
    const photos = [
      ...files.filter((f) => f && IMG_EXT.test(f.extention || f.ext || String(f.filepath || '').split('.').pop()))
        .map((f) => String(f.filepath || '')),
      ...(Array.isArray(o.imgs) ? o.imgs.map((x) => String(typeof x === 'string' ? x : x?.url || x?.src || '')) : []),
    ].filter((u) => /^https:\/\//.test(u));
    return {
      id: String(pick(o, ['postUid', 'id', 'uid'])),
      title: title || (date ? `교제록 · ${korDate(date)}` : '교제록'),
      dept: deptOf(title),
      author: String(sec.writer?.[0] || pick(o, ['username', 'author', 'name'])),
      // 올린 계정 아이디 (본문에 다른 작성자를 적은 글이면 사진을 섞지 않으려고 비워 둠)
      uid: !sec.writer?.[0] || sec.writer[0] === String(o.username || '') ? String(o.userid || '') : '',
      owner: String(o.userid || ''), // 실제로 올린 계정 (지우기 단추용)
      date,
      body,
      text,
      sec,
      rsec: richSections(htmlToRich(body)), // 글 보기용: 꾸밈·빈 줄 살린 칸
      hasBody: !!body.trim(),
      people: sec.people ? namesFrom(sec.people) : namesBeforeSections(text),
      sexes: sexFrom(sec.people || headLines(text)), // 이름 → 형제(m)·자매(f)
      verse: sec.verse?.[0] || '',
      verseNote: (sec.verse || []).slice(1).join('\n'),
      share: (sec.share || []).join('\n'),
      etc: (sec.etc || []).join('\n'),
      prayers: prayersFrom(sec.prayer || []),
      photos: [...new Set(photos)],
      // 글 고치기에서 남길 사진을 고르려고 파일 번호도 둠
      fileList: files.filter((f) => f && IMG_EXT.test(f.extention || f.ext || String(f.filepath || '').split('.').pop()) && /^https:\/\//.test(String(f.filepath || ''))).map((f) => ({ id: String(f[0] ?? f.uid ?? ''), url: String(f.filepath) })).filter((f) => /^\d+$/.test(f.id)),
      comments: Number(o.total_comment) || 0,
      likes: Number(o.total_good) || 0,
      hits: Number(o.hit) || 0,
      createdAt: (() => { const t = Date.parse(String(o.created || '').replace(' ', 'T')); return Number.isFinite(t) ? t : 0; })(),
      // 앱 양식(■)으로 쓴 글만 칸별로 다시 그리고, 나머지는 원문을 그대로 보여줌
      structured: /■/.test(text) && Object.keys(sec).length >= 2,
    };
  }

  /* ─── 게시글 불러오기 ────────────────────── */
  const state = {
    posts: null, source: '', error: '', loading: null, page: 0, hasMore: false,
    q: '', month: '', dept: '', day: '', prayerMode: 'week',
  };
  // 최근 교제록은 쓴(올린) 시각 순서로: 지난 교제를 늦게 올려도 맨 위에 보이게
  const sortPosts = () => state.posts.sort((a, b) => ((b.createdAt || b.date?.getTime() || 0) - (a.createdAt || a.date?.getTime() || 0)));

  // 목록 한 페이지 (제목·날짜·작성자만 옴)
  async function fetchPage(page) {
    const B = C.board;
    const r = await callApi('board_post', { ...B.listParams, [B.pageParam]: page, [B.limitParam]: B.pageSize });
    if (r.status !== 'ok') return { error: r.status === 'not' ? (auth.hash ? '글을 찾지 못했어요. 지워졌을 수 있어요' : '로그인이 필요해요') : String(r.result || '알 수 없는 오류') };
    // 앱에서 숨길 글 (config.js hiddenPosts — 앱으로 올렸다가 깨져서 다시 올린 글 등, 올린 사람만 지울 수 있어서)
    // 단, 올린 사람 본인에게는 보여서 앱에서 직접 지울 수 있게
    const all = rowsOf(r);
    return { n: all.length, rows: all.filter((o) => !(C.board.hiddenPosts || []).map(String).includes(String(o.postUid)) || (auth.me?.userid && String(o.userid || '').toLowerCase() === String(auth.me.userid).toLowerCase())).map(normPost).filter((p) => p.id) };
  }

  function loadPosts(force) {
    if (state.posts && !force) return Promise.resolve(state.posts);
    if (state.loading && !force) return state.loading;
    const job = (async () => {
      const { rows, n, error } = auth.hash ? await fetchPage(1) : { error: '로그인이 필요해요' };
      if (rows) {
        state.source = 'api'; state.error = '';
        state.posts = rows;
        state.page = 1;
        state.hasMore = n >= C.board.pageSize;
      } else {
        // 불러오기 실패: 빈 목록 + 알림 (예시 데이터는 쓰지 않음)
        state.source = 'error'; state.error = error || '알 수 없는 오류';
        state.posts = [];
        state.hasMore = false;
      }
      sortPosts();
      return state.posts;
    })();
    state.loading = job;
    job.finally(() => { if (state.loading === job) state.loading = null; });
    return job;
  }

  async function loadMore() {
    if (state.source !== 'api' || !state.hasMore) return 0;
    const { rows, n, error } = await fetchPage(state.page + 1);
    if (error) { toast(error); return 0; }
    const seen = new Set(state.posts.map((p) => p.id));
    const fresh = rows.filter((p) => !seen.has(p.id));
    state.page += 1;
    state.hasMore = n >= C.board.pageSize && fresh.length > 0;
    state.posts.push(...fresh);
    sortPosts();
    return fresh.length;
  }

  // 글 하나의 본문 받기 (같은 글을 두 번 부르지 않도록 묶어 둠)
  function fetchBody(p) {
    if (p.hasBody || state.source !== 'api') return Promise.resolve(p);
    if (!p._loading) {
      const B = C.board;
      p._loading = callApi('board_post', { ...B.listParams, [B.detailParam]: p.id }).then((r) => {
        const row = r.status === 'ok' ? rowsOf(r).find((x) => String(x.postUid || x.uid) === p.id) || rowsOf(r)[0] : null;
        if (row) Object.assign(p, normPost(row), { id: p.id, comments: p.comments || Number(row.total_comment) || 0 });
        p._loading = null;
        return p;
      });
    }
    return p._loading;
  }

  // 최근 글들의 본문을 4개씩 나눠 받기 (기도제목·참석 흐름용)
  async function fillBodies(onProgress) {
    const todo = state.posts.slice(0, C.board.bodiesToLoad).filter((p) => !p.hasBody);
    let done = 0;
    const queue = [...todo];
    const worker = async () => {
      while (queue.length) {
        await fetchBody(queue.shift());
        done += 1;
        onProgress?.(done, todo.length);
      }
    };
    await Promise.all([1, 2, 3, 4].map(worker));
    return state.posts;
  }

  async function loadDetail(id) {
    const posts = await loadPosts();
    let p = posts.find((x) => x.id === id);
    if (!p && state.source === 'api' && /^\d+$/.test(id)) {
      // 목록에 아직 없는 글 (방금 올린 글, 오래된 글)
      p = await fetchBody({ id, hasBody: false });
      if (!p.hasBody) return null;
    } else if (p) await fetchBody(p);
    return p;
  }

  // 교회 사이트 글 HTML을 안전하게 보여주기
  function sanitize(html) {
    const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
    doc.querySelectorAll('script,style,iframe,object,embed,form,link,meta').forEach((n) => n.remove());
    doc.querySelectorAll('*').forEach((n) => {
      for (const a of [...n.attributes]) {
        const name = a.name.toLowerCase();
        if (name.startsWith('on') || name === 'style' || name === 'class') n.removeAttribute(a.name);
        else if ((name === 'href' || name === 'src') && /^\s*javascript:/i.test(a.value)) n.removeAttribute(a.name);
      }
      if (n.tagName === 'A') { n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener'); }
    });
    return doc.body.innerHTML;
  }


  /* ════════════════════════════════════════════════════════════
   * 화면 (UI)
   * ════════════════════════════════════════════════════════════ */
  const APP = C.appName || '일산교회 청년회';
  const APP_VERSION = '12.28-a'; // 내 정보 맨 아래에 보임 (휴대폰이 새 버전을 받았는지 확인용)
  // 화면 밝기 (기본: 밝게)
  const darkMQ = window.matchMedia('(prefers-color-scheme: dark)');
  function applyTheme() {
    let t = store.get('theme', 'light');
    if (t === 'system') t = darkMQ.matches ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    document.getElementById('themeColor')?.setAttribute('content', t === 'dark' ? '#0a1328' : '#f3f3f3');
  }
  darkMQ.addEventListener?.('change', applyTheme);
  applyTheme();
  const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isWide = () => window.matchMedia('(min-width: 1180px)').matches;

  /* ─── 아이콘 (선 아이콘, 24 격자) ─── */
  const ICONS = {
    book: '<path d="M3 5.5h5.5A3.5 3.5 0 0 1 12 9v10.5a3 3 0 0 0-3-3H3z"/><path d="M21 5.5h-5.5A3.5 3.5 0 0 0 12 9v10.5a3 3 0 0 1 3-3h6z"/>',
    heart: '<path d="M12 20s-7.2-4.4-9.1-9A4.7 4.7 0 0 1 12 7.3 4.7 4.7 0 0 1 21.1 11c-1.9 4.6-9.1 9-9.1 9z"/>',
    pen: '<path d="M4 20h4L19.2 8.8a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    chart: '<path d="M4 20V11"/><path d="M10 20V5"/><path d="M16 20v-6"/><path d="M21 20H3"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8"/><path d="M18.2 14.2A6.5 6.5 0 0 1 21.5 20"/>',
    msg: '<path d="M20.5 12a8.5 8.5 0 0 1-12.3 7.6L3.5 21l1.4-4.6A8.5 8.5 0 1 1 20.5 12z"/>',
    image: '<rect x="3" y="4.5" width="18" height="15" rx="3"/><circle cx="8.8" cy="10" r="1.8"/><path d="m21 15.5-4.8-4.8L7 19.5"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    share: '<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="m8.2 10.8 7.6-4.1M8.2 13.2l7.6 4.1"/>',
    copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5V6a2.5 2.5 0 0 0-2.5-2.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5"/>',
    external: '<path d="M14 4h6v6"/><path d="M20 4 10.5 13.5"/><path d="M18.5 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7.5a2 2 0 0 1 2-2h4"/>',
    logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="m10 16.5-4.5-4.5L10 7.5"/><path d="M5.5 12H16"/>',
    refresh: '<path d="M20 11.5A8 8 0 1 0 17.7 17"/><path d="M20 4.5v7h-7"/>',
    alert: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.8v5"/><path d="M12 16.2v.1"/>',
    lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    trash: '<path d="M4.5 7h15"/><path d="M10 11v5.5M14 11v5.5"/><path d="m6.5 7 .9 12.2a1.5 1.5 0 0 0 1.5 1.3h6.2a1.5 1.5 0 0 0 1.5-1.3L17.5 7"/><path d="M9.5 7V4.5h5V7"/>',
    send: '<path d="M20.5 3.5 10 14"/><path d="m20.5 3.5-6.5 17-4-6.5-6.5-4z"/>',
    download: '<path d="M12 4v11"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M4.5 20h15"/>',
    quote: '<path d="M10 7H6.5A2.5 2.5 0 0 0 4 9.5V12h5v5H4"/><path d="M20 7h-3.5A2.5 2.5 0 0 0 14 9.5V12h5v5h-5"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
    zap: '<path d="M13.5 2.5 4.5 13.5h7l-1 8 9-11h-7z"/>',
    wifi: '<path d="M2.5 9a14 14 0 0 1 19 0"/><path d="M5.5 12.5a9.5 9.5 0 0 1 13 0"/><path d="M9 16a4.5 4.5 0 0 1 6 0"/><path d="M12 19.5v.1"/><path d="M3 3l18 18"/>',
    bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    bookopen: '<path d="M12 6.5C10.3 5 7.8 4.5 4 4.5v13c3.8 0 6.3.5 8 2 1.7-1.5 4.2-2 8-2v-13c-3.8 0-6.3.5-8 2z"/><path d="M12 6.5v13"/>',
    play: '<path d="M8 5.5v13l10.5-6.5z"/>',
    pause: '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
    thumb: '<path d="M7 10.5V20"/><path d="M7 10.5 11 3a2.6 2.6 0 0 1 2.9 3.3L13 9.5h5.2a2 2 0 0 1 2 2.4l-1.4 6.6a2 2 0 0 1-2 1.5H4.5a1.5 1.5 0 0 1-1.5-1.5V12a1.5 1.5 0 0 1 1.5-1.5z"/>',
  };
  const icon = (name, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  const spinner = '<span class="spin" aria-hidden="true"></span>';

  /* ─── 작은 도우미 ─── */
  const hashOf = (s) => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
  // 부서는 정해진 부서 색(config.deptColors), 그 밖(사람 이름 아바타 등)은 이름으로 고른 색
  const DEPT_COLORS = C.deptColors || {};
  const DEPT_SLUG = Object.fromEntries(Object.keys(DEPT_COLORS).map((d, i) => [d, `d${i}`]));
  const tone = (s) => DEPT_SLUG[s] || ['blue', 'sky', 'sun', 'green', 'rose'][hashOf(s) % 5];
  // 부서 색 CSS를 설정에서 만들어 붙임 (부서 칩·점·태그·달력 막대·부서 카드 모두 같은 색)
  (function deptColorStyles() {
    const css = Object.entries(DEPT_COLORS).map(([d, c]) => {
      const k = DEPT_SLUG[d];
      return `.t-${k}{background:color-mix(in srgb,${c.base} 45%,var(--surface));color:${c.ink}}
[data-theme="dark"] .t-${k}{background:color-mix(in srgb,${c.strong} 22%,var(--surface));color:${c.base}}
.c-${k}{color:${c.ink}}[data-theme="dark"] .c-${k}{color:${c.base}}
.cal__dots .t-${k},.evt__bar.t-${k},.ddot.t-${k}{background:${c.strong}}
.story.t-${k}{color:${c.strong}}
.ev-${k}{--ev:${c.strong};--ev-soft:color-mix(in srgb,${c.base} 40%,transparent)}
[data-theme="dark"] .ev-${k}{--ev:${c.base};--ev-soft:color-mix(in srgb,${c.strong} 24%,transparent)}`;
    }).join('\n');
    const el = document.createElement('style');
    el.id = 'deptColors';
    el.textContent = css;
    document.head.appendChild(el);
  })();
  // 프로필 사진: 아이디를 알면 (앱에서 바꾼 사진 → 깨사모 사진) 순서로, 모르면 이름 첫 글자
  const picCache = new Map(); // 아이디 → 사진 주소('' = 사진 없음)
  const okPic = (u) => /^(https:\/\/|data:image\/(jpeg|webp|png);base64,)/.test(u || '');
  function avatar(name, url, size = 'md', uid = '') {
    const n = String(name || '').trim();
    const initial = esc(n ? (/^[가-힣]/.test(n) ? n[0] : n[0].toUpperCase()) : '·');
    const u = (uid && picCache.get(uid)) || url;
    const img = okPic(u) ? `<img src="${esc(u)}" alt="" loading="lazy" onerror="this.remove()">` : '';
    return `<span class="av av--${size} t-${tone(n)}"${uid ? ` data-uid="${esc(uid)}"` : ''} aria-hidden="true">${initial}${img}</span>`;
  }
  // 화면에 아이디 달린 아바타가 생기면 사진을 모아서 한 번에 받아 채움
  let picTimer = 0;
  const picPending = new Set();
  function paintPics(root = document) {
    root.querySelectorAll('.av[data-uid]').forEach((el) => {
      const u = picCache.get(el.dataset.uid);
      if (!okPic(u)) return;
      const img = el.querySelector('img');
      if (img) { if (img.getAttribute('src') !== u) img.src = u; return; }
      el.insertAdjacentHTML('beforeend', `<img src="${esc(u)}" alt="" loading="lazy" onerror="this.remove()">`);
    });
  }
  async function fillPics() {
    if (!auth.hash) return;
    const want = [...new Set([...document.querySelectorAll('.av[data-uid]')].map((el) => el.dataset.uid))]
      .filter((x) => x && !picCache.has(x) && !picPending.has(x)).slice(0, 60);
    if (want.length) {
      want.forEach((x) => picPending.add(x));
      const r = await callApi('avatar_get', { ids: want });
      want.forEach((x) => { picPending.delete(x); picCache.set(x, r.status === 'ok' ? (r.result?.[x] || '') : ''); });
    }
    paintPics();
  }
  new MutationObserver(() => { clearTimeout(picTimer); picTimer = setTimeout(fillPics, 200); })
    .observe(document.body, { childList: true, subtree: true });
  const tag = (dept) => (dept ? `<span class="tag t-${tone(dept)}">${esc(dept)}</span>` : '');
  function rel(d) {
    if (!d) return '';
    const t = d instanceof Date ? d.getTime() : d;
    const diff = Date.now() - t;
    const day = new Date(t);
    if (diff < 60e3) return '방금';
    if (diff < 3600e3) return `${Math.floor(diff / 60e3)}분 전`;
    if (diff < 86400e3) return `${Math.floor(diff / 3600e3)}시간 전`;
    if (diff < 2 * 86400e3) return '어제';
    if (diff < 7 * 86400e3) return `${Math.floor(diff / 86400e3)}일 전`;
    return day.getFullYear() === new Date().getFullYear() ? `${day.getMonth() + 1}월 ${day.getDate()}일` : dotDate(day);
  }
  const fullDate = (d) => (d ? `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEK[d.getDay()]})` : '');
  const errText = (r) => (typeof r?.result === 'string' && r.result ? r.result : '알 수 없는 오류');

  // 지난번 방문 시각 — 그 뒤에 올라온 글에 "새 글" 표시
  const prevSeen = store.get('seenAt', 0);
  store.set('seenAt', Date.now());
  const isNew = (p) => prevSeen && p.createdAt > prevSeen;

  /* ─── 알림: 토스트 / 스낵바 (되돌리기 버튼) ─── */
  let toastTimer;
  function toast(msg, opt = {}) {
    const t = document.getElementById('toast');
    t.innerHTML = `<span>${esc(msg)}</span>${opt.action ? `<button type="button">${esc(opt.action.label)}</button>` : ''}`;
    t.className = 'toast show' + (opt.tone === 'error' ? ' is-error' : '');
    if (opt.action) t.querySelector('button').onclick = () => { t.classList.remove('show'); opt.action.onClick(); };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), opt.action ? 5000 : 2400);
  }

  // button 태그가 아닌데 누르는 칸(달력 날짜·성경 절 등): 키보드 Enter·스페이스로도 누를 수 있게
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const t = e.target;
    if (!(t instanceof HTMLElement) || t.getAttribute('role') !== 'button' || /^(BUTTON|A|INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    e.preventDefault();
    t.click();
  });

  /* ─── 모달 / 바텀시트 (휴대폰에선 아래에서 올라오고, 컴퓨터에선 가운데) ─── */
  /* 뒤로가기로 닫히는 창: 열 때 기록을 하나 올려 두고, 뒤로가기를 누르면 화면 이동 대신 창만 닫음 */
  const backSheets = [];
  let sheetPopSkip = 0;
  window.addEventListener('popstate', (e) => {
    if (sheetPopSkip > 0) { sheetPopSkip--; e.stopImmediatePropagation(); return; }
    const top = backSheets.pop();
    if (!top) return;
    e.stopImmediatePropagation();
    top(null, true);
  });
  // 창이 떠 있는 동안 뒤 화면이 스크롤되지 않게 (창이 여러 개 겹쳐도 다 닫혀야 풀림)
  let scrollLocks = 0;
  function lockScroll(on) {
    scrollLocks = Math.max(0, scrollLocks + (on ? 1 : -1));
    document.documentElement.classList.toggle("is-locked", scrollLocks > 0);
  }
  function openSheet({ title = '', body = '', actions = [], dismissable = true, backClose = false } = {}) {
    const layer = document.getElementById('layer');
    const el = document.createElement('div');
    el.className = 'sheet-wrap';
    el.innerHTML = `
      <div class="sheet-backdrop"></div>
      <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="sheet__grip" aria-hidden="true"></div>
        ${title ? `<h2 class="sheet__title">${esc(title)}</h2>` : ''}
        <div class="sheet__body">${body}</div>
        ${actions.length ? `<div class="sheet__actions">${actions.map((a, i) => `<button type="button" class="btn ${a.kind === 'primary' ? 'btn--primary' : a.kind === 'danger' ? 'btn--danger' : ''}" data-i="${i}">${a.icon ? icon(a.icon) : ''}${esc(a.label)}</button>`).join('')}</div>` : ''}
      </div>`;
    layer.appendChild(el);
    lockScroll(true);
    const prevFocus = document.activeElement;
    let resolve;
    const result = new Promise((r) => { resolve = r; });
    let closed = false;
    const close = (v = null, fromPop = false) => {
      if (closed || !el.isConnected) return;
      closed = true;
      if (backClose && !fromPop) {
        const i = backSheets.indexOf(close);
        if (i >= 0) backSheets.splice(i, 1);
        // 버튼으로 닫았으면 올려 둔 기록을 걷어 냄 (이 뒤로가기는 화면 이동에 안 씀)
        if ((history.state || {}).yaSheet) { sheetPopSkip++; history.back(); }
      }
      el.classList.remove('open');
      document.removeEventListener('keydown', onKey);
      setTimeout(() => el.remove(), reduceMotion() ? 0 : 200);
      lockScroll(false);
      prevFocus?.focus?.();
      resolve(v);
    };
    const onKey = (e) => { if (e.key === 'Escape' && dismissable) close(null); };
    document.addEventListener('keydown', onKey);
    // 휴대폰: 올라온 창을 아래로 끌어내리면 닫힘 (맨 위에서부터 끌 때만, 안쪽 내용 스크롤과 안 겹치게)
    if (dismissable) {
      const sh = el.querySelector('.sheet');
      const bd = el.querySelector('.sheet-backdrop');
      let y0 = 0, t0 = 0, dy = 0, drag = false, can = false;
      sh.addEventListener('touchstart', (e) => {
        if (e.touches.length !== 1 || !window.matchMedia('(max-width: 860px)').matches) { can = false; return; }
        const top = sh.getBoundingClientRect().top;
        y0 = e.touches[0].clientY; t0 = Date.now(); dy = 0; drag = false;
        can = sh.scrollTop <= 0 || y0 - top < 64; // 맨 위로 올라가 있거나 손잡이 쪽을 잡았을 때
      }, { passive: true });
      sh.addEventListener('touchmove', (e) => {
        if (!can) return;
        dy = e.touches[0].clientY - y0;
        if (!drag) {
          if (dy < 6) { if (dy < -6) can = false; return; }
          drag = true; sh.style.transition = 'none'; bd.style.transition = 'none';
        }
        e.preventDefault();
        const d = Math.max(0, dy);
        sh.style.transform = `translateY(${d}px)`;
        bd.style.opacity = String(Math.max(0, 1 - d / (sh.offsetHeight || 1)));
      }, { passive: false });
      const end = () => {
        if (!drag) return;
        drag = false;
        const fast = dy > 40 && dy / Math.max(1, Date.now() - t0) > 0.6;
        sh.style.transition = ''; bd.style.transition = '';
        sh.style.transform = ''; bd.style.opacity = '';
        if (dy > Math.min(140, sh.offsetHeight * 0.3) || fast) close(null);
      };
      sh.addEventListener('touchend', end);
      sh.addEventListener('touchcancel', end);
    }
    if (dismissable) {
      el.querySelector('.sheet-backdrop').onclick = () => close(null);
    }
    if (backClose) { history.pushState({ yaSheet: 1 }, '', location.hash || '#/'); backSheets.push(close); }
    el.querySelectorAll('[data-i]').forEach((b) => { b.onclick = () => close(actions[Number(b.dataset.i)].value); });
    requestAnimationFrame(() => {
      el.classList.add('open');
      (el.querySelector('.btn--primary, .btn--danger, [data-i]') || el.querySelector('.sheet'))?.focus?.();
    });
    return { el, result, close };
  }
  const confirmSheet = (title, body, okLabel, kind = 'primary') =>
    openSheet({ title, body: `<p class="sheet__text">${body}</p>`, actions: [{ label: '취소', value: false }, { label: okLabel, value: true, kind }] }).result;

  /* ─── 사진 크게 보기 ─── */
  function lightbox(list, start = 0) {
    let i = start;
    const layer = document.getElementById('layer');
    const el = document.createElement('div');
    el.className = 'lb';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', '사진 크게 보기');
    el.innerHTML = `
      <button class="lb__close" type="button" aria-label="닫기">${icon('x')}</button>
      <div class="lb__count" aria-live="polite"></div>
      ${list.length > 1 ? `<button class="lb__nav lb__prev" type="button" aria-label="이전 사진">${icon('left')}</button><button class="lb__nav lb__next" type="button" aria-label="다음 사진">${icon('right')}</button>` : ''}
      <img class="lb__img" alt="">`;
    layer.appendChild(el);
    const prevFocus = document.activeElement;
    lockScroll(true);
    const $img = el.querySelector('.lb__img');
    const show = () => {
      // 작은 그림을 먼저 보여 주고, 원본이 다 내려오면 바꿔치기 (느린 데이터에서도 바로 보이게)
      const full = list[i], small = thumbUrl(full);
      $img.classList.remove('loaded');
      $img.onload = () => $img.classList.add('loaded');
      $img.onerror = () => { if ($img.src !== full) $img.src = full; };
      $img.src = small;
      if (small !== full) { const big = new Image(); big.onload = () => { if (list[i] === full) $img.src = full; }; big.src = full; }
      el.querySelector('.lb__count').textContent = list.length > 1 ? `${i + 1} / ${list.length}` : '';
      $img.alt = list.length > 1 ? `사진 ${i + 1} / ${list.length}` : '사진';
    };
    const go = (d) => { i = (i + d + list.length) % list.length; show(); };
    let shut = false;
    const close = () => {
      if (shut) return; shut = true;
      document.removeEventListener('keydown', onKey); el.classList.remove('open'); setTimeout(() => el.remove(), 180);
      lockScroll(false); prevFocus?.focus?.();
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1); };
    document.addEventListener('keydown', onKey);
    el.querySelector('.lb__close').onclick = close;
    el.onclick = (e) => { if (e.target === el) close(); };
    el.querySelector('.lb__prev')?.addEventListener('click', () => go(-1));
    el.querySelector('.lb__next')?.addEventListener('click', () => go(1));
    let x0 = null;
    el.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    el.addEventListener('touchend', (e) => {
      if (x0 == null) return;
      const dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 50 && list.length > 1) go(dx < 0 ? 1 : -1);
      x0 = null;
    });
    show();
    requestAnimationFrame(() => { el.classList.add('open'); el.querySelector('.lb__close').focus(); });
  }
  // 교회 서버(file*.jbch.org)는 올린 사진마다 600px짜리 작은 그림(sum_파일이름)을 만들어 둠.
  // 원본은 4000~5700px·수 MB라 느린 데이터에선 안 보일 수 있어서, 목록·카드엔 작은 그림을 쓰고 원본은 크게 볼 때만
  const thumbUrl = (u) => (/^https:\/\/file\d*\.jbch\.org\//.test(String(u)) && !/\/sum_[^/]+$/.test(u) ? String(u).replace(/\/([^/]+)$/, '/sum_$1') : String(u || ''));
  // 글 안에서는 선명하게: 작은 그림으로 먼저 보여 주고, 원본이 다 내려오면 바꿔 끼움 (위에서부터 한 장씩)
  async function sharpen(root) {
    if (!root) return;
    for (const img of root.querySelectorAll('img[data-full]')) {
      const full = img.dataset.full;
      const got = await new Promise((ok) => { const big = new Image(); big.onload = () => ok(true); big.onerror = () => ok(false); big.src = full; });
      if (got && img.isConnected) { img.src = full; img.removeAttribute('data-full'); }
      if (!root.isConnected) return;
    }
  }
  // 사진이 다 내려오면 흐릿한 상태에서 또렷하게 / 작은 그림이 없으면 원본으로, 그것도 안 되면 빈칸 대신 바탕만
  const imgTag = (src, alt = '') => {
    const t = thumbUrl(src);
    return `<img src="${esc(t)}"${t !== src ? ` data-full="${esc(src)}"` : ''} alt="${esc(alt)}" loading="lazy" decoding="async" onload="this.classList.add('loaded')" onerror="if(this.dataset.full&&this.src!==this.dataset.full){this.src=this.dataset.full}else{this.classList.add('loaded','is-broken')}">`;
  };

  /* ─── 공통 조각 ─── */
  const pageHead = (title, sub = '', right = '') =>
    `<header class="page-head"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${right}</header>`;
  const skeletonCards = (n = 4) => `<div class="feed" aria-busy="true">${Array.from({ length: n }, () => `
    <div class="card sk-card"><div class="sk-row"><span class="sk sk-av"></span><span class="sk sk-line" style="width:32%"></span></div>
    <span class="sk sk-line" style="width:72%;height:18px"></span><span class="sk sk-line"></span><span class="sk sk-line" style="width:56%"></span></div>`).join('')}</div>`;
  function emptyState({ ic = 'search', title, desc = '', action = '' }) {
    return `<div class="empty"><span class="empty__ic">${icon(ic)}</span><b>${title}</b>${desc ? `<p>${desc}</p>` : ''}${action}</div>`;
  }
  const errorState = () => emptyState({
    ic: 'alert', title: '교제록을 불러오지 못했어요', desc: esc(state.error),
    action: `<button class="btn btn--sm" type="button" data-retry>${icon('refresh')}다시 불러오기</button>`,
  });
  const progressBar = (id, label) => `<div class="prog" id="${id}"><div class="prog__label">${esc(label)}</div><div class="prog__bar"><i style="width:0%"></i></div></div>`;
  function setProg(id, done, total, label) {
    const el = document.getElementById(id);
    if (!el) return;
    el.querySelector('i').style.width = `${total ? Math.round((done / total) * 100) : 100}%`;
    el.querySelector('.prog__label').textContent = label;
  }
  document.addEventListener('click', async (e) => {
    if (e.target.closest('[data-retry]')) { await loadPosts(true); route(); }
  });

  // 부서 칩 (순종부·사랑부 …) — 글 제목의 [2026 순종부] 에서 읽음
  function deptChips(posts, onChange) {
    const depts = [...new Set(posts.map((p) => p.dept))];
    if (depts.length < 2) return { html: '', bind() {} };
    const draw = () => [['', '전체'], ...depts.map((d) => [d, d])]
      .map(([k, l]) => `<button type="button" class="chip" data-d="${esc(k)}" aria-pressed="${state.dept === k}">${esc(l)}</button>`).join('');
    return {
      html: `<div class="chips" id="depts" role="group" aria-label="부서">${draw()}</div>`,
      bind() {
        const el = document.getElementById('depts');
        if (!el) return;
        el.onclick = (e) => {
          const b = e.target.closest('[data-d]');
          if (!b) return;
          state.dept = b.dataset.d;
          el.innerHTML = draw();
          onChange();
        };
      },
    };
  }
  const inDept = (p) => !state.dept || p.dept === state.dept;
  function searchBox(id, placeholder, value = '') {
    return `<label class="search">${icon('search')}<input id="${id}" type="search" placeholder="${placeholder}" value="${esc(value)}" autocomplete="off" enterkeyhint="search"><button type="button" class="search__clear" aria-label="검색어 지우기" ${value ? '' : 'hidden'}>${icon('x')}</button></label>`;
  }
  function bindSearch(id, onInput) {
    const $i = document.getElementById(id);
    const $c = $i.parentElement.querySelector('.search__clear');
    $i.addEventListener('input', () => { $c.hidden = !$i.value; onInput($i.value.trim()); });
    $c.onclick = () => { $i.value = ''; $c.hidden = true; onInput(''); $i.focus(); };
    return $i;
  }

  /* ─── 화면: 홈 (교제록) ─── */
  let listRedraw = null; // 위쪽 검색창·달력에서 목록을 다시 그릴 때
  const draftInfo = () => {
    const d = store.get('draft', null);
    if (!d) return null;
    const steps = [(d.people || []).length || (d.extra || '').trim(), d.verse || d.verseNote, d.share, Object.values(d.prayers || {}).some((v) => String(v).trim())];
    const done = steps.filter(Boolean).length;
    return done ? { done, total: 4 } : null;
  };
  function filterLabel() {
    const parts = [];
    if (state.dept) parts.push(state.dept);
    if (state.day) { const d = parseDate(state.day); parts.push(d ? `${d.getMonth() + 1}월 ${d.getDate()}일` : state.day); }
    return parts.join(' · ');
  }

  async function viewList({ restore = false } = {}) {
    const me = auth.me;
    const draft = draftInfo();
    $app.innerHTML = `
      <div class="stories" id="stories" aria-label="부서">${'<div class="story story--sk"><span class="sk"></span></div>'.repeat(4)}</div>
      <section class="card welcome">
        <h1 class="welcome__title">이번 주 교제</h1>
        <p class="welcome__sub" id="welcomeSub">이번 주 교제록을 불러오는 중이에요</p>
        <a class="composer" href="#/write">
          ${avatar(me?.name, me?.pic, 'md', me?.userid)}
          <span class="composer__ph">${draft ? '쓰다 만 교제록을 이어서 써 보세요' : '이번 주 교제는 어땠나요?'}</span>
        </a>
        <div class="composer__bar">
          <div class="composer__tools">
            <a href="#/write" data-tip="사진" aria-label="사진 넣기">${icon('image')}</a>
            <a href="#/write" data-tip="말씀" aria-label="말씀 적기">${icon('quote')}</a>
            <a href="#/write" data-tip="참석자" aria-label="참석자 고르기">${icon('users')}</a>
            <a href="#/write" data-tip="기도제목" aria-label="기도제목 적기">${icon('heart')}</a>
          </div>
          <div class="composer__actions">
            ${draft ? `<a class="btn btn--sm" href="#/write">${icon('pen')}이어 쓰기</a>` : ''}
            <a class="btn btn--primary btn--sm" href="#/write">${icon('send')}교제록 쓰기</a>
          </div>
        </div>
      </section>
      <section class="card upnext" id="upnext" hidden></section>
      <div class="feed-head">
        <h2 id="feedTitle">최근 교제록</h2>
        <button type="button" class="link-btn" id="clearFilter" hidden>전체 보기</button>
        <select class="select select--sm" id="month" aria-label="기간"></select>
      </div>
      <div class="chips chips--tight feed-depts" id="feedDepts" role="group" aria-label="부서별로 보기"></div>
      <div class="m-only">${searchBox('q', '이름, 말씀, 나눔으로 찾기', state.q)}</div>
      <div id="list">${skeletonCards(3)}</div>
      <div class="more" id="more"></div>`;
    // 다가오는 일정 (월정표에서)
    upcoming(3).then((list) => {
      const el = document.getElementById('upnext');
      if (!el || !list || !list.length) return;
      el.hidden = false;
      el.innerHTML = `<div class="upnext__head"><h2>${icon('calendar')}다가오는 일정</h2><a class="link-btn" href="#/calendar">월정표 보기${icon('right')}</a></div>
        <div class="upnext__list">${list.map((e) => {
          const d = parseDate(e.start);
          return `<a class="upnext__item" href="#/calendar" data-day="${esc(e.start)}"><span class="datebox ev-${evTone(e)}"><b>${d.getDate()}</b><small>${WEEK[d.getDay()]}</small></span><span><b>${esc(e.title)}</b><small>${esc([evLabel(e), e.time, e.place].filter(Boolean).join(' · '))}</small></span></a>`;
        }).join('')}</div>`;
      el.querySelectorAll('[data-day]').forEach((a) => a.addEventListener('click', () => { state.calView = a.dataset.day.slice(0, 7); state.calDay = a.dataset.day; }));
    });
    const posts = await loadPosts();
    if (!document.getElementById('list')) return;
    if (state.source === 'error') {
      document.getElementById('stories').innerHTML = '';
      document.getElementById('welcomeSub').textContent = '교제록을 불러오지 못했어요';
      document.getElementById('list').innerHTML = errorState();
      return;
    }

    // 이번 주 소식 한 줄
    const weekAgo = Date.now() - 7 * 86400e3;
    const thisWeek = posts.filter((p) => p.createdAt > weekAgo).length;
    const fresh = posts.filter(isNew).length;
    document.getElementById('welcomeSub').innerHTML = thisWeek
      ? `이번 주에 교제록 <b>${thisWeek}개</b>가 올라왔어요${fresh ? ` · 새 글 <b>${fresh}개</b>` : ''}`
      : '이번 주엔 아직 올라온 교제록이 없어요';

    // 부서 카드 줄: 인스타 스토리처럼 최근에 올라온 부서부터, 누르면 그 부서의 가장 최근 교제록으로
    // (아직 안 본 최근 글이 있으면 테두리 강조 — 이 기기에서 본 글 기준)
    const depts = [...new Set(posts.map((p) => p.dept).filter(Boolean))];
    const storySeen = new Set(store.get('storySeen', []));
    const drawStories = () => {
      document.getElementById('stories').innerHTML = `
        <a class="story story--add" href="#/write"><span class="story__plus">${icon('plus')}</span><b>교제록 쓰기</b></a>
        ${depts.map((d) => {
          const mine = posts.filter((p) => p.dept === d);
          const latest = mine[0];
          const cover = latest.photos[0] || mine.find((p) => p.photos.length)?.photos[0];
          const unseen = !storySeen.has(latest.id);
          return `<a class="story t-${tone(d)}${unseen ? ' is-unseen' : ''}" href="#/post/${encodeURIComponent(latest.id)}" data-story="${esc(latest.id)}" aria-label="${esc(d)} 최근 교제록 보기">
            ${cover ? imgTag(cover) : '<span class="story__pattern"></span>'}
            <span class="story__shade"></span>
            ${isNew(latest) ? '<span class="story__badge">새 글</span>' : ''}
            <span class="story__name"><b>${esc(d)}</b><small>${esc(rel(latest.createdAt ? new Date(latest.createdAt) : latest.date))}</small></span>
          </a>`;
        }).join('')}`;
    };
    drawStories();
    document.getElementById('stories').addEventListener('click', (e) => {
      const a = e.target.closest('[data-story]');
      if (!a) return;
      storySeen.add(a.dataset.story);
      store.set('storySeen', [...storySeen].slice(-200));
    });
    // 최근 교제록 부서별로 보기 (위쪽 칩)
    const $fd = document.getElementById('feedDepts');
    $fd.onclick = (e) => {
      const b = e.target.closest('[data-fd]');
      if (!b) return;
      state.dept = b.dataset.fd;
      drawList(); renderSideDepts();
    };

    const $month = document.getElementById('month');
    const drawMonths = () => {
      const months = [...new Set(posts.filter((p) => p.date).map((p) => monthKey(p.date)))];
      $month.innerHTML = [['', '전체 기간'], ...months.map((m) => [m, monthLabel(m)])]
        .map(([k, l]) => `<option value="${k}"${state.month === k ? ' selected' : ''}>${l}</option>`).join('');
    };
    drawMonths();
    $month.onchange = () => { state.month = $month.value; drawList(); };
    bindSearch('q', (v) => { state.q = v; syncSearchBoxes(); drawList(); });
    document.getElementById('clearFilter').onclick = () => {
      state.dept = ''; state.day = ''; state.month = ''; $month.value = '';
      drawList(); renderSideDepts(); renderPanel();
    };

    const $more = document.getElementById('more');
    const drawMore = () => {
      $more.innerHTML = state.hasMore ? `<button class="btn" type="button" id="moreBtn">이전 교제록 더 보기</button>` : '';
      const b = document.getElementById('moreBtn');
      if (b) b.onclick = async () => {
        b.disabled = true; b.innerHTML = `${spinner}불러오는 중`;
        const n = await loadMore();
        if (!document.getElementById('list')) return;
        if (n) toast(`${n}개를 더 불러왔어요`);
        drawMonths(); drawList(false); drawMore(); renderPanel();
      };
    };
    drawMore();
    fillBodies().then(() => { if (document.getElementById('list')) drawList(false); });

    function drawList(animate = true) {
      // 부서 칩: 전체 + 최근에 올라온 부서 순
      const $fdc = document.getElementById('feedDepts');
      if ($fdc) $fdc.innerHTML = [['', '전체'], ...[...new Set(posts.map((p) => p.dept).filter(Boolean))].map((d) => [d, d])]
        .map(([k, l]) => `<button type="button" class="chip" data-fd="${esc(k)}" aria-pressed="${state.dept === k}">${k ? `<i class="ddot t-${tone(k)}"></i>` : ''}${esc(l)}</button>`).join('');
      const q = state.q.toLowerCase();
      const byFilter = posts.filter((p) => inDept(p) &&
        (!state.month || (p.date && monthKey(p.date) === state.month)) &&
        (!state.day || (p.date && ymd(p.date) === state.day)));
      const rows = byFilter.filter((p) => !q || (p.title + '\n' + p.text + '\n' + p.author).toLowerCase().includes(q));
      const label = filterLabel();
      document.getElementById('feedTitle').textContent = q ? `'${state.q}' 찾은 교제록` : label ? `${label} 교제록` : '최근 교제록';
      document.getElementById('clearFilter').hidden = !(state.dept || state.day || state.month);
      const $list = document.getElementById('list');
      if (!rows.length) {
        $list.innerHTML = q
          ? emptyState({ title: `'${esc(state.q)}'에 맞는 교제록이 없어요`, desc: '다른 이름이나 낱말로 찾아보세요. 본문은 최근 교제록에서만 찾아요.', action: `<button class="btn btn--sm" type="button" id="clearQ">검색어 지우기</button>` })
          : posts.length
            ? emptyState({ ic: 'calendar', title: '이 조건에 맞는 교제록이 없어요', action: `<button class="btn btn--sm" type="button" id="resetF">필터 초기화</button>` })
            : emptyState({ ic: 'book', title: '아직 교제록이 없어요', desc: '첫 교제록을 남겨 주세요', action: `<a class="btn btn--primary btn--sm" href="#/write">${icon('pen')}교제록 쓰기</a>` });
        document.getElementById('clearQ')?.addEventListener('click', () => { state.q = ''; syncSearchBoxes(); drawList(); });
        document.getElementById('resetF')?.addEventListener('click', () => document.getElementById('clearFilter').click());
        return;
      }
      $list.innerHTML = `<div class="feed">${rows.map((p, i) => {
        const excerpt = q && !p.share.toLowerCase().includes(q) ? findSnippet(p.text, q) : summaryOf(p);
        const photo = p.photos.length > 0;
        const text = `
            <h3 class="post__title">${highlight(p.title, state.q)}</h3>
            ${p.verse ? `<p class="post__verse">${icon('quote')}${highlight(p.verse, state.q)}</p>` : ''}
            ${excerpt ? `<p class="post__excerpt">${highlight(excerpt, state.q)}</p>` : ''}`;
        // 사진이 있으면 사진이 먼저, 쓴 사람은 사진 위에 / 없으면 예전처럼 이름 줄부터
        return `
          <a class="post card${photo ? ' post--photo' : ''}${animate && !reduceMotion() ? ' rise' : ''}" style="--i:${Math.min(i, 8)}" href="#/post/${encodeURIComponent(p.id)}">
            ${photo ? `<div class="post__cover">${imgTag(p.photos[0])}
                <span class="post__chip">${avatar(p.author, '', 'xs', p.uid)}<b>${esc(p.author || '작성자')}</b><small>${fullDate(p.date)}${p.dept ? ` · ${esc(p.dept)}` : ''}</small></span>
                ${isNew(p) ? '<span class="tag tag--new post__badge">새 글</span>' : ''}
                ${p.photos.length > 1 ? `<span class="post__more">${icon('image')}${p.photos.length}</span>` : ''}
              </div>
              <div class="post__body">${text}</div>`
            : `<div class="post__head">
                ${avatar(p.author, '', 'md', p.uid)}
                <div class="post__who"><b>${esc(p.author || '작성자')}</b><span>${fullDate(p.date)}${p.dept ? ` · <em class="c-${tone(p.dept)}">${esc(p.dept)}</em>` : ''}</span></div>
                ${isNew(p) ? '<span class="tag tag--new">새 글</span>' : ''}
              </div>${text}`}
            <div class="post__foot">
              ${likeBtn(p.id, p.likes)}
              <span>${icon('msg')}댓글 ${p.comments || 0}</span>
              ${p.prayers.length ? `<span>${icon('heart')}기도제목 ${p.prayers.length}</span>` : ''}
              ${p.people.length ? `<span>${icon('users')}${p.people.length}명</span>` : ''}
              ${!p.hasBody ? '<span class="post__loading">본문 읽는 중</span>' : ''}
              <span class="post__go">자세히${icon('right')}</span>
            </div>
          </a>`;
      }).join('')}</div>`;
      checkLikes(rows.slice(0, 10).map((p) => p.id)); // 위쪽 글 몇 개만 내가 눌렀는지 확인
    }
    listRedraw = () => { if (document.getElementById('list')) drawList(false); };
    drawList(!restore);
    if (restore && state.listScroll) window.scrollTo(0, state.listScroll);
    maybeCoach();
  }
  function syncSearchBoxes() {
    ['q', 'gq'].forEach((id) => {
      const i = document.getElementById(id);
      if (i && i.value !== state.q) { i.value = state.q; const c = i.parentElement.querySelector('.search__clear'); if (c) c.hidden = !state.q; }
    });
  }

  // 목록에 보여줄 두 줄: 나눔 → 말씀 요약 → 소제목·이름 목록·날짜 줄을 뺀 본문
  function summaryOf(p) {
    if (p.share) return p.share;
    if (p.verseNote) return p.verseNote;
    // 게시판 양식 글은 첫 기도제목을 미리보기로 (예: "최준식 · 최승만 (큰 아버지): 11월 대집회…")
    const pr = p.prayers.find((x) => x.name && x.text);
    if (pr) { const s = splitPrayer(pr.text); return `${pr.name} · ${s.target ? `${s.target}: ` : ''}${s.body}`; }
    return p.text.split('\n').map((l) => l.trim()).filter((l) => l &&
      !/^[[■▶▷►●◆\-·•*]/.test(l) && !(l.length < 40 && parseDate(l)) && !/^\d+\.\s/.test(l))
      .join(' ').slice(0, 160);
  }
  function findSnippet(text, q) {
    const i = text.toLowerCase().indexOf(q);
    if (i < 0) return text.slice(0, 140);
    const s = Math.max(0, i - 30);
    return (s > 0 ? '…' : '') + text.slice(s, i + q.length + 80).replace(/\n/g, ' ');
  }

  /* ─── 화면: 글 하나 ─── */
  async function viewPost(id) {
    const back = `<a class="back" href="#/">${icon('left')}교제록</a>`;
    $app.innerHTML = `${back}<div class="card detail"><span class="sk sk-line" style="width:30%"></span><span class="sk sk-line" style="width:80%;height:24px"></span><span class="sk sk-line"></span><span class="sk sk-line"></span><span class="sk sk-line" style="width:60%"></span></div>`;
    const [p, rosters] = await Promise.all([loadDetail(id), loadRosters().catch(() => ({}))]);
    if (!document.querySelector('.detail')) return;
    if (!p) { $app.innerHTML = back + emptyState({ ic: 'alert', title: '교제록을 찾을 수 없어요', desc: '지워졌거나 볼 수 없는 글이에요' }); return; }
    const sec = (title, ic, inner, extra = '') => (inner ? `<section class="sec"><h2>${icon(ic)}${title}${extra}</h2>${inner}</section>` : '');
    const para = (s) => (s ? `<p class="sec__text">${esc(s)}</p>` : '');
    // 꾸밈·빈 줄을 살린 칸 (없으면 글자만)
    const rpara = (lines, s) => (lines && lines.length ? `<p class="sec__text">${lines.join('\n')}</p>` : para(s));
    const rv = (p.rsec?.verse || []).slice(); while (rv.length && !rv[0]) rv.shift();
    // 참석: 형제·자매를 나눠 보여 줌 (글에 표시가 없으면 부서 명단으로, 그래도 모르면 '그 밖에')
    const sexOf = (n) => p.sexes?.[n] || sexInRoster(n, p.dept, rosters);
    const chips = (list) => `<div class="people">${list.map((n) => `<span class="person">${esc(n)}</span>`).join('')}</div>`;
    const bySex = { m: [], f: [], '': [] };
    p.people.forEach((n) => bySex[sexOf(n)].push(n));
    const peopleInner = bySex.m.length || bySex.f.length
      ? [['m', '형제'], ['f', '자매'], ['', '그 밖에']].filter(([k]) => bySex[k].length)
        .map(([k, t]) => `<div class="people-grp"><h3>${t} <small>${bySex[k].length}명</small></h3>${chips(bySex[k])}</div>`).join('')
      : chips(p.people);
    const people = p.people.length ? sec('참석', 'users', peopleInner, `<small>${p.people.length}명</small>`) : '';
    // 소제목(■ 양식이든 게시판의 [ 참석 ] 양식이든)이 2개 넘게 있으면 칸별로, 아니면 원문 그대로
    const RENDER = {
      people: () => people,
      verse: () => sec('말씀', 'quote', p.verse || p.verseNote ? `<blockquote class="verse">${p.verse ? `<b>${esc(p.verse)}</b>` : ''}${rpara(rv.slice(1), p.verseNote)}</blockquote>` : ''),
      share: () => sec('나눔', 'msg', rpara(p.rsec?.share, p.share)),
      prayer: () => sec('기도제목', 'heart', p.prayers.length ? `<ul class="prs">${p.prayers.map((x) => prayerItem(x)).join('')}</ul>` : ''),
      etc: () => sec('기타', 'pin', rpara(p.rsec?.etc, p.etc)),
      writer: () => '', date: () => '',
    };
    const keys = Object.keys(p.sec || {});
    const body = keys.length >= 2
      // 참석 소제목 없이 맨 앞 'B - 이름…'으로 적은 글도 참석 칸을 맨 위에
      ? (keys.includes('people') ? '' : people) + keys.map((k) => (RENDER[k] ? RENDER[k]() : sec(esc(k), 'pin', rpara(p.rsec?.[k], (p.sec[k] || []).join('\n'))))).join('')
      : `${people}<div class="sec raw-html">${sanitize(p.body) || '<p class="muted">본문이 없어요</p>'}</div>`;
    const photos = p.photos.length
      ? sec('사진', 'image', `<div class="gallery g-${Math.min(p.photos.length, 4)}">${p.photos.map((u, i) => `<button type="button" class="gallery__item" data-photo="${i}" aria-label="사진 ${i + 1} 크게 보기">${imgTag(u)}</button>`).join('')}</div>`, `<small>${p.photos.length}장</small>`)
      : '';
    // 내가 올린 글이면 지우기 (깨사모 게시판에서도 지워짐)
    const mine = !!(p.owner && auth.me?.userid && p.owner.toLowerCase() === String(auth.me.userid).toLowerCase());
    // 이전·다음 글 (지금 불러온 목록 안에서)
    const list = state.posts || [];
    const idx = list.findIndex((x) => x.id === p.id);
    const newer = idx > 0 ? list[idx - 1] : null;
    const older = idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null;

    $app.innerHTML = `
      ${back}
      <article class="card detail">
        <div class="detail__tags">${tag(p.dept)}</div>
        <h1 class="detail__title">${esc(p.title)}</h1>
        <div class="detail__by">
          ${avatar(p.author, '', 'md', p.uid)}
          <div><b>${esc(p.author || '작성자')}</b><span>${fullDate(p.date)}${p.hits ? ` · 조회 ${p.hits}` : ''}</span></div>
          ${mine ? `<a class="btn btn--sm detail__edit" href="#/edit/${encodeURIComponent(p.id)}">${icon('pen')}고치기</a><button type="button" class="btn btn--sm detail__del" id="postDel">${icon('trash')}지우기</button>` : ''}
        </div>
        ${body}
        ${photos}
        <div class="react">${likeBtn(p.id, p.likes)}<span class="react__hint">마음에 들면 좋아요를 눌러 주세요</span></div>
        <section class="sec" id="comments"></section>
      </article>
      ${newer || older ? `<nav class="pager">
        ${older ? `<a href="#/post/${encodeURIComponent(older.id)}">${icon('left')}<span><small>이전 글</small>${esc(older.title)}</span></a>` : '<span></span>'}
        ${newer ? `<a class="pager__next" href="#/post/${encodeURIComponent(newer.id)}"><span><small>다음 글</small>${esc(newer.title)}</span>${icon('right')}</a>` : ''}
      </nav>` : ''}`;
    $app.querySelectorAll('[data-photo]').forEach((b) => { b.onclick = () => lightbox(p.photos, Number(b.dataset.photo)); });
    const $del = document.getElementById('postDel');
    if ($del) $del.onclick = async () => {
      if (!(await confirmSheet('이 교제록을 지울까요?', '깨사모 게시판에서도 지워지고, 되돌릴 수 없어요.', '지우기', 'danger'))) return;
      $del.disabled = true; $del.innerHTML = `${spinner}지우는 중`;
      const r = await callApi('board_delete', { uid: p.id });
      if (r.status !== 'ok') { $del.disabled = false; $del.innerHTML = `${icon('trash')}지우기`; return toast(`지우지 못했어요: ${errText(r)}`, { tone: 'error' }); }
      state.posts = null; state.loading = null;
      toast('교제록을 지웠어요');
      location.hash = '#/';
    };
    sharpen($app.querySelector('.gallery'));
    bindPrayerMore($app);
    checkLikes([p.id]);
    drawComments(p);
  }

  /* ─── 좋아요 (교회 사이트 게시판의 '좋아요'와 같은 값) ───
   * 피드·글·앨범 어디서 눌러도 같은 숫자가 함께 바뀜. 내가 눌렀는지는 화면에 보이는 글만 조금씩 확인 */
  const likeState = new Map(); // 글 번호 → { liked: true/false/null(모름), count }
  function likeOf(id, count = 0) {
    let s = likeState.get(id);
    if (!s) { s = { liked: null, count }; likeState.set(id, s); } else if (s.liked === null && !s.busy) s.count = count;
    return s;
  }
  const likeBtn = (id, count) => {
    const s = likeOf(String(id), Number(count) || 0);
    return `<button type="button" class="like${s.liked ? ' is-on' : ''}" data-like="${esc(id)}" aria-pressed="${!!s.liked}" aria-label="좋아요 ${s.count}개">${icon('thumb')}<span>${s.count}</span></button>`;
  };
  function paintLike(id) {
    const s = likeState.get(id);
    document.querySelectorAll(`[data-like="${CSS.escape(id)}"]`).forEach((b) => {
      b.classList.toggle('is-on', !!s.liked);
      b.setAttribute('aria-pressed', String(!!s.liked));
      b.setAttribute('aria-label', `좋아요 ${s.count}개`);
      b.querySelector('span').textContent = s.count;
    });
  }
  const likedFrom = (r) => [true, 1, '1', 'Y', 'y', 'yes', 'true'].includes(r.liked ?? r.result?.liked);
  async function checkLikes(ids) {
    for (const id of ids.map(String)) {
      const s = likeState.get(id);
      if (!s || s.liked !== null || s.busy) continue;
      const r = await callApi('comment', { mode: 'chkLike', board_uid: id });
      if (r.status !== 'ok') continue;
      s.liked = likedFrom(r);
      const total = r.total_like ?? r.result?.total_like;
      if (total != null) s.count = Number(total) || 0;
      paintLike(id);
    }
  }
  async function toggleLike(id) {
    const s = likeOf(id);
    if (s.busy) return;
    if (s.liked === null) await checkLikes([id]);
    s.busy = true;
    const was = !!s.liked;
    s.liked = !was; s.count = Math.max(0, s.count + (was ? -1 : 1));
    paintLike(id); // 먼저 바꿔 보여 주고, 실패하면 되돌림
    const r = await callApi('comment', { mode: 'processLike', board_uid: id, sw: was ? 2 : 1 });
    s.busy = false;
    if (r.status !== 'ok') {
      s.liked = was; s.count = Math.max(0, s.count + (was ? 1 : -1)); paintLike(id);
      toast(`좋아요를 누르지 못했어요: ${errText(r)}`, { tone: 'error' });
      return;
    }
    const total = r.total_like ?? r.result?.total_like;
    if (total != null) s.count = Number(total) || 0;
    if (r.process === 'plus' || r.process === 'minus') s.liked = r.process === 'plus';
    paintLike(id);
  }
  // 카드 전체가 링크라서, 좋아요 버튼을 누를 땐 글로 넘어가지 않게 먼저 가로챔
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-like]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    toggleLike(b.dataset.like);
  }, true);

  async function drawComments(p) {
    const $c = document.getElementById('comments');
    if (!$c) return;
    $c.innerHTML = `<h2>${icon('msg')}댓글</h2><div class="sk sk-line" style="width:50%"></div>`;
    const r = await callApi('board_comment', { board_uid: p.id, orderby: 'ASC' });
    if (!document.getElementById('comments')) return;
    // 댓글 API는 { status } 없이 배열만 돌려줌
    const list = (Array.isArray(r) ? r : (Array.isArray(r.result) ? r.result : [])).filter((x) => x && x.comment)
      .map((x) => ({ ...x, text: htmlToText(x.comment) }));
    const myId = String(auth.me?.userid || '').toLowerCase();
    const isMine = (x) => myId && String(x.userid || '').toLowerCase() === myId;
    const item = (x) => {
      const d = x.created ? new Date(String(x.created).replace(' ', 'T')) : null;
      return `<li class="${x.pending ? 'is-pending' : ''}">
        ${avatar(x.username, x.profilePic, 'sm', x.userid)}
        <div class="cmt__body">
          <div class="cmt__head"><b>${esc(x.username || '')}</b>${x.sex ? `<span>${esc(x.sex)}</span>` : ''}<time>${x.pending ? '보내는 중' : esc(rel(d && !isNaN(d) ? d : null))}</time>
            ${isMine(x) && !x.pending ? `<button type="button" class="cmt__del" data-del="${esc(x.uid)}" aria-label="내 댓글 지우기">${icon('trash')}</button>` : ''}</div>
          <p>${esc(x.text)}</p>
        </div></li>`;
    };
    const draw = () => {
      const $list = $c.querySelector('.cmts');
      $c.querySelector('h2 small').textContent = list.length || '';
      $list.innerHTML = list.length ? list.map(item).join('') : `<li class="cmt__empty">아직 댓글이 없어요. 첫 댓글을 남겨 주세요</li>`;
      $list.querySelectorAll('[data-del]').forEach((b) => {
        b.onclick = async () => {
          if (!(await confirmSheet('댓글을 지울까요?', '지운 댓글은 되돌릴 수 없어요.', '지우기', 'danger'))) return;
          const i = list.findIndex((x) => String(x.uid) === b.dataset.del);
          const [gone] = list.splice(i, 1);
          draw();
          const res = await callApi('comment', { mode: 'del_comment', board_uid: p.id, comment_uid: b.dataset.del });
          if (res.status !== 'ok') { list.splice(i, 0, gone); draw(); toast(`지우지 못했어요: ${errText(res)}`, { tone: 'error' }); return; }
          p.comments = Math.max(0, (p.comments || 1) - 1);
          toast('댓글을 지웠어요');
        };
      });
    };
    $c.innerHTML = `
      <h2>${icon('msg')}댓글<small></small></h2>
      <ul class="cmts"></ul>
      <form class="cmt-form" id="cmtForm">
        ${avatar(auth.me?.name, auth.me?.pic, 'sm', auth.me?.userid)}
        <div class="cmt-form__box">
          <textarea name="comment" rows="1" maxlength="1000" placeholder="댓글 남기기" aria-label="댓글"></textarea>
          <button class="cmt-form__send" type="submit" aria-label="댓글 등록" disabled>${icon('send')}</button>
        </div>
      </form>`;
    draw();
    const $form = document.getElementById('cmtForm');
    const $ta = $form.comment;
    const $send = $form.querySelector('button');
    // 댓글 칸 높이: 비었으면 한 줄, 쓰는 만큼 늘어나다 다섯 줄에서 멈춤 (일부 휴대폰에서 칸이 길게 나오던 문제)
    const autosize = () => {
      if (!$ta.value) { $ta.style.height = ''; return; }
      $ta.style.height = '0px';
      $ta.style.height = `${Math.min(Math.max($ta.scrollHeight, 34), 120)}px`;
    };
    $ta.addEventListener('input', () => { autosize(); $send.disabled = $ta.value.trim().length < 2; });
    $ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) $form.requestSubmit(); });
    $form.onsubmit = async (e) => {
      e.preventDefault();
      const text = $ta.value.trim();
      if (text.length < 2) return;
      // 낙관적 UI: 먼저 목록에 보여주고, 실패하면 되돌림
      const temp = { uid: 'tmp', username: auth.me?.name || '나', userid: auth.me?.userid, text, pending: true };
      list.push(temp); draw();
      $ta.value = ''; autosize(); $send.disabled = true;
      const res = await callApi('comment', { mode: 'add_comment', board_uid: p.id, comment: text, url: p.link || `${location.origin}/#/post/${p.id}` });
      const i = list.indexOf(temp);
      if (res.status !== 'ok') {
        list.splice(i, 1); draw();
        $ta.value = text; autosize(); $send.disabled = false;
        toast(`댓글을 달지 못했어요: ${errText(res)}`, { tone: 'error' });
        return;
      }
      list[i] = { ...temp, pending: false, uid: res.uid || res.result?.uid || '', created: new Date().toISOString() };
      p.comments = (p.comments || 0) + 1;
      draw();
      if (!list[i].uid) drawComments(p); // 번호를 못 받았으면 목록을 새로 받아 지우기 버튼 살리기
    };
  }

  /* ─── 기도제목 읽기 좋게 ───
   * "백영주 (대학동기) : 내용" → 누구를 위한 기도인지(백영주 · 대학동기)를 따로 보여주고 내용은 넉넉하게
   */
  // "곽윤례 (큰 어머님), 나상규 (큰 아버지) : 내용" → 대상 "곽윤례 (큰 어머님), 나상규 (큰 아버지)" + 내용
  function splitPrayer(text) {
    const t = String(text || '').trim();
    const i = t.search(/[:：]/);
    if (i > 0 && i <= 48) {
      const before = t.slice(0, i).trim().replace(/\s+,/g, ',');
      const body = t.slice(i + 1).trim();
      // 문장이 아니라 이름(관계) 모음일 때만 대상으로 봄
      if (body.length >= 2 && /[가-힣A-Za-z]/.test(before) && !/[.!?。]|습니다|해요|있도록|위해/.test(before) && before.split(/\s+/).length <= 8) {
        return { target: before, body };
      }
    }
    return { target: '', body: t };
  }
  // 대상 글씨: 괄호 속 관계는 작게
  const targetHtml = (s, q) => highlight(s, q).replace(/\s*[(（]([^)）]{1,20})[)）]/g, ' <small>$1</small>');
  function prayerItem(x, q = '', { showName = true, showDate = false } = {}) {
    const s = splitPrayer(x.text);
    return `<li class="pr${showName ? '' : ' pr--noav'}">
      ${showName ? avatar(x.name || '·', '', 'sm') : ''}
      <div class="pr__main">
        ${showName || (showDate && x.date) ? `<div class="pr__head">${showName ? `<b>${highlight(x.name || '이름 없음', q)}</b>` : ''}${showDate && x.date ? `<span class="pr__date">${esc(fullDate(x.date))}</span>` : ''}</div>` : ''}
        ${s.target ? `<span class="pr__for">${icon('heart')}<span>${targetHtml(s.target, q)}</span></span>` : ''}
        <p class="pr__body">${highlight(s.body, q)}</p>
        <button type="button" class="pr__more" hidden>더 보기</button>
      </div>
    </li>`;
  }
  // 긴 기도제목은 여섯 줄까지만 보이고 "더 보기"
  function bindPrayerMore(root) {
    root.querySelectorAll('.pr').forEach((li) => {
      const p = li.querySelector('.pr__body');
      const b = li.querySelector('.pr__more');
      if (p.scrollHeight > p.clientHeight + 2) {
        b.hidden = false;
        b.onclick = () => { const open = li.classList.toggle('is-open'); b.textContent = open ? '접기' : '더 보기'; };
      }
    });
  }

  /* ─── 화면: 기도제목 ─── */
  async function viewPrayers() {
    $app.innerHTML = `
      ${pageHead('기도제목', '서로의 기도제목을 기억하고 함께 기도해요')}
      <div class="toolbar">
        ${searchBox('pq', '이름이나 내용으로 찾기')}
        <div class="seg" role="group" aria-label="보기 방식" id="pmode"></div>
      </div>
      <div id="deptWrap"></div>
      <div id="plist">${progressBar('pprog', '최근 교제록 읽는 중')}${skeletonCards(3)}</div>`;
    const posts = await loadPosts();
    if (!document.getElementById('plist')) return;
    if (state.source === 'error') { document.getElementById('plist').innerHTML = errorState(); return; }
    await fillBodies((d, t) => setProg('pprog', d, t, `최근 교제록 읽는 중 · ${d}/${t}`));
    if (!document.getElementById('plist')) return;
    const dc = deptChips(posts, () => draw());
    document.getElementById('deptWrap').innerHTML = dc.html;
    dc.bind();
    const $mode = document.getElementById('pmode');
    let q = '';
    const drawMode = () => {
      $mode.innerHTML = [['week', '모임별'], ['person', '사람별']]
        .map(([k, l]) => `<button type="button" data-k="${k}" aria-pressed="${state.prayerMode === k}">${l}</button>`).join('');
    };
    $mode.onclick = (e) => { const b = e.target.closest('[data-k]'); if (b) { state.prayerMode = b.dataset.k; drawMode(); draw(); } };
    bindSearch('pq', (v) => { q = v; draw(); });
    drawMode();
    draw();

    function draw() {
      const items = posts.filter(inDept).flatMap((p) => p.prayers.map((x) => ({ ...x, date: p.date, postId: p.id, dept: p.dept })));
      const ql = q.toLowerCase();
      const rows = items.filter((x) => !ql || (x.name + ' ' + x.text).toLowerCase().includes(ql));
      const $l = document.getElementById('plist');
      if (!rows.length) {
        $l.innerHTML = q
          ? emptyState({ title: `'${esc(q)}'에 맞는 기도제목이 없어요` })
          : emptyState({ ic: 'heart', title: '아직 모인 기도제목이 없어요', desc: `최근 교제록 ${C.board.bodiesToLoad}개에서 모아요` });
        return;
      }
      const byPerson = state.prayerMode === 'person';
      const groups = new Map();
      for (const x of rows) {
        // 주차별은 교제록 한 편(모임 하나)씩, 사람별은 이름으로 묶음
        const key = byPerson ? (x.name || '이름 없음') : x.postId;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(x);
      }
      $l.innerHTML = `<div class="pgrid">${[...groups].map(([key, list]) => {
        const f = list[0];
        const head = byPerson
          ? `${avatar(key, '', 'md')}<div class="psec__title"><b>${highlight(key, q)}</b><small>기도제목 ${list.length}개</small></div>`
          : `<span class="datebox"><b>${f.date ? f.date.getDate() : '·'}</b><small>${f.date ? `${f.date.getMonth() + 1}월` : ''}</small></span>
             <div class="psec__title"><b>${f.date ? esc(fullDate(f.date)) : '날짜 없음'}</b><small>${f.dept ? `${tag(f.dept)} ` : ''}${list.length}명</small></div>
             <a class="link-btn psec__go" href="#/post/${encodeURIComponent(f.postId)}">교제록${icon('right')}</a>`;
        return `<section class="card psec"><header class="psec__head">${head}</header>
          <ul class="prs">${list.map((x) => prayerItem(x, q, { showName: !byPerson, showDate: byPerson })).join('')}</ul></section>`;
      }).join('')}</div>`;
      bindPrayerMore($l);
    }
  }

  /* ─── 화면: 참석 흐름 (관리자) ─── */
  async function viewAttendance() {
    $app.innerHTML = `${pageHead('참석 흐름', '주마다 누가 함께했는지 살펴봐요', '<span class="tag t-sun">관리자</span>')}<div id="deptWrap"></div><div id="body">${progressBar('aprog', '최근 교제록 읽는 중')}${skeletonCards(2)}</div>`;
    const all = await loadPosts();
    if (!document.getElementById('body')) return;
    if (state.source === 'error') { document.getElementById('body').innerHTML = errorState(); return; }
    await fillBodies((d, t) => setProg('aprog', d, t, `최근 교제록 읽는 중 · ${d}/${t}`));
    if (!document.getElementById('body')) return;
    const dc = deptChips(all.filter((p) => p.people.length), () => viewAttendance());
    document.getElementById('deptWrap').innerHTML = dc.html;
    dc.bind();
    const posts = all.filter((p) => p.date && p.people.length && inDept(p));
    const $b = document.getElementById('body');
    if (!posts.length) { $b.innerHTML = emptyState({ ic: 'users', title: '참석자 정보가 있는 교제록이 없어요' }); return; }
    const weeks = posts.slice(0, 12).reverse();
    const max = Math.max(...weeks.map((p) => p.people.length));
    const avg = weeks.reduce((s, p) => s + p.people.length, 0) / weeks.length;
    const recent = posts.slice(0, 8);
    const count = new Map();
    recent.forEach((p) => p.people.forEach((n) => count.set(n, (count.get(n) || 0) + 1)));
    const names = [...count.keys()].sort((a, b) => count.get(b) - count.get(a) || a.localeCompare(b, 'ko'));
    const cols = [...recent].reverse();
    const diff = posts[1] ? posts[0].people.length - posts[1].people.length : 0;
    $b.innerHTML = `
      <div class="stats">
        <div class="stat card"><small>지난 모임</small><b>${posts[0].people.length}<em>명</em></b>${posts[1] ? `<span class="${diff >= 0 ? 'up' : 'down'}">${diff >= 0 ? '+' : ''}${diff} 지난번보다</span>` : ''}</div>
        <div class="stat card"><small>평균 · 최근 ${weeks.length}번 <button type="button" class="tip" data-tip="최근 ${weeks.length}번 모임의 참석 인원을 더해서 나눈 값이에요" aria-label="평균 설명">${icon('alert')}</button></small><b>${avg.toFixed(1)}<em>명</em></b></div>
        <div class="stat card"><small>함께한 사람</small><b>${names.length}<em>명</em></b></div>
      </div>
      <section class="card block">
        <h2 class="block__title">모임별 참석 인원</h2>
        <div class="trend" role="img" aria-label="모임별 참석 인원 막대그래프">
          ${weeks.map((p, i) => `
            <div class="trend__bar${i === weeks.length - 1 ? ' is-last' : ''}" title="${fullDate(p.date)} · ${p.people.length}명">
              <b>${p.people.length}</b><i style="height:${Math.max(6, Math.round((p.people.length / max) * 100))}%"></i>
              <span>${p.date.getMonth() + 1}/${p.date.getDate()}</span>
            </div>`).join('')}
        </div>
      </section>
      <section class="card block">
        <h2 class="block__title">최근 ${cols.length}번 출석표</h2>
        <div class="matrix-wrap">
          <table class="matrix">
            <thead><tr><th>이름</th>${cols.map((p) => `<th>${p.date.getMonth() + 1}/${p.date.getDate()}</th>`).join('')}<th>참석</th></tr></thead>
            <tbody>${names.map((n) => `<tr><td>${esc(n)}</td>${cols.map((p) => `<td><span class="dot${p.people.includes(n) ? ' on' : ''}" aria-label="${p.people.includes(n) ? '참석' : '불참'}"></span></td>`).join('')}<td class="rate">${count.get(n)}/${cols.length}</td></tr>`).join('')}</tbody>
          </table>
        </div>
      </section>`;
  }

  /* ─── 명단 ─── */
  // 부서별 명단 (Cloudflare 환경 변수 ROSTERS → 로그인한 회원만 받음, 기기에 저장 안 함)
  async function loadRosters() {
    if (!auth.hash) return {};
    if (!state.rosters) {
      const r = await callApi('rosters');
      state.rosters = r.status === 'ok' && r.result && typeof r.result === 'object' ? r.result : {};
    }
    return state.rosters;
  }

  /* ─── 사진 축소 ─── */
  async function shrink(file, max = 1600, quality = 0.85) {
    let img;
    try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch {
      img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); });
    }
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', quality));
    const name = file.name.replace(/\.[^.]+$/, '') + '_축소.jpg';
    return { blob, name, url: URL.createObjectURL(blob), before: file.size, after: blob.size };
  }
  const mb = (n) => (n / 1048576).toFixed(n > 1048576 ? 1 : 2) + 'MB';
  async function copyRich(html, text) {
    try {
      if (window.ClipboardItem && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([text], { type: 'text/plain' }),
        })]);
      } else {
        await navigator.clipboard.writeText(text);
      }
      return true;
    } catch {
      try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
    }
  }

  /* ─── 화면: 쓰기 ─── */
  const photos = [];
  /* ─── 교제록 템플릿: 자주 쓰는 양식을 저장해 두고 불러오기 (계정에 저장 → 휴대폰·컴퓨터 어디서든) ───
   * 날짜·작성자·사진은 빼고 저장. 불러오면 오늘 날짜·내 이름으로 채우고, 되돌리기 가능 */
  const tplSummary = (d = {}) => [
    d.dept,
    (d.people || []).length ? `참석 ${(d.people || []).length}명` : '',
    d.verse ? '말씀' : '',
    d.share ? '나눔' : '',
    Object.values(d.prayers || {}).filter(Boolean).length ? `기도제목 ${Object.values(d.prayers || {}).filter(Boolean).length}` : '',
    d.etc ? '기타' : '',
  ].filter(Boolean).join(' · ') || '빈 양식';
  async function openTemplates() {
    const sh = openSheet({ title: '교제록 템플릿', body: '<div id="tplBody"><span class="sk sk-line"></span><span class="sk sk-line" style="width:70%"></span></div>', actions: [{ label: '닫기', value: false }] });
    const $b = sh.el.querySelector('#tplBody');
    const r = await callApi('tpl_list');
    if (r.status !== 'ok') { $b.innerHTML = `<p class="inline-error">${icon('alert')}${esc(errText(r))}</p>`; return; }
    let list = r.result || [];
    const render = () => {
      const cur = store.get('draft', null);
      $b.innerHTML = `
        <p class="sheet__text">자주 쓰는 양식을 저장해 두고 불러와 쓰세요. 날짜·작성자·사진은 저장하지 않아요.</p>
        <ul class="tpl-list">${list.length ? list.map((t) => `<li>
            <span class="tpl-list__txt"><b>${esc(t.name)}</b><small>${esc(tplSummary(t.data))}</small></span>
            <button type="button" class="btn btn--primary btn--sm" data-load="${esc(t.id)}">불러오기</button>
            <button type="button" class="icon-btn" data-del="${esc(t.id)}" aria-label="${esc(t.name)} 지우기">${icon('trash')}</button>
          </li>`).join('') : '<li class="tpl-empty">아직 저장한 템플릿이 없어요</li>'}</ul>
        <div class="tpl-save">
          <input class="input" id="tplName" aria-label="템플릿 이름" autocomplete="off" maxlength="30" placeholder="템플릿 이름 (예: 순종부 토요교제)"${cur ? '' : ' disabled'}>
          <button type="button" class="btn btn--sm" id="tplSave"${cur ? '' : ' disabled'}>지금 쓴 내용 저장</button>
        </div>
        ${cur ? '<p class="hint">같은 이름으로 저장하면 덮어써요</p>' : '<p class="hint">먼저 교제록을 조금 써 두면 그 내용을 템플릿으로 저장할 수 있어요</p>'}`;
      $b.querySelectorAll('[data-load]').forEach((btn) => {
        btn.onclick = () => {
          const t = list.find((x) => x.id === btn.dataset.load);
          if (!t) return;
          const stash = store.get('draft', null);
          store.set('draft', { ...t.data, date: ymd(new Date()), writer: auth.me?.name || '' });
          sh.close();
          viewWrite();
          toast(`'${t.name}' 템플릿을 불러왔어요`, { action: { label: '되돌리기', onClick: () => { if (stash) store.set('draft', stash); else store.del('draft'); viewWrite(); } } });
        };
      });
      $b.querySelectorAll('[data-del]').forEach((btn) => {
        btn.onclick = async () => {
          if (!(await confirmSheet('템플릿을 지울까요?', '지운 템플릿은 되돌릴 수 없어요.', '지우기', 'danger'))) return;
          const res = await callApi('tpl_del', { id: btn.dataset.del });
          if (res.status !== 'ok') return toast(errText(res), { tone: 'error' });
          list = res.result || [];
          render();
          toast('템플릿을 지웠어요');
        };
      });
      const $save = $b.querySelector('#tplSave');
      $save.onclick = async () => {
        const name = $b.querySelector('#tplName').value.trim();
        if (!name) { $b.querySelector('#tplName').focus(); return toast('템플릿 이름을 적어 주세요', { tone: 'error' }); }
        const { date, writer, ...data } = store.get('draft', null) || {};
        $save.disabled = true;
        const res = await callApi('tpl_save', { name, data });
        $save.disabled = false;
        if (res.status !== 'ok') return toast(errText(res), { tone: 'error' });
        list = res.result || [];
        render();
        toast(`'${name}' 템플릿으로 저장했어요`);
      };
    };
    render();
  }

  async function viewWrite() {
    $app.innerHTML = `${pageHead('교제록 쓰기')}${skeletonCards(2)}`;
    const rosters = await loadRosters();
    if (location.hash.replace(/^#\/?/, '') !== 'write') return;
    const depts = Object.keys(rosters).filter((k) => rosters[k].length);
    const today = new Date();
    const draft = store.get('draft', null) || { date: ymd(today), writer: auth.me?.name || '', people: [], extra: '', verse: '', verseNote: '', share: '', prayers: {}, etc: '' };
    let dept = depts.includes(draft.dept) ? draft.dept : (depts.includes(store.get('lastDept', '')) ? store.get('lastDept', '') : (depts[0] || ''));
    const rosterOf = (d) => (d && rosters[d]) || [];
    const roster = rosterOf(dept);
    const canPost = C.board.writeEnabled && !!auth.hash;
    const checkBoxes = (list, checked) => list.map((n) => `<label class="check"><input type="checkbox" name="people" value="${esc(n)}"${checked.includes(n) ? ' checked' : ''}><span>${icon('check')}${esc(n)}</span></label>`).join('');
    const STEPS = [['people', '참석'], ['verse', '말씀'], ['share', '나눔'], ['prayer', '기도제목']];

    $app.innerHTML = `
      ${pageHead('교제록 쓰기', '쓰는 내용은 이 기기에 자동으로 저장돼요', `<span class="saved" id="saved" aria-live="polite"></span><button type="button" class="btn btn--sm" id="tplBtn">${icon('copy')}템플릿</button>`)}
      <ol class="stepper card" id="steps" aria-label="작성 진행">${STEPS.map(([k, l], i) => `<li data-s="${k}"><span class="stepper__dot"><b>${i + 1}</b>${icon('check')}</span><span class="stepper__label">${l}</span></li>`).join('')}</ol>
      <p class="inline-error" id="formError" role="alert" hidden></p>
      <form class="write" id="f" autocomplete="off">
        <section class="card wsec">
          <h2 class="wsec__title">기본 정보</h2>
          ${depts.length ? `<div class="field"><span class="field__label">부서</span><div class="seg seg--wrap" id="deptPick" role="group" aria-label="부서">${depts.map((d) => `<button type="button" data-d="${esc(d)}" aria-pressed="${d === dept}">${esc(d)}</button>`).join('')}</div></div>` : ''}
          <label class="field"><span class="field__label">날짜</span><input class="input" type="date" name="date" value="${esc(draft.date)}"></label>
          <datalist id="rosterList">${roster.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
        </section>

        <section class="card wsec" id="sec-people">
          <h2 class="wsec__title">참석자 <small id="pc"></small>${roster.length ? '<button type="button" class="link-btn" id="allBtn">모두 선택</button>' : ''}</h2>
          ${roster.length ? `<div class="checks" id="checks">${checkBoxes(roster, draft.people)}</div>`
            : `<p class="hint">${depts.length ? '' : '부서 명단이 등록되면 여기서 이름을 눌러 고를 수 있어요. 지금은 아래에 이름을 적어 주세요.'}</p>`}
          <input class="input" name="extra" aria-label="그 밖의 참석자" autocomplete="off" value="${esc(draft.extra)}" placeholder="${roster.length ? '명단에 없는 사람 (쉼표로 구분)' : '참석자 이름 (쉼표로 구분, 예: 김가람, 이나래)'}">
          <div class="field witness" id="witnessBox" hidden><span class="field__label">간증자 <small>누르면 게시판에서 이름에 밑줄이 생겨요</small></span><div class="chips" id="witness"></div></div>
        </section>

        <section class="card wsec">
          <h2 class="wsec__title">말씀</h2>
          <div class="field"><span class="field__label">본문</span><div class="input rt rt--line" contenteditable="true" role="textbox" aria-label="말씀 본문" data-rt-name="verse" data-ph="예: 요한복음 15:5">${richHtml(draft.verse)}</div></div>
          <div class="field"><span class="field__label">요약</span>${rtField('verseNote', draft.verseNote, '말씀에서 받은 은혜를 간단히', 3)}</div>
        </section>

        <section class="card wsec">
          <h2 class="wsec__title">나눔</h2>
          ${rtField('share', draft.share, '함께 나눈 이야기', 5)}
        </section>

        <section class="card wsec">
          <h2 class="wsec__title">기도제목</h2>
          <div class="prayer-inputs" id="prayers"></div>
        </section>

        <section class="card wsec">
          <h2 class="wsec__title">기타 <small>선택</small></h2>
          ${rtField('etc', draft.etc ?? draft.bungae ?? '', '광고, 모임 소식, 덧붙일 이야기', 3)}
        </section>

        <section class="card wsec">
          <h2 class="wsec__title">사진 <small>자동으로 줄여서 올려요</small></h2>
          <input type="file" id="photoInput" accept="image/*" multiple hidden>
          <div class="photos" id="photos"></div>
        </section>

        <details class="card preview-box">
          <summary>게시판에 올라갈 모양 미리보기</summary>
          <div class="preview" id="preview"></div>
        </details>
      </form>

      <div class="actionbar">
        <button class="btn btn--ghost" type="button" id="more">${icon('copy')}<span>직접 올리기</span></button>
        <button class="btn btn--primary btn--lg" type="button" id="postNow"${canPost ? '' : ' disabled'}>${icon('send')}게시판에 올리기</button>
      </div>`;

    const $f = document.getElementById('f');
    const prayerDraft = { ...draft.prayers };
    const witnessDraft = new Set(draft.witness || []);
    const rtv = (n) => { const el = $f.querySelector(`[data-rt-name="${n}"]`); return el ? fromRich(el) : ''; };

    function read() {
      const fd = new FormData($f);
      const people = fd.getAll('people');
      const extra = String(fd.get('extra') || '');
      const extras = extra.split(/[,，、]+/).map((s) => s.trim()).filter(Boolean);
      document.querySelectorAll('#prayers [data-name]').forEach((i) => { prayerDraft[i.dataset.name] = fromRich(i); });
      return {
        dept,
        date: String(fd.get('date') || ''), writer: String(fd.get('writer') || '').trim(),
        people, extra, all: [...people, ...extras.filter((n) => !people.includes(n))],
        verse: rtv('verse'), verseNote: rtv('verseNote'),
        share: rtv('share'), etc: rtv('etc'),
        prayers: prayerDraft,
        witness: [...people, ...extras].filter((n) => witnessDraft.has(n)),
      };
    }
    // 간증자: 고른 참석자 중에서 눌러 표시 → 홈페이지 본문에서 밑줄
    function drawWitness(all) {
      const $w = document.getElementById('witness');
      if (!$w) return;
      document.getElementById('witnessBox').hidden = !all.length;
      const cur = [...$w.querySelectorAll('[data-w]')].map((b) => b.dataset.w).join('|');
      if (cur === all.join('|') && cur) { $w.querySelectorAll('[data-w]').forEach((b) => b.setAttribute('aria-pressed', String(witnessDraft.has(b.dataset.w)))); return; }
      $w.innerHTML = all.map((n) => `<button type="button" class="chip" data-w="${esc(n)}" aria-pressed="${witnessDraft.has(n)}">${esc(cleanName(n))}</button>`).join('');
    }
    function drawPrayers(all) {
      const $p = document.getElementById('prayers');
      const cur = [...$p.querySelectorAll('[data-name]')].map((i) => i.dataset.name).join('|');
      if (cur === all.join('|') && cur) return;
      $p.innerHTML = all.length
        ? all.map((n) => `<div class="prayer-input">${avatar(n, '', 'sm')}<span class="prayer-input__name">${esc(n)}</span><div class="input rt rt--line" contenteditable="true" role="textbox" aria-label="${esc(cleanName(n))} 기도제목" data-name="${esc(n)}" data-ph="기도제목">${richHtml(prayerDraft[n])}</div></div>`).join('')
        : `<p class="hint">참석자를 고르면 사람마다 칸이 생겨요</p>`;
    }
    // 게시판에서 쓰던 제목 모양: "[2026 순종부] 2026.10.24 토요교제" (부서 없으면 "2026.10.24 청년회 토요교제")
    const titleOf = (d) => {
      const dt = parseDate(d.date) || new Date();
      const meeting = C.meetingName || '토요교제';
      // 청년회는 12월부터 다음 해 체제: 12월 교제는 [다음 해 부서]
      const termYear = dt.getFullYear() + (dt.getMonth() === 11 ? 1 : 0);
      return d.dept ? `[${termYear} ${d.dept}] ${dotDate(dt)} ${meeting}` : `${dotDate(dt)} ${C.groupName} ${meeting}`;
    };
    function lines(d) {
      const dt = parseDate(d.date);
      const out = [];
      if (dt) out.push(['날짜', `${dotDate(dt)} (${WEEK[dt.getDay()]})`]);
      out.push([`참석자 (${d.all.length}명)`, d.all.join(', ')]);
      if (d.verse || d.verseNote) out.push(['말씀', d.verse, d.verseNote]);
      if (d.share) out.push(['나눔', '', d.share]);
      const pr = d.all.filter((n) => (d.prayers[n] || '').trim()).map((n) => `- ${n.trim().replace(/[BS]$/, (x) => x.toLowerCase())}: ${d.prayers[n].trim()}`);
      if (pr.length) out.push(['기도제목', '', pr.join('\n')]);
      if (d.etc) out.push(['기타', '', d.etc]);
      return out;
    }
    const toText = (d) => lines(d).map(([k, v, more]) => `■ ${k}${v ? ': ' + plain(v) : ''}${more ? '\n' + plain(more) : ''}`).join('\n');
    // 참석자: 명단의 b/s로 형제·자매 줄을 나누고, 간증자는 밑줄
    function peopleHtml(d) {
      const w = new Set(d.witness || []);
      const bs = (n) => n.trim().replace(/[BS]$/, (x) => x.toLowerCase()); // 형제는 이름 뒤 b, 자매는 s
      const nm = (n) => (w.has(n) ? `<u>${esc(bs(n))}</u>` : esc(bs(n)));
      const b = d.all.filter((n) => /[bB]$/.test(n.trim())), s = d.all.filter((n) => /[sS]$/.test(n.trim()));
      const o = d.all.filter((n) => !/[bBsS]$/.test(n.trim()));
      return [b.length && `<p>형제 - ${b.map(nm).join(', ')}</p>`, s.length && `<p>자매 - ${s.map(nm).join(', ')}</p>`, o.length && `<p>${o.map(nm).join(', ')}</p>`].filter(Boolean).join('');
    }
    // 홈페이지 본문: 소제목은 굵게, 빈 줄 없이 (홈페이지 글쓰기 길로 올려서 꾸밈이 살아남음)
    const toHtml = (d) => lines(d).map(([k, v, more]) => (k.startsWith('참석자')
      ? `<p><b>■ ${esc(k)}</b></p>${peopleHtml(d)}`
      : `<p><b>■ ${esc(k)}</b>${v ? ': ' + rich(v) : ''}</p>${more ? more.split('\n').map((l) => `<p>${rich(l) || '<br>'}</p>`).join('') : ''}`)).join('');

    let savedTimer;
    function update(save = true) {
      const d = read();
      drawPrayers(d.all);
      drawWitness(d.all);
      document.getElementById('pc').textContent = d.all.length ? `${d.all.length}명` : '';
      document.getElementById('preview').innerHTML = `<p><b>${esc(titleOf(d))}</b></p><p><br></p>` + toHtml(d);
      const done = {
        people: d.all.length > 0, verse: !!(d.verse || d.verseNote), share: !!d.share,
        prayer: d.all.some((n) => (d.prayers[n] || '').trim()),
      };
      document.querySelectorAll('#steps [data-s]').forEach((el) => el.classList.toggle('on', done[el.dataset.s]));
      const $all = document.getElementById('allBtn');
      if ($all) $all.textContent = d.people.length === rosterOf(dept).length ? '모두 해제' : '모두 선택';
      if (d.all.length || d.share) document.getElementById('formError').hidden = true;
      if (!save) return;
      const { all, ...keep } = d;
      store.set('draft', keep);
      const $s = document.getElementById('saved');
      $s.innerHTML = `${spinner}저장 중`;
      clearTimeout(savedTimer);
      savedTimer = setTimeout(() => { if (document.getElementById('saved')) $s.innerHTML = `${icon('check')}자동 저장됨`; }, 500);
    }
    $f.addEventListener('input', () => update());
    $f.addEventListener('change', () => update());
    richToolbar($f, update);
    document.getElementById('witness')?.addEventListener('click', (e) => { const b = e.target.closest('[data-w]'); if (!b) return; const n = b.dataset.w; if (witnessDraft.has(n)) witnessDraft.delete(n); else witnessDraft.add(n); update(); });
    $f.addEventListener('submit', (e) => e.preventDefault());
    document.getElementById('allBtn')?.addEventListener('click', () => {
      const boxes = [...document.querySelectorAll('#checks input')];
      const on = !boxes.every((b) => b.checked);
      boxes.forEach((b) => { b.checked = on; });
      update();
    });
    // 부서를 바꾸면 그 부서 명단으로 참석자 칸을 다시 그림
    const $dp = document.getElementById('deptPick');
    if ($dp) $dp.onclick = (e) => {
      const b = e.target.closest('[data-d]');
      if (!b || b.dataset.d === dept) return;
      dept = b.dataset.d;
      store.set('lastDept', dept);
      $dp.querySelectorAll('[data-d]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.d === dept)));
      const list = rosterOf(dept);
      const kept = new FormData($f).getAll('people').filter((n) => list.includes(n));
      const $checks = document.getElementById('checks');
      if ($checks) $checks.innerHTML = checkBoxes(list, kept);
      document.getElementById('rosterList').innerHTML = list.map((n) => `<option value="${esc(n)}">`).join('');
      update();
    };
    update(false);
    if (store.get('draft', null)) document.getElementById('saved').innerHTML = `${icon('check')}자동 저장됨`;
    document.getElementById('tplBtn').onclick = () => openTemplates();

    // 사진
    const $pi = document.getElementById('photoInput');
    const drawPhotos = () => {
      document.getElementById('photos').innerHTML = photos.map((p, i) => `
        <div class="photo"><img src="${p.url}" alt=""><small>${mb(p.after)}</small><button type="button" data-del="${i}" aria-label="사진 빼기">${icon('x')}</button></div>`).join('') +
        `<button type="button" class="photo photo--add" id="addPhoto">${icon('plus')}<span>${photos.length ? '더 고르기' : '사진 고르기'}</span></button>`;
      document.getElementById('addPhoto').onclick = () => $pi.click();
    };
    drawPhotos();
    $pi.onchange = async () => {
      const files = [...$pi.files];
      $pi.value = '';
      if (!files.length) return;
      const $add = document.getElementById('addPhoto');
      $add.innerHTML = `${spinner}<span>줄이는 중</span>`;
      for (const f of files) {
        try { photos.push(await shrink(f)); } catch { toast(`${f.name}: 읽을 수 없는 사진이에요`, { tone: 'error' }); }
      }
      drawPhotos();
    };
    document.getElementById('photos').addEventListener('click', (e) => {
      const b = e.target.closest('[data-del]');
      if (!b) return;
      const [p] = photos.splice(Number(b.dataset.del), 1);
      drawPhotos();
      toast('사진을 뺐어요', { action: { label: '되돌리기', onClick: () => { photos.splice(Number(b.dataset.del), 0, p); drawPhotos(); } } });
    });

    // 직접 올리기 (복사·저장·게시판 열기·새로 쓰기)
    document.getElementById('more').onclick = async () => {
      const sh = openSheet({
        title: '직접 올리기',
        body: `<p class="sheet__text">복사해서 교회 사이트 게시판 글쓰기에 붙여넣어요.</p>
          <div class="menu">
            <button type="button" data-a="title">${icon('copy')}<span><b>제목 복사</b><small>${esc(titleOf(read()))}</small></span></button>
            <button type="button" data-a="body">${icon('copy')}<span><b>본문 복사</b><small>양식에 맞춰 복사돼요</small></span></button>
            ${photos.length ? `<button type="button" data-a="photos">${icon('download')}<span><b>줄인 사진 저장</b><small>${photos.length}장</small></span></button>` : ''}
            <a href="${esc(C.board.siteUrl)}" target="_blank" rel="noopener" data-a="open">${icon('external')}<span><b>교회 사이트 게시판 열기</b><small>청년회교제실</small></span></a>
            <button type="button" data-a="reset" class="menu__danger">${icon('refresh')}<span><b>새로 쓰기</b><small>지금 쓴 내용을 비워요</small></span></button>
          </div>`,
      });
      sh.el.querySelector('.menu').onclick = async (e) => {
        const b = e.target.closest('[data-a]');
        if (!b) return;
        const a = b.dataset.a;
        const d = read();
        if (a === 'title') { toast((await copyRich(esc(titleOf(d)), titleOf(d))) ? '제목을 복사했어요' : '복사하지 못했어요', { tone: 'ok' }); }
        if (a === 'body') {
          if (!d.all.length && !d.share) { sh.close(); return showFormError(); }
          toast((await copyRich(toHtml(d), toText(d))) ? '본문을 복사했어요. 게시판에 붙여넣으세요' : '복사하지 못했어요. 미리보기를 길게 눌러 복사해 주세요');
        }
        if (a === 'photos') savePhotos();
        if (a === 'reset') {
          sh.close();
          const stash = { draft: store.get('draft', null), photos: photos.slice() };
          store.del('draft'); photos.length = 0;
          viewWrite();
          toast('새로 쓰기 시작했어요', { action: { label: '되돌리기', onClick: () => { if (stash.draft) store.set('draft', stash.draft); photos.push(...stash.photos); viewWrite(); } } });
          return;
        }
        if (a !== 'open') sh.close();
      };
    };
    async function savePhotos() {
      const files = photos.map((p) => new File([p.blob], p.name, { type: 'image/jpeg' }));
      if (navigator.canShare?.({ files })) {
        try { await navigator.share({ files }); return; } catch (e) { if (e.name === 'AbortError') return; }
      }
      photos.forEach((p) => { const a = document.createElement('a'); a.href = p.url; a.download = p.name; document.body.appendChild(a); a.click(); a.remove(); });
    }
    function showFormError() {
      const $e = document.getElementById('formError');
      $e.innerHTML = `${icon('alert')}참석자나 나눔을 먼저 적어 주세요`;
      $e.hidden = false;
      document.getElementById('sec-people').scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' });
    }

    // 게시판에 올리기
    document.getElementById('postNow').onclick = async () => {
      const d = read();
      if (!d.all.length && !d.share) return showFormError();
      const title = titleOf(d);
      const ok = await openSheet({
        title: '게시판에 올릴까요?',
        body: `<div class="summary"><b>${esc(title)}</b><span>${icon('users')}참석 ${d.all.length}명</span><span>${icon('image')}사진 ${photos.length}장</span><span>${icon('user')}${esc(auth.me?.name || '내')} 이름으로 올라가요</span></div>
          <p class="sheet__text">올리면 교회 사이트 청년회교제실에 바로 보여요.</p>`,
        actions: [{ label: '취소', value: false }, { label: '올리기', value: true, kind: 'primary' }],
      }).result;
      if (!ok) return;
      const total = photos.length + 1;
      const pr = openSheet({ title: '올리는 중', body: progressBar('upProg', '준비 중'), dismissable: false });
      const fail = (msg) => { pr.close(); toast(msg, { tone: 'error' }); };
      const fileId = [];
      const fileName = [];
      for (const [i, ph] of photos.entries()) {
        setProg('upProg', i, total, `사진 올리는 중 · ${i + 1}/${photos.length}`);
        const r = await uploadPhoto(ph.blob, ph.name);
        const f = r.status === 'ok' && r.result && typeof r.result === 'object' ? r.result : null;
        if (!f?.fileId) return fail(`사진을 올리지 못했어요: ${errText(r)}`);
        fileId.push(String(f.fileId));
        fileName.push(String(f.fileName || ph.name));
      }
      setProg('upProg', photos.length, total, '글 올리는 중');
      // 홈페이지 글쓰기 길(web_write)로 올림: 깨사모 API 글쓰기는 굵게·밑줄을 글자로 바꿔 버려서
      const r = await callApi('web_write', {
        boardId: String(C.board.boardId), chId: String(C.board.chId || 86), subject: title, content: toHtml(d),
        userid: String(auth.me?.userid || ''), username: String(auth.me?.name || ''),
        ...(fileId.length ? { fileId, fileName } : {}),
      });
      if (r.status !== 'ok') return fail(`올리지 못했어요: ${errText(r)}`);
      setProg('upProg', total, total, '다 올렸어요');
      store.del('draft');
      photos.splice(0).forEach((p) => URL.revokeObjectURL(p.url));
      state.posts = null; state.loading = null;
      setTimeout(() => { pr.close(); toast('게시판에 올렸어요'); location.hash = r.result?.uid ? `#/post/${r.result.uid}` : '#/'; }, 400);
    };
  }

  /* ─── 화면: 내 글 고치기 (홈페이지 '수정'과 같은 길로 보냄) ─── */
  async function viewEdit(id) {
    const here = () => location.hash.replace(/^#\/?/, '') === `edit/${encodeURIComponent(id)}` || location.hash.replace(/^#\/?/, '') === `edit/${id}`;
    const back = `<a class="back" href="#/post/${encodeURIComponent(id)}">${icon('left')}글로 돌아가기</a>`;
    $app.innerHTML = `${back}${skeletonCards(1)}`;
    const p = await loadDetail(id);
    if (!here()) return;
    if (!p) { $app.innerHTML = back + emptyState({ ic: 'alert', title: '글을 찾을 수 없어요', desc: '지워졌거나 볼 수 없는 글이에요' }); return; }
    const mine = !!(p.owner && auth.me?.userid && p.owner.toLowerCase() === String(auth.me.userid).toLowerCase());
    if (!mine) { $app.innerHTML = back + emptyState({ ic: 'lock', title: '내가 올린 글만 고칠 수 있어요', desc: '이 글은 다른 사람이 올린 글이에요' }); return; }
    // 본문: 굵게·밑줄·색과 빈 줄을 살려 한 칸에 (홈페이지 글 그대로)
    const lines = htmlToRich(p.body).replace(/^\n+|\n+$/g, '').split('\n');
    const bodyHtml = lines.map((l) => `<div>${richLine(l) || '<br>'}</div>`).join('');
    const keep = new Set(p.fileList.map((f) => f.id));
    $app.innerHTML = `
      ${back}
      ${pageHead('교제록 고치기', '고친 내용은 깨사모 게시판에도 그대로 바뀌어요')}
      <form class="write" id="editForm" autocomplete="off"><section class="card wsec">
        <div class="field"><span class="field__label">제목</span><input class="input" id="edTitle" maxlength="200" value="${esc(p.title)}"></div>
        <div class="field"><span class="field__label">내용</span><div class="textarea rt edit-body" id="edBody" contenteditable="true" role="textbox" aria-multiline="true" aria-label="내용">${bodyHtml}</div></div>
        ${p.fileList.length ? `<div class="field"><span class="field__label">사진 <small class="muted">✕ 를 누르면 빼요</small></span><div class="edit-photos">${p.fileList.map((f) => `<div class="edit-photo" data-fid="${esc(f.id)}">${imgTag(f.url)}<button type="button" aria-label="이 사진 빼기">${icon('x')}</button></div>`).join('')}</div></div>` : ''}
        </section>
        <div class="form__actions">
          <a class="btn" href="#/post/${encodeURIComponent(id)}">그만두기</a>
          <button type="submit" class="btn btn--primary" id="edSave">${icon('check')}고친 글 올리기</button>
        </div>
      </form>`;
    const $f = document.getElementById('editForm');
    richToolbar($f, () => {});
    $f.querySelectorAll('.edit-photo button').forEach((b) => {
      b.onclick = () => {
        const box = b.closest('.edit-photo'), fid = box.dataset.fid;
        if (keep.has(fid)) keep.delete(fid); else keep.add(fid);
        box.classList.toggle('is-off', !keep.has(fid));
        b.setAttribute('aria-label', keep.has(fid) ? '이 사진 빼기' : '이 사진 다시 넣기');
        b.innerHTML = icon(keep.has(fid) ? 'x' : 'plus');
      };
    });
    $f.onsubmit = async (e) => {
      e.preventDefault();
      const title = document.getElementById('edTitle').value.trim();
      if (title.length < 3) return toast('제목을 적어 주세요', { tone: 'error' });
      // 꾸민 칸 → 줄마다 <p> (꾸밈은 굵게·밑줄·색만 남김)
      const rich = htmlToRich(document.getElementById('edBody').innerHTML).replace(/^\n+|\n+$/g, '');
      if (!richPlain(rich).trim()) return toast('내용을 적어 주세요', { tone: 'error' });
      const content = rich.split('\n').map((l) => `<p>${richLine(l) || '<br>'}</p>`).join('');
      const $s = document.getElementById('edSave');
      $s.disabled = true; $s.innerHTML = `${spinner}올리는 중`;
      const r = await callApi('web_write', {
        uid: p.id, boardId: String(C.board.boardId), chId: String(C.board.chId || 86), subject: title, content,
        userid: String(auth.me?.userid || ''), username: String(auth.me?.name || ''), keepFiles: [...keep],
      });
      if (r.status !== 'ok') { $s.disabled = false; $s.innerHTML = `${icon('check')}고친 글 올리기`; return toast(`고치지 못했어요: ${errText(r)}`, { tone: 'error' }); }
      state.posts = null; state.loading = null;
      toast(r.result?.photoFail ? '글은 고쳤지만 사진 몇 장은 빼지 못했어요' : '글을 고쳤어요');
      location.hash = `#/post/${encodeURIComponent(p.id)}`;
    };
  }

  /* ─── 화면: 내 정보 ─── */
  /* ─── 휴대폰 알림 (서비스 워커 + Web Push) ───
   * 아이폰은 Safari '홈 화면에 추가'로 연 앱에서만 알림을 받을 수 있음 */
  const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const pushCapable = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  let swReg = null;
  async function swReady() {
    if (!('serviceWorker' in navigator)) return null;
    if (!swReg) swReg = await navigator.serviceWorker.register('/sw.js').catch(() => null);
    return swReg;
  }
  const keyBytes = (s) => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };
  // 카카오톡·인스타·네이버 등 앱 안에서 열린 화면은 알림을 쓸 수 없음
  const isInApp = () => /KAKAOTALK|Instagram|NAVER\(inapp|FBAN|FBAV|Line\/|DaumApps|everytimeApp/i.test(navigator.userAgent);
  // 알림 켜기 단계가 끝없이 기다리지 않게 시간 제한 (어느 단계에서 멈췄는지 알려 주려고 이름을 붙임)
  const withTimeout = (p, ms, step) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Object.assign(new Error('timeout'), { step })), ms))]);
  async function readyReg() {
    const reg = await swReady();
    if (!reg) throw Object.assign(new Error('no-sw'), { step: 'sw' });
    if (reg.active) return reg;
    await withTimeout(navigator.serviceWorker.ready, 10000, 'sw');
    return reg;
  }
  async function pushState() {
    if (isInApp()) return 'inapp';
    if (isIOS() && !isStandalone()) return 'ios-install';
    if (!pushCapable()) return 'unsupported';
    if (Notification.permission === 'denied') return 'denied';
    const reg = await swReady();
    const sub = reg ? await withTimeout(reg.pushManager.getSubscription(), 8000, 'subscribe').catch(() => null) : null;
    return sub ? 'on' : 'off';
  }
  // 브라우저별 '알림 허용' 안내 (갤럭시 기본 인터넷 = 삼성 인터넷)
  const isSamsung = () => /SamsungBrowser/i.test(navigator.userAgent);
  const isChrome = () => /Chrome\//.test(navigator.userAgent) && !/SamsungBrowser|Edg\/|OPR\/|Whale/i.test(navigator.userAgent);
  function permGuideHtml() {
    // 갤럭시 삼성 인터넷은 앱을 먼저 설치하면 알림 허용 창이 안 뜸 → 앱을 지우고 브라우저에서 켠 뒤 다시 설치
    if (isSamsung() && isStandalone()) {
      return `<p class="sheet__text">갤럭시 삼성 인터넷은 <b>앱을 먼저 설치하면</b> 알림을 켤 수 없어요. 아래 순서로 한 번만 하면 돼요.</p>
        <ol class="push-steps">
          <li>홈 화면의 <b>일산교회 청년회</b> 아이콘을 길게 눌러 <b>삭제</b></li>
          <li><b>삼성 인터넷</b>에서 <b>young-adult.pages.dev</b> 열기 → 뜨는 창에서 <b>알림 받고 앱으로 설치하기</b></li>
          <li>알림 <b>허용</b> → 홈 화면에 앱 <b>다시 설치</b>까지 순서대로 진행돼요</li>
        </ol>`;
    }
    if (isSamsung()) {
      return `<p class="sheet__text">삼성 인터넷이 허용 창을 띄우지 않고 있어요. 아래처럼 한 번만 켜 주면 바로 이어서 알림이 켜져요.</p>
        <ol class="push-steps">
          <li><b>삼성 인터넷</b> 앱을 열고 아래쪽 <b>≡ 메뉴 → 설정 → 사이트 및 다운로드 → 알림</b></li>
          <li><b>‘알림 허용’</b>을 켜고, 목록에 <b>young-adult.pages.dev</b>가 있으면 <b>허용</b>으로</li>
          <li>그래도 안 되면 휴대폰 <b>설정 → 애플리케이션 → 삼성 인터넷(또는 일산교회 청년회) → 알림</b>을 켜기</li>
          <li>그다음 이 화면으로 돌아와 <b>알림 받기</b>를 다시 눌러 주세요</li>
        </ol>`;
    }
    if (isChrome()) {
      return `<p class="sheet__text">크롬이 허용 창을 작게 띄웠어요. 아래 위치를 눌러 <b>허용</b>을 골라 주세요. 허용하면 바로 이어서 알림이 켜져요.</p>
        <ol class="push-steps"><li><b>컴퓨터</b>: 주소창 옆 <b>종 모양 아이콘</b></li><li><b>휴대폰</b>: 화면 <b>아래쪽에 뜬 작은 알림 띠</b> → 관리 → 허용</li><li>안 보이면: 주소창 왼쪽 아이콘 → <b>사이트 설정 → 알림 → 허용</b></li></ol>`;
    }
    return '<p class="sheet__text">브라우저 설정의 <b>사이트 설정 → 알림</b>에서 <b>young-adult.pages.dev</b>를 허용으로 바꾼 뒤, <b>알림 받기</b>를 다시 눌러 주세요.</p>';
  }
  // 알림 켜기가 안 됐을 때: 어느 단계였는지에 따라 다른 안내
  const PUSH_FAIL = {
    perm: '휴대폰에서 알림이 허용되지 않았어요. 다시 누르고 나오는 창에서 <b>허용</b>을 눌러 주세요.',
    denied: '이 사이트 알림이 막혀 있어요. 크롬은 주소창 왼쪽 아이콘(또는 ⋮ → 설정 → 사이트 설정 → 알림)에서 <b>young-adult.pages.dev</b>를 <b>허용</b>으로 바꾼 뒤 다시 눌러 주세요. 아이폰은 설정 → 알림 → 일산교회 청년회에서 켜 주세요.',
    net: '인터넷 연결이 불안정해서 알림을 등록하지 못했어요. 잠시 뒤 다시 눌러 주세요.',
    sw: '알림 기능을 준비하지 못했어요. 이 화면을 <b>새로고침</b>한 뒤 다시 눌러 주세요.',
    subscribe: '이 브라우저에서 알림 등록이 멈췄어요. 휴대폰 기본 인터넷(삼성 인터넷 등)으로 열었다면 <b>크롬</b>으로 열어서 다시 해 주세요. 아이폰은 <b>홈 화면에 추가한 앱</b>에서 해 주세요.',
  };
  // 알림 켜기가 실패하면 어느 단계에서 막혔는지만 서버에 짧게 남김 (기기 종류·단계·오류 이름, 개인정보 없음)
  function pushDiag(step, detail = '') {
    callApi('push_diag', { step: String(step).slice(0, 20), detail: String(detail).slice(0, 120), ua: navigator.userAgent.slice(0, 200), standalone: isStandalone() ? '1' : '0' }).catch(() => {});
  }
  function pushFailed(step, detail = '') {
    pushDiag(step, detail);
    openSheet({
      title: '알림을 켜지 못했어요',
      body: ["denied", "perm"].includes(step) ? permGuideHtml() : `<p class="sheet__text">${step === "subscribe" && isSamsung() ? "삼성 인터넷에서 알림 등록이 멈췄어요. 설치한 앱을 완전히 닫았다가 다시 열고 한 번 더 눌러 주세요. 그래도 안 되면 <b>삼성 인터넷 앱</b>에서 young-adult.pages.dev를 열어 <b>내 정보 → 알림 받기</b>를 눌러 주세요 (거기서 켜면 설치한 앱에도 같이 적용돼요)." : (PUSH_FAIL[step] || PUSH_FAIL.net)}</p>${detail ? `<p class="hint">${esc(detail)}</p>` : ""}`,
      actions: [{ label: '알겠어요', value: true, kind: 'primary' }],
    });
  }
  async function pushOn() {
    try {
      // 허용 → 등록 → 서버 저장 순서로. 크롬은 허용 창을 작게만 띄우기도 해서 8초 뒤 안내
      // 허용 요청: 새 방식(Promise)과 옛 방식(콜백) 둘 다로 대답을 기다림.
      // 갤럭시 삼성 인터넷은 옛 방식으로만 대답하고 새 방식은 끝까지 대답이 없어서, 앱이 '잠시만요'에 멈췄었음.
      // 그래도 대답이 없을 때를 대비해 권한 값이 바뀌는지도 0.5초마다 확인
      const permP = new Promise((ok) => {
        let done = false;
        const fin = (res) => { if (!done) { done = true; clearInterval(poll); ok(res || Notification.permission); } };
        const poll = setInterval(() => { if (Notification.permission !== 'default') fin(Notification.permission); }, 500);
        setTimeout(() => clearInterval(poll), 130000);
        try {
          const p = Notification.requestPermission(fin);
          if (p && typeof p.then === 'function') p.then(fin, () => fin(Notification.permission));
        } catch { fin(Notification.permission); }
      });
      const keyP = withTimeout(callApi('push_key'), 12000, 'net');
      const subscribeNow = async () => {
        const k = await keyP;
        if (k.status !== 'ok') throw Object.assign(new Error(errText(k)), { step: 'net' });
        const reg = await readyReg();
        const key = keyBytes(k.result);
        let sub = await withTimeout(reg.pushManager.getSubscription(), 8000, 'subscribe');
        // 예전 열쇠로 등록된 구독이면 지우고 새로 (열쇠가 다르면 등록이 실패함)
        const oldKey = sub?.options?.applicationServerKey;
        if (sub && oldKey && new Uint8Array(oldKey).join() !== key.join()) { await sub.unsubscribe().catch(() => {}); sub = null; }
        return sub || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      };
      // 허용을 먼저 받고, 등록은 그다음에 (동시에 하면 삼성 인터넷이 허용 대답을 안 함)
      let perm = await Promise.race([permP, new Promise((ok) => setTimeout(() => ok('pending'), 8000))]);
      let guide = null;
      if (perm === 'pending') {
        guide = openSheet({ title: '알림 허용이 필요해요', body: permGuideHtml(), actions: [{ label: '닫기', value: false }] });
        perm = await Promise.race([permP, new Promise((ok) => setTimeout(() => ok(Notification.permission), 120000))]);
        guide.close();
      }
      if (Notification.permission === 'granted') perm = 'granted';
      if (perm !== 'granted') { if (perm !== 'default' || !guide) pushFailed(perm === 'denied' ? 'denied' : 'perm'); else pushDiag('perm', 'no-answer'); return false; }
      pushDiag('perm-ok', perm);
      const sub = await withTimeout(subscribeNow(), 20000, 'subscribe');
      pushDiag('sub-ok', String(sub.endpoint || '').split('/')[2] || '');
      const r = await withTimeout(callApi('push_sub', { sub: sub.toJSON() }), 12000, 'net');
      if (r.status !== 'ok') { pushFailed('net', errText(r)); return false; }
      store.set('pushSubV', 2);
      pushDiag('ok', 'saved');
      toast('알림을 켰어요. 지금 시험 알림을 하나 보내 드려요');
      testPush();
      return true;
    } catch (e) {
      pushFailed(e?.step || 'subscribe', e?.step ? '' : String(e?.message || e || ''));
      return false;
    }
  }
  // 알림이 어떻게 오는지 바로 보여 주기 (이 기기에서만, 서버를 거치지 않음)
  async function testPush() {
    if (Notification.permission !== 'granted') return;
    const reg = await readyReg().catch(() => null);
    if (!reg) return;
    await reg.showNotification('알림이 켜졌어요', {
      body: '새 교제록·포토스토리·앨범·번개가 올라오면 이렇게 알려 드려요. 누르면 그 글로 바로 가요.',
      icon: '/assets/icon-192.png', badge: '/assets/icon-192.png', tag: 'ya-test', data: { url: '/#/settings' },
    }).catch(() => {});
  }
  async function pushOff() {
    const reg = await readyReg().catch(() => null);
    const sub = reg && await withTimeout(reg.pushManager.getSubscription(), 8000, 'subscribe').catch(() => null);
    if (sub) { await callApi('push_unsub', { sub: { endpoint: sub.endpoint } }); await sub.unsubscribe().catch(() => {}); }
    toast('알림을 껐어요');
  }
  /* 알림은 기본으로 켜는 쪽: 처음 들어오면 앱이 먼저 물어보고, '알림 받기'를 누르면 휴대폰 권한 창이 뜸.
   * (브라우저 규칙상 사람이 직접 누르기 전엔 권한을 받을 수 없음)
   * - 이미 허용했는데 구독만 빠진 기기는 조용히 다시 켬
   * - '나중에'는 7일 뒤 다시, 아이폰 Safari는 홈 화면에 추가 안내를 14일에 한 번 */
  async function maybeAskPush() {
    const st = await pushState();
    // 예전에 켠 기기: 형제/자매 정보가 함께 저장되도록 한 번만 다시 등록 (번개 알림용)
    if (st === 'on' && store.get('pushSubV', 0) < 2) {
      const reg = await readyReg().catch(() => null);
      const sub = reg && await withTimeout(reg.pushManager.getSubscription(), 8000, 'subscribe').catch(() => null);
      if (sub && (await callApi('push_sub', { sub: sub.toJSON() })).status === 'ok') store.set('pushSubV', 2);
      return;
    }
    // 이미 허용했는데 구독만 빠진 기기: 조용히 다시 켬 (멈추면 그냥 넘어감)
    if (st === 'off' && Notification.permission === 'granted') {
      try {
        const k = await withTimeout(callApi('push_key'), 12000, 'net');
        if (k.status !== 'ok') return;
        const reg = await readyReg();
        const sub = await withTimeout(reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(k.result) }), 20000, 'subscribe');
        if (sub && (await callApi('push_sub', { sub: sub.toJSON() })).status === 'ok') store.set('pushSubV', 2);
      } catch { /* 다음에 다시 */ }
      return;
    }
    const later = store.get('pushAskLater', 0);
    if (!['off', 'ios-install', 'inapp'].includes(st) || Date.now() < later) return;
    if (document.querySelector('.sheet-wrap, .coach')) return; // 다른 안내가 떠 있으면 다음에
    // 한 번 띄웠으면 무엇을 고르든(닫거나 새로고침해도) 사흘 동안은 다시 안 띄움
    store.set('pushAskLater', Date.now() + 3 * 86400e3);
    if (st === 'inapp') {
      store.set('pushAskLater', Date.now() + 7 * 86400e3);
      await openSheet({
        title: '새 글 알림 받기',
        body: `<p class="sheet__text">카카오톡 같은 앱 안에서 열린 화면에서는 알림을 받을 수 없어요.</p>
          <ol class="push-steps"><li>화면 오른쪽 위(또는 아래)의 <b>메뉴(⋮ 또는 …)</b>를 눌러요</li><li><b>‘다른 브라우저로 열기’</b>를 눌러요 (안드로이드는 크롬, 아이폰은 Safari)</li><li>거기서 다시 들어오면 알림을 켜는 창이 나와요</li></ol>`,
        actions: [{ label: '알겠어요', value: true, kind: 'primary' }],
      }).result;
      return;
    }
    if (st === 'ios-install') {
      store.set('pushAskLater', Date.now() + 14 * 86400e3);
      await openSheet({
        title: '새 글 알림 받기',
        body: `<p class="sheet__text">아이폰은 앱처럼 설치해야 알림을 받을 수 있어요.</p>
          <ol class="push-steps"><li>Safari 아래쪽 <b>공유 버튼</b>을 눌러요</li><li><b>‘홈 화면에 추가’</b>를 눌러요</li><li>홈 화면에 생긴 <b>교회당 아이콘</b>으로 열면 알림을 켜는 창이 나와요</li></ol>`,
        actions: [{ label: '알겠어요', value: true, kind: 'primary' }],
      }).result;
      return;
    }
    // 휴대폰 브라우저로 처음 들어온 사람: 알림 켜기 → 앱 설치를 버튼 하나로 (갤럭시는 이 순서여야 알림이 됨)
    const canInstall = !isStandalone() && window.matchMedia('(pointer: coarse)').matches;
    const yes = await openSheet({
      title: canInstall ? '알림 받고 앱으로 쓰기' : '새 글 알림 받기',
      body: canInstall
        ? '<p class="sheet__text">버튼 하나로 <b>새 글 알림</b>을 켜고, 휴대폰 홈 화면에 <b>앱</b>을 설치해요. 나오는 창에서 <b>허용</b> → <b>설치</b>만 누르면 돼요.</p><p class="hint">교제록·포토스토리·앨범·번개가 올라오면 알려 드려요 · 내 정보에서 언제든 끌 수 있어요</p>'
        : '<p class="sheet__text">교제록·포토스토리·앨범·번개가 올라오면 휴대폰으로 알려 드려요. <b>알림 받기</b>를 누른 뒤 나오는 창에서 <b>허용</b>을 눌러 주세요.</p><p class="hint">내 정보에서 언제든 끌 수 있어요</p>',
      actions: [{ label: '나중에', value: false }, { label: canInstall ? '알림 받고 앱 설치' : '알림 받기', value: true, kind: 'primary', icon: 'bell' }],
    }).result;
    if (!yes) { store.set('pushAskLater', Date.now() + 7 * 86400e3); return; }
    const ok = await pushOn(); // 안 되면 pushOn이 이유를 알려 줌
    if (Notification.permission === 'denied') store.set('pushAskLater', Date.now() + 365 * 86400e3);
    if (ok && canInstall) askInstall();
  }

  /* ─── 홈 화면에 앱 설치 ───
   * 안드로이드(크롬·삼성 인터넷)는 설치 창을 바로 띄우고, 안 되는 브라우저는 메뉴 위치를 안내.
   * 갤럭시는 알림을 먼저 켜고 설치해야 해서, 알림이 꺼져 있으면 알림부터 켬 */
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; document.getElementById('installCard')?.removeAttribute('hidden'); });
  window.addEventListener('appinstalled', () => { installEvt = null; toast('홈 화면에 앱을 설치했어요'); document.getElementById('installCard')?.setAttribute('hidden', ''); });
  async function installApp() {
    if (isStandalone()) return;
    if (installEvt) {
      installEvt.prompt();
      await installEvt.userChoice.catch(() => null);
      installEvt = null;
      return;
    }
    const how = isIOS()
      ? '<li>Safari 아래쪽 <b>공유 버튼</b>을 눌러요</li><li><b>‘홈 화면에 추가’</b>를 눌러요</li>'
      : isSamsung()
        ? '<li>아래쪽 <b>≡ 메뉴</b>를 눌러요</li><li><b>‘현재 페이지 추가’ → ‘홈 화면’</b>을 눌러요</li>'
        : '<li>오른쪽 위 <b>⋮ 메뉴</b>를 눌러요</li><li><b>‘앱 설치’</b> 또는 <b>‘홈 화면에 추가’</b>를 눌러요</li>';
    openSheet({
      title: '홈 화면에 앱 설치',
      body: `<p class="sheet__text">아래처럼 누르면 홈 화면에 <b>교회당 아이콘</b>이 생겨요.</p><ol class="push-steps">${how}</ol>`,
      actions: [{ label: '알겠어요', value: true, kind: 'primary' }],
    });
  }
  async function installWithPush() {
    if (pushCapable() && Notification.permission !== 'granted' && !isInApp()) {
      const ok = await pushOn();
      if (!ok) return;
      return askInstall();
    }
    installApp();
  }
  // 알림을 켠 뒤 설치는 한 번 더 눌러야 함 (브라우저는 사람이 누른 직후에만 설치 창을 띄워 줌)
  async function askInstall() {
    if (isStandalone()) return;
    await new Promise((r) => setTimeout(r, 900)); // 시험 알림이 먼저 보이게
    const go = await openSheet({
      title: '알림을 켰어요. 이제 앱을 설치할까요?',
      body: '<p class="sheet__text">홈 화면에 <b>교회당 아이콘</b>이 생기고, 앱처럼 바로 열 수 있어요.</p>',
      actions: [{ label: '나중에', value: false }, { label: '앱 설치', value: true, kind: 'primary' }],
    }).result;
    if (go) installApp();
  }
  async function drawPushCard() {
    const $b = document.getElementById('pushBtn');
    const $h = document.getElementById('pushHint');
    if (!$b) return;
    const st = await pushState();
    const HINT = {
      on: '알림을 받고 있어요 · 새 글은 50분마다 확인해요',
      off: '교제록·포토스토리·앨범·번개가 올라오면 휴대폰으로 알려 드려요',
      denied: isSamsung() ? '알림이 막혀 있어요. 삼성 인터넷 ≡ 메뉴 → 설정 → 사이트 및 다운로드 → 알림에서 young-adult.pages.dev를 허용해 주세요' : '이 기기에서 알림을 막아 두었어요. 브라우저 설정에서 이 사이트 알림을 허용해 주세요',
      'ios-install': '아이폰은 Safari 아래 공유 버튼 → ‘홈 화면에 추가’를 누른 뒤, 홈 화면의 앱으로 열어야 알림을 받을 수 있어요',
      unsupported: '이 브라우저는 알림을 지원하지 않아요',
      inapp: '카카오톡 같은 앱 안에서 열린 화면이라 알림을 받을 수 없어요. 메뉴의 ‘다른 브라우저로 열기’로 크롬이나 Safari에서 열어 주세요',
    };
    $h.textContent = HINT[st];
    // 알림이 안 되는 기기를 찾으려고, 내 정보를 열 때 이 기기의 알림 상태를 남김 (기기마다 하루 한 번)
    if (st !== 'on' && Date.now() - store.get('pushDiagAt', 0) > 86400e3) { store.set('pushDiagAt', Date.now()); pushDiag('state', `${st} perm=${'Notification' in window ? Notification.permission : 'none'} sw=${'serviceWorker' in navigator} pm=${'PushManager' in window}`); }
    $b.hidden = !['on', 'off'].includes(st);
    $b.disabled = false;
    $b.className = st === 'off' ? 'btn btn--primary btn--sm' : 'btn btn--sm';
    $b.textContent = st === 'on' ? '알림 끄기' : '알림 받기';
    $b.onclick = async () => {
      $b.disabled = true; $b.textContent = '잠시만요';
      pushDiag('click', `v${APP_VERSION} ${st} perm=${Notification.permission}`);
      try { if (st === 'on') await pushOff(); else await pushOn(); } catch { /* 안내는 pushOn이 띄움 */ }
      drawPushCard();
    };
    // 켜져 있으면 상태를 눈에 띄게 + 시험 알림 버튼
    const card = document.getElementById('pushCard');
    card.classList.toggle('is-on', st === 'on');
    let $t = document.getElementById('pushTest');
    if (st === 'on' && !$t) {
      $t = document.createElement('button');
      $t.type = 'button'; $t.id = 'pushTest'; $t.className = 'link-btn push-test';
      $t.textContent = '시험 알림 받아 보기';
      $t.onclick = () => testPush();
      card.querySelector('span').appendChild($t);
    } else if (st !== 'on' && $t) $t.remove();
  }

  async function viewSettings() {
    const B = C.board;
    const SAMPLES = {
      board_post: { ...B.listParams, [B.pageParam]: 1, [B.limitParam]: 5 },
      board_latest: { boardIds: String(B.boardId), cnt: 3 },
      board_comment: { board_uid: '', orderby: 'ASC' },
      member_search: { q: '' },
    };
    const sampleJson = (api) => JSON.stringify(SAMPLES[api] || {}, null, 2);
    const me = auth.me;
    $app.innerHTML = `
      ${pageHead('내 정보')}
      <section class="card profile">
        ${avatar(me?.name, me?.pic, 'lg', me?.userid)}
        <div class="profile__who"><b>${esc(me?.name || '로그인됨')}${me?.sex ? ` <span>${esc(me.sex)}</span>` : ''}</b><small>${esc([me?.church, me?.userid].filter(Boolean).join(' · '))}</small>
          <span class="profile__pic"><button type="button" class="link-btn" id="picBtn">${icon('image')}사진 바꾸기</button>${me?.hasCustomPic ? `<button type="button" class="link-btn muted-link" id="picReset">${me?.kaesamoPic ? '깨사모 사진으로' : '사진 지우기'}</button>` : ''}</span>
          <input type="file" id="picFile" accept="image/*" hidden></div>
        ${me?.admin ? '<span class="tag t-sun">관리자</span>' : ''}
      </section>
      <section class="card setting">
        <span><b>화면 밝기</b><small>어두운 화면이 편하면 바꿔 보세요</small></span>
        <div class="seg" id="themePick" role="group" aria-label="화면 밝기">
          ${[['light', '밝게'], ['dark', '어둡게'], ['system', '기기 설정']].map(([k, l]) => `<button type="button" data-t="${k}" aria-pressed="${store.get('theme', 'light') === k}">${l}</button>`).join('')}
        </div>
      </section>
      <section class="card setting" id="installCard"${!isStandalone() && window.matchMedia('(pointer: coarse)').matches ? '' : ' hidden'}>
        <span><b>앱으로 설치</b><small>홈 화면에 교회당 아이콘으로 설치해요 · 알림을 먼저 켜고 설치해요</small></span>
        <button type="button" class="btn btn--sm" id="installBtn">설치하기</button>
      </section>
      <section class="card setting" id="pushCard">
        <span><b>새 글 알림</b><small id="pushHint">교제록·포토스토리·앨범·번개가 올라오면 휴대폰으로 알려 드려요</small></span>
        <button type="button" class="btn btn--sm" id="pushBtn" disabled>확인 중</button>
      </section>
      <div class="list-card card">
        ${isAdmin() ? `<a href="#/admin">${icon('users')}<span>관리 · 부서와 부서 관리자</span>${icon('right', 'ic--end')}</a>
        <a href="#/attendance">${icon('chart')}<span>참석 흐름</span>${icon('right', 'ic--end')}</a>` : ''}
        ${auth.me?.deptAdminOf?.length ? `<a href="#/calendar">${icon('calendar')}<span>부서 일정 올리기 · ${esc(auth.me.deptAdminOf.join(', '))}</span>${icon('right', 'ic--end')}</a>` : ''}
        <a href="${esc(C.board.siteUrl)}" target="_blank" rel="noopener">${icon('external')}<span>교회 사이트 청년회교제실</span>${icon('right', 'ic--end')}</a>
        <button type="button" id="logout">${icon('logout')}<span>로그아웃</span>${icon('right', 'ic--end')}</button>
      </div>
      ${isAdmin() ? `<details class="card fold">
        <summary><span><b>API 연결 확인</b><small>관리용 · 생명선앱스 API를 직접 불러봐요</small></span>${icon('right', 'fold__ic')}</summary>
        <div class="fold__body">
          <select class="select" id="api" aria-label="API">
            <option value="board_post">게시글 목록·상세 (load_boardb_post)</option>
            <option value="board_latest">최신글 (load_boardb_latest)</option>
            <option value="board_comment">댓글 (load_boardb_comment)</option>
            <option value="member_search">회원 검색 (load_member_search)</option>
          </select>
          <textarea class="textarea mono" id="params" rows="6" aria-label="보낼 값">${esc(sampleJson('board_post'))}</textarea>
          <div class="btn-row"><button class="btn btn--primary btn--sm" type="button" id="run">호출하기</button><button class="btn btn--sm" type="button" id="reload">교제록 다시 불러오기</button></div>
          <pre class="json" id="out" hidden></pre>
        </div>
      </details>` : ''}
      <p class="hint app-ver">앱 버전 ${APP_VERSION}</p>`;

    drawPushCard();
    document.getElementById('installBtn').onclick = () => installWithPush();
    // 프로필 사진 바꾸기: 가운데를 정사각형으로 잘라 256px로 줄여서 앱에만 저장 (깨사모 사진은 그대로)
    const setMyPic = (pic, custom) => {
      const m = { ...auth.me, pic, hasCustomPic: custom };
      auth.set(auth.hash, m);
      picCache.set(m.userid, pic || '');
      document.querySelectorAll(`.av[data-uid="${CSS.escape(m.userid)}"] img`).forEach((i) => { if (!pic) i.remove(); });
      paintPics();
      viewSettings();
    };
    document.getElementById('picBtn').onclick = () => document.getElementById('picFile').click();
    document.getElementById('picFile').onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const url = URL.createObjectURL(file);
        const img = new Image(); img.src = url; await img.decode();
        const s = Math.min(img.naturalWidth, img.naturalHeight);
        const c = document.createElement('canvas'); c.width = c.height = 256;
        c.getContext('2d').drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, 256, 256);
        URL.revokeObjectURL(url);
        const data = c.toDataURL('image/jpeg', 0.85);
        const r = await callApi('avatar_set', { image: data });
        if (r.status !== 'ok') return toast(`사진을 바꾸지 못했어요: ${errText(r)}`, { tone: 'error' });
        toast('프로필 사진을 바꿨어요');
        setMyPic(data, true);
      } catch { toast('이 사진은 쓸 수 없어요. 다른 사진으로 해 주세요', { tone: 'error' }); }
    };
    document.getElementById('picReset')?.addEventListener('click', async () => {
      if (!(await confirmSheet(auth.me?.kaesamoPic ? '깨사모 사진으로 바꿀까요?' : '사진을 지울까요?', '올린 사진은 지워져요.', auth.me?.kaesamoPic ? '바꾸기' : '지우기', 'danger'))) return;
      const r = await callApi('avatar_del');
      if (r.status !== 'ok') return toast(`되돌리지 못했어요: ${errText(r)}`, { tone: 'error' });
      toast(auth.me?.kaesamoPic ? '깨사모 사진으로 되돌렸어요' : '사진을 지웠어요');
      setMyPic(auth.me?.kaesamoPic || '', false);
    });
    document.getElementById('themePick').onclick = (e) => {
      const b = e.target.closest('[data-t]');
      if (!b) return;
      store.set('theme', b.dataset.t);
      applyTheme();
      document.querySelectorAll('#themePick [data-t]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    };
    document.getElementById('logout').onclick = async () => {
      if (!(await confirmSheet('로그아웃할까요?', '다음에 다시 깨사모 아이디로 로그인하면 돼요.', '로그아웃'))) return;
      signOut();
      location.hash = '#/';
      route();
      toast('로그아웃했어요');
    };
    if (!isAdmin()) return;
    // 관리자만: API 연결 확인
    document.getElementById('api').onchange = (e) => { document.getElementById('params').value = sampleJson(e.target.value); };
    document.getElementById('run').onclick = async () => {
      const $out = document.getElementById('out');
      let params;
      try { params = JSON.parse(document.getElementById('params').value || '{}'); } catch { toast('JSON 모양이 올바르지 않아요', { tone: 'error' }); return; }
      $out.hidden = false;
      $out.textContent = '호출 중…';
      const r = await callApi(document.getElementById('api').value, params);
      $out.textContent = JSON.stringify(r, null, 2);
    };
    document.getElementById('reload').onclick = async () => {
      await loadPosts(true);
      toast(state.source === 'api' ? `교제록 ${state.posts.length}개를 불러왔어요` : `연결 실패: ${state.error}`);
    };
  }

  /* ═══ 화면: 일정 (월정표) ═══════════════════════
   * 교회 전체 · 청년회 · 부서 일정을 한 달 달력으로. 부서 일정은 그 부서 사람만 봐요.
   */
  const SCOPE_LABEL = { church: '교회 전체', youth: '청년회', dept: '부서' };
  const thisMonth = () => ymd(new Date()).slice(0, 7);
  const addMonth = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
  const evLabel = (e) => (e.scope === 'dept' ? e.dept : SCOPE_LABEL[e.scope]);
  const evTone = (e) => (e.scope === 'church' ? 'church' : e.scope === 'youth' ? 'youth' : tone(e.dept));
  const evWhen = (e) => {
    const s = parseDate(e.start), en = parseDate(e.end || e.start);
    const d1 = s ? `${s.getMonth() + 1}월 ${s.getDate()}일 (${WEEK[s.getDay()]})` : '';
    if (!en || e.end === e.start || !e.end) return d1 + (e.time ? ` · ${e.time}` : '');
    return `${d1} ~ ${en.getMonth() + 1 !== s.getMonth() + 1 ? `${en.getMonth() + 1}월 ` : ''}${en.getDate()}일 (${WEEK[en.getDay()]})${e.time ? ` · ${e.time}` : ''}`;
  };
  const calCache = new Map(); // 달 → 응답
  async function loadMonth(month, force) {
    if (!force && calCache.has(month)) return calCache.get(month);
    const r = await callApi('cal_get', { month });
    if (r.status === 'ok' || r.perms) calCache.set(month, r);
    return r;
  }
  const calFilter = () => store.get('calFilter', { church: true, youth: true, depts: null }); // depts: null = 볼 수 있는 부서 전부
  const passFilter = (e, f) => (e.scope === 'church' ? f.church : e.scope === 'youth' ? f.youth : (f.depts ? f.depts.includes(e.dept) : true));

  /* 이달 안내: 관리자가 적은 글을 읽기 좋게.
   * "[제목] 칸1 — 칸2 / 칸3" 줄은 표 머리, "값1 — 값2 / 값3" 줄은 표의 한 줄, 나머지는 메모로.
   * 부서 이름(○○부)에는 부서 색 점. 표 모양이 하나도 없으면 원래 글 그대로 */
  function memoHtml(memo) {
    const blocks = [];
    let cur = null;
    const split = (s) => s.split(/\s*[—–]\s*|\s+\/\s+/).map((x) => x.trim()).filter(Boolean);
    for (const raw of String(memo).split('\n')) {
      const l = raw.trim();
      if (!l) continue;
      const h = l.match(/^\[([^\]]+)\]\s*(.*)$/);
      if (h) { cur = { title: h[1].trim(), cols: h[2] ? split(h[2]) : [], rows: [], notes: [] }; blocks.push(cur); continue; }
      if (!cur) { cur = { title: '', cols: [], rows: [], notes: [] }; blocks.push(cur); }
      if (/\s[—–]\s/.test(l)) cur.rows.push(split(l)); else cur.notes.push(l);
    }
    const head = `<h2>${icon('pin')}이달 안내</h2>`;
    if (!blocks.some((b) => b.rows.length)) return `<section class="card memo">${head}<p>${esc(memo)}</p></section>`;
    const cell = (s) => (/^[가-힣]{1,4}부$/.test(s) ? `<span class="memo__dept"><i class="ddot t-${tone(s)}"></i>${esc(s)}</span>` : esc(s));
    return `<section class="card memo">${head}<div class="memo__grid">${blocks.map((b) => `
      <div class="memo__block">
        ${b.title ? `<h3>${esc(b.title)}</h3>` : ''}
        ${b.rows.length ? `<table class="memo__table">
          ${b.cols.length ? `<thead><tr>${b.cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>` : ''}
          <tbody>${b.rows.map((r) => `<tr>${r.map((c, i) => `<td${i === 0 ? ' class="memo__key"' : ''}>${cell(c)}</td>`).join('')}</tr>`).join('')}</tbody>
        </table>` : ''}
        ${b.notes.map((n) => `<p class="memo__note">${esc(n).replace(/^([^:：]{1,12})[:：]/, '<b>$1</b>')}</p>`).join('')}
      </div>`).join('')}</div></section>`;
  }

  async function viewCalendar() {
    if (!state.calView) state.calView = thisMonth();
    const month = state.calView;
    const [y, mo] = month.split('-').map(Number);
    $app.innerHTML = `
      <header class="cal-head">
        <div class="cal-head__title">
          <h1>${y}년 ${mo}월 <span>일정</span></h1>
          <p class="cal-head__theme" id="calTheme"></p>
        </div>
        <div class="cal-head__nav">
          <button type="button" class="icon-btn icon-btn--lg" id="calPrev" aria-label="지난달">${icon('left')}</button>
          <button type="button" class="btn btn--sm" id="calToday">이번 달</button>
          <button type="button" class="icon-btn icon-btn--lg" id="calNext" aria-label="다음 달">${icon('right')}</button>
        </div>
      </header>
      <div class="cal-tools">
        <div class="chips chips--tight" id="calChips"></div>
        <div class="cal-tools__right" id="calAdmin"></div>
      </div>
      <div id="calBody">${skeletonCards(2)}</div>`;
    document.getElementById('calPrev').onclick = () => { state.calView = addMonth(month, -1); viewCalendar(); };
    document.getElementById('calNext').onclick = () => { state.calView = addMonth(month, 1); viewCalendar(); };
    document.getElementById('calToday').onclick = () => { state.calView = thisMonth(); viewCalendar(); };

    const r = await loadMonth(month);
    if (state.calView !== month || !document.getElementById('calBody')) return;
    const perms = r.perms || { viewDepts: [], editDepts: [] };
    if (r.status !== 'ok') {
      document.getElementById('calBody').innerHTML = emptyState({ ic: 'calendar', title: '일정을 불러오지 못했어요', desc: esc(errText(r)), action: `<button class="btn btn--sm" type="button" id="calRetry">${icon('refresh')}다시 불러오기</button>` });
      document.getElementById('calRetry').onclick = () => { calCache.delete(month); viewCalendar(); };
      return;
    }
    const meta = r.meta || {};
    document.getElementById('calTheme').innerHTML = [
      meta.theme ? `<span class="theme-pill">주제</span>${esc(meta.theme)}` : '',
      meta.image ? `<button type="button" class="link-btn" id="calImg">${icon('image')}월정표 원본</button>` : '',
    ].filter(Boolean).join(' ');
    document.getElementById('calImg')?.addEventListener('click', () => showMonthImage(month));

    // 거르기 칩: 교회 전체 · 청년회 · 볼 수 있는 부서
    const f = calFilter();
    const drawChips = () => {
      const cur = calFilter();
      const chips = [
        ['church', '교회 전체', cur.church],
        ['youth', '청년회', cur.youth],
        ...perms.viewDepts.map((d) => [`d:${d}`, d, cur.depts ? cur.depts.includes(d) : true]),
      ];
      document.getElementById('calChips').innerHTML = chips.map(([k, l, on]) =>
        `<button type="button" class="chip chip--ev ev-${k === 'church' ? 'church' : k === 'youth' ? 'youth' : tone(l)}" data-k="${esc(k)}" aria-pressed="${on}"><i></i>${esc(l)}</button>`).join('');
    };
    drawChips();
    document.getElementById('calChips').onclick = (e) => {
      const b = e.target.closest('[data-k]');
      if (!b) return;
      const cur = calFilter();
      const k = b.dataset.k;
      if (k === 'church' || k === 'youth') cur[k] = !cur[k];
      else {
        const d = k.slice(2);
        const set = new Set(cur.depts || perms.viewDepts);
        if (set.has(d)) set.delete(d); else set.add(d);
        cur.depts = [...set];
      }
      store.set('calFilter', cur);
      drawChips(); drawBody();
    };

    // 관리자 버튼
    const canAdd = perms.editShared || perms.editDepts.length;
    document.getElementById('calAdmin').innerHTML = `
      ${perms.superAdmin ? `<button type="button" class="btn btn--sm" id="calMeta">${icon('pen')}이달 정보</button>` : ''}
      ${canAdd ? `<button type="button" class="btn btn--sm" id="calBulk">${icon('copy')}여러 개 붙여넣기</button><button type="button" class="btn btn--primary btn--sm" id="calAdd">${icon('plus')}일정 추가</button>` : ''}`;
    document.getElementById('calAdd')?.addEventListener('click', () => editEvent(null, perms, month));
    document.getElementById('calBulk')?.addEventListener('click', () => bulkEvents(perms, month));
    document.getElementById('calMeta')?.addEventListener('click', () => editMonthMeta(month, meta));

    let selected = state.calDay && state.calDay.startsWith(month) ? state.calDay : '';
    function drawBody() {
      const ff = calFilter();
      const events = (r.events || []).filter((e) => passFilter(e, ff));
      document.getElementById('calBody').innerHTML = `
        <div class="card mcal">${monthGrid(month, events, selected)}</div>
        ${meta.memo ? memoHtml(meta.memo) : ''}
        <section class="agenda" id="agenda">${agenda(month, events, selected)}</section>`;
      document.querySelectorAll('.mcal [data-day]').forEach((c) => {
        c.onclick = (e) => {
          const evBtn = e.target.closest('[data-ev]');
          if (evBtn) return openEvent(findEv(evBtn.dataset.ev), perms, month);
          selected = selected === c.dataset.day ? '' : c.dataset.day;
          state.calDay = selected;
          drawBody();
          if (selected && !isWide()) document.getElementById('agenda').scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
        };
      });
      document.querySelectorAll('#agenda [data-ev]').forEach((b) => { b.onclick = () => openEvent(findEv(b.dataset.ev), perms, month); });
      document.getElementById('agendaAll')?.addEventListener('click', () => { selected = ''; state.calDay = ''; drawBody(); });
    }
    const findEv = (id) => (r.events || []).find((e) => e.id === id);
    drawBody();
  }

  // 한 달 달력: 여러 날 일정은 이어지는 막대로 (주마다 줄 맞춤)
  function monthGrid(month, events, selected) {
    const [y, mo] = month.split('-').map(Number);
    const first = new Date(y, mo - 1, 1);
    const start = new Date(y, mo - 1, 1 - first.getDay());
    const todayK = ymd(new Date());
    let html = `<div class="mcal__w">${WEEK.map((w, i) => `<span class="${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${w}</span>`).join('')}</div>`;
    for (let w = 0; w < 6; w++) {
      const days = Array.from({ length: 7 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + i));
      if (w > 3 && days[0].getMonth() !== mo - 1) break;
      const keys = days.map(ymd);
      // 이 주에 걸친 일정을 줄(slot)에 배치
      const inWeek = events.filter((e) => e.start <= keys[6] && (e.end || e.start) >= keys[0])
        .sort((a, b) => ((b.end || b.start) > b.start) - ((a.end || a.start) > a.start) || a.start.localeCompare(b.start) || (a.time || '').localeCompare(b.time || ''));
      const slots = []; // slot → 7칸 사용 여부
      const placed = [];
      for (const e of inWeek) {
        const s = Math.max(0, keys.indexOf(e.start) >= 0 ? keys.indexOf(e.start) : 0);
        const endKey = e.end || e.start;
        const en = keys.indexOf(endKey) >= 0 ? keys.indexOf(endKey) : 6;
        let slot = 0;
        while (slots[slot] && slots[slot].slice(s, en + 1).some(Boolean)) slot++;
        slots[slot] = slots[slot] || Array(7).fill(false);
        for (let i = s; i <= en; i++) slots[slot][i] = true;
        placed.push({ e, s, en, slot, contL: e.start < keys[0], contR: endKey > keys[6] });
      }
      const MAX = 3;
      html += `<div class="mcal__week">`;
      days.forEach((d, i) => {
        const k = keys[i];
        const out = d.getMonth() !== mo - 1;
        const here = placed.filter((p) => p.s <= i && p.en >= i);
        const shown = [];
        for (let sl = 0; sl < Math.min(slots.length, MAX); sl++) shown.push(here.find((p) => p.slot === sl) || null);
        const more = here.filter((p) => p.slot >= MAX).length;
        html += `<div class="mcal__d${out ? ' is-out' : ''}${k === todayK ? ' is-today' : ''}${k === selected ? ' is-on' : ''}${i === 0 ? ' sun' : i === 6 ? ' sat' : ''}" data-day="${k}" role="button" tabindex="0" aria-label="${d.getMonth() + 1}월 ${d.getDate()}일 일정 ${here.length}개">
          <span class="mcal__n">${d.getDate()}</span>
          ${shown.map((p) => {
            if (!p) return '<span class="ev ev--gap"></span>';
            const first = p.s === i, last = p.en === i;
            const cls = `ev ev-${evTone(p.e)}${p.en > p.s ? ' ev--multi' : ''}${first && !p.contL ? ' ev--l' : ''}${last && !p.contR ? ' ev--r' : ''}`;
            // 여러 날 막대: 이름을 첫 칸에만 쓰되 이 주에 남은 칸 길이만큼 펼쳐서 안 잘리게
            const span = p.en - i + 1;
            const label = first || i === 0 ? (p.en > p.s ? `<span class="ev__t" style="width:calc(${span * 100}% + ${span - 1}px)">${esc(p.e.title)}</span>` : esc(p.e.title)) : '&nbsp;';
            return `<button type="button" class="${cls}" data-ev="${esc(p.e.id)}" title="${esc(p.e.title)}">${label}</button>`;
          }).join('')}
          ${more ? `<span class="ev-more">+${more}</span>` : ''}
          ${here.length ? `<span class="mcal__dots">${here.slice(0, 4).map((p) => `<i class="ev-${evTone(p.e)}"></i>`).join('')}</span>` : ''}
        </div>`;
      });
      html += `</div>`;
    }
    return html;
  }

  // 아래 목록 (휴대폰에서 주로 보는 곳): 날짜별로 묶음
  function agenda(month, events, selected) {
    const from = `${month}-01`;
    const [y, mo] = month.split('-').map(Number);
    const to = ymd(new Date(y, mo, 0));
    const byDay = new Map();
    for (const e of events) {
      // 여러 날 일정은 시작하는 날(또는 이 달 첫날)에 한 번만
      const k = e.start < from ? from : e.start;
      if (k > to) continue;
      if (selected && !(e.start <= selected && (e.end || e.start) >= selected)) continue;
      const key = selected || k;
      if (!byDay.has(key)) byDay.set(key, []);
      byDay.get(key).push(e);
    }
    const days = [...byDay.keys()].sort();
    const todayK = ymd(new Date());
    const head = `<div class="agenda__head"><h2>${selected ? `${Number(selected.slice(8))}일 일정` : '이달 일정'}</h2>${selected ? '<button type="button" class="link-btn" id="agendaAll">이달 전체 보기</button>' : ''}</div>`;
    if (!days.length) return head + emptyState({ ic: 'calendar', title: selected ? '이 날은 일정이 없어요' : '이 달엔 보이는 일정이 없어요', desc: selected ? '' : '위에서 거르기 칩을 확인해 보세요' });
    return head + days.map((k) => {
      const d = parseDate(k);
      return `<div class="agenda__day${k === todayK ? ' is-today' : ''}">
        <div class="agenda__date"><b>${d.getDate()}</b><small>${WEEK[d.getDay()]}요일</small></div>
        <div class="agenda__list">${byDay.get(k).map((e) => `
          <button type="button" class="aev" data-ev="${esc(e.id)}">
            <i class="aev__bar ev-${evTone(e)}"></i>
            <span class="aev__body"><b>${esc(e.title)}</b><small>${esc([evWhen(e), e.place].filter(Boolean).join(' · '))}</small></span>
            <span class="aev__tag ev-${evTone(e)}">${esc(evLabel(e))}</span>
          </button>`).join('')}</div>
      </div>`;
    }).join('');
  }

  // 일정 하나 보기 (바텀시트)
  async function openEvent(e, perms, month) {
    if (!e) return;
    const can = e.scope === 'dept' ? perms.editDepts.includes(e.dept) : perms.editShared;
    const sh = openSheet({
      title: e.title,
      body: `<div class="evd">
        <span class="aev__tag ev-${evTone(e)}">${esc(evLabel(e))}</span>
        <p>${icon('calendar')}${esc(evWhen(e))}</p>
        ${e.place ? `<p>${icon('pin')}${esc(e.place)}</p>` : ''}
        ${e.note ? `<p class="evd__note">${esc(e.note)}</p>` : ''}
      </div>`,
      actions: can ? [{ label: '지우기', value: 'del', kind: 'danger' }, { label: '고치기', value: 'edit', kind: 'primary' }] : [{ label: '닫기', value: null }],
    });
    const v = await sh.result;
    if (v === 'edit') editEvent(e, perms, month);
    if (v === 'del') {
      if (!(await confirmSheet('일정을 지울까요?', `"${esc(e.title)}" 일정을 지우면 되돌릴 수 없어요.`, '지우기', 'danger'))) return;
      const r = await callApi('cal_delete', { event: { id: e.id, start: e.start, scope: e.scope, dept: e.dept } });
      if (r.status !== 'ok') return toast(`지우지 못했어요: ${errText(r)}`, { tone: 'error' });
      calCache.clear(); toast('일정을 지웠어요'); viewCalendar();
    }
  }

  // 일정 추가·고치기
  function scopeOptions(perms, cur) {
    const opts = [];
    if (perms.editShared) opts.push(['youth', '청년회'], ['church', '교회 전체']);
    perms.editDepts.forEach((d) => opts.push([`dept:${d}`, d]));
    return opts.map(([v, l]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('');
  }
  const scopeValue = (e) => (e.scope === 'dept' ? `dept:${e.dept}` : e.scope);
  const splitScope = (v) => (v.startsWith('dept:') ? { scope: 'dept', dept: v.slice(5) } : { scope: v, dept: '' });
  async function editEvent(e, perms, month) {
    const today = ymd(new Date());
    const def = e || { scope: perms.editShared ? 'youth' : 'dept', dept: perms.editDepts[0] || '', start: today.startsWith(month) ? today : `${month}-01`, end: '', time: '', place: '', note: '', title: '' };
    const sh = openSheet({
      title: e ? '일정 고치기' : '일정 추가',
      body: `<form class="evform" id="evForm" novalidate>
        <label class="field"><span class="field__label">구분</span><select class="select" name="scope">${scopeOptions(perms, scopeValue(def))}</select></label>
        <label class="field"><span class="field__label">제목</span><input class="input" name="title" value="${esc(def.title)}" maxlength="80" placeholder="예: 청년회 전체교제"></label>
        <div class="grid-2">
          <label class="field"><span class="field__label">시작일</span><input class="input" type="date" name="start" value="${esc(def.start)}"></label>
          <label class="field"><span class="field__label">끝나는 날 <small class="muted">(하루면 비움)</small></span><input class="input" type="date" name="end" value="${esc(def.end && def.end !== def.start ? def.end : '')}"></label>
        </div>
        <div class="grid-2">
          <label class="field"><span class="field__label">시간</span><input class="input" name="time" value="${esc(def.time)}" maxlength="30" placeholder="예: 오후 4시"></label>
          <label class="field"><span class="field__label">장소</span><input class="input" name="place" autocomplete="off" value="${esc(def.place)}" maxlength="40" placeholder="예: 청년회실"></label>
        </div>
        <label class="field"><span class="field__label">메모</span><textarea class="textarea" name="note" rows="2" maxlength="300" placeholder="강사, 준비물 등">${esc(def.note)}</textarea></label>
        <p class="inline-error" id="evErr" role="alert" hidden></p>
      </form>`,
      actions: [{ label: '취소', value: null }, { label: '저장', value: 'save', kind: 'primary' }],
    });
    const form = sh.el.querySelector('#evForm');
    form.title.focus();
    // 저장 버튼을 눌러도 바로 닫히지 않게 가로채기
    const saveBtn = sh.el.querySelector('.btn--primary');
    saveBtn.onclick = async (ev) => {
      ev.stopPropagation();
      const err = sh.el.querySelector('#evErr');
      const fd = new FormData(form);
      const ev2 = {
        ...(e ? { id: e.id } : {}), ...splitScope(String(fd.get('scope') || '')),
        title: String(fd.get('title') || '').trim(), start: String(fd.get('start') || ''), end: String(fd.get('end') || ''),
        time: String(fd.get('time') || ''), place: String(fd.get('place') || ''), note: String(fd.get('note') || ''),
      };
      if (!ev2.title) { err.innerHTML = `${icon('alert')}제목을 적어 주세요`; err.hidden = false; form.title.focus(); return; }
      if (!ev2.start) { err.innerHTML = `${icon('alert')}날짜를 골라 주세요`; err.hidden = false; return; }
      if (ev2.end && ev2.end < ev2.start) { err.innerHTML = `${icon('alert')}끝나는 날이 시작일보다 빨라요`; err.hidden = false; return; }
      saveBtn.disabled = true; saveBtn.innerHTML = `${spinner}저장 중`;
      const r = await callApi('cal_save', { event: ev2, ...(e ? { orig: { start: e.start, scope: e.scope, dept: e.dept } } : {}) });
      if (r.status !== 'ok') { saveBtn.disabled = false; saveBtn.textContent = '저장'; err.innerHTML = `${icon('alert')}${esc(errText(r))}`; err.hidden = false; return; }
      sh.close();
      calCache.clear();
      state.calView = ev2.start.slice(0, 7);
      toast(e ? '일정을 고쳤어요' : '일정을 추가했어요');
      viewCalendar();
    };
  }

  // 여러 개 한 번에: "11/14 청년회 전체교제 (김반석 전도사)" "11/2~8 대전도집회"
  function parseBulk(text, year) {
    const out = [], bad = [];
    for (const raw of String(text).split('\n')) {
      const l = raw.trim();
      if (!l) continue;
      const m = l.match(/^(\d{1,2})[./월]\s*(\d{1,2})일?\s*(?:[~\-–]\s*(?:(\d{1,2})[./월]\s*)?(\d{1,2})일?)?\s+(.+)$/);
      if (!m) { bad.push(l); continue; }
      const [, m1, d1, m2, d2, rest] = m;
      const start = `${year}-${pad(m1)}-${pad(d1)}`;
      let end = '';
      if (d2) end = `${Number(m2 || m1) < Number(m1) ? year + 1 : year}-${pad(m2 || m1)}-${pad(d2)}`;
      const tm = rest.match(/\s*[[(]?\s*((?:오전|오후|저녁|아침|밤|낮|새벽)\s*\d{1,2}시(?:\s*\d{1,2}분)?|\d{1,2}:\d{2})\s*[\])]?\s*$/);
      out.push({ start, end, title: (tm ? rest.slice(0, tm.index) : rest).trim(), time: tm ? tm[1] : '' });
    }
    return { out, bad };
  }
  function bulkEvents(perms, month) {
    const year = Number(month.slice(0, 4));
    const sh = openSheet({
      title: '여러 개 붙여넣기',
      body: `<div class="bulk-photo">
          <button type="button" class="btn btn--sm" id="bPhoto">${icon('image')}월정표 사진에서 읽기</button>
          <small>사진 속 일정을 AI가 읽어 아래에 적어 줘요. 저장 전에 꼭 확인해 주세요</small>
          <input type="file" id="bPhotoFile" accept="image/*" hidden>
        </div>
        <p class="sheet__text">한 줄에 일정 하나씩. 날짜로 시작하면 돼요.</p>
        <pre class="bulk-ex">11/14 청년회 전체교제 (김반석 전도사)
11/2~8 대전도집회 / 강사: 오세일 목사
11/23~27 청년 부서연합 전도집회</pre>
        <label class="field"><span class="field__label">구분 (이 목록 전체)</span><select class="select" id="bScope">${scopeOptions(perms, perms.editShared ? 'youth' : `dept:${perms.editDepts[0]}`)}</select></label>
        <textarea class="textarea" id="bText" aria-label="일정 여러 개 붙여넣기" rows="8" placeholder="11/14 청년회 전체교제"></textarea>
        <div id="bPrev" class="bulk-prev"></div>`,
      actions: [{ label: '취소', value: null }, { label: '저장', value: 'save', kind: 'primary' }],
    });
    const $t = sh.el.querySelector('#bText');
    const $p = sh.el.querySelector('#bPrev');
    const saveBtn = sh.el.querySelector('.btn--primary');
    const preview = () => {
      const { out, bad } = parseBulk($t.value, year);
      $p.innerHTML = (out.length ? `<b>${out.length}개 일정</b><ul>${out.map((e) => `<li><span>${esc(e.start.slice(5).replace('-', '/'))}${e.end ? `~${esc(e.end.slice(5).replace('-', '/'))}` : ''}</span>${esc(e.title)}${e.time ? ` <small>${esc(e.time)}</small>` : ''}</li>`).join('')}</ul>` : '')
        + (bad.length ? `<p class="inline-error">${icon('alert')}날짜를 못 읽은 줄 ${bad.length}개: ${esc(bad.slice(0, 2).join(' / '))}</p>` : '');
      saveBtn.disabled = !out.length;
      return out;
    };
    $t.addEventListener('input', preview);
    preview();
    $t.focus();
    // 월정표 사진 → AI가 읽은 줄 글을 입력 칸에 채움 (저장은 사람이 확인하고)
    const $pf = sh.el.querySelector('#bPhotoFile'), $pb = sh.el.querySelector('#bPhoto');
    $pb.onclick = () => $pf.click();
    $pf.onchange = async () => {
      const file = $pf.files[0];
      $pf.value = '';
      if (!file) return;
      $pb.disabled = true; $pb.innerHTML = `${spinner}사진 읽는 중 · 30초쯤 걸려요`;
      const small = await shrink(file, 1600, 0.85);
      const fd = new FormData();
      fd.append('api', 'cal_img_read'); fd.append('hash', auth.hash); fd.append('month', month); fd.append('file', small.blob, 'month.jpg');
      const r = await send(fd);
      $pb.disabled = false; $pb.innerHTML = `${icon('image')}다른 사진에서 읽기`;
      if (r.status !== 'ok') { toast(errText(r), { tone: 'error' }); return; }
      $t.value = ($t.value.trim() ? `${$t.value.trim()}\n` : '') + r.result;
      const out = preview();
      toast(`일정 ${out.length}개를 읽었어요. 날짜·이름이 맞는지 확인해 주세요${/\(확인\)/.test(r.result) ? ' ((확인) 붙은 줄은 특히)' : ''}`);
    };
    saveBtn.onclick = async (ev) => {
      ev.stopPropagation();
      const list = preview();
      if (!list.length) return;
      const sc = splitScope(sh.el.querySelector('#bScope').value);
      saveBtn.disabled = true; saveBtn.innerHTML = `${spinner}저장 중`;
      const r = await callApi('cal_bulk', { events: list.map((e) => ({ ...e, ...sc })) });
      if (r.status !== 'ok') { saveBtn.disabled = false; saveBtn.textContent = '저장'; toast(`저장하지 못했어요: ${errText(r)}`, { tone: 'error' }); return; }
      sh.close(); calCache.clear(); toast(`일정 ${list.length}개를 추가했어요`); viewCalendar();
    };
  }

  // 이달 정보 (최고 관리자): 주제 · 안내 메모 · 월정표 원본 그림
  function editMonthMeta(month, meta) {
    const [y, mo] = month.split('-').map(Number);
    const sh = openSheet({
      title: `${y}년 ${mo}월 정보`,
      body: `<label class="field"><span class="field__label">주제</span><input class="input" id="mTheme" value="${esc(meta.theme || '')}" maxlength="80" placeholder="예: 상급, 영원한 영광"></label>
        <label class="field"><span class="field__label">이달 안내 <small class="muted">(부서별 배정, 봉사 순서 등)</small></span><textarea class="textarea" id="mMemo" rows="6" maxlength="3000" placeholder="믿음부 · 은장회실 · 대강당 청소&#10;11/1 봉사: 충성부(형제) 겸손부(자매)">${esc(meta.memo || '')}</textarea></label>
        <div class="field"><span class="field__label">월정표 원본 그림</span>
          <div class="btn-row"><button type="button" class="btn btn--sm" id="mImg">${icon('image')}${meta.image ? '그림 바꾸기' : '그림 올리기'}</button>${meta.image ? `<button type="button" class="btn btn--ghost btn--sm" id="mImgDel">${icon('trash')}지우기</button>` : ''}</div>
          <input type="file" id="mFile" accept="image/*" hidden></div>`,
      actions: [{ label: '취소', value: null }, { label: '저장', value: 'save', kind: 'primary' }],
    });
    const $f = sh.el.querySelector('#mFile');
    sh.el.querySelector('#mImg').onclick = () => $f.click();
    $f.onchange = async () => {
      const file = $f.files[0];
      if (!file) return;
      const b = sh.el.querySelector('#mImg');
      b.disabled = true; b.innerHTML = `${spinner}올리는 중`;
      const small = await shrink(file, 2000, 0.88);
      const fd = new FormData();
      fd.append('api', 'cal_img_put'); fd.append('hash', auth.hash); fd.append('month', month); fd.append('file', small.blob, 'month.jpg');
      const r = await send(fd);
      b.disabled = false; b.innerHTML = `${icon('image')}그림 바꾸기`;
      if (r.status !== 'ok') return toast(`그림을 올리지 못했어요: ${errText(r)}`, { tone: 'error' });
      monthImages.delete(month); calCache.delete(month);
      toast('월정표 그림을 올렸어요');
    };
    sh.el.querySelector('#mImgDel')?.addEventListener('click', async () => {
      if (!(await confirmSheet('이달 월정표 그림을 지울까요?', '지운 그림은 되돌릴 수 없어요. 다시 올리면 돼요.', '지우기', 'danger'))) return;
      const r = await callApi('cal_img_del', { month });
      if (r.status !== 'ok') return toast(`지우지 못했어요: ${errText(r)}`, { tone: 'error' });
      monthImages.delete(month); calCache.delete(month); toast('그림을 지웠어요'); sh.close(); viewCalendar();
    });
    sh.el.querySelector('.btn--primary').onclick = async (ev) => {
      ev.stopPropagation();
      const r = await callApi('cal_meta_save', { month, theme: sh.el.querySelector('#mTheme').value, memo: sh.el.querySelector('#mMemo').value });
      if (r.status !== 'ok') return toast(`저장하지 못했어요: ${errText(r)}`, { tone: 'error' });
      sh.close(); calCache.delete(month); toast('저장했어요'); viewCalendar();
    };
  }

  // 월정표 원본 그림 보기 (로그인 확인 후 받아서 크게 보기)
  const monthImages = new Map();
  async function showMonthImage(month) {
    let url = monthImages.get(month);
    if (!url) {
      try {
        const res = await fetch('/api/jbch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ api: 'cal_img_get', params: { hash: auth.hash, month } }) });
        if (!(res.headers.get('Content-Type') || '').startsWith('image/')) return toast('그림을 불러오지 못했어요', { tone: 'error' });
        url = URL.createObjectURL(await res.blob());
        monthImages.set(month, url);
      } catch { return toast('그림을 불러오지 못했어요', { tone: 'error' }); }
    }
    lightbox([url], 0);
  }

  // 홈에 보여줄 다가오는 일정 (오늘부터 3개)
  async function upcoming(n = 3) {
    const today = ymd(new Date());
    const m = today.slice(0, 7);
    const rs = await Promise.all([loadMonth(m), loadMonth(addMonth(m, 1))]);
    if (rs[0].status !== 'ok') return null;
    const f = calFilter();
    const seen = new Set();
    return rs.flatMap((r) => r.events || []).filter((e) => {
      if (seen.has(e.id)) return false;
      seen.add(e.id);
      return (e.end || e.start) >= today && passFilter(e, f);
    }).sort((a, b) => a.start.localeCompare(b.start)).slice(0, n);
  }

  /* ═══ 화면: 관리 (최고 관리자) — 부서 · 부서 관리자 · 명단 ═══ */
  // 관리 탭 '접속 현황': 지금 접속 중(6분 안에 신호) + 최근 30일 들어온 사람
  async function drawSeen() {
    const box = document.getElementById('aSeen');
    if (!box) return;
    const r = await callApi('seen_list');
    if (!box.isConnected) return;
    const head = '<h2 class="wsec__title">접속 현황</h2>';
    if (r.status !== 'ok') { box.innerHTML = `${head}<p class="hint">불러오지 못했어요: ${esc(errText(r))}</p>`; return; }
    const { now, list = [] } = r.result || {};
    const on = list.filter((x) => now - x.last < 6 * 60e3);
    const off = list.filter((x) => now - x.last >= 6 * 60e3);
    // 사용량: 날마다 들어온 사람 수 (한 사람은 하루 한 번만 셈)
    const day0 = new Date(now); day0.setHours(0, 0, 0, 0);
    const startOf = (ago) => day0.getTime() - ago * 86400e3;
    const visited = (x, from, to) => (x.h || []).some((t) => t >= from && t < to) || (x.last >= from && x.last < to);
    const dayCount = (ago, n) => list.filter((x) => visited(x, startOf(ago + n - 1), startOf(ago) + 86400e3)).length;
    const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(startOf(i)); return { label: `${d.getMonth() + 1}/${d.getDate()} ${WEEK[d.getDay()]}`, c: dayCount(i, 1) }; });
    const max = Math.max(0, ...days.map((d) => d.c));
    // 최근 접속 이력: 모든 사람의 방문 시작 시각을 모아 최신 50개
    const log = list.flatMap((x) => (x.h || []).map((t) => ({ n: x.n || x.id, t }))).sort((a, b) => b.t - a.t).slice(0, 50);
    const when = (t) => { const d = new Date(t), h = d.getHours(); return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEK[d.getDay()]}) ${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`; };
    const outside = list.filter((x) => !x.d).length;
    const row = (x, live) => `<li class="seen__row"><i class="seen__dot${live ? ' is-on' : ''}"></i><span class="seen__who"><b>${esc(x.n || x.id)}</b><small>${x.d ? esc(x.d) : '<em class="seen__new">명단 밖</em>'}${x.c ? ` · ${esc(x.c)}` : ''}</small></span><span class="muted">${live ? '접속 중' : rel(x.last)} · ${x.v || 1}번 방문</span></li>`;
    box.innerHTML = `${head}
      ${outside ? `<p class="hint">부서 명단에 없는 사람 <b>${outside}명</b></p>` : ''}<div class="seen__stats">${[['지금', on.length], ['오늘', dayCount(0, 1)], ['최근 7일', dayCount(0, 7)], ['최근 30일', list.length]].map(([k, v]) => `<div><b>${v}</b><span>${k}</span></div>`).join('')}</div>
      <h3 class="seen__sub">날짜별 들어온 사람 (최근 14일)</h3>
      <ul class="seen__days">${days.map((d) => `<li><span>${d.label}</span><i style="width:${max ? Math.round((d.c / max) * 100) : 0}%"></i><b>${d.c}명</b></li>`).join('')}</ul>
      <h3 class="seen__sub">사람별</h3>
      ${list.length ? `<ul class="seen">${on.map((x) => row(x, true)).join('')}${off.map((x) => row(x, false)).join('')}</ul>` : '<p class="hint">아직 기록이 없어요</p>'}
      ${log.length ? `<h3 class="seen__sub">최근 접속 이력</h3><ul class="seen">${log.map((e) => `<li class="seen__row"><b>${esc(e.n)}</b><span class="muted">${when(e.t)}</span></li>`).join('')}</ul>` : ''}
      <button type="button" class="link-btn" id="aSeenRe">새로고침</button>`;
    document.getElementById('aSeenRe').onclick = drawSeen;
  }

  async function viewAdmin() {
    if (!isAdmin()) return viewAdminOnly('관리');
    $app.innerHTML = `${pageHead('관리', '부서와 부서 관리자, 부서 명단을 정해요')}${skeletonCards(2)}`;
    const r = await callApi('cal_config_get');
    if (!document.querySelector('.page-head')) return;
    if (r.status !== 'ok') { $app.innerHTML = pageHead('관리') + emptyState({ ic: 'alert', title: '설정을 불러오지 못했어요', desc: esc(errText(r)) }); return; }
    const cfg = r.result || {};
    let depts = cfg.depts?.length ? cfg.depts : Object.keys(cfg.rosters || {});
    if (!depts.length) depts = ['믿음부', '소망부', '사랑부', '진리부', '충성부', '겸손부', '순종부'];
    $app.innerHTML = `
      ${pageHead('관리', '부서와 부서 관리자, 부서 명단을 정해요')}
      <section class="card wsec" id="aSeen"><h2 class="wsec__title">접속 현황</h2><p class="hint">불러오는 중…</p></section>
      <section class="card wsec">
        <h2 class="wsec__title">부서 목록</h2>
        <p class="hint">쉼표로 구분해요. 순서대로 보여요.</p>
        <input class="input" id="aDepts" aria-label="부서 이름들 (쉼표로 구분)" autocomplete="off" value="${esc(depts.join(', '))}">
      </section>
      <div id="aDeptCards" class="admin-depts"></div>
      <div class="actionbar"><button type="button" class="btn btn--primary btn--lg" id="aSave">${icon('check')}저장</button></div>`;
    const draw = () => {
      const list = document.getElementById('aDepts').value.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
      const keep = {};
      document.querySelectorAll('[data-dept]').forEach((c) => { keep[c.dataset.dept] = { a: c.querySelector('.aAdm').value, r: c.querySelector('.aRos').value }; });
      document.getElementById('aDeptCards').innerHTML = list.map((d) => {
        const admins = keep[d]?.a ?? (cfg.deptAdmins?.[d] || []).join(', ');
        const ros = keep[d]?.r ?? (cfg.rosters?.[d] || []).join('\n');
        const n = ros.split('\n').filter((s) => s.trim()).length;
        return `<section class="card wsec" data-dept="${esc(d)}">
          <h2 class="wsec__title"><i class="ddot t-${tone(d)}"></i>${esc(d)} <small>${n}명</small></h2>
          <label class="field"><span class="field__label">부서 관리자 깨사모 아이디 <small class="muted">(쉼표로 구분 · 이 사람들이 부서 일정을 올려요)</small></span><input class="input aAdm" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off" value="${esc(admins)}" placeholder="예: hong123, kim456"></label>
          <label class="field"><span class="field__label">부서 명단 <small class="muted">(한 줄에 한 명 · 깨사모 이름과 같게 · 이 사람들이 부서 일정을 봐요)</small></span><textarea class="textarea aRos" rows="5" placeholder="김민수b&#10;이다정s">${esc(ros)}</textarea></label>
        </section>`;
      }).join('');
    };
    draw();
    drawSeen();
    document.getElementById('aDepts').addEventListener('change', draw);
    document.getElementById('aSave').onclick = async (e) => {
      const b = e.currentTarget;
      const list = document.getElementById('aDepts').value.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
      const deptAdmins = {}, rost = {};
      document.querySelectorAll('[data-dept]').forEach((c) => {
        deptAdmins[c.dataset.dept] = c.querySelector('.aAdm').value.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
        rost[c.dataset.dept] = c.querySelector('.aRos').value.split('\n').map((s) => s.trim()).filter(Boolean);
      });
      b.disabled = true; b.innerHTML = `${spinner}저장 중`;
      const r2 = await callApi('cal_config_save', { depts: list, deptAdmins, rosters: rost });
      b.disabled = false; b.innerHTML = `${icon('check')}저장`;
      if (r2.status !== 'ok') return toast(`저장하지 못했어요: ${errText(r2)}`, { tone: 'error' });
      state.rosters = null; calCache.clear();
      toast('저장했어요');
    };
  }

  /* ═══ 화면: 번개 모임 (형제 번개 · 자매 번개 따로) ═══════
   * 어느 게시판인지는 서버가 깨사모 회원정보의 성별로 정해요. 다른 쪽 게시판은 볼 수 없어요.
   */
  const bgWhen = (m) => {
    const d = parseDate(m.date);
    if (!d) return '';
    const t = m.time ? ` ${Number(m.time.slice(0, 2)) < 12 ? '오전' : '오후'} ${((Number(m.time.slice(0, 2)) + 11) % 12) + 1}시${m.time.slice(3) !== '00' ? ` ${Number(m.time.slice(3))}분` : ''}` : '';
    return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEK[d.getDay()]})${t}`;
  };
  const mapLink = (m) => m.placeUrl || (m.place ? `https://map.naver.com/p/search/${encodeURIComponent(m.place)}` : '');
  const daysLeft = (m) => Math.round((parseDate(m.date) - parseDate(ymd(new Date()))) / 86400e3);
  function bgStatus(m) {
    if (m.closed) return daysLeft(m) < 0 ? ['past', '지난 번개'] : ['closed', '마감'];
    if (m.cap && m.count >= m.cap) return ['closed', '정원 마감'];
    if (m.cap && m.cap - m.count <= 2) return ['soon', `${m.cap - m.count}자리 남음`];
    const d = daysLeft(m);
    return ['open', d === 0 ? '오늘' : d === 1 ? '내일' : '모집 중'];
  }
  const peopleStack = (names, n) => `<span class="stack">${names.slice(0, 4).map((nm) => avatar(nm, '', 'xs')).join('')}${n > 4 ? `<span class="stack__more">+${n - 4}</span>` : ''}</span>`;

  let bgTab = 'up';
  // 형제는 형제 번개, 자매는 자매 번개만 보임 (서버가 회원정보 성별로 정함). 최고 관리자만 둘을 바꿔 가며 봄
  const BG_NAME = { m: '형제', f: '자매' };
  let bgBoard = store.get('bgBoard', '');
  const myBgBoard = () => (/자매|여/.test(auth.me?.sex || '') ? 'f' : /형제|남/.test(auth.me?.sex || '') ? 'm' : '');
  const bgApi = (api, params = {}) => callApi(api, { ...params, ...(isAdmin() && bgBoard ? { board: bgBoard } : {}) });
  // 화면에 보이는 이름: 형제에게는 형제번개, 자매에게는 자매번개 (최고 관리자는 지금 보는 쪽)
  const bgName = (b = (isAdmin() && bgBoard) || myBgBoard()) => `${BG_NAME[b] || ''}번개`;
  async function viewMeetups() {
    const side = BG_NAME[(isAdmin() && bgBoard) || myBgBoard()];
    $app.innerHTML = `
      <header class="page-head"><div><h1>${bgName()}</h1></div>
        <button type="button" class="btn btn--primary btn--sm" id="bgNew">${icon('plus')}${bgName()} 열기</button></header>
      ${side ? `<p class="bg-lead">식사, 운동, 봉사 뭐든 좋아요. 우리 자주 모여요!<br>${side}님들에게만 보이고 알림이 가요.</p>` : ''}
      <div id="bgBoards"></div>
      <div class="seg seg--full" id="bgTabs" role="group" aria-label="${bgName()} 보기">
        <button type="button" data-t="up" aria-pressed="${bgTab === 'up'}">다가오는 번개</button>
        <button type="button" data-t="past" aria-pressed="${bgTab === 'past'}">지난 번개</button>
      </div>
      <div id="bgList">${skeletonCards(3)}</div>`;
    document.getElementById('bgNew').onclick = () => editMeetup(null);
    document.getElementById('bgTabs').onclick = (e) => { const b = e.target.closest('[data-t]'); if (b) { bgTab = b.dataset.t; viewMeetups(); } };
    const r = await bgApi('bg_list');
    const $l = document.getElementById('bgList');
    if (!$l) return;
    if (r.status !== 'ok') { $l.innerHTML = emptyState({ ic: 'alert', title: '번개를 불러오지 못했어요', desc: esc(errText(r)) }); return; }
    // 최고 관리자: 형제 번개 / 자매 번개 바꿔 보기
    if ((r.boards || []).length > 1) {
      const $bb = document.getElementById('bgBoards');
      $bb.innerHTML = `<div class="chips chips--tight bg-boards" role="group" aria-label="게시판 고르기">${r.boards.map((k) => `<button type="button" class="chip" data-b="${k}" aria-pressed="${k === r.board}">${bgName(k)}</button>`).join('')}</div>`;
      $bb.onclick = (e) => { const c = e.target.closest('[data-b]'); if (c && c.dataset.b !== r.board) { bgBoard = c.dataset.b; store.set('bgBoard', bgBoard); renderChrome('meetup'); viewMeetups(); } };
    }
    const today = ymd(new Date());
    const items = r.items.filter((m) => (bgTab === 'up' ? m.date >= today : m.date < today))
      .sort((a, b) => (bgTab === 'up' ? 1 : -1) * (a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || '')));
    if (!items.length) {
      $l.innerHTML = bgTab === 'up'
        ? emptyState({ ic: 'zap', title: `다가오는 ${bgName(r.board)}가 없어요`, desc: '먼저 번개를 열어 보세요. 날짜와 장소만 정하면 돼요.', action: `<button type="button" class="btn btn--primary btn--sm" id="bgNew2">${icon('plus')}${bgName(r.board)} 열기</button>` })
        : emptyState({ ic: 'zap', title: `지난 ${bgName(r.board)}가 없어요` });
      document.getElementById('bgNew2')?.addEventListener('click', () => editMeetup(null));
      return;
    }
    $l.innerHTML = `<div class="feed">${items.map((m, i) => {
      const [st, label] = bgStatus(m);
      const d = parseDate(m.date);
      const canJoin = bgTab === 'up' && (m.joined || st === 'open' || st === 'soon');
      return `<article class="bg card${reduceMotion() ? '' : ' rise'}" style="--i:${Math.min(i, 8)}">
        <a class="bg__main" href="#/meetup/${encodeURIComponent(m.id)}">
          <span class="bg__date"><b>${d.getDate()}</b><small>${d.getMonth() + 1}월 ${WEEK[d.getDay()]}</small></span>
          <span class="bg__body">
            <span class="bg__tags"><span class="bgst bgst--${st}">${esc(label)}</span>${m.review ? '<span class="bgst bgst--review">후기</span>' : ''}</span>
            <b class="bg__title">${esc(m.title)}</b>
            <small>${icon('clock')}${esc(bgWhen(m))}${m.place ? ` · ${esc(m.place)}` : ''}</small>
          </span>
        </a>
        <div class="bg__foot">
          ${peopleStack(m.people || [], m.count)}
          <span class="bg__count">${m.count}${m.cap ? `/${m.cap}` : ''}명 함께해요</span>
          ${canJoin ? `<button type="button" class="btn btn--sm ${m.joined ? 'btn--joined' : 'btn--primary'}" data-join="${esc(m.id)}" data-on="${m.joined ? '' : '1'}">${m.joined ? `${icon('check')}참여 중` : '나도 갈래'}</button>` : ''}
        </div>
      </article>`;
    }).join('')}</div>`;
    $l.querySelectorAll('[data-join]').forEach((b) => {
      b.onclick = async () => {
        const on = !!b.dataset.on;
        if (!on && !(await confirmSheet('참여를 취소할까요?', '취소해도 다시 "나도 갈래"를 누를 수 있어요.', '취소하기', 'danger'))) return;
        b.disabled = true; b.innerHTML = spinner;
        const res = await bgApi('bg_join', { id: b.dataset.join, on });
        if (res.status !== 'ok') { toast(errText(res), { tone: 'error' }); }
        else toast(on ? '참여했어요' : '참여를 취소했어요');
        viewMeetups();
      };
    });
  }

  async function viewMeetup(id) {
    const back = `<a class="back" href="#/meetup">${icon('left')}${bgName()}</a>`;
    $app.innerHTML = `${back}${skeletonCards(1)}`;
    const r = await bgApi('bg_get', { id });
    if (!document.querySelector('.back')) return;
    if (r.status !== 'ok') { $app.innerHTML = back + emptyState({ ic: 'alert', title: '번개를 찾을 수 없어요', desc: esc(errText(r)) }); return; }
    const m = r.item;
    const joined = r.joins.some((j) => j.userid === r.me.userid);
    const full = m.cap && r.joins.length >= m.cap;
    const past = m.date < ymd(new Date());
    const st = m.closedNow ? (past ? ['past', '지난 번개'] : ['closed', '마감']) : full ? ['closed', '정원 마감'] : ['open', '모집 중'];
    const link = mapLink(m);
    const isMine = r.me.userid === m.by.userid;
    $app.innerHTML = `
      ${back}
      <article class="card detail bgd">
        <div class="bgd__top"><span class="bgst bgst--${st[0]}">${st[1]}</span><span class="tag t-sky">${bgName(r.board)}</span></div>
        <h1 class="detail__title">${esc(m.title)}</h1>
        <div class="detail__by">${avatar(m.by.name, '', 'md', m.by.userid)}<div><b>${esc(m.by.name)}</b><span>${bgName(r.board)}를 열었어요${m.edited ? ' · 고침' : ''}</span></div></div>
        <ul class="bgd__info">
          <li>${icon('calendar')}<span><b>${esc(bgWhen(m))}</b>${!past ? `<small>${daysLeft(m) === 0 ? '오늘이에요' : `${daysLeft(m)}일 남았어요`}</small>` : ''}</span></li>
          ${m.place ? `<li>${icon('pin')}<span><b>${esc(m.place)}</b>${link ? `<a href="${esc(link)}" target="_blank" rel="noopener" class="link-btn">지도 보기${icon('external')}</a>` : ''}</span></li>` : ''}
          <li>${icon('users')}<span><b>${r.joins.length}${m.cap ? ` / ${m.cap}` : ''}명</b><small>${m.cap ? (full ? '정원이 다 찼어요' : `${m.cap - r.joins.length}자리 남았어요`) : '정원 없음'}</small></span></li>
          ${m.deadline ? `<li>${icon('clock')}<span><b>${esc(m.deadline.slice(5, 10).replace('-', '/'))} ${esc(m.deadline.slice(11))} 마감</b></span></li>` : ''}
        </ul>
        ${m.note ? `<p class="sec__text bgd__note">${esc(m.note)}</p>` : ''}
        <section class="sec"><h2>${icon('users')}함께하는 사람<small>${r.joins.length}명</small></h2>
          <div class="people">${r.joins.map((j) => `<span class="person">${esc(j.name)}${j.userid === m.by.userid ? ' <small>· 연 사람</small>' : ''}</span>`).join('')}</div>
        </section>
        ${m.review || (past && r.isOwner) ? `<section class="sec"><h2>${icon('pen')}후기</h2>
          ${m.review ? `<p class="sec__text">${esc(m.review)}</p>` : '<p class="hint">번개가 끝났어요. 후기를 남겨 보세요.</p>'}
          <div class="btn-row" style="margin-top:10px">
            ${r.isOwner ? `<button type="button" class="btn btn--sm" id="bgReview">${icon('pen')}${m.review ? '후기 고치기' : '후기 쓰기'}</button>` : ''}
            ${m.review ? `<button type="button" class="btn btn--sm" id="bgToLog">${icon('book')}교제록에 넣기</button>` : ''}
          </div></section>` : ''}
        <section class="sec" id="bgComments"></section>
        ${r.isOwner ? `<div class="bgd__owner">
          <button type="button" class="btn btn--ghost btn--sm" id="bgEdit">${icon('pen')}고치기</button>
          ${!past ? `<button type="button" class="btn btn--ghost btn--sm" id="bgClose">${m.closed ? '다시 모집하기' : '마감하기'}</button>` : ''}
          <button type="button" class="btn btn--ghost btn--sm danger-text" id="bgDel">${icon('trash')}지우기</button>
        </div>` : ''}
      </article>
      ${!past ? `<div class="actionbar actionbar--center">
        ${joined
          ? (isMine ? `<span class="hint">내가 연 번개예요</span>` : `<button type="button" class="btn btn--lg btn--joined" id="bgJoin" data-on="">${icon('check')}참여 중 · 취소하기</button>`)
          : `<button type="button" class="btn btn--primary btn--lg" id="bgJoin" data-on="1"${m.closedNow || full ? ' disabled' : ''}>${m.closedNow || full ? '마감됐어요' : '나도 갈래'}</button>`}
      </div>` : ''}`;

    document.getElementById('bgJoin')?.addEventListener('click', async (e) => {
      const b = e.currentTarget;
      const on = !!b.dataset.on;
      if (!on && !(await confirmSheet('참여를 취소할까요?', '취소해도 다시 "나도 갈래"를 누를 수 있어요.', '취소하기', 'danger'))) return;
      b.disabled = true; b.innerHTML = `${spinner}${on ? '참여하는 중' : '취소하는 중'}`;
      const res = await bgApi('bg_join', { id, on });
      if (res.status !== 'ok') toast(errText(res), { tone: 'error' }); else toast(on ? '참여했어요' : '참여를 취소했어요');
      viewMeetup(id);
    });
    document.getElementById('bgEdit')?.addEventListener('click', () => editMeetup(m));
    document.getElementById('bgClose')?.addEventListener('click', async () => {
      const res = await bgApi('bg_close', { id, closed: !m.closed });
      if (res.status !== 'ok') return toast(errText(res), { tone: 'error' });
      toast(m.closed ? '다시 모집해요' : '마감했어요'); viewMeetup(id);
    });
    document.getElementById('bgDel')?.addEventListener('click', async () => {
      if (!(await confirmSheet('번개를 지울까요?', '참여자와 댓글도 함께 지워지고 되돌릴 수 없어요.', '지우기', 'danger'))) return;
      const res = await bgApi('bg_delete', { id });
      if (res.status !== 'ok') return toast(errText(res), { tone: 'error' });
      toast('번개를 지웠어요'); location.hash = '#/meetup';
    });
    document.getElementById('bgReview')?.addEventListener('click', async () => {
      const sh = openSheet({
        title: '후기',
        body: `<textarea class="textarea" id="rvText" aria-label="번개 후기" rows="6" maxlength="2000" placeholder="어땠는지 짧게 남겨 주세요">${esc(m.review || '')}</textarea>`,
        actions: [{ label: '취소', value: null }, { label: '저장', value: 'save', kind: 'primary' }],
      });
      if ((await sh.result) !== 'save') return;
      const res = await bgApi('bg_review', { id, review: sh.el.querySelector('#rvText').value });
      if (res.status !== 'ok') return toast(errText(res), { tone: 'error' });
      toast('후기를 남겼어요'); viewMeetup(id);
    });
    // 후기를 이번 주 교제록 "기타"에 넣기
    document.getElementById('bgToLog')?.addEventListener('click', () => {
      const d = store.get('draft', null) || { date: ymd(new Date()), writer: auth.me?.name || '', people: [], extra: '', verse: '', verseNote: '', share: '', prayers: {}, etc: '' };
      const line = `⚡ ${bgName(r.board)} · ${m.title} (${bgWhen(m)}${m.place ? `, ${m.place}` : ''}) — ${r.joins.length}명\n${m.review}`;
      d.etc = [d.etc || d.bungae || '', line].filter(Boolean).join('\n\n');
      store.set('draft', d);
      toast('교제록 "기타"에 넣었어요');
      location.hash = '#/write';
    });
    drawBgComments(id, r);
  }

  function drawBgComments(id, r) {
    const $c = document.getElementById('bgComments');
    const list = r.comments;
    const draw = () => {
      $c.innerHTML = `<h2>${icon('msg')}댓글<small>${list.length || ''}</small></h2>
        <ul class="cmts">${list.length ? list.map((x) => {
          const mine = x.userid === r.me.userid;
          return `<li class="${x.pending ? 'is-pending' : ''}">${avatar(x.name, '', 'sm', x.userid)}<div class="cmt__body"><div class="cmt__head"><b>${esc(x.name)}</b><time>${x.pending ? '보내는 중' : esc(rel(x.at ? new Date(x.at) : null))}</time>${mine && !x.pending ? `<button type="button" class="cmt__del" data-del="${esc(x.cid)}" aria-label="내 댓글 지우기">${icon('trash')}</button>` : ''}</div><p>${esc(x.text)}</p></div></li>`;
        }).join('') : '<li class="cmt__empty">"저도 갈게요" 처럼 한마디 남겨 보세요</li>'}</ul>
        <form class="cmt-form" id="bgCmtForm">${avatar(r.me.name, '', 'sm', r.me.userid)}
          <div class="cmt-form__box"><textarea name="t" rows="1" maxlength="200" placeholder="댓글 남기기" aria-label="댓글"></textarea>
          <button class="cmt-form__send" type="submit" aria-label="댓글 등록" disabled>${icon('send')}</button></div></form>`;
      const $f = document.getElementById('bgCmtForm');
      const $t = $f.t;
      const $s = $f.querySelector('button');
      const size = () => { if (!$t.value) { $t.style.height = ''; return; } $t.style.height = '0px'; $t.style.height = `${Math.min(Math.max($t.scrollHeight, 34), 120)}px`; };
      $t.addEventListener('input', () => { size(); $s.disabled = !$t.value.trim(); });
      $f.onsubmit = async (e) => {
        e.preventDefault();
        const text = $t.value.trim();
        if (!text) return;
        const temp = { cid: 'tmp', name: r.me.name, userid: r.me.userid, text, pending: true };
        list.push(temp); draw();
        const res = await bgApi('bg_comment', { id, text });
        const i = list.indexOf(temp);
        if (res.status !== 'ok') { list.splice(i, 1); draw(); document.querySelector('#bgCmtForm textarea').value = text; toast(errText(res), { tone: 'error' }); return; }
        list[i] = { ...temp, pending: false, cid: res.result.cid, at: new Date().toISOString() };
        draw();
      };
      $c.querySelectorAll('[data-del]').forEach((b) => {
        b.onclick = async () => {
          if (!(await confirmSheet('댓글을 지울까요?', '지운 댓글은 되돌릴 수 없어요.', '지우기', 'danger'))) return;
          const i = list.findIndex((x) => x.cid === b.dataset.del);
          const [gone] = list.splice(i, 1); draw();
          const res = await bgApi('bg_comment_del', { id, cid: gone.cid });
          if (res.status !== 'ok') { list.splice(i, 0, gone); draw(); toast(errText(res), { tone: 'error' }); }
        };
      });
    };
    draw();
  }

  // 번개 열기 · 고치기
  function editMeetup(m) {
    const tomorrow = ymd(new Date(Date.now() + 86400e3));
    const d = m || { title: '', date: tomorrow, time: '19:00', place: '', placeUrl: '', cap: '', deadline: '', note: '' };
    const sh = openSheet({
      title: `${bgName()} ${m ? '고치기' : '열기'}`,
      body: `<form class="evform" id="bgForm" novalidate>
        <label class="field"><span class="field__label">무엇을 할까요</span><input class="input" name="title" value="${esc(d.title)}" maxlength="60" placeholder="예: 금요일 저녁 마라탕 번개"></label>
        <div class="grid-2">
          <label class="field"><span class="field__label">날짜</span><input class="input" type="date" name="date" value="${esc(d.date)}" min="${m ? '' : ymd(new Date())}"></label>
          <label class="field"><span class="field__label">시간</span><input class="input" type="time" name="time" value="${esc(d.time)}" step="600"></label>
        </div>
        <label class="field"><span class="field__label">장소</span><input class="input" name="place" autocomplete="off" value="${esc(d.place)}" maxlength="60" placeholder="예: 라페스타 마라공방"></label>
        <label class="field"><span class="field__label">장소 링크 <small class="muted">(선택 · 비우면 장소 이름으로 지도 검색)</small></span><input class="input" name="placeUrl" type="url" inputmode="url" autocapitalize="off" spellcheck="false" value="${esc(d.placeUrl)}" placeholder="https://naver.me/…"></label>
        <div class="grid-2">
          <label class="field"><span class="field__label">정원 <small class="muted">(선택)</small></span><input class="input" type="number" name="cap" value="${esc(d.cap || '')}" min="0" max="200" inputmode="numeric" placeholder="제한 없음"></label>
          <label class="field"><span class="field__label">마감 <small class="muted">(선택)</small></span><input class="input" type="datetime-local" name="deadline" value="${esc(d.deadline)}"></label>
        </div>
        <label class="field"><span class="field__label">하고 싶은 말</span><textarea class="textarea" name="note" rows="3" maxlength="1000" placeholder="회비, 준비물, 누구나 환영 등">${esc(d.note)}</textarea></label>
        <p class="inline-error" id="bgErr" role="alert" hidden></p>
      </form>`,
      actions: [{ label: '취소', value: null }, { label: m ? '저장' : `${bgName()} 열기`, value: 'save', kind: 'primary' }],
    });
    const f = sh.el.querySelector('#bgForm');
    f.title.focus();
    const btn = sh.el.querySelector('.btn--primary');
    btn.onclick = async () => {
      const err = sh.el.querySelector('#bgErr');
      const fd = new FormData(f);
      const v = Object.fromEntries(fd.entries());
      const bad = (msg, el) => { err.innerHTML = `${icon('alert')}${msg}`; err.hidden = false; el?.focus(); };
      if (!String(v.title).trim()) return bad('무엇을 할지 적어 주세요', f.title);
      if (!v.date) return bad('날짜를 골라 주세요', f.date);
      if (v.placeUrl && !/^https:\/\//.test(v.placeUrl)) return bad('장소 링크는 https:// 로 시작해야 해요', f.placeUrl);
      if (v.deadline && v.deadline.slice(0, 10) > v.date) return bad('마감은 번개 날짜보다 늦을 수 없어요', f.deadline);
      btn.disabled = true; btn.innerHTML = `${spinner}저장 중`;
      const res = await bgApi('bg_save', { id: m?.id || '', meetup: v });
      if (res.status !== 'ok') { btn.disabled = false; btn.textContent = m ? '저장' : `${bgName()} 열기`; return bad(esc(errText(res))); }
      sh.close();
      toast(m ? '고쳤어요' : `${bgName()}를 열었어요`);
      location.hash = `#/meetup/${encodeURIComponent(res.result.id)}`;
      if (m) viewMeetup(m.id);
    };
  }

  /* ─── 관리자 (Cloudflare 환경 변수 ADMINS 에 아이디가 있는 사람) ─── */
  const isAdmin = () => !!(auth.hash && auth.me?.admin);
  function viewAdminOnly(title = '참석 흐름') {
    $app.innerHTML = pageHead(title) + emptyState({ ic: 'lock', title: '관리자만 볼 수 있어요', desc: '청년회 관리자에게 권한을 받으면 볼 수 있어요' });
  }

  /* ═══ 화면: 성경읽기 (맥체인 읽기표) ═══════════════
   * 1월 1일부터 하루 네 곳 — 1년에 구약 한 번, 신약·시편 두 번.
   * 본문은 토브성경 API(개역한글), 읽음 체크는 계정에 저장(어느 기기에서든 같게) */
  const PLAN = window.MCHEYNE || [];
  const BOOKS = window.BIBLE_BOOKS || [];
  const isLeapYear = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  function planDay(d) { // 0~364 (2월 29일은 2월 28일 범위를 한 번 더)
    const y = d.getFullYear();
    let n = Math.round((new Date(y, d.getMonth(), d.getDate()) - new Date(y, 0, 1)) / 86400e3);
    if (isLeapYear(y) && n >= 59) n -= 1;
    return Math.min(Math.max(n, 0), 364);
  }
  // '19 119:1-24' → { book: 19, ranges: [{ c1, v1, c2, v2 }] }
  function parseRef(s) {
    const [b, spec] = String(s).split(' ');
    const ranges = spec.split(',').map((part) => {
      const [a, z] = part.split('-');
      const [c1, v1] = a.split(':').map(Number);
      let c2 = c1, v2 = v1 || 999;
      if (z) {
        if (z.includes(':')) [c2, v2] = z.split(':').map(Number);
        else if (v1) v2 = Number(z);
        else { c2 = Number(z); v2 = 999; }
      } else if (!v1) v2 = 999;
      return { c1, v1: v1 || 1, c2, v2 };
    });
    return { book: Number(b), ranges };
  }
  function refLabel(s, short = false) {
    const [b, spec] = String(s).split(' ');
    const name = (BOOKS[Number(b)] || [])[short ? 1 : 0] || '';
    return `${name} ${spec.replace(/-/g, '–').replace(/,/g, ', ')}${spec.includes(':') ? '' : Number(b) === 19 ? '편' : '장'}`; // 시편은 '편'
  }
  const passageCache = new Map();
  async function loadPassage(s) {
    if (passageCache.has(s)) return passageCache.get(s);
    const { book, ranges } = parseRef(s);
    const code = (c, v) => `${String(book).padStart(2, '0')}${String(c).padStart(3, '0')}${String(v).padStart(3, '0')}`;
    const parts = await Promise.all(ranges.map((r) => callApi('bible', { bCode: code(r.c1, r.v1), eCode: code(r.c2, r.v2), langCode: 'kor' })));
    const verses = parts.flatMap((r) => (Array.isArray(r) ? r : Array.isArray(r?.result) ? r.result : []));
    if (verses.length) passageCache.set(s, verses);
    return verses;
  }
  /* 읽음 기록 저장: 누르면 기기에 바로 저장 → 0.4초 모았다가 기록 '통째로' 서버에 보냄.
   * (한 칸씩 보내면 빠르게 여러 번 누를 때 서버에서 서로 덮어써 체크가 풀렸음)
   * 서버 것과 기기 것은 '나중에 고친 쪽'을 따름 → 다른 기기에서 읽은 것도 맞춰짐 */
  const markBoxes = {};
  function markBox(name, len, putApi, extra) {
    const key = `${name}:${String(auth.me?.userid || '').toLowerCase()}`; // 계정마다 따로
    if (markBoxes[key]) return markBoxes[key];
    const saved = store.get(key, null);
    const b = { m: String(saved?.m || '').padEnd(len, '0').slice(0, len), t: Number(saved?.t) || 0, dirty: !!saved?.dirty, loaded: false, busy: false, again: false, timer: 0, warned: false, onSaved: null };
    const keep = () => store.set(key, { m: b.m, t: b.t, dirty: b.dirty });
    b.set = (i, on) => {
      b.m = b.m.slice(0, i) + (on ? '1' : '0') + b.m.slice(i + 1);
      b.t = Math.max(Date.now(), b.t + 1); b.dirty = true; keep();
      clearTimeout(b.timer); b.timer = setTimeout(b.flush, 400);
    };
    b.flush = async () => {
      clearTimeout(b.timer);
      if (!b.dirty) return;
      if (b.busy) { b.again = true; return; }
      b.busy = true;
      const sent = b.t;
      const r = await callApi(putApi, { ...extra(), marks: b.m, t: sent });
      b.busy = false;
      if (r.status === 'ok') {
        if (b.t === sent) { b.dirty = false; keep(); }
        b.warned = false;
        b.onSaved?.(r);
      } else if (!b.warned) { b.warned = true; toast(`읽음 기록을 서버에 아직 못 보냈어요(이 기기엔 저장됨). 다음에 다시 보낼게요`, { tone: 'error' }); }
      if (b.again) { b.again = false; b.timer = setTimeout(b.flush, 400); }
    };
    // 서버 기록 받아오기: 서버 쪽이 더 나중에 고친 것일 때만 바꿈
    b.pull = async (getApi, params = {}) => {
      const r = await callApi(getApi, params);
      if (r.status !== 'ok') return r;
      const st = Number(r.t) || 0;
      if (b.dirty && st <= b.t) b.flush(); // 아직 못 보낸 내 체크가 더 최신 → 보내기
      else if (st >= b.t || (!b.t && !b.dirty)) { b.m = String(r.result || '').padEnd(len, '0').slice(0, len); b.t = st; b.dirty = false; keep(); }
      b.loaded = true;
      return r;
    };
    markBoxes[key] = b;
    return b;
  }
  // 앱을 닫거나 다른 앱으로 넘어갈 때 기다리지 않고 바로 보내기
  document.addEventListener('visibilitychange', () => { if (document.hidden) Object.values(markBoxes).forEach((b) => b.flush()); });
  window.addEventListener('pagehide', () => Object.values(markBoxes).forEach((b) => b.flush()));

  // 읽기 설정: 내 시작일(비우면 1월 1일부터 — 교회 모두 같은 진도) · 매일 알림 시각 (계정에 저장)
  const rdCfgKey = () => `rdCfg:${String(auth.me?.userid || '').toLowerCase()}`;
  let rdCfg = { start: '', remind: '' }, rdCfgFor = null;
  function curRdCfg() { // 계정이 바뀌었으면 그 계정 것으로
    if (rdCfgFor !== rdCfgKey()) { rdCfgFor = rdCfgKey(); rdCfg = store.get(rdCfgFor, { start: '', remind: '' }); rdCfg.loaded = false; }
    return rdCfg;
  }
  async function loadRdCfg() {
    curRdCfg();
    const r = await callApi('rd_cfg');
    if (r.status === 'ok' && r.result) { rdCfg = { start: r.result.start || '', remind: String(r.result.remind || '') }; store.set(rdCfgFor, rdCfg); rdCfg.loaded = true; }
    return r;
  }
  const day0 = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dayDiff = (a, b) => Math.round((day0(b) - day0(a)) / 86400e3);
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  // 그 날짜가 어느 읽기표(key)의 몇째 날(0~364)인지. 시작일이 있으면 1년(365일)마다 새 표
  function planAt(d) {
    const st = curRdCfg().start, s = st ? parseDate(st) : null;
    if (!s) { const y = d.getFullYear(); return { key: String(y), day: planDay(d), from: new Date(y, 0, 1), to: new Date(y, 11, 31), title: `${y}년` }; }
    const n = Math.max(0, dayDiff(s, d)); // 시작일 전은 시작일로
    const cycle = Math.floor(n / 365), from = addDays(s, cycle * 365);
    return { key: `s${st.replace(/-/g, '')}c${cycle}`, day: n % 365, from, to: addDays(from, 364), cycle, title: `${cycle ? `${cycle + 1}번째 해 · ` : ''}${from.getFullYear()}.${from.getMonth() + 1}.${from.getDate()} 시작` };
  }
  const isYearKey = (p) => /^\d+$/.test(p.key);
  const dayIn = (p, dt) => (isYearKey(p) ? planDay(dt) : dayDiff(p.from, dt));
  const dateIn = (p, day) => (isYearKey(p) ? addDays(p.from, day + (isLeapYear(p.from.getFullYear()) && day >= 59 ? 1 : 0)) : addDays(p.from, day));

  // 맥체인 읽음 체크: 365일 × 4곳 = '0'/'1' 1460글자 (읽기표마다)
  let rdBox = null, rdToday = 0;
  const rdBoxFor = (key) => markBox(`rd:${key}`, 1460, 'rd_put', () => { const t = planAt(new Date()); return { year: key, date: ymd(new Date()), todayDay: t.key === key ? t.day : -1 }; });
  const useRdKey = (key) => (rdBox = rdBoxFor(key));
  const isMarked = (day, i) => rdBox.m[day * 4 + i] === '1';
  const dayDone = (box, day) => box.m.slice(day * 4, day * 4 + 4) === '1111';
  function streakDays(today) {
    const t = planAt(today), box = rdBoxFor(t.key);
    let day = t.day, n = 0;
    if (!dayDone(box, day)) day -= 1; // 오늘 아직이면 어제부터 셈
    while (day >= 0 && dayDone(box, day)) { n++; day--; }
    return n;
  }
  // 글자 크기 (본문): 네 단계, 기기에 기억
  const BFS = [15, 16.5, 18.5, 21];
  let bfs = store.get('bfs', 1);
  const applyBfs = () => document.documentElement.style.setProperty('--bfs', `${BFS[bfs]}px`);
  applyBfs();
  const bfsCtl = () => `<div class="bfs" role="group" aria-label="글자 크기"><button type="button" data-fs="-1" aria-label="글자 작게"${bfs === 0 ? ' disabled' : ''}>가</button><button type="button" data-fs="1" aria-label="글자 크게"${bfs === BFS.length - 1 ? ' disabled' : ''}>가</button></div>`;
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.bfs [data-fs]');
    if (!b) return;
    bfs = Math.min(BFS.length - 1, Math.max(0, bfs + Number(b.dataset.fs)));
    store.set('bfs', bfs); applyBfs();
    document.querySelectorAll('.bfs').forEach((g) => { g.children[0].disabled = bfs === 0; g.children[1].disabled = bfs === BFS.length - 1; });
  });

  /* ── 말씀 고르기 · 하이라이트 · 카톡 공유 ──
   * 본문에서 절을 누르면 골라지고(여러 절 가능), 아래 막대에서 색칠하기 · 공유 · 복사.
   * 하이라이트는 계정에 저장 (기기에 먼저, 잠깐 뒤 통째로 서버에 — 나중에 고친 쪽을 따름) */
  const HL_NAMES = ['노랑', '분홍', '파랑', '연두'];
  const verseInfo = new Map(); // 'b:c:v' → { b, c, v, text, name }
  const vkey = (v) => `${Number(v.book)}:${Number(v.chapter)}:${Number(v.paragraph)}`;
  const hl = { for: null, map: {}, t: 0, dirty: false, loaded: false, timer: 0, busy: false, again: false };
  const hlKey = () => `hl:${String(auth.me?.userid || '').toLowerCase()}`;
  function hlMap() {
    if (hl.for !== hlKey()) { const s = store.get(hlKey(), null); Object.assign(hl, { for: hlKey(), map: s?.map || {}, t: s?.t || 0, dirty: !!s?.dirty, loaded: false }); }
    return hl.map;
  }
  const hlKeep = () => store.set(hl.for, { map: hl.map, t: hl.t, dirty: hl.dirty });
  async function hlFlush() {
    clearTimeout(hl.timer);
    if (!hl.dirty) return;
    if (hl.busy) { hl.again = true; return; }
    hl.busy = true;
    const sent = hl.t;
    const r = await callApi('rd_hl_put', { map: hl.map, t: sent });
    hl.busy = false;
    if (r.status === 'ok' && hl.t === sent) { hl.dirty = false; hlKeep(); }
    if (hl.again) { hl.again = false; hl.timer = setTimeout(hlFlush, 400); }
  }
  async function hlPull() {
    hlMap();
    const r = await callApi('rd_hl_get');
    if (r.status !== 'ok') return;
    const st = Number(r.t) || 0;
    if (hl.dirty && st <= hl.t) hlFlush();
    else if (st >= hl.t) { hl.map = r.result || {}; hl.t = st; hl.dirty = false; hlKeep(); paintHl(); }
    hl.loaded = true;
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) hlFlush(); });
  // 절 한 줄 (본문 그리는 곳 모두 이걸 씀)
  function verseHtml(v) {
    const k = vkey(v), h = hlMap()[k];
    verseInfo.set(k, { b: Number(v.book), c: Number(v.chapter), v: Number(v.paragraph), text: String(v.sentence || '').trim(), name: v.bookname || BOOKS[Number(v.book)]?.[0] || '' });
    return `<p data-v="${k}" role="button" tabindex="0" aria-pressed="false"${h ? ` class="hl${h[0]}"` : ''}><sup>${esc(v.paragraph)}</sup>${esc(v.sentence)}</p>`;
  }
  function paintHl() {
    const m = hlMap();
    document.querySelectorAll('.btext p[data-v]').forEach((p) => {
      [0, 1, 2, 3].forEach((i) => p.classList.toggle(`hl${i}`, m[p.dataset.v]?.[0] === i));
    });
  }
  // 고른 절 → "요한복음 3:16–17" 같은 이름표와 공유할 글
  function refOf(list) {
    const groups = [];
    for (const x of list) {
      const g = groups[groups.length - 1];
      if (g && g.b === x.b && g.c === x.c) g.vs.push(x); else groups.push({ b: x.b, c: x.c, name: x.name, vs: [x] });
    }
    const runs = (nums) => {
      const out = [];
      for (const n of nums) { const r = out[out.length - 1]; if (r && n === r[1] + 1) r[1] = n; else out.push([n, n]); }
      return out.map(([a, z]) => (a === z ? `${a}` : `${a}–${z}`)).join(', ');
    };
    return { groups, label: groups.map((g, i) => `${i && groups[i - 1].b === g.b ? '' : `${g.name} `}${g.c}:${runs(g.vs.map((x) => x.v))}`).join('; ') };
  }
  function shareText(keys) {
    const list = keys.map((k) => verseInfo.get(k)).filter(Boolean).sort((a, b) => a.b - b.b || a.c - b.c || a.v - b.v);
    const { groups, label } = refOf(list);
    const body = list.length === 1 ? list[0].text : groups.map((g) => g.vs.map((x) => `${x.v} ${x.text}`).join('\n')).join('\n\n');
    return `${body}\n\n(${label})`;
  }
  /* 말씀 이미지 카드: 고른 절을 세로 사진(1080×1350)으로 그려 카톡 등으로 공유하거나 저장 */
  const CARD_THEMES = [
    { key: 'blue', name: '파랑', bg: '#1E4993', text: '#FFFFFF', sub: 'rgba(255,255,255,.72)', ref: '#F9DFEE', line: '#BAC556' },
    { key: 'light', name: '연회색', bg: '#F3F3F3', text: '#16213E', sub: '#5B6478', ref: '#1E4993', line: '#BAC556' },
    { key: 'pink', name: '분홍', bg: '#F9DFEE', text: '#1E2A4A', sub: '#6B5A66', ref: '#1E4993', line: '#1E4993' },
  ];
  let cardTheme = store.get('cardTheme', 'blue');
  let markImg = null;
  const loadMark = () => markImg || (markImg = new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = '/assets/church-mark.png'; }));
  // 한국어 줄 바꿈: 띄어쓰기 단위로, 한 단어가 너무 길면 글자 단위로
  function wrapLines(g, text, maxW) {
    const out = [];
    let line = '';
    for (const word of text.split(/\s+/).filter(Boolean)) {
      const tryLine = line ? `${line} ${word}` : word;
      if (g.measureText(tryLine).width <= maxW) { line = tryLine; continue; }
      if (line) out.push(line);
      if (g.measureText(word).width <= maxW) { line = word; continue; }
      line = '';
      for (const ch of word) { if (g.measureText(line + ch).width > maxW) { out.push(line); line = ch; } else line += ch; }
    }
    if (line) out.push(line);
    return out;
  }
  async function drawVerseCard(keys, themeKey) {
    const th = CARD_THEMES.find((t) => t.key === themeKey) || CARD_THEMES[0];
    const list = keys.map((k) => verseInfo.get(k)).filter(Boolean).sort((a, b) => a.b - b.b || a.c - b.c || a.v - b.v);
    const { label } = refOf(list);
    const W = 1080, H = 1350, PAD = 110;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const FONT = getComputedStyle(document.body).getPropertyValue('--font') || 'sans-serif';
    try { await Promise.all([document.fonts.load(`500 40px ${FONT}`), document.fonts.load(`700 40px ${FONT}`)]); } catch { /* 기본 글꼴로 */ }
    g.fillStyle = th.bg; g.fillRect(0, 0, W, H);
    // 위: 교회 그림 + 이름
    const mark = await loadMark();
    let x = PAD;
    if (mark) { const mh = 54, mw = mark.width * (mh / mark.height); g.drawImage(mark, PAD, PAD - 6, mw, mh); x += mw + 18; }
    g.fillStyle = th.sub; g.font = `600 30px ${FONT}`; g.textBaseline = 'middle';
    g.fillText('일산교회 청년회', x, PAD + 21);
    // 가운데: 말씀 (들어갈 때까지 글자를 줄임)
    const many = list.length > 1;
    const paras = list.map((v) => (many ? `${v.v} ${v.text}` : v.text));
    const top = PAD + 130, bottom = H - PAD - 170, maxW = W - PAD * 2;
    let size = 62, lines = [], lh = 0;
    for (; size >= 28; size -= 2) {
      g.font = `500 ${size}px ${FONT}`;
      lh = size * 1.62;
      lines = [];
      paras.forEach((p, i) => { if (i) lines.push(null); lines.push(...wrapLines(g, p, maxW)); });
      const h = lines.reduce((s, l) => s + (l === null ? lh * 0.5 : lh), 0);
      if (h <= bottom - top) break;
    }
    const totalH = lines.reduce((s, l) => s + (l === null ? lh * 0.5 : lh), 0);
    let cut = false;
    while (lines.length && lines.reduce((s, l) => s + (l === null ? lh * 0.5 : lh), 0) > bottom - top) { lines.pop(); cut = true; }
    if (cut && lines.length) lines[lines.length - 1] = `${String(lines[lines.length - 1]).replace(/.$/, '')}…`;
    let y = top + Math.max(0, (bottom - top - Math.min(totalH, bottom - top)) / 2);
    g.fillStyle = th.text; g.textBaseline = 'top'; g.font = `500 ${size}px ${FONT}`;
    for (const l of lines) { if (l === null) { y += lh * 0.5; continue; } g.fillText(l, PAD, y + (lh - size) / 2); y += lh; }
    // 아래: 짧은 선 + 말씀 위치
    g.fillStyle = th.ref; g.font = `700 44px ${FONT}`; g.textBaseline = 'alphabetic';
    const refLines = wrapLines(g, label, maxW).slice(0, 2);
    g.fillStyle = th.line; g.fillRect(PAD, H - PAD - 70 - (refLines.length - 1) * 54, 64, 6);
    g.fillStyle = th.ref;
    refLines.forEach((l, i) => g.fillText(l, PAD, H - PAD + 10 + (i - refLines.length + 1) * 54));
    return { blob: await new Promise((ok) => c.toBlob(ok, 'image/png')), cut };
  }
  async function openVerseCard(keys) {
    if (keys.length > 12) toast('절이 많으면 글자가 작아져요. 12절 이하가 보기 좋아요');
    const sh = openSheet({
      title: '말씀 이미지', backClose: true,
      body: `<div class="vcard"><div class="vcard__img" id="vcImg"><span class="sk" style="display:block;width:100%;height:100%"></span></div></div>
        <div class="vcard__themes" role="group" aria-label="배경색">${CARD_THEMES.map((t) => `<button type="button" class="chip" data-th="${t.key}" aria-pressed="${t.key === cardTheme}"><i class="vcard__sw" style="background:${t.bg}"></i>${t.name}</button>`).join('')}</div>
        <p class="hint" id="vcHint" hidden>말씀이 길어서 끝부분이 잘렸어요. 절을 조금 줄여 주세요</p>`,
      actions: [{ label: '사진으로 저장', value: 'save' }, { label: '공유하기', value: 'share', kind: 'primary', icon: 'share' }],
    });
    let cur = null, url = '';
    const render = async () => {
      const box = sh.el.querySelector('#vcImg');
      cur = await drawVerseCard(keys, cardTheme);
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(cur.blob);
      box.innerHTML = `<img src="${url}" alt="말씀 이미지 미리보기">`;
      sh.el.querySelector('#vcHint').hidden = !cur.cut;
    };
    sh.el.querySelector('.vcard__themes').onclick = (e) => {
      const b = e.target.closest('[data-th]');
      if (!b) return;
      cardTheme = b.dataset.th; store.set('cardTheme', cardTheme);
      sh.el.querySelectorAll('[data-th]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      render();
    };
    await render();
    const act = await sh.result;
    if (!act || !cur) { if (url) setTimeout(() => URL.revokeObjectURL(url), 1000); return; }
    const name = `말씀_${refOf(keys.map((k) => verseInfo.get(k)).filter(Boolean)).label.replace(/[\s:;,–]+/g, '_')}.png`;
    const file = new File([cur.blob], name, { type: 'image/png' });
    if (act === 'share' && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); clearVsel(); } catch (err) { if (err?.name !== 'AbortError') toast('공유하지 못했어요. 사진으로 저장해서 보내 주세요', { tone: 'error' }); }
    } else {
      const a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      toast(act === 'share' ? '이 기기에선 바로 공유가 안 돼서 사진으로 저장했어요. 카톡에서 사진으로 보내 주세요' : '사진으로 저장했어요');
      clearVsel();
    }
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  // 내 현황: 하이라이트한 말씀 (장마다 묶어 최근 칠한 순으로 30개)
  function hlListHtml() {
    const m = hlMap(), byCh = new Map();
    for (const [k, [col, t]] of Object.entries(m)) {
      const [b, c, v] = k.split(':').map(Number);
      const g = byCh.get(`${b}:${c}`) || { b, c, t: 0, col, vs: [] };
      g.vs.push({ b, c, v, name: BOOKS[b]?.[0] || '' });
      if (t >= g.t) { g.t = t; g.col = col; }
      byCh.set(`${b}:${c}`, g);
    }
    const list = [...byCh.values()].sort((a, z) => z.t - a.t).slice(0, 30);
    return `<section class="card bheat">
      <div class="bheat__head"><h2>하이라이트한 말씀</h2><small>${Object.keys(m).length}절</small></div>
      ${list.length ? `<div class="hllist" id="hlList">${list.map((g) => `<button type="button" class="hlrow" data-go="${g.b}:${g.c}"><i class="vdot hl${g.col}" aria-hidden="true"></i><span>${esc(refOf(g.vs.sort((a, z) => a.v - z.v)).label)}</span>${icon('right')}</button>`).join('')}</div>`
        : '<p class="hint">본문에서 절을 누르면 색칠·공유하거나 단어 뜻을 볼 수 있어요</p>'}
    </section>`;
  }
  const vsel = new Set();
  function vbarEl() {
    let el = document.getElementById('vbar');
    if (!el) {
      el = document.createElement('div');
      el.id = 'vbar'; el.className = 'vbar'; el.hidden = true;
      el.setAttribute('role', 'toolbar'); el.setAttribute('aria-label', '고른 말씀');
      document.body.appendChild(el);
      el.addEventListener('click', onVbar);
    }
    return el;
  }
  function drawVbar() {
    const el = vbarEl();
    [...vsel].forEach((k) => { if (!document.querySelector(`.btext p[data-v="${k}"]`)) vsel.delete(k); }); // 화면에서 사라진 절은 빼기
    if (!vsel.size) { el.hidden = true; document.body.classList.remove('has-vbar'); return; }
    const m = hlMap(), anyHl = [...vsel].some((k) => m[k]);
    const words = [...new Set([...vsel].sort().flatMap((k) => tovTags.get(k) || []))];
    const { label } = refOf([...vsel].map((k) => verseInfo.get(k)).filter(Boolean).sort((a, b) => a.b - b.b || a.c - b.c || a.v - b.v));
    el.innerHTML = `
      <div class="vbar__top"><b>${esc(label)}</b>${words.length ? `<button type="button" class="vbar__dic" data-act="dic">${icon('search')}단어 뜻</button>` : ''}<button type="button" class="vbar__x" data-act="clear" aria-label="고르기 취소">${icon('x')}</button></div>
      <div class="vbar__row">
        <div class="vbar__colors">${HL_NAMES.map((n, i) => `<button type="button" class="vdot hl${i}" data-hl="${i}" aria-label="${n}으로 칠하기"></button>`).join('')}${anyHl ? `<button type="button" class="vdot vdot--off" data-hl="-1" aria-label="하이라이트 지우기">${icon('x')}</button>` : ''}</div>
        <button type="button" class="btn btn--sm" data-act="copy">${icon('copy')}글 복사</button>
        <button type="button" class="btn btn--primary btn--sm" data-act="share">${icon('image')}이미지 공유</button>
      </div>`;
    el.hidden = false; document.body.classList.add('has-vbar');
  }
  function clearVsel() {
    vsel.clear();
    document.querySelectorAll('.btext p.is-sel').forEach((p) => { p.classList.remove('is-sel'); p.setAttribute('aria-pressed', 'false'); });
    drawVbar();
  }
  async function onVbar(e) {
    const c = e.target.closest('[data-hl]'), a = e.target.closest('[data-act]');
    const keys = [...vsel];
    if (c) {
      const i = Number(c.dataset.hl), m = hlMap(), now = Date.now();
      keys.forEach((k) => { if (i < 0) delete m[k]; else m[k] = [i, now]; });
      hl.t = Math.max(now, hl.t + 1); hl.dirty = true; hlKeep();
      clearTimeout(hl.timer); hl.timer = setTimeout(hlFlush, 400);
      paintHl(); clearVsel();
      return;
    }
    if (!a) return;
    if (a.dataset.act === 'clear') return clearVsel();
    if (a.dataset.act === 'share') return openVerseCard(keys);
    if (a.dataset.act === 'dic') return openDic([...new Set(keys.flatMap((k) => tovTags.get(k) || []))]);
    const text = shareText(keys);
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch { /* 아래 안내 */ }
    toast(ok ? '복사했어요. 카톡방에 붙여넣으세요' : '복사하지 못했어요', ok ? {} : { tone: 'error' });
    if (ok) clearVsel();
  }
  document.addEventListener('click', (e) => {
    const p = e.target.closest('.btext p[data-v]');
    if (!p || window.getSelection()?.toString()) return; // 글자를 길게 눌러 고르는 중이면 그대로
    const k = p.dataset.v;
    if (vsel.has(k)) { vsel.delete(k); p.classList.remove('is-sel'); } else { vsel.add(k); p.classList.add('is-sel'); }
    p.setAttribute('aria-pressed', String(vsel.has(k)));
    drawVbar();
  });
  window.addEventListener('hashchange', () => { if (vsel.size) clearVsel(); });
  /* ─── 토브성경 자료: 장 소제목 · 구절 단어(성경사전) · 책 소개 · 이 장 설교 ───
   * 선교회 허락을 받아 교회 안 앱에서만 씀 → 서버(rd_tov)가 로그인한 회원에게만 줌 */
  const tovCache = new Map();
  function tovJson(path) {
    if (!tovCache.has(path)) {
      tovCache.set(path, callApi('rd_tov', { path }).then((r) => (r.status === 'ok' ? r.result : null)).catch(() => null)
        .then((j) => { if (!j) setTimeout(() => tovCache.delete(path), 60000); return j; })); // 못 받았으면 1분 뒤 다시 시도
    }
    return tovCache.get(path);
  }
  const tovBook = async (b) => { const all = await tovJson('books'); return Array.isArray(all) ? all.find((x) => x.book === b) || null : null; };
  const tovChap = async (b, c) => { const bk = await tovJson(`chapters/${String(b).padStart(2, '0')}`); return bk?.chapters?.find?.((x) => x.c === c) || null; };
  const tovTags = new Map(); // '43:3:16' → 그 절의 단어들 (사전에서 찾은 이름으로)
  // 절 단어 → 사전 단어. 1) 같은 단어 2) 영어 이름이 같은 단어 3) 그 단어로 시작하는 단어 · 셋 다 없으면 ''
  const dicWordCache = new Map();
  function dicWord(index, w) {
    if (dicWordCache.has(w)) return dicWordCache.get(w);
    const wl = String(w).toLowerCase();
    let hit = index.find((x) => x.word === w)
      || index.find((x) => x.eng && String(x.eng).toLowerCase() === wl)
      || index.filter((x) => x.word.startsWith(w)).sort((a, b) => a.word.length - b.word.length)[0];
    const r = hit ? hit.word : '';
    dicWordCache.set(w, r);
    return r;
  }
  const safeUrl = (u) => (/^https:\/\//.test(String(u || '')) ? String(u) : '');
  // 본문을 그린 뒤 소제목을 절 위에 끼워 넣고, 절마다 단어를 기억해 둠
  async function tovDecorate($box, b, chs) {
    const index = await tovJson('dic/index');
    for (const c of chs) {
      const ch = await tovChap(b, c);
      if (!ch || !$box.isConnected) continue;
      Object.entries(ch.tags || {}).forEach(([v, raw]) => {
        // 사전에 없는 단어는 단추를 안 보여 줌
        const ws = Array.isArray(raw) && Array.isArray(index) ? [...new Set(raw.map((w) => dicWord(index, w)).filter(Boolean))] : [];
        if (!ws.length) return;
        const k = `${b}:${c}:${Number(v)}`;
        tovTags.set(k, ws);
        // 토브성경처럼 절 바로 아래에 단어 칩 (누르면 뜻)
        const p = $box.querySelector(`p[data-v="${k}"]`);
        if (p && !p.nextElementSibling?.classList.contains('vtags')) p.insertAdjacentHTML('afterend', `<div class="vtags" data-for="${k}">${ws.map((w) => `<button type="button" class="vtag" data-tw="${esc(w)}">${esc(w)}</button>`).join('')}</div>`);
      });
      (ch.headings || []).forEach((h) => {
        const p = $box.querySelector(`p[data-v="${b}:${c}:${Number(h.v)}"]`);
        if (p && !p.previousElementSibling?.classList.contains('bsub')) p.insertAdjacentHTML('beforebegin', `<h5 class="bsub">${esc(h.text)}${Array.isArray(h.refs) && h.refs.length ? ` <small>(${h.refs.map((x) => esc(x.text || "")).filter(Boolean).join(", ")})</small>` : ""}</h5>`);
      });
    }
    if (vsel.size) drawVbar();
  }
  // 본문 아래 단추 줄: 책 소개 · 이 장 설교 · 성경사전
  async function tovExtras($el, b, chs) {
    if (!$el) return;
    $el.innerHTML = `<button type="button" class="chip tovx" data-tov="dic">${icon('search')}성경사전</button>`;
    $el.onclick = (e) => {
      const t = e.target.closest('[data-tov]')?.dataset.tov;
      if (t === 'dic') openDic([]);
      if (t === 'book') tovBook(b).then((bk) => bk && openTovBook(bk));
      if (t === 'sermons') openSermons(b, chs);
    };
    const [bk, ...cs] = await Promise.all([tovBook(b), ...chs.map((c) => tovChap(b, c))]);
    if (!$el.isConnected) return;
    const n = cs.reduce((s, x) => s + (x?.sermons?.length || 0), 0);
    const btns = [];
    if (bk && (bk.guide?.length || bk.lectures?.length)) btns.push(`<button type="button" class="chip tovx" data-tov="book">${icon('bookopen')}책 소개</button>`);
    if (n) btns.push(`<button type="button" class="chip tovx" data-tov="sermons">${icon('play')}이 ${b === 19 ? '편' : '장'} 설교 ${n}</button>`);
    $el.insertAdjacentHTML('afterbegin', btns.join(''));
  }
  const sermonHtml = (s) => {
    const yt = /^[\w-]{6,20}$/.test(String(s.youtube || '')) ? s.youtube : '';
    const url = yt ? `https://youtu.be/${yt}` : safeUrl(s.video) || safeUrl(s.audio);
    const au = safeUrl(s.audio);
    const meta = [s.kind, s.date, s.speaker].filter(Boolean).join(' · ');
    const inner = `${yt ? `<img src="https://img.youtube.com/vi/${yt}/mqdefault.jpg" alt="" loading="lazy">` : `<span class="tsm__ic">${icon('play')}</span>`}<span class="tsm__t"><b>${esc(s.title || s.ref || '말씀')}</b><small>${esc([s.title ? s.ref : '', meta].filter(Boolean).join(' · '))}</small></span>`;
    return `<li class="tsm">${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${inner}</a>` : `<div>${inner}</div>`}${au && au !== url ? `<a class="tsm__au" href="${esc(au)}" target="_blank" rel="noopener">${icon('play')}음성</a>` : ''}</li>`;
  };
  const byDate = (a, b) => String(b.date || '').localeCompare(String(a.date || ''));
  function openTovBook(bk) {
    const guide = (bk.guide || []).map((g) => `<h3 class="tguide__h">${esc(g.title)}</h3><p class="tguide">${esc(g.text)}</p>`).join('');
    const lec = (bk.lectures || []).slice().sort(byDate);
    openSheet({
      title: `${bk.name} 소개`, backClose: true,
      body: `<p class="tbook__meta">${esc([bk.testament, bk.section, bk.chapters ? `${bk.chapters}${bk.book === 19 ? '편' : '장'}` : ''].filter(Boolean).join(' · '))}</p>
        ${guide}${lec.length ? `<h3 class="tguide__h">책 강의</h3><ul class="tsms">${lec.map(sermonHtml).join('')}</ul>` : ''}`,
    });
  }
  async function openSermons(b, chs) {
    const cs = await Promise.all(chs.map((c) => tovChap(b, c)));
    const list = cs.flatMap((x) => x?.sermons || []).sort(byDate);
    openSheet({ title: `${BOOKS[b]?.[0] || ''} ${chs.join('·')}${b === 19 ? '편' : '장'} 설교`, backClose: true, body: `<ul class="tsms">${list.map(sermonHtml).join('')}</ul>` });
  }
  // 성경사전 화면 (창으로 띄울 때도, 성경사전 탭에서도 같은 걸 씀)
  // words: 고른 말씀의 단어들 · start: 바로 열어 볼 단어 · scroller: 뜻을 열 때 맨 위로 올릴 곳
  const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  const CHO_BASE = { ㄲ: 'ㄱ', ㄸ: 'ㄷ', ㅃ: 'ㅂ', ㅆ: 'ㅅ', ㅉ: 'ㅈ' };
  const choOf = (w) => { const c = String(w).charCodeAt(0) - 0xAC00; if (c < 0 || c > 11171) return '기타'; const j = CHO[Math.floor(c / 588)]; return CHO_BASE[j] || j; };
  const CHO_TABS = ['ㄱ', 'ㄴ', 'ㄷ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅅ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
  async function dicUI($root, { words = [], start = '', scroller = () => window } = {}) {
    $root.innerHTML = `<input class="input tdic__q" type="search" placeholder="단어 찾기 (예: 가나, 유월절)" aria-label="단어 찾기" enterkeyhint="search">
      <div class="tdic" aria-live="polite"><span class="sk sk-line"></span></div>`;
    const $q = $root.querySelector('.tdic__q'), $l = $root.querySelector('.tdic');
    const index = await tovJson('dic/index');
    if (!$root.isConnected) return;
    if (!Array.isArray(index)) { $l.innerHTML = `<p class="inline-error">${icon('alert')}사전을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요</p>`; return; }
    const has = new Set(index.map((x) => x.word));
    $q.placeholder = `단어 ${index.length.toLocaleString()}개 중에서 찾기 (예: 가나, 유월절)`;
    let cho = '';
    const sum = new Map();
    index.forEach((x) => { if (x.s && !sum.has(x.word)) sum.set(x.word, x.s); });
    const chips = (ws) => `<div class="tdic__words">${ws.map((w) => `<button type="button" class="chip" data-w="${esc(w)}">${esc(w)}</button>`).join('')}</div>`;
    // 한 줄 요약이 있으면 목록으로 (단어 + 요약)
    const rows = (ws) => (sum.size ? `<ul class="tdic__rows">${ws.map((w) => `<li><button type="button" data-w="${esc(w)}"><b>${esc(w)}</b>${sum.get(w) ? `<span>${esc(sum.get(w))}</span>` : ''}</button></li>`).join('')}</ul>` : chips(ws));
    const choRow = () => `<div class="tdic__cho" role="group" aria-label="첫 글자로 보기">${CHO_TABS.map((c) => `<button type="button" class="chip" data-cho="${c}" aria-pressed="${c === cho}">${c}</button>`).join('')}</div>`;
    const list = () => {
      const q = $q.value.trim();
      if (q) {
        const ql = q.toLowerCase();
        const ws = [...new Set(index.filter((x) => x.word.includes(q) || (x.eng || '').toLowerCase().includes(ql)).map((x) => x.word))]
          .sort((a, b) => (b.startsWith(q) - a.startsWith(q)) || a.length - b.length).slice(0, 80);
        $l.innerHTML = ws.length ? rows(ws) : '<p class="tdic__hint">찾는 단어가 없어요</p>';
        return;
      }
      const mine = words.filter((w) => has.has(w));
      const byCho = cho ? [...new Set(index.map((x) => x.word).filter((w) => choOf(w) === cho))].sort((a, b) => a.localeCompare(b, 'ko')) : [];
      $l.innerHTML = `${mine.length ? `<p class="tdic__hint">고른 말씀에 나오는 단어예요</p>${chips(mine)}<p class="tdic__hint tdic__hint--gap">다른 단어는 위에서 찾거나 첫 글자로 보세요</p>` : ''}
        ${choRow()}${cho ? `<p class="tdic__hint">${cho}로 시작하는 단어 ${byCho.length}개</p>${rows(byCho)}` : mine.length ? '' : '<p class="tdic__hint tdic__guide">ㄱㄴㄷ을 눌러 둘러보거나 단어를 찾아보세요. 성경을 읽을 때 구절 아래 단어를 눌러도 바로 볼 수 있어요.</p>'}`;
    };
    const show = async (w) => {
      const items = index.filter((x) => x.word === w);
      $l.innerHTML = '<span class="sk sk-line"></span><span class="sk sk-line"></span>';
      const texts = await Promise.all(items.map(async (x) => (await tovJson(`dic/${String(Math.floor(x.id / 100)).padStart(3, '0')}`))?.[x.id] || ''));
      if (!$root.isConnected) return;
      $l.innerHTML = `<button type="button" class="back tdic__back" data-back>${icon('left')}${$q.value.trim() ? '찾은 단어' : '단어 목록'}</button>
        ${items.map((x, i) => `<article class="tdic__item"><h3>${esc(x.word)}${x.eng || x.hanja ? ` <small>${esc([x.eng, x.hanja].filter(Boolean).join(' · '))}</small>` : ''}</h3><p>${texts[i] ? esc(texts[i]) : '설명을 불러오지 못했어요'}</p></article>`).join('')}`;
      const s = scroller();
      if (s === window) { const top = $root.getBoundingClientRect().top + window.scrollY - 80; if (window.scrollY > top) window.scrollTo(0, Math.max(0, top)); } else s.scrollTop = 0;
    };
    $l.onclick = (e) => {
      const w = e.target.closest('[data-w]'); if (w) return show(w.dataset.w);
      const c = e.target.closest('[data-cho]'); if (c) { cho = cho === c.dataset.cho ? '' : c.dataset.cho; return list(); }
      if (e.target.closest('[data-back]')) list();
    };
    $q.oninput = list;
    const st = start ? (has.has(start) ? start : dicWord(index, start)) : '';
    if (st) show(st); else list();
  }
  document.addEventListener('click', (e) => {
    const t = e.target.closest('.vtag');
    if (!t) return;
    openDic(tovTags.get(t.parentElement.dataset.for) || [], t.dataset.tw);
  });
  // 성경읽기 > 성경사전 탭
  function viewBibleDic() {
    $app.innerHTML = `${bibleHead('dic')}<section class="tdic-page"><div class="tdic-root"></div></section>`;
    dicUI($app.querySelector('.tdic-root'));
  }
  function openDic(words, start = '') {
    const sh = openSheet({ title: '성경사전', backClose: true, body: '<div class="tdic-root"></div>' });
    dicUI(sh.el.querySelector('.tdic-root'), { words, start, scroller: () => sh.el.querySelector('.sheet') });
  }

  let bibleDate = null;
  // 성경읽기 안의 칸: 맥체인(오늘 범위, 안에 내 현황) · 성경 전체(자유롭게) · 성경사전
  let bibleTab = store.get('bibleTab', 'plan');
  // 위 칸은 셋 (내 현황은 맥체인 안에서 들어감)
  const bibleHead = (tab) => `
      <header class="page-head bhead"><div><h1>성경읽기</h1></div></header>
      <div class="seg seg--full seg--bible" id="bibleTabs" role="group" aria-label="성경읽기 보기">
        ${[['plan', '맥체인'], ['read', '성경 전체'], ['dic', '성경사전']].map(([k, l]) => `<button type="button" data-bt="${k}" aria-pressed="${tab === k || (k === 'plan' && tab === 'stats')}">${l}</button>`).join('')}
      </div>
      ${tab === 'stats' ? `<button type="button" class="back bstats__back" data-bt-go="plan">${icon('left')}맥체인</button>` : ''}`;
  document.addEventListener('click', (e) => {
    const b = e.target.closest('#bibleTabs [data-bt], [data-bt-go]');
    const to = b?.dataset.bt || b?.dataset.btGo;
    if (!b || to === bibleTab) return;
    bibleTab = to; store.set('bibleTab', bibleTab);
    window.scrollTo(0, 0);
    viewBible();
  });
  // 자유롭게 읽은 장: 1189장마다 '0'/'1'
  const CHAPS = window.BIBLE_CHAPTERS || [];
  const chapBase = CHAPS.reduce((acc, n, i) => { acc[i] = i ? acc[i - 1] + (CHAPS[i - 1] || 0) : 0; return acc; }, []); // 책 b의 1장이 몇 번째 칸인지
  const chapIdx = (b, c) => chapBase[b] + c - 1;
  const rf = () => markBox('rf', 1189, 'rf_put', () => ({}));
  const isChapRead = (b, c) => rf().m[chapIdx(b, c)] === '1';
  const loadRf = () => rf().pull('rf_get');
  function setChapRead(b, c, on) { rf().set(chapIdx(b, c), on); return true; }

  // ── 성경 읽기 (자유롭게): 책 → 장 → 본문, 이전·다음 장, 장마다 읽음 체크 ──
  let readPos = store.get('readPos', null); // { b, c } 마지막으로 읽던 곳
  let readPick = null; // 장을 고르는 중인 책
  async function viewBibleRead() {
    if (readPos && !readPick) return viewChapter(readPos.b, readPos.c);
    const bookBtn = (b) => {
      const n = CHAPS[b], done = [...Array(n)].filter((_, c) => isChapRead(b, c + 1)).length;
      return `<button type="button" class="bbook${done === n ? ' is-done' : done ? ' is-some' : ''}" data-book="${b}"><b>${esc(BOOKS[b][0])}</b><small>${done ? `${done}/${n}` : n}${b === 19 ? '편' : '장'}</small></button>`;
    };
    if (readPick) {
      const b = readPick, n = CHAPS[b];
      $app.innerHTML = `${bibleHead('read')}
        <section class="card bpick">
          <div class="bpick__top"><button type="button" class="back" id="bBooks">${icon('left')}책 고르기</button><b>${esc(BOOKS[b][0])}</b></div>
          <div class="bchaps">${[...Array(n)].map((_, i) => `<button type="button" class="bchap${isChapRead(b, i + 1) ? ' is-done' : ''}" data-chap="${i + 1}">${i + 1}</button>`).join('')}</div>
        </section>`;
      document.getElementById('bBooks').onclick = () => { readPick = null; readPos = null; store.set('readPos', null); viewBibleRead(); };
      document.querySelector('.bchaps').onclick = (e) => { const c = e.target.closest('[data-chap]'); if (c) { readPick = null; viewChapter(b, Number(c.dataset.chap)); } };
      return;
    }
    $app.innerHTML = `${bibleHead('read')}
      <section class="card bpick"><h2 class="bpick__h">구약</h2><div class="bbooks">${[...Array(39)].map((_, i) => bookBtn(i + 1)).join('')}</div></section>
      <section class="card bpick"><h2 class="bpick__h">신약</h2><div class="bbooks">${[...Array(27)].map((_, i) => bookBtn(i + 40)).join('')}</div></section>`;
    document.querySelectorAll('.bbooks').forEach((el) => { el.onclick = (e) => { const b = e.target.closest('[data-book]'); if (b) { readPick = Number(b.dataset.book); viewBibleRead(); } }; });
    if (!rf().loaded) loadRf().then(() => { if (bibleTab === 'read' && !readPos && !readPick && location.hash.startsWith('#/bible')) viewBibleRead(); });
  }
  async function viewChapter(b, c) {
    clearVsel();
    readPos = { b, c }; store.set('readPos', readPos);
    const unit = b === 19 ? '편' : '장';
    const hasPrev = b > 1 || c > 1, hasNext = b < 66 || c < CHAPS[b];
    $app.innerHTML = `${bibleHead('read')}
      <section class="card bchapter">
        <div class="bpick__top">
          <button type="button" class="back" id="bAllBooks">${icon('left')}책 고르기</button>
          ${bfsCtl()}
        </div>
        <button type="button" class="bchapter__title" id="bPickBook" aria-label="${esc(BOOKS[b][0])} 다른 ${unit} 고르기"><b>${esc(BOOKS[b][0])} ${c}${unit}</b>${icon('right', 'bchapter__ic')}</button>
        <p class="bhint">절을 누르면 색칠·공유하거나 단어 뜻을 볼 수 있어요</p>
        <div class="btext" id="bChapText"><span class="sk sk-line"></span><span class="sk sk-line"></span><span class="sk sk-line" style="width:70%"></span></div>
        <div class="tovrow" id="bTov"></div>
        <button type="button" class="btn btn--primary bread__done" id="bChapDone">${icon('check')}다 읽었어요</button>
        <div class="bchapter__nav">
          <button type="button" class="btn btn--sm" id="bPrevCh"${hasPrev ? '' : ' disabled'}>${icon('left')}이전 ${unit}</button>
          <button type="button" class="btn btn--sm" id="bNextCh"${hasNext ? '' : ' disabled'}>다음 ${unit}${icon('right')}</button>
        </div>
      </section>`;
    const step = (d) => {
      let nb = b, nc = c + d;
      if (nc < 1) { nb = b - 1; nc = CHAPS[nb]; }
      if (nc > CHAPS[b]) { nb = b + 1; nc = 1; }
      if (nb < 1 || nb > 66) return;
      window.scrollTo(0, 0);
      viewChapter(nb, nc);
    };
    document.getElementById('bPickBook').onclick = () => { readPick = b; viewBibleRead(); };
    document.getElementById('bAllBooks').onclick = () => { readPick = null; readPos = null; store.set('readPos', null); window.scrollTo(0, 0); viewBibleRead(); };
    document.getElementById('bPrevCh').onclick = () => step(-1);
    document.getElementById('bNextCh').onclick = () => step(1);
    const $done = document.getElementById('bChapDone'), $next = document.getElementById('bNextCh');
    // 읽음으로 바꿔도 저절로 넘어가지 않음 → '다음 장' 버튼이 눈에 띄게
    const paintDone = () => {
      const r = isChapRead(b, c);
      $done.className = `btn ${r ? 'bread__done is-read' : 'btn--primary bread__done'}`;
      $done.innerHTML = `${icon('check')}${r ? '읽었어요 · 다시 누르면 취소' : '다 읽었어요'}`;
      $next.className = `btn btn--sm${r && hasNext ? ' btn--primary' : ''}`;
    };
    paintDone();
    $done.onclick = () => { setChapRead(b, c, !isChapRead(b, c)); paintDone(); };
    if (!rf().loaded) loadRf().then(() => { if (readPos?.b === b && readPos?.c === c && document.getElementById('bChapDone')) paintDone(); });
    const verses = await loadPassage(`${b} ${c}`);
    const $t = document.getElementById('bChapText');
    if (!$t || readPos?.b !== b || readPos?.c !== c) return;
    $t.innerHTML = verses.length ? verses.map(verseHtml).join('')
      : `<p class="inline-error">${icon('alert')}본문을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요</p>`;
    if (verses.length) { tovDecorate($t, b, [c]); tovExtras(document.getElementById('bTov'), b, [c]); }
  }

  // ── 내 현황: 맥체인 1년 달력 표(지난해도) + 성경 66권 통독 진도 ──
  let statsBack = 0, statsTok = 0; // 0 = 지금 읽기표, 1 = 그 전 …
  async function viewBibleStats() {
    const tok = ++statsTok;
    const today = new Date();
    const now = planAt(today);
    // 보고 있는 읽기표: 1월 1일 방식이면 연도, 시작일 방식이면 1년(365일) 단위
    const p = statsBack ? planAt(isYearKey(now) ? new Date(today.getFullYear() - statsBack, 0, 1) : addDays(now.from, -365 * statsBack)) : now;
    const canBack = isYearKey(now) ? today.getFullYear() - statsBack > 2024 : (now.cycle || 0) - statsBack > 0;
    const box = rdBoxFor(p.key);
    const draw = () => {
      const total = (box.m.match(/1/g) || []).length;
      const fullDays = [...Array(365)].filter((_, d) => dayDone(box, d)).length;
      const chapRead = (rf().m.match(/1/g) || []).length;
      // 달력: 읽기표 기간에 걸친 달마다 (기간 밖 날은 빈칸)
      const months = [];
      for (let mm = new Date(p.from.getFullYear(), p.from.getMonth(), 1); mm <= p.to; mm = new Date(mm.getFullYear(), mm.getMonth() + 1, 1)) {
        const days = new Date(mm.getFullYear(), mm.getMonth() + 1, 0).getDate();
        const cells = [...Array(mm.getDay())].map(() => '<span></span>');
        for (let dd = 1; dd <= days; dd++) {
          const dt = new Date(mm.getFullYear(), mm.getMonth(), dd);
          if (dt < p.from || dt > p.to) { cells.push('<span></span>'); continue; }
          const pd = dayIn(p, dt);
          const n = (box.m.slice(pd * 4, pd * 4 + 4).match(/1/g) || []).length;
          cells.push(`<button type="button" class="hcell l${n}${dt > today ? ' is-fut' : ''}${ymd(dt) === ymd(today) ? ' is-today' : ''}" data-day="${ymd(dt)}" title="${mm.getMonth() + 1}월 ${dd}일 · ${n}/4" aria-label="${mm.getMonth() + 1}월 ${dd}일 ${n}곳 읽음"></button>`);
        }
        months.push(`<div class="hmonth"><b>${mm.getFullYear() !== p.from.getFullYear() || !isYearKey(p) ? `${String(mm.getFullYear()).slice(2)}.` : ''}${mm.getMonth() + 1}월</b><div class="hgrid">${cells.join('')}</div></div>`);
      }
      const group = (name, from, to) => {
        const books = [...Array(to - from + 1)].map((_, i) => from + i);
        const all = books.reduce((s, b) => s + CHAPS[b], 0);
        const got = books.reduce((s, b) => s + [...Array(CHAPS[b])].filter((_, c) => isChapRead(b, c + 1)).length, 0);
        return `<details class="bgroup"${store.get(`bgrp:${name}`, false) ? ' open' : ''} data-g="${name}">
          <summary><span>${name}</span><span class="bbar"><i style="width:${Math.round((got / all) * 100)}%"></i></span><small>${got}/${all}</small>${icon('right', 'bgroup__ic')}</summary>
          <div class="bprog">${books.map((b) => {
            const n = CHAPS[b], done = [...Array(n)].filter((_, c) => isChapRead(b, c + 1)).length;
            return `<button type="button" class="bprog__row" data-book="${b}"><span>${esc(BOOKS[b][0])}</span><span class="bbar"><i style="width:${Math.round((done / n) * 100)}%"></i></span><small>${done}/${n}</small></button>`;
          }).join('')}</div>
        </details>`;
      };
      $app.innerHTML = `${bibleHead('stats')}
        <section class="card bstats">
          <div class="bstat"><b>${streakDays(today)}일</b><small>연속으로 다 읽음</small></div>
          <div class="bstat"><b>${fullDays}일</b><small>네 곳을 다 읽은 날${statsBack ? ' (그 해)' : ''}</small></div>
          <div class="bstat"><b>${chapRead}장</b><small>자유롭게 읽은 장</small></div>
        </section>
        <section class="card bheat">
          <div class="bheat__nav">
            <button type="button" class="icon-btn" id="hPrev" aria-label="이전 읽기표"${canBack ? '' : ' disabled'}>${icon('left')}</button>
            <div class="bheat__title"><b>${esc(p.title)} 맥체인</b><small>${total} / 1460곳 · ${Math.round((total / 1460) * 100)}%</small></div>
            <button type="button" class="icon-btn" id="hNext" aria-label="다음 읽기표"${statsBack ? '' : ' disabled'}>${icon('right')}</button>
          </div>
          <div class="hlegend"><small>적게</small>${[0, 1, 2, 3, 4].map((n) => `<i class="hcell l${n}"></i>`).join('')}<small>네 곳 다</small></div>
          <div class="hmonths" id="hmonths">${months.join('')}</div>
          <p class="hint">날짜를 누르면 그날 읽기 범위로 가요</p>
        </section>
        <section class="card bheat">
          <div class="bheat__head"><h2>성경 통독 (자유롭게 읽기)</h2><small>${chapRead} / 1189장 · ${Math.round((chapRead / 1189) * 100)}%</small></div>
          ${group('구약', 1, 39)}${group('신약', 40, 66)}
        </section>
        ${hlListHtml()}`;
      document.getElementById('hPrev').onclick = () => { statsBack++; viewBibleStats(); };
      document.getElementById('hNext').onclick = () => { statsBack = Math.max(0, statsBack - 1); viewBibleStats(); };
      document.getElementById('hmonths').onclick = (e) => {
        const c = e.target.closest('[data-day]');
        if (!c) return;
        const dt = parseDate(c.dataset.day);
        bibleDate = ymd(dt) === ymd(today) ? null : dt;
        bibleTab = 'plan'; store.set('bibleTab', 'plan'); window.scrollTo(0, 0); viewBible();
      };
      document.querySelectorAll('.bgroup').forEach((g) => { g.ontoggle = () => store.set(`bgrp:${g.dataset.g}`, g.open); });
      document.getElementById('hlList')?.addEventListener('click', (e) => {
        const r = e.target.closest('[data-go]');
        if (!r) return;
        const [b, c] = r.dataset.go.split(':').map(Number);
        readPick = null; readPos = { b, c }; store.set('readPos', readPos);
        bibleTab = 'read'; store.set('bibleTab', 'read'); window.scrollTo(0, 0); viewBible();
      });
      document.querySelectorAll('.bprog').forEach((el) => { el.onclick = (e) => {
        const r = e.target.closest('[data-book]');
        if (!r) return;
        readPick = Number(r.dataset.book); readPos = null; store.set('readPos', null);
        bibleTab = 'read'; store.set('bibleTab', 'read'); window.scrollTo(0, 0); viewBible();
      }; });
    };
    draw();
    const key = p.key;
    await Promise.all([box.pull('rd_get', { year: key, date: ymd(today) }), loadRf(), hlPull(), key !== now.key ? rdBoxFor(now.key).pull('rd_get', { year: now.key, date: ymd(today) }) : null]);
    if (bibleTab === "stats" && location.hash.startsWith("#/bible") && document.getElementById("hmonths") && tok === statsTok) draw();
  }

  async function viewBible() {
    clearVsel();
    if (!hl.loaded || hl.for !== hlKey()) hlPull();
    if (bibleTab === 'read') return viewBibleRead();
    if (bibleTab === 'stats') return viewBibleStats();
    if (bibleTab === 'dic') return viewBibleDic();
    const today = new Date();
    curRdCfg();
    const st = rdCfg.start ? parseDate(rdCfg.start) : null;
    if (bibleDate && st && bibleDate < st) bibleDate = ymd(st) === ymd(today) ? null : st; // 시작일 전으로는 안 감
    const d = bibleDate || today;
    const p = planAt(d), day = p.day, isToday = ymd(d) === ymd(today);
    const tp = planAt(today), isNowTable = p.key === tp.key;
    useRdKey(p.key);
    const refs = PLAN[day] || [];
    const atStart = !!st && ymd(d) === ymd(st);
    // 못 읽은 날: 지금 읽기표에서 오늘 전까지 네 곳을 다 못 채운 날
    const missedDays = () => (isNowTable ? [...Array(tp.day)].map((_, i) => i).filter((i) => !dayDone(rdBox, i)) : []);
    const remindOpts = ['', ...Array.from({ length: 18 }, (_, i) => String(i + 6))];
    const hourLabel = (h) => (h ? `${Number(h) < 12 ? '오전' : '오후'} ${Number(h) % 12 || 12}시` : '끄기');
    const readItem = (s, i) => `<li class="bread${isMarked(day, i) ? ' is-done' : ''}" data-i="${i}">
        <div class="bread__row">
          <button type="button" class="bread__check" data-check="${i}" aria-pressed="${isMarked(day, i)}" aria-label="${esc(refLabel(s))} 읽음">${icon('check')}</button>
          <button type="button" class="bread__head" data-open="${i}"><b>${esc(refLabel(s))}</b>${icon('right', 'bread__ic')}</button>
        </div>
      </li>`;
    $app.innerHTML = `
      ${bibleHead('plan')}
      <section class="card bmem" id="bmem" hidden></section>
      <section class="card bday">
        <div class="bday__nav">
          <button type="button" class="icon-btn" id="bPrev" aria-label="전날"${atStart ? ' disabled' : ''}>${icon('left')}</button>
          <div class="bday__title"><b>${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEK[d.getDay()]})</b><small>${isToday ? '오늘 · ' : ''}맥체인 ${day + 1}일째</small></div>
          <button type="button" class="icon-btn" id="bNext" aria-label="다음날">${icon('right')}</button>
        </div>
        <div class="bday__prog"><span id="bCount"></span><span class="bbar"><i id="bBar"></i></span>${bfsCtl()}</div>
        <ul class="breads" id="breads">${refs.map(readItem).join('')}</ul>
        <div class="bday__back" id="bJump"></div>
      </section>
      <section class="card bstats" id="bstats"></section>
      <section class="card bset">
        <div class="bset__row">
          <span><b>시작일</b><small>${st ? `${dotDate(st)}부터 1일째로 세요` : '1월 1일부터 · 교회 모두 같은 진도'}</small></span>
          <button type="button" class="btn btn--sm" id="bStart">바꾸기</button>
        </div>
        <div class="bset__row">
          <label for="bRemind"><b>매일 알림</b><small>그날 분량을 다 못 읽었을 때만 알려 줘요</small></label>
          <select class="select select--sm" id="bRemind">${remindOpts.map((h) => `<option value="${h}"${h === String(rdCfg.remind || '') ? ' selected' : ''}>${hourLabel(h)}</option>`).join('')}</select>
        </div>
      </section>`;
    const paint = () => {
      const done = [0, 1, 2, 3].filter((i) => isMarked(day, i)).length;
      document.querySelectorAll('#breads .bread').forEach((li) => {
        const i = Number(li.dataset.i);
        li.classList.toggle('is-done', isMarked(day, i));
        li.querySelector('[data-check]').setAttribute('aria-pressed', String(isMarked(day, i)));
      });
      const $c = document.getElementById('bCount');
      if (!$c) return;
      $c.textContent = done === 4 ? (isToday ? '오늘 분량을 다 읽었어요' : '이날 분량을 다 읽었어요') : `${done} / 4곳 읽음`;
      document.getElementById('bBar').style.width = `${done * 25}%`;
      const total = (rdBox.m.match(/1/g) || []).length;
      const streak = streakDays(today);
      document.getElementById('bstats').innerHTML = `
        <div class="bstat"><b>${streak}일</b><small>연속으로 다 읽음</small></div>
        <div class="bstat"><b>${Math.round((total / 1460) * 100)}%</b><small>${isYearKey(p) ? '올해' : '이 읽기표'} 읽은 곳 ${total} / 1460</small></div>
        <div class="bstat"><b>${rdToday}명</b><small>오늘 청년회에서 다 읽은 사람</small></div>
        <button type="button" class="bstats__more" data-bt-go="stats">내 현황 보기${icon('right')}</button>`;
      // 못 읽은 날로 바로 가기 (보고 있는 날보다 앞의 가장 가까운 날)
      const missed = missedDays();
      const prevMiss = [...missed].reverse().find((i) => i < day) ?? (isToday ? missed[missed.length - 1] : undefined);
      document.getElementById('bJump').innerHTML = [
        prevMiss != null ? `<button type="button" class="link-btn" data-jump="${prevMiss}">못 읽은 날 ${missed.length}일 · ${(() => { const x = dateIn(tp, prevMiss); return `${x.getMonth() + 1}월 ${x.getDate()}일`; })()}로 가기</button>` : '',
        isToday ? '' : '<button type="button" class="link-btn" id="bToday">오늘 읽기로</button>',
        !st && missed.length > 30 ? '<button type="button" class="link-btn" id="bStartHint">중간에 시작했다면 시작일 바꾸기</button>' : '',
      ].join('');
    };
    paint();
    document.getElementById('bJump').addEventListener('click', (e) => {
      const j = e.target.closest('[data-jump]');
      if (e.target.closest('#bToday')) { bibleDate = null; viewBible(); return; }
      if (e.target.closest('#bStartHint')) { pickStart(); return; }
      if (!j) return;
      const nd = dateIn(tp, Number(j.dataset.jump));
      bibleDate = ymd(nd) === ymd(today) ? null : nd; window.scrollTo(0, 0); viewBible();
    });
    const key = p.key;
    rdBox.pull('rd_get', { year: key, date: ymd(today) }).then((r) => {
      if (r.status !== 'ok' || rdBox !== rdBoxFor(key)) return;
      rdToday = r.doneToday || 0;
      if (document.getElementById('breads')) paint();
    });
    if (!isNowTable) rdBoxFor(tp.key).pull('rd_get', { year: tp.key, date: ymd(today) }).then(() => { if (document.getElementById('breads')) paint(); });
    // 설정을 다른 기기에서 바꿨으면 맞추기
    if (!rdCfg.loaded) loadRdCfg().then((r) => { if (r.status === 'ok' && (rdCfg.start || '') !== (st ? ymd(st) : '') && bibleTab === 'plan' && document.getElementById('breads')) viewBible(); else { const s = document.getElementById('bRemind'); if (s) s.value = String(rdCfg.remind || ''); } });
    document.getElementById('bStart').onclick = () => pickStart();
    document.getElementById('bRemind').onchange = async (e) => {
      const sel = e.target, h = sel.value, was = String(rdCfg.remind || '');
      if (h) {
        const stt = await pushState();
        if (stt !== 'on') {
          toast('알림을 받으려면 먼저 휴대폰 알림을 켜 주세요');
          const ok = await pushOn();
          if (!ok) { sel.value = was; return; }
        }
      }
      sel.disabled = true;
      const r = await callApi('rd_cfg_set', { remind: h });
      sel.disabled = false;
      if (r.status !== 'ok') { sel.value = was; toast(`저장하지 못했어요: ${errText(r)}`, { tone: 'error' }); return; }
      rdCfg = { ...rdCfg, remind: h }; store.set(rdCfgKey(), rdCfg);
      toast(h ? `매일 ${hourLabel(h)}에 알려 드릴게요 (다 읽은 날은 안 와요)` : '매일 알림을 껐어요');
    };
    // 이번 주 암송 (우리 교회 진도 · 듣기)
    callApi('memory', { chId: String(C.board.chId), lang: 'kor' }).then((m) => {
      const $m = document.getElementById('bmem');
      if (!$m || m.status !== 'ok' || !m.this) return;
      const t = m.this;
      $m.hidden = false;
      $m.innerHTML = `<div class="bmem__top"><span class="tag t-blue">이번 주 암송</span>${t.category?.name ? `<small>${esc(t.category.name)}</small>` : ''}</div>
        <p class="bmem__text">${esc(t.text || '')}</p>
        <div class="bmem__foot"><b>${esc(t.label || '')}</b>${t.audio?.url || t.audio?.default ? `<button type="button" class="btn btn--sm" id="bPlay">${icon('play')}듣기</button>` : ''}</div>`;
      let audio = null;
      document.getElementById('bPlay')?.addEventListener('click', (e) => {
        const b = e.currentTarget;
        if (!audio) { audio = new Audio(t.audio.url || t.audio.default); audio.onended = () => { b.innerHTML = `${icon('play')}듣기`; }; audio.onerror = () => { if (audio.src !== t.audio.default && t.audio.default) audio.src = t.audio.default; }; }
        if (audio.paused) { audio.play().catch(() => toast('듣기를 시작하지 못했어요', { tone: 'error' })); b.innerHTML = `${icon('pause')}멈춤`; } else { audio.pause(); b.innerHTML = `${icon('play')}듣기`; }
      });
    });
    const box = rdBox;
    box.onSaved = (r) => { if (r.doneToday != null) rdToday = r.doneToday; if (rdBox === box && document.getElementById('breads')) paint(); };
    const setMark = (i, on) => {
      box.set(day * 4 + i, on); // 기기에 바로 저장, 서버엔 잠깐 뒤 통째로
      paint();
      if (on && [0, 1, 2, 3].every((j) => isMarked(day, j))) toast(isToday ? '오늘 분량을 다 읽었어요. 수고했어요' : '이날 분량을 다 읽었어요');
    };
    // 읽을 곳을 누르면 성경 전체처럼 따로 읽기 화면으로 (펼치기 대신)
    const openRead = async (i) => {
      clearVsel();
      window.scrollTo(0, 0);
      const s = refs[i];
      const prevI = i > 0 ? i - 1 : null, nextI = i < refs.length - 1 ? i + 1 : null;
      $app.innerHTML = `${bibleHead('plan')}
        <section class="card bchapter">
          <div class="bpick__top">
            <button type="button" class="back" id="bPlanBack">${icon('left')}${d.getMonth() + 1}월 ${d.getDate()}일 맥체인</button>
            ${bfsCtl()}
          </div>
          <div class="bchapter__title"><b>${esc(refLabel(s))}</b><small class="muted">${i + 1} / ${refs.length}</small></div>
          <p class="bhint">절을 누르면 색칠·공유하거나 단어 뜻을 볼 수 있어요</p>
          <div class="btext" id="bPlanText"><span class="sk sk-line"></span><span class="sk sk-line"></span><span class="sk sk-line" style="width:70%"></span></div>
          <div class="tovrow" id="bPlanTov"></div>
          <button type="button" class="btn btn--primary bread__done" id="bPlanDone">${icon('check')}다 읽었어요</button>
          <div class="bchapter__nav">
            <button type="button" class="btn btn--sm" id="bPlanPrev"${prevI == null ? ' disabled' : ''}>${icon('left')}이전 곳</button>
            <button type="button" class="btn btn--sm" id="bPlanNext"${nextI == null ? ' disabled' : ''}>다음 곳${icon('right')}</button>
          </div>
        </section>`;
      const $done = document.getElementById('bPlanDone'), $next = document.getElementById('bPlanNext');
      const paintDone = () => {
        const r = isMarked(day, i);
        $done.className = `btn ${r ? 'bread__done is-read' : 'btn--primary bread__done'}`;
        $done.innerHTML = `${icon('check')}${r ? '읽었어요 · 다시 누르면 취소' : '다 읽었어요'}`;
        $next.className = `btn btn--sm${r && nextI != null ? ' btn--primary' : ''}`;
      };
      paintDone();
      $done.onclick = () => { setMark(i, !isMarked(day, i)); paintDone(); };
      document.getElementById('bPlanBack').onclick = () => { window.scrollTo(0, 0); viewBible(); };
      document.getElementById('bPlanPrev').onclick = () => prevI != null && openRead(prevI);
      $next.onclick = () => nextI != null && openRead(nextI);
      const verses = await loadPassage(s);
      const $t = document.getElementById('bPlanText');
      if (!$t || refs[i] !== s || document.getElementById('bPlanDone') !== $done) return;
      if (!verses.length) { $t.innerHTML = `<p class="inline-error">${icon('alert')}본문을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요</p>`; return; }
      let lastCh = 0;
      const multi = new Set(verses.map((v) => `${v.book}:${v.chapter}`)).size > 1;
      const tb = Number(verses[0].book), tcs = [...new Set(verses.filter((v) => Number(v.book) === tb).map((v) => Number(v.chapter)))];
      $t.innerHTML = verses.map((v) => {
        const ch = `${v.book}:${v.chapter}`;
        const h = multi && ch !== lastCh ? `<h4>${esc(v.bookname || '')} ${esc(v.chapter)}${Number(v.book) === 19 ? '편' : '장'}</h4>` : '';
        lastCh = ch;
        return `${h}${verseHtml(v)}`;
      }).join('');
      tovDecorate($t, tb, tcs); tovExtras(document.getElementById('bPlanTov'), tb, tcs);
    };
    document.getElementById('breads').addEventListener('click', (e) => {
      const c = e.target.closest('[data-check]'), o = e.target.closest('[data-open]');
      if (c) { const i = Number(c.dataset.check); setMark(i, !isMarked(day, i)); return; }
      if (o) openRead(Number(o.dataset.open));
    });
    const go = (n) => { const nd = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); bibleDate = ymd(nd) === ymd(today) ? null : nd; viewBible(); };
    document.getElementById('bPrev').onclick = () => go(-1);
    document.getElementById('bNext').onclick = () => go(1);
  }
  // 시작일 바꾸기: 1월 1일부터(교회 진도) · 오늘부터 · 날짜 고르기. 예전 체크는 그 읽기표에 그대로 남음
  async function pickStart() {
    const today = ymd(new Date()), cur = rdCfg.start || '';
    const sh = openSheet({
      title: '맥체인 시작일',
      body: `<div class="radios" id="stOpts">
          <label class="radio"><input type="radio" name="st" value=""${cur ? '' : ' checked'}><span><b>1월 1일부터</b><small>교회 모두 같은 날 같은 범위를 읽어요</small></span></label>
          <label class="radio"><input type="radio" name="st" value="${today}"${cur === today ? ' checked' : ''}><span><b>오늘부터 1일째</b><small>오늘 맥체인 1일째 범위부터 시작해요</small></span></label>
          <label class="radio"><input type="radio" name="st" value="pick"${cur && cur !== today ? ' checked' : ''}><span><b>날짜 고르기</b><input class="input input--sm" type="date" id="stDate" max="${today}" value="${cur && cur !== today ? cur : ''}"></span></label>
        </div>
        <p class="hint">바꿔도 지금까지 체크한 기록은 지워지지 않아요. 다시 돌아오면 그대로 있어요</p>`,
      actions: [{ label: '취소', value: false }, { label: '저장', value: true, kind: 'primary' }],
    });
    const $date = sh.el.querySelector('#stDate');
    $date.addEventListener('input', () => { sh.el.querySelector('input[value="pick"]').checked = true; });
    if (!(await sh.result)) return;
    let v = sh.el.querySelector('input[name="st"]:checked')?.value || '';
    if (v === 'pick') v = $date.value;
    if (v === 'pick' || (v && v > today)) { toast('날짜를 골라 주세요 (오늘이나 그 전)', { tone: 'error' }); return; }
    if (v === cur) return;
    const r = await callApi('rd_cfg_set', { start: v });
    if (r.status !== 'ok') { toast(`저장하지 못했어요: ${errText(r)}`, { tone: 'error' }); return; }
    rdCfg = { ...rdCfg, start: v, loaded: true }; store.set(rdCfgKey(), rdCfg);
    bibleDate = null; statsBack = 0;
    toast(v ? `${v.slice(5).replace('-', '월 ')}일부터 1일째로 셀게요` : '1월 1일부터 교회 진도로 읽어요');
    viewBible();
  }

  /* ═══ 화면: 앨범 (교회 사이트 청년회 앨범 게시판) ═══════════
   * 목록은 use_kind=3, 사진 목록(files)은 use_kind=1 상세에서만 옴.
   * 앨범 글은 대개 세로로 긴 포토스토리 한 장 → 목록엔 작은 그림(sum_), 상세에선 원본.
   */
  const ALBUMS = C.albums || [];
  const albumState = {}; // 게시판 → { items, page, done }
  let albumTab = ALBUMS[0]?.boardId;
  const thumbOf = (u) => String(u || '').replace(/\/([^/]+)$/, '/sum_$1');
  const albumDate = (s) => { const d = s ? new Date(String(s).replace(' ', 'T')) : null; return d && !isNaN(d) ? d : null; };
  const albumItem = (x) => ({
    id: String(x.postUid || x.uid), board: String(x.position || albumTab), title: String(x.subject || '').trim(),
    date: albumDate(x.created), cover: x.filepath || '', hits: Number(x.hit) || 0, comments: Number(x.total_comment) || 0, likes: Number(x.total_good) || 0,
  });
  async function loadAlbums(board, more) {
    const s = albumState[board] || (albumState[board] = { items: [], page: 0, done: false });
    if (s.items.length && !more) return s;
    const r = await callApi('board_post', { chId: C.board.chId, flag: 1, use_kind: 3, boardId: board, page: s.page + 1, limit: 24 });
    if (r.status === 'not') { s.done = true; return s; }
    if (r.status !== 'ok' || !Array.isArray(r.result)) { s.error = errText(r); return s; }
    s.error = '';
    s.page += 1;
    const seen = new Set(s.items.map((x) => x.id));
    r.result.map(albumItem).forEach((x) => { if (!seen.has(x.id)) s.items.push(x); });
    if (r.result.length < 24) s.done = true;
    return s;
  }
  // 새 앨범 표시: 지난번 앨범 탭을 본 뒤에 올라온 글 (처음 쓰는 기기에선 표시 안 함)
  const albumSeenPrev = store.get('albumSeenAt', 0);
  if (!albumSeenPrev) store.set('albumSeenAt', Date.now()); // 처음 쓰는 기기: 지금부터 올라오는 걸 새 글로
  let albumViewed = false;
  const isNewAlbum = (a) => albumSeenPrev && a.date && a.date.getTime() > albumSeenPrev;
  let albumChecked = false;
  async function checkNewAlbums() {
    if (albumChecked || !ALBUMS.length) return;
    albumChecked = true;
    const all = await Promise.all(ALBUMS.map((b) => loadAlbums(b.boardId)));
    if (albumViewed) return; // 그사이 앨범 탭을 봤으면 끝
    state.albumNew = all.flatMap((s) => s.items).filter(isNewAlbum).length;
    if (state.albumNew && auth.hash) renderChrome(chromeTab);
  }
  const albumCard = (a) => `<a class="alb" href="#/album/${encodeURIComponent(a.id)}">
      <span class="alb__pic">${a.cover ? `<img src="${esc(thumbOf(a.cover))}" alt="" loading="lazy" decoding="async" onload="this.classList.add('loaded')" onerror="this.remove()">` : ''}${isNewAlbum(a) ? '<span class="tag tag--new alb__new">새 글</span>' : ''}</span>
      <span class="alb__txt"><b>${esc(a.title)}</b><small>${a.date ? `${a.date.getFullYear()}. ${a.date.getMonth() + 1}. ${a.date.getDate()}.` : ''}${a.likes ? ` · ${icon('thumb')}${a.likes}` : ''}${a.comments ? ` · ${icon('msg')}${a.comments}` : ''}</small></span>
    </a>`;
  async function viewAlbums() {
    if (!ALBUMS.length) { $app.innerHTML = pageHead('앨범') + emptyState({ ic: 'image', title: '연결된 앨범이 없어요' }); return; }
    $app.innerHTML = `
      ${pageHead('앨범', '포토스토리와 행사 사진을 모아 봐요')}
      ${ALBUMS.length > 1 ? `<div class="seg seg--full" id="albTabs" role="group" aria-label="앨범 고르기">${ALBUMS.map((b) => `<button type="button" data-b="${esc(b.boardId)}" aria-pressed="${String(b.boardId) === String(albumTab)}">${esc(b.name)}</button>`).join('')}</div>` : ''}
      <div id="albList"><div class="albs">${Array.from({ length: 6 }, () => '<span class="alb alb--sk"><span class="alb__pic sk"></span><span class="sk sk-line"></span></span>').join('')}</div></div>`;
    document.getElementById('albTabs')?.addEventListener('click', (e) => { const b = e.target.closest('[data-b]'); if (b) { albumTab = b.dataset.b; viewAlbums(); } });
    const board = albumTab;
    // 앨범 탭을 봤으니 새 글 표시는 지움 (이번에 보는 목록의 '새 글' 딱지는 그대로)
    store.set('albumSeenAt', Date.now());
    albumChecked = true; albumViewed = true;
    if (state.albumNew) { state.albumNew = 0; renderChrome('album'); }
    const s = await loadAlbums(board);
    const draw = () => {
      const $l = document.getElementById('albList');
      if (!$l || board !== albumTab) return;
      if (!s.items.length) {
        $l.innerHTML = s.error ? emptyState({ ic: 'alert', title: '앨범을 불러오지 못했어요', desc: esc(s.error) }) : emptyState({ ic: 'image', title: '아직 올라온 앨범이 없어요' });
        return;
      }
      $l.innerHTML = `<div class="albs">${s.items.map(albumCard).join('')}</div>
        ${s.done ? '' : `<div class="more"><button type="button" class="btn" id="albMore">더 보기</button></div>`}`;
      document.getElementById('albMore')?.addEventListener('click', async (e) => {
        e.target.disabled = true; e.target.textContent = '불러오는 중…';
        await loadAlbums(board, true);
        draw();
      });
    };
    draw();
  }
  async function viewAlbum(id) {
    const back = `<a class="back" href="#/album">${icon('left')}앨범</a>`;
    $app.innerHTML = `${back}<div class="card detail"><span class="sk sk-line" style="width:30%"></span><span class="sk sk-line" style="width:80%;height:24px"></span><span class="alb-sk sk"></span></div>`;
    const known = Object.values(albumState).flatMap((s) => s.items).find((x) => x.id === id);
    const board = known?.board || albumTab;
    const r = await callApi('board_post', { chId: C.board.chId, flag: 1, use_kind: 1, boardId: board, uid: id });
    if (!document.querySelector('.detail')) return;
    const row = (Array.isArray(r.result) ? r.result : []).find((x) => String(x.postUid) === id);
    if (r.status !== 'ok' || !row) { $app.innerHTML = back + emptyState({ ic: 'alert', title: '앨범을 찾을 수 없어요', desc: r.status === 'ok' ? '지워졌거나 볼 수 없는 글이에요' : esc(errText(r)) }); return; }
    const a = { ...albumItem(row), author: row.username || '' };
    const files = (row.files || []).filter((f) => /^(jpe?g|png|gif|webp)$/i.test(f.extention || '') && f.filepath).sort((x, y) => (Number(x.sort_no) || 0) - (Number(y.sort_no) || 0));
    const pics = files.length ? files.map((f) => f.filepath) : (a.cover ? [a.cover] : []);
    const mb = files.reduce((n, f) => n + (Number(f.filesize) || 0), 0) / 1e6;
    const text = htmlToText(row.content || '').trim();
    $app.innerHTML = `
      ${back}
      <article class="card detail">
        <h1 class="detail__title">${esc(a.title)}</h1>
        <div class="detail__by">
          ${avatar(a.author)}
          <div><b>${esc(a.author || '청년회')}</b><span>${fullDate(a.date)}${a.hits ? ` · 조회 ${a.hits}` : ''}</span></div>
        </div>
        ${text ? `<p class="sec__text">${esc(text)}</p>` : ''}
        ${pics.length ? `${mb >= 8 ? `<p class="hint alb-note">${icon('image')}사진이 커서(${Math.round(mb)}MB) 천천히 보일 수 있어요</p>` : ''}
          <div class="alb-pics">${pics.map((u, i) => `<button type="button" class="alb-pic" data-photo="${i}" aria-label="사진 ${i + 1} 크게 보기"><img src="${esc(u)}" alt="" loading="${i ? 'lazy' : 'eager'}" decoding="async" style="background-image:url('${esc(thumbOf(u))}')" onload="this.classList.add('loaded')"></button>`).join('')}</div>`
          : '<p class="muted">사진이 없어요</p>'}
        <div class="react">${likeBtn(a.id, a.likes)}<span class="react__hint">마음에 들면 좋아요를 눌러 주세요</span></div>
        <section class="sec" id="comments"></section>
      </article>`;
    $app.querySelectorAll('[data-photo]').forEach((b) => { b.onclick = () => lightbox(pics, Number(b.dataset.photo)); });
    checkLikes([a.id]);
    drawComments({ id: a.id, comments: a.comments, link: `${location.origin}/#/album/${a.id}` });
  }

  /* ─── 틀: 위쪽 바 · 왼쪽 메뉴 · 아래 탭 ─── */
  const NAV = () => [
    ['list', '#/', '홈', 'book'],
    ['calendar', '#/calendar', '일정', 'calendar'],
    ['meetup', '#/meetup', bgName(), 'zap'],
    ['write', '#/write', '쓰기', 'pen'],
    ['bible', '#/bible', '성경읽기', 'bookopen', '성경'], // 다섯째 = 휴대폰 아래 탭의 짧은 이름
    ['prayers', '#/prayers', '기도제목', 'heart', '기도'],
    ...(ALBUMS.length ? [['album', '#/album', '앨범', 'image']] : []),
    ...(isAdmin() ? [['attendance', '#/attendance', '참석 흐름', 'chart'], ['admin', '#/admin', '관리', 'users']] : []),
    ['settings', '#/settings', '내 정보', 'user'],
  ];
  const brandMark = '<img class="mark" src="/assets/church-mark.png" alt="" aria-hidden="true" width="52" height="36">';
  const newCount = () => (state.posts || []).filter(isNew).length;
  let chromeTab = 'list';
  function renderChrome(tab) {
    chromeTab = tab;
    const items = NAV();
    const me = auth.me;
    const n = newCount();
    const counts = { list: n, album: state.albumNew || 0 };
    const badge = (k) => (counts[k] ? `<span class="badge" aria-label="새 글 ${counts[k]}개">${counts[k] > 99 ? '99+' : counts[k]}</span>` : '');
    document.title = tab === 'list' ? APP : `${({ prayers: '기도제목', write: '교제록 쓰기', attendance: '참석 흐름', settings: '내 정보', calendar: '일정', admin: '관리', meetup: bgName(), album: '앨범', bible: '성경읽기' })[tab] || '교제록'} · ${APP}`;
    const $top = document.getElementById('topbar');
    if (!document.getElementById('gq')) $top.innerHTML = `
      <a class="brand" href="#/">${brandMark}<span>${esc(APP)}</span></a>
      <label class="gsearch">${icon('search')}<input id="gq" type="search" placeholder="교제록 찾기 · 이름, 말씀, 나눔" value="${esc(state.q)}" autocomplete="off" enterkeyhint="search"><kbd>/</kbd></label>
      <div class="topbar__right">
        <a class="btn btn--primary topbar__write" id="writeBtn" href="#/write">${icon('pen')}<span>교제록 쓰기</span></a>
        <a class="topbar__me" href="#/settings" aria-label="내 정보">${avatar(me?.name, me?.pic, 'sm', me?.userid)}</a>
      </div>`;
    const $gq = document.getElementById('gq');
    if (!$gq.dataset.bound) $gq.dataset.bound = '1', $gq.addEventListener('input', () => {
      state.q = $gq.value.trim();
      if (location.hash.replace(/^#\/?/, '') !== '') { location.hash = '#/'; return; }
      syncSearchBoxes();
      listRedraw?.();
    });
    document.getElementById('side').innerHTML = `
      <nav class="nav" aria-label="메뉴">${items.map(([k, href, label, ic]) => `<a href="${href}"${k === tab ? ' aria-current="page"' : ''}>${icon(ic)}<span>${label}</span>${badge(k)}</a>`).join('')}</nav>
      <div class="nav-group" id="sideDepts"></div>
      <div class="nav-group">
        <div class="nav-group__head"><span>바로가기</span></div>
        <a class="nav-sub" href="${esc(C.board.siteUrl)}" target="_blank" rel="noopener">${icon('external')}<span>교회 사이트 교제실</span></a>
      </div>
      <a class="side__me" href="#/settings">${avatar(me?.name, me?.pic, 'sm', me?.userid)}<span><b>${esc(me?.name || '')}</b><small>${esc(me?.church || '')}</small></span>${icon('right', 'ic--end')}</a>`;
    // 휴대폰 아래 탭은 다섯 개만 (쓰기는 홈의 쓰기 칸, 참석 흐름·관리는 내 정보에서)
    document.getElementById('tabbar').innerHTML = items.filter(([k]) => !['attendance', 'admin', 'write'].includes(k)).map(([k, href, label, ic, short]) =>
      `<a href="${href}"${k === tab ? ' aria-current="page"' : ''}${k === 'write' ? ' id="writeTab"' : ''}>${icon(ic)}<span>${short || label}</span>${counts[k] ? '<i class="dotbadge" aria-hidden="true"></i>' : ''}</a>`).join('');
    renderSideDepts();
  }
  // 왼쪽 메뉴의 "부서" 묶음 (접었다 펼 수 있음)
  function renderSideDepts() {
    const el = document.getElementById('sideDepts');
    if (!el) return;
    const posts = state.posts || [];
    const depts = [...new Set(posts.map((p) => p.dept))];
    if (!depts.length) { el.innerHTML = ''; return; }
    const open = store.get('deptOpen', true);
    el.innerHTML = `
      <button type="button" class="nav-group__head" aria-expanded="${open}"><span>부서</span>${icon('right', 'nav-group__ic')}</button>
      <div class="nav-group__body"${open ? '' : ' hidden'}>
        ${[['', '전체'], ...depts.map((d) => [d, d])].map(([k, l]) => `<button type="button" class="nav-sub" data-d="${esc(k)}" aria-pressed="${state.dept === k}"><i class="ddot ${k ? `t-${tone(k)}` : 'ddot--all'}"></i><span>${esc(l)}</span><small>${k ? posts.filter((p) => p.dept === k).length : posts.length}</small></button>`).join('')}
      </div>`;
    el.querySelector('.nav-group__head').onclick = () => { store.set('deptOpen', !open); renderSideDepts(); };
    el.querySelector('.nav-group__body').onclick = (e) => {
      const b = e.target.closest('[data-d]');
      if (!b) return;
      state.dept = b.dataset.d;
      renderSideDepts();
      if (location.hash.replace(/^#\/?/, '') !== '') location.hash = '#/'; else viewList();
    };
  }

  /* ─── 처음 한 번만: 쓰기 버튼 안내 (코치마크) ─── */
  function maybeCoach() {
    if (store.get('coachDone', false)) return;
    const target = [document.getElementById('writeBtn'), document.getElementById('writeTab')].find((x) => x && x.offsetParent);
    if (!target) return;
    const r = target.getBoundingClientRect();
    const tip = document.createElement('div');
    const below = r.top < window.innerHeight / 2;
    tip.className = `coach ${below ? 'coach--below' : 'coach--above'}`;
    tip.innerHTML = `<b>여기서 교제록을 써요</b><span>쓰는 내용은 자동으로 저장되고, 게시판에 바로 올릴 수 있어요.</span><button type="button" class="btn btn--sm">알겠어요</button>`;
    document.getElementById('layer').appendChild(tip);
    const place = () => {
      const t = target.getBoundingClientRect();
      const w = tip.offsetWidth;
      tip.style.left = `${Math.max(12, Math.min(window.innerWidth - w - 12, t.left + t.width / 2 - w / 2))}px`;
      tip.style.top = below ? `${t.bottom + 12}px` : `${t.top - tip.offsetHeight - 12}px`;
      tip.style.setProperty('--arrow', `${t.left + t.width / 2 - parseFloat(tip.style.left)}px`);
    };
    place();
    requestAnimationFrame(() => tip.classList.add('show'));
    const done = () => { store.set('coachDone', true); tip.remove(); window.removeEventListener('resize', place); window.removeEventListener('hashchange', done); };
    tip.querySelector('button').onclick = done;
    window.addEventListener('resize', place);
    window.addEventListener('hashchange', done);
  }

  /* ─── 오른쪽 패널 (넓은 화면): 쓰다 만 글 · 달력 · 이번 주 기도제목 ─── */
  function ring(done, total) {
    const r = 18, c = 2 * Math.PI * r, pct = total ? done / total : 0;
    return `<svg class="ring" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="${r}" class="ring__bg"/><circle cx="22" cy="22" r="${r}" class="ring__fg" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct)}"/></svg><span class="ring__txt">${Math.round(pct * 100)}%</span>`;
  }
  async function renderPanel() {
    const $p = document.getElementById('panel');
    if (!isWide() || !auth.hash) { $p.innerHTML = ''; return; }
    const draft = draftInfo();
    const posts = await loadPosts();
    if (!auth.hash) return;
    // 달력: 월정표 일정 기준 (교제록이 아니라 관리자가 올린 일정)
    if (!state.calMonth) { const t = new Date(); state.calMonth = new Date(t.getFullYear(), t.getMonth(), 1); }
    const m = state.calMonth;
    const mKey = `${m.getFullYear()}-${pad(m.getMonth() + 1)}`;
    const calR = await loadMonth(mKey);
    if (!auth.hash) return;
    const f = calFilter();
    const evs = (calR.status === 'ok' ? calR.events || [] : []).filter((e) => passFilter(e, f)).sort((x, y) => x.start.localeCompare(y.start));
    const onDay = (e, k) => e.start <= k && (e.end || e.start) >= k;
    const first = new Date(m.getFullYear(), m.getMonth(), 1);
    const days = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
    const todayKey = ymd(new Date());
    const cells = [];
    for (let i = 0; i < first.getDay(); i++) cells.push('<span></span>');
    for (let d = 1; d <= days; d++) {
      const k = ymd(new Date(m.getFullYear(), m.getMonth(), d));
      const list = evs.filter((e) => onDay(e, k));
      const dots = [...new Set(list.map(evTone))].slice(0, 3).map((t) => `<i class="ev-${t}"></i>`).join('');
      cells.push(`<button type="button" class="cal__d${k === todayKey ? ' is-today' : ''}${k === state.panelDay ? ' is-on' : ''}" data-day="${k}"${list.length ? '' : ' disabled'} aria-label="${m.getMonth() + 1}월 ${d}일${list.length ? ` 일정 ${list.length}개` : ''}">${d}<span class="cal__dots">${dots}</span></button>`);
    }
    const sel = state.panelDay && state.panelDay.startsWith(mKey) ? state.panelDay : '';
    const shown = sel ? evs.filter((e) => onDay(e, sel))
      : (mKey === todayKey.slice(0, 7) ? evs.filter((e) => (e.end || e.start) >= todayKey) : evs).slice(0, 4);
    const emptyMsg = calR.status !== 'ok' ? '일정을 불러오지 못했어요' : sel ? '이 날은 일정이 없어요' : '이 달엔 남은 일정이 없어요';
    const latestPr = posts.find((p) => p.prayers.length);
    $p.innerHTML = `
      ${draft ? `<section class="promo">
        <div class="promo__top">
          <div><small>쓰다 만 교제록</small><b>${draft.done}/${draft.total} 단계 채웠어요</b></div>
          <div class="ring-wrap">${ring(draft.done, draft.total)}</div>
        </div>
        <a class="btn btn--sm" href="#/write">이어 쓰기</a>
      </section>` : ''}
      <section class="pblock card">
        <div class="cal__head">
          <b>${m.getFullYear()}년 ${m.getMonth() + 1}월</b>
          <div><button type="button" class="icon-btn" data-cal="-1" aria-label="이전 달">${icon('left')}</button><button type="button" class="icon-btn" data-cal="1" aria-label="다음 달">${icon('right')}</button></div>
        </div>
        <div class="cal">${WEEK.map((w) => `<span class="cal__w">${w}</span>`).join('')}${cells.join('')}</div>
        <div class="evts">
          ${shown.length ? shown.map((e) => `<button type="button" class="evt" data-ev="${esc(e.id)}"><i class="evt__bar ev-${evTone(e)}"></i><span><small>${esc(evWhen(e))} · ${esc(evLabel(e))}</small><b>${esc(e.title)}</b></span></button>`).join('')
            : `<p class="hint">${emptyMsg}</p>`}
        </div>
        <a class="pblock__more" href="#/calendar">월정표 전체 보기${icon('right')}</a>
      </section>
      <section class="pblock card">
        <h2>${icon('heart')}이번 주 기도제목</h2>
        <div id="panelPrayers">${latestPr ? prayerList(latestPr) : '<span class="sk sk-line"></span><span class="sk sk-line" style="width:70%"></span>'}</div>
      </section>`;
    $p.querySelectorAll('[data-cal]').forEach((b) => { b.onclick = () => { state.calMonth = new Date(m.getFullYear(), m.getMonth() + Number(b.dataset.cal), 1); renderPanel(); }; });
    $p.querySelectorAll('[data-day]').forEach((b) => { b.onclick = () => { state.panelDay = state.panelDay === b.dataset.day ? '' : b.dataset.day; renderPanel(); }; });
    $p.querySelectorAll('[data-ev]').forEach((b) => { b.onclick = () => openEvent(evs.find((e) => e.id === b.dataset.ev), calR.perms || { viewDepts: [], editDepts: [] }, mKey); });
    if (!latestPr) {
      await Promise.all(posts.slice(0, 6).map(fetchBody));
      const pr = posts.find((p) => p.prayers.length);
      const el = document.getElementById('panelPrayers');
      if (el) el.innerHTML = pr ? prayerList(pr) : '<p class="hint">아직 기도제목이 없어요</p>';
    }
  }
  const prayerList = (p) => `<p class="hint" style="margin-bottom:10px">${tag(p.dept)} ${fullDate(p.date)}</p>
    <ul class="plist">${p.prayers.slice(0, 5).map((x) => `<li>${avatar(x.name, '', 'xs')}<span><b>${esc(x.name)}</b>${esc(x.text)}</span></li>`).join('')}</ul>
    <a class="pblock__more" href="#/prayers">기도제목 모두 보기${icon('right')}</a>`;

  /* ─── 로그인 화면 (로그인해야 들어갈 수 있음) ─── */
  function signOut() {
    auth.clear();
    calCache.clear();
    state.posts = null; state.loading = null; state.rosters = null; state.schedule = null;
    document.getElementById('panel').innerHTML = '';
  }
  function viewLogin() {
    $app.innerHTML = `
      <div class="login">
        <div class="login__art" id="loginArt" aria-hidden="true">
          <div class="login__sky"><i class="c1"></i><i class="c2"></i><i class="c3"></i><i class="sun"></i></div>
        </div>
        <div class="login__panel">
          <div class="login__inner">
            <div class="login__brand">
              <h1>${esc(APP)}</h1>
              <p>교제록과 기도제목을 함께 나눠요</p>
            </div>
            <form class="login__form" id="loginForm" autocomplete="on" novalidate>
              <label class="field"><span class="field__label">깨사모 아이디</span><input class="input" name="userid" value="${esc(store.get('lastUserid', ''))}" autocomplete="username" autocapitalize="off" spellcheck="false" enterkeyhint="next"></label>
              <label class="field"><span class="field__label">비밀번호</span>
                <span class="pw"><input class="input" name="password" type="password" autocomplete="current-password" enterkeyhint="go"><button type="button" class="pw__eye" aria-label="비밀번호 보기" aria-pressed="false">${icon('eye')}</button></span></label>
              <p class="inline-error" id="loginError" role="alert" hidden></p>
              <button class="btn btn--primary btn--lg btn--block" type="submit" id="loginBtn">로그인</button>
            </form>
            <p class="login__note">${icon('lock')}회원만 들어올 수 있어요. 비밀번호는 저장하지 않아요.</p>
          </div>
        </div>
      </div>`;
    // 교회 그림 (assets/church.png|jpg|webp) — 있으면 배경으로, 없으면 하늘 그림
    const art = document.getElementById('loginArt');
    const tryImg = (list) => {
      if (!list.length) return;
      const img = new Image();
      img.onload = () => {
        // 뒤: 같은 그림을 크게 흐리게 깔아 화면을 채우고 / 앞: 교회 그림 전체를 잘리지 않게 또렷하게
        const bg = img.cloneNode();
        bg.className = 'login__bg';
        bg.alt = '';
        img.className = 'login__pic';
        img.alt = '';
        art.append(bg, img);
        art.classList.add('has-img');
      };
      img.onerror = () => tryImg(list.slice(1));
      img.src = list[0];
    };
    tryImg(['/assets/church.png', '/assets/church.jpg', '/assets/church.webp']);

    const $f = document.getElementById('loginForm');
    const $btn = document.getElementById('loginBtn');
    const $err = document.getElementById('loginError');
    const $eye = $f.querySelector('.pw__eye');
    $eye.onclick = () => {
      const show = $f.password.type === 'password';
      $f.password.type = show ? 'text' : 'password';
      $eye.setAttribute('aria-pressed', String(show));
      $eye.setAttribute('aria-label', show ? '비밀번호 숨기기' : '비밀번호 보기');
    };
    const fieldErr = (msg, field) => {
      $err.innerHTML = `${icon('alert')}${esc(msg)}`;
      $err.hidden = false;
      field?.classList.add('is-invalid');
      field?.focus();
    };
    $f.addEventListener('input', (e) => { e.target.classList.remove('is-invalid'); $err.hidden = true; });
    if (window.matchMedia('(min-width: 861px)').matches) $f[store.get('lastUserid', '') ? 'password' : 'userid'].focus();
    $f.onsubmit = async (e) => {
      e.preventDefault();
      const userid = String($f.userid.value || '').trim();
      if (!userid) return fieldErr('아이디를 적어 주세요', $f.userid);
      if (!$f.password.value) return fieldErr('비밀번호를 적어 주세요', $f.password);
      $btn.disabled = true; $btn.innerHTML = `${spinner}로그인 중`; $err.hidden = true;
      const r = await callApi('login', { Userid: userid, password: String($f.password.value || '') });
      if (r.status !== 'ok' || !r.hash) {
        $btn.disabled = false; $btn.textContent = '로그인';
        $f.password.value = '';
        return fieldErr(String(r.result || '로그인하지 못했어요'), $f.password);
      }
      const m = await callApi('me', { hash: r.hash });
      signOut();
      auth.set(r.hash, m.status === 'ok' ? m.result : null);
      store.set('lastUserid', userid);
      route();
      armHistory(); // 로그인하자마자도 뒤로가기가 앱처럼
      toast(`${m.result?.name ? m.result.name + '님, ' : ''}반가워요`);
    };
  }

  /* ─── 라우터 ─── */
  let prevName = null;
  /* 화면 전환: 탭끼리는 살짝 떠오르며 나타나고(페이드), 글·앨범·번개로 들어갈 땐 오른쪽에서(푸시), 나올 땐 왼쪽에서.
   * 예전 화면을 찍어 두는 방식(View Transitions)은 휴대폰에서 끊겨서, 새 화면만 가볍게 움직임.
   * 바뀌는 건 가운데(#app)만. '동작 줄이기' 설정이면 그냥 바뀜 */
  let vtTop = null, vtDepth = 0;
  function route() {
    const [name, ...rest] = location.hash.replace(/^#\/?/, '').split('/');
    const top = name || 'list';
    const depth = name === 'post' || rest.length ? 1 : 0;
    let kind = '';
    if (auth.hash && vtTop !== null) {
      if (depth > vtDepth) kind = 'push';
      else if (depth < vtDepth) kind = 'pop';
      else if (top !== vtTop || depth === 1) kind = 'fade';
    }
    vtTop = auth.hash ? top : null; vtDepth = depth;
    renderRoute();
    if (!kind || reduceMotion()) return;
    $app.classList.remove('vt-fade', 'vt-push', 'vt-pop');
    void $app.offsetWidth; // 같은 효과를 다시 시작하려면 한 번 끊어 줘야 함
    $app.classList.add(`vt-${kind}`);
  }
  function renderRoute() {
    // 아래 탭은 주소만 바꾸고(hashchange 없이) 여기로 바로 옴 → 고른 말씀 바를 여기서 치움
    if (vsel.size) clearVsel();
    const locked = !auth.hash;
    document.body.classList.toggle('locked', locked);
    if (locked) { prevName = null; window.scrollTo(0, 0); document.title = APP; return viewLogin(); }
    const h = location.hash.replace(/^#\/?/, '');
    const [name, ...rest] = h.split('/');
    const tab = name === 'post' ? 'post' : (name || 'list');
    if (!prevName || prevName === 'list') state.listScroll = window.scrollY;
    const restore = name === '' && prevName === 'post';
    prevName = name || 'list';
    renderChrome(tab === 'post' ? 'list' : tab);
    loadPosts().then(() => { if (auth.hash) renderChrome(tab === 'post' ? 'list' : tab); });
    if (name !== 'album') checkNewAlbums();
    document.title = tab === 'list' ? APP : document.title;
    window.scrollTo(0, 0);
    renderPanel();
    // 일정 화면은 오른쪽 작은 달력이 겹치니 패널을 빼고 큰 달력을 넓게
    document.body.classList.toggle('no-panel', name === 'calendar');
    if (name === 'post') return viewPost(decodeURIComponent(rest.join('/')));
    if (name === 'prayers') return viewPrayers();
    if (name === 'attendance') return isAdmin() ? viewAttendance() : viewAdminOnly();
    if (name === 'write') return viewWrite();
    if (name === 'edit') return viewEdit(decodeURIComponent(rest.join('/')));
    if (name === 'settings') return viewSettings();
    if (name === 'calendar') return viewCalendar();
    if (name === 'meetup') return rest.length ? viewMeetup(decodeURIComponent(rest.join('/'))) : viewMeetups();
    if (name === 'admin') return viewAdmin();
    if (name === 'bible') return viewBible();
    if (name === 'album') return rest.length ? viewAlbum(decodeURIComponent(rest.join('/'))) : viewAlbums();
    return viewList({ restore });
  }
  window.addEventListener('hashchange', route);

  /* 뒤로가기를 휴대폰 앱처럼
   * - 탭끼리(홈·일정·번개·기도제목·앨범·내 정보…) 옮길 땐 기록을 쌓지 않음 → 뒤로가기가 지나온 탭을 줄줄이 거치지 않게
   * - 글·앨범·번개 안에서 뒤로가기 → 보던 탭으로
   * - 홈이 아닌 탭에서 뒤로가기 → 홈으로
   * - 홈에서 뒤로가기 → "한 번 더 누르면 앱이 닫혀요", 2초 안에 한 번 더 → 앱 닫힘 (휴대폰·설치한 앱에서만)
   * 방법: 탭 화면 아래에 '바닥(root)' 기록 하나, 그 위에 '탭(guard)' 기록 하나를 두고, 탭을 바꿀 땐 guard 기록의 주소만 바꿈 */
  const curHash = () => location.hash || '#/';
  const depthOf = (h) => { const [n, ...rest] = h.replace(/^#\/?/, '').split('/'); return n === 'post' || rest.length ? 1 : 0; };
  const isTopHome = (h) => h.replace(/^#\/?/, '') === '';
  const exitGuard = () => isStandalone() || window.matchMedia('(pointer: coarse)').matches;
  let topHash = depthOf(curHash()) === 0 ? curHash() : '#/';
  let pendingTop = null;
  let backTimer = 0;
  function armHistory() {
    // 지금 화면이 글이면: 바닥(홈 탭) → 탭 → 글 순서로 쌓아 둠
    const cur = curHash();
    history.replaceState({ yaRoot: 1 }, '', depthOf(cur) === 0 ? cur : topHash);
    history.pushState({ yaTop: 1 }, '', depthOf(cur) === 0 ? cur : topHash);
    if (depthOf(cur) === 1) history.pushState(null, '', cur);
  }
  if (auth.hash) armHistory();
  // 탭으로 가는 링크는 기록을 새로 쌓지 않고 바꾸기만
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#/"], a[href="#"]');
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || a.target === '_blank') return;
    const to = a.getAttribute('href') === '#' ? '#/' : a.getAttribute('href');
    if (depthOf(to) !== 0 || !auth.hash) return; // 글로 들어가는 건 평소처럼 (뒤로가기로 돌아오게)
    e.preventDefault();
    if (depthOf(curHash()) === 1) {
      // 글 안에서 탭으로: 글 기록을 걷어 내고 탭 기록으로 돌아간 뒤 그 탭으로
      pendingTop = to;
      history.go(-1);
      return;
    }
    if (to === curHash()) { route(); return; }
    topHash = to;
    // "한 번 더" 안내 직후라 바닥에 있으면 탭 기록을 다시 올리고, 아니면 탭 기록의 주소만 바꿈
    if ((history.state || {}).yaRoot) { clearTimeout(backTimer); history.pushState({ yaTop: 1 }, '', to); } else history.replaceState({ yaTop: 1 }, '', to);
    route();
  }, true);
  window.addEventListener('popstate', (e) => {
    if (!auth.hash) return;
    const st = e.state || {};
    // 글을 여러 개 거쳐 왔는데 탭 링크를 눌렀으면 탭 기록이 나올 때까지 계속 뒤로
    if (!st.yaTop && !st.yaRoot && pendingTop && depthOf(curHash()) === 1) { history.go(-1); return; }
    if (st.yaTop) {
      // 글에서 돌아옴 (또는 글 안에서 탭 링크를 눌러 돌아옴)
      if (pendingTop && pendingTop !== curHash()) { history.replaceState({ yaTop: 1 }, '', pendingTop); topHash = pendingTop; pendingTop = null; route(); return; }
      pendingTop = null;
      topHash = curHash();
      return;
    }
    if (st.yaRoot) {
      // 탭 화면에서 뒤로가기를 누름
      if (!isTopHome(topHash)) {
        topHash = '#/';
        history.replaceState({ yaRoot: 1 }, '', '#/');
        history.pushState({ yaTop: 1 }, '', '#/');
        route();
        return;
      }
      if (curHash() !== '#/') { history.replaceState({ yaRoot: 1 }, '', '#/'); route(); }
      if (!exitGuard()) { history.back(); return; } // 컴퓨터는 그냥 사이트 밖으로
      // 홈에서: 한 번 더 누르면 닫힘 (이번엔 바닥에 남아 있고, 2초 지나면 다시 막아 둠)
      toast('한 번 더 누르면 앱이 닫혀요');
      clearTimeout(backTimer);
      backTimer = setTimeout(() => { if ((history.state || {}).yaRoot) history.pushState({ yaTop: 1 }, '', curHash()); }, 2000);
    }
  });
  window.matchMedia('(min-width: 1180px)').addEventListener?.('change', renderPanel);

  // 인터넷 끊김 알림
  const $off = document.getElementById('offline');
  window.addEventListener('offline', () => { $off.hidden = false; });
  window.addEventListener('online', () => { $off.hidden = true; toast('다시 연결됐어요'); });
  if (!navigator.onLine) $off.hidden = false;

  // "/" 키로 검색칸으로
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return;
    const s = [document.getElementById('gq'), document.querySelector('.search input')].find((x) => x && x.offsetParent);
    if (s) { e.preventDefault(); s.focus(); }
  });

  route();
  if (auth.hash) swReady(); // 알림용 서비스 워커 (알림을 켠 기기에서 계속 받으려면 등록돼 있어야 함)
  if (auth.hash) setTimeout(() => { if (auth.hash) maybeAskPush().catch(() => {}); }, 2500); // 들어오고 잠시 뒤 알림 받을지 물어봄

  // 로그인돼 있으면 이름·관리자 여부를 새로 받아 둠 (관리자 목록이 바뀌어도 반영되도록)
  if (auth.hash) {
    callApi('me').then((m) => {
      if (m.status !== 'ok' || !auth.hash) return;
      const was = isAdmin();
      auth.set(auth.hash, m.result);
      picCache.set(m.result.userid, m.result.pic || ''); paintPics();
      const cur = location.hash.replace(/^#\/?/, '').split('/')[0];
      renderChrome(cur === 'post' || !cur ? 'list' : cur);
      if (was !== isAdmin() && cur === 'attendance') route();
    });
  }

  // 접속 신호: 로그인한 채 앱을 보고 있는 동안 5분마다 한 번 (관리 탭 '접속 현황'용)
  let pingAt = 0;
  const ping = () => {
    if (!auth.hash || document.hidden || Date.now() - pingAt < 4.5 * 60e3) return;
    pingAt = Date.now();
    callApi('seen_ping').catch(() => {});
  };
  setTimeout(ping, 3000);
  setInterval(ping, 60e3);
  document.addEventListener('visibilitychange', ping);

  // 새 버전 자동 적용: 휴대폰에 설치한 앱은 켜 둔 채로 두면 새 버전이 올라와도 그대로라서,
  // 앱 화면으로 돌아올 때(5분에 한 번까지) app.js가 바뀌었는지 보고, 바뀌었으면 쓰던 글이 없을 때 새로고침
  let appTag = '';
  let lastCheck = 0; // 앱을 다시 열면 바로 한 번 확인
  const appVersion = () => fetch('/assets/app.js', { method: 'HEAD', cache: 'no-store' })
    .then((r) => r.headers.get('ETag') || r.headers.get('Last-Modified') || '').catch(() => '');
  appVersion().then((t) => { appTag = t; });
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || Date.now() - lastCheck < 5 * 60e3 || !appTag) return;
    lastCheck = Date.now();
    const t = await appVersion();
    if (!t || t === appTag) return;
    if (location.hash.startsWith('#/write') || document.querySelector('.sheet-wrap, textarea:focus, input:focus')) return; // 쓰는 중이면 다음에
    location.reload();
  });
})();

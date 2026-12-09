// 인증 대신 하기(사용자가 정함, 12/9: "인증 못해준 부재자의 인증 내가 대신 하게 해줘").
// 마니또가 완료를 알렸는데 대상이 자리에 없어(휴가·병가 등) 인증하지 못한 미션을 처음 운영자가 대신 인증한 것으로 적어 둔다.
// 보안 규칙상 인증 문서(redemptions)는 대상 본인만 만들 수 있어서, 문서를 만들지 않고 운영자만 읽고 쓰는 meta/proxyRedeem에 적는다
// (보안 규칙 변경 없음 — 송년회 전날 규칙을 다시 게시하지 않으려고). 집계·검산·짝 현황·황금 카드 추첨이 이 기록을 인증 문서처럼 읽는다.
//   meta/proxyRedeem: { items: { 인증 코드: { receiverPid, slot, cardMatch(카드와 같았다고 확인), entry(대상의 인증 입력 응모권도 인정), at(ms), by(uid) } } }
// 참여자 화면은 이 기록을 읽지 못한다(마니또 화면에는 "인증을 기다리는 중"으로 남는다). 익명 피드 글·후기는 만들지 않는다.
// 이 파일은 Firestore를 부르지 않는다(tests/logic.test.js).

// 대신 인증할 수 있는 상태: 완료를 알렸고 인증 기록이 없는 것(운영자가 "못 받음"으로 확인한 것과 인증이 무효 처리된 것은 뺀다)
const OPEN = new Set(["sent", "auto", "reported", "confirmed"]);

// meta/proxyRedeem 문서 → { 코드: { receiverPid, slot, cardMatch, entry, at, by } }. 모양이 이상한 줄은 버린다
export function proxyItems(data) {
  const out = {};
  for (const [code, x] of Object.entries(data?.items || {})) {
    const slot = Number(x?.slot);
    if (!code || !x || typeof x.receiverPid !== "string" || !x.receiverPid || ![1, 2, 3].includes(slot)) continue;
    out[code] = { receiverPid: x.receiverPid, slot, cardMatch: x.cardMatch === true, entry: x.entry === true, at: Number(x.at) || 0, by: x.by || null };
  }
  return out;
}

/**
 * 인증 문서들에 대신 인증한 기록을 더한다(계산에 넣을 때만 — 문서를 만들지는 않는다).
 * 대상이 직접 한 인증(무효 처리된 것 포함)이 있으면 그것이 먼저고, 대신 한 기록은 쓰이지 않는다.
 * 더해지는 줄: { receiverPid, slot, voided: false, proxy: true, cardMatch?: true, noEntry?: true }
 *   noEntry = 대상의 인증 입력 응모권은 세지 않는다(scoring.js computeTickets)
 */
export function withProxy(redemptions = {}, items = {}) {
  const out = { ...redemptions };
  for (const [code, x] of Object.entries(items || {})) {
    if (out[code]) continue;
    out[code] = { receiverPid: x.receiverPid, slot: x.slot, voided: false, proxy: true, ...(x.cardMatch ? { cardMatch: true } : {}), ...(x.entry ? {} : { noEntry: true }) };
  }
  return out;
}

/**
 * 대신 인증할 수 있는 미션(짝 현황 pairs.js pairRows의 줄에서): 마니또가 완료를 알렸고 인증 기록이 없는 주차.
 * 반환: [{ code, giverPid, receiverPid, slot, level, cardId, text, status }]
 */
export function proxyCandidates(rows = []) {
  const out = [];
  for (const r of rows) {
    for (const [slot, s] of Object.entries(r.slots || {})) {
      if (!s.code || !s.receiverPid || !s.done || s.voided || !OPEN.has(s.status)) continue;
      out.push({ code: s.code, giverPid: r.giverPid, receiverPid: s.receiverPid, slot: Number(slot), level: s.level, cardId: s.cardId, text: s.text, status: s.status });
    }
  }
  return out.sort((a, b) => a.slot - b.slot || a.receiverPid.localeCompare(b.receiverPid));
}

/**
 * 대신 한 기록의 지금 상태. used = 계산에 쓰이는 중, own = 대상이 직접 인증해서 쓰이지 않음(직접 한 인증이 먼저), stale = 지금 코드와 맞지 않음
 * giverCodes: { 마니또: { codes: { 주차: 코드 } } }
 */
export function proxyState(code, item, { redemptions = {}, giverCodes = {} } = {}) {
  if (redemptions[code]) return "own";
  const known = Object.values(giverCodes).some((c) => c?.codes?.[item.slot] === code);
  return known ? "used" : "stale";
}

// ── 수호천사 미션 대신 확인하기(사용자가 정함, 12/9: 수호천사가 보낸 미션을 대상이 "받았다"고 표시하지 않은 것을 운영자가 대신) ──
// 보안 규칙상 수호천사 미션의 확인(angelGifts.confirmed)은 대상 본인만 쓸 수 있어서, 문서를 고치지 않고 운영자만 읽고 쓰는 meta/proxyAngel에 적는다
// (보안 규칙 변경 없음). 집계·검산·결산 숫자·운영 화면 수호천사 패널이 이 기록을 "확인됨"으로 읽는다.
//   meta/proxyAngel: { items: { "받는사람_번호": { receiverPid, k(1|2), entry(대상의 인증 입력 응모권도 인정), at(ms), by(uid) } } }
// 참여자 화면은 이 기록을 읽지 못한다(수호천사 화면에는 "확인 기다리는 중"으로 남는다).
// 다른 미션의 답장으로 저절로 확인하는 것이 아니라(12/4에 하지 않기로 함), 운영자가 미션마다 직접 고른 것만이다.

// meta/proxyAngel 문서 → { "받는사람_번호": { receiverPid, k, entry, at, by } }. 모양이 이상한 줄은 버린다
export function proxyAngelItems(data) {
  const out = {};
  for (const [id, x] of Object.entries(data?.items || {})) {
    const k = Number(x?.k);
    if (!x || typeof x.receiverPid !== "string" || !x.receiverPid || ![1, 2].includes(k) || id !== `${x.receiverPid}_${k}`) continue;
    out[id] = { receiverPid: x.receiverPid, k, entry: x.entry === true, at: Number(x.at) || 0, by: x.by || null };
  }
  return out;
}

/**
 * 수호천사 미션 문서들({ 문서 ID: 문서 })에 대신 확인한 기록을 더한다(계산에 넣을 때만 — 문서를 고치지는 않는다).
 * 수호천사가 알린 미션(문서가 있는 것)에만 쓰이고, 대상이 직접 확인한 미션은 그대로 둔다(직접 한 확인이 먼저).
 * 바뀌는 줄: { ...문서, confirmed: true, proxy: true, noEntry?: true }
 *   noEntry = 대상의 인증 입력 응모권은 세지 않는다(scoring.js computeTickets)
 */
export function withProxyAngel(gifts = {}, items = {}) {
  const out = { ...gifts };
  for (const [id, x] of Object.entries(items || {})) {
    const g = out[id];
    if (!g || g.confirmed === true) continue;
    out[id] = { ...g, confirmed: true, proxy: true, ...(x.entry ? {} : { noEntry: true }) };
  }
  return out;
}

/**
 * 대신 확인할 수 있는 수호천사 미션: 연결된 수호천사가 알렸고 대상이 아직 "받았다"고 표시하지 않은 것.
 * gifts: { 문서 ID: { receiverPid, k, text, confirmed? } }, angels: { 받는사람: { angelPid } }
 * 반환: [{ id, receiverPid, k, text, angelPid }]
 */
export function proxyAngelCandidates(gifts = {}, angels = {}) {
  const out = [];
  for (const [id, g] of Object.entries(gifts)) {
    const angelPid = angels[g?.receiverPid]?.angelPid;
    if (!g || g.confirmed === true || !angelPid || ![1, 2].includes(Number(g.k)) || id !== `${g.receiverPid}_${g.k}`) continue;
    out.push({ id, receiverPid: g.receiverPid, k: Number(g.k), text: g.text || "", angelPid });
  }
  return out.sort((a, b) => a.receiverPid.localeCompare(b.receiverPid) || a.k - b.k);
}

// 대신 확인한 기록의 지금 상태. used = 계산에 쓰이는 중, own = 대상이 직접 확인해서 쓰이지 않음, stale = 그 미션 문서가 없음(지워짐)
export function proxyAngelState(id, gifts = {}) {
  const g = gifts[id];
  if (!g) return "stale";
  return g.confirmed === true ? "own" : "used";
}

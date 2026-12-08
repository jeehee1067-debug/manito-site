// 결과 한눈에 표(운영자용, 사용자가 정함 12/8).
//   mode "tickets": 집계 단계 — 누가 응모권 몇 장인지(이름 종이를 나눠 줄 때 본다)와 내역, 엑셀로 받기
//   mode "final":   결과 탭 — 사람마다 내 대상·내 마니또·최종 지목·응모권·상·칭호·커피 쿠폰, 엑셀로 받기
// 집계 결과 문서만으로 계산한다(더 읽는 것 없음). 표에는 짝과 응모권이 다 나오므로 기본은 접혀 있다.
import { useMemo, useState } from "react";
import { useApp } from "../App.jsx";
import { RESULT_COLUMNS, TICKET_COLUMNS, TICKET_PARTS, resultRows, sheetSummary, sortRows } from "../lib/resultSheet.js";
import { stamp, toCsv } from "../lib/backup.js";
import { saveFile } from "../lib/saveFile.js";

const SORTS = { tickets: "응모권 많은 순", name: "이름순", part: "파트순", prize: "큰 상부터" };

export default function ResultSheet({ r, mode = "final" }) {
  const { roster } = useApp();
  const final = mode === "final";
  const [open, setOpen] = useState(false);
  const [by, setBy] = useState("name");
  const [detail, setDetail] = useState(!final);
  const all = useMemo(() => resultRows(r, roster), [r, roster]);
  const sum = sheetSummary(r, all);
  const rows = sortRows(all, by);
  const sorts = final ? ["name", "part", "tickets", "prize"] : ["name", "part", "tickets"];
  const download = () => {
    const cols = final ? RESULT_COLUMNS : TICKET_COLUMNS;
    saveFile(`manito-${final ? "results" : "tickets"}-${stamp()}.csv`, toCsv(rows, cols), "text/csv;charset=utf-8");
  };
  const state = !final ? "" : sum.finished ? "시상까지 모두 끝난 최종 결과예요." : sum.drawn ? "시상이 진행 중이에요(상은 지금까지 정해진 것만)." : "아직 시상 전이라 상 칸은 비어 있어요.";
  return (
    <div className="stack tight result-sheet">
      <p className="small">
        <b>{final ? "결과 한눈에" : "응모권 한눈에"}</b> {sum.people}명 중 응모권이 있는 사람 {sum.holders}명, 모두 <b>{sum.slips}장</b>(응모권 1장 = 이름 종이 1장).
        {final ? ` ${state}` : " 이름 종이를 나눠 줄 때 이 표를 보세요. 다시 집계하면 숫자가 바뀔 수 있어요."}
      </p>
      {!final && (
        <p className="small warn-text">
          응모권 수에는 <b>정답 지목(+1)·은신(+2)</b>이 들어 있어요. 마니또를 공개하기 전에 장수를 알려 주면 "내 지목이 맞았는지 / 내가 들켰는지"를 미리 짐작할 수 있으니,
          종이는 <b>마니또 공개가 끝난 뒤</b>(저녁 식사 때)에 나눠 주거나 아래 이름 종이를 미리 인쇄해 운영진이 통에 넣는 쪽을 권해요.
        </p>
      )}
      <div className="inline">
        <button type="button" className="pk-btn sm" aria-pressed={open} onClick={() => setOpen(!open)}>{open ? "표 접기" : final ? "결과 표 보기" : "응모권 표 보기"}</button>
        <button type="button" className="pk-btn sm" onClick={download}>엑셀로 받기 (CSV)</button>
      </div>
      {final && <p className="small muted">표와 파일에는 누가 누구의 마니또였는지와 응모권·상이 모두 들어 있어요. 발표가 끝나기 전에는 옆 사람이 볼 수 없는 곳에서 여세요.</p>}
      {open && (
        <>
          <div className="inline sheet-sorts">
            {sorts.map((k) => <button key={k} type="button" className={by === k ? "chip is-on" : "chip"} aria-pressed={by === k} onClick={() => setBy(k)}>{SORTS[k]}</button>)}
            {final && <button type="button" className={detail ? "chip is-on" : "chip"} aria-pressed={detail} onClick={() => setDetail(!detail)}>응모권 내역</button>}
          </div>
          <div className="table-wrap">
            <table className="pk-table sheet-table">
              <thead>
                <tr>
                  <th>이름</th><th>파트</th>
                  {final && <><th>내 대상</th><th>내 마니또</th><th>최종 지목</th></>}
                  <th>응모권</th>
                  {detail && TICKET_PARTS.map(([k, label]) => <th key={k}>{label}</th>)}
                  {final && <><th>상</th><th>칭호 · 커피 쿠폰</th></>}
                  <th>비고</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((x) => (
                  <tr key={x.pid} className={x.total === 0 ? "dim" : undefined}>
                    <td className="left"><b>{x.name}</b></td><td>{x.part}</td>
                    {final && (
                      <>
                        <td>{x.target || "-"}</td><td>{x.manito || "-"}</td>
                        <td>{x.guessed === "맞힘" ? `✔ ${x.guessName}` : x.guessed === "틀림" ? `✘ ${x.guessName}` : x.guessed || "-"}{x.noticed ? ` (${x.noticed})` : ""}</td>
                      </>
                    )}
                    <td><b>{x.total}장</b></td>
                    {detail && TICKET_PARTS.map(([k]) => <td key={k}>{x[k] || ""}</td>)}
                    {final && (
                      <>
                        <td>{x.prizeRank ? <b>{x.prizeRank} · {x.prize}</b> : ""}</td>
                        <td className="left">{[x.titles, x.coffee && `커피 쿠폰(${x.coffee})`, x.angel2].filter(Boolean).join(" · ")}</td>
                      </>
                    )}
                    <td className="left small">{x.memo}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="left"><b>합계</b></td><td>{sum.people}명</td>
                  {final && <td colSpan={3} />}
                  <td><b>{sum.slips}장</b></td>
                  {detail && TICKET_PARTS.map(([k]) => <td key={k}>{rows.reduce((n, x) => n + (x.total > 0 ? x[k] || 0 : 0), 0) || ""}</td>)}
                  {final && <><td>{sum.winners ? `${sum.winners}명` : ""}</td><td /></>}
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

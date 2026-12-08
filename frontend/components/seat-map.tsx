"use client";

import { useState, type KeyboardEvent } from "react";
import type { Seat } from "../lib/types";

const labels = { AVAILABLE: "예매 가능", BOOKED: "예매됨", HELD: "배정 대기 중" };

export function SeatMap({ seats, selected, onSelect }: { seats: Seat[]; selected: string[]; onSelect: (seat: Seat) => void }) {
  const [focusId, setFocusId] = useState<string | null>(null);
  const grouped = new Map<string, Seat[]>();
  for (const seat of seats) {
    const row = grouped.get(seat.row);
    if (row) row.push(seat);
    else grouped.set(seat.row, [seat]);
  }
  const rows = [...grouped.entries()]
    .sort(([first], [second]) => first.localeCompare(second))
    .map(([label, row]) => ({ label, seats: row.sort((first, second) => first.number - second.number) }));
  const defaultFocus = seats.find(seat => seat.status === "AVAILABLE")?.id ?? seats[0]?.id;
  const activeFocus = seats.some(seat => seat.id === focusId) ? focusId : defaultFocus;

  function move(event: KeyboardEvent<HTMLButtonElement>, row: number, column: number) {
    let target: Seat | undefined;
    switch (event.key) {
      case "ArrowLeft": target = rows[row].seats[column - 1]; break;
      case "ArrowRight": target = rows[row].seats[column + 1]; break;
      case "ArrowUp": target = rows[row - 1]?.seats[column]; break;
      case "ArrowDown": target = rows[row + 1]?.seats[column]; break;
      case "Home": target = rows[row].seats[0]; break;
      case "End": target = rows[row].seats.at(-1); break;
      default: return;
    }
    event.preventDefault();
    if (target) document.getElementById("seat-" + target.id)?.focus();
  }

  return <div className="seat-layout">
    <div className="stage-mark">STAGE <span>무대</span></div>
    <div className="seat-scroll"><div className="seat-grid" role="group" aria-label="좌석 선택" aria-describedby="seat-instructions">
      {rows.map((row, rowIndex) => <div className="seat-row" key={row.label}>
        <span className="seat-row-label" aria-hidden="true">{row.label}</span>
        {row.seats.map((seat, columnIndex) => {
          const chosen = selected.includes(seat.id);
          return <button id={"seat-" + seat.id} key={seat.id} type="button"
            className={"seat " + (chosen ? "seat-selected" : "seat-" + seat.status.toLowerCase()) + (columnIndex === Math.floor(row.seats.length / 2) ? " seat-aisle" : "")}
            tabIndex={activeFocus === seat.id ? 0 : -1} aria-pressed={chosen}
            aria-disabled={seat.status !== "AVAILABLE"} aria-label={seat.label + " " + (chosen ? "선택됨" : labels[seat.status])}
            onFocus={() => setFocusId(seat.id)} onKeyDown={event => move(event, rowIndex, columnIndex)}
            onClick={() => { if (seat.status === "AVAILABLE") onSelect(seat); }}>{seat.number}</button>;
        })}
      </div>)}
    </div></div>
    <div className="seat-legend"><span><i className="legend-available" />예매 가능</span><span><i className="legend-selected" />선택</span><span><i className="legend-unavailable" />예매 불가</span></div>
    <p className="sr-only" id="seat-instructions">방향키로 좌석을 이동하고 스페이스 또는 엔터로 선택하세요. 최대 4석까지 선택할 수 있습니다.</p>
  </div>;
}

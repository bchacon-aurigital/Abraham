"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];
// La semana empieza en lunes.
const DIAS = ["L", "K", "M", "J", "V", "S", "D"];

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const sameDay = (a, b) => a && b && startOfDay(a).getTime() === startOfDay(b).getTime();
const addDays = (date, n) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);

/**
 * Calendario mensual. Habilita los días de `diasAbiertos` (0 = domingo)
 * entre hoy + `desdeDias` y hoy + `hastaDias`.
 */
export default function Calendario({ diasAbiertos, desdeDias = 0, hastaDias = 60, selected, onSelect }) {
  const today = startOfDay(new Date());
  const minDate = addDays(today, desdeDias);
  const maxDate = addDays(today, hastaDias);

  const [view, setView] = useState(() => {
    const base = selected ?? minDate;
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });

  const cells = useMemo(() => {
    const first = new Date(view.getFullYear(), view.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
    const list = Array.from({ length: offset }, () => null);
    for (let d = 1; d <= daysInMonth; d++) list.push(new Date(view.getFullYear(), view.getMonth(), d));
    return list;
  }, [view]);

  const isEnabled = (date) => date >= minDate && date <= maxDate && diasAbiertos.includes(date.getDay());
  const canGoPrev = view > new Date(today.getFullYear(), today.getMonth(), 1);
  const canGoNext = new Date(view.getFullYear(), view.getMonth() + 1, 1) <= maxDate;
  const moveMonth = (delta) => setView((v) => new Date(v.getFullYear(), v.getMonth() + delta, 1));

  const navBtn =
    "flex h-9 w-9 items-center justify-center rounded-full border border-white/15 text-white/80 transition-colors hover:border-[#D5A153] hover:text-[#D5A153] disabled:pointer-events-none disabled:opacity-20";

  return (
    <div className="w-full">
      <div className="mb-5 flex items-center justify-between">
        <button type="button" onClick={() => moveMonth(-1)} disabled={!canGoPrev} aria-label="Mes anterior" className={navBtn}>
          <ChevronLeft size={18} />
        </button>
        <p className="font-cp-bold text-base uppercase tracking-[0.3rem] text-white md:text-lg" aria-live="polite">
          {MESES[view.getMonth()]} <span className="text-[#D5A153]">{view.getFullYear()}</span>
        </p>
        <button type="button" onClick={() => moveMonth(1)} disabled={!canGoNext} aria-label="Mes siguiente" className={navBtn}>
          <ChevronRight size={18} />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center md:gap-2">
        {DIAS.map((dia) => (
          <span key={dia} className="pb-2 font-futura-medium text-xs tracking-widest text-white/40">
            {dia}
          </span>
        ))}

        {cells.map((date, i) => {
          if (!date) return <span key={`vacio-${i}`} />;
          const enabled = isEnabled(date);
          const active = sameDay(date, selected);
          const isToday = sameDay(date, today);

          return (
            <button
              key={date.toISOString()}
              type="button"
              disabled={!enabled}
              onClick={() => onSelect(date)}
              aria-pressed={active}
              aria-label={date.toLocaleDateString("es-CR", { weekday: "long", day: "numeric", month: "long" })}
              className={`relative aspect-square rounded-md font-futura-medium text-sm transition-all duration-200 md:text-base
                ${active
                  ? "bg-[#72140A] text-white shadow-lg shadow-[#72140A]/40"
                  : enabled
                    ? "text-white hover:bg-white/10 hover:text-[#D5A153]"
                    : "cursor-not-allowed text-white/15"}`}
            >
              {date.getDate()}
              {isToday && (
                <span className="absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-[#D5A153]" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

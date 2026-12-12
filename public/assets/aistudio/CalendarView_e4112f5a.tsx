import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ComputedTrade } from '../types/trading';
import { formatCurrency, formatJalaliDate, round2 } from '../utils/calculations';
import { Lang, TEXT } from '../i18n/translations';

interface CalendarViewProps {
  trades: ComputedTrade[];
  useJalali: boolean;
  onOpenEditModal: (trade: ComputedTrade) => void;
  lang: Lang;
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  trades,
  useJalali,
  onOpenEditModal,
  lang,
}) => {
  const t = TEXT[lang];

  const initialMonth = useMemo(() => {
    if (trades.length > 0) {
      return trades[trades.length - 1].date.slice(0, 7);
    }
    return new Date().toISOString().slice(0, 7);
  }, [trades]);

  const [currentMonth, setCurrentMonth] = useState<string>(initialMonth);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const [year, month] = currentMonth.split('-').map(Number);

  const tradesByDay = useMemo(() => {
    const map = new Map<string, ComputedTrade[]>();
    for (const tr of trades) {
      const arr = map.get(tr.date) || [];
      arr.push(tr);
      map.set(tr.date, arr);
    }
    return map;
  }, [trades]);

  const weeks = useMemo(() => {
    const firstDay = new Date(Date.UTC(year, month - 1, 1));
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const startOffset = (firstDay.getUTCDay() + 1) % 7;

    const cells: Array<{ iso: string | null; dayNum: number | null; jalaliLabel: string }> = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push({ iso: null, dayNum: null, jalaliLabel: '' });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const jDate = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
        month: 'short',
        day: 'numeric',
      }).format(new Date(Date.UTC(year, month - 1, d, 12, 0, 0)));
      cells.push({ iso, dayNum: d, jalaliLabel: jDate });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ iso: null, dayNum: null, jalaliLabel: '' });
    }

    const chunked: Array<{
      days: typeof cells;
      weekPnl: number;
      weekTrades: number;
    }> = [];
    for (let i = 0; i < cells.length; i += 7) {
      const slice = cells.slice(i, i + 7);
      let weekPnl = 0;
      let weekTrades = 0;
      for (const c of slice) {
        if (c.iso) {
          const dayTrades = tradesByDay.get(c.iso) || [];
          weekTrades += dayTrades.length;
          weekPnl += dayTrades.reduce((s, tr) => s + tr.netPnl, 0);
        }
      }
      chunked.push({ days: slice, weekPnl: round2(weekPnl), weekTrades });
    }
    return chunked;
  }, [year, month, tradesByDay]);

  const monthSummary = useMemo(() => {
    const prefix = `${year}-${String(month).padStart(2, '0')}`;
    const mTrades = trades.filter((tr) => tr.date.startsWith(prefix));
    const netPnl = round2(mTrades.reduce((s, tr) => s + tr.netPnl, 0));
    const winDays = new Set<string>();
    const lossDays = new Set<string>();
    const daySums = new Map<string, number>();
    for (const tr of mTrades) {
      daySums.set(tr.date, (daySums.get(tr.date) || 0) + tr.netPnl);
    }
    for (const [d, v] of daySums.entries()) {
      if (v > 0) winDays.add(d);
      else if (v < 0) lossDays.add(d);
    }
    return {
      totalTrades: mTrades.length,
      netPnl,
      winDays: winDays.size,
      lossDays: lossDays.size,
    };
  }, [year, month, trades]);

  const shiftMonth = (delta: number) => {
    const d = new Date(Date.UTC(year, month - 1 + delta, 1));
    setCurrentMonth(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
    setSelectedDay(null);
  };

  const monthTitle = useMemo(() => {
    const d = new Date(Date.UTC(year, month - 1, 15));
    const greg = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(d);
    const jal = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { month: 'long', year: 'numeric' }).format(d);
    return useJalali ? `${jal} (${greg})` : greg;
  }, [year, month, useJalali]);

  const selectedDayTrades = selectedDay ? tradesByDay.get(selectedDay) || [] : [];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">
      <div className="xl:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="p-1.5 border border-slate-200 dark:border-slate-800 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            >
              {lang === 'fa' ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">{monthTitle}</h2>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="p-1.5 border border-slate-200 dark:border-slate-800 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            >
              {lang === 'fa' ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
          </div>

          <div className="flex items-center gap-4 text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              {t.calendar.monthTrades}{' '}
              <strong className="text-slate-800 dark:text-slate-200">{monthSummary.totalTrades}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">|</span>
            <span className="text-slate-500 dark:text-slate-400">
              {t.calendar.winLossDays}{' '}
              <strong className="text-emerald-600 dark:text-emerald-400">{monthSummary.winDays}</strong>
              {' / '}
              <strong className="text-rose-600 dark:text-rose-400">{monthSummary.lossDays}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">|</span>
            <span
              dir="ltr"
              className={`font-mono-num font-bold ${
                monthSummary.netPnl >= 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {formatCurrency(monthSummary.netPnl, true)}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[680px]">
            <div className="grid grid-cols-8 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
              {t.calendar.weekdays.map((w) => (
                <div key={w} className="py-2.5 px-2 text-center border-e border-slate-200 dark:border-slate-800">
                  {w}
                </div>
              ))}
              <div className="py-2.5 px-2 text-center text-sky-700 dark:text-sky-400">{t.calendar.weekTotal}</div>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {weeks.map((wk, wIdx) => (
                <div key={wIdx} className="grid grid-cols-8">
                  {wk.days.map((cell, cIdx) => {
                    if (!cell.iso) {
                      return (
                        <div
                          key={cIdx}
                          className="min-h-[86px] bg-slate-50/40 dark:bg-slate-950/40 border-e border-slate-200 dark:border-slate-800"
                        />
                      );
                    }
                    const dayTrades = tradesByDay.get(cell.iso) || [];
                    const dayPnl = round2(dayTrades.reduce((s, tr) => s + tr.netPnl, 0));
                    const isSelected = selectedDay === cell.iso;

                    let bgTint = 'bg-white dark:bg-slate-900';
                    if (dayTrades.length > 0) {
                      bgTint =
                        dayPnl > 0
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/25'
                          : dayPnl < 0
                          ? 'bg-rose-50/70 dark:bg-rose-950/25'
                          : 'bg-amber-50/50 dark:bg-amber-950/20';
                    }

                    return (
                      <button
                        key={cell.iso}
                        type="button"
                        onClick={() => setSelectedDay(cell.iso)}
                        className={`min-h-[86px] p-2 border-e border-slate-200 dark:border-slate-800 flex flex-col justify-between text-start transition-colors ${bgTint} ${
                          isSelected
                            ? 'outline-2 -outline-offset-2 outline-sky-600 dark:outline-sky-400 z-10'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="flex items-center justify-between w-full text-[11px]">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">
                            {useJalali ? cell.jalaliLabel : cell.dayNum}
                          </span>
                          {!useJalali && lang === 'fa' && (
                            <span className="text-[10px] text-slate-400">{cell.jalaliLabel}</span>
                          )}
                        </div>

                        {dayTrades.length > 0 ? (
                          <div className="w-full text-end mt-2">
                            <div
                              dir="ltr"
                              className={`font-mono-num text-xs font-bold ${
                                dayPnl > 0
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : dayPnl < 0
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {formatCurrency(dayPnl, true)}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 text-start mt-0.5">
                              {t.calendar.tradesCount(dayTrades.length)}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[10px] text-slate-300 dark:text-slate-700">—</span>
                        )}
                      </button>
                    );
                  })}

                  <div className="min-h-[86px] p-2 bg-slate-50/70 dark:bg-slate-950/60 flex flex-col justify-center items-center text-center">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      {t.calendar.weekLabel(wIdx + 1)}
                    </span>
                    <span
                      dir="ltr"
                      className={`font-mono-num text-xs font-bold ${
                        wk.weekPnl > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : wk.weekPnl < 0
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-slate-400'
                      }`}
                    >
                      {wk.weekTrades > 0 ? formatCurrency(wk.weekPnl, true) : '$0.00'}
                    </span>
                    <span className="text-[10px] text-slate-400 mt-0.5">
                      {t.calendar.tradesCount(wk.weekTrades)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Selected Day Trades Drawer */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-1">
          {t.calendar.dayDetails}
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
          {selectedDay
            ? useJalali
              ? formatJalaliDate(selectedDay)
              : selectedDay
            : t.calendar.pickDay}
        </p>

        {!selectedDay ? (
          <div className="py-10 text-center text-xs text-slate-400">{t.calendar.emptySelect}</div>
        ) : selectedDayTrades.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">{t.calendar.emptyDay}</div>
        ) : (
          <div className="space-y-3">
            {selectedDayTrades.map((tr) => (
              <div
                key={tr.id}
                onClick={() => onOpenEditModal(tr)}
                className="p-3 border border-slate-200 dark:border-slate-800 rounded-md hover:border-sky-400 cursor-pointer transition-colors"
              >
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-mono-num font-bold text-slate-900 dark:text-slate-100">
                    {tr.symbol} · {tr.direction}
                  </span>
                  <span
                    dir="ltr"
                    className={`font-mono-num font-bold ${
                      tr.netPnl >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {formatCurrency(tr.netPnl, true)}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {tr.setup} · {t.calendar.qtyLabel} {tr.volume}
                </div>
                {tr.notes && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1.5 line-clamp-2">
                    {tr.notes}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

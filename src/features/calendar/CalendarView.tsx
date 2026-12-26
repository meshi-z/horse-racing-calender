import * as React from "react";
import { GradeBadge } from "@/components/shared/GradeBadge";
import { RaceDetailDialog } from "@/components/shared/RaceDetailDialog";
import { YearSelector } from "@/components/shared/YearSelector";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  getCalendarDays,
  type CalendarDay,
} from "@/libs/calendar";
import { formatLocalDate, formatLocalTime, formatYearMonth, getRaceLocalDate } from "@/libs/date";
import { useTranslation, CALENDAR_WEEKDAYS_BY_LANG } from "@/libs/i18n";
import { getLocalizedText } from "@/libs/raceLanguage";
import { cn } from "@/libs/utils";
import { useRaceStore } from "@/store/useRaceStore";
import type { Race } from "@/types/race";
import { ChevronLeft, ChevronRight, Trophy } from "lucide-react";

export interface CalendarViewProps {
  races: Race[];
  className?: string;
}

/**
 * 月間カレンダービューコンポーネント (PRD 4.1, 4.2 準拠)
 * デスクトップ/タブレット閲覧を主眼とし、月曜始まりの7列グリッドで当月の開催日程を俯瞰する。
 */
export function CalendarView({ races, className }: CalendarViewProps) {
  const currentYearMonth = useRaceStore((state) => state.currentYearMonth);
  const availableYears = useRaceStore((state) => state.availableYears);
  const nextMonth = useRaceStore((state) => state.nextMonth);
  const prevMonth = useRaceStore((state) => state.prevMonth);
  const goToCurrentMonth = useRaceStore((state) => state.goToCurrentMonth);
  const { language, t } = useTranslation();

  const minYear = Math.min(...availableYears);
  const maxYear = Math.max(...availableYears);
  const isPrevDisabled = currentYearMonth.year <= minYear && currentYearMonth.month <= 1;
  const isNextDisabled = currentYearMonth.year >= maxYear && currentYearMonth.month >= 12;

  // 詳細ダイアログ管理
  const [selectedRace, setSelectedRace] = React.useState<Race | null>(null);
  const [dialogOpen, setDialogOpen] = React.useState(false);

  // 月曜始まりのカレンダーグリッド日付配列を取得
  const calendarDays = React.useMemo(() => {
    return getCalendarDays(currentYearMonth.year, currentYearMonth.month);
  }, [currentYearMonth.year, currentYearMonth.month]);

  // 日付ごとのレース辞書（高速ルックアップ用、ローカルタイムゾーン考慮: Issue #283）
  const racesByDate = React.useMemo(() => {
    const map = new Map<string, Race[]>();
    for (const race of races) {
      const localDate = getRaceLocalDate(race);
      const list = map.get(localDate);
      if (list) {
        list.push(race);
      } else {
        map.set(localDate, [race]);
      }
    }
    // 各日付のレースを発走時刻順にソート
    for (const list of map.values()) {
      list.sort((a, b) => a.start_time.localeCompare(b.start_time));
    }
    return map;
  }, [races]);

  // 当月のレース総数（ローカルタイムゾーン考慮: Issue #283）
  const currentMonthRaceCount = React.useMemo(() => {
    return races.filter((race) => {
      const localDate = getRaceLocalDate(race);
      const [y, m] = localDate.split("-");
      return (
        parseInt(y, 10) === currentYearMonth.year &&
        parseInt(m, 10) === currentYearMonth.month
      );
    }).length;
  }, [races, currentYearMonth.year, currentYearMonth.month]);

  const handleRaceSelect = (race: Race) => {
    setSelectedRace(race);
    setDialogOpen(true);
  };

  const handleKeyDown = (e: React.KeyboardEvent, race: Race) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      handleRaceSelect(race);
    }
  };

  const weekdays = CALENDAR_WEEKDAYS_BY_LANG[language];
  const yearMonthTitle = formatYearMonth(currentYearMonth.year, currentYearMonth.month, language);

  return (
    <div className={cn("space-y-4", className)}>
      {/* ナビゲーションヘッダー */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-card p-3 rounded-lg border shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              onClick={prevMonth}
              disabled={isPrevDisabled}
              aria-label={t("calendar.prevMonth")}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs font-medium"
              onClick={goToCurrentMonth}
              aria-label={t("calendar.todayAria")}
            >
              {t("calendar.today")}
            </Button>
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              onClick={nextMonth}
              disabled={isNextDisabled}
              aria-label={t("calendar.nextMonth")}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>

          <div className="flex items-center gap-2">
            <h2 className="text-base sm:text-lg font-bold tracking-tight">
              {yearMonthTitle}
            </h2>
            <Badge variant="secondary" className="text-xs">
              {t("calendar.monthRaces", { count: currentMonthRaceCount })}
            </Badge>
          </div>
        </div>

        {/* 年度切り替えセレクター */}
        <div className="flex items-center">
          <YearSelector />
        </div>
      </div>

      {/* カレンダーテーブル */}
      <div className="rounded-lg border bg-card shadow-sm overflow-hidden">
        {/* 曜日ヘッダー (月曜始まり) */}
        <div className="grid grid-cols-7 border-b text-center text-xs font-semibold bg-muted/40 py-2">
          {weekdays.map((weekday, idx) => {
            const isSat = idx === 5;
            const isSun = idx === 6;
            return (
              <div
                key={weekday}
                className={cn(
                  "py-0.5",
                  isSat && "text-blue-600 dark:text-blue-400 font-bold",
                  isSun && "text-rose-600 dark:text-rose-400 font-bold"
                )}
                aria-label={language === "ja" ? `${weekday}曜日` : weekday}
              >
                {weekday}
              </div>
            );
          })}
        </div>

        {/* 7列グリッド */}
        <div
          role="grid"
          aria-label={`${yearMonthTitle} ${language === "en" ? "Calendar" : "カレンダー"}`}
          className="grid grid-cols-7 divide-x divide-y border-b"
        >
          {calendarDays.map((day: CalendarDay) => {
            const dayRaces = racesByDate.get(day.date) || [];
            const hasRaces = dayRaces.length > 0;
            const formattedDayDate = formatLocalDate(day.date, language);

            return (
              <div
                key={day.date}
                role="gridcell"
                aria-label={`${formattedDayDate} ${hasRaces ? `(${dayRaces.length})` : ""}`}
                className={cn(
                  "min-h-[105px] sm:min-h-[120px] p-1 sm:p-1.5 flex flex-col transition-colors",
                  !day.isCurrentMonth && "bg-muted/30 text-muted-foreground/50 opacity-60",
                  day.isCurrentMonth && "bg-background",
                  day.isToday && "ring-2 ring-primary ring-inset bg-primary/[0.03]"
                )}
              >
                {/* 日付ヘッダー（数字 & 本日バッジ） */}
                <div className="flex items-center justify-between mb-1">
                  <span
                    className={cn(
                      "text-xs font-medium px-1 rounded",
                      day.isToday && "bg-primary text-primary-foreground font-bold",
                      !day.isToday && day.isSaturday && day.isCurrentMonth && "text-blue-600 dark:text-blue-400 font-semibold",
                      !day.isToday && day.isSunday && day.isCurrentMonth && "text-rose-600 dark:text-rose-400 font-semibold"
                    )}
                  >
                    {day.day}
                  </span>
                  {hasRaces && (
                    <span className="text-[10px] text-muted-foreground font-medium hidden sm:inline">
                      {t("calendar.daysCount", { count: dayRaces.length })}
                    </span>
                  )}
                </div>

                {/* 該当日のレース一覧 */}
                <div className="flex-1 space-y-1 overflow-y-auto max-h-[120px] pr-0.5">
                  {dayRaces.map((race) => {
                    const localTime = formatLocalTime(race.start_time);
                    const raceName = getLocalizedText(race.name, language);
                    const courseName = race.course[language] || race.course.en || race.course.ja;
                    const rescheduledTag = race.is_rescheduled
                      ? language === "en"
                        ? " (Rescheduled)"
                        : language === "fr"
                        ? " (Reporté)"
                        : "（代替開催）"
                      : "";
                    const viewDetailText =
                      language === "en"
                        ? "View Details"
                        : language === "fr"
                        ? "Voir les détails"
                        : "詳細を表示";
                    const winnerName = race.winner
                      ? race.winner.name[language] || race.winner.name.en || race.winner.name.ja
                      : null;

                    return (
                      <button
                        key={race.id}
                        type="button"
                        onClick={() => handleRaceSelect(race)}
                        onKeyDown={(e) => handleKeyDown(e, race)}
                        aria-haspopup="dialog"
                        aria-label={`${raceName}${rescheduledTag}${winnerName ? ` (${t("winner.horseName")}: ${winnerName})` : ""} ${viewDetailText}`}
                        className={cn(
                          "w-full text-left p-1 sm:p-1.5 rounded border bg-card hover:bg-accent hover:border-primary/50 transition-all",
                          race.is_rescheduled ? "border-amber-400/80 dark:border-amber-700/80 bg-amber-50/20" : "border-border/80",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          "flex flex-col gap-0.5 shadow-2xs group"
                        )}
                      >
                        <div className="flex items-center gap-1 flex-wrap">
                          <GradeBadge
                            grade={race.grade}
                            className="text-[9px] px-1 py-0 h-3.5 shrink-0"
                          />
                          {race.country_code && (
                            <span
                              className={cn(
                                "text-[8px] px-1 py-0.5 rounded font-mono font-bold leading-none border",
                                race.country_code === "FR"
                                  ? "text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800"
                                  : race.country_code === "GB"
                                  ? "text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800"
                                  : race.country_code === "US"
                                  ? "text-blue-800 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800"
                                  : race.country_code === "HK"
                                  ? "text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800"
                                  : race.country_code === "IE"
                                  ? "text-green-800 dark:text-green-300 bg-green-50 dark:bg-green-950/40 border-green-200 dark:border-green-800"
                                  : race.country_code === "AU"
                                  ? "text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800"
                                  : race.country_code === "SA"
                                  ? "text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 border-teal-200 dark:border-teal-800"
                                  : "text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800"
                              )}
                            >
                              {race.country_code}
                            </span>
                          )}
                          <span
                            className={cn(
                              "text-[8px] px-1 py-0.5 rounded font-mono font-bold leading-none",
                              race.organization === "jra"
                                ? "text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40"
                                : race.organization === "france_galop"
                                ? "text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40"
                                : race.organization === "bha"
                                ? "text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40"
                                : race.organization === "equibase"
                                ? "text-blue-800 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40"
                                : race.organization === "hkjc"
                                ? "text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/40"
                                : race.organization === "hri"
                                ? "text-green-800 dark:text-green-300 bg-green-50 dark:bg-green-950/40"
                                : race.organization === "racing_australia"
                                ? "text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40"
                                : race.organization === "jcsa"
                                ? "text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40"
                                : "text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40"
                            )}
                          >
                            {race.organization === "france_galop" ? "FRANCE" : race.organization === "racing_australia" ? "AUS" : race.organization.toUpperCase()}
                          </span>
                          {race.is_rescheduled && (
                            <Badge
                              variant="outline"
                              className="text-[8px] px-1 py-0 h-3.5 border-amber-500 text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 shrink-0 font-medium"
                            >
                              {t("calendar.rescheduledShort")}
                            </Badge>
                          )}
                          {race.is_time_confirmed && localTime && (
                            <span className="text-[10px] text-muted-foreground font-mono leading-none">
                              {localTime}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] sm:text-xs font-bold leading-tight truncate group-hover:text-primary transition-colors">
                          {raceName}
                        </div>
                        {winnerName && (
                          <div
                            className="flex items-center gap-1 text-[10px] text-amber-700 dark:text-amber-400 font-semibold truncate leading-tight"
                            data-testid="calendar-winner"
                          >
                            <Trophy className="h-2.5 w-2.5 shrink-0 text-amber-600 dark:text-amber-400" />
                            <span className="truncate">{winnerName}</span>
                          </div>
                        )}
                        <div className="text-[10px] text-muted-foreground truncate hidden sm:block">
                          {courseName} · {race.distance}m
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* レース詳細モーダル */}
      <RaceDetailDialog
        race={selectedRace}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
      />
    </div>
  );
}

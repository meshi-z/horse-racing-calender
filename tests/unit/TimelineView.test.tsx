import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { TimelineView } from "../../src/features/timeline/TimelineView";
import { useRaceStore } from "../../src/store/useRaceStore";
import { useLanguageStore } from "../../src/store/useLanguageStore";
import type { Race } from "../../src/types/race";

const mockRaces: Race[] = [
  {
    id: "2026-jra-g3-01",
    organization: "jra",
    name: { ja: "スポーツニッポン賞京都金杯", en: "Kyoto Kimpai" },
    grade: "G3",
    date: "2026-01-04",
    start_time: "2026-01-04T06:45:00.000Z",
    is_time_confirmed: false,
    course: { ja: "京都", en: "Kyoto" },
    distance: 1600,
    track_type: "turf",
    sex_constraint: "none",
    age_constraint: "4yo_and_up",
    handicap: { code: "set_weight", ja: "別定", en: "Set Weight" },
  },
  {
    id: "2026-jra-g3-02",
    organization: "jra",
    name: { ja: "日刊スポーツ賞中山金杯", en: "Nakayama Kimpai" },
    grade: "G3",
    date: "2026-01-04",
    start_time: "2026-01-04T06:40:00.000Z",
    is_time_confirmed: false,
    course: { ja: "中山", en: "Nakayama" },
    distance: 2000,
    track_type: "turf",
    sex_constraint: "none",
    age_constraint: "4yo_and_up",
    handicap: { code: "handicap", ja: "ハンデ", en: "Handicap" },
  },
  {
    id: "2026-jra-g1-01",
    organization: "jra",
    name: { ja: "フェブラリーステークス", en: "February Stakes" },
    grade: "G1",
    date: "2026-02-22",
    start_time: "2026-02-22T06:40:00.000Z",
    is_time_confirmed: false,
    course: { ja: "東京", en: "Tokyo" },
    distance: 1600,
    track_type: "dirt",
    sex_constraint: "none",
    age_constraint: "4yo_and_up",
    handicap: { code: "weight_for_age", ja: "定量", en: "Weight for Age" },
  },
];

describe("TimelineView", () => {
  beforeEach(() => {
    useLanguageStore.setState({ language: "ja" });
    useRaceStore.setState({
      filters: {
        organizations: [],
        searchQuery: "",
        grades: [],
        trackTypes: [],
        sexConstraints: [],
        ageConstraints: [],
        courses: [],
        distanceCategories: [],
        yearMonth: null,
      },
    });
  });

  it("レース開催日ごとにグループ化され、各日付ヘッダーが表示されること", () => {
    render(<TimelineView races={mockRaces} />);

    // 2026年1月4日(日)のヘッダーとレース数
    expect(screen.getByRole("heading", { name: /2026年1月4日/ })).toBeInTheDocument();
    expect(screen.getByText("(2レース)")).toBeInTheDocument();

    // 2026年2月22日(日)のヘッダーとレース数
    expect(screen.getByRole("heading", { name: /2026年2月22日/ })).toBeInTheDocument();
    expect(screen.getByText("(1レース)")).toBeInTheDocument();

    // 各レースのカードが描画されていること
    expect(screen.getByText("スポーツニッポン賞京都金杯")).toBeInTheDocument();
    expect(screen.getByText("日刊スポーツ賞中山金杯")).toBeInTheDocument();
    expect(screen.getByText("フェブラリーステークス")).toBeInTheDocument();
  });

  it("フィルタ結果が 0 件の場合、空状態プレースホルダーとリセットボタンが表示されること", () => {
    const resetFiltersSpy = vi.spyOn(useRaceStore.getState(), "resetFilters");
    render(<TimelineView races={[]} />);

    expect(screen.getByText("該当するレースがありません")).toBeInTheDocument();
    expect(
      screen.getByText("検索キーワードやフィルター条件を変更するか、条件のリセットをお試しください。")
    ).toBeInTheDocument();

    const resetButton = screen.getByRole("button", { name: /フィルターをリセット/ });
    expect(resetButton).toBeInTheDocument();

    fireEvent.click(resetButton);
    expect(resetFiltersSpy).toHaveBeenCalled();
  });

  it("アクセシビリティ: feed ロールとセクションの見出しが関連付けられていること", () => {
    render(<TimelineView races={mockRaces} />);

    const feed = screen.getByRole("feed", { name: "重賞レース タイムライン" });
    expect(feed).toBeInTheDocument();

    // 各セクションの aria-labelledby 検証
    const section1 = feed.querySelector('section[aria-labelledby="heading-date-2026-01-04"]');
    expect(section1).toBeInTheDocument();
  });

  it("代替開催レースが含まれる場合、新日程グループに代替開催バッジ付きで表示されること", () => {
    const rescheduledRaces: Race[] = [
      {
        ...mockRaces[2],
        date: "2026-02-23", // 2/22(日) から 2/23(月) に順延
        start_time: "2026-02-23T06:40:00.000Z",
        is_rescheduled: true,
        original_date: "2026-02-22",
      },
    ];

    render(<TimelineView races={rescheduledRaces} />);

    // 順延後の日付ヘッダー
    expect(screen.getByRole("heading", { name: /2026年2月23日/ })).toBeInTheDocument();
    // 代替開催バッジ
    expect(screen.getByText("代替開催")).toBeInTheDocument();
    // 当初予定からの順延案内
    expect(screen.getByText(/当初予定: 2026年2月22日\(日\) から順延/)).toBeInTheDocument();
  });

  it("初期表示時に今日以降の直近レース日付セクションへ自動スクロールされること", () => {
    // 仮想時刻を 2026-02-01 に設定（2026-02-22 のレースが直近となる）
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-02-01T00:00:00.000Z"));

    const scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    render(<TimelineView races={mockRaces} />);

    // setTimeout を進める
    vi.runAllTimers();

    // 2026-02-22 のセクション要素を取得
    const targetSection = document.getElementById("section-date-2026-02-22");
    expect(targetSection).toBeInTheDocument();
    expect(targetSection).toHaveClass("scroll-mt-16");

    // scrollIntoView が呼び出されたことを確認
    expect(scrollIntoViewMock).toHaveBeenCalledWith(
      expect.objectContaining({
        block: "start",
      })
    );

    vi.useRealTimers();
  });

  it("当日のレースがある場合、日付ヘッダーおよび対象レースカードが強調（本日開催バッジ・ハイライト）表示されること", () => {
    // 仮想時刻を 2026-01-04 (当日) に設定
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 4, 10, 0, 0));

    render(<TimelineView races={mockRaces} />);

    // 日付ヘッダーおよびカード内の「本日開催」バッジが表示されること
    const todayBadges = screen.getAllByText("本日開催");
    expect(todayBadges.length).toBeGreaterThanOrEqual(1);

    // 2026-01-04 のセクションヘッダーが強調スタイル（border-primary/30）を持つこと
    const section = document.getElementById("section-date-2026-01-04");
    expect(section).toBeInTheDocument();
    const dateHeader = section?.querySelector(".sticky");
    expect(dateHeader).toHaveClass("border-primary/30");

    vi.useRealTimers();
  });

  it("日付ヘッダーにFilterBar高さに連動するsticky topオフセットおよびz-20が設定されていること", () => {
    render(<TimelineView races={mockRaces} />);

    const feed = screen.getByRole("feed", { name: "重賞レース タイムライン" });
    const section = feed.querySelector("#section-date-2026-01-04");
    expect(section).toBeInTheDocument();

    const dateHeader = section?.querySelector(".sticky");
    expect(dateHeader).toBeInTheDocument();
    expect(dateHeader).toHaveClass("z-20");
    // jsdom 31 は getComputedStyle() で calc() を 56px に解決するため、インライン style の式を直接検証する
    expect((dateHeader as HTMLElement).style.top).toBe(
      "calc(3.5rem + var(--filterbar-height, 0px))"
    );
  });

  describe("今日へ戻るジャンプボタン (Issue #9, Issue #272)", () => {
    it("レースが存在する場合にジャンプボタンが配置され、クリックするとターゲットへスクロールすること", () => {
      const scrollIntoViewMock = vi.fn();
      Element.prototype.scrollIntoView = scrollIntoViewMock;

      // 2026-01-04 当日に設定
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 0, 4, 10, 0, 0));

      render(<TimelineView races={mockRaces} />);

      const jumpButton = screen.getByRole("button", { name: "今日開催のレースへジャンプ" });
      expect(jumpButton).toBeInTheDocument();
      expect(screen.getByText("今日へ戻る")).toBeInTheDocument();

      // ボタンをクリック
      fireEvent.click(jumpButton);

      expect(scrollIntoViewMock).toHaveBeenCalledWith(
        expect.objectContaining({
          block: "start",
        })
      );

      vi.useRealTimers();
    });

    it("スクロール途中のレイアウトシフトにより途中で停止しても自動再スクロール補正が行われ、1回のクリックで到達すること (Issue #272)", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 0, 4, 10, 0, 0));

      render(<TimelineView races={mockRaces} />);
      act(() => {
        vi.runAllTimers();
      });

      const targetSection = document.getElementById("section-date-2026-01-04")!;
      expect(targetSection).toBeInTheDocument();

      // 初期状態: ターゲットが 1800px 下方に離れている状態をシミュレート
      let simulatedTop = 1800;
      vi.spyOn(targetSection, "getBoundingClientRect").mockImplementation(
        () =>
          ({
            top: simulatedTop,
            bottom: simulatedTop + 300,
            height: 300,
            left: 0,
            right: 800,
            width: 800,
            x: 0,
            y: simulatedTop,
            toJSON: () => {},
          }) as DOMRect
      );

      let scrollCallCount = 0;
      const scrollIntoViewMock = vi.fn().mockImplementation(() => {
        scrollCallCount += 1;
        if (scrollCallCount === 1) {
          // 1回目のスクロール: 途中のセクション展開（レイアウトシフト）により top: 550px で途中停止した状態を再現
          simulatedTop = 550;
        } else {
          // 2回目（自動補正スクロール）: 目標位置 (expectedTop = 68px) に到達
          simulatedTop = 68;
        }
      });
      targetSection.scrollIntoView = scrollIntoViewMock;

      const jumpButton = screen.getByRole("button", { name: "今日開催のレースへジャンプ" });
      fireEvent.click(jumpButton);

      // クリック直後に1回目の scrollIntoView が呼ばれ、途中 (550px) まで進む
      expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);
      expect(simulatedTop).toBe(550);

      // 120ms (60ms * 2ステップ) 経過でスクロール停止 & 未到達が検知され、自動的に2回目のスクロール補正が発火する
      act(() => {
        vi.advanceTimersByTime(150);
      });

      expect(scrollIntoViewMock).toHaveBeenCalledTimes(2);
      expect(simulatedTop).toBe(68);

      // 到達後はタイマーを進めても余計な再スクロールが呼ばれないこと
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(scrollIntoViewMock).toHaveBeenCalledTimes(2);

      vi.useRealTimers();
    });

    it("スクロール補正中にユーザーが手動スクロール操作（wheel）を行った場合は自動補正が即座に中断されること (Issue #272)", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 0, 4, 10, 0, 0));

      render(<TimelineView races={mockRaces} />);
      act(() => {
        vi.runAllTimers();
      });

      const targetSection = document.getElementById("section-date-2026-01-04")!;
      let simulatedTop = 1200;
      vi.spyOn(targetSection, "getBoundingClientRect").mockImplementation(
        () =>
          ({
            top: simulatedTop,
            bottom: simulatedTop + 300,
            height: 300,
            left: 0,
            right: 800,
            width: 800,
            x: 0,
            y: simulatedTop,
            toJSON: () => {},
          }) as DOMRect
      );

      const scrollIntoViewMock = vi.fn().mockImplementation(() => {
        simulatedTop = 500;
      });
      targetSection.scrollIntoView = scrollIntoViewMock;

      const jumpButton = screen.getByRole("button", { name: "今日開催のレースへジャンプ" });
      fireEvent.click(jumpButton);
      expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);

      // ユーザーが手動でホイール操作を行う
      fireEvent.wheel(window);

      // タイマーを進めても自動補正は中断されており再発火しないこと
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);

      vi.useRealTimers();
    });

    it("当日以降のレースがない場合は'直近のレースへ'ボタンが表示されること", () => {
      // 2027年に設定（全レースが過去）
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2027, 0, 1));

      render(<TimelineView races={mockRaces} />);

      const jumpButton = screen.getByRole("button", { name: "直近のレースへジャンプ" });
      expect(jumpButton).toBeInTheDocument();
      expect(screen.getByText("直近のレースへ")).toBeInTheDocument();

      vi.useRealTimers();
    });

    it("IntersectionObserver でターゲットが画面外の場合にボタンが表示クラスを持つこと", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 0, 4, 10, 0, 0));
      try {
        let observerCallback: IntersectionObserverCallback = () => {};
        class MockIntersectionObserver {
          constructor(cb: IntersectionObserverCallback) {
            observerCallback = cb;
          }
          observe = vi.fn();
          disconnect = vi.fn();
          unobserve = vi.fn();
        }
        window.IntersectionObserver = MockIntersectionObserver as unknown as typeof IntersectionObserver;

        render(<TimelineView races={mockRaces} />);

        const container = screen.getByTestId("jump-to-today-container");
        // 初期状態は isTargetVisible = true (非表示クラス opacity-0)
        expect(container).toHaveClass("opacity-0");

        // ターゲットが画面外に出た（isIntersecting: false）を通知
        act(() => {
          observerCallback(
            [{ isIntersecting: false } as IntersectionObserverEntry],
            {} as IntersectionObserver
          );
        });

        // 表示クラス（opacity-100）に切り替わること
        expect(container).toHaveClass("opacity-100");
        // 下部固定フッターとの被りを防止する位置クラス（bottom-14 sm:bottom-16）を持つこと (Issue #140)
        expect(container).toHaveClass("bottom-14");
        expect(container).toHaveClass("sm:bottom-16");
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe("多言語表示 (en)", () => {
    beforeEach(() => {
      useLanguageStore.setState({ language: "en" });
    });

    it("英語モード時に日付ヘッダーが英語フォーマットで表示されること", () => {
      render(<TimelineView races={mockRaces} />);

      expect(screen.getAllByText("Sun, Jan 4, 2026").length).toBeGreaterThan(0);
      expect(screen.getAllByText("Sun, Feb 22, 2026").length).toBeGreaterThan(0);
      expect(screen.getByText("(2 Races)")).toBeInTheDocument();
      expect(screen.getByText("(1 Races)")).toBeInTheDocument();
    });

    it("英語モード時に空状態が英語で表示されること", () => {
      render(<TimelineView races={[]} />);

      expect(screen.getByText("No races found")).toBeInTheDocument();
      expect(
        screen.getByText("Try changing keywords/filter criteria or reset filters.")
      ).toBeInTheDocument();
      expect(screen.getByText("Reset Filters")).toBeInTheDocument();
    });
  });

  describe("年度境界ディバイダー & クロスイヤー表示 (2026年 -> 2027年)", () => {
    const crossYearRaces: Race[] = [
      ...mockRaces,
      {
        id: "2026-jra-g1-99",
        organization: "jra",
        name: { ja: "有馬記念", en: "Arima Kinen" },
        grade: "G1",
        date: "2026-12-27",
        start_time: "2026-12-27T06:25:00.000Z",
        is_time_confirmed: false,
        course: { ja: "中山", en: "Nakayama" },
        distance: 2500,
        track_type: "turf",
        sex_constraint: "none",
        age_constraint: "3yo_and_up",
        handicap: { code: "weight_for_age", ja: "定量", en: "Weight for Age" },
      },
      {
        id: "2027-jra-g3-01",
        organization: "jra",
        name: { ja: "中山金杯（2027）", en: "Nakayama Kimpai 2027" },
        grade: "G3",
        date: "2027-01-05",
        start_time: "2027-01-05T06:45:00.000Z",
        is_time_confirmed: false,
        course: { ja: "中山", en: "Nakayama" },
        distance: 2000,
        track_type: "turf",
        sex_constraint: "none",
        age_constraint: "4yo_and_up",
        handicap: { code: "handicap", ja: "ハンデ", en: "Handicap" },
      },
    ];

    it("年度が切り替わる境界に年度セパレーター（Year Divider）が表示されること", () => {
      render(<TimelineView races={crossYearRaces} />);

      const divider = screen.getByTestId("year-divider-2027");
      expect(divider).toBeInTheDocument();
      expect(divider).toHaveTextContent("2027年 シーズン");
    });

    it("最上部・最下部に前後年度オンデマンド取得用のセンチネルが配置されていること", () => {
      render(<TimelineView races={crossYearRaces} />);

      expect(screen.getByTestId("timeline-top-sentinel")).toBeInTheDocument();
      expect(screen.getByTestId("timeline-bottom-sentinel")).toBeInTheDocument();
    });

    it("2027年度セクションを表示・スクロールしても URL に ?year=2027 が付与されないこと (Issue #331)", () => {
      window.history.replaceState(null, "", "/");
      render(<TimelineView races={crossYearRaces} />);

      expect(document.querySelectorAll("[data-year-anchor]")).toHaveLength(0);
      expect(new URLSearchParams(window.location.search).get("year")).toBeNull();
    });

    it("2027年度のみロード済みの状態で先頭センチネルが交差した際、前年度(2026年)がオンデマンド取得されスクロール位置が補正されること (Issue #331)", () => {
      const only2027Races: Race[] = [crossYearRaces[crossYearRaces.length - 1]];
      const fetchSpy = vi.fn().mockResolvedValue([]);
      useRaceStore.setState({
        selectedYear: 2027,
        availableYears: [2026, 2027],
        loadedYears: [2027],
        fetchRacesForYear: fetchSpy,
      });

      const observers = new Map<Element, IntersectionObserverCallback>();
      const originalIO = window.IntersectionObserver;
      window.IntersectionObserver = class {
        cb: IntersectionObserverCallback;
        el: Element | null = null;
        constructor(cb: IntersectionObserverCallback) {
          this.cb = cb;
        }
        observe(el: Element) {
          this.el = el;
          observers.set(el, this.cb);
        }
        unobserve(el: Element) {
          observers.delete(el);
        }
        disconnect() {
          if (this.el) observers.delete(this.el);
        }
      } as unknown as typeof IntersectionObserver;

      const scrollBySpy = vi.spyOn(window, "scrollBy").mockImplementation(() => {});

      try {
        const { rerender } = render(<TimelineView races={only2027Races} />);
        const anchor2027 = document.getElementById("section-date-2027-01-05")!;
        let simulatedTop = 80;
        vi.spyOn(anchor2027, "getBoundingClientRect").mockImplementation(
          () => ({ top: simulatedTop, bottom: simulatedTop + 200, height: 200, left: 0, right: 0, width: 0, x: 0, y: simulatedTop, toJSON: () => ({}) }) as DOMRect
        );
        window.dispatchEvent(new Event("scroll"));

        const topSentinel = screen.getByTestId("timeline-top-sentinel");
        const topCallback = observers.get(topSentinel);
        expect(topCallback).toBeDefined();

        topCallback!(
          [{ isIntersecting: true, target: topSentinel } as unknown as IntersectionObserverEntry],
          {} as IntersectionObserver
        );
        expect(fetchSpy).toHaveBeenCalledWith(2026);

        // 2026年度データが先頭に結合された後のレイアウトシフト補正を検証
        simulatedTop = 1280;
        rerender(<TimelineView races={crossYearRaces} />);
        expect(scrollBySpy).toHaveBeenCalledWith(0, 1200);

        // 同一年度内でのフィルター解除（先頭日付が若返るが minLoadedYear は変わらないケース）では scrollBy が誤発火しないこと
        // 2026年は未ロード（前年度取得待ち）のまま、2027年内で基準セクション(3/1)を残して位置がずれる状況を再現し、
        // 旧条件(firstDate比較)なら scrollBy が呼ばれて失敗するようにする
        scrollBySpy.mockClear();
        const jan2027 = crossYearRaces[crossYearRaces.length - 1];
        const mar2027: Race = {
          ...jan2027,
          id: "2027-jra-g3-99",
          date: "2027-03-01",
          start_time: "2027-03-01T06:45:00.000Z",
        };
        act(() => {
          useRaceStore.setState({ loadedYears: [2027] });
        });
        rerender(<TimelineView races={[mar2027]} />);
        const anchorMar = document.getElementById("section-date-2027-03-01")!;
        let topMar = 80;
        vi.spyOn(anchorMar, "getBoundingClientRect").mockImplementation(
          () => ({ top: topMar, bottom: topMar + 200, height: 200, left: 0, right: 0, width: 0, x: 0, y: topMar, toJSON: () => ({}) }) as DOMRect
        );
        window.dispatchEvent(new Event("scroll"));
        topMar = 900;
        rerender(<TimelineView races={[jan2027, mar2027]} />);
        expect(scrollBySpy).not.toHaveBeenCalled();
      } finally {
        scrollBySpy.mockRestore();
        window.IntersectionObserver = originalIO;
      }
    });

    it("現在年(2026年)が未ロードで2027年のみ表示中でも『直近レースへ』ボタンが表示され、押下時に現在年データを取得すること (Issue #331)", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-12-08T09:00:00.000Z"));
      const only2027Races: Race[] = [crossYearRaces[crossYearRaces.length - 1]];
      const fetchSpy = vi.fn().mockResolvedValue([]);
      useRaceStore.setState({
        selectedYear: 2027,
        availableYears: [2026, 2027],
        loadedYears: [2027],
        fetchRacesForYear: fetchSpy,
      });

      try {
        render(<TimelineView races={only2027Races} />);
        const jumpContainer = screen.getByTestId("jump-to-today-container");
        expect(jumpContainer.className).toContain("opacity-100");

        const jumpButton = jumpContainer.querySelector("button")!;
        jumpButton.click();
        expect(fetchSpy).toHaveBeenCalledWith(2026);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});

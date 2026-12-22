import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DictationTrainer } from "../../src/features/dictation/DictationTrainer";
import { defaultKeyBindings } from "../../src/domain/keybindings";
import { DEFAULT_REPLAY_BINDING, displayBinding } from "../../src/domain/keybindings";
const replayKey = () => {
  const parts = DEFAULT_REPLAY_BINDING.split("+");
  return { key: parts[parts.length - 1], ctrlKey: parts.includes("Control"), altKey: parts.includes("Alt"), metaKey: parts.includes("Meta") };
};

const vocabularyMocks = vi.hoisted(() => ({
  lookup: vi.fn(),
  isSaved: vi.fn(),
  save: vi.fn(),
}));
const translationMocks = vi.hoisted(() => ({
  load: vi.fn(() => null),
  save: vi.fn(),
}));

vi.mock("../../src/features/dictation/dictationVocabularyRepository", () => ({
  lookupDictationWord: vocabularyMocks.lookup,
  isDictationWordSaved: vocabularyMocks.isSaved,
  saveDictationWord: vocabularyMocks.save,
}));
vi.mock("../../src/features/dictation/dictationTranslationRepository", () => ({
  loadDictationTranslation: translationMocks.load,
  saveDictationTranslation: translationMocks.save,
}));

const welcomeWord = {
  id: "oxford-welcome",
  lemma: "welcome",
  cefr: "A1",
  pos: "verb",
  vi: "chào đón",
  definition: "to greet someone",
  uk: "/ˈwel.kəm/",
  us: "/ˈwel.kəm/",
  example: "Welcome to TED.",
  exampleVi: "Chào mừng đến với TED.",
  source: "Oxford 3000",
};

const lesson = {
  id: "starter",
  source: "ted" as const,
  title: "TED starter",
  level: "B1",
  youtubeId: "abc123",
  segments: [
    { id: "one", startSeconds: 1, endSeconds: 4, text: "Welcome to TED." },
    {
      id: "two",
      startSeconds: 5,
      endSeconds: 8,
      text: "Thank you for listening.",
    },
  ],
};

describe("DictationTrainer", () => {
  afterEach(() => {
    vi.useRealTimers();
    cleanup();
    vi.clearAllMocks();
    translationMocks.load.mockReturnValue(null);
  });

  it("uses the wide practice workspace", () => {
    const { container } = render(
      <DictationTrainer lesson={lesson} onExit={() => undefined} />,
    );

    expect(container.querySelector(".dictation-workspace")).toHaveClass(
      "dictation-workspace--wide",
    );
    expect(
      screen.queryByText("Video tự dừng khi hết câu để bạn gõ lại."),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "▶ Nghe câu này" }),
    ).toHaveClass("outline-button");
    expect(screen.getByRole("button", { name: "Bật phụ đề" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("keeps captions off by default and lets the learner toggle them", () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);

    fireEvent.click(screen.getByRole("button", { name: "Bật phụ đề" }));
    expect(screen.getByRole("button", { name: "Tắt phụ đề" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Tắt phụ đề" }));
    expect(screen.getByRole("button", { name: "Bật phụ đề" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("starts sentence practice in word-frame mode", () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);

    expect(screen.getByRole("button", { name: "Cả câu" })).toHaveClass("active");
    expect(screen.getByRole("button", { name: "Khung từ" })).toHaveClass("active");
    expect(screen.getByLabelText("Từ 1")).toHaveClass("is-cur");
    expect(screen.queryByLabelText("Câu bạn nghe được")).toBeNull();
    expect(screen.queryByText("Bạn đã gõ")).toBeNull();
    expect(screen.getByText("Gõ lại câu bạn nghe")).toBeInTheDocument();
    expect(
      screen.queryByText(/Mỗi từ một khung, khung rộng đúng số chữ cái/),
    ).toBeNull();
    expect(screen.getByRole("button", { name: "Nghe lại" })).toHaveClass(
      "replay-button",
    );
  });

  it("can replay the current segment before checking an answer", () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    const playerCard = screen
      .getByTitle("Đoạn 1 của TED starter")
      .closest(".dictation-player-card") as HTMLElement;
    playerCard.scrollIntoView = vi.fn();

    fireEvent.click(screen.getByRole("button", { name: "Nghe lại" }));

    expect(playerCard.scrollIntoView).toHaveBeenCalledWith({
      behavior: "smooth",
      block: "start",
    });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("returns focus to the active word frame after replaying", async () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    const input = screen.getByLabelText("Từ 1");
    const replay = screen.getByRole("button", { name: "Nghe lại" });
    replay.focus();

    fireEvent.click(replay);

    await waitFor(() => expect(input).toHaveFocus());
  });

  it("returns focus to the free-form answer after toggling captions", async () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Tự do" }));
    const input = screen.getByLabelText("Câu bạn nghe được");
    const captions = screen.getByRole("button", { name: "Bật phụ đề" });
    captions.focus();

    fireEvent.click(captions);

    await waitFor(() => expect(input).toHaveFocus());
  });

  it("does not unconditionally seek to the segment start again while replaying", () => {
    vi.useFakeTimers();
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    const player = screen.getByTitle("Đoạn 1 của TED starter");
    const postMessage = vi.spyOn(player.contentWindow!, "postMessage");
    postMessage.mockClear();

    fireEvent.click(screen.getByRole("button", { name: "Nghe lại" }));
    act(() => vi.advanceTimersByTime(800));

    const seekCommands = postMessage.mock.calls.filter(([message]) => {
      const payload = JSON.parse(String(message));
      return payload.event === "command" && payload.func === "seekTo";
    });
    expect(seekCommands).toHaveLength(1);
    vi.useRealTimers();
  });

  it("does not stop initial playback before YouTube confirms its real position", () => {
    vi.useFakeTimers();
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    const player = screen.getByTitle("Đoạn 1 của TED starter");
    const postMessage = vi.spyOn(player.contentWindow!, "postMessage");
    postMessage.mockClear();

    fireEvent.click(screen.getByRole("button", { name: "Nghe lại" }));
    act(() => vi.advanceTimersByTime(5_000));

    const pauseCommands = postMessage.mock.calls.filter(([message]) => {
      const payload = JSON.parse(String(message));
      return payload.event === "command" && payload.func === "pauseVideo";
    });
    expect(pauseCommands).toHaveLength(0);
  });

  it("uses only a 150ms lead-in for the Cassandra second segment", () => {
    const cassandraLesson = {
      ...lesson,
      segments: [{
        id: "segment-2",
        startSeconds: 11.716,
        endSeconds: 14.594,
        text: "the legendary beauty Helen, out of spite.",
      }],
    };
    render(<DictationTrainer lesson={cassandraLesson} onExit={() => undefined} />);
    const player = screen.getByTitle("Đoạn 1 của TED starter");
    const postMessage = vi.spyOn(player.contentWindow!, "postMessage");
    postMessage.mockClear();

    fireEvent.click(screen.getByRole("button", { name: "Nghe lại" }));

    const seek = postMessage.mock.calls
      .map(([message]) => JSON.parse(String(message)))
      .find((payload) => payload.event === "command" && payload.func === "seekTo");
    expect(seek.args[0]).toBeCloseTo(11.566, 3);
    expect(seek.args[1]).toBe(true);
  });

  it("corrects an ignored YouTube seek at most once", () => {
    vi.useFakeTimers();
    const delayedLesson = {
      ...lesson,
      segments: [
        { id: "delayed", startSeconds: 10, endSeconds: 14, text: "Good morning." },
      ],
    };
    render(
      <DictationTrainer lesson={delayedLesson} onExit={() => undefined} />,
    );
    const player = screen.getByTitle("Đoạn 1 của TED starter");
    const postMessage = vi.spyOn(player.contentWindow!, "postMessage");
    postMessage.mockClear();

    fireEvent.click(screen.getByRole("button", { name: "Nghe lại" }));
    const staleTime = JSON.stringify({ info: { currentTime: 0 } });
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "https://www.youtube.com",
          data: staleTime,
          source: player.contentWindow,
        }),
      );
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "https://www.youtube.com",
          data: staleTime,
          source: player.contentWindow,
        }),
      );
    });

    const seekCommands = postMessage.mock.calls.filter(([message]) => {
      const payload = JSON.parse(String(message));
      return payload.event === "command" && payload.func === "seekTo";
    });
    expect(seekCommands).toHaveLength(2);
  });

  it("corrects a first playback position that has landed too far into the segment", () => {
    vi.useFakeTimers();
    const delayedLesson = {
      ...lesson,
      segments: [
        { id: "late", startSeconds: 7, endSeconds: 12, text: "Good morning." },
      ],
    };
    render(
      <DictationTrainer lesson={delayedLesson} onExit={() => undefined} />,
    );
    const player = screen.getByTitle("Đoạn 1 của TED starter");
    const postMessage = vi.spyOn(player.contentWindow!, "postMessage");
    postMessage.mockClear();

    fireEvent.click(screen.getByRole("button", { name: "Nghe lại" }));
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "https://www.youtube.com",
          data: JSON.stringify({ info: { currentTime: 10 } }),
          source: player.contentWindow,
        }),
      );
    });

    const seekCommands = postMessage.mock.calls.filter(([message]) => {
      const payload = JSON.parse(String(message));
      return payload.event === "command" && payload.func === "seekTo";
    });
    expect(seekCommands).toHaveLength(2);
  });

  it("ignores playback time sent by a stale YouTube iframe", () => {
    vi.useFakeTimers();
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    const player = screen.getByTitle("Đoạn 1 của TED starter");
    const postMessage = vi.spyOn(player.contentWindow!, "postMessage");
    postMessage.mockClear();

    fireEvent.click(screen.getByRole("button", { name: "Nghe lại" }));
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "https://www.youtube.com",
          data: JSON.stringify({ info: { currentTime: 99 } }),
          source: window,
        }),
      );
    });

    const pauseCommands = postMessage.mock.calls.filter(([message]) => {
      const payload = JSON.parse(String(message));
      return payload.event === "command" && payload.func === "pauseVideo";
    });
    expect(pauseCommands).toHaveLength(0);
  });

  it("copies a JSON translation prompt and imports a complete translated track", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);

    fireEvent.click(screen.getByRole("button", { name: "Sao chép prompt dịch" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    expect(writeText.mock.calls[0][0]).toContain('"segmentId": "one"');

    const translatedJson = JSON.stringify([
      { segmentId: "one", startSeconds: 1, endSeconds: 4, text: "Chào mừng đến với TED." },
      { segmentId: "two", startSeconds: 5, endSeconds: 8, text: "Cảm ơn bạn đã lắng nghe." },
    ]);
    const file = {
      name: "vi.json",
      text: vi.fn().mockResolvedValue(translatedJson),
    } as unknown as File;
    fireEvent.change(screen.getByLabelText("Import bản dịch phụ đề"), {
      target: { files: [file] },
    });

    await waitFor(() => expect(translationMocks.save).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByRole("button", { name: "Tự do" }));
    fireEvent.change(screen.getByLabelText("Câu bạn nghe được"), {
      target: { value: "Wrong" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra/ }));
    expect(screen.queryByText("Chào mừng đến với TED.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Xem đáp án" }));
    expect(screen.getByText("Chào mừng đến với TED.")).toBeInTheDocument();
  });

  it("imports translated JSON pasted directly into the sidebar", async () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Dán JSON trực tiếp" }));
    fireEvent.change(screen.getByLabelText("JSON bản dịch"), {
      target: {
        value: JSON.stringify([
          { segmentId: "one", startSeconds: 1, endSeconds: 4, text: "Chào mừng đến với TED." },
          { segmentId: "two", startSeconds: 5, endSeconds: 8, text: "Cảm ơn bạn đã lắng nghe." },
        ]),
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Import bản dịch" }));

    await waitFor(() => expect(translationMocks.save).toHaveBeenCalledOnce());
    expect(screen.queryByLabelText("JSON bản dịch")).toBeNull();
    expect(screen.getByText("Bản dịch đã dán.json")).toBeInTheDocument();
  });

  it("always shows an imported translation with the revealed answer without a visibility toggle", () => {
    translationMocks.load.mockReturnValue({
      lessonId: lesson.id,
      language: "vi",
      sourceName: "Bản dịch.json",
      importedAt: 1,
      cues: [
        { segmentId: "one", startSeconds: 1, endSeconds: 4, text: "Chào mừng đến với TED." },
        { segmentId: "two", startSeconds: 5, endSeconds: 8, text: "Cảm ơn bạn đã lắng nghe." },
      ],
    });
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);

    expect(screen.queryByRole("button", { name: "Ẩn bản dịch" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Hiện bản dịch" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tự do" }));
    fireEvent.change(screen.getByLabelText("Câu bạn nghe được"), {
      target: { value: "Wrong" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra/ }));
    fireEvent.click(screen.getByRole("button", { name: "Xem đáp án" }));
    expect(screen.getByText("Chào mừng đến với TED.")).toBeInTheDocument();
  });

  it("keeps the iframe startup within one second of the padded segment start", () => {
    const paddedLesson = {
      ...lesson,
      segments: [
        { id: "padded", startSeconds: 10, endSeconds: 14, text: "Good morning." },
      ],
    };
    render(<DictationTrainer lesson={paddedLesson} onExit={() => undefined} />);

    const player = screen.getByTitle("Đoạn 1 của TED starter");
    expect(player).toHaveAttribute("src", expect.stringContaining("start=9"));
  });

  it("exposes separate sentence and fill-word practice modes", () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    const settingsCard = screen
      .getByText("CÀI ĐẶT LUYỆN")
      .closest(".dictation-settings-card");
    expect(settingsCard).toContainElement(
      screen.getByRole("button", { name: "Cả câu" }),
    );
    expect(settingsCard).toContainElement(
      screen.getByRole("button", { name: "Điền từ" }),
    );
    expect(settingsCard).toContainElement(
      screen.getByRole("button", { name: "Khung từ" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Khung từ" }));
    expect(screen.getByLabelText("Từ 1")).toHaveClass("is-cur");
    expect(
      screen
        .getByLabelText("Từ 1")
        .closest(".ws-active")
        ?.querySelectorAll(".slot-underline"),
    ).toHaveLength(7);
    expect(screen.queryByRole("textbox", { name: "Từ 2" })).toBeNull();
    expect(
      screen
        .getByRole("button", { name: "Chuyển đến từ 2" })
        .querySelectorAll(".slot-underline"),
    ).toHaveLength(2);
    expect(document.querySelector(".pmark")).toHaveTextContent(".");
    fireEvent.change(screen.getByLabelText("Từ 1"), {
      target: { value: "We" },
    });
    const activeSlot = screen.getByLabelText("Từ 1").closest(".ws-active");
    expect(activeSlot?.querySelectorAll(".slot-underline")).toHaveLength(7);
    expect(activeSlot?.querySelectorAll(".slot-letter")[0]).toHaveTextContent(
      "W",
    );
    expect(activeSlot?.querySelectorAll(".slot-letter")[1]).toHaveTextContent(
      "e",
    );
    fireEvent.change(screen.getByLabelText("Từ 1"), {
      target: { value: "Welcome" },
    });
    const completedSlot = screen.getByRole("button", { name: "Sửa từ 1" });
    expect(completedSlot).toHaveClass("is-done");
    expect(completedSlot.querySelectorAll(".slot-underline")).toHaveLength(7);
    expect(completedSlot.querySelectorAll(".slot-letter")[0]).toHaveTextContent(
      "W",
    );
    expect(screen.getByLabelText("Từ 2")).toHaveClass("is-cur");
    expect(
      screen.getByRole("button", { name: "Xem đáp án" }),
    ).toBeInTheDocument();
  });

  it("collapses and expands the practice settings and translation panels", () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);

    fireEvent.click(screen.getByRole("button", { name: "Thu gọn Cài đặt luyện" }));
    expect(screen.queryByRole("button", { name: "Khung từ" })).toBeNull();
    expect(screen.getByRole("button", { name: "Mở rộng Cài đặt luyện" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mở rộng Cài đặt luyện" }));
    expect(screen.getByRole("button", { name: "Khung từ" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Thu gọn Bản dịch" }));
    expect(screen.queryByRole("button", { name: "Sao chép prompt dịch" })).toBeNull();
    expect(screen.getByRole("button", { name: "Mở rộng Bản dịch" })).toBeInTheDocument();
  });

  it("submits a free-form answer with Enter", async () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);

    fireEvent.click(screen.getByRole("button", { name: "Tự do" }));
    const input = screen.getByRole("textbox", { name: "Câu bạn nghe được" });
    fireEvent.change(input, { target: { value: lesson.segments[0].text } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(await screen.findByText("Chính xác!")).toBeInTheDocument();
    expect(input).toHaveValue(lesson.segments[0].text);
  });

  it("automatically advances and backspaces across word frames", () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Khung từ" }));

    fireEvent.change(screen.getByLabelText("Từ 1"), {
      target: { value: "Welcome" },
    });
    expect(screen.getByLabelText("Từ 2")).toHaveClass("is-cur");

    fireEvent.keyDown(screen.getByLabelText("Từ 2"), { key: "Backspace" });
    expect(screen.getByLabelText("Từ 1")).toHaveClass("is-cur");
    expect(screen.getByLabelText("Từ 1")).toHaveValue("Welcom");

    fireEvent.keyDown(screen.getByLabelText("Từ 1"), { key: "Backspace" });
    fireEvent.keyDown(screen.getByLabelText("Từ 1"), { key: "Backspace" });
    expect(screen.getByLabelText("Từ 1")).toHaveValue("Welc");
  });

  it("jumps across word-frame slots with Tab and Shift+Tab", () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Khung từ" }));
    expect(screen.getByLabelText("Từ 1")).toHaveClass("is-cur");

    fireEvent.keyDown(screen.getByLabelText("Từ 1"), { key: "Tab" });
    expect(screen.getByLabelText("Từ 2")).toHaveClass("is-cur");

    fireEvent.keyDown(screen.getByLabelText("Từ 2"), {
      key: "Tab",
      shiftKey: true,
    });
    expect(screen.getByLabelText("Từ 1")).toHaveClass("is-cur");

    fireEvent.keyDown(screen.getByLabelText("Từ 1"), { key: "Tab" });
    fireEvent.keyDown(screen.getByLabelText("Từ 2"), { key: "Tab" });
    expect(screen.getByLabelText("Từ 3")).toHaveClass("is-cur");

    fireEvent.keyDown(screen.getByLabelText("Từ 3"), { key: "Tab" });
    expect(screen.getByLabelText("Từ 3")).toHaveClass("is-cur");
  });

  it("keeps a word-frame answer aligned to its original slot", () => {
    const repeatedWordLesson = {
      ...lesson,
      segments: [
        {
          id: "repeated",
          startSeconds: 1,
          endSeconds: 5,
          text: "Its captain though strong and commanding is a terrible navigator.",
        },
      ],
    };
    const { container } = render(
      <DictationTrainer
        lesson={repeatedWordLesson}
        onExit={() => undefined}
      />,
    );

    fireEvent.change(screen.getByLabelText("Từ 1"), {
      target: { value: "a" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra/ }));
    expect(screen.getByText("Thiếu 10 từ · thừa 1 từ")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Xem đáp án" }));

    const comparison = Array.from(
      container.querySelectorAll<HTMLButtonElement>(".comparison-word"),
    );
    // The wrong word typed in slot 1 sits in a note above the word it should have been, not as its own chip.
    expect(comparison[0]).toHaveTextContent("Its");
    expect(comparison[0]).toHaveClass("is-correction");
    expect(comparison[0].closest(".comparison-cell")).toHaveTextContent("a");
    // A word that was never typed is marked with an icon above its card.
    expect(screen.getAllByLabelText("Chưa gõ từ này").length).toBeGreaterThan(0);
    expect(
      comparison.some(
        (word) => word.textContent === "a" && word.classList.contains("is-missing"),
      ),
    ).toBe(true);
  });

  it("keeps a pre-filled number in the answer of the word frame", () => {
    const numberLesson = {
      ...lesson,
      segments: [{ id: "n", startSeconds: 1, endSeconds: 5, text: "We sold 3000 cats today." }],
    };
    const { container } = render(<DictationTrainer lesson={numberLesson} onExit={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Xem đáp án" }));
    const shown = Array.from(container.querySelectorAll(".dictation-word-comparison .comparison-word")).map((el) => el.textContent);
    expect(shown).toEqual(["We", "sold", "3000", "cats", "today"]);
  });

  it("hides and shows the side column with the gear button", () => {
    const { container } = render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    expect(container.querySelector(".dictation-aside")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Ẩn cài đặt và bản dịch" }));
    expect(container.querySelector(".dictation-aside")).toBeNull();
    expect(container.querySelector(".is-aside-hidden")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Hiện cài đặt và bản dịch" }));
    expect(container.querySelector(".dictation-aside")).not.toBeNull();
  });

  it("offers a vertical or side-by-side layout only while the side column is hidden", () => {
    const { container } = render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    expect(screen.queryByRole("button", { name: /Xếp ngang/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Ẩn cài đặt và bản dịch" }));
    fireEvent.click(screen.getByRole("button", { name: /Xếp ngang/ }));
    expect(container.querySelector(".is-horizontal")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Xếp dọc/ }));
    expect(container.querySelector(".is-horizontal")).toBeNull();
  });

  it("uses word-frame inputs for hidden fill words", () => {
    const fillLesson = {
      ...lesson,
      segments: [
        { id: "fill", startSeconds: 1, endSeconds: 4, text: "Hello world I am." },
      ],
    };
    render(<DictationTrainer lesson={fillLesson} onExit={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Điền từ" }));

    expect(screen.getByText("Điền các từ còn thiếu")).toBeInTheDocument();
    const firstInput = screen.getByLabelText("Từ 1");
    expect(firstInput).toHaveClass("is-cur");
    expect(firstInput.closest(".ws-active")?.querySelectorAll(".slot-underline"))
      .toHaveLength(5);

    fireEvent.change(firstInput, { target: { value: "Hello" } });
    const completed = screen.getByRole("button", { name: "Sửa từ 1" });
    expect(completed).toHaveClass("is-done");
    expect(completed.querySelectorAll(".slot-underline")).toHaveLength(5);
    expect(screen.getByLabelText("Từ 2")).toHaveClass("is-cur");

    fireEvent.keyDown(screen.getByLabelText("Từ 2"), { key: "Backspace" });
    expect(screen.getByLabelText("Từ 1")).toHaveValue("Hell");
  });

  it("jumps across fill-word blanks with Tab and Shift+Tab", () => {
    const fillLesson = {
      ...lesson,
      segments: [
        { id: "fill", startSeconds: 1, endSeconds: 4, text: "Hello world I am." },
      ],
    };
    render(<DictationTrainer lesson={fillLesson} onExit={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Điền từ" }));
    expect(screen.getByLabelText("Từ 1")).toHaveClass("is-cur");

    fireEvent.keyDown(screen.getByLabelText("Từ 1"), { key: "Tab" });
    expect(screen.getByLabelText("Từ 2")).toHaveClass("is-cur");

    fireEvent.keyDown(screen.getByLabelText("Từ 2"), {
      key: "Tab",
      shiftKey: true,
    });
    expect(screen.getByLabelText("Từ 1")).toHaveClass("is-cur");

    fireEvent.keyDown(screen.getByLabelText("Từ 1"), { key: "Tab" });
    expect(screen.getByLabelText("Từ 2")).toHaveClass("is-cur");

    fireEvent.keyDown(screen.getByLabelText("Từ 2"), { key: "Tab" });
    expect(screen.getByLabelText("Từ 2")).toHaveClass("is-cur");
  });

  it("moves to the next short segment after a correct answer", () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Tự do" }));
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Câu bạn nghe được"), {
      target: { value: "Welcome to TED." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra/ }));
    fireEvent.click(
      screen.getAllByRole("button", { name: /Câu tiếp theo/ })[0],
    );
    expect(screen.getByText("2 / 2")).toBeInTheDocument();
  });

  it("advances with a second Enter after a correct check", async () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Tự do" }));
    fireEvent.change(screen.getByLabelText("Câu bạn nghe được"), {
      target: { value: "Welcome to TED." },
    });
    fireEvent.keyDown(screen.getByLabelText("Câu bạn nghe được"), {
      key: "Enter",
    });
    expect(await screen.findByText("Chính xác!")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Enter" });
    expect(screen.getByText("2 / 2")).toBeInTheDocument();
    expect(screen.queryByText("Chính xác!")).toBeNull();
  });

  it("shows the answer with the second Enter after an incorrect check, then advances with the third", async () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Tự do" }));
    fireEvent.change(screen.getByLabelText("Câu bạn nghe được"), {
      target: { value: "wrong answer" },
    });
    fireEvent.keyDown(screen.getByLabelText("Câu bạn nghe được"), {
      key: "Enter",
    });
    expect(await screen.findByText(/Gần đúng/)).toBeInTheDocument();
    expect(document.querySelector(".dictation-word-comparison")).toBeNull();

    fireEvent.keyDown(document, { key: "Enter" });
    await waitFor(() => expect(document.querySelector(".dictation-word-comparison")).not.toBeNull());
    expect(screen.getByText("1 / 2")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Enter" });
    expect(screen.getByText("2 / 2")).toBeInTheDocument();
  });

  it("shows the answer when Enter is pressed with nothing typed (free-form)", async () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Tự do" }));
    fireEvent.keyDown(screen.getByLabelText("Câu bạn nghe được"), { key: "Enter" });
    await waitFor(() => expect(document.querySelector(".dictation-word-comparison")).not.toBeNull());
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
  });

  it("shows the answer when Enter is pressed with nothing typed (word frame)", async () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    fireEvent.keyDown(screen.getByLabelText("Từ 1"), { key: "Enter" });
    await waitFor(() => expect(document.querySelector(".dictation-word-comparison")).not.toBeNull());
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
  });

  it("does not advance with Enter before checking", () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Tự do" }));
    fireEvent.change(screen.getByLabelText("Câu bạn nghe được"), {
      target: { value: "Welcome to TED." },
    });
    fireEvent.keyDown(document, { key: "Enter" });
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    expect(screen.queryByText("Chính xác!")).toBeNull();
  });

  it("advances to the next segment without reloading the player iframe", () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    const player = screen.getByTitle("Đoạn 1 của TED starter");
    const initialSrc = player.getAttribute("src");
    const postMessage = vi.spyOn(player.contentWindow!, "postMessage");
    postMessage.mockClear();

    fireEvent.click(screen.getByRole("button", { name: "Tự do" }));
    fireEvent.change(screen.getByLabelText("Câu bạn nghe được"), {
      target: { value: "Welcome to TED." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra/ }));
    fireEvent.click(screen.getByRole("button", { name: /Câu tiếp theo/ }));

    const advanced = screen.getByTitle("Đoạn 2 của TED starter");
    expect(advanced).toBe(player);
    expect(advanced.getAttribute("src")).toBe(initialSrc);

    const commands = postMessage.mock.calls
      .map(([message]) => JSON.parse(String(message)))
      .filter((payload) => payload.event === "command");
    const seek = commands.find((command) => command.func === "seekTo");
    expect(seek).toBeDefined();
    expect(seek.args[0]).toBeCloseTo(4.85, 2);
    expect(seek.args[1]).toBe(true);
    expect(
      commands.some((command) => command.func === "playVideo"),
    ).toBe(true);
  });

  it("can restart a completed lesson from the first segment", () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Tự do" }));

    fireEvent.change(screen.getByLabelText("Câu bạn nghe được"), {
      target: { value: "Welcome to TED." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra/ }));
    fireEvent.click(screen.getByRole("button", { name: /Câu tiếp theo/ }));
    fireEvent.change(screen.getByLabelText("Câu bạn nghe được"), {
      target: { value: "Thank you for listening." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra/ }));
    fireEvent.click(screen.getByRole("button", { name: /Câu tiếp theo/ }));

    expect(screen.getByText("Đã xong bài nghe")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Học lại từ đầu" }));
    expect(screen.queryByText("Đã xong bài nghe")).toBeNull();
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
  });

  it("keeps an incorrect answer on the current segment and can replay it", () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Tự do" }));
    const input = screen.getByLabelText("Câu bạn nghe được");
    fireEvent.change(input, { target: { value: "Wrong answer" } });
    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra/ }));

    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    expect(screen.queryByText("Welcome to TED.")).toBeNull();
    const playerCard = screen
      .getByTitle("Đoạn 1 của TED starter")
      .closest(".dictation-player-card") as HTMLElement;
    playerCard.scrollIntoView = vi.fn();
    fireEvent.click(screen.getByRole("button", { name: "Nghe lại" }));
    expect(playerCard.scrollIntoView).toHaveBeenCalledWith({
      behavior: "smooth",
      block: "start",
    });
    expect(input).toHaveValue("Wrong answer");
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
  });

  it("can replay and clear an incorrect answer before retrying", () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Tự do" }));
    fireEvent.change(screen.getByLabelText("Câu bạn nghe được"), {
      target: { value: "Wrong answer" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra/ }));
    fireEvent.click(
      screen.getByRole("button", { name: "Nghe lại & gõ lại" }),
    );

    expect(screen.getByLabelText("Câu bạn nghe được")).toHaveValue("");
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
  });

  it("reveals an incorrect answer before explicitly moving next", () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Tự do" }));
    fireEvent.change(screen.getByLabelText("Câu bạn nghe được"), {
      target: { value: "Wrong answer" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra/ }));
    expect(screen.queryByRole("button", { name: "Welcome" })).toBeNull();
    expect(screen.queryByText("ĐỐI CHIẾU VỚI PHỤ ĐỀ ĐÃ SỬA")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Xem đáp án" }));

    expect(screen.getByRole("button", { name: "Welcome" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "TED" })).toBeInTheDocument();
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Câu tiếp theo/ }));
    expect(screen.getByText("2 / 2")).toBeInTheDocument();
  });

  it("swaps the typing card for the answer card and back, keeping what was typed", async () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Tự do" }));
    fireEvent.change(screen.getByLabelText("Câu bạn nghe được"), { target: { value: "Wrong answer" } });
    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra/ }));
    fireEvent.click(screen.getByRole("button", { name: "Xem đáp án" }));

    // Only the answer is on screen: no typing field next to it.
    expect(screen.queryByLabelText("Câu bạn nghe được")).toBeNull();
    expect(screen.getByRole("button", { name: /Câu tiếp theo/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Gõ lại/ }));
    const input = await screen.findByLabelText("Câu bạn nghe được");
    expect(input).toBeEnabled();
    expect(input).toHaveValue("Wrong answer");
    expect(screen.queryByRole("button", { name: /Câu tiếp theo/ })).toBeNull();
  });

  it("clears the attempt when replaying and retrying from the answer", async () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Tự do" }));
    fireEvent.change(screen.getByLabelText("Câu bạn nghe được"), { target: { value: "Wrong answer" } });
    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra/ }));
    fireEvent.click(screen.getByRole("button", { name: "Xem đáp án" }));

    fireEvent.click(screen.getByRole("button", { name: "Nghe lại & gõ lại" }));
    const input = await screen.findByLabelText("Câu bạn nghe được");
    await waitFor(() => expect(input).toHaveFocus());
    expect(input).toHaveValue("");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("hides the word-frame inputs while the answer shows and restores them on retry", async () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    fireEvent.change(screen.getByLabelText("Từ 1"), { target: { value: "Wrong" } });
    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra/ }));
    fireEvent.click(screen.getByRole("button", { name: "Xem đáp án" }));

    expect(screen.queryByLabelText("Từ 1")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Gõ lại/ }));
    expect(await screen.findByLabelText("Từ 1")).toHaveValue("Wrong");
  });

  it("hides the first-letter inputs while the answer shows and restores them on retry", async () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Chữ đầu" }));
    fireEvent.change(screen.getByLabelText("Phần còn lại của từ 1"), { target: { value: "rong" } });
    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra/ }));
    fireEvent.click(screen.getByRole("button", { name: "Xem đáp án" }));

    expect(screen.queryByLabelText("Phần còn lại của từ 1")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Gõ lại/ }));
    expect(await screen.findByLabelText("Phần còn lại của từ 1")).toHaveValue("rong");
  });

  it("opens a word lookup from the sentence comparison and saves it to the listening deck", async () => {
    vocabularyMocks.lookup.mockResolvedValue(welcomeWord);
    vocabularyMocks.isSaved.mockResolvedValue(false);
    vocabularyMocks.save.mockResolvedValue({
      word: welcomeWord,
      membership: {
        id: "listening-saved:oxford-welcome",
        deckId: "listening-saved",
        wordId: "oxford-welcome",
        addedAt: 1,
      },
      added: true,
    });
    const changed = vi.fn();
    render(
      <DictationTrainer
        lesson={lesson}
        onExit={() => undefined}
        onVocabularyChanged={changed}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Tự do" }));
    fireEvent.change(screen.getByLabelText("Câu bạn nghe được"), {
      target: { value: "Welcome TED" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra/ }));
    fireEvent.click(screen.getByRole("button", { name: "Xem đáp án" }));
    fireEvent.click(screen.getByRole("button", { name: "Welcome" }));

    expect(await screen.findByRole("dialog")).toHaveTextContent("chào đón");
    expect(screen.getByText("Welcome to TED.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "+ Thêm vào bộ thẻ" }));

    await waitFor(() => expect(vocabularyMocks.save).toHaveBeenCalledOnce());
    expect(changed).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "✓ Đã thêm vào bộ" })).toBeDisabled();
  });

  it("closes the word lookup popup with Escape", async () => {
    vocabularyMocks.lookup.mockResolvedValue(welcomeWord);
    vocabularyMocks.isSaved.mockResolvedValue(false);
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Tự do" }));
    fireEvent.change(screen.getByLabelText("Câu bạn nghe được"), {
      target: { value: "Welcome TED" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra/ }));
    fireEvent.click(screen.getByRole("button", { name: "Xem đáp án" }));
    fireEvent.click(screen.getByRole("button", { name: "Welcome" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("renders first-letter hints as one continuous typing line", () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Chữ đầu" }));

    expect(screen.getByRole("button", { name: /Kiểm tra/ })).toBeDisabled();

    const activeHint = screen
      .getByLabelText("Phần còn lại của từ 1")
      .closest(".hint-active-word");
    expect(activeHint?.querySelector(".hint-fixed-letter")).toHaveTextContent(
      "W",
    );
    expect(activeHint?.querySelectorAll(".slot-underline")).toHaveLength(6);
    expect(screen.queryByRole("textbox", { name: "Phần còn lại của từ 2" })).toBeNull();
    const futureHint = screen.getByRole("button", {
      name: "Chuyển đến từ 2",
    });
    expect(futureHint.querySelector(".hint-fixed-letter")).toHaveTextContent(
      "t",
    );
    expect(futureHint.querySelectorAll(".slot-underline")).toHaveLength(1);

    fireEvent.change(screen.getByLabelText("Phần còn lại của từ 1"), {
      target: { value: "elcome" },
    });
    expect(screen.getByRole("button", { name: /Kiểm tra/ })).toBeEnabled();

    expect(
      Array.from(
        screen
          .getByRole("button", { name: "Sửa từ 1" })
          .querySelectorAll(".slot-letter"),
      )
        .map((node) => node.textContent)
        .join(""),
    ).toBe("elcome");
    expect(screen.getByLabelText("Phần còn lại của từ 2")).toHaveClass(
      "hint-capture",
    );

    fireEvent.keyDown(screen.getByLabelText("Phần còn lại của từ 2"), {
      key: "Backspace",
    });
    expect(screen.getByLabelText("Phần còn lại của từ 1")).toHaveValue(
      "elcom",
    );
    expect(
      screen
        .getByLabelText("Phần còn lại của từ 1")
        .closest(".hint-active-word")
        ?.querySelector(".hint-fixed-letter"),
    ).toHaveTextContent("W");
  });

  it("jumps across first-letter slots with Tab and Shift+Tab", () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Chữ đầu" }));

    fireEvent.change(screen.getByLabelText("Phần còn lại của từ 1"), {
      target: { value: "elcome" },
    });
    const secondInput = screen.getByLabelText("Phần còn lại của từ 2");
    expect(secondInput).toHaveClass("hint-capture");

    fireEvent.keyDown(secondInput, { key: "Tab" });
    expect(screen.getByLabelText("Phần còn lại của từ 3")).toHaveClass(
      "hint-capture",
    );

    fireEvent.keyDown(screen.getByLabelText("Phần còn lại của từ 3"), {
      key: "Tab",
      shiftKey: true,
    });
    expect(secondInput).toHaveClass("hint-capture");
  });

  it("skips one-letter words in first-letter mode", () => {
    const oneLetterLesson = {
      ...lesson,
      segments: [
        { id: "short", startSeconds: 1, endSeconds: 4, text: "I am ready." },
      ],
    };
    render(
      <DictationTrainer lesson={oneLetterLesson} onExit={() => undefined} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Chữ đầu" }));

    expect(screen.queryByLabelText("Phần còn lại của từ 1")).toBeNull();
    expect(screen.getByText("I", { selector: ".hint-fixed-letter" })).toBeInTheDocument();
    expect(screen.getByLabelText("Phần còn lại của từ 2")).toHaveFocus();
  });

  it("replays the segment when the default replay shortcut fires", () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    const player = screen.getByTitle("Đoạn 1 của TED starter");
    const postMessage = vi.spyOn(player.contentWindow!, "postMessage");
    postMessage.mockClear();
    fireEvent.keyDown(document, replayKey());
    const commands = postMessage.mock.calls
      .map(([message]) => JSON.parse(String(message)))
      .filter((payload) => payload.event === "command");
    expect(commands.some((command) => command.func === "playVideo")).toBe(true);
  });

  it("respects a custom replay shortcut binding", () => {
    render(
      <DictationTrainer
        lesson={lesson}
        onExit={() => undefined}
        keyBindings={{ ...defaultKeyBindings(), "dictation.replaySegment": "x" }}
      />,
    );
    const player = screen.getByTitle("Đoạn 1 của TED starter");
    const postMessage = vi.spyOn(player.contentWindow!, "postMessage");
    postMessage.mockClear();
    fireEvent.keyDown(document, { key: "r", metaKey: true });
    let commands = postMessage.mock.calls
      .map(([message]) => JSON.parse(String(message)))
      .filter((payload) => payload.event === "command");
    expect(commands.some((command) => command.func === "playVideo")).toBe(false);
    fireEvent.keyDown(document, { key: "x" });
    commands = postMessage.mock.calls
      .map(([message]) => JSON.parse(String(message)))
      .filter((payload) => payload.event === "command");
    expect(commands.some((command) => command.func === "playVideo")).toBe(true);
  });

  it("ignores the replay shortcut once the lesson is finished", () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    const player = screen.getByTitle("Đoạn 1 của TED starter");
    const postMessage = vi.spyOn(player.contentWindow!, "postMessage");

    fireEvent.click(screen.getByRole("button", { name: "Tự do" }));
    fireEvent.change(screen.getByLabelText("Câu bạn nghe được"), {
      target: { value: "Welcome to TED." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra/ }));
    fireEvent.click(screen.getAllByRole("button", { name: /Câu tiếp theo/ })[0]);
    fireEvent.change(screen.getByLabelText("Câu bạn nghe được"), {
      target: { value: "Thank you for listening." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra/ }));
    fireEvent.click(screen.getAllByRole("button", { name: /Câu tiếp theo/ })[0]);
    expect(screen.getByText("Đã xong bài nghe")).toBeInTheDocument();

    postMessage.mockClear();
    const event = new KeyboardEvent("keydown", replayKey());
    fireEvent(document, event);

    expect(event.defaultPrevented).toBe(false);
    expect(postMessage).not.toHaveBeenCalled();
  });

  it("does not check or advance a complete answer with Shift+Enter", () => {
    render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Tự do" }));
    const input = screen.getByLabelText("Câu bạn nghe được");
    fireEvent.change(input, { target: { value: "Welcome to TED." } });

    fireEvent.keyDown(input, { key: "Enter", shiftKey: true });

    expect(screen.queryByText("Chính xác!")).toBeNull();
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    expect(input).toHaveValue("Welcome to TED.");
  });

  it("shows the configured dictation.proceed binding in the keyboard hint", () => {
    const { container } = render(
      <DictationTrainer
        lesson={lesson}
        onExit={() => undefined}
        keyBindings={{
          ...defaultKeyBindings(),
          "dictation.proceed": "Meta+Shift+p",
        }}
      />,
    );

    const kbds = container.querySelectorAll(".keyboard-hint kbd");
    expect(kbds).toHaveLength(2);
    expect(kbds[0]).toHaveTextContent("⌘ ⇧ P");
    expect(kbds[1]).toHaveTextContent(displayBinding(DEFAULT_REPLAY_BINDING));
  });
});

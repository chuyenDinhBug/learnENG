import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../../src/App";
import { defaultKeyBindings } from "../../src/domain/keybindings";

const dbMocks = vi.hoisted(() => {
  const word = {
    id: "snowball-n",
    lemma: "snowball",
    cefr: "B1",
    pos: "noun",
    vi: "quả cầu tuyết",
    definition: "a ball of snow",
    uk: "/ˈsnəʊ.bɔːl/",
    us: "/ˈsnoʊ.bɑːl/",
    example: "We had a snowball fight.",
    exampleVi: "Chúng tôi đã ném tuyết ở công viên.",
    source: "Oxford 3000",
  };
  const reviews = [
    { id: "rev-snowball", wordId: "snowball-n", dueAt: 0, reps: 1, lapses: 0, intervalDays: 1 },
  ];
  return {
    word,
    reviews,
    ensureSeed: vi.fn(async () => undefined),
    listWords: vi.fn(async () => [word]),
    getWord: vi.fn(async () => word),
    listReviews: vi.fn(async () => reviews),
    listMemberships: vi.fn(async () => []),
  };
});

const bindingMocks = vi.hoisted(() => ({
  load: vi.fn(),
  save: vi.fn(),
}));

const reviewMocks = vi.hoisted(() => ({
  record: vi.fn(async () => undefined),
  saveVisual: vi.fn(async () => undefined),
}));

vi.mock("../../src/repositories/db", () => ({
  db: {
    words: {
      orderBy: () => ({ toArray: dbMocks.listWords }),
      get: dbMocks.getWord,
    },
    reviews: { toArray: dbMocks.listReviews },
    deckMemberships: { toArray: dbMocks.listMemberships },
  },
  ensureSeed: dbMocks.ensureSeed,
  OXFORD_DECK_ID: "oxford-3000",
  OXFORD_5000_DECK_ID: "oxford-5000",
  LISTENING_DECK_ID: "listening-saved",
}));

vi.mock("../../src/features/review/reviewRepository", () => ({
  recordReview: reviewMocks.record,
  saveVisual: reviewMocks.saveVisual,
  reviewTimestamps: vi.fn(async () => []),
}));

vi.mock("../../src/repositories/keybindingRepository", () => ({
  loadKeyBindings: bindingMocks.load,
  saveKeyBindings: bindingMocks.save,
}));

vi.mock("../../src/domain/navigationPersistence", () => ({
  loadCurrentScreen: () => "home",
  saveCurrentScreen: () => undefined,
  loadActiveDictationLesson: () => null,
  saveActiveDictationLesson: () => undefined,
}));

vi.mock("../../src/features/dictation/DictationTrainer", () => ({
  DictationTrainer: () => null,
}));
vi.mock("../../src/features/dictation/DictationLibrary", () => ({
  DictationLibrary: () => null,
}));
vi.mock("../../src/features/ai/AiSettingsPanel", () => ({
  AiSettingsPanel: () => null,
}));
vi.mock("../../src/features/enrichments/CambridgeEnrichmentPanel", () => ({
  CambridgeEnrichmentPanel: () => null,
}));
vi.mock("../../src/features/enrichments/CambridgeCrawlPanel", () => ({
  CambridgeCrawlPanel: () => null,
}));

const press = (init: {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}) => fireEvent.keyDown(window, init);

async function startReview() {
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: /Ôn ngay/ }));
  await screen.findByText("Ôn thẻ · Oxford 3000");
}

describe("App review keybindings", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("reveals the answer with the configured review.reveal binding", async () => {
    bindingMocks.load.mockReturnValue({
      ...defaultKeyBindings(),
      "review.reveal": "Meta+Shift+h",
    });
    const { container } = render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /Ôn ngay/ }));
    await screen.findByText("Ôn thẻ · Oxford 3000");

    const flashcard = container.querySelector(".flashcard") as HTMLElement;
    expect(flashcard).not.toHaveClass("is-flipped");
    press({ key: "h", metaKey: true, shiftKey: true });
    expect(flashcard).toHaveClass("is-flipped");
  });

  it("reveals the answer with the default Space binding", async () => {
    bindingMocks.load.mockReturnValue(defaultKeyBindings());
    const { container } = render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /Ôn ngay/ }));
    await screen.findByText("Ôn thẻ · Oxford 3000");

    const flashcard = container.querySelector(".flashcard") as HTMLElement;
    press({ key: " " });
    expect(flashcard).toHaveClass("is-flipped");
  });

  it("rates with the configured review.rate1 binding once revealed", async () => {
    bindingMocks.load.mockReturnValue({
      ...defaultKeyBindings(),
      "review.rate1": "r",
    });
    const { container } = render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /Ôn ngay/ }));
    await screen.findByText("Ôn thẻ · Oxford 3000");

    const flashcard = container.querySelector(".flashcard") as HTMLElement;
    press({ key: " " });
    expect(flashcard).toHaveClass("is-flipped");
    press({ key: "r" });
    await waitFor(() =>
      expect(reviewMocks.record).toHaveBeenCalledWith("snowball-n", "again"),
    );
    expect(flashcard).not.toHaveClass("is-flipped");
  });

  it("ignores rating keys before the answer is revealed", async () => {
    bindingMocks.load.mockReturnValue({
      ...defaultKeyBindings(),
      "review.rate2": "d",
    });
    await startReview();

    press({ key: "d" });
    expect(reviewMocks.record).not.toHaveBeenCalled();
  });

  it("exits the session with the configured review.exit binding", async () => {
    bindingMocks.load.mockReturnValue({
      ...defaultKeyBindings(),
      "review.exit": "q",
    });
    await startReview();

    press({ key: "q" });
    await waitFor(() =>
      expect(screen.queryByText("Ôn thẻ · Oxford 3000")).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("button", { name: /Ôn ngay/ })).toBeInTheDocument();
  });

  it("does not trigger review shortcuts while typing in a field", async () => {
    bindingMocks.load.mockReturnValue(defaultKeyBindings());
    const { container } = render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /Ôn ngay/ }));
    await screen.findByText("Ôn thẻ · Oxford 3000");
    const flashcard = container.querySelector(".flashcard") as HTMLElement;
    press({ key: " " });
    fireEvent.click(screen.getByRole("button", { name: "+ Thêm ảnh/GIF" }));
    const search = screen.getByLabelText("Tìm ảnh trên web");

    const space = fireEvent.keyDown(search, { key: " " });
    fireEvent.keyDown(search, { key: "3" });
    fireEvent.keyDown(search, { key: "Escape" });

    expect(space).toBe(true);
    expect(flashcard).toHaveClass("is-flipped");
    expect(reviewMocks.record).not.toHaveBeenCalled();
    expect(screen.getByText("Ôn thẻ · Oxford 3000")).toBeInTheDocument();
  });

  it("records a single review when the rating key is pressed twice quickly", async () => {
    bindingMocks.load.mockReturnValue(defaultKeyBindings());
    await startReview();
    press({ key: " " });
    press({ key: "3" });
    press({ key: "3" });
    await waitFor(() => expect(reviewMocks.record).toHaveBeenCalledTimes(1));
  });

  it("opens snowball from the reading screen in browse mode without ratings", async () => {
    bindingMocks.load.mockReturnValue(defaultKeyBindings());
    render(<App />);
    fireEvent.click(within(screen.getByRole("complementary")).getByRole("button", { name: /Đọc/ }));
    fireEvent.click(await screen.findByRole("button", { name: /A Winter Morning in the Park/ }));
    fireEvent.click(await screen.findByRole("button", { name: "snowball" }));
    expect(await screen.findByRole("heading", { name: /snowball/ })).toBeInTheDocument();
    await screen.findByText(/Xem thẻ/);
    press({ key: " " });
    press({ key: "3" });
    expect(screen.queryByRole("button", { name: /Được/ })).not.toBeInTheDocument();
    expect(screen.getByText(/không ảnh hưởng lịch ôn/)).toBeInTheDocument();
    expect(reviewMocks.record).not.toHaveBeenCalled();
  });
});

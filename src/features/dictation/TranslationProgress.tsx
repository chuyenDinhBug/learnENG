type Props = { done: number; total: number; label?: string };

// Progress of a batched AI job. `total` is 0 until the first batch is planned. The unfinished share keeps a moving stripe
// so a long batch still looks alive.
export function TranslationProgress({ done, total, label = "Đang dịch" }: Props) {
  const percent = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="translation-progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <div className="translation-progress-track"><i style={{ width: `${percent}%` }} /></div>
      <small>{total ? `${label} · ${percent}% (lô ${Math.min(done + 1, total)}/${total})` : `${label}…`}</small>
    </div>
  );
}

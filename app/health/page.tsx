"use client";

import { useCallback, useEffect, useState } from "react";
import UserAvatar from "@/components/UserAvatar";
import styles from "./Health.module.css";
import { apiFetch, sendJson } from "@/lib/api";
import type { EntryDTO } from "@/lib/types";
import { useMarkRead } from "@/lib/useEntry";
import EntryActions from "@/components/EntryActions";

const CONDITION_LEVELS = ["元気", "まあまあ", "少し不調", "しんどい"] as const;

function parseReport(content: string) {
  const match = content.match(/^体調：([^｜]+)｜気分：([^｜]+)(?:｜メモ：([\s\S]*))?$/);
  if (!match) return { condition: content, mood: "", note: "" };
  return { condition: match[1], mood: match[2], note: match[3] ?? "" };
}

export default function HealthPage() {
  const [condition, setCondition] = useState("");
  const [mood, setMood] = useState("");
  const [note, setNote] = useState("");
  const [entries, setEntries] = useState<EntryDTO[]>([]);
  useMarkRead(entries);
  const [loading, setLoading] = useState(true);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCondition, setEditCondition] = useState("");
  const [editMood, setEditMood] = useState("");
  const [editNote, setEditNote] = useState("");
  const [editSaving, setEditSaving] = useState(false);

  const conditionScore: Record<string, number> = { "しんどい": 1, "少し不調": 2, "まあまあ": 3, "元気": 4 };
  // 同じ日付の2人分の記録を分けて保持する
  const chartByDay = new Map<string, { mine?: string; partner?: string }>();
  [...entries]
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
    .forEach((entry) => {
      const report = parseReport(entry.content);
      if (conditionScore[report.condition] === undefined) return;
      const day = new Date(entry.createdAt).toLocaleDateString("sv-SE");
      const item = chartByDay.get(day) ?? {};
      if (entry.isMine) item.mine = report.condition;
      else item.partner = report.condition;
      chartByDay.set(day, item);
    });
  const chartEntries = [...chartByDay.entries()].slice(-10);
  const plotLeft = 92;
  const plotRight = 620;
  const plotTop = 28;
  const plotBottom = 190;
  const xForIndex = (index: number) => chartEntries.length < 2
    ? (plotLeft + plotRight) / 2
    : plotLeft + index * (plotRight - plotLeft) / (chartEntries.length - 1);
  const yForScore = (score: number) => plotBottom - (score - 1) * ((plotBottom - plotTop) / 3);
  const chartPoints = chartEntries.map(([day, item], index) => ({
    x: xForIndex(index),
    label: new Date(day + "T12:00:00").toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" }),
    mine: item.mine ? { condition: item.mine, y: yForScore(conditionScore[item.mine]) } : null,
    partner: item.partner ? { condition: item.partner, y: yForScore(conditionScore[item.partner]) } : null,
  }));
  const chartAccessibleLabel = chartPoints.map((point) =>
    [point.label, point.mine && "あなた " + point.mine.condition, point.partner && "お相手 " + point.partner.condition]
      .filter(Boolean).join(" ")
  ).join("、");

  const fetchReports = useCallback(async () => {
    setLoading(true);
    const result = await apiFetch<{ entries: EntryDTO[] }>("/api/entries?type=HEALTH&limit=30");
    setLoading(false);
    if (!result.ok) { setError(result.error); return; }
    setError("");
    setEntries(result.data.entries ?? []);
  }, []);

  useEffect(() => { void fetchReports(); }, [fetchReports]);

  function startEdit(entry: EntryDTO) {
    const report = parseReport(entry.content);
    setEditingId(entry.id);
    setEditCondition(CONDITION_LEVELS.includes(report.condition as typeof CONDITION_LEVELS[number]) ? report.condition : "");
    setEditMood(report.mood);
    setEditNote(report.note.replace(/^メモ：/, ""));
    setError("");
  }

  async function saveEdit(entry: EntryDTO) {
    if (editSaving) return;
    if (!editCondition || !editMood.trim()) {
      setError("体調と気分を入力してください");
      return;
    }
    setEditSaving(true);
    setError("");
    try {
      const parts = [`体調：${editCondition}｜気分：${editMood.trim()}`];
      if (editNote.trim()) parts.push(`メモ：${editNote.trim()}`);
      const result = await sendJson(`/api/entries/${entry.id}`, {
        content: parts.join("｜"),
      }, "PATCH");
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setEditingId(null);
      setNotice("体調報告を更新しました");
      await fetchReports();
    } catch {
      setError("編集内容を保存できませんでした。通信状態を確認してください。");
    } finally {
      setEditSaving(false);
    }
  }

  async function submit() {
    if (posting) return;
    if (!condition || !mood.trim()) {
      setError("体調と気分を選んでください");
      return;
    }
    setPosting(true);
    setError("");
    setNotice("");
    try {
      const parts = [`体調：${condition}｜気分：${mood.trim()}`];
      if (note.trim()) parts.push(`メモ：${note.trim()}`);
      const result = await sendJson("/api/entries", {
        type: "HEALTH",
        content: parts.join("｜"),
        dueDate: null,
      });
      if (!result.ok) { setError(result.error); return; }
      setCondition("");
      setMood("");
      setNote("");
      setNotice("今日の体調を報告しました");
      await fetchReports();
    } catch {
      setError("報告できませんでした。通信状態を確認して再試行してください。");
    } finally {
      setPosting(false);
    }
  }

  return (
    <main className={styles.container}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>DAILY CHECK-IN</p>
        <h1 className={styles.title}>今日の体調</h1>
        <p className={styles.description}>無理せず、今の自分の状態をふたりで共有しよう。</p>
      </header>

      <div className={styles.desktopLayout}>
      <div className={styles.healthMainColumn}>
      <section className={styles.card} aria-labelledby="report-title">
        <h2 id="report-title" className={styles.sectionTitle}>今日の状態を教えてね</h2>
        <fieldset className={styles.fieldset}>
          <legend className={styles.label}>体調</legend>
          <div className={styles.options}>
            {CONDITION_LEVELS.map((value) => (
              <button key={value} type="button" aria-pressed={condition === value}
                className={condition === value ? styles.optionActive : styles.option}
                onClick={() => setCondition(value)}>{value}</button>
            ))}
          </div>
        </fieldset>
        <fieldset className={styles.fieldset}>
          <legend className={styles.label}>気分を顔文字で教えて</legend>
          <input
            id="health-mood"
            className={styles.moodInput}
            type="text"
            value={mood}
            onChange={(event) => setMood(event.target.value)}
            maxLength={40}
            placeholder="今の気分を顔文字で自由に入力してね"
            aria-label="今の気分や顔文字"
          />
        </fieldset>
        <label className={styles.label} htmlFor="health-note">ひとこと（任意）</label>
        <textarea id="health-note" className={styles.textarea} value={note}
          onChange={(event) => setNote(event.target.value)} maxLength={500} rows={3}
          placeholder="例：ちょっと頭が痛いから、今日は早めに休むね" />
        {error && <p className={styles.error} role="alert">{error}</p>}
        {notice && <p className={styles.notice} role="status">{notice}</p>}
        <button className={styles.submit} onClick={submit} disabled={posting}>
          {posting ? "報告中…" : "今日の体調を報告する"}
        </button>
      </section>

      <section className={styles.history}>
        <h2 className={styles.sectionTitle}>体調の変化</h2>
        <article className={styles.report}>
          {chartPoints.length === 0 ? (
            <p className={styles.empty}>体調を報告すると、ここにグラフが表示されるよ。</p>
          ) : (
            <div className={styles.chartWrap}>
<div className={styles.chartLegend} aria-label="グラフの凡例">
                <span><i className={styles.mineLegend} />あなた</span>
                <span><i className={styles.partnerLegend} />お相手</span>
              </div>
              <svg className={styles.chart} viewBox="0 0 640 250" role="img" aria-label={"最近14日間のふたりの体調推移：" + chartAccessibleLabel}>
                {[4, 3, 2, 1].map((score) => {
                  const y = yForScore(score);
                  const label = score === 4 ? "元気" : score === 3 ? "まあまあ" : score === 2 ? "少し不調" : "しんどい";
                  return <g key={score}><text x="8" y={y + 5} className={styles.chartAxisLabel}>{label}</text><line x1={plotLeft} x2={plotRight} y1={y} y2={y} className={styles.chartGrid} /></g>;
                })}
                {(["mine", "partner"] as const).map((person) => {
                  const available = chartPoints.flatMap((point) => {
                    const value = point[person];
                    return value ? [{ x: point.x, y: value.y, label: point.label, condition: value.condition }] : [];
                  });
                  return <g key={person}>
                    {available.length > 1 && <polyline points={available.map((point) => point.x + "," + point.y).join(" ")} className={person === "mine" ? styles.chartLineMine : styles.chartLinePartner} />}
                    {available.map((point, index) => <g key={point.label + "-" + index}>
                      <circle cx={point.x} cy={point.y} r="5" className={person === "mine" ? styles.chartDotMine : styles.chartDotPartner} />
                      <title>{person === "mine" ? "あなた" : "お相手"}・{point.label}：{point.condition}</title>
                    </g>)}
                  </g>;
                })}
                {chartPoints.map((point, index) => <g key={point.label + "-" + index}>
                  {(chartPoints.length <= 7 || index === 0 || index === chartPoints.length - 1 || index % 2 === 0) && <text x={point.x} y="218" textAnchor="middle" className={styles.chartDate}>{point.label}</text>}
                </g>)}
              </svg>
            </div>
          )}
          <p className={styles.chartFootnote}>直近10日分のふたりの体調を表示。上ほど元気、下ほどしんどい状態だよ。</p>
        </article>
      </section>
      </div>
      <section className={styles.recentHistory}>
        <h2 className={styles.sectionTitle}>最近の報告</h2>
        {loading ? <p className={styles.empty}>読み込み中…</p> :
          entries.length === 0 ? <p className={styles.empty}>まだ報告はありません。最初の報告をしてみよう。</p> :
          entries.map((entry) => {
            const report = parseReport(entry.content);
            return (
              <article key={entry.id} className={styles.report}>
                <div className={styles.reportHeader}>
                  <UserAvatar name={entry.authorName} iconUrl={entry.authorIconUrl} href={`/profile/${entry.userId}`} /> <strong>{entry.isMine ? "あなた" : entry.authorName}</strong>
                  <time dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleString("ja-JP")}</time>
                </div>
                {editingId === entry.id ? (
                  <div className={styles.editForm}>
                    <fieldset className={styles.fieldset}>
                      <legend className={styles.label}>体調</legend>
                      <div className={styles.options}>
                        {CONDITION_LEVELS.map((value) => (
                          <button key={value} type="button" aria-pressed={editCondition === value}
                            className={editCondition === value ? styles.optionActive : styles.option}
                            onClick={() => setEditCondition(value)}>{value}</button>
                        ))}
                      </div>
                    </fieldset>
                    <label className={styles.label} htmlFor={`edit-health-mood-${entry.id}`}>気分を顔文字で教えて</label>
                    <input id={`edit-health-mood-${entry.id}`} className={styles.moodInput}
                      value={editMood} onChange={(event) => setEditMood(event.target.value)}
                      maxLength={40} placeholder="今の気分や顔文字" />
                    <label className={styles.label} htmlFor={`edit-health-note-${entry.id}`}>ひとこと（任意）</label>
                    <textarea id={`edit-health-note-${entry.id}`} className={styles.textarea}
                      value={editNote} onChange={(event) => setEditNote(event.target.value)}
                      maxLength={500} rows={3} placeholder="ひとことメモ" />
                    {error && <p className={styles.error} role="alert">{error}</p>}
                    <div className={styles.editButtons}>
                      <button className={styles.submit} disabled={editSaving} onClick={() => void saveEdit(entry)}>
                        {editSaving ? "保存中…" : "上書き保存"}
                      </button>
                      <button type="button" className={styles.cancelEdit} disabled={editSaving}
                        onClick={() => { setEditingId(null); setError(""); }}>キャンセル</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className={styles.reportLine}>体調：{report.condition}</p>
                    {report.mood && <p className={styles.reportLine}>気分：{report.mood}</p>}
                    {report.note && <p className={styles.reportNote}>{report.note.replace(/^メモ：/, "")}</p>}
                    {entry.isMine && <button type="button" className={styles.editButton}
                      onClick={() => startEdit(entry)}>入力フォームで編集</button>}
                  </>
                )}
                <EntryActions entry={entry} hideEdit onChanged={() => void fetchReports()} onDeleted={() => void fetchReports()} />
              </article>
            );
          })}

      </section>
      </div>
    </main>
  );
}

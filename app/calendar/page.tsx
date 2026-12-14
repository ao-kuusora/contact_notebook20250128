"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import styles from "./Calendar.module.css";
import { apiFetch, sendJson } from "@/lib/api";

type Event = { id: string; title: string; startAt: string; endAt: string | null; memo: string | null; isShared: boolean; hasTime: boolean; userId: string; isMine: boolean; authorName: string };
type View = "day" | "week" | "month";
const jstDate = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
const dateFromKey = (key: string) => new Date(`${key}T00:00:00+09:00`);
const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 86400000);
const startOfWeek = (date: Date) => { const key = jstDate(date); const weekday = new Date(`${key}T00:00:00Z`).getUTCDay(); return addDays(dateFromKey(key), -((weekday + 6) % 7)); };
const monthStart = (date: Date) => dateFromKey(jstDate(date).slice(0, 7) + "-01");
const shiftMonth = (date: Date, amount: number) => { const [year, month] = jstDate(date).slice(0, 7).split("-").map(Number); const next = new Date(Date.UTC(year, month - 1 + amount, 1)); return dateFromKey(next.toISOString().slice(0, 10)); };
const dateLabel = (key: string) => new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", month: "long", day: "numeric", weekday: "short" }).format(dateFromKey(key));
const timeLabel = (value: string) => new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
function eventColor(event: Event) { return event.isShared ? styles.shared : event.isMine ? styles.mine : styles.partner; }

export default function CalendarPage() {
  const [view, setView] = useState<View>("month");
  const [cursor, setCursor] = useState(() => new Date());
  const [events, setEvents] = useState<Event[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Event | null>(null);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(jstDate(new Date()));
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [memo, setMemo] = useState("");
  const [isShared, setIsShared] = useState(false);

  const range = useMemo(() => {
    if (view === "day") { const key = jstDate(cursor); const start = dateFromKey(key); return { start, end: addDays(start, 1) }; }
    if (view === "week") { const start = startOfWeek(cursor); return { start, end: addDays(start, 7) }; }
    const first = monthStart(cursor); const gridStart = startOfWeek(first); const next = shiftMonth(first, 1); return { start: gridStart, end: startOfWeek(next) };
  }, [cursor, view]);
  const load = useCallback(async () => {
    const result = await apiFetch<{ events: Event[] }>(`/api/calendar?from=${encodeURIComponent(range.start.toISOString())}&to=${encodeURIComponent(range.end.toISOString())}`);
    if (!result.ok) { setError(result.error); return; } setError(""); setEvents(result.data.events);
  }, [range]);
  useEffect(() => { load(); }, [load]);

  const todayKey = jstDate(new Date());
  const keys = useMemo(() => { const result: string[] = []; for (let d = range.start; d < range.end; d = addDays(d, 1)) result.push(jstDate(d)); return result; }, [range]);
  const openCreate = (key = jstDate(cursor)) => { setSelected(null); setEditing(true); setTitle(""); setDate(key); setStartTime(""); setEndTime(""); setMemo(""); setIsShared(false); };
  const openEdit = (event: Event) => { setSelected(event); setEditing(true); setTitle(event.title); setDate(jstDate(new Date(event.startAt))); setStartTime(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tokyo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(event.startAt))); setEndTime(event.endAt ? new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tokyo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(event.endAt)) : ""); setMemo(event.memo || ""); setIsShared(event.isShared); };
  const save = async () => {
    if (!title.trim()) { setError("予定名を入力してください"); return; }
    setBusy(true); setError("");
    const body = { title, date, startTime, endTime, memo, isShared };
    const result = selected ? await sendJson(`/api/calendar/${selected.id}`, body, "PATCH") : await sendJson("/api/calendar", body);
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setEditing(false); setSelected(null); await load();
  };
  const remove = async () => { if (!selected || !window.confirm("この予定を削除しますか？")) return; setBusy(true); const result = await fetch(`/api/calendar/${selected.id}`, { method: "DELETE" }); setBusy(false); if (!result.ok) { setError("予定を削除できませんでした"); return; } setEditing(false); setSelected(null); await load(); };
  const move = (amount: number) => setCursor(current => view === "day" ? addDays(current, amount) : view === "week" ? addDays(current, amount * 7) : shiftMonth(current, amount));
  const heading = view === "day" ? dateLabel(jstDate(cursor)) : view === "week" ? `${dateLabel(jstDate(range.start))}〜${dateLabel(jstDate(addDays(range.end, -1)))}` : `${Number(jstDate(cursor).slice(0, 4))}年${Number(jstDate(cursor).slice(5, 7))}月`;
  const dayEvents = (key: string) => events.filter(e => jstDate(new Date(e.startAt)) === key);
  const showDetails = (event: Event) => { setSelected(event); setEditing(false); };

  return <div className={styles.container}>
    <div className={styles.heading}><h1>カレンダー</h1><button onClick={() => openCreate()}>＋ 予定を追加</button></div>
    <div className={styles.controls}><div className={styles.views}>{(["day","week","month"] as View[]).map(v => <button key={v} className={view === v ? styles.active : ""} onClick={() => setView(v)}>{v === "day" ? "日" : v === "week" ? "週" : "月"}</button>)}</div><div className={styles.navigation}><button onClick={() => move(-1)}>‹</button><strong>{heading}</strong><button onClick={() => move(1)}>›</button><button onClick={() => setCursor(new Date())}>今日</button></div></div>
    <div className={styles.legend}><span><i className={styles.sharedDot}/>二人の予定</span><span><i className={styles.mineDot}/>自分の予定</span><span><i className={styles.partnerDot}/>相手の予定</span></div>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {view === "month" ? <div className={styles.monthGrid}><div className={styles.weekdays}>{["月","火","水","木","金","土","日"].map(x => <span key={x}>{x}</span>)}</div><div className={styles.days}>{keys.map(key => <div key={key} className={`${styles.dayCell} ${key === todayKey ? styles.todayCell : ""} ${key.slice(0,7) !== jstDate(cursor).slice(0,7) ? styles.outside : ""}`}><button className={`${styles.dayNumber} ${key === todayKey ? styles.todayNumber : ""}`} onClick={() => { setCursor(dateFromKey(key)); setView("day"); }}>{Number(key.slice(-2))}</button>{dayEvents(key).slice(0, 2).map(e => <button key={e.id} className={`${styles.eventPill} ${eventColor(e)}`} onClick={() => showDetails(e)}>{e.hasTime ? timeLabel(e.startAt) + " " : ""}{e.title}</button>)}{dayEvents(key).length > 2 && <button className={styles.moreEvents} onClick={() => { setCursor(dateFromKey(key)); setView("day"); }}>＋{dayEvents(key).length - 2}件</button>}</div>)}</div></div> : <div className={styles.agenda}>{keys.map(key => <section key={key} className={`${styles.agendaDay} ${key === todayKey ? styles.todayAgendaDay : ""}`}><button className={`${styles.agendaDate} ${key === todayKey ? styles.todayAgendaDate : ""}`} onClick={() => { setCursor(dateFromKey(key)); setView("day"); }}>{dateLabel(key)}</button>{dayEvents(key).length ? dayEvents(key).map(e => <button key={e.id} className={`${styles.agendaEvent} ${eventColor(e)}`} onClick={() => showDetails(e)}><strong>{e.hasTime ? timeLabel(e.startAt) : "時間指定なし"}</strong><span>{e.title}</span></button>) : <p className={styles.empty}>予定はありません</p>}</section>)}</div>}
    {selected && !editing && <div className={styles.overlay} onClick={() => setSelected(null)}><section className={styles.modal} onClick={e => e.stopPropagation()}><button className={styles.close} onClick={() => setSelected(null)}>×</button><h2>{selected.title}</h2><p>{dateLabel(jstDate(new Date(selected.startAt)))}</p><p>{selected.hasTime ? timeLabel(selected.startAt) + (selected.endAt ? "〜" + timeLabel(selected.endAt) : "") : "時間指定なし"}</p><p>{selected.isShared ? "二人の予定" : selected.authorName + "さんの予定"}</p>{selected.memo && <p className={styles.memo}>{selected.memo}</p>}{selected.isMine && <div className={styles.actions}><button onClick={() => openEdit(selected)}>編集</button><button className={styles.delete} onClick={remove} disabled={busy}>削除</button></div>}</section></div>}
    {editing && <div className={styles.overlay} onClick={() => !busy && setEditing(false)}><section className={styles.modal} onClick={e => e.stopPropagation()}><button className={styles.close} onClick={() => setEditing(false)}>×</button><h2>{selected ? "予定を編集" : "予定を追加"}</h2><label>予定名<input value={title} onChange={e => setTitle(e.target.value)} maxLength={120}/></label><label>日付<input type="date" value={date} onChange={e => setDate(e.target.value)}/></label><div className={styles.timeFields}><label>開始時間（任意）<input type="time" value={startTime} onChange={e => setStartTime(e.target.value)}/></label><label>終了時間（任意）<input type="time" value={endTime} onChange={e => setEndTime(e.target.value)}/></label></div><label className={styles.check}><input type="checkbox" checked={isShared} onChange={e => setIsShared(e.target.checked)}/>二人の予定</label><label>メモ（任意）<textarea value={memo} onChange={e => setMemo(e.target.value)} rows={3}/></label>{error && <p className={styles.error}>{error}</p>}<div className={styles.actions}><button onClick={save} disabled={busy}>{busy ? "保存中…" : "保存"}</button><button onClick={() => setEditing(false)} disabled={busy}>キャンセル</button></div></section></div>}
  </div>;
}

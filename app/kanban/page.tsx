"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
  type Timestamp,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { PERIODE_AKTIF } from "@/lib/konfig";
import {
  DEFAULT_KANBAN_SIE,
  KANBAN_COLUMNS,
  sieColor,
  type KanbanBoard,
  type KanbanStatus,
  type KanbanTask,
} from "@/lib/kanban";

const FALLBACK_BOARD: KanbanBoard = {
  id: "_default",
  judul: "Papan Tugas Kepanitiaan",
  sieList: [...DEFAULT_KANBAN_SIE],
  aktif: true,
  createdAt: null,
};

type FormState = {
  judul: string;
  sie: string;
  catatan: string;
  pic: string;
  deadline: string;
  status: KanbanStatus;
};

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatDeadline(iso: string): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function sortTasks(a: KanbanTask, b: KanbanTask): number {
  if (a.deadline && b.deadline && a.deadline !== b.deadline) {
    return a.deadline.localeCompare(b.deadline);
  }
  if (a.deadline && !b.deadline) return -1;
  if (!a.deadline && b.deadline) return 1;
  return (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0);
}

export default function KanbanPage() {
  const [boards, setBoards] = useState<KanbanBoard[]>([]);
  const [boardsLoaded, setBoardsLoaded] = useState(false);
  const [selectedBoardId, setSelectedBoardId] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    try {
      return new URLSearchParams(window.location.search).get("board") ?? "";
    } catch {
      return "";
    }
  });

  const [tasks, setTasks] = useState<KanbanTask[]>([]);
  const [tasksLoaded, setTasksLoaded] = useState(false);
  const [err, setErr] = useState("");
  const [pengurusNames, setPengurusNames] = useState<string[]>([]);

  const [cari, setCari] = useState("");
  const [filterSie, setFilterSie] = useState("");
  const [mobileCol, setMobileCol] = useState<"all" | KanbanStatus>("all");

  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>({
    judul: "",
    sie: DEFAULT_KANBAN_SIE[0],
    catatan: "",
    pic: "",
    deadline: "",
    status: "todo",
  });
  const [busy, setBusy] = useState(false);
  const [formErr, setFormErr] = useState("");

  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<KanbanStatus | null>(null);

  useEffect(() => {
    if (!db) return;
    return onSnapshot(
      collection(db, "kanban_boards"),
      (snap) => {
        const list: KanbanBoard[] = snap.docs
          .map((d) => {
            const data = d.data();
            const rawSie = Array.isArray(data.sieList)
              ? (data.sieList as unknown[]).filter(
                  (s): s is string => typeof s === "string" && !!s.trim(),
                )
              : [];
            return {
              id: d.id,
              judul: (data.judul as string) ?? "(tanpa judul)",
              sieList: rawSie.length ? rawSie : [...DEFAULT_KANBAN_SIE],
              aktif: data.aktif !== false,
              createdAt: (data.createdAt as Timestamp | undefined) ?? null,
            };
          })
          .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
        setBoards(list);
        setBoardsLoaded(true);
      },
      () => {
        setBoardsLoaded(true);
      },
    );
  }, []);

  useEffect(() => {
    if (!db) return;
    return onSnapshot(
      collection(db, "kanban"),
      (snap) => {
        const list: KanbanTask[] = snap.docs.map((d) => {
          const data = d.data();
          const st = data.status;
          return {
            id: d.id,
            boardId: (data.boardId as string) ?? "",
            judul: (data.judul as string) ?? "(tanpa judul)",
            sie: (data.sie as string) ?? "",
            catatan: (data.catatan as string) ?? "",
            pic: (data.pic as string) ?? "",
            deadline: (data.deadline as string) ?? "",
            status: st === "doing" || st === "done" ? st : "todo",
            createdAt: (data.createdAt as Timestamp | undefined) ?? null,
            updatedAt: (data.updatedAt as Timestamp | undefined) ?? null,
          };
        });
        setTasks(list);
        setTasksLoaded(true);
        setErr("");
      },
      () => {
        setTasksLoaded(true);
        setErr(
          "Gagal memuat papan Kanban. Pastikan Firestore Rules untuk koleksi kanban sudah dipublish.",
        );
      },
    );
  }, []);

  useEffect(() => {
    if (!db) return;
    return onSnapshot(
      collection(db, "pengurus"),
      (snap) => {
        const names = new Set<string>();
        for (const d of snap.docs) {
          const data = d.data();
          const periode = (data.periode as string) ?? "";
          const nama = ((data.nama as string) ?? "").trim();
          if (nama && (!periode || periode === PERIODE_AKTIF)) {
            names.add(nama);
          }
        }
        setPengurusNames([...names].sort((a, b) => a.localeCompare(b)));
      },
      () => undefined,
    );
  }, []);

  useEffect(() => {
    if (!formOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setFormOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [formOpen]);

  const visibleBoards = useMemo(() => {
    const active = boards.filter((b) => b.aktif);
    if (selectedBoardId) {
      const explicit = boards.find((b) => b.id === selectedBoardId);
      if (explicit && !explicit.aktif) return [explicit, ...active];
    }
    return active.length ? active : boards;
  }, [boards, selectedBoardId]);

  const activeBoard = useMemo(() => {
    if (!visibleBoards.length) return FALLBACK_BOARD;
    if (selectedBoardId) {
      const found = visibleBoards.find((b) => b.id === selectedBoardId);
      if (found) return found;
    }
    return visibleBoards[0];
  }, [visibleBoards, selectedBoardId]);

  useEffect(() => {
    if (typeof window === "undefined" || !boardsLoaded || activeBoard.id === "_default") return;
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get("board") !== activeBoard.id) {
        url.searchParams.set("board", activeBoard.id);
        window.history.replaceState(null, "", url.toString());
      }
    } catch {}
  }, [boardsLoaded, activeBoard.id]);

  const boardTasks = useMemo(() => {
    if (activeBoard.id === "_default") return tasks;
    const isPrimary = visibleBoards[0]?.id === activeBoard.id;
    return tasks.filter(
      (t) =>
        t.boardId === activeBoard.id ||
        (isPrimary && (!t.boardId || t.boardId === "_default")),
    );
  }, [tasks, activeBoard.id, visibleBoards]);

  const sieList = useMemo(() => {
    const set = new Set<string>(activeBoard.sieList);
    for (const t of boardTasks) {
      if (t.sie.trim()) set.add(t.sie.trim());
    }
    return [...set];
  }, [activeBoard.sieList, boardTasks]);

  const sieCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const t of boardTasks) {
      if (!t.sie.trim()) continue;
      counts[t.sie.trim()] = (counts[t.sie.trim()] ?? 0) + 1;
    }
    return counts;
  }, [boardTasks]);

  const filteredTasks = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return boardTasks.filter((t) => {
      if (filterSie && t.sie.trim() !== filterSie) return false;
      if (!q) return true;
      return (
        t.judul.toLowerCase().includes(q) ||
        t.sie.toLowerCase().includes(q) ||
        t.pic.toLowerCase().includes(q) ||
        t.catatan.toLowerCase().includes(q)
      );
    });
  }, [boardTasks, cari, filterSie]);

  const grouped = useMemo(() => {
    const map: Record<KanbanStatus, KanbanTask[]> = {
      todo: [],
      doing: [],
      done: [],
    };
    for (const t of filteredTasks) {
      map[t.status].push(t);
    }
    map.todo.sort(sortTasks);
    map.doing.sort(sortTasks);
    map.done.sort(sortTasks);
    return map;
  }, [filteredTasks]);

  function selectBoard(id: string) {
    setSelectedBoardId(id);
    setFilterSie("");
  }

  function openNewForm(defaultStatus: KanbanStatus = "todo") {
    setEditId(null);
    setForm({
      judul: "",
      sie: filterSie || sieList[0] || DEFAULT_KANBAN_SIE[0],
      catatan: "",
      pic: "",
      deadline: "",
      status: defaultStatus,
    });
    setFormErr("");
    setFormOpen(true);
  }

  function openEditForm(task: KanbanTask) {
    setEditId(task.id);
    setForm({
      judul: task.judul,
      sie: task.sie || sieList[0] || DEFAULT_KANBAN_SIE[0],
      catatan: task.catatan,
      pic: task.pic,
      deadline: task.deadline,
      status: task.status,
    });
    setFormErr("");
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    setEditId(null);
    setFormErr("");
  }

  async function submitForm(e: FormEvent) {
    e.preventDefault();
    if (!db) return;
    const judul = form.judul.trim();
    const sie = form.sie.trim();
    const catatan = form.catatan.trim();
    const pic = form.pic.trim();
    const deadline = form.deadline.trim();

    if (!judul) return setFormErr("Judul tugas wajib diisi.");
    if (judul.length > 140) return setFormErr("Judul maksimal 140 karakter.");
    if (sie.length > 60) return setFormErr("Nama sie maksimal 60 karakter.");
    if (catatan.length > 500) return setFormErr("Catatan maksimal 500 karakter.");
    if (pic.length > 80) return setFormErr("Nama PIC maksimal 80 karakter.");

    setBusy(true);
    setFormErr("");
    try {
      const payload = {
        boardId: activeBoard.id === "_default" ? "" : activeBoard.id,
        judul,
        sie,
        catatan,
        pic,
        deadline,
        status: form.status,
        updatedAt: serverTimestamp(),
      };
      if (editId) {
        await updateDoc(doc(db, "kanban", editId), payload);
      } else {
        await addDoc(collection(db, "kanban"), {
          ...payload,
          createdAt: serverTimestamp(),
        });
      }
      closeForm();
    } catch {
      setFormErr("Gagal menyimpan tugas. Periksa koneksi atau Firestore Rules.");
    } finally {
      setBusy(false);
    }
  }

  async function moveTask(task: KanbanTask, nextStatus: KanbanStatus) {
    if (!db || task.status === nextStatus) return;
    setErr("");
    try {
      await updateDoc(doc(db, "kanban", task.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch {
      setErr("Gagal memindahkan kartu tugas.");
    }
  }

  async function removeTask(task: KanbanTask) {
    if (!db) return;
    if (!confirm(`Hapus tugas "${task.judul}"?`)) return;
    setErr("");
    try {
      await deleteDoc(doc(db, "kanban", task.id));
      if (editId === task.id) closeForm();
    } catch {
      setErr("Gagal menghapus tugas.");
    }
  }

  const today = todayIso();
  const loaded = boardsLoaded && tasksLoaded;

  if (!db) {
    return (
      <div className="kb-page">
        <div className="abs-kartu">
          <p className="adm-err">Firebase belum dikonfigurasi.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="kb-page">
      <header className="abs-hero abs-hero--compact kb-header">
        <div className="abs-hero-row kb-top-bar">
          <div className="kb-nav-links">
            <Link className="abs-link" href="/">
              ← Web utama
            </Link>
            <Link className="abs-link" href="/absen">
              Absensi
            </Link>
            <Link className="abs-link" href="/admin?tab=kanban">
              Kelola Judul (Admin)
            </Link>
          </div>
          <button
            type="button"
            className="adm-btn small kb-primary-add"
            onClick={() => openNewForm(mobileCol === "all" ? "todo" : mobileCol)}
          >
            + Tambah tugas
          </button>
        </div>

        <div className="kb-title-row">
          <div className="abs-brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="Logo BEM FT" />
            <div>
              <h1>{activeBoard.judul}</h1>
              <p>Papan tugas per sie · Terbuka untuk panitia (tanpa login)</p>
            </div>
          </div>

          <div className="kb-board-meta">
            {visibleBoards.length > 1 && (
              <select
                className="adm-in kb-board-select"
                value={activeBoard.id}
                onChange={(e) => selectBoard(e.target.value)}
                aria-label="Pilih papan kegiatan"
              >
                {visibleBoards.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.judul}
                    {b.aktif ? "" : " (arsip)"}
                  </option>
                ))}
              </select>
            )}
            <div className="kb-summary">
              <span>
                To Do: <strong>{grouped.todo.length}</strong>
              </span>
              <span>
                Dikerjakan: <strong>{grouped.doing.length}</strong>
              </span>
              <span>
                Selesai: <strong>{grouped.done.length}</strong>
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Filter Sie / Divisi — horizontal scroll di mobile, wrap rapi di desktop */}
      <nav className="kb-sie-bar" aria-label="Filter divisi / sie">
        <button
          type="button"
          className={`kb-sie-pill ${filterSie === "" ? "is-active" : ""}`}
          onClick={() => setFilterSie("")}
        >
          <span>Semua Sie</span>
          <span className="kb-sie-num">{boardTasks.length}</span>
        </button>
        {sieList.map((sie) => {
          const count = sieCounts[sie] ?? 0;
          const active = filterSie === sie;
          return (
            <button
              key={sie}
              type="button"
              className={`kb-sie-pill ${active ? "is-active" : ""}`}
              onClick={() => setFilterSie(active ? "" : sie)}
            >
              <span>{sie}</span>
              <span className="kb-sie-num">{count}</span>
            </button>
          );
        })}
      </nav>

      <div className="kb-toolbar">
        <input
          type="search"
          className="adm-in kb-search"
          placeholder="Cari judul tugas, sie, PIC, atau catatan…"
          value={cari}
          onChange={(e) => setCari(e.target.value)}
          aria-label="Cari tugas kanban"
        />
        {(cari || filterSie) && (
          <button
            type="button"
            className="adm-btn small ghost"
            onClick={() => {
              setCari("");
              setFilterSie("");
            }}
          >
            Reset filter
          </button>
        )}
      </div>

      {/* Tab kolom khusus mobile supaya tidak perlu scroll panjang */}
      <div className="kb-mobile-tabs" role="tablist" aria-label="Pilih kolom di layar kecil">
        <button
          type="button"
          role="tab"
          aria-selected={mobileCol === "all"}
          className={`kb-mobile-tab ${mobileCol === "all" ? "is-active" : ""}`}
          onClick={() => setMobileCol("all")}
        >
          Semua ({filteredTasks.length})
        </button>
        {KANBAN_COLUMNS.map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={mobileCol === c.id}
            className={`kb-mobile-tab ${mobileCol === c.id ? "is-active" : ""}`}
            onClick={() => setMobileCol(c.id)}
          >
            {c.label} ({grouped[c.id].length})
          </button>
        ))}
      </div>

      {err && <p className="adm-err">{err}</p>}

      {!loaded ? (
        <div className="abs-kartu abs-kartu--empty" aria-live="polite">
          <p>Memuat papan Kanban…</p>
        </div>
      ) : (
        <div className="kb-board">
          {KANBAN_COLUMNS.map((col, colIdx) => {
            const list = grouped[col.id];
            const prevCol = colIdx > 0 ? KANBAN_COLUMNS[colIdx - 1] : null;
            const nextCol =
              colIdx < KANBAN_COLUMNS.length - 1 ? KANBAN_COLUMNS[colIdx + 1] : null;
            const isOver = dragOverCol === col.id;
            const hiddenOnMobile = mobileCol !== "all" && mobileCol !== col.id;

            return (
              <section
                key={col.id}
                className={`kb-col ${col.badgeClass} ${isOver ? "is-drag-over" : ""} ${
                  hiddenOnMobile ? "is-mobile-hidden" : ""
                }`}
                aria-label={`Kolom ${col.label}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverCol !== col.id) setDragOverCol(col.id);
                }}
                onDragLeave={() => {
                  if (dragOverCol === col.id) setDragOverCol(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const id = e.dataTransfer.getData("text/plain") || dragId;
                  setDragOverCol(null);
                  setDragId(null);
                  if (!id) return;
                  const target = boardTasks.find((t) => t.id === id);
                  if (target) void moveTask(target, col.id);
                }}
              >
                <div className="kb-col-head">
                  <div className="kb-col-title">
                    <span className={`kb-dot ${col.badgeClass}`} aria-hidden="true" />
                    <h2>{col.label}</h2>
                    <span className="kb-count">{list.length}</span>
                  </div>
                  <button
                    type="button"
                    className="kb-add-mini"
                    onClick={() => openNewForm(col.id)}
                    title={`Tambah ke ${col.label}`}
                    aria-label={`Tambah tugas ke ${col.label}`}
                  >
                    +
                  </button>
                </div>

                <div className="kb-col-list">
                  {list.length === 0 ? (
                    <p className="kb-empty">{col.emptyText}</p>
                  ) : (
                    list.map((task) => {
                      const isOverdue =
                        !!task.deadline && task.status !== "done" && task.deadline < today;
                      const isDueToday =
                        !!task.deadline && task.status !== "done" && task.deadline === today;
                      const badgeStyle = task.sie ? sieColor(task.sie, sieList) : null;

                      return (
                        <article
                          key={task.id}
                          className={`kb-card ${dragId === task.id ? "is-dragging" : ""}`}
                          draggable
                          onDragStart={(e) => {
                            setDragId(task.id);
                            e.dataTransfer.setData("text/plain", task.id);
                            e.dataTransfer.effectAllowed = "move";
                          }}
                          onDragEnd={() => {
                            setDragId(null);
                            setDragOverCol(null);
                          }}
                        >
                          {task.sie && badgeStyle && (
                            <div className="kb-card-sie-row">
                              <span
                                className="kb-sie-badge"
                                style={{
                                  backgroundColor: badgeStyle.bg,
                                  borderColor: badgeStyle.border,
                                  color: badgeStyle.text,
                                }}
                              >
                                {task.sie}
                              </span>
                            </div>
                          )}

                          <div className="kb-card-top">
                            <h3>{task.judul}</h3>
                          </div>

                          {task.catatan && (
                            <p className="kb-card-note">{task.catatan}</p>
                          )}

                          {(task.pic || task.deadline) && (
                            <div className="kb-card-meta">
                              {task.pic && (
                                <span className="kb-pill kb-pill--pic">👤 {task.pic}</span>
                              )}
                              {task.deadline && (
                                <span
                                  className={`kb-pill ${
                                    isOverdue
                                      ? "kb-pill--overdue"
                                      : isDueToday
                                        ? "kb-pill--today"
                                        : "kb-pill--date"
                                  }`}
                                >
                                  📅 {formatDeadline(task.deadline)}
                                  {isOverdue
                                    ? " · Terlambat"
                                    : isDueToday
                                      ? " · Hari ini"
                                      : ""}
                                </span>
                              )}
                            </div>
                          )}

                          <div className="kb-card-actions">
                            {/* Tombol geser cepat (desktop) + select status 1-tap (nyaman di mobile) */}
                            <div className="kb-move-btns">
                              {prevCol && (
                                <button
                                  type="button"
                                  className="kb-icon-btn"
                                  onClick={() => void moveTask(task, prevCol.id)}
                                  title={`Pindah ke ${prevCol.label}`}
                                >
                                  ← {prevCol.label}
                                </button>
                              )}
                              {nextCol && (
                                <button
                                  type="button"
                                  className="kb-icon-btn"
                                  onClick={() => void moveTask(task, nextCol.id)}
                                  title={`Pindah ke ${nextCol.label}`}
                                >
                                  {nextCol.label} →
                                </button>
                              )}
                            </div>

                            <div className="kb-card-right-actions">
                              <select
                                className="kb-status-select"
                                value={task.status}
                                aria-label={`Ubah status ${task.judul}`}
                                onChange={(e) =>
                                  void moveTask(task, e.target.value as KanbanStatus)
                                }
                              >
                                {KANBAN_COLUMNS.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.label}
                                  </option>
                                ))}
                              </select>
                              <div className="kb-edit-group">
                                <button
                                  type="button"
                                  className="kb-text-btn"
                                  onClick={() => openEditForm(task)}
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  className="kb-text-btn is-danger"
                                  onClick={() => void removeTask(task)}
                                >
                                  Hapus
                                </button>
                              </div>
                            </div>
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {formOpen && (
        <div
          className="kb-modal-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeForm();
          }}
        >
          <form
            className="adm-card kb-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="kb-modal-title"
            onSubmit={submitForm}
          >
            <div className="adm-row adm-between">
              <h2 id="kb-modal-title" className="adm-cardtitle">
                {editId ? "Edit Tugas" : "Tambah Tugas Baru"}
              </h2>
              <button
                type="button"
                className="adm-btn small ghost"
                onClick={closeForm}
              >
                Tutup
              </button>
            </div>

            <div className="adm-grid">
              <label>
                Judul Tugas
                <input
                  className="adm-in"
                  required
                  autoFocus
                  maxLength={140}
                  placeholder="Mis. Rundown acara & briefing korlap"
                  value={form.judul}
                  onChange={(e) => setForm((p) => ({ ...p, judul: e.target.value }))}
                />
              </label>

              <label>
                Sie / Divisi
                <select
                  className="adm-in"
                  value={form.sie}
                  onChange={(e) => setForm((p) => ({ ...p, sie: e.target.value }))}
                >
                  {sieList.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                  <option value="">(Tanpa Sie)</option>
                </select>
              </label>

              <label>
                PIC (Penanggung Jawab)
                <input
                  className="adm-in"
                  maxLength={80}
                  list="kb-pengurus-list"
                  placeholder="Nama PIC (opsional)"
                  value={form.pic}
                  onChange={(e) => setForm((p) => ({ ...p, pic: e.target.value }))}
                />
                <datalist id="kb-pengurus-list">
                  {pengurusNames.map((nama) => (
                    <option key={nama} value={nama} />
                  ))}
                </datalist>
              </label>

              <label>
                Deadline
                <input
                  type="date"
                  className="adm-in"
                  value={form.deadline}
                  onChange={(e) => setForm((p) => ({ ...p, deadline: e.target.value }))}
                />
              </label>

              <label>
                Kolom Status
                <select
                  className="adm-in"
                  value={form.status}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, status: e.target.value as KanbanStatus }))
                  }
                >
                  {KANBAN_COLUMNS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label>
              Catatan (opsional)
              <textarea
                className="adm-in"
                rows={3}
                maxLength={500}
                placeholder="Detail kebutuhan, checklist singkat, atau link dokumen…"
                value={form.catatan}
                onChange={(e) => setForm((p) => ({ ...p, catatan: e.target.value }))}
              />
            </label>

            {formErr && <p className="adm-err">{formErr}</p>}

            <div className="adm-row kb-modal-footer">
              <button type="submit" className="adm-btn" disabled={busy}>
                {busy ? "Menyimpan…" : editId ? "Simpan Perubahan" : "Tambah ke Board"}
              </button>
              <button
                type="button"
                className="adm-btn ghost"
                disabled={busy}
                onClick={closeForm}
              >
                Batal
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

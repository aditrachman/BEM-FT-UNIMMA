import type { Timestamp } from "firebase/firestore";

export type KanbanStatus = "todo" | "doing" | "done";

export const DEFAULT_KANBAN_SIE = [
  "Sie Acara & Korlap",
  "Sie Konsum",
  "Sie PDD",
  "Sie Humas",
  "Sie Perkap",
  "Sie KSK",
  "Sekretaris",
  "Bendahara",
] as const;

export type KanbanBoard = {
  id: string;
  judul: string;
  sieList: string[];
  aktif: boolean;
  createdAt: Timestamp | null;
};

export type KanbanTask = {
  id: string;
  boardId: string;
  judul: string;
  sie: string;
  catatan: string;
  pic: string;
  deadline: string;
  status: KanbanStatus;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
};

export const KANBAN_COLUMNS: {
  id: KanbanStatus;
  label: string;
  badgeClass: string;
  emptyText: string;
}[] = [
  {
    id: "todo",
    label: "To Do",
    badgeClass: "is-todo",
    emptyText: "Belum ada tugas di To Do.",
  },
  {
    id: "doing",
    label: "Dikerjakan",
    badgeClass: "is-doing",
    emptyText: "Belum ada tugas yang sedang dikerjakan.",
  },
  {
    id: "done",
    label: "Selesai",
    badgeClass: "is-done",
    emptyText: "Belum ada tugas yang selesai.",
  },
];

const SIE_COLOR_PALETTE = [
  { bg: "#ede9fe", border: "#ddd6fe", text: "#5b21b6" }, // ungu - acara/korlap
  { bg: "#fef3c7", border: "#fde68a", text: "#92400e" }, // amber - konsum
  { bg: "#fce7f3", border: "#fbcfe8", text: "#9d174d" }, // pink - pdd
  { bg: "#e0f2fe", border: "#bae6fd", text: "#075985" }, // biru - humas
  { bg: "#dcfce7", border: "#bbf7d0", text: "#166534" }, // hijau - perkap
  { bg: "#ffedd5", border: "#fed7aa", text: "#9a3412" }, // oranye - ksk
  { bg: "#f1f5f9", border: "#cbd5e1", text: "#334155" }, // slate - sekretaris
  { bg: "#ecfeff", border: "#a5f3fc", text: "#155e75" }, // cyan - bendahara
];

export function sieColor(sie: string, list: string[]): { bg: string; border: string; text: string } {
  const idx = list.indexOf(sie);
  if (idx >= 0) return SIE_COLOR_PALETTE[idx % SIE_COLOR_PALETTE.length];
  let hash = 0;
  for (let i = 0; i < sie.length; i++) {
    hash = (hash * 31 + sie.charCodeAt(i)) | 0;
  }
  return SIE_COLOR_PALETTE[Math.abs(hash) % SIE_COLOR_PALETTE.length];
}

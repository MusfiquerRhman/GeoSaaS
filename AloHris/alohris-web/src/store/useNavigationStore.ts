import { create } from "zustand";
export const useNavigationStore = create<{ open: boolean; toggle: () => void; reset: () => void }>(
  (set) => ({
    open: false,
    toggle: () => set((s) => ({ open: !s.open })),
    reset: () => set({ open: false }),
  }),
);

"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import type { MapPreference } from "@/shared/lib/map-preference";
import type { MapDisplay } from "@/entities/parking-lot/pricing";

type State = {
  selected: { id: string; scope: string } | null;
  leftOpen: boolean;
  rightOpen: boolean;
  mobileView: "list" | "map";
  fullMap: boolean;
  sheetOpen: boolean;
  mapPreference: MapPreference;
  mapDisplay: MapDisplay | null;
  comparison: { scope: string; ids: string[] } | null;
  select: (selection: State["selected"]) => void;
  toggle: (side: "left" | "right") => void;
  setMobileView: (view: State["mobileView"]) => void;
  setFullMap: (full: boolean) => void;
  setSheetOpen: (open: boolean) => void;
  setMapPreference: (preference: MapPreference) => void;
  setMapDisplay: (display: MapDisplay) => void;
  toggleComparison: (scope: string, id: string) => void;
  clearComparison: () => void;
};

export const makeWorkspaceStore = (mobileView: State["mobileView"] = "list", mapPreference: MapPreference = "auto") => createStore<State>()((set) => ({
  selected: null,
  leftOpen: true,
  rightOpen: true,
  mobileView,
  fullMap: false,
  sheetOpen: false,
  mapPreference,
  mapDisplay: null,
  comparison: null,
  select: (selection) => set(selection ? { selected: selection, rightOpen: true } : { selected: null, sheetOpen: false }),
  toggle: (side) => set((state) => side === "left" ? { leftOpen: !state.leftOpen } : { rightOpen: !state.rightOpen }),
  setMobileView: (view) => set({ mobileView: view }),
  setFullMap: (fullMap) => set({ fullMap }),
  setSheetOpen: (sheetOpen) => set({ sheetOpen }),
  setMapPreference: (mapPreference) => set({ mapPreference }),
  setMapDisplay: (mapDisplay) => set({ mapDisplay }),
  toggleComparison: (scope, id) => set(state => {
    const ids = state.comparison?.scope === scope ? state.comparison.ids : [];
    if (!ids.includes(id) && ids.length >= 3) return state;
    return { comparison: { scope, ids: ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id] } };
  }),
  clearComparison: () => set({ comparison: null }),
}));

const WorkspaceContext = createContext<ReturnType<typeof makeWorkspaceStore> | null>(null);

export function WorkspaceProvider({ children, initialMapPreference }: { children: ReactNode; initialMapPreference: MapPreference }) {
  const [store] = useState(() => makeWorkspaceStore("map", initialMapPreference));
  return <WorkspaceContext.Provider value={store}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace<T>(selector: (state: State) => T) {
  const store = useContext(WorkspaceContext);
  if (!store) throw new Error("WorkspaceProvider required");
  return useStore(store, selector);
}

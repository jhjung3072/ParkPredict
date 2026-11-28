"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";

type State = {
  selected: { id: string; scope: string } | null;
  leftOpen: boolean;
  rightOpen: boolean;
  mobileView: "list" | "map";
  select: (selection: State["selected"]) => void;
  toggle: (side: "left" | "right") => void;
  setMobileView: (view: State["mobileView"]) => void;
};

export const makeWorkspaceStore = () => createStore<State>()((set) => ({
  selected: null,
  leftOpen: true,
  rightOpen: true,
  mobileView: "list",
  select: (selection) => set(selection ? { selected: selection, rightOpen: true } : { selected: null }),
  toggle: (side) => set((state) => side === "left" ? { leftOpen: !state.leftOpen } : { rightOpen: !state.rightOpen }),
  setMobileView: (view) => set({ mobileView: view }),
}));

const WorkspaceContext = createContext<ReturnType<typeof makeWorkspaceStore> | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [store] = useState(makeWorkspaceStore);
  return <WorkspaceContext.Provider value={store}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace<T>(selector: (state: State) => T) {
  const store = useContext(WorkspaceContext);
  if (!store) throw new Error("WorkspaceProvider required");
  return useStore(store, selector);
}

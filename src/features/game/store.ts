"use client";

import { create } from "zustand";
import type { ChatMessage, GameState, RoleId } from "./types";
import { clearSession, saveSession, type PlayerSession } from "@/lib/session";
import type { PublicRoom } from "../../../server/src/socket/events";

export type GameAlert = { id: number; message: string };

const MAX_ALERTS = 3;
let nextAlertId = 1;

type DetectiveResult = { targetId: string; correct: boolean };

type GameStore = {
  name: string;
  avatar: string;
  room?: PublicRoom;
  game?: GameState;
  playerId?: string;
  session?: PlayerSession;
  ownRole?: RoleId;
  allyIds: string[];
  nightSubmitted: boolean;
  messages: ChatMessage[];
  alerts: GameAlert[];
  detectiveResult?: DetectiveResult;
  setName: (name: string) => void;
  setAvatar: (avatar: string) => void;
  setRoom: (room?: PublicRoom) => void;
  setGame: (game?: GameState) => void;
  startSession: (session: PlayerSession) => void;
  setOwnRole: (role?: RoleId, allyIds?: string[]) => void;
  setNightSubmitted: (nightSubmitted: boolean) => void;
  addMessage: (message: ChatMessage) => void;
  clearMessages: () => void;
  showAlert: (message: string) => void;
  dismissAlert: (id: number) => void;
  setDetectiveResult: (result?: DetectiveResult) => void;
  resetSession: () => void;
};

export const useGameStore = create<GameStore>()((set) => ({
  name: "",
  avatar: "emanuel",
  messages: [],
  alerts: [],
  allyIds: [],
  nightSubmitted: false,
  setName: (name) => set({ name }),
  setAvatar: (avatar) => set({ avatar }),
  setRoom: (room) => set({ room }),
  setGame: (game) => set({ game }),
  startSession: (session) => {
    saveSession(session);
    set({ session, playerId: session.playerId });
  },
  setOwnRole: (ownRole, allyIds = []) => set({ ownRole, allyIds }),
  setNightSubmitted: (nightSubmitted) => set({ nightSubmitted }),
  addMessage: (message) =>
    set((state) => ({ messages: [...state.messages, message] })),
  clearMessages: () => set({ messages: [] }),
  showAlert: (message) =>
    set((state) =>
      state.alerts.some((alert) => alert.message === message)
        ? state
        : { alerts: [...state.alerts, { id: nextAlertId++, message }].slice(-MAX_ALERTS) },
    ),
  dismissAlert: (id) =>
    set((state) => ({ alerts: state.alerts.filter((alert) => alert.id !== id) })),
  setDetectiveResult: (detectiveResult) => set({ detectiveResult }),
  resetSession: () => {
    clearSession();
    set({
      room: undefined,
      game: undefined,
      playerId: undefined,
      session: undefined,
      ownRole: undefined,
      allyIds: [],
      nightSubmitted: false,
      detectiveResult: undefined,
      messages: [],
    });
  },
}));

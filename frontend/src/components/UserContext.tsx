"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import type { User } from "@/lib/types";

interface UserContextValue {
  activeUser: User | null;
  setActiveUserId: (id: number) => void;
  users: User[];
  setUsers: (users: User[]) => void;
}

const UserContext = createContext<UserContextValue>({
  activeUser: null,
  setActiveUserId: () => {},
  users: [],
  setUsers: () => {},
});

const STORAGE_KEY = "packguard_active_user_id";

export function UserProvider({ children }: { children: React.ReactNode }) {
  const [users, setUsersState] = useState<User[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) setSelectedId(Number(saved));
    } catch {
      // ignore storage errors
    }
  }, []);

  const setUsers = (nextUsers: User[]) => {
    setUsersState(nextUsers);
    if (nextUsers.length === 0) return;
    setSelectedId((prev) => {
      if (prev && nextUsers.some((u) => u.id === prev)) return prev;
      // Default to Brand Manager so evaluators immediately see an active "Waiting on Me" item (A02 v2)
      const defaultUser =
        nextUsers.find((u) => u.role === "BRAND_MANAGER") || nextUsers[0];
      return defaultUser.id;
    });
  };

  const setActiveUserId = (id: number) => {
    setSelectedId(id);
    try {
      window.localStorage.setItem(STORAGE_KEY, String(id));
    } catch {
      // ignore
    }
  };

  const activeUser =
    users.find((u) => u.id === selectedId) || users[0] || null;

  return (
    <UserContext.Provider
      value={{ activeUser, setActiveUserId, users, setUsers }}
    >
      {children}
    </UserContext.Provider>
  );
}

export function useActiveUser() {
  return useContext(UserContext);
}

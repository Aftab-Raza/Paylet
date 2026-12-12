import { createContext } from "react";
import type { RefObject } from "react";
export const Workspace = createContext<{
  initials: string;
  quick: () => void;
  bill: RefObject<(() => void) | null>;
  revision: number;
}>({ initials: "", quick: () => {}, bill: { current: null }, revision: 0 });

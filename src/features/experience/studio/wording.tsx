"use client";

import { createContext, useContext, useMemo } from "react";

import { setClientTermAction } from "@/features/wording/actions";
import { CLIENT, clientWords, type ClientTerm } from "@/features/wording/model";

// How she names the people who book (« clients », « clientes », or her own
// word), everywhere her space speaks of them. « clients » until she chooses.
const Term = createContext({ term: CLIENT, save: setClientTermAction });

export function ClientTermProvider({
  term,
  save = setClientTermAction,
  children,
}: {
  term: ClientTerm;
  /** A preview keeps the word to itself. */
  save?: typeof setClientTermAction;
  children: React.ReactNode;
}) {
  const value = useMemo(() => ({ term, save }), [term, save]);
  return <Term.Provider value={value}>{children}</Term.Provider>;
}

export const useClientTerm = () => useContext(Term);

export function useClientWords() {
  const { term } = useClientTerm();
  return useMemo(() => clientWords(term), [term]);
}

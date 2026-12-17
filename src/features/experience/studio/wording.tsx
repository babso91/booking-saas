"use client";

import { createContext, useContext } from "react";

import { clientWord, type ClientTerm } from "@/features/wording/model";

// How she names her clients (« clientes » or « clients », her choice),
// everywhere her studio speaks of them. « clients » until she chooses.
const Term = createContext<ClientTerm>("client");

export function ClientTermProvider({
  term,
  children,
}: {
  term: ClientTerm;
  children: React.ReactNode;
}) {
  return <Term.Provider value={term}>{children}</Term.Provider>;
}

export function useClientWords() {
  const term = useContext(Term);
  return {
    client: clientWord(term),
    clients: clientWord(term, { plural: true }),
    Clients: clientWord(term, { plural: true, capital: true }),
  };
}

import { createContext, useContext } from 'react';

export const UserContext = createContext(null);
export function useSession() { return useContext(UserContext); }
export function useUser() { return useSession().user; }
export function useIsAdmin() { return useUser()?.role === 'admin'; }

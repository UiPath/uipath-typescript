import React, { useState, useEffect, useRef, createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import { UiPath } from '@uipath/uipath-typescript/core';
import { reportError } from '@/lib/errors';

interface AuthContextType {
  isAuthenticated: boolean;
  isLoading: boolean;
  sdk: UiPath;
  login: () => Promise<void>;
  logout: () => void;
  error: string | null;
  /** Active tenant (for display + Action Center URL construction). */
  tenant: string;
  /** Organization slug (for display + Action Center URL construction). */
  org: string;
  /** API base URL the SDK calls (for Action Center URL construction). */
  baseUrl: string;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // `new UiPath()` reads clientId/orgName/tenantName/baseUrl/scope/redirectUri
  // from <meta name="uipath:*"> tags. The uipathCodedApps() Vite plugin injects
  // them locally from uipath.json + .uipath/ (uip login); the platform injects
  // them in production.
  const [sdk] = useState<UiPath>(() => new UiPath());
  const didInit = useRef(false);

  useEffect(() => {
    // Guard against React Strict Mode's double-invocation in dev.
    // OAuth authorization codes are single-use — calling completeOAuth()
    // twice would fail the second time with "Authentication failed".
    if (didInit.current) return;
    didInit.current = true;

    const initializeAuth = async () => {
      setIsLoading(true);
      setError(null);
      try {
        // completeOAuth() puts back the address sign-in started from, query
        // included, and drops `code` and `state`, so the URL needs no cleanup.
        if (sdk.isInOAuthCallback()) {
          await sdk.completeOAuth();
        }
        setIsAuthenticated(sdk.isAuthenticated());
      } catch (err) {
        setError(reportError('Authentication failed. Check the app configuration and try again.', err));
      } finally {
        setIsLoading(false);
      }
    };
    initializeAuth();
  }, [sdk]);

  const login = async () => {
    setIsLoading(true);
    setError(null);
    try {
      await sdk.initialize();
    } catch (err) {
      setError(reportError('Sign-in failed. Try again.', err));
    } finally {
      setIsLoading(false);
    }
  };

  const logout = () => {
    sdk.logout();
    setIsAuthenticated(false);
    setError(null);
  };

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated,
        isLoading,
        sdk,
        login,
        logout,
        error,
        // The values the SDK resolved and calls with.
        tenant: sdk.config?.tenantName ?? '',
        org: sdk.config?.orgName ?? '',
        baseUrl: sdk.config?.baseUrl ?? '',
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

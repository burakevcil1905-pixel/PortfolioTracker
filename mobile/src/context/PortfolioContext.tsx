import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { CurrencyCode, PriceAlert, PriceQuote } from '../types';
import { realtimeClient } from '../services/realtime';
import { api } from '../services/api';

interface PortfolioContextValue {
  currency: CurrencyCode;
  setCurrency: (c: CurrencyCode) => void;
  privacyMode: boolean;
  togglePrivacyMode: () => void;
  liveQuotes: Record<string, PriceQuote>;
  fxRates: { USD_TRY: number; EUR_TRY: number; GBP_TRY: number };
  wsConnected: boolean;
  lastSyncAt: string | null;
  portfolioVersion: number;
  notifyPortfolioChanged: () => void;
  triggeredAlert: PriceAlert | null;
  dismissAlert: () => void;
}

const PortfolioContext = createContext<PortfolioContextValue | null>(null);

export const PortfolioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currency, setCurrencyState] = useState<CurrencyCode>('TRY');
  const [privacyMode, setPrivacyMode] = useState(false);
  const [liveQuotes, setLiveQuotes] = useState<Record<string, PriceQuote>>({});
  const [fxRates, setFxRates] = useState({ USD_TRY: 36.5, EUR_TRY: 39.6, GBP_TRY: 46.5 });
  const [wsConnected, setWsConnected] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [portfolioVersion, setPortfolioVersion] = useState(0);
  const [triggeredAlert, setTriggeredAlert] = useState<PriceAlert | null>(null);

  useEffect(() => {
    api
      .getSettings()
      .then((s) => {
        if (s.baseCurrency) setCurrencyState(s.baseCurrency);
      })
      .catch(() => {});

    api
      .getFxRates()
      .then((res) => {
        if (res.fx) {
          setFxRates({
            USD_TRY: res.fx.USD_TRY,
            EUR_TRY: res.fx.EUR_TRY,
            GBP_TRY: res.fx.GBP_TRY,
          });
        }
      })
      .catch(() => {});

    realtimeClient.start();
    const unsubQuotes = realtimeClient.subscribeQuotes((batch, fx) => {
      setLiveQuotes((prev) => ({ ...prev, ...batch }));
      if (fx) setFxRates(fx);
    });
    const unsubStatus = realtimeClient.subscribeStatus((connected, sync) => {
      setWsConnected(connected);
      if (sync) setLastSyncAt(sync);
    });
    const unsubAlert = realtimeClient.subscribeAlerts((alert) => {
      setTriggeredAlert(alert);
    });

    return () => {
      unsubQuotes();
      unsubStatus();
      unsubAlert();
      realtimeClient.stop();
    };
  }, []);

  const setCurrency = useCallback((c: CurrencyCode) => {
    setCurrencyState(c);
    api.updateSettings({ baseCurrency: c }).catch(() => {});
  }, []);

  const togglePrivacyMode = useCallback(() => {
    setPrivacyMode((prev) => !prev);
  }, []);

  const notifyPortfolioChanged = useCallback(() => {
    setPortfolioVersion((v) => v + 1);
  }, []);

  const dismissAlert = useCallback(() => {
    setTriggeredAlert(null);
  }, []);

  return (
    <PortfolioContext.Provider
      value={{
        currency,
        setCurrency,
        privacyMode,
        togglePrivacyMode,
        liveQuotes,
        fxRates,
        wsConnected,
        lastSyncAt,
        portfolioVersion,
        notifyPortfolioChanged,
        triggeredAlert,
        dismissAlert,
      }}
    >
      {children}
    </PortfolioContext.Provider>
  );
};

export function usePortfolio() {
  const ctx = useContext(PortfolioContext);
  if (!ctx) throw new Error('usePortfolio must be used inside PortfolioProvider');
  return ctx;
}

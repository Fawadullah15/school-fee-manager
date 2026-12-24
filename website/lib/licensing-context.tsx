"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { LicenseStatus, ActivationResponse } from "@/types/licensing";
import { getLicenseStatus, activateLicense } from "@/lib/api";

interface LicensingContextType {
  isLicensed: boolean;
  isBackendConnected: boolean;
  licenseStatus: LicenseStatus | null;
  isLoadingLicense: boolean;
  fetchError: string | null;
  activate: (key: string) => Promise<ActivationResponse>;
  refreshLicense: () => Promise<void>;
}

const defaultContext: LicensingContextType = {
  isLicensed: false,
  isBackendConnected: true,
  licenseStatus: null,
  isLoadingLicense: true,
  fetchError: null,
  activate: async () => ({ success: false, status: "UNACTIVATED", message: "Not initialized", license_id: null, plan: null, expires_at: null }),
  refreshLicense: async () => {},
};

const LicensingContext = createContext<LicensingContextType>(defaultContext);

export function LicensingProvider({ children }: { children: React.ReactNode }) {
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus | null>(null);
  const [isBackendConnected, setIsBackendConnected] = useState<boolean>(true);
  const [isLoadingLicense, setIsLoadingLicense] = useState<boolean>(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const refreshLicense = useCallback(async (silent = false) => {
    try {
      if (!silent) setIsLoadingLicense(true);
      setFetchError(null);
      const status = await getLicenseStatus();
      setLicenseStatus(status);
      setIsBackendConnected(true);
    } catch (err: any) {
      if (!silent) setIsBackendConnected(false);
      setFetchError(err.message || "Failed to connect to licensing service.");
    } finally {
      if (!silent) setIsLoadingLicense(false);
    }
  }, []);

  useEffect(() => {
    refreshLicense();
  }, [refreshLicense]);

  // Periodic heartbeat for demo licenses to keep countdown accurate
  useEffect(() => {
    if (!licenseStatus?.is_demo || !licenseStatus?.is_licensed) return;

    const interval = setInterval(() => {
      refreshLicense(true);
    }, 3000);

    return () => clearInterval(interval);
  }, [licenseStatus?.is_demo, licenseStatus?.is_licensed, refreshLicense]);


  const activate = async (key: string): Promise<ActivationResponse> => {
    try {
      const res = await activateLicense(key);
      await refreshLicense();
      return res;
    } catch (err: any) {
      return {
        success: false,
        status: "VALIDATION_FAILED",
        message: err.message || "License activation failed.",
        license_id: null,
        plan: null,
        expires_at: null,
      };
    }
  };

  const isLicensed = isBackendConnected && licenseStatus?.is_licensed === true;

  return (
    <LicensingContext.Provider
      value={{
        isLicensed,
        isBackendConnected,
        licenseStatus,
        isLoadingLicense,
        fetchError,
        activate,
        refreshLicense,
      }}
    >
      {children}
    </LicensingContext.Provider>
  );
}

export function useLicensing(): LicensingContextType {
  return useContext(LicensingContext);
}




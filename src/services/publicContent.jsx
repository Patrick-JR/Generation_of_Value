import { createContext, useContext, useEffect, useState } from 'react';
import { requestApi } from './api';
import { churchInfo } from '../data/content';

export function usePublicCollection(path, key) {
  const [value, setValue] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    requestApi(path, { signal: controller.signal }).then(data => setValue(data[key])).catch(() => {});
    return () => controller.abort();
  }, [path, key]);
  return value;
}

const ChurchContext = createContext(churchInfo);

export function PublicContent({ children }) {
  const settings = usePublicCollection('/settings', 'settings') ?? {};
  return <ChurchContext.Provider value={{
    ...churchInfo, name: settings.church_name || churchInfo.name, phone: settings.phone || churchInfo.phone,
    email: settings.email || churchInfo.email, mission: settings.mission || churchInfo.mission,
    wordOfYear: settings.word_of_year || churchInfo.wordOfYear,
    address: settings.address || 'Off Chitanda Road, opposite Hillside Primary School',
    serviceTime: settings.service_time || '09:00 AM to 12:00 PM',
  }}>{children}</ChurchContext.Provider>;
}

export const useChurchInfo = () => useContext(ChurchContext);

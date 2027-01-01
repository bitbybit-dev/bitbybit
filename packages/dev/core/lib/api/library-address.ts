import { GlobalCDNProvider } from "@bitbybit-dev/base";

export const isInLibrary = (address: string): boolean => address.startsWith(GlobalCDNProvider.BITBYBIT_LIBRARY_PREFIX);

export const urlOf = (address: string): string => (isInLibrary(address) ? `${GlobalCDNProvider.BITBYBIT_LIBRARY_URL}/${address.slice(GlobalCDNProvider.BITBYBIT_LIBRARY_PREFIX.length)}` : address);

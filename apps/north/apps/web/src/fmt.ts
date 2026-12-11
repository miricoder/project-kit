import { format } from "@north/domain";
export const usd = (minor: number, sign = false): string => format(minor, "USD", { sign });
export const usd0 = (minor: number, sign = false): string => {
  const rounded = Math.round(minor / 100) * 100;
  return format(rounded, "USD", { sign }).replace(/\.00$/, "");
};

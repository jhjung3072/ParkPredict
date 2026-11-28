export type VectorStyle = "dark" | "light";
export type MapPreference = "auto" | VectorStyle | "kakao";

export const mapPreferenceCookie = "parkpredict-map";

export function readMapPreference(value?: string): MapPreference {
  return value === "dark" || value === "light" || value === "kakao" ? value : "auto";
}

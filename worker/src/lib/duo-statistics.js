export const HERO_COUNT = 160;
export const DUO_ARRAY_SIZE = HERO_COUNT * HERO_COUNT * 2;
export const DUO_RETENTION_DAYS = 3;
export const DUO_IDS_PER_MINUTE = 1044;
export const DUO_MATCH_AGE = 4 * 3600;

function getDuoIndex(tableIndex, heroA, heroB) {
  return tableIndex * DUO_ARRAY_SIZE + (heroA * HERO_COUNT + heroB) * 2;
}

export function decodeDuoData(base64String) {
  if (!base64String) return new Uint16Array(DUO_ARRAY_SIZE * 3);
  const binary = atob(base64String);
  const length = binary.length;
  const bytes = new Uint8Array(length);
  for (let i = 0; i < length; i++) bytes[i] = binary.charCodeAt(i);
  return new Uint16Array(bytes.buffer);
}

export function encodeDuoData(array) {
  const bytes = new Uint8Array(array.buffer);
  let string = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    string += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(string);
}

export function isValidTeam(team) {
  return Array.isArray(team) && team.length === 5 && team.every(hero => Number.isInteger(hero) && hero > 0 && hero < HERO_COUNT) && new Set(team).size === 5;
}
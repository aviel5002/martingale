import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

/** Legacy football-data.org team id -> Hebrew display name. */
const teamNamesHe = JSON.parse(
  readFileSync(join(__dirname, 'teamNames.he.json'), 'utf8')
);

/**
 * Stable key by API team name (provider-independent fallback).
 * API-Football uses different numeric ids than football-data.org, so name mapping is safer.
 */
const teamNamesByApiNameHe = JSON.parse(
  readFileSync(join(__dirname, 'teamNames.byApiName.he.json'), 'utf8')
);

/** Map extended Latin (PL/TR/etc.) to ASCII before slug-style normalization. */
function foldLatinExtended(s) {
  const map = {
    æ: 'ae',
    Æ: 'AE',
    ß: 'ss',
    ą: 'a',
    ć: 'c',
    ę: 'e',
    ł: 'l',
    Ł: 'L',
    ń: 'n',
    ó: 'o',
    ś: 's',
    ź: 'z',
    ż: 'z',
    Ą: 'a',
    Ć: 'c',
    Ę: 'e',
    Ń: 'n',
    Ó: 'o',
    Ś: 's',
    Ź: 'z',
    Ż: 'z',
    ş: 's',
    Ş: 's',
    ğ: 'g',
    Ğ: 'g',
    ı: 'i',
    İ: 'i',
    ö: 'o',
    Ö: 'o',
    ü: 'u',
    Ü: 'u',
    ç: 'c',
    Ç: 'c',
    ä: 'a',
    Ä: 'a',
    ë: 'e',
    Ë: 'e',
    ï: 'i',
    Ï: 'i',
    ý: 'y',
    Ý: 'y',
    ð: 'd',
    Ð: 'd',
    þ: 'th',
    Þ: 'th',
    à: 'a',
    á: 'a',
    â: 'a',
    ã: 'a',
    å: 'a',
    À: 'a',
    Á: 'a',
    Â: 'a',
    Ã: 'a',
    Å: 'a',
    è: 'e',
    é: 'e',
    ê: 'e',
    È: 'e',
    É: 'e',
    Ê: 'e',
    ì: 'i',
    í: 'i',
    î: 'i',
    Ì: 'i',
    Í: 'i',
    Î: 'i',
    ò: 'o',
    ô: 'o',
    õ: 'o',
    Ò: 'o',
    Ô: 'o',
    Õ: 'o',
    ù: 'u',
    ú: 'u',
    û: 'u',
    Ù: 'u',
    Ú: 'u',
    Û: 'u',
    ñ: 'n',
    Ñ: 'n',
    ÿ: 'y',
    č: 'c',
    Č: 'c',
    ď: 'd',
    Ď: 'd',
    ě: 'e',
    Ě: 'e',
    ř: 'r',
    Ř: 'r',
    š: 's',
    Š: 's',
    ť: 't',
    Ť: 't',
    ů: 'u',
    Ů: 'u',
    ž: 'z',
    Ž: 'z',
  };
  return s.replace(/./g, (c) => map[c] ?? c);
}

function normalizeTeamName(name) {
  let s = String(name || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  s = foldLatinExtended(s);
  return s
    .replace(/&/g, 'and')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * @param {number|string|null|undefined} teamId
 * @param {string|undefined} apiName
 */
export function hebrewTeamName(teamId, apiName) {
  const normalizedApiName = normalizeTeamName(apiName);
  const byName = teamNamesByApiNameHe[normalizedApiName];
  if (byName && typeof byName === 'string') return byName;

  // Legacy fallback: use only when provider name is missing.
  // API-Football ids differ from football-data.org ids and can map to wrong clubs.
  if (!normalizedApiName && teamId != null && teamId !== '') {
    const key = String(teamId);
    const he = teamNamesHe[key];
    if (he && typeof he === 'string') return he;
  }

  return apiName || '';
}

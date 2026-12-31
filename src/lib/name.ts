export function normalizeName(value: string) {
  return value.normalize("NFC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("en-US");
}

export function displayName(value: string) {
  return value
    .normalize("NFC")
    .trim()
    .replace(/\s+/gu, " ")
    .toLocaleLowerCase("en-US")
    .replace(/(^|[\s'-])\p{L}/gu, (letter) => letter.toLocaleUpperCase("en-US"));
}

export function validName(value: string) {
  const normalized = value.normalize("NFC").trim().replace(/\s+/gu, " ");
  return normalized.length > 0 && normalized.length <= 80 && !/[\u0000-\u001f\u007f]/u.test(value);
}

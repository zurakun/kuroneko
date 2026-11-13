// ============================================================
// LOGGER RINGAN UNTUK FETCH KE SUMBER
// ------------------------------------------------------------
// Secara default log per-request DISEMBUNYIKAN supaya terminal tidak
// banjir. Aktifkan kalau sedang debug:
//   DEBUG_FETCH=1
// ============================================================
const VERBOSE = process.env.DEBUG_FETCH === '1';

export function fetchLog(message: string): void {
  if (VERBOSE) console.log(message);
}

export function fetchWarn(message: string, ...rest: unknown[]): void {
  if (VERBOSE) console.warn(message, ...rest);
}

/** Error yang layak masuk log production (bukan sekadar retry). */
export function fetchError(message: string, ...rest: unknown[]): void {
  console.warn(message, ...rest);
}

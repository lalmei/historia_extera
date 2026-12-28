/** The system this page is read on, where there is an app for it or could be. */
export function system(): 'mac' | 'windows' | 'linux' | 'other' {
  const agent = navigator.userAgent;
  // An iPad calls itself a Mac, but has fingers.
  if (/Macintosh/.test(agent) && navigator.maxTouchPoints < 2) return 'mac';
  if (/Windows NT/.test(agent)) return 'windows';
  return /Linux/.test(agent) && !/Android/.test(agent) ? 'linux' : 'other';
}

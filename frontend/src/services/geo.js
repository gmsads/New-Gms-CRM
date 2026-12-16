// Reads the device location once, with plain-language errors.
export function getPosition({ timeout = 15000, maximumAge = 30000 } = {}) {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(Object.assign(new Error('This device or browser cannot share location.'), { code: 'UNSUPPORTED' }));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }),
      (e) => {
        const why = {
          1: ['DENIED', 'Location is blocked for this site. Allow location in your browser settings, then try again.'],
          2: ['UNAVAILABLE', "We couldn't find your location. Turn on location (GPS) and try again."],
          3: ['TIMEOUT', 'Finding your location took too long. Try again, ideally near a window.'],
        }[e.code] || ['UNAVAILABLE', "We couldn't find your location."];
        reject(Object.assign(new Error(why[1]), { code: why[0] }));
      },
      { enableHighAccuracy: true, timeout, maximumAge },
    );
  });
}
